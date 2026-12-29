import { HEX_COLS, HEX_ROWS } from './constants.js';

/**
 * Гексагональная сетка 15×11 (odd-r, pointy-top).
 * Классический размер тактической арены HoMM 3.
 */
export function inHexBounds(q, r) {
  return q >= 0 && r >= 0 && q < HEX_COLS && r < HEX_ROWS;
}

export function offsetToCube(q, r) {
  const x = q - (r - (r & 1)) / 2;
  const z = r;
  const y = -x - z;
  return { x, y, z };
}

export function hexDistance(a, b) {
  const ac = offsetToCube(a.q, a.r);
  const bc = offsetToCube(b.q, b.r);
  return Math.max(Math.abs(ac.x - bc.x), Math.abs(ac.y - bc.y), Math.abs(ac.z - bc.z));
}

function cubeToOffset(x, z) {
  return { q: x + (z - (z & 1)) / 2, r: z };
}

function cubeRound(fx, fy, fz) {
  let rx = Math.round(fx);
  let ry = Math.round(fy);
  let rz = Math.round(fz);
  const dx = Math.abs(rx - fx);
  const dy = Math.abs(ry - fy);
  const dz = Math.abs(rz - fz);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

/**
 * Возвращает список промежуточных гексов между a и b (без самих a и b).
 */
export function getHexLine(a, b) {
  const ac = offsetToCube(a.q, a.r);
  const bc = offsetToCube(b.q, b.r);
  const dist = hexDistance(a, b);
  if (dist <= 1) return [];
  const out = [];
  const seen = new Set();
  for (let i = 1; i < dist; i++) {
    const t = i / dist;
    const c = cubeRound(
      ac.x + (bc.x - ac.x) * t + 1e-6,
      ac.y + (bc.y - ac.y) * t + 1e-6,
      ac.z + (bc.z - ac.z) * t - 2e-6
    );
    const off = cubeToOffset(c.x, c.z);
    if (!inHexBounds(off.q, off.r)) continue;
    const k = `${off.q},${off.r}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(off);
    }
  }
  return out;
}

export function getHexNeighbors(q, r) {
  const odd = r & 1;
  const deltas = odd
    ? [
        [1, 0],
        [1, -1],
        [0, -1],
        [-1, 0],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [0, -1],
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [0, 1],
      ];

  const out = [];
  for (const [dq, dr] of deltas) {
    const nq = q + dq;
    const nr = r + dr;
    if (inHexBounds(nq, nr)) out.push({ q: nq, r: nr });
  }
  return out;
}

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function getReachableHexes(start, maxSteps, blockedSet, canEnter = null) {
  const visited = new Map();
  const queue = [{ q: start.q, r: start.r, dist: 0 }];
  visited.set(hexKey(start.q, start.r), 0);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.dist >= maxSteps) continue;
    for (const n of getHexNeighbors(cur.q, cur.r)) {
      const k = hexKey(n.q, n.r);
      if (canEnter ? !canEnter(n.q, n.r) : blockedSet.has(k)) continue;
      if (visited.has(k)) continue;
      visited.set(k, cur.dist + 1);
      queue.push({ q: n.q, r: n.r, dist: cur.dist + 1 });
    }
  }

  visited.delete(hexKey(start.q, start.r));
  return visited;
}

/**
 * Достижимые гексы для летающего юнита: игнорирует препятствия и юнитов на пути,
 * проверяя только свободную точку приземления и дальность полёта.
 */
export function getFlyingReachableHexes(start, maxSteps, blockedSet, canEnter = null) {
  const visited = new Map();
  if (!start) return visited;
  const startKey = hexKey(start.q, start.r);
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let q = 0; q < HEX_COLS; q++) {
      const k = hexKey(q, r);
      if (k === startKey) continue;
      const dist = hexDistance(start, { q, r });
      if (dist > maxSteps) continue;
      if (canEnter ? !canEnter(q, r) : (blockedSet && blockedSet.has(k))) continue;
      visited.set(k, dist);
    }
  }
  return visited;
}

export function findHexPath(start, target, blockedSet, maxSteps = 20, canEnter = null) {
  if (!start || !target) return [];
  const startKey = hexKey(start.q, start.r);
  const targetKey = hexKey(target.q, target.r);
  if (startKey === targetKey) return [{ q: start.q, r: start.r }];

  const parent = new Map();
  const dist = new Map();
  const queue = [{ q: start.q, r: start.r, d: 0 }];
  dist.set(startKey, 0);
  parent.set(startKey, null);

  let found = false;
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.d >= maxSteps) continue;
    for (const n of getHexNeighbors(cur.q, cur.r)) {
      const k = hexKey(n.q, n.r);
      if (k !== targetKey && (canEnter ? !canEnter(n.q, n.r) : blockedSet.has(k))) continue;
      if (dist.has(k)) continue;
      dist.set(k, cur.d + 1);
      parent.set(k, cur);
      if (k === targetKey) {
        found = true;
        break;
      }
      queue.push({ q: n.q, r: n.r, d: cur.d + 1 });
    }
    if (found) break;
  }

  if (!found) return [{ q: start.q, r: start.r }, { q: target.q, r: target.r }];
  const path = [];
  let cur = { q: target.q, r: target.r };
  while (cur) {
    path.push({ q: cur.q, r: cur.r });
    cur = parent.get(hexKey(cur.q, cur.r));
  }
  path.reverse();
  return path;
}

export function findHexStepToward(start, target, blockedSet, maxSteps, canEnter = null, distFn = null) {
  const reachable = getReachableHexes(start, maxSteps, blockedSet, canEnter);
  const measure = distFn || ((q, r) => hexDistance({ q, r }, target));
  let best = null;
  let bestDist = measure(start.q, start.r);

  for (const [key] of reachable.entries()) {
    const [q, r] = key.split(',').map(Number);
    const d = measure(q, r);
    if (d < bestDist) {
      bestDist = d;
      best = { q, r };
    }
  }
  return best;
}

export function computeHexMetrics(canvasWidth, canvasHeight) {
  const padX = Math.max(22, canvasWidth * 0.04);
  const topReserve = Math.max(66, Math.min(138, canvasHeight * 0.2));
  const bottomReserve = Math.max(26, canvasHeight * 0.045);
  const availW = Math.max(260, canvasWidth - padX * 2);
  const availH = Math.max(180, canvasHeight - topReserve - bottomReserve);

  // Для odd-r pointy-top: ширина = (HEX_COLS + 0.5) * sqrt(3) * radius
  // Высота со сжатием перспективы yScale (как вид сверху под углом в HoMM 3)
  const yScale = 0.72;
  const rByW = availW / ((HEX_COLS + 0.5) * Math.sqrt(3));
  const rByH = availH / ((HEX_ROWS * 1.5 + 0.5) * yScale);
  const radius = Math.max(14, Math.min(rByW, rByH));

  const hexW = Math.sqrt(3) * radius;
  const hexH = 2 * radius * yScale;
  const rowStep = 1.5 * radius * yScale;

  const gridW = (HEX_COLS + 0.5) * hexW;
  const gridH = (HEX_ROWS - 1) * rowStep + hexH;

  const originX = (canvasWidth - gridW) / 2 + hexW / 2;
  const originY = topReserve + Math.max(0, (availH - gridH) / 2) + hexH / 2;

  return { radius, yScale, hexW, hexH, rowStep, originX, originY };
}

export function hexToPixel(q, r, m) {
  const x = m.originX + (q + (r & 1 ? 0.5 : 0)) * m.hexW;
  const y = m.originY + r * m.rowStep;
  return { x, y };
}

export function pixelToHex(px, py, m) {
  const yScale = m.yScale || 1;
  const dx = px - m.originX;
  const dy = (py - m.originY) / yScale;
  const qf = ((Math.sqrt(3) / 3) * dx - (1 / 3) * dy) / m.radius;
  const rf = ((2 / 3) * dy) / m.radius;
  const sf = -qf - rf;

  let rq = Math.round(qf);
  let rr = Math.round(rf);
  const rs = Math.round(sf);

  const dq = Math.abs(rq - qf);
  const dr = Math.abs(rr - rf);
  const ds = Math.abs(rs - sf);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;

  const q = rq + ((rr - (rr & 1)) >> 1);
  const r = rr;
  if (!inHexBounds(q, r)) return null;
  return { q, r };
}
