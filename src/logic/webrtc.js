// Real WebRTC peer-to-peer room manager (star topology: host authoritative)
// Supports up to 12 total participants (human players + AI rivals).
// Signaling uses /api/rtc-signal/* HTTP relay on the game server (zero extra deps).

import { RIVAL_FACTION_COLORS } from './constants.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const POLL_INTERVAL_MS = 900;
const MAX_SEEN_MSG_IDS = 300;
const MAX_PARTICIPANTS = 12;

async function signalPost(endpoint, body) {
  const res = await fetch(`/api/rtc-signal/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Ошибка сигналинга (${res.status})`);
  }
  return data;
}

export async function listRtcRooms() {
  const data = await signalPost('list', {});
  return Array.isArray(data?.rooms) ? data.rooms : [];
}

function makeMsgId() {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export class RtcRoomClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.roomId = null;
    this.peerId = null;
    this.hostPeerId = null;
    this.role = null; // 'host' | 'guest'
    this.mode = 'expedition'; // 'tournament' | 'expedition'
    this.maxParticipants = MAX_PARTICIPANTS;
    this.pcs = new Map(); // remotePeerId -> RTCPeerConnection
    this.channels = new Map(); // remotePeerId -> RTCDataChannel
    this.pollTimer = null;
    this.polling = false;
    this.closed = false;
    this.seenMsgIds = new Set();
    this.seenQueue = [];
    this.localProfile = null;
    this.state = null; // Host-authoritative lobby snapshot
  }

  get isHost() {
    return this.role === 'host';
  }

  get isConnected() {
    return Boolean(this.roomId && !this.closed);
  }

  _rememberMsgId(msgId) {
    if (!msgId) return true;
    if (this.seenMsgIds.has(msgId)) return false;
    this.seenMsgIds.add(msgId);
    this.seenQueue.push(msgId);
    if (this.seenQueue.length > MAX_SEEN_MSG_IDS) {
      const old = this.seenQueue.shift();
      this.seenMsgIds.delete(old);
    }
    return true;
  }

  _emitUpdate() {
    this.handlers.onState?.(this.getSnapshot());
  }

  _emitEvent(event, payload, fromPeerId) {
    this.handlers.onEvent?.(event, payload, fromPeerId);
  }

  _emitError(msg) {
    this.handlers.onError?.(msg);
  }

  getSnapshot() {
    return {
      roomId: this.roomId,
      peerId: this.peerId,
      hostPeerId: this.hostPeerId,
      role: this.role,
      mode: this.mode,
      maxParticipants: this.maxParticipants,
      state: this.state ? JSON.parse(JSON.stringify(this.state)) : null,
      openChannels: this.channels.size,
      closed: this.closed,
    };
  }

  _pickNextColor(usedColors) {
    for (const c of RIVAL_FACTION_COLORS) {
      if (!usedColors.has(c)) return c;
    }
    return RIVAL_FACTION_COLORS[Math.floor(Math.random() * RIVAL_FACTION_COLORS.length)];
  }

  async createRoom({ mode = 'expedition', localProfile, settings = {} }) {
    this.leave({ notify: false });
    this.closed = false;
    this.mode = mode === 'tournament' ? 'tournament' : 'expedition';
    this.localProfile = localProfile;
    const data = await signalPost('create', {
      mode: this.mode,
      maxTotal: MAX_PARTICIPANTS,
      name: localProfile?.name || 'Хост',
      mapSizeId: settings.mapSizeId || 'M',
    });
    this.roomId = data.roomId;
    this.peerId = data.peerId;
    this.hostPeerId = data.hostPeerId;
    this.role = 'host';

    this.state = {
      mode: this.mode,
      status: 'lobby',
      maxParticipants: MAX_PARTICIPANTS,
      players: [
        {
          peerId: this.peerId,
          name: localProfile?.name || 'Хост',
          color: RIVAL_FACTION_COLORS[0],
          isHost: true,
          ready: true,
          connected: true,
          heroCount: localProfile?.heroCount || 0,
          power: localProfile?.power || 0,
          heroes: localProfile?.heroes || [],
          supportUnits: localProfile?.supportUnits || [],
          castleFaction: localProfile?.castleFaction || 'human',
        },
      ],
      aiSlots: [],
      settings: {
        mapSizeId: settings.mapSizeId || 'M',
        difficulty: settings.difficulty || 3,
        castleFaction: settings.castleFaction || 'human',
      },
      chat: [
        {
          id: makeMsgId(),
          system: true,
          text: `Комната ${this.roomId} создана (${this.mode === 'tournament' ? 'Турнир' : 'Вылазка'}, до 12 участников).`,
          ts: Date.now(),
        },
      ],
      tournament: null,
      expeditionLaunch: null,
    };

    this._startPolling();
    this._emitUpdate();
    return this.getSnapshot();
  }

  async joinRoom({ roomId, localProfile }) {
    this.leave({ notify: false });
    this.closed = false;
    this.localProfile = localProfile;
    const cleanId = String(roomId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (cleanId.length < 4) {
      throw new Error('Введите корректный код комнаты (6 символов).');
    }
    const data = await signalPost('join', {
      roomId: cleanId,
      name: localProfile?.name || 'Игрок',
    });
    this.roomId = data.roomId;
    this.peerId = data.peerId;
    this.hostPeerId = data.hostPeerId;
    this.role = 'guest';
    this.mode = data.mode || 'expedition';
    this.state = {
      mode: this.mode,
      status: 'lobby',
      maxParticipants: data.maxTotal || MAX_PARTICIPANTS,
      players: [],
      aiSlots: [],
      settings: { mapSizeId: 'M', difficulty: 3, castleFaction: 'human' },
      chat: [
        {
          id: makeMsgId(),
          system: true,
          text: `Подключение к комнате ${this.roomId} по WebRTC...`,
          ts: Date.now(),
        },
      ],
      tournament: null,
      expeditionLaunch: null,
    };

    this._startPolling();
    this._emitUpdate();
    return this.getSnapshot();
  }

  _startPolling() {
    this._stopPolling();
    this.pollTimer = setInterval(() => {
      this._pollSignals();
    }, POLL_INTERVAL_MS);
    this._pollSignals();
  }

  _stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async _pollSignals() {
    if (this.closed || !this.roomId || !this.peerId || this.polling) return;
    this.polling = true;
    try {
      const data = await signalPost('poll', { roomId: this.roomId, peerId: this.peerId });
      for (const msg of data.messages || []) {
        await this._handleSignalMessage(msg);
      }
    } catch (err) {
      if (!this.closed) {
        const msg = String(err?.message || '');
        if (msg.includes('404') || msg.includes('не найден')) {
          this._emitError('Комната закрыта хостом или соединение потеряно.');
          this.leave({ notify: false });
        }
      }
    } finally {
      this.polling = false;
    }
  }

  async _createPeerConnection(remotePeerId, asOfferer) {
    const existing = this.pcs.get(remotePeerId);
    if (existing) {
      try { existing.close(); } catch { /* ignore */ }
      this.pcs.delete(remotePeerId);
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pcs.set(remotePeerId, pc);

    pc.onicecandidate = (ev) => {
      if (ev.candidate && !this.closed && this.roomId) {
        signalPost('send', {
          roomId: this.roomId,
          fromPeerId: this.peerId,
          toPeerId: remotePeerId,
          type: 'ice',
          payload: ev.candidate.toJSON(),
        }).catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'disconnected' || st === 'closed') {
        if (this.isHost) {
          this._markPeerDisconnected(remotePeerId);
        } else if (remotePeerId === this.hostPeerId && st === 'failed') {
          this._emitError('Потеряно WebRTC-соединение с хостом.');
          this._emitUpdate();
        }
      }
    };

    if (asOfferer) {
      const ch = pc.createDataChannel('game', { ordered: true });
      this._bindDataChannel(remotePeerId, ch);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await signalPost('send', {
        roomId: this.roomId,
        fromPeerId: this.peerId,
        toPeerId: remotePeerId,
        type: 'offer',
        payload: pc.localDescription.toJSON(),
      });
    } else {
      pc.ondatachannel = (ev) => {
        this._bindDataChannel(remotePeerId, ev.channel);
      };
    }

    return pc;
  }

  _bindDataChannel(remotePeerId, ch) {
    this.channels.set(remotePeerId, ch);

    ch.onopen = () => {
      if (this.isHost) {
        this._sendToChannel(remotePeerId, 'state:sync', this.state);
      } else {
        this._sendToChannel(this.hostPeerId, 'player:hello', {
          profile: this.localProfile,
        });
      }
      this._emitUpdate();
    };

    ch.onmessage = (ev) => {
      try {
        const packet = JSON.parse(ev.data);
        if (!packet || !this._rememberMsgId(packet.id)) return;
        this._handleDataMessage(remotePeerId, packet.type, packet.payload);
      } catch {
        // Ignore malformed packets
      }
    };

    ch.onclose = () => {
      this.channels.delete(remotePeerId);
      if (this.isHost) {
        this._markPeerDisconnected(remotePeerId);
      }
      this._emitUpdate();
    };
  }

  _sendToChannel(remotePeerId, type, payload) {
    const ch = this.channels.get(remotePeerId);
    if (!ch || ch.readyState !== 'open') return false;
    try {
      ch.send(JSON.stringify({ id: makeMsgId(), type, payload }));
      return true;
    } catch {
      return false;
    }
  }

  broadcast(type, payload) {
    if (!this.isHost) {
      return this._sendToChannel(this.hostPeerId, type, payload);
    }
    for (const peerId of this.channels.keys()) {
      this._sendToChannel(peerId, type, payload);
    }
    return true;
  }

  _syncHostRoomMeta() {
    if (!this.isHost || !this.roomId || !this.state) return;
    const totalOccupied = (this.state.players?.length || 0) + (this.state.aiSlots?.length || 0);
    signalPost('update', {
      roomId: this.roomId,
      peerId: this.peerId,
      totalOccupied,
      status: this.state.status === 'lobby' ? 'lobby' : 'started',
      mapSizeId: this.state.settings?.mapSizeId || 'M',
    }).catch(() => {});
  }

  _pushChat(text, author = null, color = null) {
    if (!this.state) return;
    this.state.chat = this.state.chat || [];
    this.state.chat.push({
      id: makeMsgId(),
      system: !author,
      author,
      color,
      text: String(text || '').slice(0, 240),
      ts: Date.now(),
    });
    if (this.state.chat.length > 40) this.state.chat.splice(0, this.state.chat.length - 40);
  }

  _broadcastState() {
    if (!this.isHost || !this.state) return;
    this._syncHostRoomMeta();
    this.broadcast('state:sync', this.state);
    this._emitUpdate();
  }

  _markPeerDisconnected(peerId) {
    if (!this.state) return;
    const idx = this.state.players.findIndex((p) => p.peerId === peerId);
    if (idx === -1) return;
    const player = this.state.players[idx];
    if (this.state.status === 'lobby') {
      this.state.players.splice(idx, 1);
      this._pushChat(`${player.name} покинул комнату.`);
    } else {
      player.connected = false;
      this._pushChat(`${player.name} отключился.`);
    }
    const pc = this.pcs.get(peerId);
    if (pc) {
      try { pc.close(); } catch { /* ignore */ }
      this.pcs.delete(peerId);
    }
    this.channels.delete(peerId);
    this._broadcastState();
  }

  async _handleSignalMessage(msg) {
    const { type, fromPeerId, payload } = msg || {};
    if (type === 'room-closed') {
      this._emitError('Хост закрыл комнату.');
      this.leave({ notify: false });
      return;
    }
    if (type === 'peer-left' && this.isHost) {
      this._markPeerDisconnected(fromPeerId);
      return;
    }
    if (type === 'peer-joined' && this.isHost) {
      try {
        await this._createPeerConnection(fromPeerId, true);
      } catch (err) {
        this._emitError(`Не удалось установить WebRTC с игроком: ${err.message}`);
      }
      return;
    }
    if (type === 'offer' && !this.isHost) {
      try {
        const pc = await this._createPeerConnection(fromPeerId, false);
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await signalPost('send', {
          roomId: this.roomId,
          fromPeerId: this.peerId,
          toPeerId: fromPeerId,
          type: 'answer',
          payload: pc.localDescription.toJSON(),
        });
      } catch (err) {
        this._emitError(`Ошибка WebRTC offer: ${err.message}`);
      }
      return;
    }
    if (type === 'answer' && this.isHost) {
      const pc = this.pcs.get(fromPeerId);
      if (pc && pc.signalingState === 'have-local-offer') {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
        } catch {
          // Ignore stale answer
        }
      }
      return;
    }
    if (type === 'ice') {
      const pc = this.pcs.get(fromPeerId);
      if (pc && payload) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload));
        } catch {
          // Ignore ICE errors on closed PC
        }
      }
    }
  }

  _handleDataMessage(fromPeerId, type, payload) {
    if (!this.isHost) {
      if (type === 'state:sync') {
        this.state = payload;
        this._emitUpdate();
      } else if (type === 'kicked') {
        this._emitError('Хост исключил вас из комнаты.');
        this.leave({ notify: false });
      } else {
        this._emitEvent(type, payload, fromPeerId);
      }
      return;
    }

    // Host handling guest messages
    if (type === 'player:hello' && payload?.profile) {
      const prof = payload.profile;
      const totalUsed = this.state.players.length + this.state.aiSlots.length;
      const existing = this.state.players.find((p) => p.peerId === fromPeerId);
      if (!existing && totalUsed >= this.state.maxParticipants) {
        this._sendToChannel(fromPeerId, 'kicked', {});
        return;
      }
      const usedColors = new Set([
        ...this.state.players.map((p) => p.color),
        ...this.state.aiSlots.map((a) => a.color),
      ]);
      const pObj = {
        peerId: fromPeerId,
        name: String(prof.name || 'Игрок').slice(0, 32),
        color: existing?.color || this._pickNextColor(usedColors),
        isHost: false,
        ready: Boolean(existing?.ready),
        connected: true,
        heroCount: Number(prof.heroCount || 0),
        power: Number(prof.power || 0),
        heroes: Array.isArray(prof.heroes) ? prof.heroes : [],
        supportUnits: Array.isArray(prof.supportUnits) ? prof.supportUnits : [],
        castleFaction: prof.castleFaction || 'human',
      };
      if (existing) {
        Object.assign(existing, pObj);
      } else {
        this.state.players.push(pObj);
        this._pushChat(`${pObj.name} подключился по WebRTC!`);
      }
      this._broadcastState();
      return;
    }

    if (type === 'player:ready') {
      const pl = this.state.players.find((p) => p.peerId === fromPeerId);
      if (pl) {
        pl.ready = Boolean(payload?.ready);
        this._broadcastState();
      }
      return;
    }

    if (type === 'chat:msg' && payload?.text) {
      const pl = this.state.players.find((p) => p.peerId === fromPeerId);
      this._pushChat(payload.text, pl?.name || 'Игрок', pl?.color || '#d8c494');
      this._broadcastState();
      return;
    }

    if (type === 'tournament:result') {
      this._emitEvent(type, payload, fromPeerId);
      return;
    }

    this._emitEvent(type, payload, fromPeerId);
  }

  // ---------- Host/Guest actions ----------
  toggleReady() {
    if (!this.state) return;
    if (this.isHost) {
      const me = this.state.players.find((p) => p.peerId === this.peerId);
      if (me) {
        me.ready = !me.ready;
        this._broadcastState();
      }
    } else {
      const me = this.state.players.find((p) => p.peerId === this.peerId);
      this._sendToChannel(this.hostPeerId, 'player:ready', { ready: !(me?.ready) });
    }
  }

  sendChat(text) {
    const clean = String(text || '').trim();
    if (!clean || !this.state) return;
    if (this.isHost) {
      const me = this.state.players.find((p) => p.peerId === this.peerId);
      this._pushChat(clean, me?.name || 'Хост', me?.color || '#f2ca6b');
      this._broadcastState();
    } else {
      this._sendToChannel(this.hostPeerId, 'chat:msg', { text: clean });
    }
  }

  addAiSlot(aiEntry) {
    if (!this.isHost || !this.state || this.state.status !== 'lobby') return false;
    const total = this.state.players.length + this.state.aiSlots.length;
    if (total >= this.state.maxParticipants) return false;
    const usedColors = new Set([
      ...this.state.players.map((p) => p.color),
      ...this.state.aiSlots.map((a) => a.color),
    ]);
    const color = this._pickNextColor(usedColors);
    const slot = {
      id: aiEntry.id || `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: aiEntry.name || `ИИ #${this.state.aiSlots.length + 1}`,
      color,
      power: aiEntry.power || 200,
      difficulty: aiEntry.difficulty || this.state.settings?.difficulty || 3,
    };
    this.state.aiSlots.push(slot);
    this._pushChat(`Добавлен ИИ-соперник «${slot.name}».`);
    this._broadcastState();
    return true;
  }

  removeAiSlot(aiId) {
    if (!this.isHost || !this.state || this.state.status !== 'lobby') return;
    const idx = this.state.aiSlots.findIndex((a) => a.id === aiId);
    if (idx === -1) return;
    const [removed] = this.state.aiSlots.splice(idx, 1);
    this._pushChat(`Удалён ИИ-соперник «${removed.name}».`);
    this._broadcastState();
  }

  kickPeer(peerId) {
    if (!this.isHost || peerId === this.peerId) return;
    this._sendToChannel(peerId, 'kicked', {});
    setTimeout(() => this._markPeerDisconnected(peerId), 80);
  }

  updateSettings(patch) {
    if (!this.isHost || !this.state || this.state.status !== 'lobby') return;
    this.state.settings = { ...(this.state.settings || {}), ...patch };
    this._broadcastState();
  }

  launchTournament(tournamentData) {
    if (!this.isHost || !this.state) return;
    this.state.status = 'started';
    this.state.tournament = tournamentData;
    this._pushChat('Турнир начался! Откройте свой матч.');
    this._broadcastState();
    this.broadcast('tournament:start', tournamentData);
    this._emitEvent('tournament:start', tournamentData, this.peerId);
  }

  updateTournamentState(tournamentData) {
    if (!this.isHost || !this.state) return;
    this.state.tournament = tournamentData;
    this._broadcastState();
  }

  launchExpedition(launchPayload) {
    if (!this.isHost || !this.state) return;
    this.state.status = 'started';
    this.state.expeditionLaunch = launchPayload;
    this._pushChat('Вылазка началась! Загрузка карты...');
    this._broadcastState();
    this.broadcast('expedition:start', launchPayload);
    this._emitEvent('expedition:start', launchPayload, this.peerId);
  }

  leave({ notify = true } = {}) {
    const oldRoom = this.roomId;
    const oldPeer = this.peerId;
    this.closed = true;
    this._stopPolling();

    for (const ch of this.channels.values()) {
      try { ch.close(); } catch { /* ignore */ }
    }
    this.channels.clear();
    for (const pc of this.pcs.values()) {
      try { pc.close(); } catch { /* ignore */ }
    }
    this.pcs.clear();

    if (notify && oldRoom && oldPeer) {
      signalPost('leave', { roomId: oldRoom, peerId: oldPeer }).catch(() => {});
    }

    this.roomId = null;
    this.peerId = null;
    this.hostPeerId = null;
    this.role = null;
    this.state = null;
    this.seenMsgIds.clear();
    this.seenQueue = [];
  }
}
