import { fbm2D, hash2, ridgeNoise2D } from './mapSprites.js';

/**
 * Панорамный экран города (Замок людей и Некрополис) в стиле HoMM3:
 * 1) Загружает цельные панорамы assets/sprites/towns/castle_full.png и necropolis_full.png.
 * 2) При отсутствии файла рисует многослойный атмосферный fallback с брусчаткой,
 *    неровным берегом реки с отражениями, коваными решётками, факелами и крепостной
 *    стеной с объёмными башнями и арочными воротами, сквозь которые проходит дорога.
 * 3) Непостроенные здания скрывает облаком тёмного тумана и строительной площадкой;
 *    при постройке/улучшении туман рассеивается со вспышкой света.
 */

export const CASTLE_SCENE_W = 960;
export const CASTLE_SCENE_H = 540;

const TOWN_PANORAMA_PATHS = {
  human: 'assets/sprites/towns/castle_full.png',
  undead: 'assets/sprites/towns/necropolis_full.png',
  elemental: 'assets/sprites/towns/elemental_full.png',
};

// Координаты { x, y, w, h } — центр и размер зоны здания в долях панорамы (16:9)
export const CASTLE_BUILDING_SPOTS = [
  { key: 'town_hall', label: 'Ратуша', x: 0.21, y: 0.44, w: 0.16, h: 0.24 },
  { key: 'royal_griffin', label: 'Башня грифонов', x: 0.13, y: 0.72, w: 0.12, h: 0.26 },
  { key: 'swordsman', label: 'Орденский зал', x: 0.3, y: 0.5, w: 0.1, h: 0.17 },
  { key: 'archangel', label: 'Небесный портал', x: 0.35, y: 0.31, w: 0.1, h: 0.22 },
  { key: 'seraph', label: 'Цитадель зари', x: 0.5, y: 0.19, w: 0.2, h: 0.33 },
  { key: 'infirmary', label: 'Лазарет', x: 0.5, y: 0.48, w: 0.14, h: 0.24 },
  { key: 'archer_servant', label: 'Стрельбище', x: 0.5, y: 0.83, w: 0.18, h: 0.2 },
  { key: 'chaplain', label: 'Монастырь', x: 0.67, y: 0.31, w: 0.14, h: 0.34 },
  { key: 'paladin', label: 'Конюшни ордена', x: 0.76, y: 0.5, w: 0.14, h: 0.18 },
  { key: 'mage_guild', label: 'Гильдия магов', x: 0.89, y: 0.29, w: 0.12, h: 0.42 },
  { key: 'militia', label: 'Казармы', x: 0.86, y: 0.77, w: 0.16, h: 0.24 },
];

export const UNDEAD_CASTLE_BUILDING_SPOTS = [
  { key: 'town_hall', label: 'Ратуша', x: 0.16, y: 0.34, w: 0.17, h: 0.44 },
  { key: 'ud_wraith', label: 'Гробница теней', x: 0.29, y: 0.56, w: 0.1, h: 0.28 },
  { key: 'ud_bone_dragon', label: 'Кладбище драконов', x: 0.36, y: 0.34, w: 0.18, h: 0.3 },
  { key: 'ud_vampire', label: 'Багровый особняк', x: 0.41, y: 0.6, w: 0.15, h: 0.23 },
  { key: 'ud_reaper', label: 'Цикл вечной ночи', x: 0.53, y: 0.18, w: 0.18, h: 0.34 },
  { key: 'infirmary', label: 'Лазарет', x: 0.53, y: 0.44, w: 0.14, h: 0.22 },
  { key: 'ud_zombie', label: 'Чумное кладбище', x: 0.5, y: 0.79, w: 0.22, h: 0.2 },
  { key: 'ud_lich', label: 'Мавзолей личей', x: 0.7, y: 0.29, w: 0.15, h: 0.28 },
  { key: 'ud_dread_knight', label: 'Зал погибели', x: 0.79, y: 0.46, w: 0.11, h: 0.18 },
  { key: 'mage_guild', label: 'Гильдия магов', x: 0.89, y: 0.28, w: 0.13, h: 0.44 },
  { key: 'ud_skeleton', label: 'Склеп костей', x: 0.86, y: 0.71, w: 0.14, h: 0.22 },
];

export const ELEMENTAL_CASTLE_BUILDING_SPOTS = [
  { key: 'town_hall', label: 'Ратуша', x: 0.35, y: 0.38, w: 0.14, h: 0.24 },
  { key: 'el_earth', label: 'Монолит земли', x: 0.14, y: 0.41, w: 0.12, h: 0.26 },
  { key: 'el_energy', label: 'Алтарь энергии', x: 0.25, y: 0.45, w: 0.10, h: 0.22 },
  { key: 'el_storm', label: 'Чертог бури', x: 0.13, y: 0.64, w: 0.13, h: 0.18 },
  { key: 'el_phoenix', label: 'Погребальный пик', x: 0.51, y: 0.17, w: 0.16, h: 0.29 },
  { key: 'infirmary', label: 'Лазарет', x: 0.52, y: 0.43, w: 0.12, h: 0.22 },
  { key: 'el_water', label: 'Алтарь воды', x: 0.67, y: 0.61, w: 0.12, h: 0.20 },
  { key: 'el_fire', label: 'Алтарь огня', x: 0.70, y: 0.41, w: 0.12, h: 0.18 },
  { key: 'el_air', label: 'Алтарь воздуха', x: 0.81, y: 0.42, w: 0.12, h: 0.22 },
  { key: 'mage_guild', label: 'Гильдия магов', x: 0.90, y: 0.23, w: 0.10, h: 0.34 },
  { key: 'el_pixie', label: 'Роща фей', x: 0.82, y: 0.61, w: 0.14, h: 0.18 },
];

export function getCastleBuildingSpots(faction = 'human') {
  if (faction === 'undead') return UNDEAD_CASTLE_BUILDING_SPOTS;
  if (faction === 'elemental') return ELEMENTAL_CASTLE_BUILDING_SPOTS;
  return CASTLE_BUILDING_SPOTS;
}

// Загрузка и кэш панорамных изображений
const panoramaCache = {
  human: { status: 'idle', img: null },
  undead: { status: 'idle', img: null },
  elemental: { status: 'idle', img: null },
};

function ensurePanoramaLoaded(faction = 'human') {
  const key = faction === 'undead' ? 'undead' : faction === 'elemental' ? 'elemental' : 'human';
  const entry = panoramaCache[key];
  if (entry.status !== 'idle' || typeof Image === 'undefined') return entry;
  entry.status = 'loading';
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    entry.img = img;
    entry.status = 'ready';
  };
  img.onerror = () => {
    entry.img = null;
    entry.status = 'error';
  };
  img.src = TOWN_PANORAMA_PATHS[key];
  return entry;
}

export function preloadTownPanoramas() {
  ensurePanoramaLoaded('human');
  ensurePanoramaLoaded('undead');
  ensurePanoramaLoaded('elemental');
}

// Эффект вспышки света и рассеивания тумана при постройке / улучшении здания
const REVEAL_DURATION_MS = 1150;
const revealFlashes = new Map(); // key -> startMs

export function triggerBuildingRevealFlash(buildingKey) {
  if (!buildingKey) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  revealFlashes.set(buildingKey, now);
}

let cachedFallbackHuman = null;
let cachedFallbackUndead = null;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

// ---------- Вспомогательные функции отрисовки атмосферного fallback ----------

function drawCoverImage(ctx, img, W, H) {
  const iw = img.naturalWidth || img.width || W;
  const ih = img.naturalHeight || img.height || H;
  const scale = Math.max(W / iw, H / ih);
  const sw = W / scale;
  const sh = H / scale;
  const sx = (iw - sw) * 0.5;
  const sy = (ih - sh) * 0.5;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
}

function drawStoneRect(ctx, x, y, w, h, seed = 1, tone = 'limestone') {
  const palette =
    tone === 'obsidian'
      ? { lo: [30, 36, 42], hi: [56, 66, 74], mortar: 'rgba(8, 12, 16, 0.8)' }
      : tone === 'dark'
        ? { lo: [56, 56, 50], hi: [92, 88, 76], mortar: 'rgba(20, 18, 14, 0.72)' }
        : tone === 'warm'
          ? { lo: [118, 98, 70], hi: [172, 148, 110], mortar: 'rgba(48, 36, 22, 0.56)' }
          : tone === 'arcane'
            ? { lo: [62, 72, 88], hi: [106, 118, 136], mortar: 'rgba(20, 24, 34, 0.68)' }
            : { lo: [98, 92, 78], hi: [152, 140, 118], mortar: 'rgba(38, 32, 24, 0.6)' };

  const g = ctx.createLinearGradient(x, y, x + w, y + h * 0.45);
  g.addColorStop(0, `rgb(${palette.hi[0]},${palette.hi[1]},${palette.hi[2]})`);
  g.addColorStop(0.55, `rgb(${Math.round(lerp(palette.hi[0], palette.lo[0], 0.45))},${Math.round(lerp(palette.hi[1], palette.lo[1], 0.45))},${Math.round(lerp(palette.hi[2], palette.lo[2], 0.45))})`);
  g.addColorStop(1, `rgb(${palette.lo[0]},${palette.lo[1]},${palette.lo[2]})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  const rowH = Math.max(5, Math.min(8, Math.round(h / 7)));
  const brickW = Math.max(9, rowH * 2);
  let row = 0;
  for (let by = y; by < y + h - 1; by += rowH) {
    const bh = Math.min(rowH, y + h - by);
    const shift = (row & 1) * (brickW * 0.5);
    for (let bx = x - shift; bx < x + w; bx += brickW) {
      const rx = Math.max(x, bx);
      const rw = Math.min(x + w, bx + brickW) - rx;
      if (rw <= 1) continue;
      const n = hash2(Math.floor(bx / brickW), row, seed);
      const shade = (n - 0.5) * 0.16;
      const lightBias = 0.08 * (1 - (rx - x) / Math.max(1, w));
      const a = clamp(Math.abs(shade + lightBias), 0.02, 0.24);
      ctx.fillStyle = shade + lightBias > 0 ? `rgba(255, 240, 200, ${a})` : `rgba(10, 12, 16, ${a})`;
      ctx.fillRect(rx, by, rw, bh);
      ctx.strokeStyle = palette.mortar;
      ctx.lineWidth = 0.85;
      ctx.strokeRect(rx + 0.3, by + 0.3, Math.max(0.5, rw - 0.6), Math.max(0.5, bh - 0.6));
    }
    row += 1;
  }
}

function drawCrenellations(ctx, x, y, w, count = 6, h = 6, isUndead = false) {
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const mx = x + i * step + 1;
    const mw = Math.max(3, step * 0.58);
    ctx.fillStyle = isUndead ? '#38444b' : '#a2947a';
    if (isUndead) {
      ctx.beginPath();
      ctx.moveTo(mx, y);
      ctx.lineTo(mx, y - h * 0.72);
      ctx.lineTo(mx + mw * 0.5, y - h * 1.35);
      ctx.lineTo(mx + mw, y - h * 0.72);
      ctx.lineTo(mx + mw, y);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(mx, y - h, mw, h);
      ctx.fillStyle = 'rgba(250, 232, 186, 0.45)';
      ctx.fillRect(mx, y - h, mw, 1.4);
    }
  }
}

function drawCylindricalTower(ctx, cx, baseY, width, height, isUndead = false, seed = 1) {
  const x = cx - width * 0.5;
  const topY = baseY - height;
  const cg = ctx.createLinearGradient(x, topY, x + width, topY);
  if (isUndead) {
    cg.addColorStop(0, '#46545e');
    cg.addColorStop(0.28, '#323e46');
    cg.addColorStop(0.75, '#1e262b');
    cg.addColorStop(1, '#12181c');
  } else {
    cg.addColorStop(0, '#d8c59e');
    cg.addColorStop(0.25, '#b6a381');
    cg.addColorStop(0.72, '#7d6e54');
    cg.addColorStop(1, '#4f4433');
  }
  ctx.fillStyle = cg;
  ctx.fillRect(x, topY, width, height);

  // Горизонтальные швы кладки с закруглением
  ctx.strokeStyle = isUndead ? 'rgba(8, 12, 16, 0.55)' : 'rgba(42, 32, 20, 0.42)';
  ctx.lineWidth = 0.85;
  for (let ry = topY + 7; ry < baseY - 2; ry += 7) {
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.quadraticCurveTo(cx, ry + 2.5, x + width, ry);
    ctx.stroke();
    if (hash2(cx, ry, seed) > 0.52) {
      ctx.beginPath();
      ctx.moveTo(x + width * 0.35, ry - 7);
      ctx.lineTo(x + width * 0.35, ry);
      ctx.stroke();
    }
  }

  // Корона башни (машикули + зубцы)
  const capW = width * 1.18;
  const capX = cx - capW * 0.5;
  ctx.fillStyle = isUndead ? '#2b363d' : '#8d7d62';
  ctx.fillRect(capX, topY - 5, capW, 9);
  ctx.fillStyle = isUndead ? 'rgba(130, 210, 205, 0.2)' : 'rgba(255, 232, 180, 0.35)';
  ctx.fillRect(capX, topY - 5, capW, 1.5);
  drawCrenellations(ctx, capX, topY - 5, capW, 5, isUndead ? 7 : 6, isUndead);

  // Узкие бойницы
  ctx.fillStyle = isUndead ? '#0c1418' : '#1e1610';
  ctx.fillRect(cx - 2, topY + height * 0.22, 4, 12);
  ctx.fillRect(cx - 2, topY + height * 0.58, 4, 10);
  if (isUndead) {
    ctx.fillStyle = 'rgba(98, 224, 214, 0.55)';
    ctx.fillRect(cx - 1, topY + height * 0.22 + 2, 2, 8);
  }
}

function drawCobblestoneRoad(ctx, pts, widthStart, widthEnd, isUndead = false, seed = 1) {
  const steps = 26;
  const samplePt = (t) => {
    const it = 1 - t;
    const [p0, p1, p2, p3] = pts;
    const x = it * it * it * p0[0] + 3 * it * it * t * p1[0] + 3 * it * t * t * p2[0] + t * t * t * p3[0];
    const y = it * it * it * p0[1] + 3 * it * it * t * p1[1] + 3 * it * t * t * p2[1] + t * t * t * p3[1];
    return [x, y];
  };
  const left = [];
  const right = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = samplePt(t);
    const [nx, ny] = samplePt(Math.min(1, t + 0.02));
    const dx = nx - x;
    const dy = ny - y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const w = lerp(widthStart, widthEnd, t) * 0.5;
    left.push([x + px * w, y + py * w]);
    right.push([x - px * w, y - py * w]);
  }

  ctx.save();
  ctx.beginPath();
  left.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();

  // База дороги (раствор между камнями)
  ctx.fillStyle = isUndead ? '#1d2629' : '#4a3d2a';
  ctx.fill();
  ctx.clip();

  // Фактурная брусчатка
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const cols = Math.max(4, Math.round(lerp(widthStart, widthEnd, t) / 13));
    const l0 = left[i];
    const r0 = right[i];
    const l1 = left[i + 1];
    const r1 = right[i + 1];
    for (let j = 0; j < cols; j++) {
      const u0 = (j + 0.08) / cols;
      const u1 = (j + 0.92) / cols;
      const x00 = lerp(l0[0], r0[0], u0);
      const y00 = lerp(l0[1], r0[1], u0);
      const x10 = lerp(l0[0], r0[0], u1);
      const y10 = lerp(l0[1], r0[1], u1);
      const x11 = lerp(l1[0], r1[0], u1);
      const y11 = lerp(l1[1], r1[1], u1);
      const x01 = lerp(l1[0], r1[0], u0);
      const y01 = lerp(l1[1], r1[1], u0);
      const n = hash2(i, j, seed);
      const lum = isUndead ? Math.round(lerp(42, 74, n)) : Math.round(lerp(116, 162, n));
      ctx.fillStyle = isUndead
        ? `rgb(${lum - 6},${lum},${lum + 4})`
        : `rgb(${lum},${Math.round(lum * 0.88)},${Math.round(lum * 0.68)})`;
      ctx.beginPath();
      ctx.moveTo(x00, y00);
      ctx.lineTo(x10, y10);
      ctx.lineTo(x11, y11);
      ctx.lineTo(x01, y01);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isUndead ? 'rgba(10,14,16,0.62)' : 'rgba(42,32,20,0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Низкий бордюр вдоль дороги
  ctx.strokeStyle = isUndead ? '#2f3a3f' : '#857458';
  ctx.lineWidth = 4;
  ctx.beginPath();
  left.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.beginPath();
  right.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function drawWroughtIronFence(ctx, x0, y0, x1, y1, posts = 14) {
  ctx.save();
  ctx.strokeStyle = '#121619';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 8);
  ctx.lineTo(x1, y1 - 8);
  ctx.moveTo(x0, y0 - 20);
  ctx.lineTo(x1, y1 - 20);
  ctx.stroke();

  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const px = lerp(x0, x1, t);
    const py = lerp(y0, y1, t);
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? '#0c1012' : '#1b2226';
    ctx.lineWidth = isMajor ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.moveTo(px, py + 2);
    ctx.lineTo(px, py - (isMajor ? 28 : 24));
    ctx.stroke();
    // Пика
    ctx.fillStyle = '#2e383d';
    ctx.beginPath();
    ctx.moveTo(px, py - (isMajor ? 33 : 27));
    ctx.lineTo(px - 2.4, py - (isMajor ? 26 : 22));
    ctx.lineTo(px + 2.4, py - (isMajor ? 26 : 22));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawRiverBankAndWater(ctx, W, H, isUndead = false, t = 0) {
  ctx.save();
  // Неровная скалистая береговая линия в левом нижнем углу
  const shorePts = [
    [0, H * 0.68],
    [W * 0.06, H * 0.72],
    [W * 0.13, H * 0.71],
    [W * 0.21, H * 0.78],
    [W * 0.27, H * 0.85],
    [W * 0.35, H * 0.91],
    [W * 0.42, H],
    [0, H],
  ];
  ctx.beginPath();
  shorePts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const wg = ctx.createLinearGradient(0, H * 0.7, W * 0.32, H);
  if (isUndead) {
    wg.addColorStop(0, '#102429');
    wg.addColorStop(0.55, '#1e4c50');
    wg.addColorStop(1, '#3ca09a');
  } else {
    wg.addColorStop(0, '#1e353d');
    wg.addColorStop(0.52, '#355c67');
    wg.addColorStop(1, '#688c92');
  }
  ctx.fillStyle = wg;
  ctx.fill();

  // Мерцающие отражения в воде
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    const ry = H * (0.74 + i * 0.017);
    const rx = (hash2(i, 7, isUndead ? 9 : 3) * W * 0.28) + Math.sin(t * 1.4 + i) * 7;
    const rw = 26 + hash2(i, 19, 5) * 44;
    ctx.strokeStyle = isUndead
      ? `rgba(148, 248, 238, ${0.14 + 0.1 * Math.sin(t * 2 + i)})`
      : `rgba(242, 228, 186, ${0.14 + 0.08 * Math.sin(t * 1.8 + i)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + rw, ry);
    ctx.stroke();
  }
  ctx.restore();

  // Камни по неровному берегу
  for (let i = 0; i < shorePts.length - 2; i++) {
    const [sx, sy] = shorePts[i];
    ctx.fillStyle = isUndead ? '#253036' : '#5f5848';
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 6);
    ctx.lineTo(sx - 5, sy - 8 - (i % 2) * 5);
    ctx.lineTo(sx + 9, sy - 5);
    ctx.lineTo(sx + 16, sy + 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawFortifiedWallAndGate(ctx, W, H, isUndead = false) {
  const wallTopY = H * 0.56;
  const wallH = H * 0.145;
  const gateCx = W * 0.65;
  const gateW = W * 0.135;
  const gateArchW = gateW * 0.56;
  const gateArchH = wallH * 0.88;
  const tone = isUndead ? 'obsidian' : 'limestone';

  // Левое и правое крылья крепостной стены
  drawStoneRect(ctx, W * 0.08, wallTopY, gateCx - gateW * 0.5 - W * 0.08, wallH, 101, tone);
  drawStoneRect(ctx, gateCx + gateW * 0.5, wallTopY, W * 0.94 - (gateCx + gateW * 0.5), wallH, 102, tone);
  drawCrenellations(ctx, W * 0.08, wallTopY, gateCx - gateW * 0.5 - W * 0.08, 18, isUndead ? 8 : 6, isUndead);
  drawCrenellations(ctx, gateCx + gateW * 0.5, wallTopY, W * 0.94 - (gateCx + gateW * 0.5), 10, isUndead ? 8 : 6, isUndead);

  // Надвратная арка (дорога проходит СКВОЗЬ проём ворот!)
  const gx = gateCx - gateW * 0.5;
  const gy = wallTopY - H * 0.04;
  const gh = wallH + H * 0.04;
  drawStoneRect(ctx, gx, gy, gateW, gh, 103, isUndead ? 'arcane' : 'warm');
  drawCrenellations(ctx, gx, gy, gateW, 6, isUndead ? 9 : 7, isUndead);

  // Тёмный сводчатый проём ворот с кованой решёткой (portcullis)
  const archX = gateCx - gateArchW * 0.5;
  const archBottom = wallTopY + wallH;
  const archTop = archBottom - gateArchH;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(archX, archBottom + 1);
  ctx.lineTo(archX, archTop + gateArchW * 0.5);
  ctx.quadraticCurveTo(gateCx, archTop - 10, archX + gateArchW, archTop + gateArchW * 0.5);
  ctx.lineTo(archX + gateArchW, archBottom + 1);
  ctx.closePath();
  const ag = ctx.createLinearGradient(0, archTop, 0, archBottom);
  ag.addColorStop(0, '#07090b');
  ag.addColorStop(0.55, isUndead ? '#121d21' : '#1b1610');
  ag.addColorStop(1, isUndead ? '#293538' : '#584b36');
  ctx.fillStyle = ag;
  ctx.fill();
  ctx.clip();

  // Поднятая кованая решётка в верхней части арки
  ctx.strokeStyle = '#1d2226';
  ctx.lineWidth = 2.4;
  for (let bx = archX + 6; bx < archX + gateArchW - 3; bx += 9) {
    ctx.beginPath();
    ctx.moveTo(bx, archTop - 6);
    ctx.lineTo(bx, archTop + gateArchH * 0.36);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(archX, archTop + gateArchH * 0.16);
  ctx.lineTo(archX + gateArchW, archTop + gateArchH * 0.16);
  ctx.moveTo(archX, archTop + gateArchH * 0.32);
  ctx.lineTo(archX + gateArchW, archTop + gateArchH * 0.32);
  ctx.stroke();
  ctx.restore();

  // Каменная окантовка арки
  ctx.strokeStyle = isUndead ? '#506068' : '#c9b489';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(archX, archBottom);
  ctx.lineTo(archX, archTop + gateArchW * 0.5);
  ctx.quadraticCurveTo(gateCx, archTop - 10, archX + gateArchW, archTop + gateArchW * 0.5);
  ctx.lineTo(archX + gateArchW, archBottom);
  ctx.stroke();

  // Объёмные фланкирующие башни
  drawCylindricalTower(ctx, W * 0.1, wallTopY + wallH, 34, wallH + 46, isUndead, 11);
  drawCylindricalTower(ctx, W * 0.34, wallTopY + wallH, 38, wallH + 54, isUndead, 12);
  drawCylindricalTower(ctx, gateCx - gateW * 0.5, wallTopY + wallH, 40, wallH + 62, isUndead, 13);
  drawCylindricalTower(ctx, gateCx + gateW * 0.5, wallTopY + wallH, 40, wallH + 62, isUndead, 14);
  drawCylindricalTower(ctx, W * 0.91, wallTopY + wallH, 34, wallH + 46, isUndead, 15);
}

function drawTorch(ctx, x, y, t, isUndead = false, seed = 1) {
  const fl = 0.85 + Math.sin(t * 9.5 + seed * 3.1) * 0.15;
  // Кованый кронштейн / жаровня
  ctx.strokeStyle = '#181c20';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x, y + 12);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.fillStyle = '#252a2e';
  ctx.beginPath();
  ctx.moveTo(x - 5, y + 2);
  ctx.lineTo(x + 5, y + 2);
  ctx.lineTo(x + 3, y + 6);
  ctx.lineTo(x - 3, y + 6);
  ctx.closePath();
  ctx.fill();

  // Ореол света
  const radius = (isUndead ? 26 : 30) * fl;
  const gg = ctx.createRadialGradient(x, y - 2, 1, x, y - 2, radius);
  if (isUndead) {
    gg.addColorStop(0, 'rgba(218, 255, 248, 0.9)');
    gg.addColorStop(0.32, 'rgba(92, 232, 214, 0.45)');
    gg.addColorStop(1, 'rgba(30, 120, 118, 0)');
  } else {
    gg.addColorStop(0, 'rgba(255, 248, 200, 0.95)');
    gg.addColorStop(0.35, 'rgba(255, 166, 48, 0.48)');
    gg.addColorStop(1, 'rgba(200, 80, 12, 0)');
  }
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(x, y - 2, radius, 0, Math.PI * 2);
  ctx.fill();

  // Язычок пламени
  const sway = Math.sin(t * 11 + seed) * 1.8;
  ctx.fillStyle = isUndead ? '#9cfdf3' : '#ffd25a';
  ctx.beginPath();
  ctx.moveTo(x - 3.5, y + 1);
  ctx.quadraticCurveTo(x + sway, y - 10 * fl, x + 3.5, y + 1);
  ctx.closePath();
  ctx.fill();
}

function drawGothicSilhouette(ctx, cx, baseY, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, baseY);
  ctx.lineTo(cx - w * 0.46, baseY - h * 0.45);
  ctx.lineTo(cx - w * 0.3, baseY - h * 0.62);
  ctx.lineTo(cx - w * 0.24, baseY - h * 0.48);
  ctx.lineTo(cx - w * 0.14, baseY - h * 0.78);
  ctx.lineTo(cx, baseY - h);
  ctx.lineTo(cx + w * 0.14, baseY - h * 0.78);
  ctx.lineTo(cx + w * 0.24, baseY - h * 0.48);
  ctx.lineTo(cx + w * 0.3, baseY - h * 0.62);
  ctx.lineTo(cx + w * 0.46, baseY - h * 0.45);
  ctx.lineTo(cx + w * 0.5, baseY);
  ctx.closePath();
  ctx.fill();
}

function bakeFallbackBackdrop(isUndead = false) {
  const W = CASTLE_SCENE_W;
  const H = CASTLE_SCENE_H;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!c) return null;
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // 1) Небо + свечение светила
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.58);
  if (isUndead) {
    sky.addColorStop(0, '#0d161e');
    sky.addColorStop(0.5, '#1c2f37');
    sky.addColorStop(1, '#3b5d5e');
  } else {
    sky.addColorStop(0, '#364d61');
    sky.addColorStop(0.45, '#7c877c');
    sky.addColorStop(0.85, '#c9ab78');
    sky.addColorStop(1, '#e8cfa0');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const orbX = isUndead ? W * 0.24 : W * 0.78;
  const orbY = H * 0.18;
  const glow = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, 240);
  glow.addColorStop(0, isUndead ? 'rgba(210, 252, 246, 0.85)' : 'rgba(255, 244, 200, 0.85)');
  glow.addColorStop(0.32, isUndead ? 'rgba(100, 218, 208, 0.28)' : 'rgba(244, 198, 112, 0.3)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 240, 0, Math.PI * 2);
  ctx.fill();
  if (isUndead) {
    ctx.fillStyle = '#dcfbf7';
    ctx.beginPath();
    ctx.arc(orbX, orbY, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2) Многослойные горы и дальние готические/крепостные силуэты
  for (let layer = 0; layer < 2; layer++) {
    const baseY = layer === 0 ? H * 0.42 : H * 0.5;
    const amp = layer === 0 ? 115 : 70;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) {
      const r = ridgeNoise2D(x * (layer === 0 ? 0.005 : 0.0075), layer * 3.1, (isUndead ? 53 : 31) + layer * 17, 3);
      ctx.lineTo(x, baseY - r * amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = isUndead
      ? layer === 0 ? '#23323a' : '#182226'
      : layer === 0 ? '#5c6970' : '#404c42';
    ctx.fill();
  }

  // Силуэты зданий цитадели на холме
  drawGothicSilhouette(ctx, W * 0.52, H * 0.54, 175, 220, isUndead ? '#172026' : '#857762');
  drawGothicSilhouette(ctx, W * 0.22, H * 0.56, 130, 155, isUndead ? '#1d272e' : '#7a6c56');
  drawGothicSilhouette(ctx, W * 0.72, H * 0.55, 135, 170, isUndead ? '#1b242b' : '#7c6e58');
  drawGothicSilhouette(ctx, W * 0.89, H * 0.56, 86, 210, isUndead ? '#151d23' : '#6c6252');

  // 3) Фактурная земля долины
  const groundTop = Math.floor(H * 0.5);
  const img = ctx.createImageData(W, H - groundTop);
  const d = img.data;
  for (let py = groundTop; py < H; py++) {
    const v = (py - groundTop) / (H - groundTop);
    for (let px = 0; px < W; px++) {
      const n1 = fbm2D(px * 0.02, py * 0.035, isUndead ? 131 : 101, 3);
      const grain = (hash2(px, py, 307) - 0.5) * 14;
      const shade = 0.68 + (1 - v) * 0.26;
      const r = (isUndead ? lerp(24, 52, n1) : lerp(48, 104, n1)) * shade + grain;
      const g = (isUndead ? lerp(32, 66, n1) : lerp(64, 122, n1)) * shade + grain;
      const b = (isUndead ? lerp(36, 70, n1) : lerp(32, 58, n1)) * shade + grain;
      const idx = ((py - groundTop) * W + px) * 4;
      d[idx] = clamp(Math.round(r), 0, 255);
      d[idx + 1] = clamp(Math.round(g), 0, 255);
      d[idx + 2] = clamp(Math.round(b), 0, 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, groundTop);

  // 4) Внутренняя дорога (ЗА стеной, уходит в проём ворот!)
  drawCobblestoneRoad(
    ctx,
    [
      [W * 0.52, H * 0.46],
      [W * 0.54, H * 0.54],
      [W * 0.61, H * 0.58],
      [W * 0.65, H * 0.68],
    ],
    22,
    46,
    isUndead,
    21
  );

  // 5) Крепостная стена с объёмными башнями и арочными воротами
  drawFortifiedWallAndGate(ctx, W, H, isUndead);

  // 6) Внешняя брусчатая дорога (выходит ИЗ арки ворот вниз вправо!)
  drawCobblestoneRoad(
    ctx,
    [
      [W * 0.65, H * 0.705],
      [W * 0.66, H * 0.79],
      [W * 0.62, H * 0.88],
      [W * 0.58, H],
    ],
    54,
    98,
    isUndead,
    43
  );

  // 7) Кованые ограды у двора/кладбища
  drawWroughtIronFence(ctx, W * 0.34, H * 0.84, W * 0.56, H * 0.88, 16);
  if (isUndead) {
    drawWroughtIronFence(ctx, W * 0.71, H * 0.84, W * 0.94, H * 0.81, 14);
  }

  // Тонкая виньетка
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, W * 0.3, W * 0.5, H * 0.5, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, isUndead ? 'rgba(4, 10, 14, 0.58)' : 'rgba(14, 12, 8, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (isUndead) cachedFallbackUndead = c;
  else cachedFallbackHuman = c;
  return c;
}

// ---------- Туман, строительная площадка, вспышка открытия и подсветка ----------

function drawUnbuiltFogOverlay(ctx, sp, W, H, t, isUndead, alphaMult = 1, expandMult = 1) {
  if (alphaMult <= 0.01) return;
  const cx = sp.x * W;
  const cy = sp.y * H;
  const bw = sp.w * W * expandMult;
  const bh = sp.h * H * expandMult;
  const seed = sp.key.split('').reduce((s, ch) => s + ch.charCodeAt(0), 0);

  ctx.save();
  ctx.globalAlpha = clamp(alphaMult, 0, 1);

  // 1) Мягкое облако тёмного тумана, скрывающее готовое здание на панораме
  const puffCount = 9;
  for (let i = 0; i < puffCount; i++) {
    const ang = (i / puffCount) * Math.PI * 2 + seed * 0.17;
    const radX = (0.14 + hash2(i, seed, 3) * 0.24) * bw;
    const radY = (0.12 + hash2(i, seed, 7) * 0.24) * bh;
    const driftX = Math.sin(t * 0.7 + i * 1.4 + seed) * 5;
    const driftY = Math.cos(t * 0.55 + i * 1.1) * 3;
    const px = cx + Math.cos(ang) * radX + driftX;
    const py = cy + Math.sin(ang) * radY + driftY;
    const r = Math.max(bw, bh) * (0.34 + hash2(i, seed, 11) * 0.18);

    const fg = ctx.createRadialGradient(px, py, r * 0.1, px, py, r);
    if (isUndead) {
      fg.addColorStop(0, 'rgba(14, 22, 28, 0.96)');
      fg.addColorStop(0.55, 'rgba(22, 34, 42, 0.86)');
      fg.addColorStop(1, 'rgba(22, 34, 42, 0)');
    } else {
      fg.addColorStop(0, 'rgba(30, 32, 28, 0.94)');
      fg.addColorStop(0.55, 'rgba(44, 42, 34, 0.82)');
      fg.addColorStop(1, 'rgba(44, 42, 34, 0)');
    }
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Плотное центральное ядро тумана
  const coreR = Math.max(bw, bh) * 0.58;
  const cg = ctx.createRadialGradient(cx, cy, coreR * 0.12, cx, cy, coreR);
  if (isUndead) {
    cg.addColorStop(0, 'rgba(12, 18, 24, 0.95)');
    cg.addColorStop(0.62, 'rgba(24, 38, 46, 0.8)');
    cg.addColorStop(1, 'rgba(24, 38, 46, 0)');
  } else {
    cg.addColorStop(0, 'rgba(28, 26, 20, 0.92)');
    cg.addColorStop(0.62, 'rgba(48, 42, 30, 0.78)');
    cg.addColorStop(1, 'rgba(48, 42, 30, 0)');
  }
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(cx, cy, bw * 0.58, bh * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2) Аккуратная строительная площадка с пунктирным контуром у основания
  const padW = Math.min(bw * 0.72, 118);
  const padH = Math.max(20, Math.min(bh * 0.28, 34));
  const padY = cy + bh * 0.14;

  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = isUndead ? 'rgba(130, 232, 222, 0.6)' : 'rgba(236, 200, 116, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(cx - padW * 0.5, padY - padH * 0.5, padW, padH, 6);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = isUndead ? 'rgba(16, 28, 34, 0.5)' : 'rgba(40, 32, 20, 0.45)';
  ctx.fill();
  ctx.restore();

  // Мини-строительные леса и стопка камней внутри контура
  const scX = cx - padW * 0.24;
  const scY = padY - padH * 0.28;
  ctx.strokeStyle = '#755332';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(scX, padY + padH * 0.22);
  ctx.lineTo(scX, scY - 10);
  ctx.moveTo(scX + 26, padY + padH * 0.22);
  ctx.lineTo(scX + 26, scY - 10);
  ctx.moveTo(scX - 3, scY - 2);
  ctx.lineTo(scX + 29, scY - 2);
  ctx.moveTo(scX - 3, scY + 6);
  ctx.lineTo(scX + 29, scY + 6);
  ctx.stroke();

  ctx.fillStyle = isUndead ? '#64767e' : '#a89a7f';
  ctx.fillRect(cx + padW * 0.08, padY - 2, 16, 8);
  ctx.fillStyle = isUndead ? '#7d929b' : '#c4b698';
  ctx.fillRect(cx + padW * 0.12, padY - 8, 11, 6);

  ctx.restore();
}

function drawRevealFlashEffect(ctx, sp, W, H, progress, isUndead) {
  const cx = sp.x * W;
  const cy = sp.y * H;
  const maxR = Math.max(sp.w * W, sp.h * H) * 0.92;
  const e = easeOutCubic(progress);
  const fade = Math.max(0, 1 - progress);

  ctx.save();
  // Вспышка света
  const r = maxR * (0.28 + e * 0.95);
  const fg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
  if (isUndead) {
    fg.addColorStop(0, `rgba(232, 255, 252, ${fade * 0.95})`);
    fg.addColorStop(0.38, `rgba(104, 240, 224, ${fade * 0.65})`);
    fg.addColorStop(1, 'rgba(64, 190, 180, 0)');
  } else {
    fg.addColorStop(0, `rgba(255, 252, 224, ${fade * 0.95})`);
    fg.addColorStop(0.38, `rgba(255, 212, 98, ${fade * 0.68})`);
    fg.addColorStop(1, 'rgba(240, 178, 54, 0)');
  }
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Кольцо рассеивания
  ctx.strokeStyle = isUndead ? `rgba(162, 252, 242, ${fade * 0.7})` : `rgba(255, 232, 148, ${fade * 0.75})`;
  ctx.lineWidth = 3 * fade + 0.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, maxR * (0.35 + e * 0.68), maxR * (0.24 + e * 0.48), 0, 0, Math.PI * 2);
  ctx.stroke();

  // Поднимающиеся искры
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + progress * 0.8;
    const dist = maxR * (0.2 + e * 0.65);
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist * 0.7 - e * 24;
    ctx.fillStyle = isUndead ? `rgba(196, 255, 248, ${fade})` : `rgba(255, 240, 168, ${fade})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawZoneHighlight(ctx, sp, W, H, isSelected, isHovered, t) {
  if (!isSelected && !isHovered) return;
  const cx = sp.x * W;
  const cy = sp.y * H;
  const bw = sp.w * W;
  const bh = sp.h * H;
  const pulse = 0.85 + Math.sin(t * 4) * 0.15;

  ctx.save();
  const rg = ctx.createRadialGradient(cx, cy, Math.min(bw, bh) * 0.15, cx, cy, Math.max(bw, bh) * 0.68);
  rg.addColorStop(0, `rgba(255, 224, 112, ${(isSelected ? 0.24 : 0.18) * pulse})`);
  rg.addColorStop(1, 'rgba(255, 210, 84, 0)');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.ellipse(cx, cy, bw * 0.62, bh * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isSelected ? 'rgba(255, 226, 122, 0.92)' : 'rgba(255, 218, 108, 0.78)';
  ctx.lineWidth = isSelected ? 2.4 : 1.8;
  ctx.shadowColor = 'rgba(255, 208, 72, 0.8)';
  ctx.shadowBlur = isSelected ? 12 : 8;
  ctx.beginPath();
  ctx.roundRect(cx - bw * 0.48, cy - bh * 0.48, bw * 0.96, bh * 0.96, 10);
  ctx.stroke();
  ctx.restore();
}

// ---------- Главная функция отрисовки экрана города ----------

export function renderCastleSceneCanvas(canvas, castleObj, selectedKey = null, timeSec = 0, hoveredKey = null) {
  if (!canvas || !castleObj) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = CASTLE_SCENE_W;
  const H = CASTLE_SCENE_H;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const isUndead = castleObj.faction === 'undead';
  const isElemental = castleObj.faction === 'elemental';
  const factionKey = isUndead ? 'undead' : isElemental ? 'elemental' : 'human';
  const pano = ensurePanoramaLoaded(factionKey);
  const usingPanorama = pano.status === 'ready' && Boolean(pano.img);

  // 1) Цельная панорама города (или атмосферный fallback)
  if (usingPanorama) {
    drawCoverImage(ctx, pano.img, W, H);
  } else {
    const bg = isUndead
      ? cachedFallbackUndead || bakeFallbackBackdrop(true)
      : cachedFallbackHuman || bakeFallbackBackdrop(false);
    if (bg) {
      ctx.drawImage(bg, 0, 0, W, H);
      if (isElemental) {
        ctx.save();
        ctx.fillStyle = 'rgba(42, 168, 224, 0.2)';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = isUndead ? '#152024' : isElemental ? '#142c44' : '#3a4638';
      ctx.fillRect(0, 0, W, H);
    }
    // Неровный берег реки с живыми отражениями и факелами у ворот (только на fallback)
    drawRiverBankAndWater(ctx, W, H, isUndead, timeSec);
    drawTorch(ctx, W * 0.59, H * 0.67, timeSec, isUndead, 1);
    drawTorch(ctx, W * 0.71, H * 0.67, timeSec, isUndead, 2);
    drawTorch(ctx, W * 0.44, H * 0.85, timeSec, isUndead, 3);
  }

  // 2) Живая атмосфера поверх сцены (дымка и блики воды)
  ctx.save();
  ctx.fillStyle = isUndead
    ? 'rgba(116, 206, 200, 0.08)'
    : isElemental
      ? 'rgba(130, 232, 255, 0.10)'
      : 'rgba(255, 238, 198, 0.09)';
  for (let i = 0; i < 4; i++) {
    const ox = ((i * 270 + timeSec * (6 + (i % 3) * 2)) % (W + 260)) - 130;
    const oy = 48 + (i % 3) * 34;
    ctx.beginPath();
    ctx.ellipse(ox, oy, 86, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(ox + 38, oy + 4, 52, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (usingPanorama) {
    // Лёгкое мерцание воды в левом нижнем углу и факелов у ворот
    ctx.strokeStyle = isUndead
      ? 'rgba(146, 250, 240, 0.28)'
      : isElemental
        ? 'rgba(164, 246, 255, 0.34)'
        : 'rgba(255, 238, 190, 0.25)';
    ctx.lineWidth = 1.6;
    const rx = W * 0.14 + Math.sin(timeSec * 1.9) * 10;
    ctx.beginPath();
    ctx.moveTo(rx, H * 0.9);
    ctx.lineTo(rx + 60, H * 0.9);
    ctx.stroke();

    const gateTorchPulse = 0.2 + Math.sin(timeSec * 8.4) * 0.06;
    const gtx = isUndead ? W * 0.61 : isElemental ? W * 0.51 : W * 0.62;
    const gty = isUndead ? H * 0.72 : isElemental ? H * 0.76 : H * 0.72;
    const tGlow = ctx.createRadialGradient(gtx, gty, 2, gtx, gty, 48);
    tGlow.addColorStop(
      0,
      isElemental ? `rgba(122, 232, 255, ${gateTorchPulse})` : `rgba(255, 200, 88, ${gateTorchPulse})`
    );
    tGlow.addColorStop(1, isElemental ? 'rgba(64, 180, 255, 0)' : 'rgba(255, 160, 48, 0)');
    ctx.fillStyle = tGlow;
    ctx.beginPath();
    ctx.arc(gtx, gty, 48, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3) Покрываем непостроенные здания туманом/стройплощадкой, открываем построенные
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const spots = getCastleBuildingSpots(castleObj.faction);

  for (const sp of spots) {
    let lv = 0;
    if (sp.key === 'town_hall') lv = castleObj.townHall?.level || 1;
    else if (sp.key === 'mage_guild') lv = castleObj.mageGuild?.level || 0;
    else if (sp.key === 'infirmary') lv = castleObj.infirmary?.level || 0;
    else lv = castleObj.dwellings?.[sp.key]?.built ? Math.max(1, castleObj.dwellings[sp.key].level || 1) : 0;

    const flashStart = revealFlashes.get(sp.key);
    let flashProgress = -1;
    if (flashStart != null) {
      flashProgress = (nowMs - flashStart) / REVEAL_DURATION_MS;
      if (flashProgress >= 1) {
        revealFlashes.delete(sp.key);
        flashProgress = -1;
      }
    }

    if (lv <= 0) {
      drawUnbuiltFogOverlay(ctx, sp, W, H, timeSec, isUndead, 1, 1);
    } else if (flashProgress >= 0) {
      // Туман рассеивается с короткой вспышкой света!
      const fogAlpha = Math.max(0, 1 - easeOutCubic(flashProgress * 1.4));
      drawUnbuiltFogOverlay(ctx, sp, W, H, timeSec, isUndead, fogAlpha, 1 + flashProgress * 0.45);
      drawRevealFlashEffect(ctx, sp, W, H, flashProgress, isUndead);
    }

    drawZoneHighlight(ctx, sp, W, H, selectedKey === sp.key, hoveredKey === sp.key, timeSec);
  }
}

const DWELLING_BUILDING_MAP = {
  militia: { faction: 'human', key: 'militia', accent: '#c9a66b' },
  archer_servant: { faction: 'human', key: 'archer_servant', accent: '#8dbb69' },
  swordsman: { faction: 'human', key: 'swordsman', accent: '#b7c7d9' },
  royal_griffin: { faction: 'human', key: 'royal_griffin', accent: '#e0c06c' },
  chaplain: { faction: 'human', key: 'chaplain', accent: '#e6d7a8' },
  paladin: { faction: 'human', key: 'paladin', accent: '#f0cf7d' },
  archangel: { faction: 'human', key: 'archangel', accent: '#b8e0ff' },
  seraph: { faction: 'human', key: 'seraph', accent: '#ffe79e' },
  banner_guard: { faction: 'human', key: 'town_hall', accent: '#d8ad56' },
  iron_squire: { faction: 'human', key: 'infirmary', accent: '#94a7ba' },

  ud_skeleton: { faction: 'undead', key: 'ud_skeleton', accent: '#b8b29f' },
  ud_zombie: { faction: 'undead', key: 'ud_zombie', accent: '#76946b' },
  ud_wraith: { faction: 'undead', key: 'ud_wraith', accent: '#8c99d9' },
  ud_vampire: { faction: 'undead', key: 'ud_vampire', accent: '#b84f60' },
  ud_lich: { faction: 'undead', key: 'ud_lich', accent: '#80d4b8' },
  ud_dread_knight: { faction: 'undead', key: 'ud_dread_knight', accent: '#7b6399' },
  ud_bone_dragon: { faction: 'undead', key: 'ud_bone_dragon', accent: '#c7c2ad' },
  ud_reaper: { faction: 'undead', key: 'ud_reaper', accent: '#9c75d9' },
  hex_acolyte: { faction: 'undead', key: 'mage_guild', accent: '#a878e0' },

  el_pixie: { faction: 'elemental', key: 'el_pixie', accent: '#9be0a8' },
  el_air: { faction: 'elemental', key: 'el_air', accent: '#a8dcff' },
  el_water: { faction: 'elemental', key: 'el_water', accent: '#5aaeff' },
  el_fire: { faction: 'elemental', key: 'el_fire', accent: '#ff8a4c' },
  el_earth: { faction: 'elemental', key: 'el_earth', accent: '#a88761' },
  el_energy: { faction: 'elemental', key: 'el_energy', accent: '#96c9ff' },
  el_storm: { faction: 'elemental', key: 'el_storm', accent: '#7faeff' },
  el_phoenix: { faction: 'elemental', key: 'el_phoenix', accent: '#ffb24c' },
};

const dwellingCropCache = new Map();

function buildDwellingCropCanvas(img, spot, accent) {
  const iw = img.naturalWidth || img.width || 960;
  const ih = img.naturalHeight || img.height || 540;
  const sx = Math.max(0, Math.round((spot.x - spot.w * 0.56) * iw));
  const sy = Math.max(0, Math.round((spot.y - spot.h * 0.56) * ih));
  const sw = Math.min(iw - sx, Math.max(32, Math.round(spot.w * 1.12 * iw)));
  const sh = Math.min(ih - sy, Math.max(32, Math.round(spot.h * 1.12 * ih)));

  const outW = 128;
  const outH = 112;
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const g = c.getContext('2d');

  // Мягкая подложка-фундамент, чтобы постройка органично сидела на земле
  g.save();
  g.beginPath();
  g.ellipse(outW * 0.5, outH * 0.84, outW * 0.42, outH * 0.14, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(12, 10, 8, 0.5)';
  g.fill();
  g.restore();

  // Вырезанное здание из панорамы замка со скруглённо-эллиптической маской
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = outW;
  maskCanvas.height = outH;
  const mg = maskCanvas.getContext('2d');

  const padX = 8;
  const padTop = 6;
  const drawW = outW - padX * 2;
  const drawH = outH - padTop - 16;
  const scale = Math.min(drawW / sw, drawH / sh);
  const fw = sw * scale;
  const fh = sh * scale;
  const dx = (outW - fw) * 0.5;
  const dy = outH - 18 - fh;

  mg.drawImage(img, sx, sy, sw, sh, dx, dy, fw, fh);

  mg.globalCompositeOperation = 'destination-in';
  const rad = mg.createRadialGradient(
    outW * 0.5,
    dy + fh * 0.52,
    Math.min(fw, fh) * 0.24,
    outW * 0.5,
    dy + fh * 0.52,
    Math.max(fw, fh) * 0.56
  );
  rad.addColorStop(0, 'rgba(0,0,0,1)');
  rad.addColorStop(0.76, 'rgba(0,0,0,0.96)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  mg.fillStyle = rad;
  mg.fillRect(0, 0, outW, outH);

  g.drawImage(maskCanvas, 0, 0);

  // Лёгкая цветная кайма-основание для читаемости на карте
  g.save();
  g.strokeStyle = accent || '#d8ad56';
  g.globalAlpha = 0.72;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(outW * 0.5, outH * 0.84, Math.min(outW * 0.36, fw * 0.44), 9, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  return c;
}

export function drawDwellingFromCastle(ctx, unitTypeId, cx, cy, targetW) {
  const mapping = DWELLING_BUILDING_MAP[unitTypeId];
  if (!mapping || typeof document === 'undefined') return false;
  const entry = ensurePanoramaLoaded(mapping.faction);
  if (entry.status !== 'ready' || !entry.img) return false;

  let cached = dwellingCropCache.get(unitTypeId);
  if (!cached) {
    const spots = getCastleBuildingSpots(mapping.faction);
    const spot = spots.find((sp) => sp.key === mapping.key) || spots[0];
    if (!spot) return false;
    cached = buildDwellingCropCanvas(entry.img, spot, mapping.accent);
    dwellingCropCache.set(unitTypeId, cached);
  }

  const w = targetW * 1.12;
  const h = w * (cached.height / cached.width);
  ctx.drawImage(cached, cx - w * 0.5, cy - h * 0.84, w, h);
  return true;
}

