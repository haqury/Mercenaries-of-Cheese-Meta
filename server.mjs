import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

// Password protection activates only when ACCESS_PASSWORD is set in the environment
// (for example via render.yaml or Render dashboard environment variables).
const ACCESS_PASSWORD = (process.env.ACCESS_PASSWORD || '').trim();
const AUTH_ENABLED = ACCESS_PASSWORD.length > 0;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'citadel_auth';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const MAX_BODY_BYTES = 4096;

// In-memory login attempt limiter: ip -> { count, resetAt }
const loginAttempts = new Map();
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// In-memory WebRTC signaling relay (for peer-to-peer rooms up to 12 participants)
const MAX_SIGNAL_BODY_BYTES = 65536;
const MAX_RTC_ROOMS = 200;
const MAX_RTC_QUEUE = 120;
const RTC_PEER_TTL_MS = 75 * 1000;
const RTC_ROOM_TTL_MS = 30 * 60 * 1000;
const rtcRooms = new Map(); // roomId -> { id, mode, maxTotal, totalOccupied, status, hostPeerId, createdAt, updatedAt, peers: Map<peerId, { id, name, lastSeen, queue: [] }> }

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.fbx': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.tga': 'image/x-tga',
};

const BLOCKED_PREFIXES = [
  '/node_modules',
  '/scripts',
  '/.git',
  '/.env',
  '/.env.example',
  '/render.yaml',
  '/server.mjs',
  '/package.json',
];

function hashValue(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest();
}

function constantTimeEquals(a, b) {
  const bufA = hashValue(a);
  const bufB = hashValue(b);
  return crypto.timingSafeEqual(bufA, bufB);
}

function signTokenPayload(payload) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
}

function createSessionToken() {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + SESSION_TTL_SEC;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${now}.${exp}.${nonce}`;
  const sig = signTokenPayload(payload);
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [issuedStr, expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  if (!issuedStr || !nonce || !sig) return false;
  const expectedSig = signTokenPayload(`${issuedStr}.${expStr}.${nonce}`);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isAuthenticated(req) {
  if (!AUTH_ENABLED) return true;
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

function isHttpsRequest(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return forwardedProto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

function buildCookieHeader(value, maxAgeSec, req) {
  const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Max-Age=${maxAgeSec}`;
  if (isHttpsRequest(req)) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function getClientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return false;
  }
  return entry.count >= LOGIN_MAX_ATTEMPTS;
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

function isSameOriginPost(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser or same-origin form without Origin header
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLoginPage(errorMessage = '') {
  const errHtml = errorMessage
    ? `<p class="error" role="alert">${escapeHtml(errorMessage)}</p>`
    : '<p class="error" id="login-error" role="alert" hidden></p>';
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Цитадель Вылазок — Вход</title>
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        height: 100%;
        background: radial-gradient(circle at 50% 35%, #232a22 0%, #141714 70%);
        color: #efe7d2;
        font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .card {
        width: min(380px, calc(100vw - 32px));
        background: #202520;
        border: 1px solid rgba(212, 184, 122, 0.32);
        border-radius: 8px;
        padding: 28px 24px 24px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
      }
      h1 {
        margin: 0 0 6px;
        font-family: 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
        font-size: 24px;
        font-weight: 700;
        color: #f2ca6b;
        text-align: center;
        letter-spacing: 0.02em;
      }
      .sub {
        margin: 0 0 20px;
        color: #c9bf9f;
        font-size: 13px;
        text-align: center;
      }
      label {
        display: block;
        font-size: 12px;
        color: #c9bf9f;
        margin-bottom: 6px;
      }
      input[type="password"] {
        width: 100%;
        padding: 10px 12px;
        border-radius: 4px;
        border: 1px solid rgba(212, 184, 122, 0.28);
        background: #171b17;
        color: #efe7d2;
        font-size: 15px;
        outline: none;
      }
      input[type="password"]:focus {
        border-color: #f2ca6b;
        box-shadow: 0 0 0 2px rgba(242, 202, 107, 0.2);
      }
      button {
        margin-top: 14px;
        width: 100%;
        padding: 10px 14px;
        border-radius: 4px;
        border: 1px solid rgba(242, 202, 107, 0.65);
        background: linear-gradient(180deg, #b88c34 0%, #8f6a21 100%);
        color: #fff8e7;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }
      button:hover:not(:disabled) {
        background: linear-gradient(180deg, #cba042 0%, #9f7829 100%);
      }
      button:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .error {
        margin: 12px 0 0;
        padding: 8px 10px;
        border-radius: 4px;
        background: rgba(207, 86, 79, 0.16);
        border: 1px solid rgba(207, 86, 79, 0.45);
        color: #f4c6c3;
        font-size: 12.5px;
        text-align: center;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Цитадель Вылазок</h1>
      <p class="sub">Введите пароль для входа</p>
      <form id="login-form" method="post" action="/api/auth/login" autocomplete="off">
        <label for="password">Пароль</label>
        <input id="password" name="password" type="password" placeholder="••••••••" required autofocus />
        <button id="submit-btn" type="submit">Войти</button>
        ${errHtml}
      </form>
    </main>
  </body>
</html>`;
}

async function handleLogin(req, res) {
  if (!isSameOriginPost(req)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
    return;
  }

  const ip = getClientIp(req);
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  const wantsJson = contentType.includes('application/json') ||
    String(req.headers.accept || '').includes('application/json');

  const sendError = (status, message) => {
    if (wantsJson) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: message }));
      return;
    }
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderLoginPage(message));
  };

  if (isRateLimited(ip)) {
    sendError(429, 'Слишком много попыток. Повторите через 15 минут.');
    return;
  }

  let rawBody;
  try {
    rawBody = await readRequestBody(req);
  } catch {
    sendError(413, 'Слишком большой запрос.');
    return;
  }

  let password = '';
  if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(rawBody || '{}');
      password = typeof parsed.password === 'string' ? parsed.password.trim() : '';
    } catch {
      sendError(400, 'Некорректный формат запроса.');
      return;
    }
  } else {
    const params = new URLSearchParams(rawBody);
    password = String(params.get('password') || '').trim();
  }

  if (!AUTH_ENABLED || constantTimeEquals(password, ACCESS_PASSWORD)) {
    clearLoginFailures(ip);
    const token = createSessionToken();
    const headers = {
      'Set-Cookie': buildCookieHeader(token, SESSION_TTL_SEC, req),
      'Cache-Control': 'no-store',
    };
    if (wantsJson) {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(303, { ...headers, Location: '/' });
    res.end();
    return;
  }

  recordLoginFailure(ip);
  sendError(401, 'Неверный пароль.');
}

function handleLogout(req, res) {
  if (!isSameOriginPost(req)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
    return;
  }
  res.writeHead(303, {
    'Set-Cookie': buildCookieHeader('', 0, req),
    'Cache-Control': 'no-store',
    Location: '/',
  });
  res.end();
}

function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

function readJsonBodyWithLimit(req, limitBytes = MAX_SIGNAL_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(obj));
}

function pruneRtcRooms() {
  const now = Date.now();
  for (const [roomId, room] of rtcRooms.entries()) {
    for (const [peerId, peer] of room.peers.entries()) {
      if (now - peer.lastSeen > RTC_PEER_TTL_MS) {
        room.peers.delete(peerId);
        if (peerId === room.hostPeerId) {
          for (const other of room.peers.values()) {
            other.queue.push({ type: 'room-closed', fromPeerId: peerId, ts: now });
          }
          rtcRooms.delete(roomId);
          break;
        } else {
          const host = room.peers.get(room.hostPeerId);
          if (host && host.queue.length < MAX_RTC_QUEUE) {
            host.queue.push({ type: 'peer-left', fromPeerId: peerId, ts: now });
          }
        }
      }
    }
    if (rtcRooms.has(roomId) && (room.peers.size === 0 || now - room.updatedAt > RTC_ROOM_TTL_MS)) {
      rtcRooms.delete(roomId);
    }
  }
}

function normalizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function handleRtcSignal(cleanPath, req, res) {
  if (AUTH_ENABLED && !isAuthenticated(req)) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    return true;
  }
  if (!isSameOriginPost(req)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return true;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return true;
  }

  pruneRtcRooms();

  readJsonBodyWithLimit(req, MAX_SIGNAL_BODY_BYTES)
    .then((body) => {
      const now = Date.now();

      if (cleanPath === '/api/rtc-signal/create') {
        if (rtcRooms.size >= MAX_RTC_ROOMS) {
          sendJson(res, 429, { ok: false, error: 'Слишком много активных комнат.' });
          return;
        }
        const mode = body.mode === 'tournament' ? 'tournament' : 'expedition';
        const maxTotal = Math.max(2, Math.min(12, Math.floor(Number(body.maxTotal || 12))));
        const hostName = String(body.name || 'Хост').slice(0, 32).trim() || 'Хост';
        const mapSizeId = String(body.mapSizeId || 'M').slice(0, 8).toUpperCase();
        let roomId = generateRoomCode();
        let guard = 0;
        while (rtcRooms.has(roomId) && guard < 20) {
          roomId = generateRoomCode();
          guard += 1;
        }
        const peerId = `p_${crypto.randomBytes(6).toString('hex')}`;
        const peers = new Map();
        peers.set(peerId, { id: peerId, name: hostName, lastSeen: now, queue: [] });
        rtcRooms.set(roomId, {
          id: roomId,
          mode,
          hostName,
          mapSizeId,
          maxTotal,
          totalOccupied: 1,
          status: 'lobby',
          hostPeerId: peerId,
          createdAt: now,
          updatedAt: now,
          peers,
        });
        sendJson(res, 200, { ok: true, roomId, peerId, hostPeerId: peerId, role: 'host', mode, maxTotal });
        return;
      }

      if (cleanPath === '/api/rtc-signal/join') {
        const roomId = normalizeRoomCode(body.roomId);
        const room = rtcRooms.get(roomId);
        if (!room) {
          sendJson(res, 404, { ok: false, error: 'Комната не найдена или закрыта.' });
          return;
        }
        if (room.status !== 'lobby') {
          sendJson(res, 409, { ok: false, error: 'Матч в этой комнате уже начался.' });
          return;
        }
        const occupied = Math.max(room.peers.size, Number(room.totalOccupied || 1));
        if (occupied >= room.maxTotal || room.peers.size >= 12) {
          sendJson(res, 409, { ok: false, error: `Комната заполнена (${occupied}/${room.maxTotal}).` });
          return;
        }
        const guestName = String(body.name || 'Игрок').slice(0, 32).trim() || 'Игрок';
        const peerId = `p_${crypto.randomBytes(6).toString('hex')}`;
        room.peers.set(peerId, { id: peerId, name: guestName, lastSeen: now, queue: [] });
        room.updatedAt = now;
        const host = room.peers.get(room.hostPeerId);
        if (host && host.queue.length < MAX_RTC_QUEUE) {
          host.queue.push({
            type: 'peer-joined',
            fromPeerId: peerId,
            payload: { name: guestName },
            ts: now,
          });
        }
        sendJson(res, 200, {
          ok: true,
          roomId,
          peerId,
          hostPeerId: room.hostPeerId,
          role: 'guest',
          mode: room.mode,
          maxTotal: room.maxTotal,
        });
        return;
      }

      if (cleanPath === '/api/rtc-signal/send') {
        const roomId = normalizeRoomCode(body.roomId);
        const fromPeerId = String(body.fromPeerId || '');
        const toPeerId = String(body.toPeerId || '');
        const msgType = String(body.type || '').slice(0, 24);
        const room = rtcRooms.get(roomId);
        if (!room || !room.peers.has(fromPeerId)) {
          sendJson(res, 404, { ok: false, error: 'Комната или участник не найдены.' });
          return;
        }
        const fromPeer = room.peers.get(fromPeerId);
        fromPeer.lastSeen = now;
        room.updatedAt = now;
        const target = room.peers.get(toPeerId);
        if (!target) {
          sendJson(res, 404, { ok: false, error: 'Получатель отключился.' });
          return;
        }
        if (target.queue.length >= MAX_RTC_QUEUE) {
          target.queue.shift();
        }
        target.queue.push({
          type: msgType,
          fromPeerId,
          payload: body.payload ?? null,
          ts: now,
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (cleanPath === '/api/rtc-signal/poll') {
        const roomId = normalizeRoomCode(body.roomId);
        const peerId = String(body.peerId || '');
        const room = rtcRooms.get(roomId);
        if (!room || !room.peers.has(peerId)) {
          sendJson(res, 404, { ok: false, closed: true, messages: [] });
          return;
        }
        const peer = room.peers.get(peerId);
        peer.lastSeen = now;
        const messages = peer.queue.splice(0, peer.queue.length);
        sendJson(res, 200, { ok: true, messages, peerCount: room.peers.size, status: room.status });
        return;
      }

      if (cleanPath === '/api/rtc-signal/update') {
        const roomId = normalizeRoomCode(body.roomId);
        const peerId = String(body.peerId || '');
        const room = rtcRooms.get(roomId);
        if (!room || room.hostPeerId !== peerId) {
          sendJson(res, 403, { ok: false, error: 'Только хост может менять параметры комнаты.' });
          return;
        }
        room.updatedAt = now;
        if (typeof body.totalOccupied === 'number' && Number.isFinite(body.totalOccupied)) {
          room.totalOccupied = Math.max(room.peers.size, Math.min(room.maxTotal, Math.floor(body.totalOccupied)));
        }
        if (body.status === 'lobby' || body.status === 'started') {
          room.status = body.status;
        }
        if (typeof body.mapSizeId === 'string' && body.mapSizeId.trim()) {
          room.mapSizeId = body.mapSizeId.trim().slice(0, 8).toUpperCase();
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      if (cleanPath === '/api/rtc-signal/list') {
        const rooms = Array.from(rtcRooms.values())
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 50)
          .map((room) => ({
            roomId: room.id,
            mode: room.mode,
            hostName: room.hostName || 'Хост',
            mapSizeId: room.mapSizeId || 'M',
            peerCount: room.peers.size,
            totalOccupied: Math.max(room.peers.size, Number(room.totalOccupied || 1)),
            maxTotal: room.maxTotal,
            status: room.status,
            createdAt: room.createdAt,
          }));
        sendJson(res, 200, { ok: true, rooms });
        return;
      }

      if (cleanPath === '/api/rtc-signal/leave') {
        const roomId = normalizeRoomCode(body.roomId);
        const peerId = String(body.peerId || '');
        const room = rtcRooms.get(roomId);
        if (room && room.peers.has(peerId)) {
          room.peers.delete(peerId);
          if (peerId === room.hostPeerId) {
            for (const other of room.peers.values()) {
              other.queue.push({ type: 'room-closed', fromPeerId: peerId, ts: now });
            }
            rtcRooms.delete(roomId);
          } else {
            const host = room.peers.get(room.hostPeerId);
            if (host && host.queue.length < MAX_RTC_QUEUE) {
              host.queue.push({ type: 'peer-left', fromPeerId: peerId, ts: now });
            }
            room.updatedAt = now;
          }
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Unknown signaling endpoint' });
    })
    .catch((err) => {
      if (err?.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { ok: false, error: 'Слишком большой пакет сигналинга.' });
      } else {
        sendJson(res, 400, { ok: false, error: 'Некорректный JSON.' });
      }
    });
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const rawUrl = req.url || '/';
    const cleanPath = decodeURIComponent(rawUrl.split('?')[0]);

    if (cleanPath === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (cleanPath.startsWith('/api/rtc-signal/')) {
      handleRtcSignal(cleanPath, req, res);
      return;
    }

    if (cleanPath === '/api/map-sprites') {
      if (AUTH_ENABLED && !isAuthenticated(req)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ files: [] }));
        return;
      }
      const spritesDir = path.join(__dirname, 'assets', 'sprites', 'map');
      let files = [];
      try {
        const entries = await fs.readdir(spritesDir, { withFileTypes: true });
        files = entries
          .filter((e) => e.isFile() && /\.(png|webp)$/i.test(e.name))
          .map((e) => e.name)
          .sort();
      } catch {
        files = [];
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify({ files }));
      return;
    }

    if (cleanPath === '/api/hero-3d-assets') {
      if (AUTH_ENABLED && !isAuthenticated(req)) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ models: [], textures: [], animations: [] }));
        return;
      }
      const heroesDir = path.join(__dirname, 'assets', 'models', 'heroes');
      const animDir = path.join(__dirname, 'assets', 'models', 'animations');
      let models = [];
      let textures = [];
      let animations = [];
      try {
        const entries = await fs.readdir(heroesDir, { withFileTypes: true });
        for (const e of entries) {
          if (!e.isFile()) continue;
          if (/\.(fbx|glb|gltf)$/i.test(e.name)) models.push(e.name);
          else if (/\.(png|jpg|jpeg|webp)$/i.test(e.name)) textures.push(e.name);
        }
        models.sort();
        textures.sort();
      } catch {
        models = [];
        textures = [];
      }
      try {
        const entries = await fs.readdir(animDir, { withFileTypes: true });
        animations = entries
          .filter((e) => e.isFile() && /\.(fbx|glb|gltf)$/i.test(e.name))
          .map((e) => e.name)
          .sort();
      } catch {
        animations = [];
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify({ models, textures, animations }));
      return;
    }

    if (cleanPath === '/api/auth/login' && req.method === 'POST') {
      await handleLogin(req, res);
      return;
    }

    if (cleanPath === '/api/auth/logout' && req.method === 'POST') {
      handleLogout(req, res);
      return;
    }

    if (BLOCKED_PREFIXES.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const relative = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    const extReq = path.extname(relative).toLowerCase();

    if (AUTH_ENABLED && !isAuthenticated(req)) {
      if (cleanPath === '/' || !extReq || extReq === '.html') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(renderLoginPage());
        return;
      }
      res.writeHead(401, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end('Unauthorized');
      return;
    }

    const resolved = path.resolve(__dirname, relative);
    if (!resolved.startsWith(__dirname + path.sep) && resolved !== __dirname) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let targetFile = resolved;
    let stat;
    try {
      stat = await fs.stat(targetFile);
      if (stat.isDirectory()) {
        targetFile = path.join(targetFile, 'index.html');
        stat = await fs.stat(targetFile);
      }
    } catch {
      if (path.extname(relative)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      targetFile = path.join(__dirname, 'index.html');
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(targetFile);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': AUTH_ENABLED ? 'private, no-store, max-age=0' : 'no-store, max-age=0',
    });
    res.end(data);
  } catch (err) {
    console.error('Server error:', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Цитадель Вылазок запущена на http://${HOST}:${PORT}`);
});
