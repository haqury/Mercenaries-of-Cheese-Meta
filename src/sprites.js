/**
 * Высокодетализированная система предзапечённых 2.5D-спрайтов в духе Heroes of Might and Magic III.
 * - Разрешение юнитов: 128×160 px на offscreen canvas со сглаживанием (imageSmoothingEnabled = true).
 * - Единый источник света сверху-слева: объёмные линейные и радиальные градиенты,
 *   металлические блики, тёплый рефлекс снизу, проработанные складки ткани.
 * - Героические пропорции 1:6.5–1:7 и выразительная стойка в три четверти.
 * - Предзапечённые силуэты для длинной косой тени по земле (вправо-вниз) и белой вспышки попадания.
 */

export const UNIT_SPRITE_W = 128;
export const UNIT_SPRITE_H = 160;
export const UNIT_FOOT_Y = 146; // единая линия стоп внутри холста 128×160

/**
 * Единая таблица соответствия ключей спрайтов и файлов PNG с прозрачным фоном.
 */
export const SPRITE_PATHS = {
  warrior: 'assets/sprites/warrior.png',
  warrior_attack: 'assets/sprites/warrior_attack.png',
  healer: 'assets/sprites/healer.png',
  healer_cast: 'assets/sprites/healer_cast.png',
  archer: 'assets/sprites/archer.png',
  archer_attack: 'assets/sprites/archer_attack.png',
  buffer: 'assets/sprites/buffer.png',
  buffer_cast: 'assets/sprites/buffer_cast.png',
  support_buff: 'assets/sprites/support_buff.png',
  support_debuff: 'assets/sprites/support_debuff.png',
  enemy_wolf: 'assets/sprites/enemy_wolf.png',
  enemy_bandit: 'assets/sprites/enemy_bandit.png',
  enemy_guard: 'assets/sprites/enemy_guard.png',
  enemy_guard_attack: 'assets/sprites/enemy_guard_attack.png',
  enemy_cultist: 'assets/sprites/enemy_cultist.png',
};

/**
 * Дополнительные боевые позы (удар, выстрел, каст) для живой смены спрайта во время действия.
 */
export const ACTION_SPRITE_MAP = {
  warrior: { attack: 'warrior_attack' },
  healer: { cast: 'healer_cast' },
  archer: { attack: 'archer_attack' },
  buffer: { cast: 'buffer_cast' },
  enemy_guard: { attack: 'enemy_guard_attack' },
};

/**
 * Соответствие реальных ID ролей, юнитов поддержки и врагов из src/logic/constants.js
 * ключам таблицы SPRITE_PATHS.
 */
export const UNIT_SPRITE_ID_MAP = {
  // Герои (ROLES)
  warrior: 'warrior',
  healer: 'healer',
  archer: 'archer',
  buffer: 'buffer',
  // Юниты поддержки (SUPPORT_UNIT_TYPES)
  banner_guard: 'support_buff',
  war_bard: 'support_buff',
  iron_squire: 'support_buff',
  hex_acolyte: 'support_debuff',
  // Враги (ENEMY_TEMPLATES)
  wolf: 'enemy_wolf',
  bandit: 'enemy_bandit',
  goblin: 'enemy_bandit',
  skeleton: 'enemy_bandit',
  orc: 'enemy_guard',
  dark_knight: 'enemy_guard',
  captain: 'enemy_guard',
  cultist: 'enemy_cultist',
};

/**
 * Целевая высота PNG-спрайта относительно drawSize (герои крупнее, поддержка компактнее).
 */
export const SPRITE_TARGET_HEIGHT_SCALE = {
  warrior: 1.08,
  warrior_attack: 1.05,
  healer: 1.04,
  healer_cast: 1.12,
  archer: 1.06,
  archer_attack: 1.08,
  buffer: 1.12,
  buffer_cast: 1.16,
  support_buff: 0.82,
  support_debuff: 0.8,
  enemy_wolf: 0.78,
  enemy_bandit: 0.98,
  enemy_guard: 1.14,
  enemy_guard_attack: 1.18,
  enemy_cultist: 1.02,
};

const ALPHA_TRIM_THRESHOLD = 12;

const spriteCache = new Map();
const flashCache = new Map();
const shadowCache = new Map();
const externalSprites = new Map(); // key -> { status: 'loading'|'ready'|'error', sprite, shadow, anchorXRatio, anchorYRatio }
const pendingPortraits = new Map(); // canvas -> { hero, spriteKey }
let hitFlashScratch = null;

function createOffscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

function hashStr(str) {
  let h = 2166136261;
  const s = String(str || 'unit');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildSilhouette(canvas, color) {
  const { c, ctx } = createOffscreen(canvas.width, canvas.height);
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function getTierIndex(entity) {
  const rarityRank = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
  let best = 0;
  if (entity?.equipment) {
    for (const k of ['weapon', 'armor', 'trinket']) {
      const it = entity.equipment[k];
      if (it && rarityRank[it.rarity] > best) best = rarityRank[it.rarity];
    }
  }
  const lvTier = Math.min(4, Math.floor(Math.max(0, (entity?.level || 1) - 1) / 3));
  return Math.max(best, lvTier);
}

// ---------- Живописные градиентные хелперы (свет сверху-слева, рефлекс снизу-справа) ----------

function linGrad(ctx, x1, y1, x2, y2, stops) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

function radGrad(ctx, x, y, r1, r2, stops) {
  const g = ctx.createRadialGradient(x, y, r1, x, y, r2);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

/** Рисует цилиндрический сегмент (конечность, древко, наруч) с объёмным светом. */
function drawCylSegment(ctx, x1, y1, x2, y2, w1, w2, colors, strokeColor = '#1c1512') {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hw1 = w1 * 0.5;
  const hw2 = w2 * 0.5;

  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const g = linGrad(ctx, mx - nx * hw1, my - ny * hw1, mx + nx * hw1, my + ny * hw1, [
    [0, colors[0]],
    [0.28, colors[1]],
    [0.72, colors[2]],
    [1, colors[3] || colors[2]],
  ]);

  ctx.beginPath();
  ctx.moveTo(x1 - nx * hw1, y1 - ny * hw1);
  ctx.lineTo(x2 - nx * hw2, y2 - ny * hw2);
  ctx.quadraticCurveTo(x2, y2 + hw2 * 0.35, x2 + nx * hw2, y2 + ny * hw2);
  ctx.lineTo(x1 + nx * hw1, y1 + ny * hw1);
  ctx.quadraticCurveTo(x1, y1 - hw1 * 0.35, x1 - nx * hw1, y1 - ny * hw1);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

function drawRivet(ctx, x, y, r = 1.45, color = '#fff0b8') {
  ctx.fillStyle = 'rgba(20, 14, 10, 0.55)';
  ctx.beginPath();
  ctx.arc(x + 0.6, y + 0.7, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.88, 0, Math.PI * 2);
  ctx.fill();
}

function drawLitFace(ctx, cx, cy, rx, ry, skin, browColor = '#3b281d', eyeColor = '#23201e', stern = true) {
  // Neck
  const neckG = linGrad(ctx, cx - rx * 0.55, cy, cx + rx * 0.6, cy, [
    [0, skin[1]],
    [0.55, skin[2]],
    [1, skin[3]],
  ]);
  ctx.fillStyle = neckG;
  ctx.beginPath();
  ctx.roundRect(cx - rx * 0.45, cy + ry * 0.55, rx * 0.9, ry * 0.62, 3);
  ctx.fill();

  // Head silhouette (3/4 turn right)
  const headG = radGrad(ctx, cx - rx * 0.25, cy - ry * 0.28, rx * 0.15, ry * 1.25, [
    [0, skin[0]],
    [0.45, skin[1]],
    [0.82, skin[2]],
    [1, skin[3]],
  ]);
  ctx.fillStyle = headG;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 24, 16, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Jaw & warm bounce light
  ctx.fillStyle = 'rgba(255, 206, 152, 0.18)';
  ctx.beginPath();
  ctx.arc(cx + rx * 0.2, cy + ry * 0.58, rx * 0.45, 0.2, Math.PI - 0.2);
  ctx.fill();

  // Brow ridge shadow
  ctx.fillStyle = 'rgba(64, 34, 22, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.22, cy - ry * 0.08, rx * 0.58, ry * 0.18, 0.05, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (3/4 perspective: left smaller, right forward)
  const drawEye = (ex, ey, ew) => {
    ctx.fillStyle = '#f2ede4';
    ctx.beginPath();
    ctx.ellipse(ex, ey, ew, ew * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(ex + ew * 0.22, ey, ew * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(ex + ew * 0.1, ey - ew * 0.15, ew * 0.16, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(cx - rx * 0.08, cy - ry * 0.04, rx * 0.17);
  drawEye(cx + rx * 0.44, cy - ry * 0.02, rx * 0.2);

  // Eyebrows
  ctx.strokeStyle = browColor;
  ctx.lineWidth = stern ? 1.7 : 1.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.26, cy - ry * 0.24);
  ctx.lineTo(cx + rx * 0.12, cy - ry * (stern ? 0.15 : 0.22));
  ctx.moveTo(cx + rx * 0.28, cy - ry * (stern ? 0.14 : 0.21));
  ctx.lineTo(cx + rx * 0.66, cy - ry * 0.24);
  ctx.stroke();

  // Sculpted nose bridge & shadow
  ctx.strokeStyle = 'rgba(92, 50, 32, 0.58)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx + rx * 0.2, cy - ry * 0.08);
  ctx.lineTo(cx + rx * 0.3, cy + ry * 0.26);
  ctx.lineTo(cx + rx * 0.16, cy + ry * 0.32);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 240, 218, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.15, cy + ry * 0.08, 1.2, ry * 0.16, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  ctx.strokeStyle = stern ? 'rgba(84, 42, 34, 0.72)' : 'rgba(138, 66, 56, 0.7)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx + rx * 0.05, cy + ry * 0.52);
  ctx.quadraticCurveTo(cx + rx * 0.25, cy + ry * (stern ? 0.49 : 0.57), cx + rx * 0.44, cy + ry * 0.52);
  ctx.stroke();
}

function drawBoot(ctx, x, y, w, h, leather, steelCap = null) {
  const g = linGrad(ctx, x - w * 0.5, y - h, x + w * 0.65, y, [
    [0, leather[0]],
    [0.45, leather[1]],
    [1, leather[2]],
  ]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.44, y - h);
  ctx.lineTo(x + w * 0.34, y - h);
  ctx.lineTo(x + w * 0.46, y - h * 0.36);
  ctx.quadraticCurveTo(x + w * 0.88, y - h * 0.22, x + w * 0.84, y - 1);
  ctx.quadraticCurveTo(x + w * 0.2, y + 2, x - w * 0.46, y - 1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1a120f';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  if (steelCap) {
    ctx.fillStyle = linGrad(ctx, x - w * 0.1, y - h * 0.45, x + w * 0.7, y, [
      [0, steelCap[0]],
      [0.5, steelCap[1]],
      [1, steelCap[2]],
    ]);
    ctx.beginPath();
    ctx.ellipse(x + w * 0.36, y - h * 0.22, w * 0.42, h * 0.22, 0.12, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

function drawGlowingCrystal(ctx, cx, cy, w, h, palette) {
  // Soft volumetric glow bloom
  const bloom = ctx.createRadialGradient(cx, cy, 2, cx, cy, h * 1.15);
  bloom.addColorStop(0, palette.glow);
  bloom.addColorStop(0.45, palette.glowMid);
  bloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(cx, cy, h * 1.15, 0, Math.PI * 2);
  ctx.fill();

  const hw = w * 0.5;
  const hh = h * 0.5;
  // Back/right dark facet
  ctx.fillStyle = palette.dark;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy - hh * 0.08);
  ctx.lineTo(cx, cy + hh);
  ctx.closePath();
  ctx.fill();

  // Left lit facet
  ctx.fillStyle = linGrad(ctx, cx - hw, cy - hh, cx, cy + hh, [
    [0, palette.bright],
    [0.5, palette.mid],
    [1, palette.dark],
  ]);
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx - hw, cy - hh * 0.05);
  ctx.lineTo(cx, cy + hh);
  ctx.closePath();
  ctx.fill();

  // Upper bright diamond facet
  ctx.fillStyle = palette.core;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh * 0.92);
  ctx.lineTo(cx - hw * 0.42, cy - hh * 0.12);
  ctx.lineTo(cx + hw * 0.18, cy - hh * 0.06);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy - hh * 0.08);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy - hh * 0.05);
  ctx.closePath();
  ctx.stroke();

  // Sparkle cross
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, cy - hh * 0.45);
  ctx.lineTo(cx - 2.5, cy - hh * 0.22);
  ctx.moveTo(cx - 6, cy - hh * 0.34);
  ctx.lineTo(cx + 1, cy - hh * 0.34);
  ctx.stroke();
}

// ---------- Палитры материалов ----------

const ARMOR_RAMPS = [
  ['#f4f7fa', '#bcc7d4', '#727f8e', '#363f4a'], // tier 0: polished steel
  ['#e3f8ea', '#8bc7a1', '#457a5b', '#223f2e'], // tier 1: emerald plate
  ['#e1eeff', '#80afde', '#3f6b99', '#1f3954'], // tier 2: sapphire plate
  ['#f1e2ff', '#b284db', '#6c4491', '#38204d'], // tier 3: amethyst plate
  ['#fff6d1', '#e8be58', '#a37620', '#54390c'], // tier 4: gilded royal plate
];

const GOLD_RAMP = ['#fff5bf', '#ebc052', '#b07f20', '#5c3f0d'];
const SKIN_RAMP = ['#fce3c8', '#e3b088', '#b87d56', '#784c32'];
const WOOD_RAMP = ['#c7935b', '#8f5e32', '#5c391c', '#2e1b0c'];
const LEATHER_RAMP = ['#8c6244', '#5c3d28', '#332015'];

// =====================================================================
//  1. ВОИН (стальная кираса, заклёпки, плюмаж, гербовый щит, полуторник)
// =====================================================================
function bakeWarrior(tier = 0) {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const arm = ARMOR_RAMPS[tier] || ARMOR_RAMPS[0];
  const cape = tier >= 4
    ? ['#d64c42', '#9e2820', '#631411', '#380907']
    : ['#c9483e', '#8e2720', '#591511', '#330b09'];

  // Billowing crimson cloak behind shoulders
  const cloakG = linGrad(ctx, 20, 42, 74, 134, [
    [0, cape[0]],
    [0.4, cape[1]],
    [0.82, cape[2]],
    [1, cape[3]],
  ]);
  ctx.fillStyle = cloakG;
  ctx.beginPath();
  ctx.moveTo(46, 44);
  ctx.bezierCurveTo(22, 58, 12, 92, 16, 132);
  ctx.quadraticCurveTo(32, 126, 45, 136);
  ctx.quadraticCurveTo(59, 126, 76, 130);
  ctx.bezierCurveTo(78, 96, 74, 62, 68, 44);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#240c0a';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Painted cloak folds
  ctx.strokeStyle = 'rgba(255, 150, 120, 0.28)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(43, 52);
  ctx.quadraticCurveTo(28, 86, 26, 124);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(30, 6, 6, 0.45)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(49, 58);
  ctx.quadraticCurveTo(38, 92, 42, 131);
  ctx.moveTo(57, 62);
  ctx.quadraticCurveTo(60, 96, 59, 127);
  ctx.stroke();

  // Rear leg (right leg behind)
  drawCylSegment(ctx, 64, 86, 71, 112, 14, 11, arm);
  drawCylSegment(ctx, 71, 112, 74, 134, 11, 9, arm);
  drawBoot(ctx, 74, 145, 16, 14, LEATHER_RAMP, arm);

  // Front leg (left leg planted firmly)
  drawCylSegment(ctx, 50, 86, 46, 113, 15, 12, arm);
  drawCylSegment(ctx, 46, 113, 47, 134, 12, 9.5, arm);
  drawBoot(ctx, 47, 145, 17, 14, LEATHER_RAMP, arm);

  // Knee cops with specular gleam
  for (const [kx, ky] of [[46, 112], [71, 111]]) {
    ctx.fillStyle = radGrad(ctx, kx - 2, ky - 2, 1, 7.5, [
      [0, '#ffffff'],
      [0.35, arm[0]],
      [0.8, arm[2]],
      [1, arm[3]],
    ]);
    ctx.beginPath();
    ctx.ellipse(kx, ky, 6.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b1d20';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Crimson surcoat tabard & tassets (armored skirt plates)
  const tabG = linGrad(ctx, 46, 78, 72, 112, [
    [0, cape[0]],
    [0.5, cape[1]],
    [1, cape[2]],
  ]);
  ctx.fillStyle = tabG;
  ctx.beginPath();
  ctx.moveTo(49, 80);
  ctx.lineTo(68, 80);
  ctx.lineTo(71, 114);
  ctx.lineTo(58, 122);
  ctx.lineTo(47, 114);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = GOLD_RAMP[1];
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Layered steel tassets flanking thighs
  for (const side of [-1, 1]) {
    const tx = 58 + side * 14;
    ctx.fillStyle = linGrad(ctx, tx - 8, 78, tx + 8, 98, [
      [0, arm[0]],
      [0.5, arm[1]],
      [1, arm[3]],
    ]);
    ctx.beginPath();
    ctx.moveTo(tx - 8, 79);
    ctx.lineTo(tx + 8, 79);
    ctx.lineTo(tx + 7 + side * 3, 99);
    ctx.lineTo(tx - 6 + side * 2, 102);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.strokeStyle = GOLD_RAMP[1];
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx - 6 + side * 2, 99);
    ctx.lineTo(tx + 6 + side * 3, 97);
    ctx.stroke();
    drawRivet(ctx, tx - 4, 83);
    drawRivet(ctx, tx + 4, 83);
  }

  // Sculpted steel cuirass (heroic V-taper)
  const cuirassG = linGrad(ctx, 36, 42, 79, 80, [
    [0, arm[0]],
    [0.26, arm[1]],
    [0.72, arm[2]],
    [1, arm[3]],
  ]);
  ctx.fillStyle = cuirassG;
  ctx.beginPath();
  ctx.moveTo(39, 44);
  ctx.quadraticCurveTo(58, 39, 77, 45);
  ctx.lineTo(74, 78);
  ctx.quadraticCurveTo(58, 86, 43, 78);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1c1816';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Central chest ridge & specular glint
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(57, 45);
  ctx.lineTo(59, 77);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.beginPath();
  ctx.ellipse(49, 54, 7, 9, -0.35, 0, Math.PI * 2);
  ctx.fill();
  // Warm bounce light along lower rim
  ctx.strokeStyle = 'rgba(245, 198, 128, 0.38)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(45, 76);
  ctx.quadraticCurveTo(59, 82, 72, 76);
  ctx.stroke();

  // Gold collar & belt trim with rivets
  ctx.strokeStyle = GOLD_RAMP[1];
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(44, 46);
  ctx.quadraticCurveTo(58, 53, 72, 46);
  ctx.stroke();
  drawCylSegment(ctx, 43, 77, 74, 77, 7, 7, LEATHER_RAMP);
  ctx.fillStyle = linGrad(ctx, 52, 72, 66, 82, [
    [0, GOLD_RAMP[0]],
    [0.5, GOLD_RAMP[1]],
    [1, GOLD_RAMP[3]],
  ]);
  ctx.beginPath();
  ctx.roundRect(53, 72.5, 11, 9, 2);
  ctx.fill();
  ctx.strokeStyle = '#3b2809';
  ctx.lineWidth = 1;
  ctx.stroke();
  drawRivet(ctx, 45, 50);
  drawRivet(ctx, 71, 50);
  drawRivet(ctx, 46, 68);
  drawRivet(ctx, 70, 68);

  // Sword arm (right side raised with semi-two-handed broadsword)
  drawCylSegment(ctx, 76, 48, 92, 62, 12, 10, arm);
  drawCylSegment(ctx, 92, 62, 99, 51, 10, 9, arm);
  // Hand-and-a-half broadsword (with fuller & specular gleam)
  ctx.save();
  ctx.translate(99, 49);
  ctx.rotate(0.24);
  // Blade shadow edge
  ctx.fillStyle = linGrad(ctx, -5, -62, 5, -6, [
    [0, '#f2f6fa'],
    [0.45, '#b8c4d1'],
    [1, '#687482'],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.lineTo(5.2, -52);
  ctx.lineTo(4.2, -2);
  ctx.lineTo(-4.2, -2);
  ctx.lineTo(-5.2, -52);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1e2226';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  // Razor specular half (left lit face)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.moveTo(0, -63);
  ctx.lineTo(-4.6, -51);
  ctx.lineTo(-3.6, -3);
  ctx.lineTo(0, -3);
  ctx.closePath();
  ctx.fill();
  // Fuller groove
  ctx.strokeStyle = 'rgba(54, 62, 74, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(0, -8);
  ctx.stroke();
  // Ornate gilded crossguard
  ctx.fillStyle = linGrad(ctx, -12, -3, 12, 3, [
    [0, GOLD_RAMP[0]],
    [0.5, GOLD_RAMP[1]],
    [1, GOLD_RAMP[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(-12, -3);
  ctx.quadraticCurveTo(0, 1.5, 12, -3);
  ctx.lineTo(11, 2.5);
  ctx.quadraticCurveTo(0, 5, -11, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3b2608';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Leather-wrapped grip & pommel
  drawCylSegment(ctx, 0, 3, 0, 18, 4.5, 4, LEATHER_RAMP);
  ctx.fillStyle = radGrad(ctx, -1, 19, 1, 5, [
    [0, GOLD_RAMP[0]],
    [0.6, GOLD_RAMP[1]],
    [1, GOLD_RAMP[3]],
  ]);
  ctx.beginPath();
  ctx.arc(0, 20, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Armored gauntlet holding hilt
  ctx.fillStyle = arm[1];
  ctx.beginPath();
  ctx.ellipse(99, 51, 6, 5, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d1c1a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Layered Pauldrons (rounded plate + gold lip)
  for (const [px, py, rot] of [[37, 47, -0.35], [77, 48, 0.35]]) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.fillStyle = radGrad(ctx, -4, -6, 2, 16, [
      [0, '#ffffff'],
      [0.25, arm[0]],
      [0.62, arm[1]],
      [1, arm[3]],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1d1a18';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.strokeStyle = GOLD_RAMP[1];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 2, 12.2, 8.2, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();
    drawRivet(ctx, -6, -3);
    drawRivet(ctx, 6, -2);
    ctx.restore();
  }

  // Head & Crested Steel Helm
  drawLitFace(ctx, 59, 32, 9.5, 11, SKIN_RAMP, '#42281b', '#23201c', true);
  // Sweeping crimson plume behind helm
  const plumeG = linGrad(ctx, 26, 4, 62, 26, [
    [0, '#f26a5d'],
    [0.45, cape[1]],
    [1, cape[3]],
  ]);
  ctx.fillStyle = plumeG;
  ctx.beginPath();
  ctx.moveTo(57, 13);
  ctx.bezierCurveTo(42, 0, 24, 10, 21, 29);
  ctx.quadraticCurveTo(32, 22, 41, 28);
  ctx.quadraticCurveTo(44, 17, 57, 19);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b0d0a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Helm bowl & cheek guards
  ctx.fillStyle = radGrad(ctx, 52, 18, 2, 18, [
    [0, '#ffffff'],
    [0.24, arm[0]],
    [0.64, arm[1]],
    [1, arm[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(47, 30);
  ctx.quadraticCurveTo(46, 13, 59, 12);
  ctx.quadraticCurveTo(72, 13, 71, 27);
  ctx.lineTo(66, 26);
  ctx.quadraticCurveTo(59, 22, 52, 27);
  ctx.lineTo(52, 39);
  ctx.lineTo(47, 36);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1d1c1a';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Gold helm brow band & nasal guard
  ctx.strokeStyle = GOLD_RAMP[1];
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(48, 25);
  ctx.quadraticCurveTo(59, 21, 70, 25);
  ctx.stroke();
  ctx.fillStyle = GOLD_RAMP[0];
  ctx.fillRect(59, 11, 4, 12);
  drawRivet(ctx, 50, 24, 1.3);
  drawRivet(ctx, 68, 24, 1.3);

  // Heraldic embossed kite shield (left foreground)
  ctx.save();
  ctx.translate(31, 81);
  ctx.rotate(-0.08);
  // Rim outer bevel
  ctx.fillStyle = linGrad(ctx, -18, -24, 18, 30, [
    [0, GOLD_RAMP[0]],
    [0.45, GOLD_RAMP[1]],
    [1, GOLD_RAMP[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(-17, -23);
  ctx.quadraticCurveTo(0, -28, 17, -23);
  ctx.bezierCurveTo(19, 0, 12, 22, 0, 34);
  ctx.bezierCurveTo(-12, 22, -19, 0, -17, -23);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#241807';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Inner crimson field
  ctx.fillStyle = linGrad(ctx, -14, -20, 15, 28, [
    [0, '#e36358'],
    [0.4, cape[1]],
    [1, cape[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(-13.5, -19.5);
  ctx.quadraticCurveTo(0, -23.5, 13.5, -19.5);
  ctx.bezierCurveTo(15, 0, 9.5, 18.5, 0, 29);
  ctx.bezierCurveTo(-9.5, 18.5, -15, 0, -13.5, -19.5);
  ctx.closePath();
  ctx.fill();
  // Embossed golden cross/lion emblem
  ctx.fillStyle = linGrad(ctx, -9, -12, 9, 14, [
    [0, '#fff7cc'],
    [0.5, GOLD_RAMP[1]],
    [1, GOLD_RAMP[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(3, -5);
  ctx.lineTo(10.5, -2);
  ctx.lineTo(3, 2);
  ctx.lineTo(0, 19);
  ctx.lineTo(-3, 2);
  ctx.lineTo(-10.5, -2);
  ctx.lineTo(-3, -5);
  ctx.closePath();
  ctx.fill();
  // Shield top specular wash
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.beginPath();
  ctx.ellipse(-5, -10, 7, 11, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // Rivets along rim
  for (const [rx, ry] of [[-13, -19], [0, -22.5], [13, -19], [-13, 2], [13, 2], [-7, 20], [7, 20]]) {
    drawRivet(ctx, rx, ry, 1.3);
  }
  ctx.restore();

  return c;
}

// =====================================================================
//  2. ЛЕКАРЬ (кремово-изумрудная ряса, золотое шитьё, фляги, кристалл)
// =====================================================================
function bakeHealer(tier = 0) {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const cream = ['#fffcf2', '#e8dfc9', '#bfb396', '#7d725b'];
  const green = tier >= 3
    ? ['#96f5b9', '#3ca668', '#1f663d', '#0f3620']
    : ['#7ee6a6', '#338c58', '#1d5936', '#10301e'];
  const gold = GOLD_RAMP;

  // Boots peeking gently at foot line
  drawBoot(ctx, 50, 145, 13, 10, LEATHER_RAMP);
  drawBoot(ctx, 71, 145, 13, 10, LEATHER_RAMP);

  // Full layered cream robe skirt with soft painterly folds
  const skirtG = linGrad(ctx, 32, 62, 90, 142, [
    [0, cream[0]],
    [0.36, cream[1]],
    [0.78, cream[2]],
    [1, cream[3]],
  ]);
  ctx.fillStyle = skirtG;
  ctx.beginPath();
  ctx.moveTo(46, 56);
  ctx.lineTo(74, 56);
  ctx.bezierCurveTo(84, 88, 88, 118, 90, 142);
  ctx.quadraticCurveTo(60, 148, 30, 141);
  ctx.bezierCurveTo(33, 116, 38, 86, 46, 56);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b241b';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // Soft vertical drapery folds
  ctx.strokeStyle = 'rgba(110, 94, 68, 0.34)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(47, 74);
  ctx.quadraticCurveTo(42, 108, 41, 140);
  ctx.moveTo(73, 74);
  ctx.quadraticCurveTo(78, 108, 79, 140);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 245, 0.55)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(52, 72);
  ctx.quadraticCurveTo(48, 106, 48, 138);
  ctx.stroke();

  // Emerald gold-embroidered bottom hem border
  ctx.strokeStyle = green[1];
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(31, 137);
  ctx.quadraticCurveTo(60, 143, 89, 138);
  ctx.stroke();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, 133.5);
  ctx.quadraticCurveTo(60, 139.5, 88, 134.5);
  ctx.moveTo(31, 140.5);
  ctx.quadraticCurveTo(60, 146, 89, 141.5);
  ctx.stroke();

  // Center emerald & gold embroidered stole
  ctx.fillStyle = linGrad(ctx, 54, 60, 68, 140, [
    [0, green[0]],
    [0.45, green[1]],
    [1, green[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(54, 58);
  ctx.lineTo(66, 58);
  ctx.lineTo(69, 141);
  ctx.lineTo(51, 141);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Gold filigree diamonds down stole
  ctx.fillStyle = gold[0];
  for (let dy = 82; dy <= 128; dy += 16) {
    ctx.beginPath();
    ctx.moveTo(60, dy - 4);
    ctx.lineTo(63.5, dy);
    ctx.lineTo(60, dy + 4);
    ctx.lineTo(56.5, dy);
    ctx.closePath();
    ctx.fill();
  }

  // Leather belt & hanging healing potion flasks
  drawCylSegment(ctx, 43, 73, 77, 73, 6.5, 6.5, LEATHER_RAMP);
  ctx.fillStyle = gold[1];
  ctx.beginPath();
  ctx.roundRect(55, 69.5, 10, 7, 2);
  ctx.fill();
  for (const [fx, fc] of [[44, '#5ce69b'], [50, '#78c6ff']]) {
    ctx.fillStyle = radGrad(ctx, fx - 1, 83, 0.5, 5, [
      [0, '#ffffff'],
      [0.35, fc],
      [1, '#183828'],
    ]);
    ctx.beginPath();
    ctx.arc(fx, 84, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a87d48';
    ctx.fillRect(fx - 1.5, 76, 3, 4.5);
  }

  // Flowing emerald capelet / shoulder mantle
  const mantleG = linGrad(ctx, 32, 42, 86, 72, [
    [0, green[0]],
    [0.35, green[1]],
    [0.78, green[2]],
    [1, green[3]],
  ]);
  ctx.fillStyle = mantleG;
  ctx.beginPath();
  ctx.moveTo(46, 42);
  ctx.quadraticCurveTo(60, 38, 74, 42);
  ctx.bezierCurveTo(86, 48, 89, 62, 82, 70);
  ctx.quadraticCurveTo(60, 62, 37, 70);
  ctx.bezierCurveTo(32, 60, 35, 48, 46, 42);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#14261a';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(38, 69);
  ctx.quadraticCurveTo(60, 61, 81, 69);
  ctx.stroke();

  // Left arm raised with healing mote
  drawCylSegment(ctx, 42, 54, 28, 73, 12, 10, cream);
  ctx.fillStyle = SKIN_RAMP[1];
  ctx.beginPath();
  ctx.ellipse(27, 73, 5, 4.2, -0.3, 0, Math.PI * 2);
  ctx.fill();
  const healOrb = ctx.createRadialGradient(25, 63, 1, 25, 63, 14);
  healOrb.addColorStop(0, 'rgba(220, 255, 232, 0.95)');
  healOrb.addColorStop(0.4, 'rgba(92, 235, 148, 0.55)');
  healOrb.addColorStop(1, 'rgba(92, 235, 148, 0)');
  ctx.fillStyle = healOrb;
  ctx.beginPath();
  ctx.arc(25, 63, 14, 0, Math.PI * 2);
  ctx.fill();

  // Right arm holding carved wooden staff
  drawCylSegment(ctx, 76, 54, 92, 68, 12, 10, cream);
  drawCylSegment(ctx, 94, 42, 92, 145, 5.6, 4.8, WOOD_RAMP);
  // Decorative carved wood spiral bands
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.6;
  for (const by of [62, 82, 118]) {
    ctx.beginPath();
    ctx.moveTo(90.5, by);
    ctx.lineTo(96.5, by - 2);
    ctx.stroke();
  }
  // Ornate brass cradle around crystal
  ctx.strokeStyle = gold[0];
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(94, 44);
  ctx.bezierCurveTo(82, 38, 80, 22, 89, 14);
  ctx.moveTo(94, 44);
  ctx.bezierCurveTo(106, 38, 108, 22, 99, 14);
  ctx.stroke();
  drawGlowingCrystal(ctx, 94, 24, 15, 26, {
    core: '#f0fff6',
    bright: '#9dffbf',
    mid: '#39c772',
    dark: '#146938',
    rim: '#cfffdf',
    glow: 'rgba(130, 255, 178, 0.72)',
    glowMid: 'rgba(56, 204, 112, 0.25)',
  });
  ctx.fillStyle = SKIN_RAMP[1];
  ctx.beginPath();
  ctx.ellipse(93, 68, 5.2, 4.6, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Hood (sculpted behind and wrapping around head)
  const hoodBackG = radGrad(ctx, 54, 20, 4, 25, [
    [0, green[0]],
    [0.42, green[1]],
    [0.82, green[2]],
    [1, green[3]],
  ]);
  ctx.fillStyle = hoodBackG;
  ctx.beginPath();
  ctx.moveTo(43, 44);
  ctx.bezierCurveTo(38, 24, 47, 10, 60, 11);
  ctx.bezierCurveTo(73, 12, 79, 25, 74, 44);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#14261a';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Dark inner hood shadow
  ctx.fillStyle = '#14261a';
  ctx.beginPath();
  ctx.ellipse(60, 31, 10.8, 12.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle lit face & golden circlet
  drawLitFace(ctx, 60, 32, 8.8, 10.4, SKIN_RAMP, '#4e3522', '#265436', false);
  ctx.strokeStyle = gold[0];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(51, 25);
  ctx.quadraticCurveTo(60, 21, 69, 25);
  ctx.stroke();
  ctx.fillStyle = '#7dffb2';
  ctx.beginPath();
  ctx.arc(60, 22.8, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Gold embroidered hood trim
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(45, 43);
  ctx.bezierCurveTo(42, 26, 49, 14, 60, 14);
  ctx.bezierCurveTo(71, 14, 77, 26, 73, 43);
  ctx.stroke();

  return c;
}

// =====================================================================
//  3. БАФФЕР (синий бархат, латные наплечники, плащ, высокое знамя)
// =====================================================================
function bakeBuffer(tier = 0) {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const velvet = tier >= 3
    ? ['#9ab7ff', '#4b68c4', '#273a7a', '#131f47']
    : ['#7fb1f5', '#2e5ea1', '#1a3866', '#0d1f3d'];
  const gold = GOLD_RAMP;
  const arm = ARMOR_RAMPS[Math.min(4, tier)];

  // Sweeping noble cloak
  const cloakG = linGrad(ctx, 14, 42, 74, 136, [
    [0, velvet[0]],
    [0.38, velvet[1]],
    [0.78, velvet[2]],
    [1, velvet[3]],
  ]);
  ctx.fillStyle = cloakG;
  ctx.beginPath();
  ctx.moveTo(46, 44);
  ctx.bezierCurveTo(20, 56, 10, 96, 15, 136);
  ctx.quadraticCurveTo(32, 128, 46, 138);
  ctx.quadraticCurveTo(64, 128, 76, 132);
  ctx.bezierCurveTo(78, 92, 72, 58, 66, 44);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0c182b';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // Painted folds
  ctx.strokeStyle = 'rgba(170, 212, 255, 0.25)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(42, 54);
  ctx.quadraticCurveTo(24, 92, 23, 128);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(8, 16, 36, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(50, 62);
  ctx.quadraticCurveTo(36, 98, 39, 134);
  ctx.stroke();

  // Tall War Banner (behind & right side, high finial)
  drawCylSegment(ctx, 96, 10, 96, 146, 5.2, 4.4, WOOD_RAMP);
  // Gold spear finial
  ctx.fillStyle = linGrad(ctx, 92, 2, 100, 14, [
    [0, '#fff9d6'],
    [0.5, gold[1]],
    [1, gold[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(96, 2);
  ctx.lineTo(101, 10);
  ctx.lineTo(96, 14);
  ctx.lineTo(91, 10);
  ctx.closePath();
  ctx.fill();

  // Large billowing fabric banner with folds, tassels & golden emblem
  const banG = linGrad(ctx, 96, 16, 126, 78, [
    [0, '#66a8f5'],
    [0.35, velvet[1]],
    [0.75, velvet[2]],
    [1, velvet[3]],
  ]);
  ctx.fillStyle = banG;
  ctx.beginPath();
  ctx.moveTo(97, 17);
  ctx.bezierCurveTo(109, 15, 118, 22, 125, 19);
  ctx.bezierCurveTo(123, 40, 127, 58, 122, 74);
  ctx.lineTo(114, 66);
  ctx.lineTo(109, 77);
  ctx.lineTo(101, 67);
  ctx.lineTo(97, 74);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Banner wave highlights & creases
  ctx.fillStyle = 'rgba(205, 232, 255, 0.2)';
  ctx.beginPath();
  ctx.ellipse(107, 36, 6, 16, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 22, 48, 0.42)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(114, 20);
  ctx.quadraticCurveTo(112, 44, 115, 65);
  ctx.stroke();

  // Golden sun/crest on banner
  ctx.fillStyle = linGrad(ctx, 102, 28, 118, 56, [
    [0, '#fff7cc'],
    [0.5, gold[1]],
    [1, gold[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(110, 28);
  ctx.lineTo(114, 38);
  ctx.lineTo(120, 42);
  ctx.lineTo(114, 46);
  ctx.lineTo(110, 56);
  ctx.lineTo(106, 46);
  ctx.lineTo(100, 42);
  ctx.lineTo(106, 38);
  ctx.closePath();
  ctx.fill();
  // Hanging gold tassels
  for (const [tx, ty] of [[97, 74], [109, 77], [122, 74]]) {
    ctx.strokeStyle = gold[1];
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx, ty + 6);
    ctx.stroke();
    ctx.fillStyle = gold[0];
    ctx.beginPath();
    ctx.arc(tx, ty + 6.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Legs & boots
  drawCylSegment(ctx, 49, 88, 46, 134, 13, 10, ['#4d5b6b', '#313b47', '#1d242d']);
  drawCylSegment(ctx, 64, 88, 70, 134, 13, 10, ['#4d5b6b', '#313b47', '#1d242d']);
  drawBoot(ctx, 46, 145, 16, 14, LEATHER_RAMP, gold);
  drawBoot(ctx, 70, 145, 16, 14, LEATHER_RAMP, gold);

  // Royal blue velvet doublet / camisole
  const dubG = linGrad(ctx, 38, 44, 77, 106, [
    [0, velvet[0]],
    [0.32, velvet[1]],
    [0.75, velvet[2]],
    [1, velvet[3]],
  ]);
  ctx.fillStyle = dubG;
  ctx.beginPath();
  ctx.moveTo(41, 45);
  ctx.quadraticCurveTo(58, 40, 75, 45);
  ctx.lineTo(73, 76);
  ctx.lineTo(79, 108);
  ctx.lineTo(58, 114);
  ctx.lineTo(39, 108);
  ctx.lineTo(44, 76);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#111d33';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Gold center braid & waist sash
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(58, 45);
  ctx.lineTo(58, 113);
  ctx.stroke();
  drawCylSegment(ctx, 43, 76, 74, 76, 7, 7, gold);
  drawRivet(ctx, 52, 54);
  drawRivet(ctx, 64, 54);
  drawRivet(ctx, 52, 65);
  drawRivet(ctx, 64, 65);

  // Left arm holding glowing arcane tome
  drawCylSegment(ctx, 40, 52, 27, 74, 12, 10, velvet);
  ctx.save();
  ctx.translate(23, 79);
  ctx.rotate(-0.14);
  ctx.fillStyle = '#5c331e';
  ctx.beginPath();
  ctx.roundRect(-10, -12, 20, 24, 2);
  ctx.fill();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const tomeGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, 13);
  tomeGlow.addColorStop(0, '#e8f7ff');
  tomeGlow.addColorStop(0.4, '#66b8ff');
  tomeGlow.addColorStop(1, 'rgba(60, 140, 255, 0)');
  ctx.fillStyle = tomeGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right arm gripping banner pole
  drawCylSegment(ctx, 74, 52, 95, 62, 12, 10, velvet);
  ctx.fillStyle = SKIN_RAMP[1];
  ctx.beginPath();
  ctx.ellipse(95, 62, 5.2, 4.8, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Plate Pauldrons (gold-edged steel)
  for (const [px, py, rot] of [[39, 47, -0.3], [75, 48, 0.3]]) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.fillStyle = radGrad(ctx, -3, -5, 2, 15, [
      [0, '#fff9db'],
      [0.3, gold[0]],
      [0.62, arm[1]],
      [1, arm[3]],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.8, 9.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2809';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    drawRivet(ctx, -5, -2);
    drawRivet(ctx, 5, -2);
    ctx.restore();
  }

  // Head & noble velvet plumed hat
  drawLitFace(ctx, 58, 32, 9, 10.6, SKIN_RAMP, '#3d2a1d', '#24416b', true);
  // Sweeping golden feather
  ctx.fillStyle = linGrad(ctx, 22, 6, 52, 22, [
    [0, '#fff7cc'],
    [0.5, gold[1]],
    [1, '#b87e1c'],
  ]);
  ctx.beginPath();
  ctx.moveTo(49, 19);
  ctx.bezierCurveTo(36, 4, 24, 12, 21, 26);
  ctx.quadraticCurveTo(34, 20, 48, 22);
  ctx.closePath();
  ctx.fill();
  // Hat brim & crown
  ctx.fillStyle = linGrad(ctx, 40, 12, 74, 26, [
    [0, velvet[0]],
    [0.5, velvet[1]],
    [1, velvet[3]],
  ]);
  ctx.beginPath();
  ctx.ellipse(58, 23, 18, 5, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(46, 22);
  ctx.quadraticCurveTo(50, 10, 60, 11);
  ctx.quadraticCurveTo(70, 12, 70, 22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = gold[1];
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(46, 22);
  ctx.quadraticCurveTo(58, 19, 70, 22);
  ctx.stroke();

  return c;
}

// =====================================================================
//  4. ЮНИТЫ ПОДДЕРЖКИ (2.5D стиль, компактнее на арене)
// =====================================================================
function bakeSupportBuff() {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const arm = ARMOR_RAMPS[0];
  const green = ['#95f0b8', '#429e65', '#215937', '#102e1c'];

  drawCylSegment(ctx, 51, 88, 49, 134, 12, 9.5, arm);
  drawCylSegment(ctx, 66, 88, 70, 134, 12, 9.5, arm);
  drawBoot(ctx, 49, 145, 14, 13, LEATHER_RAMP);
  drawBoot(ctx, 70, 145, 14, 13, LEATHER_RAMP);

  // Buff pennant pole
  drawCylSegment(ctx, 90, 16, 90, 145, 4.6, 4, WOOD_RAMP);
  const banG = linGrad(ctx, 91, 20, 118, 58, [
    [0, green[0]],
    [0.5, green[1]],
    [1, green[2]],
  ]);
  ctx.fillStyle = banG;
  ctx.beginPath();
  ctx.moveTo(92, 21);
  ctx.lineTo(118, 28);
  ctx.lineTo(112, 52);
  ctx.lineTo(92, 48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = GOLD_RAMP[1];
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Gambeson tunic & breastplate
  ctx.fillStyle = linGrad(ctx, 42, 48, 76, 96, [
    [0, GOLD_RAMP[0]],
    [0.45, '#bd9339'],
    [1, '#664a15'],
  ]);
  ctx.beginPath();
  ctx.roundRect(43, 47, 31, 46, 8);
  ctx.fill();
  ctx.strokeStyle = '#291c08';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  drawCylSegment(ctx, 72, 54, 89, 64, 11, 9, arm);
  drawLitFace(ctx, 59, 34, 8.5, 10, SKIN_RAMP, '#422c1f', '#24221e', true);
  // Steel sallet helmet
  ctx.fillStyle = radGrad(ctx, 54, 21, 2, 16, [
    [0, '#ffffff'],
    [0.35, arm[0]],
    [0.8, arm[2]],
    [1, arm[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(46, 30);
  ctx.quadraticCurveTo(50, 15, 60, 15);
  ctx.quadraticCurveTo(72, 16, 73, 29);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#202226';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  return c;
}

function bakeSupportDebuff() {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const violet = ['#d3a6ff', '#874cb8', '#4a236b', '#220f33'];

  drawBoot(ctx, 51, 145, 12, 10, LEATHER_RAMP);
  drawBoot(ctx, 68, 145, 12, 10, LEATHER_RAMP);

  // Robe
  const g = linGrad(ctx, 36, 48, 84, 142, [
    [0, violet[0]],
    [0.36, violet[1]],
    [0.8, violet[2]],
    [1, violet[3]],
  ]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(46, 48);
  ctx.lineTo(72, 48);
  ctx.lineTo(84, 141);
  ctx.quadraticCurveTo(60, 147, 36, 141);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1b0b29';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Hood & glowing eyes
  ctx.fillStyle = radGrad(ctx, 53, 24, 3, 24, [
    [0, violet[0]],
    [0.45, violet[1]],
    [1, violet[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(44, 48);
  ctx.bezierCurveTo(38, 22, 54, 8, 61, 10);
  ctx.bezierCurveTo(72, 14, 78, 26, 74, 48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#14081f';
  ctx.beginPath();
  ctx.ellipse(61, 34, 9.5, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f5a6ff';
  ctx.beginPath();
  ctx.arc(57, 33, 2, 0, Math.PI * 2);
  ctx.arc(65, 33, 2, 0, Math.PI * 2);
  ctx.fill();

  // Hex orb staff
  drawCylSegment(ctx, 90, 44, 88, 145, 4.8, 4.2, ['#6b527d', '#402f4d', '#241a2b']);
  drawGlowingCrystal(ctx, 90, 30, 14, 18, {
    core: '#fff0ff',
    bright: '#e8a8ff',
    mid: '#a64be0',
    dark: '#4d1970',
    rim: '#f5d4ff',
    glow: 'rgba(218, 130, 255, 0.7)',
    glowMid: 'rgba(160, 72, 220, 0.25)',
  });

  return c;
}

// =====================================================================
//  5. ВРАГИ: Тёмно-стальной рогатый рыцарь / демон с секирой
// =====================================================================
function bakeEnemyGuard(isDark = false) {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const iron = isDark
    ? ['#9aa0ab', '#535863', '#2d3038', '#15171c']
    : ['#b5bcc4', '#6d737d', '#3e424a', '#1d1f24'];
  const crimson = ['#f06254', '#ab2920', '#61130f', '#330806'];
  const horn = ['#f5ebd5', '#c7b89c', '#736552'];

  // Massive legs & steel greaves
  drawCylSegment(ctx, 48, 86, 43, 113, 17, 13.5, iron);
  drawCylSegment(ctx, 43, 113, 45, 135, 13.5, 11, iron);
  drawBoot(ctx, 45, 145, 18, 15, ['#3d2a24', '#261814', '#140c0a'], iron);

  drawCylSegment(ctx, 68, 86, 75, 112, 17, 13.5, iron);
  drawCylSegment(ctx, 75, 112, 77, 135, 13.5, 11, iron);
  drawBoot(ctx, 77, 145, 18, 15, ['#3d2a24', '#261814', '#140c0a'], iron);

  // Brutal double-bladed battle axe (right hand / diagonal)
  drawCylSegment(ctx, 92, 14, 96, 145, 6.2, 5.4, ['#6b4c38', '#422c20', '#21140f']);
  // Crescent blades with hammered steel & gleaming bevels
  for (const side of [-1, 1]) {
    ctx.fillStyle = linGrad(ctx, 92, 18, 92 + side * 28, 52, [
      [0, iron[2]],
      [0.45, iron[1]],
      [0.82, iron[0]],
      [1, '#f2f6fa'],
    ]);
    ctx.beginPath();
    ctx.moveTo(92, 26);
    ctx.quadraticCurveTo(92 + side * 14, 18, 92 + side * 26, 13);
    ctx.bezierCurveTo(92 + side * 30, 30, 92 + side * 28, 48, 92 + side * 22, 58);
    ctx.quadraticCurveTo(92 + side * 12, 46, 92, 44);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Bright sharpened edge highlight
    ctx.strokeStyle = '#f2f5f8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(92 + side * 25.5, 14);
    ctx.bezierCurveTo(92 + side * 29, 30, 92 + side * 27, 47, 92 + side * 21.5, 57);
    ctx.stroke();
  }
  ctx.fillStyle = iron[0];
  ctx.beginPath();
  ctx.moveTo(92, 5);
  ctx.lineTo(96, 20);
  ctx.lineTo(88, 20);
  ctx.closePath();
  ctx.fill();

  // Heavy tattered crimson loin tabard
  ctx.fillStyle = linGrad(ctx, 48, 76, 70, 120, [
    [0, crimson[0]],
    [0.5, crimson[1]],
    [1, crimson[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(49, 78);
  ctx.lineTo(69, 78);
  ctx.lineTo(74, 118);
  ctx.lineTo(62, 112);
  ctx.lineTo(54, 122);
  ctx.lineTo(44, 112);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#240806';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Heavy engraved iron cuirass
  const chestG = linGrad(ctx, 32, 42, 86, 84, [
    [0, iron[0]],
    [0.24, iron[1]],
    [0.7, iron[2]],
    [1, iron[3]],
  ]);
  ctx.fillStyle = chestG;
  ctx.beginPath();
  ctx.moveTo(35, 44);
  ctx.quadraticCurveTo(60, 38, 84, 44);
  ctx.lineTo(78, 82);
  ctx.quadraticCurveTo(60, 90, 41, 82);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#121215';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Subtle crimson demonic rune etching on chest
  ctx.strokeStyle = 'rgba(245, 92, 68, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(60, 50);
  ctx.lineTo(65, 62);
  ctx.lineTo(60, 74);
  ctx.lineTo(55, 62);
  ctx.closePath();
  ctx.stroke();
  // Rivets & warm lower bounce reflection
  drawRivet(ctx, 43, 52, 1.5, iron[0]);
  drawRivet(ctx, 76, 52, 1.5, iron[0]);
  drawRivet(ctx, 45, 74, 1.5, iron[0]);
  drawRivet(ctx, 74, 74, 1.5, iron[0]);
  ctx.strokeStyle = 'rgba(255, 132, 82, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(43, 80);
  ctx.quadraticCurveTo(60, 86, 76, 80);
  ctx.stroke();

  // Arms
  drawCylSegment(ctx, 36, 50, 26, 76, 13, 11, iron);
  drawCylSegment(ctx, 82, 50, 94, 66, 13.5, 11, iron);

  // Spiked massive pauldrons
  for (const [px, py, side] of [[34, 47, -1], [83, 47, 1]]) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(side * 0.32);
    ctx.fillStyle = radGrad(ctx, -4, -6, 2, 18, [
      [0, iron[0]],
      [0.45, iron[1]],
      [0.85, iron[2]],
      [1, iron[3]],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#121215';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Iron spikes
    ctx.fillStyle = iron[0];
    ctx.beginPath();
    ctx.moveTo(side * 8, -10);
    ctx.lineTo(side * 16, -24);
    ctx.lineTo(side * 15, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Horned Iron Helm with glowing ember visor
  // Curved demon/bull horns
  for (const side of [-1, 1]) {
    ctx.fillStyle = linGrad(ctx, 60 + side * 12, 20, 60 + side * 28, 4, [
      [0, horn[2]],
      [0.5, horn[1]],
      [1, horn[0]],
    ]);
    ctx.beginPath();
    ctx.moveTo(60 + side * 11, 20);
    ctx.bezierCurveTo(60 + side * 24, 17, 60 + side * 30, 8, 60 + side * 26, 2);
    ctx.bezierCurveTo(60 + side * 22, 10, 60 + side * 17, 13, 60 + side * 10, 15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#241c16';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Great helm dome
  ctx.fillStyle = radGrad(ctx, 52, 18, 2, 18, [
    [0, iron[0]],
    [0.42, iron[1]],
    [0.82, iron[2]],
    [1, iron[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(46, 36);
  ctx.quadraticCurveTo(46, 11, 60, 11);
  ctx.quadraticCurveTo(74, 11, 74, 36);
  ctx.lineTo(66, 43);
  ctx.lineTo(54, 43);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#121215';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Dark visor & glowing eyes
  ctx.fillStyle = '#120a0a';
  ctx.beginPath();
  ctx.roundRect(49, 25, 22, 6, 2);
  ctx.fill();
  const glow = ctx.createRadialGradient(55, 28, 0.5, 55, 28, 6);
  glow.addColorStop(0, '#fff2b0');
  glow.addColorStop(0.4, '#ff6840');
  glow.addColorStop(1, 'rgba(255,60,30,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(55, 28, 6, 0, Math.PI * 2);
  ctx.arc(65, 28, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffec9e';
  ctx.beginPath();
  ctx.ellipse(55, 28, 2.4, 1.3, 0.15, 0, Math.PI * 2);
  ctx.ellipse(65, 28, 2.4, 1.3, -0.15, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

// =====================================================================
//  6. КОСТЯНОЙ ВОИН (анатомический скелет) И РАЗБОЙНИК
// =====================================================================
function bakeEnemyRaider(isSkeleton = false) {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const crimson = ['#e0584c', '#9c2d26', '#5c1411'];
  const steel = ['#d1d7de', '#878e99', '#4a4e57'];
  const bone = ['#fff9e8', '#dfd4b8', '#a6987a', '#615643'];

  if (isSkeleton) {
    // Femur & tibia bone legs
    drawCylSegment(ctx, 51, 86, 47, 114, 6.2, 5.2, bone);
    drawCylSegment(ctx, 47, 114, 48, 142, 5.4, 4.4, bone);
    drawCylSegment(ctx, 68, 86, 73, 114, 6.2, 5.2, bone);
    drawCylSegment(ctx, 73, 114, 75, 142, 5.4, 4.4, bone);
    drawBoot(ctx, 48, 145, 13, 8, ['#362d26', '#211a16', '#120e0b']);
    drawBoot(ctx, 75, 145, 13, 8, ['#362d26', '#211a16', '#120e0b']);

    // Spine & pelvis
    ctx.fillStyle = bone[1];
    ctx.beginPath();
    ctx.ellipse(59, 86, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#362d22';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawCylSegment(ctx, 59, 44, 59, 82, 5.5, 5, bone);

    // Sculpted ribcage (individual curved ribs over dark torso cavity)
    ctx.fillStyle = 'rgba(24, 18, 15, 0.72)';
    ctx.beginPath();
    ctx.ellipse(59, 60, 12.5, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      const ry = 49 + i * 7;
      const rw = 14 - i * 1.4;
      ctx.strokeStyle = i === 0 ? bone[0] : bone[1];
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(59 - rw, ry);
      ctx.quadraticCurveTo(59, ry + 4.5, 59 + rw, ry);
      ctx.stroke();
    }

    // Tattered crimson shoulder drape
    ctx.fillStyle = linGrad(ctx, 36, 42, 82, 58, [
      [0, crimson[0]],
      [0.5, crimson[1]],
      [1, crimson[2]],
    ]);
    ctx.beginPath();
    ctx.moveTo(39, 43);
    ctx.lineTo(79, 43);
    ctx.lineTo(84, 55);
    ctx.lineTo(72, 50);
    ctx.lineTo(66, 58);
    ctx.lineTo(44, 51);
    ctx.closePath();
    ctx.fill();

    // Arms (bony humerus + radius)
    drawCylSegment(ctx, 41, 48, 30, 78, 5, 4.2, bone);
    drawCylSegment(ctx, 78, 48, 93, 62, 5, 4.2, bone);

    // Worn notched sword
    ctx.save();
    ctx.translate(93, 60);
    ctx.rotate(0.28);
    ctx.fillStyle = linGrad(ctx, -4, -52, 4, 0, [
      [0, steel[0]],
      [0.5, steel[1]],
      [1, steel[2]],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(4.2, -40);
    ctx.lineTo(3.6, -24);
    ctx.lineTo(1.5, -21); // battle notch
    ctx.lineTo(3.8, -17);
    ctx.lineTo(3.6, -2);
    ctx.lineTo(-3.6, -2);
    ctx.lineTo(-4.2, -40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1f1c19';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#6b5336';
    ctx.fillRect(-10, -2, 20, 4);
    ctx.restore();

    // Round wooden/iron shield
    ctx.save();
    ctx.translate(31, 79);
    ctx.fillStyle = radGrad(ctx, -5, -7, 2, 22, [
      [0, crimson[0]],
      [0.5, crimson[1]],
      [1, '#330c09'],
    ]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 18, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = steel[1];
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.fillStyle = radGrad(ctx, -2, -2, 1, 6, [
      [0, '#ffffff'],
      [0.45, steel[0]],
      [1, steel[2]],
    ]);
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Anatomical skull with glowing amber eye sockets
    ctx.fillStyle = radGrad(ctx, 54, 22, 2, 15, [
      [0, bone[0]],
      [0.5, bone[1]],
      [0.88, bone[2]],
      [1, bone[3]],
    ]);
    ctx.beginPath();
    ctx.ellipse(59, 25, 10.5, 11.5, 0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(53, 32, 12, 8);
    ctx.strokeStyle = '#33281d';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Sockets
    ctx.fillStyle = '#1a0e0e';
    ctx.beginPath();
    ctx.ellipse(55.5, 25, 3, 2.8, 0, 0, Math.PI * 2);
    ctx.ellipse(63.5, 25, 3, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8a4c';
    ctx.beginPath();
    ctx.arc(55.8, 25, 1.5, 0, Math.PI * 2);
    ctx.arc(63.2, 25, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Nasal & teeth
    ctx.fillStyle = '#1a0e0e';
    ctx.beginPath();
    ctx.moveTo(59.5, 28);
    ctx.lineTo(61.5, 32);
    ctx.lineTo(57.5, 32);
    ctx.closePath();
    ctx.fill();
    for (let tx = 54; tx <= 63; tx += 3) {
      ctx.fillStyle = bone[0];
      ctx.fillRect(tx, 34.5, 1.8, 4.2);
    }
    return c;
  }

  // Warm crimson bandit raider with curved scimitar
  drawCylSegment(ctx, 50, 86, 47, 134, 13, 10, ['#664834', '#402a1d', '#241710']);
  drawCylSegment(ctx, 66, 86, 72, 134, 13, 10, ['#664834', '#402a1d', '#241710']);
  drawBoot(ctx, 47, 145, 15, 12, LEATHER_RAMP);
  drawBoot(ctx, 72, 145, 15, 12, LEATHER_RAMP);

  // Leather/crimson jerkin
  ctx.fillStyle = linGrad(ctx, 40, 46, 78, 92, [
    [0, crimson[0]],
    [0.45, crimson[1]],
    [1, crimson[2]],
  ]);
  ctx.beginPath();
  ctx.roundRect(42, 46, 33, 44, 9);
  ctx.fill();
  ctx.strokeStyle = '#240b0a';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  drawCylSegment(ctx, 42, 74, 75, 74, 6.5, 6.5, LEATHER_RAMP);
  drawCylSegment(ctx, 72, 52, 91, 68, 11, 9, crimson);

  // Curved scimitar
  ctx.save();
  ctx.translate(91, 67);
  ctx.rotate(0.2);
  ctx.fillStyle = linGrad(ctx, -4, -46, 12, 0, [
    [0, '#ffffff'],
    [0.4, steel[0]],
    [1, steel[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.quadraticCurveTo(10, -26, 2, -48);
  ctx.quadraticCurveTo(1, -24, -4, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1f1c19';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // Hooded face
  ctx.fillStyle = radGrad(ctx, 54, 22, 2, 22, [
    [0, crimson[0]],
    [0.48, crimson[1]],
    [1, crimson[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(45, 44);
  ctx.bezierCurveTo(40, 22, 50, 10, 61, 11);
  ctx.bezierCurveTo(73, 12, 77, 25, 72, 44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1d1010';
  ctx.beginPath();
  ctx.ellipse(60, 32, 9, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  drawLitFace(ctx, 60, 33, 7.6, 8.8, SKIN_RAMP, '#3d2219', '#ff9d42', true);

  return c;
}

// =====================================================================
//  7. ТЁМНЫЙ КУЛЬТИСТ (длинный багровый балахон, капюшон, тлеющий посох)
// =====================================================================
function bakeEnemyCaster() {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const crimson = ['#d9594c', '#8c2220', '#4a1012', '#260609'];
  const charcoal = ['#696270', '#3d3645', '#211c26'];

  drawBoot(ctx, 51, 145, 12, 9, ['#332020', '#1d1112', '#0d0708']);
  drawBoot(ctx, 70, 145, 12, 9, ['#332020', '#1d1112', '#0d0708']);

  // Tall flowing crimson cultist robe with layered folds
  const robeG = linGrad(ctx, 32, 46, 90, 144, [
    [0, crimson[0]],
    [0.34, crimson[1]],
    [0.78, crimson[2]],
    [1, crimson[3]],
  ]);
  ctx.fillStyle = robeG;
  ctx.beginPath();
  ctx.moveTo(45, 48);
  ctx.lineTo(74, 48);
  ctx.bezierCurveTo(85, 86, 89, 118, 91, 143);
  ctx.quadraticCurveTo(60, 148, 29, 143);
  ctx.bezierCurveTo(32, 116, 37, 86, 45, 48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1f0809';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Deep painted robe folds
  ctx.strokeStyle = 'rgba(28, 4, 6, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(49, 68);
  ctx.quadraticCurveTo(43, 108, 41, 142);
  ctx.moveTo(72, 68);
  ctx.quadraticCurveTo(79, 108, 80, 142);
  ctx.stroke();

  // Charcoal & gold arcane stole
  ctx.fillStyle = linGrad(ctx, 52, 54, 68, 140, [
    [0, charcoal[0]],
    [0.5, charcoal[1]],
    [1, charcoal[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(54, 52);
  ctx.lineTo(66, 52);
  ctx.lineTo(69, 142);
  ctx.lineTo(51, 142);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c48e3b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Draped dark shoulder shawl
  ctx.fillStyle = linGrad(ctx, 35, 42, 85, 72, [
    [0, charcoal[0]],
    [0.55, charcoal[1]],
    [1, charcoal[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(44, 42);
  ctx.quadraticCurveTo(60, 38, 76, 42);
  ctx.lineTo(86, 66);
  ctx.quadraticCurveTo(60, 56, 34, 66);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#141017';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Right arm & gnarled smoldering ember staff
  drawCylSegment(ctx, 76, 52, 92, 66, 12, 10, crimson);
  drawCylSegment(ctx, 94, 38, 92, 145, 5.4, 4.6, ['#4a3228', '#2c1c17', '#170d0b']);
  // Clawed prongs holding ember orb
  ctx.strokeStyle = '#3d2820';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(94, 40);
  ctx.bezierCurveTo(81, 34, 80, 20, 88, 12);
  ctx.moveTo(94, 40);
  ctx.bezierCurveTo(107, 34, 108, 20, 100, 12);
  ctx.stroke();
  drawGlowingCrystal(ctx, 94, 24, 14, 20, {
    core: '#fff8d9',
    bright: '#ffba52',
    mid: '#eb572a',
    dark: '#75180c',
    rim: '#ffe09e',
    glow: 'rgba(255, 134, 52, 0.78)',
    glowMid: 'rgba(218, 62, 24, 0.3)',
  });

  // Tall pointed cultist hood
  ctx.fillStyle = radGrad(ctx, 54, 19, 3, 28, [
    [0, crimson[0]],
    [0.42, crimson[1]],
    [0.82, crimson[2]],
    [1, crimson[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(43, 48);
  ctx.bezierCurveTo(37, 25, 48, 8, 56, 7);
  ctx.bezierCurveTo(67, 6, 78, 22, 75, 48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1f0809';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // Deep shadow inside hood with glowing amber eyes
  ctx.fillStyle = '#140607';
  ctx.beginPath();
  ctx.ellipse(61, 33, 10.5, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  const eyeGlow = ctx.createRadialGradient(57, 32, 0.5, 57, 32, 6);
  eyeGlow.addColorStop(0, '#fff2ad');
  eyeGlow.addColorStop(0.5, '#ff8833');
  eyeGlow.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = eyeGlow;
  ctx.beginPath();
  ctx.arc(57, 32, 6, 0, Math.PI * 2);
  ctx.arc(65, 32, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff0a8';
  ctx.beginPath();
  ctx.ellipse(57, 32, 2.2, 1.3, 0, 0, Math.PI * 2);
  ctx.ellipse(65, 32, 2.2, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

// =====================================================================
//  8. ЛЮТОВОЛК (живописный зверь в стойке прыжка)
// =====================================================================
function bakeEnemyBeast() {
  const { c, ctx } = createOffscreen(UNIT_SPRITE_W, UNIT_SPRITE_H);
  const fur = ['#9c7e65', '#6e523e', '#402e23', '#211711'];

  // Bushy tail
  ctx.fillStyle = linGrad(ctx, 8, 92, 34, 112, [
    [0, fur[0]],
    [0.5, fur[1]],
    [1, fur[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(30, 92);
  ctx.bezierCurveTo(10, 84, 6, 98, 12, 110);
  ctx.quadraticCurveTo(22, 108, 32, 100);
  ctx.closePath();
  ctx.fill();

  // Legs
  drawCylSegment(ctx, 36, 104, 30, 142, 12, 7.5, fur);
  drawCylSegment(ctx, 48, 106, 44, 142, 12, 7.5, fur);
  drawCylSegment(ctx, 78, 102, 82, 142, 13, 8, fur);
  drawCylSegment(ctx, 90, 100, 96, 142, 13, 8, fur);

  // Muscular torso
  ctx.fillStyle = linGrad(ctx, 30, 74, 96, 116, [
    [0, fur[0]],
    [0.35, fur[1]],
    [0.8, fur[2]],
    [1, fur[3]],
  ]);
  ctx.beginPath();
  ctx.ellipse(62, 95, 34, 17, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c120d';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Ruffed mane & spiked crimson collar
  ctx.fillStyle = radGrad(ctx, 82, 80, 4, 24, [
    [0, fur[0]],
    [0.5, fur[1]],
    [1, fur[3]],
  ]);
  ctx.beginPath();
  ctx.ellipse(86, 86, 19, 17, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9c2d26';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.arc(88, 88, 14, 0.9, 2.5);
  ctx.stroke();

  // Head & snarling snout
  ctx.fillStyle = linGrad(ctx, 82, 66, 116, 94, [
    [0, fur[0]],
    [0.5, fur[1]],
    [1, fur[3]],
  ]);
  ctx.beginPath();
  ctx.moveTo(86, 72);
  ctx.lineTo(96, 62); // ear
  ctx.lineTo(99, 71);
  ctx.lineTo(106, 63); // ear 2
  ctx.lineTo(108, 76);
  ctx.lineTo(120, 86);
  ctx.lineTo(116, 94);
  ctx.lineTo(96, 96);
  ctx.lineTo(84, 86);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1c120d';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Crimson eye & ivory fangs
  ctx.fillStyle = '#ff6347';
  ctx.beginPath();
  ctx.arc(101, 79, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff9eb';
  ctx.beginPath();
  ctx.moveTo(111, 90);
  ctx.lineTo(112.5, 95);
  ctx.lineTo(114, 90);
  ctx.moveTo(115, 89);
  ctx.lineTo(116.5, 94);
  ctx.lineTo(118, 89);
  ctx.fill();

  return c;
}

// =====================================================================
//  9. КАРТА: ПЛАВНЫЕ 2.5D СТРУКТУРЫ (замки, алтарь, сундук, портал, лес)
// =====================================================================
function bakeCastleSprite(captured, level = 1) {
  const { c, ctx } = createOffscreen(128, 128);
  const stone = captured
    ? ['#ede4d1', '#c7bca6', '#8d826e', '#524b3f']
    : ['#d4cec2', '#a19a8f', '#6b655d', '#3b3732'];
  const roof = captured
    ? ['#6aa4ed', '#3263a3', '#193761']
    : ['#b85148', '#752c27', '#401412'];

  // Moat or cobblestone courtyard
  if (captured) {
    ctx.fillStyle = radGrad(ctx, 64, 102, 10, 56, [
      [0, '#4d98c9'],
      [0.65, '#2b678f'],
      [1, '#1a425e'],
    ]);
    ctx.beginPath();
    ctx.ellipse(64, 104, 56, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d1c4a5';
    ctx.beginPath();
    ctx.roundRect(50, 92, 28, 26, 3);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(28, 24, 20, 0.45)';
    ctx.beginPath();
    ctx.ellipse(64, 105, 52, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Side Towers (cylindrical gradient + conical roof)
  for (const tx of [24, 104]) {
    ctx.fillStyle = linGrad(ctx, tx - 14, 40, tx + 14, 100, [
      [0, stone[0]],
      [0.35, stone[1]],
      [0.8, stone[2]],
      [1, stone[3]],
    ]);
    ctx.beginPath();
    ctx.roundRect(tx - 14, 40, 28, 60, 4);
    ctx.fill();
    ctx.strokeStyle = '#241e18';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Dark arrow slit window
    ctx.fillStyle = '#241c15';
    ctx.beginPath();
    ctx.roundRect(tx - 3, 56, 6, 13, 3);
    ctx.fill();

    // Conical roof
    ctx.fillStyle = linGrad(ctx, tx - 18, 12, tx + 18, 42, [
      [0, roof[0]],
      [0.45, roof[1]],
      [1, roof[2]],
    ]);
    ctx.beginPath();
    ctx.moveTo(tx, 10);
    ctx.lineTo(tx + 19, 43);
    ctx.quadraticCurveTo(tx, 49, tx - 19, 43);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1f1612';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Curtain Wall & Battlements
  ctx.fillStyle = linGrad(ctx, 36, 54, 92, 98, [
    [0, stone[0]],
    [0.4, stone[1]],
    [1, stone[3]],
  ]);
  ctx.fillRect(36, 54, 56, 44);
  ctx.strokeStyle = '#241e18';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 54, 56, 44);
  for (let bx = 36; bx <= 84; bx += 11) {
    ctx.fillStyle = stone[0];
    ctx.fillRect(bx, 46, 7, 10);
    ctx.strokeRect(bx, 46, 7, 10);
  }

  // Gate Arch & Portcullis
  ctx.fillStyle = '#1f1712';
  ctx.beginPath();
  ctx.moveTo(51, 98);
  ctx.lineTo(51, 74);
  ctx.quadraticCurveTo(64, 62, 77, 74);
  ctx.lineTo(77, 98);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#6b6258';
  ctx.lineWidth = 1.8;
  for (const gx of [56, 64, 72]) {
    ctx.beginPath();
    ctx.moveTo(gx, 68);
    ctx.lineTo(gx, 98);
    ctx.stroke();
  }

  // Central Keep (grows with level)
  const lift = Math.min(14, (level - 1) * 7);
  ctx.fillStyle = linGrad(ctx, 48, 28 - lift, 80, 56, [
    [0, stone[0]],
    [0.35, stone[1]],
    [1, stone[3]],
  ]);
  ctx.fillRect(48, 28 - lift, 32, 30 + lift);
  ctx.strokeStyle = '#241e18';
  ctx.strokeRect(48, 28 - lift, 32, 30 + lift);
  ctx.fillStyle = linGrad(ctx, 43, 6 - lift, 85, 30 - lift, [
    [0, roof[0]],
    [0.5, roof[1]],
    [1, roof[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(64, 4 - lift);
  ctx.lineTo(86, 31 - lift);
  ctx.quadraticCurveTo(64, 36 - lift, 42, 31 - lift);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return c;
}

function bakeAltarSprite() {
  const { c, ctx } = createOffscreen(96, 96);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.ellipse(48, 78, 38, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const [y, w, h] of [[64, 68, 14], [52, 50, 13]]) {
    ctx.fillStyle = linGrad(ctx, 48 - w / 2, y, 48 + w / 2, y + h, [
      [0, '#c7ccc4'],
      [0.45, '#8c9489'],
      [1, '#4c524b'],
    ]);
    ctx.beginPath();
    ctx.roundRect(48 - w / 2, y, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = '#252924';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Carved monolith
  ctx.fillStyle = linGrad(ctx, 38, 28, 58, 54, [
    [0, '#d8ded6'],
    [0.5, '#98a196'],
    [1, '#585e57'],
  ]);
  ctx.beginPath();
  ctx.roundRect(39, 28, 18, 26, 4);
  ctx.fill();
  ctx.stroke();
  // Braziers
  for (const bx of [22, 74]) {
    drawCylSegment(ctx, bx, 40, bx, 58, 10, 7, ['#8a8275', '#524d45', '#292622']);
    drawGlowingCrystal(ctx, bx, 32, 10, 15, {
      core: '#fffad4',
      bright: '#ffd26b',
      mid: '#f07b2e',
      dark: '#993414',
      rim: '#ffe49e',
      glow: 'rgba(255, 184, 72, 0.65)',
      glowMid: 'rgba(240, 102, 32, 0.24)',
    });
  }
  return c;
}

function bakeChestSprite() {
  const { c, ctx } = createOffscreen(76, 68);
  ctx.fillStyle = linGrad(ctx, 12, 20, 64, 56, [
    [0, WOOD_RAMP[0]],
    [0.45, WOOD_RAMP[1]],
    [1, WOOD_RAMP[3]],
  ]);
  ctx.beginPath();
  ctx.roundRect(12, 20, 52, 34, 6);
  ctx.fill();
  ctx.strokeStyle = '#24140a';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // Curved lid highlight
  ctx.fillStyle = linGrad(ctx, 12, 16, 64, 34, [
    [0, '#dba265'],
    [0.5, WOOD_RAMP[1]],
    [1, WOOD_RAMP[2]],
  ]);
  ctx.beginPath();
  ctx.moveTo(12, 30);
  ctx.quadraticCurveTo(38, 12, 64, 30);
  ctx.lineTo(64, 34);
  ctx.lineTo(12, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Gold straps & lock
  for (const bx of [21, 51]) {
    ctx.fillStyle = linGrad(ctx, bx, 18, bx + 6, 54, [
      [0, GOLD_RAMP[0]],
      [0.5, GOLD_RAMP[1]],
      [1, GOLD_RAMP[3]],
    ]);
    ctx.fillRect(bx, 18, 5.5, 36);
  }
  ctx.fillStyle = GOLD_RAMP[0];
  ctx.beginPath();
  ctx.roundRect(33, 28, 10, 12, 2);
  ctx.fill();
  ctx.strokeStyle = '#3d2808';
  ctx.stroke();
  return c;
}

function bakePortalArchSprite() {
  const { c, ctx } = createOffscreen(112, 112);
  // Base plinth
  ctx.fillStyle = linGrad(ctx, 20, 82, 92, 98, [
    [0, '#b5c0cc'],
    [0.5, '#717a85'],
    [1, '#3d424a'],
  ]);
  ctx.beginPath();
  ctx.roundRect(18, 82, 76, 16, 4);
  ctx.fill();
  ctx.strokeStyle = '#202429';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Carved cylindrical stone pillars
  for (const px of [28, 84]) {
    drawCylSegment(ctx, px, 28, px, 86, 16, 18, ['#c4cfd9', '#8a94a1', '#515863', '#2d3238']);
    ctx.fillStyle = '#9ee0ff';
    ctx.beginPath();
    ctx.arc(px, 46, 2.8, 0, Math.PI * 2);
    ctx.arc(px, 64, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Curved stone arch
  ctx.strokeStyle = linGrad(ctx, 26, 10, 86, 44, [
    [0, '#d6e0ea'],
    [0.5, '#86909c'],
    [1, '#414752'],
  ]);
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(56, 36, 28, Math.PI, 0);
  ctx.stroke();
  return c;
}

function bakeGrassTile(variant = 0) {
  const { c, ctx } = createOffscreen(64, 64);
  const bases = ['#48703b', '#426937', '#4d7640', '#3d6334'];
  ctx.fillStyle = bases[variant % bases.length];
  ctx.fillRect(0, 0, 64, 64);

  // Soft painterly turf mottling
  const g1 = ctx.createRadialGradient(
    ((variant * 19) % 44) + 10,
    ((variant * 23) % 44) + 10,
    2,
    ((variant * 19) % 44) + 10,
    ((variant * 23) % 44) + 10,
    24
  );
  g1.addColorStop(0, 'rgba(110, 158, 76, 0.34)');
  g1.addColorStop(1, 'rgba(110, 158, 76, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 64, 64);

  const g2 = ctx.createRadialGradient(
    ((variant * 31 + 22) % 46) + 8,
    ((variant * 17 + 26) % 46) + 8,
    2,
    ((variant * 31 + 22) % 46) + 8,
    ((variant * 17 + 26) % 46) + 8,
    20
  );
  g2.addColorStop(0, 'rgba(32, 56, 24, 0.28)');
  g2.addColorStop(1, 'rgba(32, 56, 24, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 64, 64);

  // Fine grass blades
  ctx.strokeStyle = 'rgba(138, 184, 92, 0.55)';
  ctx.lineWidth = 1.2;
  const tx = 12 + ((variant * 17) % 34);
  const ty = 16 + ((variant * 21) % 34);
  ctx.beginPath();
  ctx.moveTo(tx, ty + 6);
  ctx.quadraticCurveTo(tx - 2, ty, tx - 3, ty - 2);
  ctx.moveTo(tx + 3, ty + 6);
  ctx.quadraticCurveTo(tx + 4, ty - 2, tx + 6, ty - 3);
  ctx.stroke();

  if (variant === 1 || variant === 3) {
    ctx.fillStyle = variant === 1 ? '#f0d86e' : '#f2eee4';
    ctx.beginPath();
    ctx.arc((variant * 19 + 14) % 52, (variant * 13 + 12) % 52, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function bakeForestCluster() {
  const { c, ctx } = createOffscreen(96, 96);
  const drawPine = (cx, cy, s) => {
    ctx.fillStyle = 'rgba(10, 20, 10, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.28, cy + s * 0.72, s * 0.68, s * 0.24, 0.15, 0, Math.PI * 2);
    ctx.fill();
    drawCylSegment(ctx, cx, cy + s * 0.36, cx, cy + s * 0.72, s * 0.18, s * 0.22, WOOD_RAMP);
    for (let i = 0; i < 3; i++) {
      const tw = s * (0.86 - i * 0.2);
      const ty = cy + s * (0.4 - i * 0.32);
      ctx.fillStyle = linGrad(ctx, cx - tw, ty - s * 0.4, cx + tw, ty + s * 0.16, [
        [0, '#4f9148'],
        [0.45, '#2b612e'],
        [1, '#143318'],
      ]);
      ctx.beginPath();
      ctx.moveTo(cx, ty - s * 0.5);
      ctx.quadraticCurveTo(cx + tw * 0.45, ty - s * 0.08, cx + tw, ty + s * 0.14);
      ctx.quadraticCurveTo(cx, ty + s * 0.22, cx - tw, ty + s * 0.14);
      ctx.quadraticCurveTo(cx - tw * 0.45, ty - s * 0.08, cx, ty - s * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  };
  drawPine(28, 40, 26);
  drawPine(64, 36, 24);
  drawPine(48, 56, 30);
  return c;
}

// =====================================================================
//  КЭШИРОВАНИЕ И ОТРИСОВКА
// =====================================================================
function getCached(key, builder) {
  if (!spriteCache.has(key)) {
    const built = builder();
    spriteCache.set(key, built);
    flashCache.set(key, buildSilhouette(built, '#fff9e6'));
    shadowCache.set(key, buildSilhouette(built, '#121710'));
  }
  return {
    sprite: spriteCache.get(key),
    flash: flashCache.get(key),
    shadow: shadowCache.get(key),
  };
}

export const SPRITE_ANIM_FPS = 10;

export function quantizeAnimTime(timeSec) {
  return Math.floor(Math.max(0, timeSec) * SPRITE_ANIM_FPS) / SPRITE_ANIM_FPS;
}

const DEG = Math.PI / 180;
let layerCompositeScratch = null;

function getScratchCanvas(slot, w, h) {
  const iw = Math.max(1, Math.ceil(w));
  const ih = Math.max(1, Math.ceil(h));
  let cur = slot === 'flash' ? hitFlashScratch : layerCompositeScratch;
  if (!cur) {
    cur = createOffscreen(iw, ih);
  } else if (cur.c.width < iw || cur.c.height < ih) {
    cur.c.width = Math.max(cur.c.width, iw);
    cur.c.height = Math.max(cur.c.height, ih);
  }
  if (slot === 'flash') hitFlashScratch = cur;
  else layerCompositeScratch = cur;
  const { c, ctx } = cur;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, iw, ih);
  return { c, ctx, iw, ih };
}

function drawTintedFromScratch(targetCtx, sprite, drawX, drawY, w, h, color, alpha) {
  const { c, ctx, iw, ih } = getScratchCanvas('flash', w, h);
  ctx.drawImage(sprite, 0, 0, iw, ih);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, iw, ih);
  ctx.globalCompositeOperation = 'source-over';

  targetCtx.save();
  targetCtx.globalAlpha = Math.min(0.95, alpha);
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.drawImage(c, 0, 0, iw, ih, drawX, drawY, w, h);
  targetCtx.restore();
}

function drawHitFlash(targetCtx, sprite, drawX, drawY, w, h, alpha) {
  drawTintedFromScratch(targetCtx, sprite, drawX, drawY, w, h, '#fff9e6', alpha);
}

/**
 * Определяет, залит ли фон изображения сплошным пурпурным цветом (#FF00FF),
 * и при необходимости мягко удаляет фон с подавлением каймы (despill).
 */
function removeSolidMagentaBackground(imgData, w, h) {
  const data = imgData.data;
  const n = w * h;
  const sampleCoords = [
    [0, 0], [1, 0], [0, 1],
    [w - 1, 0], [w - 2, 0], [w - 1, 1],
    [0, h - 1], [1, h - 1], [0, h - 2],
    [w - 1, h - 1], [w - 2, h - 1], [w - 1, h - 2],
  ];

  let magHits = 0;
  let opaqueHits = 0;
  let br = 0, bg = 0, bb = 0;

  for (const [sx, sy] of sampleCoords) {
    const cx = Math.max(0, Math.min(w - 1, sx));
    const cy = Math.max(0, Math.min(h - 1, sy));
    const p = (cy * w + cx) * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const a = data[p + 3];
    if (a > 200) {
      opaqueHits++;
      if (r > 180 && b > 180 && g < 115 && Math.min(r, b) - g > 90) {
        magHits++;
        br += r;
        bg += g;
        bb += b;
      }
    }
  }

  // Если фон уже прозрачный или не пурпурный — ничего не трогаем
  if (opaqueHits < 6 || magHits < 5) return false;

  br /= magHits;
  bg /= magHits;
  bb /= magHits;

  const magBgRef = Math.max(1, Math.min(br, bb) - bg);
  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;

  const isStrongMagenta = (p) => {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const ms = Math.min(r, b) - g;
    const dr = r - br, dg = g - bg, db = b - bb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    return ms > 138 || (dist < 105 && ms > 82);
  };

  // Проход 1: очистка явного #FF00FF (включая замкнутые просветы между ногами и оружием)
  for (let i = 0; i < n; i++) {
    if (isStrongMagenta(i * 4)) {
      bgMask[i] = 2;
      queue[qt++] = i;
    }
  }

  // Проход 2: заливка от границ изображения
  const trySeed = (x, y) => {
    const i = y * w + x;
    if (bgMask[i] === 2) return;
    const p = i * 4;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const ms = Math.min(r, b) - g;
    const dr = r - br, dg = g - bg, db = b - bb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (ms > 108 || (dist < 138 && ms > 72)) {
      bgMask[i] = 2;
      queue[qt++] = i;
    }
  };
  for (let x = 0; x < w; x++) { trySeed(x, 0); trySeed(x, h - 1); }
  for (let y = 0; y < h; y++) { trySeed(0, y); trySeed(w - 1, y); }

  while (qh < qt) {
    const i = queue[qh++];
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) trySeed(x - 1, y);
    if (x + 1 < w) trySeed(x + 1, y);
    if (y > 0) trySeed(x, y - 1);
    if (y + 1 < h) trySeed(x, y + 1);
  }

  for (let i = 0; i < n; i++) {
    if (bgMask[i] === 2) data[i * 4 + 3] = 0;
  }

  // Проход 3: мягкое подавление пурпурной каймы (despill) на границе 1–3 px от фона
  const distBg = new Uint8Array(n);
  distBg.fill(99);
  qh = 0; qt = 0;
  for (let i = 0; i < n; i++) {
    if (bgMask[i] === 2) {
      distBg[i] = 0;
      queue[qt++] = i;
    }
  }
  while (qh < qt) {
    const i = queue[qh++];
    const cur = distBg[i];
    if (cur >= 3) continue;
    const x = i % w;
    const y = (i - x) / w;
    const nd = cur + 1;
    if (x > 0 && distBg[i - 1] > nd) { distBg[i - 1] = nd; queue[qt++] = i - 1; }
    if (x + 1 < w && distBg[i + 1] > nd) { distBg[i + 1] = nd; queue[qt++] = i + 1; }
    if (y > 0 && distBg[i - w] > nd) { distBg[i - w] = nd; queue[qt++] = i - w; }
    if (y + 1 < h && distBg[i + w] > nd) { distBg[i + w] = nd; queue[qt++] = i + w; }
  }

  for (let i = 0; i < n; i++) {
    const d = distBg[i];
    if (d === 0 || d > 3) continue;
    const p = i * 4;
    let r = data[p], g = data[p + 1], b = data[p + 2], a = data[p + 3];
    if (a === 0) continue;
    const ms = Math.min(r, b) - g;
    if (ms > 12) {
      const strength = d === 1 ? 1.0 : d === 2 ? 0.68 : 0.36;
      if (d <= 2 && ms > 42) {
        const bgFrac = Math.min(0.9, (ms / magBgRef) * strength);
        const newA = Math.max(0, Math.min(1, 1 - bgFrac));
        if (newA < 0.08) {
          data[p + 3] = 0;
          continue;
        }
        r = (r - br * bgFrac) / newA;
        g = (g - bg * bgFrac) / newA;
        b = (b - bb * bgFrac) / newA;
        a = Math.round(newA * 255);
      }
      const cap = g + (d === 1 ? 8 : d === 2 ? 16 : 24);
      if (r > cap && b > cap) {
        r += (cap - r) * strength;
        b += (cap - b) * strength;
      }
      data[p] = Math.max(0, Math.min(255, Math.round(r)));
      data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[p + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }

  return true;
}

/**
 * Вырезает горизонтальный слой с мягким вертикальным растушёвыванием на границах перекрытия,
 * чтобы при наклоне торса/головы не возникало резких швов и щелей.
 */
function sliceHorizontalLayer(source, yStart, yEnd, featherTopPx, featherBottomPx) {
  const w = source.width;
  const sy = Math.max(0, Math.floor(yStart));
  const ey = Math.min(source.height, Math.ceil(yEnd));
  const sh = Math.max(1, ey - sy);
  const { c, ctx } = createOffscreen(w, sh);
  ctx.drawImage(source, 0, sy, w, sh, 0, 0, w, sh);

  if (featherTopPx > 0 || featherBottomPx > 0) {
    ctx.globalCompositeOperation = 'destination-in';
    const maskG = ctx.createLinearGradient(0, 0, 0, sh);
    if (featherTopPx > 0) {
      maskG.addColorStop(0, 'rgba(0,0,0,0)');
      maskG.addColorStop(Math.min(0.45, featherTopPx / sh), 'rgba(0,0,0,1)');
    } else {
      maskG.addColorStop(0, 'rgba(0,0,0,1)');
    }
    if (featherBottomPx > 0) {
      maskG.addColorStop(Math.max(0.55, 1 - featherBottomPx / sh), 'rgba(0,0,0,1)');
      maskG.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      maskG.addColorStop(1, 'rgba(0,0,0,1)');
    }
    ctx.fillStyle = maskG;
    ctx.fillRect(0, 0, w, sh);
    ctx.globalCompositeOperation = 'source-over';
  }

  return { canvas: c, syRatio: sy / source.height, shRatio: sh / source.height };
}

/**
 * Нарезает обрезанный спрайт на 3 перекрывающихся горизонтальных слоя:
 * - lower (56–100%): ноги и полы одежды, жёстко стоят на земле;
 * - torso (24–62%): торс и руки, наклон/дыхание/замах;
 * - head  (0–30%):  голова/шлем/капюшон с лёгким запаздыванием.
 */
function buildSpriteLayers(trimmed) {
  const h = trimmed.height;
  const overlap = Math.max(6, Math.min(8, Math.round(h * 0.025)));
  const lowerStart = Math.max(0, Math.round(h * 0.56) - overlap * 0.5);
  const torsoStart = Math.max(0, Math.round(h * 0.24) - overlap * 0.5);
  const torsoEnd = Math.min(h, Math.round(h * 0.62) + overlap * 0.5);
  const headEnd = Math.min(h, Math.round(h * 0.30) + overlap * 0.5);

  return {
    lower: sliceHorizontalLayer(trimmed, lowerStart, h, overlap, 0),
    torso: sliceHorizontalLayer(trimmed, torsoStart, torsoEnd, overlap, overlap),
    head: sliceHorizontalLayer(trimmed, 0, headEnd, 0, overlap),
    waistPivotRatio: 0.58,
    neckPivotRatio: 0.27,
  };
}

/**
 * Подготавливает загруженный PNG на offscreen canvas:
 * 1) при наличии сплошного пурпурного фона #FF00FF — мягко удаляет его с despill;
 * 2) обрезает пустые прозрачные поля, фиксируя anchor строго по центру нижней кромки стоп;
 * 3) строит силуэт тени и нарезает 3 перекрывающихся слоя для спрайтовой анимации.
 */
function trimTransparentImage(img) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return null;

  const { c: scanCanvas, ctx: scanCtx } = createOffscreen(srcW, srcH);
  scanCtx.drawImage(img, 0, 0, srcW, srcH);

  let minX = 0;
  let minY = 0;
  let maxX = srcW - 1;
  let maxY = srcH - 1;

  try {
    const imgData = scanCtx.getImageData(0, 0, srcW, srcH);
    const keyed = removeSolidMagentaBackground(imgData, srcW, srcH);
    if (keyed) {
      scanCtx.putImageData(imgData, 0, 0);
    }

    const data = imgData.data;
    let found = false;
    minX = srcW;
    minY = srcH;
    maxX = -1;
    maxY = -1;

    for (let y = 0; y < srcH; y++) {
      const rowOffset = y * srcW * 4;
      for (let x = 0; x < srcW; x++) {
        if (data[rowOffset + x * 4 + 3] > ALPHA_TRIM_THRESHOLD) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;
        }
      }
    }

    if (!found) return null;
  } catch {
    minX = 0;
    minY = 0;
    maxX = srcW - 1;
    maxY = srcH - 1;
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const { c: trimmed, ctx: trimCtx } = createOffscreen(cropW, cropH);
  trimCtx.drawImage(scanCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

  return {
    sprite: trimmed,
    shadow: buildSilhouette(trimmed, '#121710'),
    layers: buildSpriteLayers(trimmed),
    anchorXRatio: 0.5,
    anchorYRatio: 1.0,
  };
}

/**
 * Вычисляет дискретные позы для 3 слоёв (низ, торс, голова) на частоте 10 FPS
 * в стиле предрендеренной 2D-спрайтовой анимации конца 90-х (HoMM3).
 */
export function getLayeredPoseTransforms(animState, phase, idHash = 0) {
  const f = Math.max(0, Math.floor(phase));
  const idleShift = ((f + (idHash % 4)) % 4 + 4) % 4;

  // Базовая нулевая поза
  const base = {
    bodyX: 0,
    bodyY: 0,
    bodyRot: 0,
    torsoX: 0,
    torsoY: 0,
    torsoRot: 0,
    headX: 0,
    headY: 0,
    headRot: 0,
  };

  if (animState === 'move') {
    // 4-фазный шаг: наклон корпуса вперёд, подскок 3–5 px
    const frames = [
      { bodyX: 0, bodyY: 0, bodyRot: 2 * DEG, torsoX: 1, torsoY: -1, torsoRot: 5 * DEG, headX: 1, headY: -1, headRot: 3 * DEG },
      { bodyX: 1, bodyY: -4, bodyRot: 4 * DEG, torsoX: 1.5, torsoY: -1, torsoRot: 7 * DEG, headX: 0.5, headY: -0.5, headRot: 4 * DEG },
      { bodyX: 1, bodyY: -5, bodyRot: 3 * DEG, torsoX: 1, torsoY: -1.5, torsoRot: 5 * DEG, headX: 1, headY: -1, headRot: 2 * DEG },
      { bodyX: 0, bodyY: 0, bodyRot: 1 * DEG, torsoX: 0, torsoY: 0.5, torsoRot: 2 * DEG, headX: 0, headY: 0.5, headRot: 0 },
    ];
    return frames[f % 4];
  }

  if (animState === 'attack') {
    // 4 чёткие фазы ближнего удара:
    // 0: стойка -> 1: отвод торса -10° -> 2: резкий выпад +14° -> 3: возврат
    const frames = [
      base,
      { bodyX: -2, bodyY: 0, bodyRot: 0, torsoX: -2.5, torsoY: 0.5, torsoRot: -10 * DEG, headX: -2, headY: 1, headRot: -7 * DEG },
      { bodyX: 4, bodyY: -1, bodyRot: 2 * DEG, torsoX: 3.5, torsoY: -0.5, torsoRot: 14 * DEG, headX: 2.5, headY: 0, headRot: 10 * DEG },
      { bodyX: 1, bodyY: 0, bodyRot: 0, torsoX: 1, torsoY: 0, torsoRot: 4 * DEG, headX: 0.5, headY: 0, headRot: 2 * DEG },
    ];
    return frames[Math.min(3, f)];
  }

  if (animState === 'cast') {
    // 4 фазы заклинания:
    // 0: подъём корпуса -> 1: отклон назад с разгоранием руны -> 2: импульс вперёд -> 3: возврат
    const frames = [
      { bodyX: 0, bodyY: -2, bodyRot: 0, torsoX: 0, torsoY: -1.5, torsoRot: -2 * DEG, headX: 0, headY: -1, headRot: -1 * DEG },
      { bodyX: -1, bodyY: -4, bodyRot: 0, torsoX: -1.5, torsoY: -2.5, torsoRot: -8 * DEG, headX: -1, headY: -2, headRot: -6 * DEG },
      { bodyX: 2, bodyY: -2, bodyRot: 1 * DEG, torsoX: 2.5, torsoY: -1, torsoRot: 9 * DEG, headX: 2, headY: -1, headRot: 6 * DEG },
      { bodyX: 0, bodyY: -1, bodyRot: 0, torsoX: 0.5, torsoY: -0.5, torsoRot: 2 * DEG, headX: 0, headY: 0, headRot: 1 * DEG },
    ];
    return frames[Math.min(3, f)];
  }

  if (animState === 'hit') {
    // 3 фазы получения урона: резкий отклон торса/головы -12° и сдвиг на 4 px
    const frames = [
      { bodyX: -4, bodyY: 0, bodyRot: 0, torsoX: -2, torsoY: 0.5, torsoRot: -12 * DEG, headX: -2, headY: 1, headRot: -12 * DEG },
      { bodyX: -2, bodyY: 0, bodyRot: 0, torsoX: -1, torsoY: 0, torsoRot: -6 * DEG, headX: -1, headY: 0.5, headRot: -5 * DEG },
      { bodyX: -0.5, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: 0, torsoRot: -1.5 * DEG, headX: 0, headY: 0, headRot: -1 * DEG },
    ];
    return frames[Math.min(2, f)];
  }

  if (animState === 'death') {
    // 4 фазы завала корпуса набок с нарастающим наклоном
    const frames = [
      { bodyX: -3, bodyY: 0, bodyRot: -14 * DEG, torsoX: -1, torsoY: 0, torsoRot: -10 * DEG, headX: -1, headY: 0.5, headRot: -8 * DEG },
      { bodyX: -7, bodyY: 1, bodyRot: -34 * DEG, torsoX: -1.5, torsoY: 0.5, torsoRot: -12 * DEG, headX: -1, headY: 1, headRot: -10 * DEG },
      { bodyX: -11, bodyY: 3, bodyRot: -58 * DEG, torsoX: -1.5, torsoY: 1, torsoRot: -10 * DEG, headX: -1, headY: 1, headRot: -8 * DEG },
      { bodyX: -14, bodyY: 5, bodyRot: -78 * DEG, torsoX: -1, torsoY: 1, torsoRot: -8 * DEG, headX: -1, headY: 1, headRot: -6 * DEG },
    ];
    return frames[Math.min(3, f)];
  }

  // idle (стойка, цикл из 4 дискретных поз): ноги неподвижны, лёгкий подъём торса и головы с запаздыванием
  const idleFrames = [
    { bodyX: 0, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: 0, torsoRot: 0, headX: 0, headY: 0, headRot: 0.6 * DEG },
    { bodyX: 0, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: -1, torsoRot: -0.9 * DEG, headX: 0, headY: 0, headRot: 0 },
    { bodyX: 0, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: -2, torsoRot: 0, headX: 0, headY: -1.5, headRot: -0.9 * DEG },
    { bodyX: 0, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: -1, torsoRot: 0.9 * DEG, headX: 0, headY: -2, headRot: 0 },
  ];
  return idleFrames[idleShift];
}

function flushPendingPortraits(loadedKey) {
  for (const [canvas, entry] of pendingPortraits.entries()) {
    if (!canvas || !canvas.isConnected) {
      pendingPortraits.delete(canvas);
      continue;
    }
    if (loadedKey === '*' || entry.spriteKey === loadedKey) {
      pendingPortraits.delete(canvas);
      drawHeroPortraitSprite(canvas, entry.hero);
    }
  }
}

function ensureExternalSprite(key) {
  if (!key || !SPRITE_PATHS[key]) return null;
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;

  const existing = externalSprites.get(key);
  if (existing) {
    return existing.status === 'ready' ? existing : null;
  }

  const entry = {
    status: 'loading',
    sprite: null,
    shadow: null,
    layers: null,
    anchorXRatio: 0.5,
    anchorYRatio: 1.0,
  };
  externalSprites.set(key, entry);

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const processed = trimTransparentImage(img);
    if (!processed) {
      entry.status = 'error';
      return;
    }
    entry.sprite = processed.sprite;
    entry.shadow = processed.shadow;
    entry.layers = processed.layers;
    entry.anchorXRatio = processed.anchorXRatio;
    entry.anchorYRatio = processed.anchorYRatio;
    entry.status = 'ready';
    flushPendingPortraits(key);
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = SPRITE_PATHS[key];
  return null;
}

// =====================================================================
//  МОДУЛЬНАЯ ЭКИПИРОВКА (mainHand, offHand, mount) И СОКЕТЫ В ДУХЕ HoMM3
// =====================================================================

export const BODY_UNARMED_PATHS = {
  warrior: 'assets/sprites/armor/plate.png',
  healer: 'assets/sprites/armor/cleric_robe.png',
  archer: 'assets/sprites/armor/leather.png',
  buffer: 'assets/sprites/armor/mage_robe.png',
};

export const ARMOR_PATHS = {
  plate: 'assets/sprites/armor/plate.png',
  leather: 'assets/sprites/armor/leather.png',
  cleric_robe: 'assets/sprites/armor/cleric_robe.png',
  mage_robe: 'assets/sprites/armor/mage_robe.png',
};

export const HEAD_PATHS = {
  warrior: 'assets/sprites/heads/warrior.png',
  archer: 'assets/sprites/heads/archer.png',
  healer: 'assets/sprites/heads/healer.png',
  buffer: 'assets/sprites/heads/buffer.png',
};

export const HELMET_PATHS = {
  knight_helm: 'assets/sprites/helmets/knight_helm.png',
  ranger_hood: 'assets/sprites/helmets/ranger_hood.png',
  mage_circlet: 'assets/sprites/helmets/mage_circlet.png',
  iron_helm: 'assets/sprites/helmets/iron_helm.png',
};

export const WEAPON_PATHS = {
  sword: 'assets/sprites/weapons/sword.png',
  axe: 'assets/sprites/weapons/axe.png',
  dagger: 'assets/sprites/weapons/dagger.png',
  bow: 'assets/sprites/weapons/bow.png',
  staff: 'assets/sprites/weapons/staff_blue.png',
  staff_green: 'assets/sprites/weapons/staff_green.png',
  staff_blue: 'assets/sprites/weapons/staff_blue.png',
};

export const OFFHAND_PATHS = {
  shield: 'assets/sprites/weapons/shield.png',
  sword: 'assets/sprites/weapons/sword.png',
  axe: 'assets/sprites/weapons/axe.png',
  dagger: 'assets/sprites/weapons/dagger.png',
  tome: 'assets/sprites/weapons/tome.png',
};

export const MOUNT_PATHS = {
  horse: 'assets/sprites/mounts/horse.png',
  wolf: 'assets/sprites/mounts/wolf.png',
  bear: 'assets/sprites/mounts/bear.png',
};

export const ARMOR_META = {
  plate: { neck: { x: 0.49, y: 0.04 }, mainHand: { x: 0.87, y: 0.45 }, offHand: { x: 0.19, y: 0.48 }, waistPivotRatio: 0.56 },
  leather: { neck: { x: 0.5, y: 0.045 }, mainHand: { x: 0.86, y: 0.45 }, offHand: { x: 0.18, y: 0.48 }, waistPivotRatio: 0.56 },
  cleric_robe: { neck: { x: 0.5, y: 0.045 }, mainHand: { x: 0.85, y: 0.45 }, offHand: { x: 0.18, y: 0.48 }, waistPivotRatio: 0.58 },
  mage_robe: { neck: { x: 0.51, y: 0.075 }, mainHand: { x: 0.88, y: 0.45 }, offHand: { x: 0.15, y: 0.47 }, waistPivotRatio: 0.58 },
};

export const HELMET_META = {
  knight_helm: { heightRatio: 1.18, xOffset: -0.14, yOffset: -0.14, hideFace: true },
  ranger_hood: { heightRatio: 1.08, xOffset: -0.02, yOffset: 0.02, hideFace: true },
  mage_circlet: { heightRatio: 0.3, xOffset: 0.0, yOffset: 0.03, hideFace: false },
  iron_helm: { heightRatio: 0.96, xOffset: -0.02, yOffset: -0.22, hideFace: false },
};

export const WEAPON_META = {
  sword: { gripOffset: { x: 0.5, y: 0.8 }, tipOffset: { x: 0.5, y: 0.05 }, baseAngle: 0.44, heightRatio: 0.74 },
  axe: { gripOffset: { x: 0.56, y: 0.84 }, tipOffset: { x: 0.35, y: 0.12 }, baseAngle: 0.28, heightRatio: 0.74 },
  dagger: { gripOffset: { x: 0.5, y: 0.76 }, tipOffset: { x: 0.56, y: 0.06 }, baseAngle: 0.68, heightRatio: 0.48 },
  bow: { gripOffset: { x: 0.28, y: 0.5 }, tipOffset: { x: 0.9, y: 0.5 }, baseAngle: 0.0, heightRatio: 0.82 },
  staff: { gripOffset: { x: 0.5, y: 0.58 }, tipOffset: { x: 0.5, y: 0.11 }, baseAngle: 0.08, heightRatio: 1.02 },
};

export const OFFHAND_META = {
  shield: { gripOffset: { x: 0.5, y: 0.5 }, tipOffset: { x: 0.5, y: 0.5 }, baseAngle: 0, heightRatio: 0.48 },
  sword: { gripOffset: { x: 0.5, y: 0.82 }, tipOffset: { x: 0.5, y: 0.05 }, baseAngle: -0.46, heightRatio: 0.68 },
  axe: { gripOffset: { x: 0.56, y: 0.84 }, tipOffset: { x: 0.35, y: 0.12 }, baseAngle: -0.42, heightRatio: 0.68 },
  dagger: { gripOffset: { x: 0.5, y: 0.78 }, tipOffset: { x: 0.56, y: 0.06 }, baseAngle: -0.52, heightRatio: 0.44 },
  tome: { gripOffset: { x: 0.68, y: 0.58 }, tipOffset: { x: 0.5, y: 0.28 }, baseAngle: -0.1, heightRatio: 0.33 },
};

export const MOUNT_META = {
  horse: { saddleOffset: { x: 0.4, y: 0.49 }, targetHeightScale: 1.02, riderCropRatio: 0.6 },
  wolf: { saddleOffset: { x: 0.42, y: 0.46 }, targetHeightScale: 0.86, riderCropRatio: 0.6 },
  bear: { saddleOffset: { x: 0.39, y: 0.4 }, targetHeightScale: 0.96, riderCropRatio: 0.58 },
};

export const HERO_SOCKET_META = {
  warrior: { mainHand: { x: 0.87, y: 0.45 }, offHand: { x: 0.19, y: 0.48 } },
  healer: { mainHand: { x: 0.85, y: 0.45 }, offHand: { x: 0.18, y: 0.48 } },
  archer: { mainHand: { x: 0.86, y: 0.45 }, offHand: { x: 0.18, y: 0.48 } },
  buffer: { mainHand: { x: 0.88, y: 0.45 }, offHand: { x: 0.15, y: 0.47 } },
};

const modularExternalSprites = new Map(); // cacheKey -> { status, sprite, shadow, layers, anchorXRatio, anchorYRatio }
const modularProceduralCache = new Map();

function ensureModularSprite(cacheKey, path) {
  if (!path || typeof Image === 'undefined' || typeof document === 'undefined') return null;
  const existing = modularExternalSprites.get(cacheKey);
  if (existing) return existing.status === 'ready' ? existing : null;

  const entry = {
    status: 'loading',
    sprite: null,
    shadow: null,
    layers: null,
    anchorXRatio: 0.5,
    anchorYRatio: 1.0,
  };
  modularExternalSprites.set(cacheKey, entry);

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const processed = trimTransparentImage(img);
    if (!processed) {
      entry.status = 'error';
      return;
    }
    entry.sprite = processed.sprite;
    entry.shadow = processed.shadow;
    entry.layers = processed.layers;
    entry.anchorXRatio = processed.anchorXRatio;
    entry.anchorYRatio = processed.anchorYRatio;
    entry.status = 'ready';
    flushPendingPortraits('*');
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = path;
  return null;
}

// ---------- Процедурные fallback-спрайты оружия, щитов и ездовых животных ----------

function bakeWeaponSword() {
  const { c, ctx } = createOffscreen(96, 96);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Клинок
  const bg = linGrad(ctx, 24, 72, 82, 12, [
    [0, '#8d969d'],
    [0.45, '#e8eef2'],
    [0.6, '#b6c0c7'],
    [1, '#ffffff'],
  ]);
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#252629';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(28, 62);
  ctx.lineTo(79, 10);
  ctx.lineTo(86, 17);
  ctx.lineTo(35, 69);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Дол клинка
  ctx.strokeStyle = 'rgba(58, 66, 74, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(36, 61);
  ctx.lineTo(72, 24);
  ctx.stroke();
  // Гарда
  const gg = linGrad(ctx, 18, 56, 46, 74, [
    [0, '#f3d072'],
    [0.5, '#b8882d'],
    [1, '#6f4e18'],
  ]);
  ctx.fillStyle = gg;
  ctx.strokeStyle = '#2b200d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, 52);
  ctx.lineTo(44, 76);
  ctx.lineTo(39, 81);
  ctx.lineTo(15, 57);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Рукоять и навершие
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(27, 68);
  ctx.lineTo(15, 81);
  ctx.stroke();
  ctx.fillStyle = '#d9ad4e';
  ctx.strokeStyle = '#2b200d';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(13, 83, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakeWeaponAxe() {
  const { c, ctx } = createOffscreen(96, 108);
  // Древко
  const sg = linGrad(ctx, 22, 92, 66, 18, [
    [0, '#3e2718'],
    [0.5, '#7a5130'],
    [1, '#4c301c'],
  ]);
  ctx.strokeStyle = sg;
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(24, 96);
  ctx.lineTo(66, 16);
  ctx.stroke();
  ctx.strokeStyle = '#22150c';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // Топорище (двойное полулунное лезвие)
  const ag = linGrad(ctx, 42, 10, 88, 44, [
    [0, '#e5ebf0'],
    [0.45, '#9ea7ae'],
    [1, '#586066'],
  ]);
  ctx.fillStyle = ag;
  ctx.strokeStyle = '#202226';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(56, 18);
  ctx.quadraticCurveTo(80, 12, 87, 34);
  ctx.quadraticCurveTo(82, 50, 62, 46);
  ctx.lineTo(48, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Острая светлая кромка
  ctx.strokeStyle = '#f5fbff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(76, 16);
  ctx.quadraticCurveTo(86, 30, 77, 45);
  ctx.stroke();
  // Бронзовая обмотка
  ctx.fillStyle = '#c4973c';
  ctx.strokeStyle = '#2b200d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(45, 22, 16, 16, 3);
  ctx.fill();
  ctx.stroke();
  return c;
}

function bakeWeaponDagger() {
  const { c, ctx } = createOffscreen(72, 72);
  const bg = linGrad(ctx, 20, 50, 62, 10, [
    [0, '#8d969d'],
    [0.5, '#f0f5f7'],
    [1, '#aeb8bf'],
  ]);
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#202326';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(22, 42);
  ctx.lineTo(63, 11);
  ctx.lineTo(31, 51);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c99b3b';
  ctx.beginPath();
  ctx.moveTo(15, 39);
  ctx.lineTo(34, 57);
  ctx.lineTo(30, 61);
  ctx.lineTo(11, 43);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#4e331f';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(21, 50);
  ctx.lineTo(11, 61);
  ctx.stroke();
  return c;
}

function bakeWeaponBow() {
  const { c, ctx } = createOffscreen(80, 128);
  // Тетива
  ctx.strokeStyle = '#e8dfc5';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(30, 10);
  ctx.lineTo(24, 64);
  ctx.lineTo(30, 118);
  ctx.stroke();
  // Дуга лука
  const bg = linGrad(ctx, 26, 64, 62, 64, [
    [0, '#4d2f18'],
    [0.5, '#9e6b3b'],
    [1, '#613c1d'],
  ]);
  ctx.strokeStyle = bg;
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 10);
  ctx.bezierCurveTo(64, 24, 66, 52, 45, 64);
  ctx.bezierCurveTo(66, 76, 64, 104, 30, 118);
  ctx.stroke();
  ctx.strokeStyle = '#241509';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Кожаная обмотка хвата
  ctx.fillStyle = '#5c3c22';
  ctx.beginPath();
  ctx.roundRect(40, 56, 10, 16, 3);
  ctx.fill();
  // Заложенная стрела
  ctx.strokeStyle = '#825834';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(24, 64);
  ctx.lineTo(70, 64);
  ctx.stroke();
  ctx.fillStyle = '#dfe6ea';
  ctx.beginPath();
  ctx.moveTo(76, 64);
  ctx.lineTo(66, 59.5);
  ctx.lineTo(66, 68.5);
  ctx.closePath();
  ctx.fill();
  return c;
}

function bakeWeaponStaff() {
  const { c, ctx } = createOffscreen(64, 136);
  // Древко
  const sg = linGrad(ctx, 28, 0, 36, 0, [
    [0, '#855c37'],
    [0.45, '#593b21'],
    [1, '#301f12'],
  ]);
  ctx.fillStyle = sg;
  ctx.strokeStyle = '#1f140b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(28.5, 24, 7, 106, 3);
  ctx.fill();
  ctx.stroke();
  // Золотая оправа
  ctx.fillStyle = '#d9ad4e';
  ctx.strokeStyle = '#33240d';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(22, 26);
  ctx.quadraticCurveTo(15, 14, 24, 6);
  ctx.lineTo(32, 16);
  ctx.lineTo(40, 6);
  ctx.quadraticCurveTo(49, 14, 42, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Светящаяся сфера/кристалл
  const og = radGrad(ctx, 30, 11, 2, 13, [
    [0, '#ffffff'],
    [0.38, '#7ad0ff'],
    [0.8, '#3675d4'],
    [1, 'rgba(54,117,212,0)'],
  ]);
  ctx.fillStyle = og;
  ctx.beginPath();
  ctx.arc(32, 12, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c8eeff';
  ctx.beginPath();
  ctx.arc(32, 12, 5.5, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function bakeOffhandShield() {
  const { c, ctx } = createOffscreen(72, 84);
  const sg = linGrad(ctx, 10, 10, 62, 74, [
    [0, '#b5bdc4'],
    [0.4, '#6d757c'],
    [1, '#363b40'],
  ]);
  ctx.fillStyle = sg;
  ctx.strokeStyle = '#d9ad4e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, 12);
  ctx.lineTo(60, 12);
  ctx.quadraticCurveTo(62, 52, 36, 76);
  ctx.quadraticCurveTo(10, 52, 12, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#25211a';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Крест герба
  ctx.fillStyle = '#e0b756';
  ctx.fillRect(32, 20, 8, 40);
  ctx.fillRect(20, 32, 32, 8);
  return c;
}

function bakeOffhandTome() {
  const { c, ctx } = createOffscreen(56, 62);
  ctx.fillStyle = '#5c2d38';
  ctx.strokeStyle = '#d4a84c';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(10, 10, 36, 44, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#efe5ca';
  ctx.fillRect(14, 14, 28, 3);
  ctx.fillStyle = '#7ac6ff';
  ctx.beginPath();
  ctx.arc(28, 33, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2ca6b';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  return c;
}

function bakeMountQuadruped(kind) {
  const { c, ctx } = createOffscreen(180, 130);
  const palettes = {
    horse: { body: ['#8c6240', '#5f3f26', '#332013'], mane: '#21150e', leg: '#3d2818', saddle: '#7c2b26', trim: '#e0b34c' },
    wolf: { body: ['#8d9299', '#5a5f66', '#2e3136'], mane: '#c4cad1', leg: '#3f434a', saddle: '#5c3c24', trim: '#c7a454' },
    bear: { body: ['#6e4a32', '#472e1e', '#26180f'], mane: '#382214', leg: '#2e1d12', saddle: '#4c5938', trim: '#cfa74e' },
  };
  const pal = palettes[kind] || palettes.horse;
  const isBear = kind === 'bear';
  const isWolf = kind === 'wolf';

  // Дальние ноги
  ctx.strokeStyle = pal.leg;
  ctx.lineWidth = isBear ? 18 : isWolf ? 11 : 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(56, 78);
  ctx.lineTo(48, 118);
  ctx.moveTo(118, 76);
  ctx.lineTo(126, 118);
  ctx.stroke();

  // Хвост
  ctx.strokeStyle = pal.mane;
  ctx.lineWidth = isWolf ? 13 : isBear ? 10 : 11;
  ctx.beginPath();
  if (isWolf) {
    ctx.moveTo(42, 62);
    ctx.quadraticCurveTo(14, 72, 16, 86);
  } else if (isBear) {
    ctx.moveTo(40, 62);
    ctx.lineTo(34, 68);
  } else {
    ctx.moveTo(44, 60);
    ctx.quadraticCurveTo(22, 76, 26, 104);
  }
  ctx.stroke();

  // Туловище
  const bg = radGrad(ctx, 84, 52, 10, 62, [
    [0, pal.body[0]],
    [0.55, pal.body[1]],
    [1, pal.body[2]],
  ]);
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#1b1410';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(86, 62, isBear ? 50 : 48, isBear ? 30 : isWolf ? 21 : 24, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Грива / загривок
  if (isWolf || isBear) {
    ctx.fillStyle = pal.mane;
    ctx.beginPath();
    ctx.ellipse(116, 48, isBear ? 22 : 18, isBear ? 18 : 14, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Шея и голова (смотрит вправо)
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#1b1410';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (isWolf) {
    ctx.moveTo(116, 44);
    ctx.lineTo(144, 30);
    ctx.lineTo(168, 42);
    ctx.lineTo(164, 52);
    ctx.lineTo(136, 56);
    ctx.closePath();
  } else if (isBear) {
    ctx.moveTo(116, 36);
    ctx.quadraticCurveTo(142, 24, 158, 44);
    ctx.quadraticCurveTo(154, 62, 126, 64);
    ctx.closePath();
  } else {
    ctx.moveTo(116, 48);
    ctx.quadraticCurveTo(126, 16, 140, 12);
    ctx.lineTo(164, 34);
    ctx.lineTo(156, 44);
    ctx.lineTo(136, 34);
    ctx.quadraticCurveTo(136, 58, 120, 68);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Ухо и глаз
  ctx.fillStyle = pal.mane;
  ctx.beginPath();
  if (isWolf) {
    ctx.moveTo(136, 30);
    ctx.lineTo(142, 16);
    ctx.lineTo(149, 30);
  } else if (isBear) {
    ctx.arc(138, 28, 7, 0, Math.PI * 2);
  } else {
    ctx.moveTo(135, 16);
    ctx.lineTo(141, 4);
    ctx.lineTo(145, 16);
  }
  ctx.fill();
  ctx.fillStyle = '#f5d47a';
  ctx.beginPath();
  ctx.arc(isWolf ? 148 : isBear ? 146 : 146, isWolf ? 39 : isBear ? 40 : 25, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Ближние ноги
  ctx.strokeStyle = pal.body[1];
  ctx.lineWidth = isBear ? 18 : isWolf ? 11 : 12;
  ctx.beginPath();
  ctx.moveTo(64, 78);
  ctx.lineTo(60, 120);
  ctx.moveTo(110, 78);
  ctx.lineTo(118, 120);
  ctx.stroke();
  ctx.strokeStyle = '#1b1410';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Седло и попона
  ctx.fillStyle = pal.saddle;
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(66, isBear ? 33 : isWolf ? 40 : 38, 40, 26, 7);
  ctx.fill();
  ctx.stroke();

  // Уздечка/повод
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(isWolf ? 158 : isBear ? 152 : 158, isWolf ? 46 : isBear ? 50 : 38);
  ctx.quadraticCurveTo(130, 56, 102, 46);
  ctx.stroke();
  return c;
}

function getWeaponSpriteBundle(weaponType, unit = null) {
  if (!weaponType || !WEAPON_META[weaponType]) return null;
  let pathKey = weaponType;
  if (weaponType === 'staff') {
    const isGreen = unit?.role === 'healer' || unit?.armor?.armorType === 'cleric_robe';
    pathKey = isGreen ? 'staff_green' : 'staff_blue';
  }
  const ext = ensureModularSprite(`weapon_${pathKey}`, WEAPON_PATHS[pathKey] || WEAPON_PATHS[weaponType]);
  if (ext) return { sprite: ext.sprite, meta: WEAPON_META[weaponType], isExternal: true };

  const key = `proc_weapon_${weaponType}`;
  if (!modularProceduralCache.has(key)) {
    const baked =
      weaponType === 'axe'
        ? bakeWeaponAxe()
        : weaponType === 'dagger'
          ? bakeWeaponDagger()
          : weaponType === 'bow'
            ? bakeWeaponBow()
            : weaponType === 'staff'
              ? bakeWeaponStaff()
              : bakeWeaponSword();
    modularProceduralCache.set(key, baked);
  }
  return { sprite: modularProceduralCache.get(key), meta: WEAPON_META[weaponType], isExternal: false };
}

function getOffhandSpriteBundle(itemType) {
  if (!itemType || !OFFHAND_META[itemType]) return null;
  const ext = ensureModularSprite(`offhand_${itemType}`, OFFHAND_PATHS[itemType]);
  if (ext) return { sprite: ext.sprite, meta: OFFHAND_META[itemType], isExternal: true };

  const key = `proc_offhand_${itemType}`;
  if (!modularProceduralCache.has(key)) {
    const baked =
      itemType === 'dagger'
        ? bakeWeaponDagger()
        : itemType === 'sword'
          ? bakeWeaponSword()
          : itemType === 'axe'
            ? bakeWeaponAxe()
            : itemType === 'tome'
              ? bakeOffhandTome()
              : bakeOffhandShield();
    modularProceduralCache.set(key, baked);
  }
  return { sprite: modularProceduralCache.get(key), meta: OFFHAND_META[itemType], isExternal: false };
}

function getMountSpriteBundle(mountType) {
  if (!mountType || !MOUNT_META[mountType]) return null;
  const ext = ensureModularSprite(`mount_${mountType}`, MOUNT_PATHS[mountType]);
  if (ext) return { sprite: ext.sprite, meta: MOUNT_META[mountType], isExternal: true };

  const key = `proc_mount_${mountType}`;
  if (!modularProceduralCache.has(key)) {
    modularProceduralCache.set(key, bakeMountQuadruped(mountType));
  }
  return { sprite: modularProceduralCache.get(key), meta: MOUNT_META[mountType], isExternal: false };
}

/**
 * 4-фазный цикл анимации ездового животного на 10 FPS и смещение седла.
 */
export function getMountPoseTransforms(animState, phase, idHash = 0) {
  const f = Math.max(0, Math.floor(phase));
  const idx = animState === 'idle' ? (f + (idHash % 4)) % 4 : f % 4;
  if (animState === 'move') {
    const frames = [
      { x: 0, y: 0, rot: 2 * DEG, saddleDX: 0, saddleDY: 0 },
      { x: 2, y: -5, rot: 4.5 * DEG, saddleDX: 1, saddleDY: -5 },
      { x: 2, y: -6, rot: 2 * DEG, saddleDX: 1, saddleDY: -6 },
      { x: 0, y: -1, rot: -1.5 * DEG, saddleDX: 0, saddleDY: -1 },
    ];
    return frames[idx];
  }
  if (animState === 'attack') {
    const frames = [
      { x: 0, y: 0, rot: 0, saddleDX: 0, saddleDY: 0 },
      { x: -2, y: -2, rot: -4 * DEG, saddleDX: -2, saddleDY: -2 },
      { x: 4, y: -3, rot: 5 * DEG, saddleDX: 4, saddleDY: -3 },
      { x: 1, y: 0, rot: 1 * DEG, saddleDX: 1, saddleDY: 0 },
    ];
    return frames[Math.min(3, f)];
  }
  const idleFrames = [
    { x: 0, y: 0, rot: 0, saddleDX: 0, saddleDY: 0 },
    { x: 0, y: -1, rot: 0.4 * DEG, saddleDX: 0, saddleDY: -1 },
    { x: 0, y: -2, rot: 0, saddleDX: 0, saddleDY: -2 },
    { x: 0, y: -1, rot: -0.4 * DEG, saddleDX: 0, saddleDY: -1 },
  ];
  return idleFrames[idx];
}

/**
 * Дискретные 4-фазные анимации оружия (10 FPS) для sword, axe, dagger (+ dual dagger), bow и staff.
 */
export function getWeaponPoseTransforms(weaponType, offHandType, animState, phase) {
  const f = Math.max(0, Math.min(3, Math.floor(phase)));
  const out = {
    mainAngle: 0,
    mainDX: 0,
    mainDY: 0,
    offAngle: 0,
    offDX: 0,
    offDY: 0,
    torsoExtraRot: 0,
    drawGlow: 0,
    bowPull: 0,
  };

  if (animState === 'attack') {
    if (weaponType === 'sword') {
      // -55° вверх-назад -> +65° вперёд со вспышкой в tipOffset -> возврат
      const frames = [
        { mainAngle: 0, mainDX: 0, mainDY: 0 },
        { mainAngle: -55 * DEG, mainDX: -5, mainDY: -6 },
        { mainAngle: 65 * DEG, mainDX: 9, mainDY: 2 },
        { mainAngle: 14 * DEG, mainDX: 2, mainDY: 0 },
      ];
      Object.assign(out, frames[f]);
    } else if (weaponType === 'axe') {
      // -85° тяжёлый замах + -12° отклон торса -> +78° рубящий удар -> возврат
      const frames = [
        { mainAngle: 0, mainDX: 0, mainDY: 0, torsoExtraRot: 0 },
        { mainAngle: -85 * DEG, mainDX: -6, mainDY: -10, torsoExtraRot: -12 * DEG },
        { mainAngle: 78 * DEG, mainDX: 12, mainDY: 5, torsoExtraRot: 12 * DEG },
        { mainAngle: 18 * DEG, mainDX: 3, mainDY: 1, torsoExtraRot: 2 * DEG },
      ];
      Object.assign(out, frames[f]);
    } else if (weaponType === 'dagger') {
      const dual = offHandType === 'dagger';
      const frames = [
        { mainAngle: 0, mainDX: 0, mainDY: 0, offAngle: 0, offDX: 0, offDY: 0 },
        { mainAngle: -18 * DEG, mainDX: -4, mainDY: 2, offAngle: -12 * DEG, offDX: -2, offDY: 2 },
        // При парных кинжалах на фазе 3 (индекс 2) идёт встречный укол из offHand!
        { mainAngle: 18 * DEG, mainDX: 13, mainDY: -1, offAngle: dual ? 24 * DEG : 0, offDX: dual ? 14 : 0, offDY: dual ? -2 : 0 },
        { mainAngle: 4 * DEG, mainDX: 3, mainDY: 0, offAngle: 0, offDX: 0, offDY: 0 },
      ];
      Object.assign(out, frames[f]);
    } else if (weaponType === 'bow') {
      // Разворот боком, натяжение на фазе 2 (индекс 1), выпуск на фазе 3 (индекс 2)
      const frames = [
        { mainAngle: -4 * DEG, mainDX: 4, mainDY: -2, bowPull: 0 },
        { mainAngle: 0, mainDX: 6, mainDY: -3, bowPull: 1 },
        { mainAngle: -2 * DEG, mainDX: 4, mainDY: -3, bowPull: 0.15 },
        { mainAngle: 0, mainDX: 1, mainDY: -1, bowPull: 0 },
      ];
      Object.assign(out, frames[f]);
    } else if (weaponType === 'staff') {
      const frames = [
        { mainAngle: -10 * DEG, mainDX: 0, mainDY: -4, drawGlow: 0.35 },
        { mainAngle: -16 * DEG, mainDX: -2, mainDY: -8, drawGlow: 1.0 },
        { mainAngle: 28 * DEG, mainDX: 8, mainDY: -3, drawGlow: 0.85 },
        { mainAngle: 6 * DEG, mainDX: 2, mainDY: -1, drawGlow: 0.2 },
      ];
      Object.assign(out, frames[f]);
    }
  } else if (animState === 'cast' && weaponType === 'staff') {
    const frames = [
      { mainAngle: -8 * DEG, mainDX: 0, mainDY: -5, drawGlow: 0.45 },
      { mainAngle: -18 * DEG, mainDX: -2, mainDY: -9, drawGlow: 1.0 },
      { mainAngle: 32 * DEG, mainDX: 9, mainDY: -4, drawGlow: 0.9 },
      { mainAngle: 4 * DEG, mainDX: 2, mainDY: -1, drawGlow: 0.25 },
    ];
    Object.assign(out, frames[f]);
  }
  return out;
}

/**
 * Преобразует локальную точку сокета на торсе той же матрицей поворота/сдвига, что и сам торс.
 */
function transformTorsoSocketPoint(sx, sy, waistY, p, extraTorsoRot = 0) {
  const tx = p.torsoX;
  const ty = waistY + p.torsoY;
  const ang = (p.torsoRot || 0) + extraTorsoRot;
  const dx = sx - tx;
  const dy = sy - ty;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  return {
    x: tx + dx * cos - dy * sin,
    y: ty + dx * sin + dy * cos,
  };
}

export function computeSocketWorldPoints(drawX, drawY, w, h, waistPivotRatio, p, role, extraTorsoRot = 0) {
  const sMeta = HERO_SOCKET_META[role] || HERO_SOCKET_META.warrior;
  const waistY = drawY + h * waistPivotRatio;
  const mhLocalX = drawX + w * sMeta.mainHand.x + p.torsoX;
  const mhLocalY = drawY + h * sMeta.mainHand.y + p.torsoY;
  const ohLocalX = drawX + w * sMeta.offHand.x + p.torsoX;
  const ohLocalY = drawY + h * sMeta.offHand.y + p.torsoY;

  return {
    mainHand: transformTorsoSocketPoint(mhLocalX, mhLocalY, waistY, p, extraTorsoRot),
    offHand: transformTorsoSocketPoint(ohLocalX, ohLocalY, waistY, p, extraTorsoRot),
  };
}

/**
 * Вычисляет мировую точку наконечника оружия/посоха/лука (tipOffset) для точного старта
 * стрел, рунических сфер и вспышек удара (с учётом отражения по горизонтали).
 */
export function getUnitTipWorldOffset(unit, drawSize, animState = 'idle', animPhase = 0, facing = 1) {
  const wt = unit?.mainHand?.weaponType;
  if (!wt || !WEAPON_META[wt]) {
    return { dx: facing * drawSize * 0.24, dy: -drawSize * 0.56 };
  }
  const bundle = getUnitSpriteBundle(unit, animState === 'cast' ? 'cast' : 'idle');
  const { w, h, anchorXRatio, footRatio } = getUnitDrawDims(unit, bundle, drawSize);
  const idHash = hashStr(unit.id || unit.sourceHeroId || unit.name);
  const lp = getLayeredPoseTransforms(animState, animPhase, idHash);
  const wp = getWeaponPoseTransforms(wt, unit?.offHand?.itemType, animState, animPhase);
  const drawX = -w * anchorXRatio;
  const drawY = -h * footRatio;
  const sockets = computeSocketWorldPoints(drawX, drawY, w, h, bundle.layers?.waistPivotRatio ?? 0.58, lp, unit.role, wp.torsoExtraRot);
  const wMeta = WEAPON_META[wt];
  const wb = getWeaponSpriteBundle(wt);
  const wh = h * wMeta.heightRatio;
  const ww = wb ? wh * (wb.sprite.width / wb.sprite.height) : wh * 0.6;
  const vx = (wMeta.tipOffset.x - wMeta.gripOffset.x) * ww;
  const vy = (wMeta.tipOffset.y - wMeta.gripOffset.y) * wh;
  const ang = wMeta.baseAngle + wp.mainAngle;
  const rx = vx * Math.cos(ang) - vy * Math.sin(ang);
  const ry = vx * Math.sin(ang) + vy * Math.cos(ang);

  let mountOffY = 0;
  if (unit?.mount?.mountType && MOUNT_META[unit.mount.mountType]) {
    const mMeta = MOUNT_META[unit.mount.mountType];
    const mh = drawSize * mMeta.targetHeightScale;
    mountOffY = -mh * (1 - mMeta.saddleOffset.y) + h * (1 - mMeta.riderCropRatio) * 0.45;
  }

  return {
    dx: facing * (sockets.mainHand.x + wp.mainDX + rx),
    dy: sockets.mainHand.y + wp.mainDY + ry + mountOffY,
  };
}

function drawAttachedItem(ctx, bundle, anchor, extraAngle, extraDX, extraDY, refHeight, drawGlow = 0, glowColor = '#78c8ff') {
  if (!bundle) return;
  const { sprite, meta } = bundle;
  const ih = refHeight * meta.heightRatio;
  const iw = ih * (sprite.width / sprite.height);
  const gx = meta.gripOffset.x * iw;
  const gy = meta.gripOffset.y * ih;
  const ang = (meta.baseAngle || 0) + (extraAngle || 0);

  ctx.save();
  ctx.translate(anchor.x + (extraDX || 0), anchor.y + (extraDY || 0));
  if (ang) ctx.rotate(ang);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sprite, -gx, -gy, iw, ih);

  if (drawGlow > 0.05 && meta.tipOffset) {
    const tx = meta.tipOffset.x * iw - gx;
    const ty = meta.tipOffset.y * ih - gy;
    const gr = Math.max(12, ih * 0.28 * (0.7 + drawGlow * 0.5));
    const gg = radGrad(ctx, tx, ty, 2, gr, [
      [0, '#ffffff'],
      [0.4, glowColor],
      [1, 'rgba(0,0,0,0)'],
    ]);
    ctx.globalAlpha = Math.min(1, drawGlow * 0.92);
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(tx, ty, gr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function preloadExternalSprites() {
  for (const key of Object.keys(SPRITE_PATHS)) {
    ensureExternalSprite(key);
  }
  for (const [k, p] of Object.entries(ARMOR_PATHS)) ensureModularSprite(`armor_${k}`, p);
  for (const [k, p] of Object.entries(HEAD_PATHS)) ensureModularSprite(`head_${k}`, p);
  for (const [k, p] of Object.entries(HELMET_PATHS)) ensureModularSprite(`helmet_${k}`, p);
  for (const [k, p] of Object.entries(WEAPON_PATHS)) ensureModularSprite(`weapon_${k}`, p);
  for (const [k, p] of Object.entries(OFFHAND_PATHS)) ensureModularSprite(`offhand_${k}`, p);
  for (const [k, p] of Object.entries(MOUNT_PATHS)) ensureModularSprite(`mount_${k}`, p);
}

export function resolveUnitSpriteKey(unit) {
  if (!unit) return 'warrior';

  if (
    unit.unitKind === 'hero' ||
    unit.role === 'warrior' ||
    unit.role === 'healer' ||
    unit.role === 'archer' ||
    unit.role === 'buffer'
  ) {
    const role =
      unit.role === 'healer' || unit.role === 'archer' || unit.role === 'buffer'
        ? unit.role
        : 'warrior';
    return UNIT_SPRITE_ID_MAP[role] || role;
  }

  if (unit.unitKind === 'support') {
    if (unit.supportTypeId && UNIT_SPRITE_ID_MAP[unit.supportTypeId]) {
      return UNIT_SPRITE_ID_MAP[unit.supportTypeId];
    }
    return unit.skillType === 'debuff_enemy' ? 'support_debuff' : 'support_buff';
  }

  const eid = unit.enemyTypeId;
  if (eid && UNIT_SPRITE_ID_MAP[eid]) return UNIT_SPRITE_ID_MAP[eid];
  if (eid && SPRITE_PATHS[eid]) return eid;
  return 'enemy_bandit';
}

function getProceduralUnitSpriteBundle(unit) {
  if (!unit) return getCached('hero_warrior_0', () => bakeWarrior(0));

  if (
    unit.unitKind === 'hero' ||
    unit.role === 'warrior' ||
    unit.role === 'healer' ||
    unit.role === 'archer' ||
    unit.role === 'buffer'
  ) {
    const tier = getTierIndex(unit);
    const role = unit.role === 'healer' || unit.role === 'buffer' ? unit.role : 'warrior';
    return getCached(`hero_${role}_${tier}`, () =>
      role === 'healer' ? bakeHealer(tier) : role === 'buffer' ? bakeBuffer(tier) : bakeWarrior(tier)
    );
  }

  if (unit.unitKind === 'support') {
    const isDebuff = unit.skillType === 'debuff_enemy' || unit.supportTypeId === 'hex_acolyte';
    return isDebuff
      ? getCached('sup_debuff', () => bakeSupportDebuff())
      : getCached('sup_buff', () => bakeSupportBuff());
  }

  const eid = unit.enemyTypeId;
  if (eid === 'wolf') return getCached('enemy_beast', () => bakeEnemyBeast());
  if (eid === 'cultist') return getCached('enemy_caster', () => bakeEnemyCaster());
  if (eid === 'skeleton') return getCached('enemy_skeleton', () => bakeEnemyRaider(true));
  if (eid === 'orc') return getCached('enemy_guard', () => bakeEnemyGuard(false));
  if (eid === 'dark_knight' || eid === 'captain') return getCached('enemy_dark_guard', () => bakeEnemyGuard(true));
  return getCached('enemy_raider', () => bakeEnemyRaider(false));
}

export function prebakeSprites() {
  preloadExternalSprites();
  for (let t = 0; t <= 4; t++) {
    getCached(`hero_warrior_${t}`, () => bakeWarrior(t));
    getCached(`hero_healer_${t}`, () => bakeHealer(t));
    getCached(`hero_buffer_${t}`, () => bakeBuffer(t));
  }
  getCached('sup_buff', () => bakeSupportBuff());
  getCached('sup_debuff', () => bakeSupportDebuff());
  getCached('enemy_raider', () => bakeEnemyRaider(false));
  getCached('enemy_skeleton', () => bakeEnemyRaider(true));
  getCached('enemy_guard', () => bakeEnemyGuard(false));
  getCached('enemy_dark_guard', () => bakeEnemyGuard(true));
  getCached('enemy_caster', () => bakeEnemyCaster());
  getCached('enemy_beast', () => bakeEnemyBeast());
  getCached('castle_neutral_1', () => bakeCastleSprite(false, 1));
  getCached('castle_ally_1', () => bakeCastleSprite(true, 1));
  getCached('castle_ally_2', () => bakeCastleSprite(true, 2));
  getCached('castle_ally_3', () => bakeCastleSprite(true, 3));
  getCached('altar', () => bakeAltarSprite());
  getCached('chest', () => bakeChestSprite());
  getCached('portal_arch', () => bakePortalArchSprite());
  for (let v = 0; v < 4; v++) getCached(`grass_${v}`, () => bakeGrassTile(v));
  getCached('forest_cluster', () => bakeForestCluster());
}

export function getUnitSpriteBundle(unit, pose = 'idle') {
  const baseKey = resolveUnitSpriteKey(unit);
  const actionKey = pose && pose !== 'idle' ? ACTION_SPRITE_MAP[baseKey]?.[pose] : null;
  if (actionKey) {
    const actionExt = ensureExternalSprite(actionKey);
    if (actionExt) {
      return {
        sprite: actionExt.sprite,
        shadow: actionExt.shadow,
        layers: actionExt.layers,
        flash: null,
        isExternal: true,
        spriteKey: actionKey,
        anchorXRatio: actionExt.anchorXRatio,
        anchorYRatio: actionExt.anchorYRatio,
      };
    }
  }

  const external = ensureExternalSprite(baseKey);
  if (external) {
    return {
      sprite: external.sprite,
      shadow: external.shadow,
      layers: external.layers,
      flash: null,
      isExternal: true,
      spriteKey: baseKey,
      anchorXRatio: external.anchorXRatio,
      anchorYRatio: external.anchorYRatio,
    };
  }

  const proc = getProceduralUnitSpriteBundle(unit);
  return {
    sprite: proc.sprite,
    shadow: proc.shadow,
    layers: null,
    flash: proc.flash,
    isExternal: false,
    spriteKey: baseKey,
    anchorXRatio: 0.5,
    anchorYRatio: UNIT_FOOT_Y / UNIT_SPRITE_H,
  };
}

export function getCastleSprite(captured, level = 1) {
  const lv = Math.min(3, Math.max(1, level));
  const key = captured ? `castle_ally_${lv}` : 'castle_neutral_1';
  return getCached(key, () => bakeCastleSprite(captured, lv)).sprite;
}

export function getAltarSprite() {
  return getCached('altar', () => bakeAltarSprite()).sprite;
}

export function getChestSprite() {
  return getCached('chest', () => bakeChestSprite()).sprite;
}

export function getPortalArchSprite() {
  return getCached('portal_arch', () => bakePortalArchSprite()).sprite;
}

export function getGrassTileSprite(variant = 0) {
  const v = Math.abs(variant) % 4;
  return getCached(`grass_${v}`, () => bakeGrassTile(v)).sprite;
}

export function getForestClusterSprite() {
  return getCached('forest_cluster', () => bakeForestCluster()).sprite;
}

function getUnitDrawDims(unit, bundle, drawSize) {
  const { sprite } = bundle;
  if (bundle.isExternal) {
    const defaultScale = unit?.unitKind === 'support' ? 0.8 : 1.04;
    const heightScale = SPRITE_TARGET_HEIGHT_SCALE[bundle.spriteKey] ?? defaultScale;
    const h = drawSize * heightScale;
    const w = h * (sprite.width / sprite.height);
    return {
      w,
      h,
      anchorXRatio: bundle.anchorXRatio,
      footRatio: bundle.anchorYRatio,
    };
  }

  const isSupport = unit?.unitKind === 'support';
  const scaleMod = isSupport ? 0.74 : 1.0;
  const w = drawSize * scaleMod;
  const h = w * (sprite.height / sprite.width);
  return {
    w,
    h,
    anchorXRatio: 0.5,
    footRatio: UNIT_FOOT_Y / UNIT_SPRITE_H,
  };
}

/**
 * Проход 2 (или вспомогательный вызов): длинная косая тень вправо-вниз
 * от источника света сверху-слева + мягкая контактная тень под стопами.
 */
export function drawUnitShadow(ctx, unit, footX, footY, drawSize, opts = {}) {
  const bundle = getUnitSpriteBundle(unit, opts.pose || 'idle');
  const { shadow } = bundle;
  const { w, h, anchorXRatio, footRatio } = getUnitDrawDims(unit, bundle, drawSize);
  const facing = opts.facing ?? (unit.team === 'enemy' ? -1 : 1);
  const idHash = hashStr(unit.id || unit.sourceHeroId || unit.name);
  const animState = opts.animState || 'idle';
  const lp =
    opts.animPhase !== undefined
      ? getLayeredPoseTransforms(animState, opts.animPhase, idHash)
      : { bodyX: 0, bodyY: 0, bodyRot: 0 };
  const lift = (opts.offsetY || 0) + lp.bodyY;
  const liftFade = Math.max(0.4, 1 + lift * 0.015);
  const shadowAlpha = opts.alpha ?? 1;
  const totalTilt = (opts.tilt || 0) + lp.bodyRot;

  ctx.save();
  ctx.translate(footX + (opts.offsetX || 0) + facing * lp.bodyX, footY);

  // Косая тень силуэта по земле (строго вправо-вниз от солнца сверху-слева)
  ctx.save();
  ctx.globalAlpha = 0.28 * liftFade * shadowAlpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Проекция: стопы на (0,0), верхушка смещается вправо (+x) и вниз (+y)
  ctx.transform(1, 0, -0.58, -0.24, 0, 0);
  ctx.scale(facing * (opts.scaleX || 1), opts.scaleY || 1);
  if (totalTilt) ctx.rotate(totalTilt);
  ctx.drawImage(shadow, -w * anchorXRatio, -h * footRatio, w, h);
  ctx.restore();

  // Мягкая контактная тень прямо под стопами (шире для всадников)
  const isMounted = Boolean(unit.mount?.mountType);
  const shadowRx = w * (isMounted ? 0.56 : 0.42);
  const shadowRy = Math.max(4.5, h * (isMounted ? 0.13 : 0.1));
  ctx.globalAlpha = shadowAlpha;
  const cg = ctx.createRadialGradient(0, 0, w * 0.06, 0, 0, shadowRx);
  cg.addColorStop(0, `rgba(10, 14, 9, ${0.52 * liftFade})`);
  cg.addColorStop(0.65, `rgba(12, 16, 10, ${0.22 * liftFade})`);
  cg.addColorStop(1, 'rgba(12, 16, 10, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(2, 1, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Отрисовывает 3 перекрывающихся слоя PNG-спрайта (низ, торс+руки, голова) с иерархическим
 * вращением вокруг пояса и шеи для живой спрайтовой анимации в духе HoMM3.
 */
function drawSlicedLayers(ctx, layers, drawX, drawY, w, h, p, opts = {}) {
  const waistY = drawY + h * layers.waistPivotRatio;
  const neckY = drawY + h * layers.neckPivotRatio;
  const extraTorsoRot = opts.extraTorsoRot || 0;
  const riderCropRatio = opts.riderCropRatio || 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Ноги (если верхом — мягко обрезаем нижнюю кромку под посадку в седле)
  const low = layers.lower;
  if (riderCropRatio < 1) {
    const srcW = low.canvas.width;
    const srcH = Math.max(1, Math.round(low.canvas.height * riderCropRatio));
    const drawH = h * low.shRatio * riderCropRatio;
    ctx.drawImage(low.canvas, 0, 0, srcW, srcH, drawX, drawY + h * low.syRatio, w, drawH);
  } else {
    ctx.drawImage(low.canvas, drawX, drawY + h * low.syRatio, w, h * low.shRatio);
  }

  // 2. Торс и руки (вращаются вокруг пояса, несут голову)
  ctx.save();
  ctx.translate(p.torsoX, waistY + p.torsoY);
  if (p.torsoRot + extraTorsoRot) ctx.rotate(p.torsoRot + extraTorsoRot);
  ctx.translate(-p.torsoX, -waistY - p.torsoY);

  const tor = layers.torso;
  ctx.drawImage(tor.canvas, drawX + p.torsoX, drawY + h * tor.syRatio + p.torsoY, w, h * tor.shRatio);

  // 3. Голова / шлем / капюшон (лёгкое запаздывание относительно торса)
  ctx.save();
  ctx.translate(p.headX, neckY + p.headY);
  if (p.headRot) ctx.rotate(p.headRot);
  ctx.translate(-p.headX, -neckY - p.headY);

  const hd = layers.head;
  ctx.drawImage(hd.canvas, drawX + p.headX, drawY + h * hd.syRatio + p.headY, w, h * hd.shRatio);

  ctx.restore();
  ctx.restore();
}

/**
 * Рисует полную 6-слойную сборку героя:
 * 1) тело ездового животного (если задан mount);
 * 2) дальний сокет (offHand: щит / фолиант / второй кинжал);
 * 3) ноги всадника (с учётом посадки в седле);
 * 4) торс героя (при езде — с запаздыванием на 1 кадр);
 * 5) голова/шлем;
 * 6) ближний сокет (mainHand с активным оружием).
 */
function getDefaultArmorForRole(role) {
  if (role === 'archer') return 'leather';
  if (role === 'healer') return 'cleric_robe';
  if (role === 'buffer') return 'mage_robe';
  return 'plate';
}

function getHeroHeadBundle(role) {
  const r = role === 'archer' || role === 'healer' || role === 'buffer' ? role : 'warrior';
  return ensureModularSprite(`head_${r}`, HEAD_PATHS[r]);
}

function getHelmetBundle(helmetType) {
  if (!helmetType || !HELMET_PATHS[helmetType]) return null;
  return ensureModularSprite(`helmet_${helmetType}`, HELMET_PATHS[helmetType]);
}

/**
 * 7-слойная модульная сборка героя (строго сзади -> вперёд):
 * 1) тело ездового животного (если задан mount);
 * 2) дальний сокет (offHand: щит / меч / топор / кинжал / фолиант);
 * 3) ноги брони (с обрезкой под седло);
 * 4) торс брони (при езде — с запаздыванием на 1 кадр);
 * 5) голова героя (bare head);
 * 6) шлем / капюшон / диадема;
 * 7) ближний сокет (mainHand с активным оружием).
 */
function drawHeroSixLayerAssembly(ctx, unit, bundle, w, h, anchorXRatio, footRatio, drawSize, lp, animState, animPhase, idHash) {
  const isHero =
    unit?.unitKind === 'hero' ||
    unit?.role === 'warrior' ||
    unit?.role === 'healer' ||
    unit?.role === 'archer' ||
    unit?.role === 'buffer';
  const mainWeaponType = isHero ? unit?.mainHand?.weaponType || null : null;
  const offHandType = isHero ? unit?.offHand?.itemType || null : null;
  const mountType = isHero ? unit?.mount?.mountType || null : null;
  const armorType = isHero ? unit?.armor?.armorType || getDefaultArmorForRole(unit?.role) : null;
  const helmetType = isHero ? unit?.helmet?.helmetType || null : null;
  const isArmorModular = Boolean(bundle?.isUnarmedModular);
  const armorMeta = isArmorModular ? ARMOR_META[armorType] || ARMOR_META.plate : null;

  const drawX = -w * anchorXRatio;
  const drawY = -h * footRatio;

  const mountBundle = mountType ? getMountSpriteBundle(mountType) : null;
  let riderShiftX = 0;
  let riderShiftY = 0;
  let riderCropRatio = 1;
  let riderLp = lp;

  // Слой 1: ездовое животное (от копыт/лап на центре гекса)
  if (mountBundle) {
    const mMeta = mountBundle.meta;
    const mh = drawSize * mMeta.targetHeightScale;
    const mw = mh * (mountBundle.sprite.width / mountBundle.sprite.height);
    const mp = getMountPoseTransforms(animState, animPhase, idHash);
    // Корпус всадника повторяет смещение седла с запаздыванием на 1 дискретный кадр!
    const mpLag = getMountPoseTransforms(animState, Math.max(0, animPhase - 1), idHash);
    riderCropRatio = mMeta.riderCropRatio;
    riderShiftX = mpLag.saddleDX - (0.5 - mMeta.saddleOffset.x) * mw;
    riderShiftY = -mh * (1 - mMeta.saddleOffset.y) + h * (1 - riderCropRatio) * 0.58 + mpLag.saddleDY;
    riderLp = {
      ...lp,
      bodyX: lp.bodyX,
      bodyY: 0,
      torsoY: lp.torsoY + (mpLag.saddleDY - mp.saddleDY) * 0.45,
    };

    ctx.save();
    ctx.translate(mp.x, mp.y);
    if (mp.rot) ctx.rotate(mp.rot);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mountBundle.sprite, -mw * 0.5, -mh, mw, mh);
    ctx.restore();
  }

  const wp = mainWeaponType ? getWeaponPoseTransforms(mainWeaponType, offHandType, animState, animPhase) : null;
  const extraTorsoRot = wp?.torsoExtraRot || 0;
  const waistRatio = armorMeta?.waistPivotRatio ?? bundle.layers?.waistPivotRatio ?? 0.58;

  ctx.save();
  if (riderShiftX || riderShiftY) ctx.translate(riderShiftX, riderShiftY);

  const showModularOverlay = isHero && (mainWeaponType || offHandType);
  let sockets = null;
  if (showModularOverlay) {
    if (armorMeta) {
      const waistY = drawY + h * waistRatio;
      const mhLocalX = drawX + w * armorMeta.mainHand.x + riderLp.torsoX;
      const mhLocalY = drawY + h * armorMeta.mainHand.y + riderLp.torsoY;
      const ohLocalX = drawX + w * armorMeta.offHand.x + riderLp.torsoX;
      const ohLocalY = drawY + h * armorMeta.offHand.y + riderLp.torsoY;
      sockets = {
        mainHand: transformTorsoSocketPoint(mhLocalX, mhLocalY, waistY, riderLp, extraTorsoRot),
        offHand: transformTorsoSocketPoint(ohLocalX, ohLocalY, waistY, riderLp, extraTorsoRot),
      };
    } else {
      sockets = computeSocketWorldPoints(drawX, drawY, w, h, waistRatio, riderLp, unit.role, extraTorsoRot);
    }
  }

  // Слой 2: дальний сокет (offHand — щит / меч / топор / кинжал / фолиант)
  if (showModularOverlay && offHandType && sockets && offHandType !== 'shield') {
    const ohBundle = getOffhandSpriteBundle(offHandType);
    drawAttachedItem(ctx, ohBundle, sockets.offHand, wp?.offAngle || 0, wp?.offDX || 0, wp?.offDY || 0, h);
  }

  // Слои 3, 4: тело брони (ноги с обрезкой под седло -> торс)
  if (bundle.layers) {
    drawSlicedLayers(ctx, bundle.layers, drawX, drawY, w, h, riderLp, {
      extraTorsoRot,
      riderCropRatio,
    });
  } else {
    ctx.drawImage(bundle.sprite, drawX, drawY, w, h);
  }

  // Слои 5, 6: голова героя и шлем / капюшон / диадема поверх неё (для модульной брони)
  if (isArmorModular && armorMeta) {
    const neckPt = transformTorsoSocketPoint(
      drawX + w * armorMeta.neck.x + riderLp.torsoX,
      drawY + h * armorMeta.neck.y + riderLp.torsoY,
      drawY + h * waistRatio,
      riderLp,
      extraTorsoRot
    );
    const headBundle = getHeroHeadBundle(unit.role);
    const helmBundle = helmetType ? getHelmetBundle(helmetType) : null;
    const helmMeta = helmetType ? HELMET_META[helmetType] : null;
    const headH = h * 0.285;
    const headW = headBundle ? headH * (headBundle.sprite.width / headBundle.sprite.height) : headH * 0.62;

    ctx.save();
    ctx.translate(neckPt.x + riderLp.headX, neckPt.y + riderLp.headY);
    if (riderLp.headRot || extraTorsoRot * 0.5) ctx.rotate(riderLp.headRot + extraTorsoRot * 0.5);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Всегда рисуем голову, если не надет полностью закрытый шлем/капюшон (или пока шлем грузится)
    if (headBundle && !(helmBundle && helmMeta?.hideFace)) {
      ctx.drawImage(headBundle.sprite, -headW * 0.48, -headH * 0.84, headW, headH);
    }
    if (helmBundle && helmMeta) {
      const hh = headH * helmMeta.heightRatio;
      const hw = hh * (helmBundle.sprite.width / helmBundle.sprite.height);
      const hx = -hw * 0.48 + hw * helmMeta.xOffset;
      const hy = -headH * 0.84 + headH * helmMeta.yOffset;
      ctx.drawImage(helmBundle.sprite, hx, hy, hw, hh);
    }
    ctx.restore();
  }

  // Щит держим перед корпусом (на ближнем плече/руке), чтобы золотой крест был отлично виден!
  if (showModularOverlay && offHandType === 'shield' && sockets) {
    const ohBundle = getOffhandSpriteBundle('shield');
    drawAttachedItem(ctx, ohBundle, sockets.offHand, wp?.offAngle || 0, wp?.offDX || 0, wp?.offDY || 0, h);
  }

  // Слой 7: ближний сокет (mainHand с активным оружием)
  if (showModularOverlay && mainWeaponType && sockets) {
    const wBundle = getWeaponSpriteBundle(mainWeaponType, unit);
    const glowColor =
      unit.role === 'healer' || unit?.armor?.armorType === 'cleric_robe' ? '#70f2a8' : '#7ac8ff';
    drawAttachedItem(
      ctx,
      wBundle,
      sockets.mainHand,
      wp?.mainAngle || 0,
      wp?.mainDX || 0,
      wp?.mainDY || 0,
      h,
      wp?.drawGlow || 0,
      glowColor
    );
  }

  ctx.restore();
}

/**
 * Отрисовывает PNG-спрайт (или полную 7-слойную модульную сборку героя с бронёй, головой, шлемом, оружием и маунтом)
 * на частоте 10 FPS в стиле предрендеренной 2D-анимации конца 90-х (HoMM3).
 */
export function drawUnitSprite(ctx, unit, x, y, drawSize, timeSec = 0, opts = {}) {
  const isHero =
    unit?.unitKind === 'hero' ||
    unit?.role === 'warrior' ||
    unit?.role === 'healer' ||
    unit?.role === 'archer' ||
    unit?.role === 'buffer';

  // Приоритетно загружаем модульную броню (assets/sprites/armor/<armorType>.png);
  // если PNG ещё грузится — используем цельный PNG героя как fallback.
  let bundle = null;
  if (isHero) {
    const armorType = unit?.armor?.armorType || getDefaultArmorForRole(unit?.role);
    const armorPath = ARMOR_PATHS[armorType];
    if (armorPath) {
      const armorSprite = ensureModularSprite(`armor_${armorType}`, armorPath);
      if (armorSprite) {
        bundle = {
          sprite: armorSprite.sprite,
          shadow: armorSprite.shadow,
          layers: armorSprite.layers,
          flash: null,
          isExternal: true,
          isUnarmedModular: true,
          spriteKey: armorType,
          anchorXRatio: armorSprite.anchorXRatio,
          anchorYRatio: armorSprite.anchorYRatio,
        };
      }
    }
  }
  if (!bundle) {
    bundle = getUnitSpriteBundle(unit, opts.pose || 'idle');
  }

  const baseDims = getUnitDrawDims(unit, bundle, drawSize);
  // Уменьшаем высоту самой брони на ~18%, чтобы с головой и шлемом герой совпадал по росту с врагами
  const dimsScale = bundle.isUnarmedModular ? 0.82 : 1;
  const w = baseDims.w * dimsScale;
  const h = baseDims.h * dimsScale;
  const anchorXRatio = baseDims.anchorXRatio;
  const footRatio = baseDims.footRatio;
  const idHash = hashStr(unit.id || unit.sourceHeroId || unit.name);
  const facing = opts.facing ?? (unit.team === 'enemy' ? -1 : 1);

  const qTime = quantizeAnimTime(timeSec);
  const animState = opts.animState || 'idle';
  const animPhase = opts.animPhase !== undefined ? opts.animPhase : Math.floor(qTime * 3.5);
  const lp =
    opts.noBreath && animState === 'idle'
      ? { bodyX: 0, bodyY: 0, bodyRot: 0, torsoX: 0, torsoY: 0, torsoRot: 0, headX: 0, headY: 0, headRot: 0 }
      : getLayeredPoseTransforms(animState, animPhase, idHash);

  const footY = opts.anchorFeet ? y : y + (opts.shadowY ?? h * 0.28);
  const scaleX = opts.scaleX ?? 1;
  const scaleY = opts.scaleY ?? 1;
  const totalTilt = (opts.tilt ?? 0) + lp.bodyRot;
  const offsetX = (opts.offsetX || 0) + facing * lp.bodyX;
  const offsetY = (opts.offsetY || 0) + lp.bodyY;
  const alpha = opts.alpha ?? 1;
  const hitFlash = opts.hitFlash || 0;
  const darken = opts.darken || 0;

  if (!opts.skipShadow) {
    drawUnitShadow(ctx, unit, x, footY, drawSize, {
      facing,
      pose: opts.pose || 'idle',
      offsetX,
      offsetY,
      scaleX,
      scaleY,
      tilt: totalTilt,
      alpha,
    });
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(x + offsetX, footY + offsetY);
  ctx.scale(facing, 1);
  if (totalTilt) ctx.rotate(totalTilt);
  ctx.scale(scaleX, scaleY);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const hasTint = hitFlash > 0 || darken > 0;
  if (hasTint) {
    const padX = Math.ceil(w * 0.65 + 48);
    const padTop = Math.ceil(h * 0.8 + 48);
    const padBot = 24;
    const cw = Math.ceil(w + padX * 2);
    const ch = Math.ceil(h + padTop + padBot);
    const { c: comp, ctx: compCtx } = getScratchCanvas('layer', cw, ch);
    compCtx.save();
    compCtx.translate(padX + w * anchorXRatio, padTop + h * footRatio);
    drawHeroSixLayerAssembly(compCtx, unit, bundle, w, h, anchorXRatio, footRatio, drawSize, lp, animState, animPhase, idHash);
    compCtx.restore();

    if (darken > 0) {
      compCtx.globalCompositeOperation = 'source-atop';
      compCtx.fillStyle = `rgba(12, 10, 10, ${Math.min(0.75, darken)})`;
      compCtx.fillRect(0, 0, cw, ch);
      compCtx.globalCompositeOperation = 'source-over';
    }
    if (hitFlash > 0) {
      compCtx.globalCompositeOperation = 'source-atop';
      compCtx.fillStyle = `rgba(255, 250, 232, ${Math.min(0.95, hitFlash)})`;
      compCtx.fillRect(0, 0, cw, ch);
      compCtx.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(comp, 0, 0, cw, ch, -padX - w * anchorXRatio, -padTop - h * footRatio, cw, ch);
  } else {
    drawHeroSixLayerAssembly(ctx, unit, bundle, w, h, anchorXRatio, footRatio, drawSize, lp, animState, animPhase, idHash);
  }

  ctx.restore();
}

/**
 * Карточка портрета героя в Таверне: тот же PNG-спрайт (или процедурный fallback)
 * на живописном фоне с мягкой виньеткой и золотой рамкой.
 */
export function drawHeroPortraitSprite(canvas, hero) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bgs = {
    warrior: ['#522c26', '#211311'],
    healer: ['#234d34', '#102117'],
    archer: ['#4f3b21', '#21180d'],
    buffer: ['#213a5e', '#0d1726'],
  };
  const [c1, c2] = bgs[hero.role] || bgs.warrior;
  const grad = ctx.createRadialGradient(w * 0.38, h * 0.28, 3, w * 0.5, h * 0.55, w * 0.78);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm rim highlight from top-left
  ctx.fillStyle = 'rgba(255, 224, 152, 0.08)';
  ctx.beginPath();
  ctx.arc(w * 0.28, h * 0.22, w * 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Floor ground hint
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, h - 8, w, 8);

  const hasModular = Boolean(
    hero.mount?.mountType ||
      hero.mainHand?.weaponType ||
      hero.offHand?.itemType ||
      hero.armor?.armorType ||
      hero.helmet?.helmetType
  );
  if (hasModular) {
    const drawSize = hero.mount?.mountType ? Math.min(w, h) * 0.44 : Math.min(w, h) * 0.72;
    drawUnitSprite(ctx, { ...hero, unitKind: 'hero', team: 'ally' }, w / 2, h - Math.max(4, h * 0.06), drawSize, 0, {
      anchorFeet: true,
      skipShadow: true,
      noBreath: true,
      facing: 1,
      animState: 'idle',
      animPhase: 0,
    });
    // Держим портрет в очереди перерисовки, пока догружаются слои брони/головы/шлема/оружия/маунта
    const anyLoading = [...modularExternalSprites.values()].some((e) => e.status === 'loading');
    if (anyLoading) {
      pendingPortraits.set(canvas, { hero, spriteKey: '*' });
    } else {
      pendingPortraits.delete(canvas);
    }
  } else {
    const bundle = getUnitSpriteBundle({ ...hero, unitKind: 'hero', team: 'ally' });
    const { sprite } = bundle;
    if (bundle.isExternal) {
      pendingPortraits.delete(canvas);
      const scale = Math.min((w * 0.92) / sprite.width, (h * 0.92) / sprite.height);
      const drawW = sprite.width * scale;
      const drawH = sprite.height * scale;
      ctx.drawImage(sprite, (w - drawW) / 2, h - drawH - 4, drawW, drawH);
    } else {
      const extState = externalSprites.get(bundle.spriteKey);
      if (extState && extState.status === 'loading') {
        pendingPortraits.set(canvas, { hero, spriteKey: bundle.spriteKey });
      } else {
        pendingPortraits.delete(canvas);
      }
      const drawH = h * 0.96;
      const drawW = drawH * (sprite.width / sprite.height);
      ctx.drawImage(sprite, (w - drawW) / 2, h - drawH - 2, drawW, drawH);
    }
  }

  // Gold inner frame
  ctx.strokeStyle = 'rgba(226, 184, 88, 0.52)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}
