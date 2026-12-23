import { fbm2D, hash2, ridgeNoise2D } from './mapSprites.js';

/**
 * Панорамный 2.5D-вид замка в едином живописном стиле с глобальной картой:
 * приглушённое золотисто-оливковое освещение сверху-слева, состаренный известняк
 * с поштучной кладкой и мхом, терракотово-сланцевые крыши, дубы и тёмные ели,
 * грунтовая дорога и мягкие контактные тени.
 */

export const CASTLE_SCENE_W = 960;
export const CASTLE_SCENE_H = 420;

export const CASTLE_BUILDING_SPOTS = [
  { key: 'town_hall', label: 'Ратуша', x: 0.14, y: 0.36, w: 0.14, h: 0.24 },
  { key: 'mage_guild', label: 'Гильдия магов', x: 0.85, y: 0.27, w: 0.11, h: 0.29 },
  { key: 'seraph', label: 'Цитадель зари', x: 0.5, y: 0.16, w: 0.16, h: 0.27 },
  { key: 'archangel', label: 'Небесный портал', x: 0.33, y: 0.24, w: 0.13, h: 0.23 },
  { key: 'paladin', label: 'Конюшни ордена', x: 0.67, y: 0.38, w: 0.14, h: 0.2 },
  { key: 'chaplain', label: 'Монастырь', x: 0.66, y: 0.21, w: 0.12, h: 0.22 },
  { key: 'swordsman', label: 'Орденский зал', x: 0.36, y: 0.52, w: 0.14, h: 0.22 },
  { key: 'royal_griffin', label: 'Башня грифонов', x: 0.22, y: 0.57, w: 0.12, h: 0.24 },
  { key: 'archer_servant', label: 'Стрельбище', x: 0.54, y: 0.64, w: 0.13, h: 0.2 },
  { key: 'militia', label: 'Казармы', x: 0.77, y: 0.66, w: 0.14, h: 0.21 },
];

export const UNDEAD_CASTLE_BUILDING_SPOTS = [
  { key: 'town_hall', label: 'Ратуша', x: 0.14, y: 0.36, w: 0.14, h: 0.24 },
  { key: 'mage_guild', label: 'Гильдия магов', x: 0.85, y: 0.27, w: 0.11, h: 0.29 },
  { key: 'ud_reaper', label: 'Цикл вечной ночи', x: 0.5, y: 0.16, w: 0.16, h: 0.27 },
  { key: 'ud_bone_dragon', label: 'Кладбище драконов', x: 0.33, y: 0.24, w: 0.13, h: 0.23 },
  { key: 'ud_dread_knight', label: 'Зал погибели', x: 0.67, y: 0.38, w: 0.14, h: 0.2 },
  { key: 'ud_lich', label: 'Мавзолей личей', x: 0.66, y: 0.21, w: 0.12, h: 0.22 },
  { key: 'ud_vampire', label: 'Багровый особняк', x: 0.36, y: 0.52, w: 0.14, h: 0.22 },
  { key: 'ud_wraith', label: 'Гробница теней', x: 0.22, y: 0.57, w: 0.12, h: 0.24 },
  { key: 'ud_zombie', label: 'Чумное кладбище', x: 0.54, y: 0.64, w: 0.13, h: 0.2 },
  { key: 'ud_skeleton', label: 'Склеп костей', x: 0.77, y: 0.66, w: 0.14, h: 0.21 },
];

export function getCastleBuildingSpots(faction = 'human') {
  return faction === 'undead' ? UNDEAD_CASTLE_BUILDING_SPOTS : CASTLE_BUILDING_SPOTS;
}

let cachedBackdrop = null;
let cachedUndeadBackdrop = null;

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function drawStoneRect(ctx, x, y, w, h, seed = 1, tone = 'limestone') {
  const palette =
    tone === 'dark'
      ? { lo: [62, 60, 52], hi: [98, 92, 78], mortar: 'rgba(26, 23, 18, 0.72)' }
      : tone === 'warm'
        ? { lo: [122, 102, 74], hi: [176, 152, 114], mortar: 'rgba(54, 40, 24, 0.56)' }
        : tone === 'arcane'
          ? { lo: [68, 76, 92], hi: [112, 122, 140], mortar: 'rgba(24, 28, 38, 0.65)' }
          : { lo: [104, 96, 80], hi: [158, 146, 122], mortar: 'rgba(42, 36, 26, 0.58)' };

  const g = ctx.createLinearGradient(x, y, x + w, y + h * 0.4);
  g.addColorStop(0, `rgb(${palette.hi[0]},${palette.hi[1]},${palette.hi[2]})`);
  g.addColorStop(0.55, `rgb(${Math.round(lerp(palette.hi[0], palette.lo[0], 0.42))},${Math.round(lerp(palette.hi[1], palette.lo[1], 0.42))},${Math.round(lerp(palette.hi[2], palette.lo[2], 0.42))})`);
  g.addColorStop(1, `rgb(${palette.lo[0]},${palette.lo[1]},${palette.lo[2]})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Поштучная каменная кладка с разным оттенком блоков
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
      const a = clamp(Math.abs(shade + lightBias), 0.02, 0.22);
      ctx.fillStyle = shade + lightBias > 0 ? `rgba(255, 240, 200, ${a})` : `rgba(18, 20, 14, ${a})`;
      ctx.fillRect(rx, by, rw, bh);
      // Тонкий шов раствора
      ctx.strokeStyle = palette.mortar;
      ctx.lineWidth = 0.85;
      ctx.strokeRect(rx + 0.3, by + 0.3, Math.max(0.5, rw - 0.6), Math.max(0.5, bh - 0.6));
    }
    row += 1;
  }

  // Лёгкий мох у основания стены
  const mossG = ctx.createLinearGradient(0, y + h - 14, 0, y + h);
  mossG.addColorStop(0, 'rgba(62, 86, 40, 0)');
  mossG.addColorStop(1, 'rgba(54, 76, 34, 0.42)');
  ctx.fillStyle = mossG;
  ctx.fillRect(x, Math.max(y, y + h - 14), w, Math.min(14, h));

  // Мягкий контур света сверху-слева
  ctx.strokeStyle = 'rgba(246, 224, 172, 0.26)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + h);
  ctx.lineTo(x + 1, y + 1);
  ctx.lineTo(x + w - 1, y + 1);
  ctx.stroke();
}

function drawShingleRoof(ctx, pts, style = 'terracotta', seed = 1) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const tones =
    style === 'slate'
      ? ['#5b6878', '#3c4652', '#262d36']
      : style === 'gold'
        ? ['#e0b758', '#a87c26', '#614412']
        : style === 'royal'
          ? ['#3f6ea6', '#284a75', '#182d4a']
          : ['#8f4d35', '#683524', '#401f15'];

  ctx.save();
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  const rg = ctx.createLinearGradient(minX, minY, maxX, maxY);
  rg.addColorStop(0, tones[0]);
  rg.addColorStop(0.58, tones[1]);
  rg.addColorStop(1, tones[2]);
  ctx.fillStyle = rg;
  ctx.fill();
  ctx.clip();

  // Ряды черепицы
  const stepY = 5;
  ctx.strokeStyle = 'rgba(18, 12, 8, 0.28)';
  ctx.lineWidth = 0.85;
  for (let ry = minY + stepY; ry < maxY; ry += stepY) {
    ctx.beginPath();
    ctx.moveTo(minX - 4, ry);
    ctx.lineTo(maxX + 4, ry);
    ctx.stroke();
    const rowOff = (Math.floor(ry / stepY) & 1) * 4;
    for (let rx = minX + rowOff; rx < maxX; rx += 8) {
      if (hash2(rx, ry, seed) > 0.72) {
        ctx.fillStyle = 'rgba(255, 224, 168, 0.1)';
        ctx.fillRect(rx, ry - stepY, 7, stepY);
      }
    }
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(26, 18, 12, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.stroke();
}

function drawCrenellations(ctx, x, y, w, count = 5, h = 5) {
  const step = w / count;
  for (let i = 0; i < count; i++) {
    const mx = x + i * step + 1;
    const mw = Math.max(3, step * 0.56);
    ctx.fillStyle = '#9c9076';
    ctx.fillRect(mx, y - h, mw, h);
    ctx.fillStyle = 'rgba(250, 232, 186, 0.42)';
    ctx.fillRect(mx, y - h, mw, 1.4);
  }
}

function drawWarmWindow(ctx, x, y, w, h, color = '#f4c266') {
  ctx.fillStyle = '#241b12';
  ctx.beginPath();
  ctx.roundRect(x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2, [w * 0.55, w * 0.55, 1, 1]);
  ctx.fill();
  const wg = ctx.createRadialGradient(x, y - 1, 1, x, y, Math.max(w, h) * 0.75);
  wg.addColorStop(0, '#fff2c2');
  wg.addColorStop(0.55, color);
  wg.addColorStop(1, 'rgba(130, 74, 24, 0.25)');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, [w * 0.5, w * 0.5, 0.5, 0.5]);
  ctx.fill();
}

function drawTimberBeam(ctx, x0, y0, x1, y1, width = 3) {
  ctx.strokeStyle = '#3b2616';
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(182, 134, 80, 0.35)';
  ctx.lineWidth = Math.max(0.8, width * 0.32);
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 0.6);
  ctx.lineTo(x1, y1 - 0.6);
  ctx.stroke();
}

function drawWavePennant(ctx, x, y, len, color, trim, t) {
  const w1 = Math.sin(t * 4.2 + x * 0.04) * 2.8;
  ctx.strokeStyle = '#2d2215';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 22);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - 22);
  ctx.quadraticCurveTo(x + len * 0.5, y - 22 + w1, x + len, y - 16 + w1 * 0.6);
  ctx.lineTo(x, y - 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 0.85;
  ctx.stroke();
}

function drawContactShadow(ctx, cx, by, rx, ry) {
  const sg = ctx.createRadialGradient(cx, by, rx * 0.1, cx, by, rx);
  sg.addColorStop(0, 'rgba(10, 14, 8, 0.54)');
  sg.addColorStop(0.65, 'rgba(10, 14, 8, 0.28)');
  sg.addColorStop(1, 'rgba(10, 14, 8, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(cx + 5, by + 3, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawScaffolding(ctx, cx, cy, w, h, selected) {
  const x0 = cx - w * 0.28;
  const x1 = cx + w * 0.28;
  const y0 = cy - h * 0.06;
  const y1 = cy + h * 0.34;
  drawContactShadow(ctx, cx, y1 + 2, w * 0.44, h * 0.14);

  // Земляная площадка стройки
  ctx.fillStyle = 'rgba(72, 58, 38, 0.52)';
  ctx.beginPath();
  ctx.ellipse(cx, y1, w * 0.38, h * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Стопка тёсаного камня
  ctx.fillStyle = '#8b806a';
  ctx.fillRect(cx - w * 0.22, y1 - 10, 16, 10);
  ctx.fillStyle = '#a89c82';
  ctx.fillRect(cx - w * 0.18, y1 - 16, 12, 6);

  if (selected) {
    const glow = ctx.createRadialGradient(cx, cy + h * 0.1, 6, cx, cy + h * 0.1, w * 0.58);
    glow.addColorStop(0, 'rgba(242, 202, 107, 0.32)');
    glow.addColorStop(1, 'rgba(242, 202, 107, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy + h * 0.1, w * 0.58, 0, Math.PI * 2);
    ctx.fill();
  }

  // Деревянные строительные леса
  drawTimberBeam(ctx, x0, y1, x0, y0, 3);
  drawTimberBeam(ctx, x1, y1, x1, y0, 3);
  drawTimberBeam(ctx, cx, y1, cx, y0 + 8, 2.5);
  drawTimberBeam(ctx, x0 - 4, y0 + 10, x1 + 4, y0 + 10, 2.8);
  drawTimberBeam(ctx, x0 - 4, y0 + 26, x1 + 4, y0 + 26, 2.8);
  drawTimberBeam(ctx, x0, y1, x1, y0 + 10, 2);
}

function drawPainterlyTree(ctx, x, y, scale = 1, kind = 'oak', seed = 1) {
  drawContactShadow(ctx, x + 3, y + 2, 16 * scale, 6 * scale);
  if (kind === 'pine') {
    // Тёмная ярусная ель (в тон лесов глобальной карты)
    ctx.fillStyle = '#3b2b1a';
    ctx.fillRect(x - 2.4 * scale, y - 14 * scale, 4.8 * scale, 15 * scale);
    const layers = [
      { oy: -12, w: 19, h: 16, col: '#1f361d' },
      { oy: -22, w: 15, h: 15, col: '#284623' },
      { oy: -32, w: 11, h: 14, col: '#34582b' },
      { oy: -40, w: 7, h: 11, col: '#487035' },
    ];
    for (const l of layers) {
      ctx.fillStyle = l.col;
      ctx.beginPath();
      ctx.moveTo(x, y + (l.oy - l.h) * scale);
      ctx.lineTo(x - l.w * scale, y + l.oy * scale);
      ctx.quadraticCurveTo(x, y + (l.oy + 4) * scale, x + l.w * scale, y + l.oy * scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(182, 206, 128, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x - 2 * scale, y - 48 * scale);
    ctx.lineTo(x - 10 * scale, y - 24 * scale);
    ctx.lineTo(x - 1 * scale, y - 24 * scale);
    ctx.closePath();
    ctx.fill();
    return;
  }

  // Пышный старый дуб
  ctx.fillStyle = '#3d2c1b';
  ctx.beginPath();
  ctx.moveTo(x - 4 * scale, y + 1);
  ctx.lineTo(x - 2.5 * scale, y - 18 * scale);
  ctx.lineTo(x + 2.5 * scale, y - 18 * scale);
  ctx.lineTo(x + 4.2 * scale, y + 1);
  ctx.closePath();
  ctx.fill();
  const puffs = [
    [-11, -24, 11, '#263e1e'],
    [10, -23, 10, '#23381b'],
    [0, -28, 13, '#335225'],
    [-7, -33, 9, '#496e30'],
    [5, -31, 8, '#3f6229'],
    [-3, -38, 7, '#648a3e'],
  ];
  for (const [ox, oy, rr, col] of puffs) {
    const j = (hash2(ox, seed, 19) - 0.5) * 3;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + (ox + j) * scale, y + oy * scale, rr * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bakeCastleBackdrop() {
  const W = CASTLE_SCENE_W;
  const H = CASTLE_SCENE_H;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!c) return null;
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // 1) Приглушённое золотисто-оливковое небо заката/рассвета (в тон интерфейса и карты)
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.52);
  sky.addColorStop(0, '#2d3a3c');
  sky.addColorStop(0.45, '#59635a');
  sky.addColorStop(0.82, '#a48f68');
  sky.addColorStop(1, '#d1b582');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Мягкое тёплое солнце сверху-слева (единое направление света с картой)
  const sun = ctx.createRadialGradient(145, 72, 10, 145, 72, 240);
  sun.addColorStop(0, 'rgba(255, 238, 190, 0.72)');
  sun.addColorStop(0.38, 'rgba(226, 184, 106, 0.24)');
  sun.addColorStop(1, 'rgba(226, 184, 106, 0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(145, 72, 240, 0, Math.PI * 2);
  ctx.fill();

  // 2) Дальние скалистые горы (ridge noise, с дымкой)
  for (let layer = 0; layer < 2; layer++) {
    const baseY = layer === 0 ? H * 0.34 : H * 0.42;
    const amp = layer === 0 ? 96 : 62;
    const seed = layer === 0 ? 31 : 73;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) {
      const r = ridgeNoise2D(x * (layer === 0 ? 0.005 : 0.0075), layer * 3.1, seed, 3);
      ctx.lineTo(x, baseY - r * amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const mg = ctx.createLinearGradient(0, baseY - amp, 0, baseY + 60);
    if (layer === 0) {
      mg.addColorStop(0, '#5a6668');
      mg.addColorStop(1, '#39423a');
    } else {
      mg.addColorStop(0, '#465143');
      mg.addColorStop(1, '#2b3424');
    }
    ctx.fillStyle = mg;
    ctx.fill();
  }

  // 3) Земля замковой долины с многооктавным шумом травы и оливкового мха (ImageData)
  const hillStartY = Math.floor(H * 0.31);
  const img = ctx.createImageData(W, H - hillStartY);
  const data = img.data;
  for (let py = hillStartY; py < H; py++) {
    const v = (py - hillStartY) / (H - hillStartY);
    for (let px = 0; px < W; px++) {
      const hillLine =
        H * 0.44 -
        Math.sin((px / W) * Math.PI) * H * 0.1 -
        (fbm2D(px * 0.008, 1.5, 44, 2) - 0.5) * 18;
      if (py < hillLine) continue;

      const n1 = fbm2D(px * 0.018, py * 0.032, 101, 3);
      const n2 = fbm2D(px * 0.06, py * 0.09, 211, 2);
      const grain = (hash2(px, py, 307) - 0.5) * 14;
      // Палитра земли идентична createTerrainCanvas на глобальной карте!
      const shade = 0.72 + (1 - v) * 0.28 - (px / W) * 0.16;
      let r = lerp(52, 108, n1 * 0.75 + n2 * 0.25) * shade + grain;
      let g = lerp(68, 126, n1 * 0.7 + n2 * 0.3) * shade + grain;
      let b = lerp(32, 62, n1 * 0.65 + n2 * 0.35) * shade + grain;

      // Тёплая лужайка сверху-слева
      if (n1 > 0.58) {
        const k = (n1 - 0.58) * 1.4;
        r = lerp(r, 126 * shade, clamp(k, 0, 0.45));
        g = lerp(g, 134 * shade, clamp(k, 0, 0.45));
        b = lerp(b, 64 * shade, clamp(k, 0, 0.45));
      }

      const idx = ((py - hillStartY) * W + px) * 4;
      data[idx] = clamp(Math.round(r), 0, 255);
      data[idx + 1] = clamp(Math.round(g), 0, 255);
      data[idx + 2] = clamp(Math.round(b), 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, hillStartY);

  // 4) Каменная терраса верхней цитадели и мощёная площадь
  drawStoneRect(ctx, W * 0.24, H * 0.35, W * 0.52, H * 0.095, 41, 'dark');
  drawCrenellations(ctx, W * 0.24, H * 0.35, W * 0.52, 24, 5);

  // Извилистая утрамбованная песчано-глинистая дорога (как на карте)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawRoadStroke = (width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.34);
    ctx.bezierCurveTo(W * 0.48, H * 0.54, W * 0.34, H * 0.66, W * 0.43, H * 0.8);
    ctx.bezierCurveTo(W * 0.5, H * 0.9, W * 0.68, H * 0.86, W * 0.92, H * 0.92);
    ctx.stroke();
  };
  drawRoadStroke(58, 'rgba(62, 54, 34, 0.38)');
  drawRoadStroke(42, '#7d6a49');
  drawRoadStroke(24, '#9b845d');
  ctx.restore();

  // Вторичная тропа к Ратуше и Башне грифонов
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(136, 114, 78, 0.68)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(W * 0.14, H * 0.52);
  ctx.quadraticCurveTo(W * 0.25, H * 0.68, W * 0.42, H * 0.72);
  ctx.stroke();
  ctx.restore();

  // Небольшой лесной пруд с каменным берегом
  const pondX = 148;
  const pondY = H * 0.87;
  const pg = ctx.createRadialGradient(pondX - 18, pondY - 6, 6, pondX, pondY, 108);
  pg.addColorStop(0, '#4f6d73');
  pg.addColorStop(0.65, '#2d464d');
  pg.addColorStop(1, '#1d2d30');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(pondX, pondY, 108, 30, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(104, 112, 74, 0.65)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 5) Живописные деревья по краям и между террасами
  const trees = [
    [42, 0.62, 1.2, 'pine'],
    [82, 0.58, 1.05, 'oak'],
    [118, 0.66, 0.9, 'pine'],
    [270, 0.76, 1.05, 'oak'],
    [664, 0.79, 0.95, 'oak'],
    [888, 0.58, 1.22, 'pine'],
    [926, 0.68, 1.08, 'oak'],
    [852, 0.77, 1.0, 'pine'],
    [432, 0.85, 0.85, 'oak'],
  ];
  trees.sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < trees.length; i++) {
    const [tx, tyf, sc, kind] = trees[i];
    drawPainterlyTree(ctx, tx, H * tyf, sc, kind, 50 + i * 17);
  }

  // Тонкая виньетка по краям для глубины
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.28, W * 0.5, H * 0.5, W * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(10, 12, 8, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  cachedBackdrop = c;
  return c;
}

function drawDeadTree(ctx, x, y, scale = 1) {
  drawContactShadow(ctx, x + 2, y + 2, 13 * scale, 5 * scale);
  ctx.strokeStyle = '#24292b';
  ctx.lineWidth = Math.max(2, 4.5 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 1);
  ctx.lineTo(x - 1 * scale, y - 22 * scale);
  ctx.lineTo(x - 9 * scale, y - 34 * scale);
  ctx.moveTo(x - 1 * scale, y - 20 * scale);
  ctx.lineTo(x + 9 * scale, y - 31 * scale);
  ctx.moveTo(x - 1 * scale, y - 14 * scale);
  ctx.lineTo(x - 11 * scale, y - 20 * scale);
  ctx.moveTo(x, y - 12 * scale);
  ctx.lineTo(x + 11 * scale, y - 18 * scale);
  ctx.stroke();
}

function bakeUndeadCastleBackdrop() {
  const W = CASTLE_SCENE_W;
  const H = CASTLE_SCENE_H;
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!c) return null;
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // 1) Холодное лунно-бирюзовое небо Некрополиса
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.52);
  sky.addColorStop(0, '#0f1820');
  sky.addColorStop(0.45, '#1d2d34');
  sky.addColorStop(0.82, '#2d4447');
  sky.addColorStop(1, '#416362');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Бледная полная луна сверху-справа
  const moonX = W - 158;
  const moonY = 74;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 210);
  moonGlow.addColorStop(0, 'rgba(204, 248, 242, 0.72)');
  moonGlow.addColorStop(0.28, 'rgba(106, 217, 207, 0.24)');
  moonGlow.addColorStop(1, 'rgba(42, 108, 104, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d8f6f2';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
  ctx.fill();

  // 2) Острые тёмные хребты
  for (let layer = 0; layer < 2; layer++) {
    const baseY = layer === 0 ? H * 0.34 : H * 0.42;
    const amp = layer === 0 ? 102 : 66;
    const seed = layer === 0 ? 53 : 97;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) {
      const r = ridgeNoise2D(x * (layer === 0 ? 0.0055 : 0.008), layer * 2.7, seed, 3);
      ctx.lineTo(x, baseY - r * amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const mg = ctx.createLinearGradient(0, baseY - amp, 0, baseY + 60);
    if (layer === 0) {
      mg.addColorStop(0, '#2a3840');
      mg.addColorStop(1, '#192226');
    } else {
      mg.addColorStop(0, '#202b2c');
      mg.addColorStop(1, '#131b1a');
    }
    ctx.fillStyle = mg;
    ctx.fill();
  }

  // 3) Пепельно-болотистая земля с холодным мхом
  const hillStartY = Math.floor(H * 0.31);
  const img = ctx.createImageData(W, H - hillStartY);
  const data = img.data;
  for (let py = hillStartY; py < H; py++) {
    const v = (py - hillStartY) / (H - hillStartY);
    for (let px = 0; px < W; px++) {
      const hillLine =
        H * 0.44 -
        Math.sin((px / W) * Math.PI) * H * 0.1 -
        (fbm2D(px * 0.008, 1.5, 67, 2) - 0.5) * 18;
      if (py < hillLine) continue;

      const n1 = fbm2D(px * 0.018, py * 0.032, 131, 3);
      const n2 = fbm2D(px * 0.06, py * 0.09, 251, 2);
      const grain = (hash2(px, py, 331) - 0.5) * 12;
      const shade = 0.64 + (1 - v) * 0.3 - (px / W) * 0.1;
      let r = lerp(26, 54, n1 * 0.72 + n2 * 0.28) * shade + grain;
      let g = lerp(34, 68, n1 * 0.7 + n2 * 0.3) * shade + grain;
      let b = lerp(36, 70, n1 * 0.68 + n2 * 0.32) * shade + grain;

      if (n1 > 0.6) {
        const k = (n1 - 0.6) * 1.3;
        r = lerp(r, 42 * shade, clamp(k, 0, 0.4));
        g = lerp(g, 82 * shade, clamp(k, 0, 0.4));
        b = lerp(b, 76 * shade, clamp(k, 0, 0.4));
      }

      const idx = ((py - hillStartY) * W + px) * 4;
      data[idx] = clamp(Math.round(r), 0, 255);
      data[idx + 1] = clamp(Math.round(g), 0, 255);
      data[idx + 2] = clamp(Math.round(b), 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, hillStartY);

  // 4) Тёмная терраса цитадели нежити
  drawStoneRect(ctx, W * 0.24, H * 0.35, W * 0.52, H * 0.095, 71, 'arcane');
  drawCrenellations(ctx, W * 0.24, H * 0.35, W * 0.52, 24, 5);

  // Каменная пепельная дорога
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawRoadStroke = (width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.34);
    ctx.bezierCurveTo(W * 0.48, H * 0.54, W * 0.34, H * 0.66, W * 0.43, H * 0.8);
    ctx.bezierCurveTo(W * 0.5, H * 0.9, W * 0.68, H * 0.86, W * 0.92, H * 0.92);
    ctx.stroke();
  };
  drawRoadStroke(58, 'rgba(18, 28, 30, 0.48)');
  drawRoadStroke(42, '#3d474a');
  drawRoadStroke(24, '#546164');
  ctx.restore();

  // Вторичная тропа
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(72, 86, 88, 0.68)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(W * 0.14, H * 0.52);
  ctx.quadraticCurveTo(W * 0.25, H * 0.68, W * 0.42, H * 0.72);
  ctx.stroke();
  ctx.restore();

  // Призрачный бирюзовый пруд
  const pondX = 148;
  const pondY = H * 0.87;
  const pg = ctx.createRadialGradient(pondX - 18, pondY - 6, 6, pondX, pondY, 108);
  pg.addColorStop(0, '#4bb3a9');
  pg.addColorStop(0.6, '#1f5352');
  pg.addColorStop(1, '#102426');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(pondX, pondY, 108, 30, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(106, 217, 207, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 5) Мёртвые деревья и тёмные ели
  const trees = [
    [42, 0.62, 1.2, 'dead'],
    [82, 0.58, 1.05, 'pine'],
    [118, 0.66, 0.9, 'dead'],
    [270, 0.76, 1.05, 'dead'],
    [664, 0.79, 0.95, 'dead'],
    [888, 0.58, 1.22, 'pine'],
    [926, 0.68, 1.08, 'dead'],
    [852, 0.77, 1.0, 'dead'],
    [432, 0.85, 0.85, 'dead'],
  ];
  trees.sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < trees.length; i++) {
    const [tx, tyf, sc, kind] = trees[i];
    if (kind === 'dead') drawDeadTree(ctx, tx, H * tyf, sc);
    else drawPainterlyTree(ctx, tx, H * tyf, sc, 'pine', 80 + i * 19);
  }

  // Тёмная виньетка
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.25, W * 0.5, H * 0.5, W * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4, 10, 12, 0.54)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  cachedUndeadBackdrop = c;
  return c;
}

function drawBuildingBody(ctx, key, cx, cy, w, h, level, t, selected, isUndead = false) {
  const by = cy + h * 0.34;
  if (level <= 0) {
    drawScaffolding(ctx, cx, cy, w, h, selected);
    return;
  }

  drawContactShadow(ctx, cx, by + 2, w * 0.48, h * 0.14);

  if (selected) {
    const glow = ctx.createRadialGradient(cx, cy + h * 0.06, 6, cx, cy + h * 0.06, w * 0.64);
    glow.addColorStop(0, isUndead ? 'rgba(106, 217, 207, 0.38)' : 'rgba(246, 210, 112, 0.36)');
    glow.addColorStop(1, isUndead ? 'rgba(106, 217, 207, 0)' : 'rgba(246, 210, 112, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy + h * 0.06, w * 0.64, 0, Math.PI * 2);
    ctx.fill();
  }

  const winCol = isUndead ? '#6ad9cf' : '#f4c266';
  const flagCol = isUndead ? '#1f6f6a' : '#2f65a8';
  const flagTrim = isUndead ? '#8ef5eb' : '#f2ca6b';

  if (key === 'town_hall') {
    const isCap = level >= 4;
    const isMag = level >= 3;
    const bw = w * (0.64 + level * 0.05);
    const bh = h * (0.4 + level * 0.06);
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, 11, isUndead ? 'arcane' : isCap ? 'warm' : 'limestone');
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.56, by - bh],
        [cx, by - bh - h * (0.2 + level * 0.03)],
        [cx + bw * 0.56, by - bh],
      ],
      isUndead ? 'slate' : isCap ? 'gold' : isMag ? 'royal' : 'terracotta',
      12
    );
    if (isMag || isCap) {
      ctx.fillStyle = isUndead ? (isCap ? '#46b8ad' : '#2c5b63') : isCap ? '#d8aa44' : '#3a5d8c';
      ctx.beginPath();
      ctx.arc(cx, by - bh - h * 0.18, w * (isCap ? 0.16 : 0.12), Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = isUndead ? '#0f1618' : '#241a10';
    ctx.beginPath();
    ctx.roundRect(cx - 8, by - 19, 16, 19, [8, 8, 0, 0]);
    ctx.fill();
    drawWarmWindow(ctx, cx - bw * 0.28, by - bh * 0.56, 7, 10, winCol);
    drawWarmWindow(ctx, cx + bw * 0.28, by - bh * 0.56, 7, 10, winCol);
    if (level >= 2) drawWavePennant(ctx, cx, by - bh - h * (isCap ? 0.34 : 0.26), 17, flagCol, flagTrim, t);
    return;
  }

  if (key === 'mage_guild') {
    const bw = w * 0.44;
    const bh = h * (0.44 + level * 0.07);
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, 23, 'arcane');
    drawCrenellations(ctx, cx - bw / 2 - 2, by - bh, bw + 4, 4, 4);
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.68, by - bh],
        [cx, by - bh - h * (0.28 + level * 0.025)],
        [cx + bw * 0.68, by - bh],
      ],
      'slate',
      24
    );
    drawWarmWindow(ctx, cx, by - bh * 0.66, 7, 11, isUndead ? '#7ef0e6' : '#8be6ff');
    drawWarmWindow(ctx, cx, by - bh * 0.34, 6, 9, isUndead ? '#b28cff' : '#73d4ff');
    const oy = by - bh - h * (0.31 + level * 0.025) + Math.sin(t * 2.6) * 2.5;
    const og = ctx.createRadialGradient(cx, oy, 1, cx, oy, 12 + level * 1.5);
    og.addColorStop(0, isUndead ? 'rgba(218, 255, 248, 0.96)' : 'rgba(218, 250, 255, 0.96)');
    og.addColorStop(0.4, isUndead ? 'rgba(86, 224, 206, 0.7)' : 'rgba(92, 198, 240, 0.65)');
    og.addColorStop(1, isUndead ? 'rgba(86, 224, 206, 0)' : 'rgba(92, 198, 240, 0)');
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(cx, oy, 12 + level * 1.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (key === 'seraph' || key === 'ud_reaper') {
    const bw = w * 0.62;
    const bh = h * 0.64;
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, 31, isUndead ? 'arcane' : 'warm');
    drawStoneRect(ctx, cx - bw * 0.68, by - bh * 0.72, bw * 0.24, bh * 0.72, 32, isUndead ? 'dark' : 'limestone');
    drawStoneRect(ctx, cx + bw * 0.44, by - bh * 0.72, bw * 0.24, bh * 0.72, 33, isUndead ? 'dark' : 'limestone');
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.56, by - bh],
        [cx, by - bh - h * (isUndead ? 0.34 : 0.24)],
        [cx + bw * 0.56, by - bh],
      ],
      isUndead ? 'slate' : 'gold',
      34
    );
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.72, by - bh * 0.72],
        [cx - bw * 0.56, by - bh * (isUndead ? 1.08 : 0.98)],
        [cx - bw * 0.4, by - bh * 0.72],
      ],
      isUndead ? 'slate' : 'royal',
      35
    );
    drawShingleRoof(
      ctx,
      [
        [cx + bw * 0.4, by - bh * 0.72],
        [cx + bw * 0.56, by - bh * (isUndead ? 1.08 : 0.98)],
        [cx + bw * 0.72, by - bh * 0.72],
      ],
      isUndead ? 'slate' : 'royal',
      36
    );
    drawWarmWindow(ctx, cx, by - bh * 0.56, 10, 14, isUndead ? '#78f5e8' : '#ffe89c');
    ctx.fillStyle = isUndead ? '#0d1517' : '#261b12';
    ctx.beginPath();
    ctx.roundRect(cx - 10, by - 22, 20, 22, [10, 10, 0, 0]);
    ctx.fill();
    drawWavePennant(ctx, cx, by - bh - h * (isUndead ? 0.34 : 0.24), 18, flagCol, flagTrim, t);
    return;
  }

  if (key === 'archangel' || key === 'ud_bone_dragon') {
    const bw = w * 0.56;
    const bh = h * 0.62;
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw * 0.26, bh, 41, isUndead ? 'dark' : 'warm');
    drawStoneRect(ctx, cx + bw * 0.24, by - bh, bw * 0.26, bh, 42, isUndead ? 'dark' : 'warm');
    drawStoneRect(ctx, cx - bw * 0.56, by - bh - 10, bw * 1.12, 12, 43, isUndead ? 'arcane' : 'limestone');
    const pPulse = 0.55 + Math.sin(t * 3.1) * 0.18;
    const pg = ctx.createRadialGradient(cx, by - bh * 0.46, 2, cx, by - bh * 0.46, bw * 0.34);
    if (isUndead) {
      pg.addColorStop(0, `rgba(182, 255, 240, ${pPulse})`);
      pg.addColorStop(0.55, `rgba(62, 188, 178, ${pPulse * 0.65})`);
      pg.addColorStop(1, 'rgba(24, 68, 70, 0)');
    } else {
      pg.addColorStop(0, `rgba(255, 245, 204, ${pPulse})`);
      pg.addColorStop(0.55, `rgba(116, 198, 232, ${pPulse * 0.65})`);
      pg.addColorStop(1, 'rgba(60, 108, 152, 0)');
    }
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(cx, by - bh * 0.44, bw * 0.24, bh * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    drawWavePennant(ctx, cx - bw * 0.44, by - bh - 10, 13, flagCol, flagTrim, t);
    return;
  }

  if (key === 'chaplain' || key === 'ud_lich') {
    const bw = w * 0.58;
    const bh = h * 0.5;
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, 51, isUndead ? 'arcane' : 'limestone');
    drawStoneRect(ctx, cx + bw * 0.1, by - bh * 1.38, bw * 0.3, bh * 0.45, 52, isUndead ? 'dark' : 'warm');
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.56, by - bh],
        [cx - bw * 0.1, by - bh - h * 0.22],
        [cx + bw * 0.56, by - bh],
      ],
      isUndead ? 'slate' : 'terracotta',
      53
    );
    drawShingleRoof(
      ctx,
      [
        [cx + bw * 0.06, by - bh * 1.38],
        [cx + bw * 0.25, by - bh * 1.78],
        [cx + bw * 0.44, by - bh * 1.38],
      ],
      'slate',
      54
    );
    drawWarmWindow(ctx, cx - bw * 0.22, by - bh * 0.52, 8, 13, winCol);
    drawWarmWindow(ctx, cx + bw * 0.25, by - bh * 1.15, 5, 8, isUndead ? '#9cf5ec' : '#f4c266');
    return;
  }

  if (key === 'royal_griffin' || key === 'ud_wraith') {
    const bw = w * 0.48;
    const bh = h * 0.68;
    drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, 61, 'dark');
    drawCrenellations(ctx, cx - bw / 2 - 4, by - bh, bw + 8, 5, 5);
    drawShingleRoof(
      ctx,
      [
        [cx - bw * 0.64, by - bh - 4],
        [cx, by - bh - h * 0.26],
        [cx + bw * 0.64, by - bh - 4],
      ],
      isUndead ? 'slate' : 'royal',
      62
    );
    drawWarmWindow(ctx, cx, by - bh * 0.62, 7, 10, winCol);
    drawWarmWindow(ctx, cx, by - bh * 0.28, 7, 10, winCol);
    drawWavePennant(ctx, cx, by - bh - h * 0.26, 14, flagCol, flagTrim, t);
    return;
  }

  // paladin / swordsman / archer_servant / militia + ud_dread_knight / ud_vampire / ud_zombie / ud_skeleton
  const isSmall = key === 'militia' || key === 'archer_servant' || key === 'ud_skeleton' || key === 'ud_zombie';
  const isHall = key === 'swordsman' || key === 'ud_vampire';
  const isKeep = key === 'paladin' || key === 'ud_dread_knight';
  const bw = w * (isSmall ? 0.66 : 0.68);
  const bh = h * (isHall ? 0.5 : 0.44);
  const stoneTone = isUndead
    ? isHall || isKeep ? 'arcane' : 'dark'
    : isHall || isKeep ? 'limestone' : 'warm';
  const roofStyle = isUndead
    ? key === 'ud_vampire' ? 'terracotta' : 'slate'
    : isKeep ? 'royal' : isHall ? 'slate' : 'terracotta';

  drawStoneRect(ctx, cx - bw / 2, by - bh, bw, bh, key.length * 13 + level, stoneTone);
  if (isSmall && !isUndead) {
    drawTimberBeam(ctx, cx - bw * 0.48, by - bh * 0.52, cx + bw * 0.48, by - bh * 0.52, 2.4);
    drawTimberBeam(ctx, cx - bw * 0.3, by - bh, cx - bw * 0.3, by, 2.2);
    drawTimberBeam(ctx, cx + bw * 0.3, by - bh, cx + bw * 0.3, by, 2.2);
  }
  drawShingleRoof(
    ctx,
    [
      [cx - bw * 0.58, by - bh],
      [cx, by - bh - h * (0.2 + Math.min(2, level - 1) * 0.03)],
      [cx + bw * 0.58, by - bh],
    ],
    roofStyle,
    key.length * 17
  );
  if (isHall) {
    drawCrenellations(ctx, cx - bw * 0.5, by - bh, bw, 6, 4);
  }
  ctx.fillStyle = isUndead ? '#0d1517' : '#241a10';
  ctx.beginPath();
  ctx.roundRect(cx - 7, by - 16, 14, 16, [6, 6, 0, 0]);
  ctx.fill();
  drawWarmWindow(ctx, cx - bw * 0.28, by - bh * 0.56, 6, 8, key === 'ud_vampire' ? '#e85d75' : winCol);
  drawWarmWindow(ctx, cx + bw * 0.28, by - bh * 0.56, 6, 8, key === 'ud_vampire' ? '#e85d75' : winCol);
  if (level >= 2 || isKeep) {
    drawWavePennant(
      ctx,
      cx + bw * 0.36,
      by - bh - 4,
      14,
      isUndead ? (isKeep ? '#7c3448' : flagCol) : isKeep ? '#c9433d' : flagCol,
      flagTrim,
      t
    );
  }
}

export function renderCastleSceneCanvas(canvas, castleObj, selectedKey = null, timeSec = 0) {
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

  // 1) Подложка: запечённый живописный фон
  const bg = isUndead
    ? cachedUndeadBackdrop || bakeUndeadCastleBackdrop()
    : cachedBackdrop || bakeCastleBackdrop();
  if (bg) {
    ctx.drawImage(bg, 0, 0, W, H);
  } else {
    ctx.fillStyle = isUndead ? '#1b282b' : '#3d4a35';
    ctx.fillRect(0, 0, W, H);
  }

  // 2) Медленная дымка и облака
  ctx.fillStyle = isUndead ? 'rgba(116, 206, 200, 0.11)' : 'rgba(232, 214, 178, 0.14)';
  for (let i = 0; i < 5; i++) {
    const ox = ((i * 220 + timeSec * (5 + (i % 3) * 2)) % (W + 240)) - 120;
    const oy = 46 + (i % 3) * 28;
    ctx.beginPath();
    ctx.ellipse(ox, oy, 74, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(ox + 34, oy + 4, 46, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3) Лёгкие блики на пруду
  ctx.strokeStyle = isUndead ? 'rgba(126, 240, 230, 0.34)' : 'rgba(218, 224, 198, 0.28)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const rx = 112 + Math.sin(timeSec * 1.9) * 10;
  ctx.moveTo(rx, H * 0.865);
  ctx.lineTo(rx + 66, H * 0.865);
  ctx.stroke();

  // 4) Все 10 построек с учётом фракции и фактического уровня (Y-сортировка)
  const sortedSpots = [...getCastleBuildingSpots(castleObj.faction)].sort((a, b) => a.y - b.y);
  for (const sp of sortedSpots) {
    let lv = 0;
    if (sp.key === 'town_hall') lv = castleObj.townHall?.level || 1;
    else if (sp.key === 'mage_guild') lv = castleObj.mageGuild?.level || 0;
    else lv = castleObj.dwellings?.[sp.key]?.built ? Math.max(1, castleObj.dwellings[sp.key].level || 1) : 0;

    drawBuildingBody(
      ctx,
      sp.key,
      sp.x * W,
      sp.y * H,
      sp.w * W,
      sp.h * H,
      lv,
      timeSec,
      selectedKey === sp.key,
      isUndead
    );
  }
}
