import { ELEMENTS, HEX_COLS, HEX_ROWS } from '../logic/constants.js';
import {
  canUnitShootAdjacent,
  canUnitUseRanged,
  getActiveUnit,
  getAliveStackCount,
  getReachableForActive,
  getSpellAffectedHexes,
  getUnitAt,
  getUnitHexDistance,
  getUnitHexesAt,
  getUnitOccupiedHexes,
  getUnitRangedMaxRange,
  getUnitReachableHexes,
  getValidAttackTargets,
  getValidMagicHexes,
  getValidMagicTargets,
  getValidRangedTargets,
  getValidSkillTargets,
  isUnitFlying,
} from '../logic/battle.js';
import { computeHexMetrics, hexDistance, getHexLine, getHexNeighbors, hexKey, hexToPixel, inHexBounds } from '../logic/hex.js';
import { SPELL_CATALOG, getAuraColor, getAuraRadius, getHeroActiveAuras, getHeroExplosiveMagicSpec, getHeroUnlockedSpells, getRangedAffectedHexes } from '../perks.js';
import { getUnitVisual } from '../combat.js';
import { isMagicWeapon } from '../state.js';
import { createUnitVisualAdapter } from '../unitVisualAdapter.js';

const backdropCache = new Map();
const defaultVisualAdapter = createUnitVisualAdapter('canvas2d');

export function clearArenaCache() {
  backdropCache.clear();
  defaultVisualAdapter.reset();
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function traceHex(ctx, cx, cy, radius, yScale) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    const px = cx + radius * Math.cos(angle);
    const py = cy + radius * Math.sin(angle) * yScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function getUnitCenterPixel(unit, q, r, m) {
  const hexes = getUnitHexesAt(unit, q, r);
  if (hexes.length <= 1) return hexToPixel(q, r, m);
  let sx = 0;
  let sy = 0;
  for (const h of hexes) {
    const p = hexToPixel(h.q, h.r, m);
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / hexes.length, y: sy / hexes.length };
}

// ---------- Живописные элементы окружения предзапечённого фона ----------

function drawBoulder(ctx, cx, cy, rx, ry, rng) {
  // Ground cast shadow SE
  ctx.fillStyle = 'rgba(10, 12, 8, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.28, cy + ry * 0.44, rx * 1.12, ry * 0.42, 0.12, 0, Math.PI * 2);
  ctx.fill();

  const pts = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const jitter = 0.84 + rng() * 0.26;
    pts.push({
      x: cx + Math.cos(a) * rx * jitter,
      y: cy + Math.sin(a) * ry * jitter,
    });
  }

  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();

  // Base rock tone
  const g = ctx.createLinearGradient(cx - rx * 0.7, cy - ry * 0.8, cx + rx * 0.7, cy + ry * 0.8);
  g.addColorStop(0, '#968f7c');
  g.addColorStop(0.42, '#696456');
  g.addColorStop(0.8, '#413e36');
  g.addColorStop(1, '#292722');
  ctx.fillStyle = g;
  ctx.fill();

  // Hard cel-shaded lit top-left facet
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(198, 188, 158, 0.28)';
  ctx.beginPath();
  ctx.moveTo(cx - rx * 1.1, cy - ry * 1.0);
  ctx.lineTo(cx + rx * 0.22, cy - ry * 0.95);
  ctx.lineTo(cx - rx * 0.08, cy + ry * 0.08);
  ctx.lineTo(cx - rx * 1.1, cy + ry * 0.25);
  ctx.closePath();
  ctx.fill();

  // Shaded SE facet
  ctx.fillStyle = 'rgba(18, 17, 13, 0.36)';
  ctx.beginPath();
  ctx.moveTo(cx + rx * 0.12, cy - ry * 0.35);
  ctx.lineTo(cx + rx * 1.15, cy - ry * 0.1);
  ctx.lineTo(cx + rx * 1.1, cy + ry * 1.1);
  ctx.lineTo(cx - rx * 0.25, cy + ry * 1.1);
  ctx.closePath();
  ctx.fill();

  // Ink fracture line
  ctx.strokeStyle = 'rgba(22, 18, 13, 0.62)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.12, cy - ry * 0.62);
  ctx.lineTo(cx + rx * 0.04, cy - ry * 0.05);
  ctx.lineTo(cx - rx * 0.18, cy + ry * 0.42);
  ctx.stroke();

  // Olive moss cap
  ctx.fillStyle = '#4e6c34';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.22, cy - ry * 0.56, rx * 0.56, ry * 0.26, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(136, 166, 86, 0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.3, cy - ry * 0.64, rx * 0.34, ry * 0.14, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bold charcoal ink outline matching unit sprites
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.strokeStyle = '#1b1712';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawFernCluster(ctx, cx, cy, size, rng) {
  ctx.fillStyle = 'rgba(10, 12, 8, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx + size * 0.08, cy + 2, size * 0.62, size * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const fronds = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < fronds; i++) {
    const angle = -Math.PI + 0.28 + (i / (fronds - 1)) * (Math.PI - 0.56) + (rng() - 0.5) * 0.22;
    const len = size * (0.68 + rng() * 0.42);
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len * 0.62;
    const mx = (cx + ex) * 0.5;
    const my = (cy + ey) * 0.5 - len * 0.26;

    // Dark ink under-stroke
    ctx.strokeStyle = '#161b10';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();

    const g = ctx.createLinearGradient(cx, cy, ex, ey);
    g.addColorStop(0, '#273d1e');
    g.addColorStop(0.55, i % 2 === 0 ? '#48682f' : '#587836');
    g.addColorStop(1, '#8ca052');
    ctx.strokeStyle = g;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
  }
}

function drawTreeTrunkAndRoots(ctx, x, baseY, width, height, side, rng) {
  ctx.fillStyle = 'rgba(10, 12, 8, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x + side * 14, baseY + 10, width * 1.65, width * 0.42, 0.14, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createLinearGradient(x - width / 2, baseY, x + width / 2, baseY);
  g.addColorStop(0, '#6a4d34');
  g.addColorStop(0.35, '#463120');
  g.addColorStop(0.78, '#261a11');
  g.addColorStop(1, '#160f0a');

  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.42, baseY - height);
  ctx.lineTo(x + width * 0.42, baseY - height);
  ctx.bezierCurveTo(x + width * 0.45, baseY - 26, x + width * 0.9, baseY + 6, x + width * 1.4, baseY + 14);
  ctx.quadraticCurveTo(x + width * 0.4, baseY + 6, x + width * 0.15, baseY + 16);
  ctx.quadraticCurveTo(x - width * 0.25, baseY + 6, x - width * 1.2, baseY + 15);
  ctx.bezierCurveTo(x - width * 0.7, baseY, x - width * 0.45, baseY - 28, x - width * 0.42, baseY - height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#17110c';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ink bark grooves
  ctx.strokeStyle = 'rgba(18, 12, 8, 0.65)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    const bx = x - width * 0.3 + (i / 4) * width * 0.6;
    ctx.beginPath();
    ctx.moveTo(bx, baseY - height + 14);
    ctx.quadraticCurveTo(bx + (rng() - 0.5) * 6, baseY - height * 0.45, bx + (rng() - 0.5) * 8, baseY - 6);
    ctx.stroke();
  }

  // Painted overhanging canopy
  const canopyX = x + side * width * 0.65;
  const canopyY = baseY - height + 26;
  for (let i = 0; i < 6; i++) {
    const ox = canopyX + (rng() - 0.35) * 115;
    const oy = canopyY + (rng() - 0.45) * 48;
    const r = 28 + rng() * 26;
    const cg = ctx.createRadialGradient(ox - r * 0.28, oy - r * 0.3, r * 0.1, ox, oy, r);
    cg.addColorStop(0, '#5a7836');
    cg.addColorStop(0.55, '#2e4522');
    cg.addColorStop(1, '#142012');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 22, 14, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

function drawRuinedCastleSilhouette(ctx, cx, horizonY, scale) {
  ctx.save();
  ctx.translate(cx, horizonY);
  ctx.scale(scale, scale);

  const g = ctx.createLinearGradient(0, -108, 0, 8);
  g.addColorStop(0, '#626c67');
  g.addColorStop(0.45, '#46504b');
  g.addColorStop(1, '#2b332d');
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(-124, 6);
  ctx.lineTo(-114, -42);
  ctx.lineTo(-102, -42);
  ctx.lineTo(-102, -56);
  ctx.lineTo(-92, -56);
  ctx.lineTo(-92, -42);
  ctx.lineTo(-82, -42);
  ctx.lineTo(-82, -54);
  ctx.lineTo(-68, -54);
  ctx.lineTo(-68, -40);
  ctx.lineTo(-56, -40);
  ctx.lineTo(-56, -84);
  ctx.lineTo(-48, -94);
  ctx.lineTo(-34, -84);
  ctx.lineTo(-30, -52);
  ctx.lineTo(-14, -52);
  ctx.lineTo(-12, -98);
  ctx.lineTo(-4, -98);
  ctx.lineTo(-4, -90);
  ctx.lineTo(6, -90);
  ctx.lineTo(6, -102);
  ctx.lineTo(18, -94);
  ctx.lineTo(24, -50);
  ctx.lineTo(52, -48);
  ctx.lineTo(58, -72);
  ctx.lineTo(68, -78);
  ctx.lineTo(78, -68);
  ctx.lineTo(84, -34);
  ctx.lineTo(114, -22);
  ctx.lineTo(126, 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(22, 24, 20, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Warm sunlit western edge
  ctx.strokeStyle = 'rgba(232, 204, 148, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-56, -40);
  ctx.lineTo(-56, -84);
  ctx.lineTo(-48, -94);
  ctx.moveTo(-12, -52);
  ctx.lineTo(-12, -98);
  ctx.moveTo(58, -48);
  ctx.lineTo(58, -72);
  ctx.stroke();

  // Horizontal masonry hints
  ctx.strokeStyle = 'rgba(22, 26, 22, 0.38)';
  ctx.lineWidth = 1;
  for (let y = -18; y >= -76; y -= 14) {
    ctx.beginPath();
    ctx.moveTo(-48, y);
    ctx.lineTo(44, y);
    ctx.stroke();
  }

  // Lit torchlight slits & gate arch
  ctx.fillStyle = 'rgba(246, 198, 112, 0.52)';
  ctx.fillRect(-46, -74, 3.5, 9);
  ctx.fillRect(6, -80, 4, 10);
  ctx.fillRect(65, -62, 3, 8);
  ctx.fillStyle = 'rgba(20, 18, 14, 0.72)';
  ctx.beginPath();
  ctx.arc(0, 6, 12, Math.PI, 0);
  ctx.fill();

  ctx.restore();
}

function drawHorizonStoneWall(ctx, rw, pad, horizonY, rng) {
  const wallTop = horizonY - 3;
  const wallBottom = horizonY + 12;

  // Base earth embankment behind hex row 0
  const bankG = ctx.createLinearGradient(0, wallTop, 0, wallBottom + 10);
  bankG.addColorStop(0, '#494235');
  bankG.addColorStop(0.65, '#333a25');
  bankG.addColorStop(1, 'rgba(34, 44, 24, 0)');
  ctx.fillStyle = bankG;
  ctx.fillRect(-pad, wallTop, rw + pad * 2, wallBottom - wallTop + 10);

  // Low weathered mossy stone parapet blocks along horizon edge
  let x = -pad;
  while (x < rw + pad + 24) {
    const bw = 20 + rng() * 24;
    const bh = 8 + rng() * 5;
    const by = wallTop + 1 + (rng() - 0.5) * 1.6;
    const bg = ctx.createLinearGradient(x, by, x, by + bh);
    bg.addColorStop(0, '#857d69');
    bg.addColorStop(0.55, '#595346');
    bg.addColorStop(1, '#312d25');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x, by, bw - 2, bh, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.7)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    if (rng() < 0.45) {
      ctx.fillStyle = 'rgba(84, 114, 52, 0.65)';
      ctx.beginPath();
      ctx.ellipse(x + bw * 0.38, by + 1, bw * 0.28, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    x += bw;
  }
}

function getArenaBackdrop(width, height) {
  const rw = Math.max(320, Math.round(width));
  const rh = Math.max(240, Math.round(height));
  const pad = 16; // bleed margin for camera shake
  const key = `v2:${rw}x${rh}`;
  if (backdropCache.has(key)) return backdropCache.get(key);

  const c = document.createElement('canvas');
  c.width = rw + pad * 2;
  c.height = rh + pad * 2;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(pad, pad);

  const rng = mulberry32(rw * 73856093 ^ rh * 19349663 ^ 0x5f3759df);

  // Anchor horizon STRICTLY to the top edge of hex row 0 so the grid NEVER floats in the sky!
  const m = computeHexMetrics(rw, rh);
  const gridTopY = m.originY - m.hexH * 0.5;
  const gridBottomY = m.originY + (HEX_ROWS - 1) * m.rowStep + m.hexH * 0.5;
  const gridLeft = m.originX - m.hexW * 0.5;
  const gridRight = m.originX + (HEX_COLS - 0.5) * m.hexW;
  const horizonY = Math.max(46, Math.floor(gridTopY - Math.max(10, m.radius * 0.2)));

  // 1) Rich late-afternoon HoMM3 atmospheric sky (strictly above horizonY)
  const sky = ctx.createLinearGradient(0, -pad, 0, horizonY + 10);
  sky.addColorStop(0, '#273440');
  sky.addColorStop(0.38, '#46585c');
  sky.addColorStop(0.76, '#877d62');
  sky.addColorStop(1, '#c9ab74');
  ctx.fillStyle = sky;
  ctx.fillRect(-pad, -pad, rw + pad * 2, horizonY + pad + 12);

  // Warm upper-left sun break matching unit sprite lighting
  const sunGlow = ctx.createRadialGradient(rw * 0.16, horizonY * 0.34, 6, rw * 0.16, horizonY * 0.34, rw * 0.44);
  sunGlow.addColorStop(0, 'rgba(255, 232, 174, 0.48)');
  sunGlow.addColorStop(0.35, 'rgba(232, 194, 124, 0.2)');
  sunGlow.addColorStop(1, 'rgba(232, 194, 124, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(-pad, -pad, rw + pad * 2, horizonY + pad + 18);

  // Layered painterly storm/dusk clouds
  for (let i = 0; i < 9; i++) {
    const cx = rng() * rw;
    const cy = Math.max(12, horizonY * (0.14 + rng() * 0.58));
    const cw = 68 + rng() * 145;
    const ch = 9 + rng() * 16;
    const cg = ctx.createRadialGradient(cx - cw * 0.18, cy - ch * 0.24, 2, cx, cy, cw * 0.62);
    cg.addColorStop(0, 'rgba(248, 232, 192, 0.2)');
    cg.addColorStop(0.55, 'rgba(130, 128, 114, 0.16)');
    cg.addColorStop(1, 'rgba(92, 98, 92, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2) Far misty mountain range
  ctx.fillStyle = '#53615d';
  ctx.beginPath();
  ctx.moveTo(-pad, horizonY + 4);
  for (let x = -pad; x <= rw + pad + 32; x += 28) {
    const peak = Math.abs(Math.sin(x * 0.0052 + 0.6)) * 38 + Math.cos(x * 0.015) * 10;
    ctx.lineTo(x, horizonY - 14 - peak * Math.min(1, horizonY / 115));
  }
  ctx.lineTo(rw + pad + 32, horizonY + 6);
  ctx.closePath();
  ctx.fill();

  // Midground forested hills
  const hillG = ctx.createLinearGradient(0, horizonY - 36, 0, horizonY + 8);
  hillG.addColorStop(0, '#44543d');
  hillG.addColorStop(1, '#2a3726');
  ctx.fillStyle = hillG;
  ctx.beginPath();
  ctx.moveTo(-pad, horizonY + 6);
  for (let x = -pad; x <= rw + pad + 32; x += 26) {
    const hill = Math.sin(x * 0.0085 + 1.2) * 14 + Math.cos(x * 0.021) * 6;
    ctx.lineTo(x, horizonY - 12 + hill);
  }
  ctx.lineTo(rw + pad + 32, horizonY + 8);
  ctx.closePath();
  ctx.fill();

  // Detailed ruined castle sitting squarely on the horizon ridge
  const castleScale = Math.min(1.05, Math.max(0.55, horizonY / 118));
  drawRuinedCastleSilhouette(ctx, rw * 0.62, horizonY - 2, castleScale);

  // Organic broadleaf & pine treeline silhouette
  ctx.fillStyle = '#243120';
  ctx.beginPath();
  ctx.moveTo(-pad, horizonY + 6);
  for (let x = -pad; x <= rw + pad + 18; x += 12) {
    const crown = 8 + Math.sin(x * 0.06) * 5 + rng() * 11;
    ctx.lineTo(x, horizonY - crown * 0.55);
    ctx.arc(x + 6, horizonY - crown * 0.45, 7 + rng() * 4, Math.PI, 0);
  }
  ctx.lineTo(rw + pad + 18, horizonY + 8);
  ctx.closePath();
  ctx.fill();

  // Warm atmospheric valley haze along treeline foot
  const mist = ctx.createLinearGradient(0, horizonY - 18, 0, horizonY + 12);
  mist.addColorStop(0, 'rgba(214, 192, 142, 0.28)');
  mist.addColorStop(1, 'rgba(214, 192, 142, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(-pad, horizonY - 18, rw + pad * 2, 30);

  // 3) Ground clearing base (100% under the hex grid, warm HoMM3 olive-earth palette)
  const ground = ctx.createLinearGradient(0, horizonY, 0, rh + pad);
  ground.addColorStop(0, '#5a6338');
  ground.addColorStop(0.18, '#545d34');
  ground.addColorStop(0.55, '#464d2b');
  ground.addColorStop(1, '#29301b');
  ctx.fillStyle = ground;
  ctx.fillRect(-pad, horizonY, rw + pad * 2, rh - horizonY + pad + 4);

  // Low weathered mossy stone wall separating horizon from playable clearing
  drawHorizonStoneWall(ctx, rw, pad, horizonY, rng);

  // Curved trampled battle lane / dirt road spanning across the hex grid
  const laneMidY = (gridTopY + gridBottomY) * 0.5;
  const laneG = ctx.createLinearGradient(0, laneMidY - m.radius * 3.8, 0, laneMidY + m.radius * 3.8);
  laneG.addColorStop(0, 'rgba(132, 110, 72, 0)');
  laneG.addColorStop(0.32, 'rgba(142, 116, 74, 0.34)');
  laneG.addColorStop(0.52, 'rgba(156, 126, 78, 0.46)');
  laneG.addColorStop(0.75, 'rgba(116, 94, 60, 0.24)');
  laneG.addColorStop(1, 'rgba(84, 72, 46, 0)');
  ctx.fillStyle = laneG;
  ctx.beginPath();
  ctx.ellipse(rw * 0.5, laneMidY + m.radius * 0.2, Math.max(rw * 0.46, (gridRight - gridLeft) * 0.58), Math.max(70, (gridBottomY - gridTopY) * 0.48), -0.015, 0, Math.PI * 2);
  ctx.fill();

  // Soft painterly turf & dirt mottling strictly below horizonY
  for (let i = 0; i < 180; i++) {
    const gx = rng() * (rw + pad * 2) - pad;
    const gy = horizonY + 8 + rng() * Math.max(40, rh - horizonY + pad);
    const grx = 12 + rng() * 44;
    const gry = 5 + rng() * 14;
    const roll = rng();
    ctx.fillStyle =
      roll < 0.36
        ? `rgba(36, 46, 22, ${0.12 + rng() * 0.14})`
        : roll < 0.72
          ? `rgba(128, 102, 62, ${0.09 + rng() * 0.13})`
          : `rgba(122, 134, 68, ${0.08 + rng() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(gx, gy, grx, gry, (rng() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle carved hex-cell ground shading right inside the grid footprint
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let q = 0; q < HEX_COLS; q++) {
      const p = hexToPixel(q, r, m);
      const cellRng = mulberry32((r * 131 + q * 31) ^ 0x9e3779b9);
      traceHex(ctx, p.x, p.y, m.radius * 0.96, m.yScale);
      const v = cellRng();
      ctx.fillStyle =
        v < 0.33
          ? 'rgba(26, 28, 16, 0.08)'
          : v < 0.66
            ? 'rgba(182, 158, 104, 0.05)'
            : 'rgba(116, 132, 64, 0.04)';
      ctx.fill();
    }
  }

  // Crisp soil pebbles & worn grass stalks
  for (let i = 0; i < 420; i++) {
    const sx = rng() * rw;
    const sy = horizonY + 12 + rng() * Math.max(40, rh - horizonY - 12);
    const sr = 0.7 + rng() * 1.9;
    ctx.fillStyle = rng() < 0.55 ? 'rgba(24, 22, 16, 0.3)' : 'rgba(186, 166, 120, 0.22)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr * 1.3, sr * 0.78, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 200; i++) {
    const tx = rng() * rw;
    const ty = horizonY + 12 + rng() * Math.max(40, rh - horizonY - 14);
    const bladeH = 4 + rng() * 6;
    const lean = (rng() - 0.5) * 4;
    ctx.strokeStyle =
      rng() < 0.35
        ? 'rgba(164, 146, 88, 0.36)'
        : rng() < 0.7
          ? 'rgba(98, 126, 58, 0.42)'
          : 'rgba(34, 48, 22, 0.52)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + lean * 0.6, ty - bladeH * 0.6, tx + lean, ty - bladeH);
    ctx.stroke();
  }

  // Subtle dark perimeter frame just outside the hex arena bounds
  const leftMargin = Math.max(0, gridLeft - 10);
  const rightMargin = Math.max(0, rw - (gridRight + 10));

  if (leftMargin > 28) {
    drawBoulder(ctx, leftMargin * 0.48, Math.max(horizonY + 26, laneMidY - m.radius * 2.2), 20, 12, rng);
    drawFernCluster(ctx, leftMargin * 0.62, Math.max(horizonY + 42, laneMidY - m.radius * 1.4), 19, rng);
    drawBoulder(ctx, leftMargin * 0.42, Math.min(rh - 22, laneMidY + m.radius * 2.3), 24, 14, rng);
    drawFernCluster(ctx, leftMargin * 0.64, Math.min(rh - 14, laneMidY + m.radius * 3.0), 22, rng);
  }
  if (rightMargin > 28) {
    drawBoulder(ctx, rw - rightMargin * 0.5, Math.max(horizonY + 28, laneMidY - m.radius * 2.0), 21, 13, rng);
    drawFernCluster(ctx, rw - rightMargin * 0.64, Math.max(horizonY + 44, laneMidY - m.radius * 1.2), 20, rng);
    drawBoulder(ctx, rw - rightMargin * 0.42, Math.min(rh - 22, laneMidY + m.radius * 2.4), 25, 15, rng);
    drawFernCluster(ctx, rw - rightMargin * 0.66, Math.min(rh - 14, laneMidY + m.radius * 3.0), 22, rng);
  }

  // Bottom border foliage framing foreground
  for (const fx of [rw * 0.14, rw * 0.34, rw * 0.66, rw * 0.86]) {
    drawFernCluster(ctx, fx, rh - 4, 18 + rng() * 8, rng);
  }

  // Framing ancient tree trunks at far left and far right
  drawTreeTrunkAndRoots(ctx, -6, Math.min(rh - 18, horizonY + (rh - horizonY) * 0.72), 34, Math.min(rh * 0.62, (rh - horizonY) * 0.82), 1, rng);
  drawTreeTrunkAndRoots(ctx, rw + 6, Math.min(rh - 14, horizonY + (rh - horizonY) * 0.76), 38, Math.min(rh * 0.66, (rh - horizonY) * 0.86), -1, rng);

  // Subtle dark-sepia vignette tying composition together
  const vig = ctx.createRadialGradient(rw * 0.5, laneMidY, rw * 0.28, rw * 0.5, laneMidY, rw * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(14, 14, 10, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(-pad, -pad, rw + pad * 2, rh + pad * 2);

  if (backdropCache.size > 6) backdropCache.clear();
  backdropCache.set(key, c);
  return c;
}

// ---------- Проход 4: компактные полоски HP и значки эффектов с разведением по Y ----------

function drawUnitHudOverlay(ctx, items, radius, canvasHeight) {
  const placed = [];
  // Sort left-to-right then top-to-bottom for deterministic stacking
  const sorted = [...items].sort((a, b) => a.footY - b.footY || a.x - b.x);

  for (const item of sorted) {
    const { unit, x, footY } = item;
    const isWide = (unit.width || 1) >= 2;
    const barW = Math.max(36, Math.min(isWide ? 78 : 58, radius * (isWide ? 1.7 : 1.18)));
    const barH = 5;
    const isStacked = (unit.unitKind === 'support' || unit.isStack) && unit.unitHp > 0;
    const stackNum = isStacked ? getAliveStackCount(unit) : 0;
    const hpLabel = stackNum > 0 ? `×${stackNum} · ${unit.hp}/${unit.maxHp}` : `${unit.hp}/${unit.maxHp}`;
    ctx.font = 'bold 9.5px system-ui, sans-serif';
    const labelW = ctx.measureText(hpLabel).width + 8;
    const boxW = Math.max(barW + 4, labelW + 2);
    const boxH = 22;

    let barY = Math.min(Math.round(canvasHeight - boxH - 4), Math.round(footY + 6));
    const left = x - boxW / 2;
    const right = x + boxW / 2;

    // Gentle vertical offset if colliding with a neighboring unit's HUD box
    for (let attempt = 0; attempt < 4; attempt++) {
      const top = barY - 2;
      const bottom = barY + boxH;
      const hits = placed.some(
        (p) => !(right < p.left - 2 || left > p.right + 2 || bottom < p.top - 1 || top > p.bottom + 1)
      );
      if (!hits) break;
      barY = barY + boxH + 16 < canvasHeight ? barY + 16 : Math.max(8, barY - 16);
    }

    placed.push({ left, right, top: barY - 2, bottom: barY + boxH });

    const barX = Math.round(x - barW / 2);
    const hpPct = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    const hasMp = (unit.maxMp || 0) > 0;
    const mpH = hasMp ? 3.5 : 0;

    // Subtle dark backing & thin bronze border
    ctx.fillStyle = 'rgba(12, 14, 11, 0.86)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + (hasMp ? mpH + 2 : 0) + 2);
    ctx.strokeStyle = 'rgba(218, 194, 138, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(barX - 1.5, barY - 1.5, barW + 3, barH + (hasMp ? mpH + 2 : 0) + 3);

    const fillG = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    if (unit.team === 'ally') {
      if (hpPct > 0.35) {
        fillG.addColorStop(0, '#72e39a');
        fillG.addColorStop(1, '#31874f');
      } else {
        fillG.addColorStop(0, '#f5c062');
        fillG.addColorStop(1, '#a66b1e');
      }
    } else {
      fillG.addColorStop(0, '#f07167');
      fillG.addColorStop(1, '#9c2d26');
    }
    ctx.fillStyle = fillG;
    ctx.fillRect(barX, barY, Math.round(barW * hpPct), barH);

    // Синяя полоска MP прямо под полоской HP
    if (hasMp) {
      const mpPct = Math.max(0, Math.min(1, (unit.mp || 0) / unit.maxMp));
      const mpY = barY + barH + 1.5;
      ctx.fillStyle = 'rgba(24, 38, 56, 0.9)';
      ctx.fillRect(barX, mpY, barW, mpH);
      const mpG = ctx.createLinearGradient(barX, mpY, barX, mpY + mpH);
      mpG.addColorStop(0, '#85c4ff');
      mpG.addColorStop(1, '#3674b8');
      ctx.fillStyle = mpG;
      ctx.fillRect(barX, mpY, Math.round(barW * mpPct), mpH);
    }

    // Compact numeric HP pill below bar
    const textY = barY + barH + (hasMp ? mpH + 4 : 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12, 15, 11, 0.82)';
    ctx.beginPath();
    ctx.roundRect(Math.round(x - labelW / 2), textY, Math.round(labelW), 12.5, 2.5);
    ctx.fill();
    ctx.fillStyle = unit.team === 'ally' ? '#edf7f0' : '#fceae8';
    ctx.fillText(hpLabel, x, textY + 9.5);

    // Compact status badges right of bar (avoids covering sprite body!)
    const badges = [];
    if (unit.buffs.some((b) => b.taunt)) badges.push({ label: 'Щ', color: '#f5ce66' });
    if (unit.buffs.some((b) => b.atkPct > 0)) badges.push({ label: '↑', color: '#7cc2ff' });
    if (unit.buffs.some((b) => b.spdFlat > 0)) badges.push({ label: '»', color: '#7ef0a6' });
    if (unit.defending) badges.push({ label: 'О', color: '#dfd6b2' });
    if (unit.debuffs.length > 0) badges.push({ label: '↓', color: '#d896ff' });

    if (badges.length > 0) {
      const bSize = 11.5;
      const totalBW = badges.length * (bSize + 1.5) - 1.5;
      const bxStart = Math.round(x - totalBW / 2);
      const by = barY - 13.5;
      badges.forEach((b, i) => {
        const bx = bxStart + i * (bSize + 1.5);
        ctx.fillStyle = 'rgba(14, 17, 13, 0.88)';
        ctx.fillRect(bx, by, bSize, bSize);
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, bSize - 1, bSize - 1);
        ctx.fillStyle = b.color;
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.fillText(b.label, bx + bSize / 2, by + 9);
      });
    }
  }
}

// ---------- Боевые VFX (сортируются по Y в Проходе 3) ----------

function resolveCasterOrigin(battle, anim, m, spriteDrawSize, casterId, fallbackPos, fallbackYOffset, adapter) {
  if (battle && casterId && spriteDrawSize) {
    const caster = battle.units.find((u) => u.id === casterId);
    if (caster) {
      const cVis = getUnitVisual(anim, caster);
      const cBase = hexToPixel(cVis.q ?? caster.q, cVis.r ?? caster.r, m);
      const cFootY = cBase.y + m.radius * 0.26;
      const cFacing = cVis.facing ?? (caster.team === 'enemy' ? -1 : 1);
      const origin = adapter.getOriginOffset(caster, spriteDrawSize, cFacing);
      return {
        x: cBase.x + origin.dx,
        y: cFootY + origin.dy,
      };
    }
  }
  return { x: fallbackPos.x, y: fallbackPos.y - fallbackYOffset };
}

function collectEffectDrawables(anim, m, battle = null, spriteDrawSize = 0, adapter = defaultVisualAdapter) {
  const out = [];
  for (const ef of anim.effects) {
    if (ef.age < 0) continue;
    const p = Math.min(1, ef.age / ef.duration);

    if (ef.type === 'projectile') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const b = hexToPixel(ef.to.q, ef.to.r, m);
      const startPt = resolveCasterOrigin(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.42, adapter);
      const endY = b.y - m.radius * 0.36;
      const arcH = ef.arrow ? 18 : 12;
      const px = startPt.x + (b.x - startPt.x) * p;
      const py = startPt.y + (endY - startPt.y) * p - Math.sin(p * Math.PI) * arcH;
      const angle = Math.atan2(endY - startPt.y - Math.cos(p * Math.PI) * Math.PI * arcH, b.x - startPt.x);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.46,
        draw: (ctx) => {
          ctx.save();
          if (ef.arrow) {
            ctx.strokeStyle = ef.isSkill ? 'rgba(255, 224, 120, 0.72)' : 'rgba(242, 232, 200, 0.56)';
            ctx.lineWidth = ef.isSkill ? 3.8 : 2.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(px - Math.cos(angle) * 36, py - Math.sin(angle) * 36);
            ctx.lineTo(px, py);
            ctx.stroke();

            ctx.translate(px, py);
            ctx.rotate(angle);
            ctx.strokeStyle = ef.isSkill ? '#ffe078' : '#7a5230';
            ctx.lineWidth = ef.isSkill ? 3 : 2.4;
            ctx.beginPath();
            ctx.moveTo(-20, 0);
            ctx.lineTo(12, 0);
            ctx.stroke();

            ctx.fillStyle = ef.isSkill ? '#fff6bd' : '#e4eaed';
            ctx.beginPath();
            ctx.moveTo(18, 0);
            ctx.lineTo(9, -4);
            ctx.lineTo(11, 0);
            ctx.lineTo(9, 4);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = ef.isSkill ? '#f29f38' : '#c95c48';
            ctx.beginPath();
            ctx.moveTo(-20, 0);
            ctx.lineTo(-15, -4.5);
            ctx.lineTo(-11, 0);
            ctx.lineTo(-15, 4.5);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.strokeStyle = ef.color;
            ctx.globalAlpha = 0.74;
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(px - (b.x - startPt.x) * 0.16, py - (endY - startPt.y) * 0.16);
            ctx.lineTo(px, py);
            ctx.stroke();
            ctx.globalAlpha = 1;
            const glow = ctx.createRadialGradient(px, py, 1, px, py, 13);
            glow.addColorStop(0, '#ffffff');
            glow.addColorStop(0.45, ef.color);
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(px, py, 13, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        },
      });
    } else if (ef.type === 'beam') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const startPt = resolveCasterOrigin(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.24, adapter);
      const last = ef.hexes[ef.hexes.length - 1] || ef.from;
      const b = hexToPixel(last.q, last.r, m);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.42,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = Math.sin((1 - p) * Math.PI);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 7 * (1 - p * 0.45);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(startPt.x, startPt.y);
          ctx.lineTo(b.x, b.y - m.radius * 0.24);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.stroke();
          ctx.restore();
        },
      });
    } else if (ef.type === 'splash') {
      const pos = hexToPixel(ef.q, ef.r, m);
      const radScale = ef.radius ? ef.radius * 1.55 + 0.6 : 1;
      out.push({
        sortY: pos.y + m.radius * 0.2,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = 1 - p;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = ef.radius ? 4.2 : 3.5;
          ctx.beginPath();
          ctx.ellipse(
            pos.x,
            pos.y,
            m.radius * radScale * (0.45 + p * 0.95),
            m.radius * radScale * (0.34 + p * 0.72) * m.yScale,
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = (1 - p) * (ef.radius ? 0.24 : 0.2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'tether') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const startPt = resolveCasterOrigin(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.25, adapter);
      const b = hexToPixel(ef.to.q, ef.to.r, m);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.34,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(startPt.x, startPt.y);
          ctx.quadraticCurveTo(
            (startPt.x + b.x) / 2,
            Math.min(startPt.y, b.y - m.radius * 0.25) - m.radius * 0.65,
            b.x,
            b.y - m.radius * 0.25
          );
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        },
      });
    } else if (ef.type === 'xpSpark') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const b = hexToPixel(ef.to.q, ef.to.r, m);
      const mx = (a.x + b.x) / 2;
      const my = Math.min(a.y, b.y) - m.radius * 1.05;
      const inv = 1 - p;
      const sx = inv * inv * a.x + 2 * inv * p * mx + p * p * b.x;
      const sy = inv * inv * (a.y - m.radius * 0.25) + 2 * inv * p * my + p * p * (b.y - m.radius * 0.25);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.5,
        draw: (ctx) => {
          ctx.save();
          const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 10);
          g.addColorStop(0, '#fff9d6');
          g.addColorStop(0.45, '#ffd966');
          g.addColorStop(1, 'rgba(255, 210, 90, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    }
  }
  return out;
}

function drawBattleObstacle(ctx, cx, cy, r, yScale, kind, isBlockedCover = false) {
  ctx.save();
  // Тень на земле
  ctx.fillStyle = 'rgba(10, 12, 8, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.14, cy + r * 0.14, r * 0.68, r * 0.28 * yScale, 0.08, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'log') {
    ctx.translate(cx, cy - r * 0.02);
    ctx.rotate(-0.14);
    const w = r * 1.12;
    const h = r * 0.34;
    const g = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
    g.addColorStop(0, '#8d6c47');
    g.addColorStop(0.5, '#594028');
    g.addColorStop(1, '#2b1e12');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.42);
    ctx.fill();
    ctx.strokeStyle = '#1b130c';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Борозды коры
    ctx.strokeStyle = 'rgba(22, 14, 8, 0.58)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.12);
    ctx.lineTo(w * 0.2, -h * 0.06);
    ctx.moveTo(-w * 0.28, h * 0.16);
    ctx.lineTo(w * 0.26, h * 0.22);
    ctx.stroke();
    // Спил бревна
    ctx.fillStyle = '#ad8c62';
    ctx.beginPath();
    ctx.ellipse(w * 0.47, 0, h * 0.25, h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1b130c';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(66, 44, 24, 0.6)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(w * 0.47, 0, h * 0.12, h * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Мох сверху
    ctx.fillStyle = '#536e34';
    ctx.beginPath();
    ctx.ellipse(-w * 0.14, -h * 0.34, w * 0.26, h * 0.2, -0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ruin') {
    const baseY = cy + r * 0.1;
    const w = r * 0.66;
    const h = r * 0.82;
    const g = ctx.createLinearGradient(cx - w * 0.5, baseY - h, cx + w * 0.5, baseY);
    g.addColorStop(0, '#9d9580');
    g.addColorStop(0.55, '#6a6556');
    g.addColorStop(1, '#39362e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.52, baseY);
    ctx.lineTo(cx - w * 0.44, baseY - h * 0.82);
    ctx.lineTo(cx - w * 0.16, baseY - h);
    ctx.lineTo(cx + w * 0.26, baseY - h * 0.74);
    ctx.lineTo(cx + w * 0.48, baseY - h * 0.62);
    ctx.lineTo(cx + w * 0.54, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1b1712';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(22, 18, 13, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.08, baseY - h * 0.85);
    ctx.lineTo(cx + w * 0.04, baseY - h * 0.44);
    ctx.lineTo(cx - w * 0.12, baseY - h * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#536e34';
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.22, baseY - h * 0.82, w * 0.24, h * 0.12, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Камень-валун с гранёной цел-светотенью и чернильным контуром
    const boulderPath = () => {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.56, cy + r * 0.08);
      ctx.lineTo(cx - r * 0.46, cy - r * 0.28);
      ctx.lineTo(cx - r * 0.12, cy - r * 0.46);
      ctx.lineTo(cx + r * 0.28, cy - r * 0.34);
      ctx.lineTo(cx + r * 0.56, cy - r * 0.04);
      ctx.lineTo(cx + r * 0.46, cy + r * 0.16);
      ctx.lineTo(cx - r * 0.16, cy + r * 0.2);
      ctx.closePath();
    };
    boulderPath();
    const g = ctx.createLinearGradient(cx - r * 0.4, cy - r * 0.45, cx + r * 0.45, cy + r * 0.2);
    g.addColorStop(0, '#968f7c');
    g.addColorStop(0.48, '#666153');
    g.addColorStop(1, '#36332c');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    ctx.clip();
    // Светлая грань слева сверху
    ctx.fillStyle = 'rgba(218, 206, 174, 0.26)';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.6, cy - r * 0.5);
    ctx.lineTo(cx + r * 0.12, cy - r * 0.5);
    ctx.lineTo(cx - r * 0.04, cy - r * 0.02);
    ctx.lineTo(cx - r * 0.6, cy + r * 0.12);
    ctx.closePath();
    ctx.fill();
    // Мох сверху
    ctx.fillStyle = '#4e6c34';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.16, cy - r * 0.36, r * 0.28, r * 0.11, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // Трещина
    ctx.strokeStyle = 'rgba(22, 18, 13, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.02, cy - r * 0.38);
    ctx.lineTo(cx + r * 0.12, cy - r * 0.08);
    ctx.lineTo(cx - r * 0.02, cy + r * 0.14);
    ctx.stroke();
    ctx.restore();

    boulderPath();
    ctx.strokeStyle = '#1b1712';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (isBlockedCover) {
    ctx.restore();
    ctx.save();
    traceHex(ctx, cx, cy, r * 0.92, yScale);
    ctx.strokeStyle = 'rgba(255, 138, 72, 0.95)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  ctx.restore();
}

// =====================================================================
//  ОСНОВНОЙ РЕНДЕР БОЕВОЙ СЦЕНЫ (СТАТИЧНЫЕ СПРАЙТЫ ЧЕРЕЗ UnitVisualAdapter)
// =====================================================================
export function renderBattleCanvas(
  ctx,
  width,
  height,
  battle,
  animator,
  _timeSec,
  locked = false,
  visualAdapter = defaultVisualAdapter,
  viewOptions = {}
) {
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const timeSec = Number.isFinite(_timeSec) ? _timeSec : animator?.nowSec || 0;
  const showGrid = viewOptions?.showGrid !== false;
  const showMoveOnHover = viewOptions?.showMoveOnHover !== false;

  const adapter = visualAdapter || defaultVisualAdapter;
  const m = computeHexMetrics(width, height);
  const active = getActiveUnit(battle);
  const isPlayerTurn = Boolean(active && !battle.finished && !locked && (battle.hotseat || active.team === 'ally'));
  const stance = battle.attackStance || 'melee';

  const reachable = isPlayerTurn && battle.modeAction === 'move_attack' ? getReachableForActive(battle) : new Map();
  const attackIds = new Set(
    isPlayerTurn && battle.modeAction === 'move_attack' ? getValidAttackTargets(battle, active, stance).map((u) => u.id) : []
  );
  const skillIds = new Set(
    isPlayerTurn && battle.modeAction === 'skill' ? getValidSkillTargets(battle, active).map((u) => u.id) : []
  );
  const rangedIds = new Set(
    isPlayerTurn && battle.modeAction === 'ranged' ? getValidRangedTargets(battle, active).map((u) => u.id) : []
  );
  const magicIds = new Set(
    isPlayerTurn && battle.modeAction === 'magic' ? getValidMagicTargets(battle, active).map((u) => u.id) : []
  );
  const activeSpell =
    isPlayerTurn && battle.modeAction === 'magic' && active
      ? getHeroUnlockedSpells(active).find((s) => s.id === battle.activeSpellId) || SPELL_CATALOG[battle.activeSpellId] || null
      : null;
  const magicAoePreviewSet = new Set();
  const magicSummonHexSet = new Set();
  const magicColor = activeSpell ? (ELEMENTS[activeSpell.element]?.color || activeSpell.color || '#c480f0') : '#c480f0';
  if (isPlayerTurn && battle.modeAction === 'magic' && activeSpell) {
    if (activeSpell.mode === 'elemental_aoe' && battle.hoverHex) {
      for (const hx of getSpellAffectedHexes(battle.hoverHex, activeSpell.areaRadius || 1)) {
        magicAoePreviewSet.add(hexKey(hx.q, hx.r));
      }
    } else if ((activeSpell.mode === 'def_flat_buff' || activeSpell.mode === 'def_pct_buff') && battle.hoverHex) {
      if (activeSpell.isGlobalAllies || activeSpell.target === 'all_allies') {
        for (const u of battle.units) {
          if (u.alive && u.team === active.team) {
            for (const hx of getUnitOccupiedHexes(u)) magicAoePreviewSet.add(hexKey(hx.q, hx.r));
          }
        }
      } else if ((activeSpell.areaRadius || 0) > 0) {
        const hoverUnit = getUnitAt(battle, battle.hoverHex.q, battle.hoverHex.r);
        if (hoverUnit && hoverUnit.alive && hoverUnit.team === active.team) {
          for (const hx of getSpellAffectedHexes(battle.hoverHex, activeSpell.areaRadius)) {
            magicAoePreviewSet.add(hexKey(hx.q, hx.r));
          }
        }
      }
    } else if (activeSpell.mode === 'summon') {
      for (const hx of getValidMagicHexes(battle, active, activeSpell.id)) {
        magicSummonHexSet.add(hexKey(hx.q, hx.r));
      }
    }
  }

  // Предпросмотр дальности при наведении на переключатель «Ближняя / Дальняя»
  const previewStance = isPlayerTurn ? battle.hoverStancePreview || null : null;
  const previewMeleeReach = new Set();
  const previewMeleeStrike = new Set();
  const previewRangedRange = new Set();
  const previewTargetIds = new Set();
  if (previewStance === 'melee' && active) {
    const reachMap = getUnitReachableHexes(battle, active);
    for (const k of reachMap.keys()) previewMeleeReach.add(k);
    const seedHexes = [...getUnitOccupiedHexes(active)];
    for (const k of reachMap.keys()) {
      const [qStr, rStr] = k.split(',');
      for (const h of getUnitHexesAt(active, Number(qStr), Number(rStr))) {
        previewMeleeReach.add(hexKey(h.q, h.r));
        seedHexes.push(h);
      }
    }
    for (const h of seedHexes) {
      for (const n of getHexNeighbors(h.q, h.r)) {
        if (inHexBounds(n.q, n.r)) previewMeleeStrike.add(hexKey(n.q, n.r));
      }
    }
    for (const t of getValidAttackTargets(battle, active, 'melee')) {
      previewTargetIds.add(t.id);
    }
  } else if (previewStance === 'ranged' && active && canUnitUseRanged(active)) {
    const maxR = getUnitRangedMaxRange(active);
    const allowAdj = canUnitShootAdjacent(active);
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let q = 0; q < HEX_COLS; q++) {
        const dist = getUnitHexDistance(active, { q, r });
        if (dist <= maxR && (dist > 1 || allowAdj)) {
          previewRangedRange.add(hexKey(q, r));
        }
      }
    }
    for (const t of getValidAttackTargets(battle, active, 'ranged')) {
      previewTargetIds.add(t.id);
    }
  }

  // Дальность перемещения любого наведённого бойца (включая врагов!)
  let hoveredMoveMap = new Map();
  let hoveredMoveUnit = null;
  if (showMoveOnHover && battle.hoverHex) {
    const hu = getUnitAt(battle, battle.hoverHex.q, battle.hoverHex.r);
    if (hu && (!active || hu.id !== active.id || !isPlayerTurn)) {
      hoveredMoveUnit = hu;
      hoveredMoveMap = getUnitReachableHexes(battle, hu);
    }
  }

  const obstacles = Array.isArray(battle.obstacles) ? battle.obstacles : [];
  const obstacleSet = new Set(obstacles.map((o) => hexKey(o.q, o.r)));
  const coverObstacleKeys = new Set();
  let rangedLineTarget = null;

  const rangedPreviewSet = new Set();
  if (isPlayerTurn && battle.hoverHex) {
    if (battle.modeAction === 'ranged') {
      const hoveredEnemy = getUnitAt(battle, battle.hoverHex.q, battle.hoverHex.r);
      if (hoveredEnemy && rangedIds.has(hoveredEnemy.id)) {
        rangedLineTarget = hoveredEnemy;
        const rMode = battle.activeRangedMode || active.perks?.ranged?.mode || 'line';
        const rRank = active.perks?.rangedSkills?.[rMode] || active.perks?.ranged?.rank || 1;
        for (const hx of getRangedAffectedHexes(active, hoveredEnemy, { id: rMode, mode: rMode, rank: rRank })) {
          rangedPreviewSet.add(hexKey(hx.q, hx.r));
        }
      }
    } else if (battle.modeAction === 'move_attack' && stance === 'ranged') {
      const hoveredEnemy = getUnitAt(battle, battle.hoverHex.q, battle.hoverHex.r);
      if (hoveredEnemy && attackIds.has(hoveredEnemy.id)) {
        rangedLineTarget = hoveredEnemy;
        if (active && isMagicWeapon(active.mainHand?.weaponType)) {
          const expSpec = getHeroExplosiveMagicSpec(active);
          if (expSpec && expSpec.maxRadius > 0) {
            for (const hx of getSpellAffectedHexes({ q: hoveredEnemy.q, r: hoveredEnemy.r }, expSpec.maxRadius)) {
              rangedPreviewSet.add(hexKey(hx.q, hx.r));
            }
          }
        }
      }
    }
  }

  if (rangedLineTarget && active) {
    for (const h of getHexLine(active, rangedLineTarget)) {
      const k = hexKey(h.q, h.r);
      if (obstacleSet.has(k)) coverObstacleKeys.add(k);
    }
  }

  // HoMM3: выбранный гекс подхода для ближнего удара с разбега
  const hoverApproach =
    isPlayerTurn && battle.modeAction === 'move_attack' && stance === 'melee' && battle.hoverApproach
      ? battle.hoverApproach
      : null;
  const hoverApproachKeys = new Set(
    hoverApproach && active
      ? getUnitHexesAt(active, hoverApproach.q, hoverApproach.r).map((h) => hexKey(h.q, h.r))
      : []
  );
  const hoverApproachTarget = hoverApproach
    ? battle.units.find((u) => u.alive && u.id === hoverApproach.targetId) || null
    : null;

  // ---------------- ПРОХОД 1: Фон, текстура земли, сетка гексов и кольца аур ----------------
  const backdrop = getArenaBackdrop(width, height);
  ctx.drawImage(backdrop, -16, -16);

  const activeOccupiedKeys = new Set(
    active && !locked ? getUnitOccupiedHexes(active).map((h) => hexKey(h.q, h.r)) : []
  );

  const siege = battle.siege || null;
  const siegeMoatKeys = new Set((siege?.moat || []).map((hm) => hexKey(hm.q, hm.r)));

  // Subtle bronze/olive hex grid (lets procedural painted earth show through!)
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let q = 0; q < HEX_COLS; q++) {
      const { x, y } = hexToPixel(q, r, m);
      const key = hexKey(q, r);
      const isHover = battle.hoverHex && battle.hoverHex.q === q && battle.hoverHex.r === r;
      const isActiveHex = activeOccupiedKeys.has(key);

      traceHex(ctx, x, y, m.radius * 0.97, m.yScale);

      // Extremely faint alternating warmth when grid is enabled
      if (showGrid) {
        ctx.fillStyle = (q + r) % 2 === 0 ? 'rgba(220, 200, 148, 0.035)' : 'rgba(22, 28, 16, 0.045)';
        ctx.fill();
      }

      // Ров перед стенами замка в стиле HoMM3 (с каменными берегами и подъёмным мостом у ворот)
      if (siegeMoatKeys.has(key)) {
        const isGateMoat = siege && r === siege.gateRow;
        const gateWall = isGateMoat ? (siege.walls || []).find((ww) => ww.isGate) : null;
        const bridgeIntact = Boolean(gateWall && !gateWall.destroyed);
        const wave = 0.5 + 0.5 * Math.sin(timeSec * 2.4 + r * 0.9);
        ctx.save();
        // Каменная отсыпка берега рва
        ctx.fillStyle = 'rgba(28, 30, 26, 0.72)';
        ctx.fill();
        ctx.fillStyle = `rgba(18, 72, 108, ${(0.82 + wave * 0.1).toFixed(3)})`;
        traceHex(ctx, x, y, m.radius * 0.91, m.yScale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(130, 212, 240, 0.44)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // Блики воды и глубина
        ctx.strokeStyle = 'rgba(195, 240, 255, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x - m.radius * 0.38, y - m.radius * 0.14 + Math.sin(timeSec * 2 + r) * 1.6);
        ctx.lineTo(x + m.radius * 0.25, y - m.radius * 0.14 + Math.sin(timeSec * 2 + r) * 1.6);
        ctx.moveTo(x - m.radius * 0.22, y + m.radius * 0.15 + Math.cos(timeSec * 1.8 + r) * 1.4);
        ctx.lineTo(x + m.radius * 0.36, y + m.radius * 0.15 + Math.cos(timeSec * 1.8 + r) * 1.4);
        ctx.stroke();
        // Деревянный мост через ров напротив ворот
        if (isGateMoat) {
          const isDefRight = siege.defenderTeam === 'enemy';
          const bx = x - m.radius * 0.76;
          const bw = m.radius * 1.52;
          const by = y - m.radius * 0.3 * m.yScale;
          const bh = m.radius * 0.6 * m.yScale;
          ctx.fillStyle = bridgeIntact ? '#5b3c24' : '#3d2a1b';
          ctx.strokeStyle = '#21160d';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 3);
          ctx.fill();
          ctx.stroke();
          // Доски настила
          ctx.strokeStyle = 'rgba(28, 18, 10, 0.55)';
          ctx.lineWidth = 1;
          for (let px = bx + 6; px < bx + bw - 3; px += 7) {
            ctx.beginPath();
            ctx.moveTo(px, by + 2);
            ctx.lineTo(px, by + bh - 2);
            ctx.stroke();
          }
          // Железные цепи по краям моста
          ctx.strokeStyle = '#9aa4ad';
          ctx.lineWidth = 1.6;
          const anchorX = isDefRight ? bx + bw : bx;
          const farX = isDefRight ? bx + 5 : bx + bw - 5;
          ctx.beginPath();
          ctx.moveTo(anchorX, by - 8);
          ctx.lineTo(farX, by + 2);
          ctx.moveTo(anchorX, by + bh - 12);
          ctx.lineTo(farX, by + bh - 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Passive hero aura hex tint
      for (const au of battle.units) {
        if (!au.alive || au.auraSuspended) continue;
        const auras = getHeroActiveAuras(au);
        for (const aura of auras) {
          const rad = getAuraRadius(aura);
          if (getUnitHexDistance(au, { q, r }) <= rad) {
            ctx.save();
            ctx.globalAlpha = 0.12;
            ctx.fillStyle = getAuraColor(aura);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Дальность хода юнита под курсором
      if (hoveredMoveUnit && hoveredMoveMap.has(key)) {
        ctx.fillStyle =
          hoveredMoveUnit.team === 'ally' ? 'rgba(116, 178, 250, 0.18)' : 'rgba(245, 162, 82, 0.2)';
        ctx.fill();
      }

      if (reachable.has(key)) {
        const activeFlies = active && isUnitFlying(active);
        ctx.fillStyle = activeFlies
          ? (isHover ? 'rgba(122, 224, 255, 0.36)' : 'rgba(104, 208, 252, 0.18)')
          : (isHover ? 'rgba(130, 238, 162, 0.34)' : 'rgba(118, 224, 152, 0.16)');
        ctx.fill();
      }

      if (hoverApproachKeys.has(key)) {
        ctx.fillStyle = 'rgba(248, 212, 92, 0.42)';
        ctx.fill();
      }

      if (rangedPreviewSet.has(key)) {
        ctx.fillStyle = 'rgba(255, 168, 72, 0.34)';
        ctx.fill();
      }

      if (magicAoePreviewSet.has(key)) {
        ctx.fillStyle = `${magicColor}44`;
        ctx.fill();
      } else if (magicSummonHexSet.has(key)) {
        ctx.fillStyle = isHover ? `${magicColor}55` : `${magicColor}1e`;
        ctx.fill();
      }

      if (previewStance === 'melee') {
        if (previewMeleeReach.has(key)) {
          ctx.fillStyle = 'rgba(248, 206, 98, 0.24)';
          ctx.fill();
        } else if (previewMeleeStrike.has(key)) {
          ctx.fillStyle = 'rgba(235, 114, 78, 0.2)';
          ctx.fill();
        }
      } else if (previewStance === 'ranged' && previewRangedRange.has(key)) {
        ctx.fillStyle = 'rgba(104, 186, 250, 0.14)';
        ctx.fill();
      }

      if (isActiveHex) {
        ctx.fillStyle = 'rgba(248, 208, 102, 0.22)';
        ctx.fill();
      }

      // Контуры гексов (учитываем переключатель сетки)
      if (hoverApproachKeys.has(key)) {
        ctx.strokeStyle = 'rgba(255, 236, 146, 0.98)';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else if (magicAoePreviewSet.has(key)) {
        ctx.strokeStyle = magicColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (magicSummonHexSet.has(key) && isHover) {
        ctx.strokeStyle = magicColor;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (rangedPreviewSet.has(key)) {
        ctx.strokeStyle = 'rgba(255, 224, 128, 0.95)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (previewStance === 'melee' && (previewMeleeReach.has(key) || previewMeleeStrike.has(key))) {
        ctx.strokeStyle = previewMeleeReach.has(key)
          ? 'rgba(248, 212, 102, 0.56)'
          : 'rgba(245, 126, 86, 0.52)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (previewStance === 'ranged' && previewRangedRange.has(key)) {
        ctx.strokeStyle = 'rgba(116, 198, 255, 0.36)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (isActiveHex) {
        ctx.strokeStyle = 'rgba(248, 214, 114, 0.88)';
        ctx.lineWidth = 2.1;
        ctx.stroke();
      } else if (isHover) {
        ctx.strokeStyle = 'rgba(252, 228, 146, 0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (reachable.has(key)) {
        ctx.strokeStyle = active && isUnitFlying(active)
          ? 'rgba(148, 230, 255, 0.62)'
          : 'rgba(138, 232, 168, 0.48)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      } else if (hoveredMoveUnit && hoveredMoveMap.has(key)) {
        ctx.strokeStyle =
          hoveredMoveUnit.team === 'ally' ? 'rgba(128, 192, 255, 0.5)' : 'rgba(248, 174, 96, 0.56)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (showGrid) {
        ctx.strokeStyle = 'rgba(24, 20, 14, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(186, 162, 108, 0.24)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }
  }

  // Highlight valid attack / ranged / skill / magic target hexes
  for (const u of battle.units) {
    if (!u.alive) continue;
    const isAtk = attackIds.has(u.id) || rangedIds.has(u.id) || previewTargetIds.has(u.id);
    const isSkill = skillIds.has(u.id) || magicIds.has(u.id);
    if (!isAtk && !isSkill) continue;

    const occ = getUnitOccupiedHexes(u);
    const isHover = battle.hoverHex && occ.some((h) => h.q === battle.hoverHex.q && h.r === battle.hoverHex.r);
    for (const h of occ) {
      const { x, y } = hexToPixel(h.q, h.r, m);
      traceHex(ctx, x, y, m.radius * 0.95, m.yScale);
      if (isAtk) {
        ctx.fillStyle = previewTargetIds.has(u.id)
          ? 'rgba(242, 92, 74, 0.36)'
          : isHover ? 'rgba(232, 82, 74, 0.42)' : 'rgba(218, 76, 68, 0.22)';
        ctx.fill();
        ctx.strokeStyle = previewTargetIds.has(u.id)
          ? '#ffd9a0'
          : isHover ? '#fff0d6' : 'rgba(255, 118, 108, 0.88)';
      } else {
        const resistHeal = Boolean(activeSpell?.element && Number(u.resists?.[activeSpell.element] ?? 0) > 100);
        const beneficial = resistHeal || (activeSpell?.mode !== 'elemental_ray' && activeSpell?.mode !== 'elemental_aoe' && u.team === 'ally');
        ctx.fillStyle = beneficial
          ? isHover ? 'rgba(98, 226, 150, 0.42)' : 'rgba(96, 214, 145, 0.22)'
          : isHover ? 'rgba(212, 134, 255, 0.44)' : 'rgba(196, 122, 242, 0.24)';
        ctx.fill();
        ctx.strokeStyle = beneficial ? '#9ff5be' : '#e6bdff';
      }
      ctx.lineWidth = isHover || previewTargetIds.has(u.id) ? 2.8 : 2;
      ctx.stroke();
    }
  }

  // Passive aura radius rings + subtle buff/debuff floor ellipses
  const aliveUnits = battle.units.filter((u) => u.alive);
  for (const u of aliveUnits) {
    const vis = getUnitVisual(animator, u);
    const { x, y } = getUnitCenterPixel(u, vis.q ?? u.q, vis.r ?? u.r, m);
    const isWide = (u.width || 1) >= 2;
    const wideRxMult = isWide ? 1.55 : 1;
    const footY = y + m.radius * 0.26;

    const traceAuraRing = (rad, idx) => {
      const rx = m.radius * (rad * 1.72 + 0.55 + idx * 0.1);
      const ry = rx * m.yScale * 0.88;
      ctx.beginPath();
      if (isWide) {
        const hexes = getUnitHexesAt(u, vis.q ?? u.q, vis.r ?? u.r);
        const pA = hexToPixel(hexes[0].q, hexes[0].r, m);
        const pB = hexToPixel(hexes[1].q, hexes[1].r, m);
        const leftX = Math.min(pA.x, pB.x);
        const rightX = Math.max(pA.x, pB.x);
        const cy = (pA.y + pB.y) * 0.5 + m.radius * 0.14;
        ctx.ellipse(leftX, cy, rx, ry, 0, Math.PI * 0.5, Math.PI * 1.5);
        ctx.ellipse(rightX, cy, rx, ry, 0, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.closePath();
      } else {
        ctx.ellipse(x, y + m.radius * 0.14, rx, ry, 0, 0, Math.PI * 2);
      }
    };

    const auras = u.auraSuspended ? [] : getHeroActiveAuras(u);
    auras.forEach((aura, idx) => {
      const rad = getAuraRadius(aura);
      ctx.save();
      ctx.strokeStyle = getAuraColor(aura);
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([7, 5]);
      traceAuraRing(rad, idx);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    });

    if (u.unitKind === 'support') {
      if (u.skillType === 'passive_aura') {
        const rad = u.auraRadius || 1;
        ctx.save();
        ctx.strokeStyle = '#f2ca6b';
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        traceAuraRing(rad, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        const auraColor = u.skillType === 'debuff_enemy' ? 'rgba(196, 122, 245, 0.45)' : 'rgba(242, 202, 107, 0.45)';
        ctx.strokeStyle = auraColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(x, footY, m.radius * 0.52 * wideRxMult, m.radius * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (u.buffs.length > 0) {
      ctx.strokeStyle = 'rgba(122, 188, 255, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, footY, m.radius * 0.58 * wideRxMult, m.radius * 0.23, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (u.debuffs.length > 0) {
      ctx.strokeStyle = 'rgba(212, 128, 255, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, footY, m.radius * 0.5 * wideRxMult, m.radius * 0.19, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Синхронизируем позиции, экипировку и вспышки попадания через UnitVisualAdapter
  const spriteDrawSize = m.radius * 2.05;
  const nowSec = animator?.nowSec || 0;
  const resolveVisPixel = (vis, u) => {
    const unitFlies = isUnitFlying(u);
    if (vis.moveFrom && vis.moveTo) {
      const a = getUnitCenterPixel(u, vis.moveFrom.q, vis.moveFrom.r, m);
      const b = getUnitCenterPixel(u, vis.moveTo.q, vis.moveTo.r, m);
      const t = Math.max(0, Math.min(1, vis.moveT || 0));
      if (unitFlies || vis.isFlyingMove) {
        const p = Math.max(0, Math.min(1, vis.moveProgress ?? t));
        const flyAlt = vis.isMoving ? Math.sin(p * Math.PI) * m.radius * 0.92 + m.radius * 0.12 : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, altitude: flyAlt, soaring: vis.isMoving };
      }
      const hop = vis.isMoving ? Math.sin(t * Math.PI) * m.radius * 0.14 : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - hop, altitude: 0, soaring: false };
    }
    const base = getUnitCenterPixel(u, vis.q ?? u.q, vis.r ?? u.r, m);
    if (unitFlies && !vis.isDying) {
      const seed = (u.id ? u.id.charCodeAt(u.id.length - 1) : 0) * 1.1;
      const hover = m.radius * 0.09 + Math.sin(nowSec * 3.1 + seed) * m.radius * 0.055;
      return { x: base.x, y: base.y, altitude: Math.max(0, hover), soaring: false };
    }
    return { x: base.x, y: base.y, altitude: 0, soaring: false };
  };
  const renderUnits = battle.units.filter((u) => u.alive || getUnitVisual(animator, u).isDying);
  const unitEntries = renderUnits.map((u) => {
    const vis = getUnitVisual(animator, u);
    const { x, y, altitude, soaring } = resolveVisPixel(vis, u);
    const footY = y + m.radius * 0.26;
    const facing = vis.facing ?? (u.team === 'enemy' ? -1 : 1);
    const drawSize = (u.width || 1) >= 2 ? m.radius * 2.55 : spriteDrawSize;

    adapter.syncEquipment(u);
    adapter.setPosition(u.id, x, footY, { facing, drawSize });
    if (vis.hitFlash > 0) {
      adapter.triggerEffect(u.id, 'hit', { intensity: vis.hitFlash });
    } else {
      adapter.triggerEffect(u.id, 'clear');
    }

    return { unit: u, vis, x, footY, altitude, soaring, facing, drawSize };
  });

  const hero3dActiveIds = viewOptions?.hero3dActiveIds instanceof Set ? viewOptions.hero3dActiveIds : null;
  const hero3dDescriptors = Array.isArray(viewOptions?.hero3dDescriptors) ? viewOptions.hero3dDescriptors : null;
  if (hero3dDescriptors) {
    for (const e of unitEntries) {
      if (e.unit?.unitKind === 'hero' && e.unit?.use3DModel) {
        const animDur = e.vis.animState === 'attack' || e.vis.animState === 'ranged' || e.vis.animState === 'cast'
          ? 0.5
          : e.vis.animState === 'hit'
            ? 0.22
            : 0.5;
        hero3dDescriptors.push({
          id: e.unit.id,
          hero: e.unit,
          x: e.x,
          footY: e.footY,
          altitude: e.altitude || 0,
          recoilX: e.vis.recoilX || 0,
          facing: e.facing,
          drawSize: e.drawSize,
          animState: e.vis.animState || 'idle',
          animProgress: animDur > 0 ? Math.min(1, (e.vis.animTime || 0) / animDur) : 0,
          alpha: e.vis.alpha ?? 1,
        });
      }
    }
  }

  // ---------------- ПРОХОД 2: Препятствия, спрайты (включая анимации и затухание смерти) и снаряды/лучи ----------------
  const depthItems = [
    ...obstacles.map((o) => {
      const p = hexToPixel(o.q, o.r, m);
      const isCover = coverObstacleKeys.has(hexKey(o.q, o.r));
      return {
        sortY: p.y + m.radius * 0.22,
        draw: (c) => drawBattleObstacle(c, p.x, p.y, m.radius, m.yScale, o.kind, isCover),
      };
    }),
    ...(siege?.walls || []).map((w) => {
      const p = hexToPixel(w.q, w.r, m);
      const isHoverWall = battle.hoverHex && battle.hoverHex.q === w.q && battle.hoverHex.r === w.r && !w.destroyed;
      const isDefenderRight = siege.defenderTeam === 'enemy';
      const hasWallAbove = (siege.walls || []).some((ow) => ow.r === w.r - 1 && !ow.destroyed);
      const hasWallBelow = (siege.walls || []).some((ow) => ow.r === w.r + 1 && !ow.destroyed);
      const wallFaceDir = isDefenderRight ? -1 : 1; // сторона, обращённая к атакующим
      return {
        sortY: p.y + m.radius * 0.28 + (w.isGate ? 6 : 0),
        draw: (c) => {
          const rad = m.radius;
          const ys = m.yScale;
          c.save();
          if (w.destroyed) {
            // Пролом в стене / руины ворот с обломками и пылью
            c.fillStyle = 'rgba(18, 15, 13, 0.56)';
            c.beginPath();
            c.ellipse(p.x, p.y + rad * 0.12 * ys, rad * 0.78, rad * 0.42 * ys, 0, 0, Math.PI * 2);
            c.fill();
            // Рваные торцы соседних стен по краям пролома
            c.fillStyle = '#6f695f';
            c.strokeStyle = '#25211c';
            c.lineWidth = 1.2;
            const rubble = [
              [-0.44, 0.08, 0.24, 0.14, -0.15],
              [-0.14, 0.16, 0.28, 0.15, 0.08],
              [0.24, 0.05, 0.26, 0.14, 0.2],
              [0.06, -0.14, 0.22, 0.12, -0.12],
              [-0.28, -0.1, 0.18, 0.1, 0.3],
            ];
            for (const [ox, oy, rw, rh, rot] of rubble) {
              c.save();
              c.translate(p.x + ox * rad, p.y + oy * rad * ys);
              c.rotate(rot);
              c.fillStyle = w.isGate ? '#523b2a' : (ox > 0 ? '#746e64' : '#8b8478');
              c.beginPath();
              c.roundRect(-(rw * rad) / 2, -(rh * rad) / 2, rw * rad, rh * rad, 2.5);
              c.fill();
              c.stroke();
              c.restore();
            }
            c.restore();
            return;
          }

          // Длинная направленная тень крепостной стены в сторону атакующего
          c.fillStyle = 'rgba(10, 12, 12, 0.5)';
          c.beginPath();
          c.ellipse(p.x + wallFaceDir * rad * 0.22, p.y + rad * 0.26 * ys, rad * 0.78, rad * 0.38 * ys, 0, 0, Math.PI * 2);
          c.fill();

          // Непрерывная каменная куртина (соединяется вверх и вниз с соседними целыми секциями)
          const bw = w.isGate ? rad * 1.26 : rad * 0.96;
          const topExt = hasWallAbove ? rad * 0.42 * ys : 0;
          const botExt = hasWallBelow ? rad * 0.34 * ys : 0;
          const wallTopY = p.y - rad * 0.96 * ys - topExt;
          const wallBotY = p.y + rad * 0.34 * ys + botExt;
          const bh = Math.max(rad * 1.05, wallBotY - wallTopY);
          const bx = p.x - bw / 2;
          const by = wallTopY;

          // Градиент объёмной каменной кладки (в стиле HoMM3: светлый парапет, тёмная теневая сторона)
          const stoneGrad = c.createLinearGradient(
            isDefenderRight ? bx : bx + bw,
            by,
            isDefenderRight ? bx + bw : bx,
            by
          );
          if (w.isGate) {
            stoneGrad.addColorStop(0, '#968b7a');
            stoneGrad.addColorStop(0.35, '#7c7263');
            stoneGrad.addColorStop(0.85, '#595248');
            stoneGrad.addColorStop(1, '#443f37');
          } else {
            stoneGrad.addColorStop(0, '#a69e90');
            stoneGrad.addColorStop(0.38, '#8a8275');
            stoneGrad.addColorStop(0.82, '#645e54');
            stoneGrad.addColorStop(1, '#4b463e');
          }
          c.fillStyle = stoneGrad;
          c.strokeStyle = isHoverWall ? '#ff7c66' : '#24201b';
          c.lineWidth = isHoverWall ? 2.6 : 1.5;
          c.beginPath();
          c.roundRect(bx, by, bw, bh, hasWallAbove || hasWallBelow ? 2 : 4);
          c.fill();
          c.stroke();

          // Выступающие каменные контрфорсы на внешней стене (придают массивность HoMM3)
          if (!w.isGate) {
            const buttW = rad * 0.16;
            const buttX = isDefenderRight ? bx - buttW * 0.35 : bx + bw - buttW * 0.65;
            c.fillStyle = isDefenderRight ? '#7a7266' : '#585249';
            c.strokeStyle = '#24201b';
            c.lineWidth = 1;
            c.fillRect(buttX, p.y - rad * 0.45 * ys, buttW, rad * 0.72 * ys);
            c.strokeRect(buttX, p.y - rad * 0.45 * ys, buttW, rad * 0.72 * ys);
          }

          // Парапет / верхняя площадка для стрелков
          const walkX = isDefenderRight ? bx + bw * 0.36 : bx + 2;
          const walkW = bw * 0.6;
          c.fillStyle = 'rgba(222, 212, 194, 0.24)';
          c.fillRect(walkX, by + 2, walkW, bh - 4);

          // Зубцы крепостной стены (мерлоны) на стороне атакующих
          const merlonW = rad * 0.18;
          const merlonX = isDefenderRight ? bx - 1 : bx + bw - merlonW + 1;
          const mCount = w.isGate ? 4 : 3;
          for (let i = 0; i < mCount; i++) {
            const my = by + 4 + ((bh - 14) * i) / Math.max(1, mCount - 1);
            c.fillStyle = '#aba394';
            c.strokeStyle = '#26211c';
            c.lineWidth = 1;
            c.fillRect(merlonX, my, merlonW, Math.max(7, rad * 0.16));
            c.strokeRect(merlonX, my, merlonW, Math.max(7, rad * 0.16));
          }

          // Карнизная тень под зубцами
          const hpRatio = Math.max(0, Math.min(1, w.hp / Math.max(1, w.maxHp)));
          if (w.isGate) {
            // Барбикан ворот: два выдвинутых каменных пилона + арочные ворота с решёткой и факелами
            const archW = bw * 0.68;
            const archH = Math.min(bh * 0.62, rad * 0.92);
            const gx = p.x - archW / 2 + wallFaceDir * rad * 0.04;
            const gy = p.y + rad * 0.32 * ys - archH;

            // Каменная арка обрамления
            c.fillStyle = '#6f675b';
            c.strokeStyle = '#221d18';
            c.lineWidth = 1.6;
            c.beginPath();
            c.roundRect(gx - 5, gy - 6, archW + 10, archH + 6, [14, 14, 2, 2]);
            c.fill();
            c.stroke();

            // Дубовое полотно ворот с железными оковками
            const doorGrad = c.createLinearGradient(gx, gy, gx, gy + archH);
            doorGrad.addColorStop(0, '#4f331d');
            doorGrad.addColorStop(1, '#2a190d');
            c.fillStyle = doorGrad;
            c.beginPath();
            c.roundRect(gx, gy, archW, archH, [10, 10, 1, 1]);
            c.fill();
            c.strokeStyle = '#b9935a';
            c.lineWidth = 1.4;
            c.stroke();

            // Железная подъёмная решётка (герса)
            c.strokeStyle = '#9aa3ac';
            c.lineWidth = 1.3;
            for (let bar = 1; bar <= 3; bar++) {
              const barX = gx + (archW * bar) / 4;
              c.beginPath();
              c.moveTo(barX, gy + 2);
              c.lineTo(barX, gy + archH);
              c.stroke();
            }
            for (let cross = 1; cross <= 2; cross++) {
              const cy = gy + (archH * cross) / 3;
              c.beginPath();
              c.moveTo(gx + 2, cy);
              c.lineTo(gx + archW - 2, cy);
              c.stroke();
            }

            // Горящие факелы по бокам ворот
            const flicker = 0.72 + Math.sin(timeSec * 9.5 + p.y) * 0.25;
            for (const txOff of [-archW * 0.56, archW * 0.56]) {
              const fx = p.x + txOff + wallFaceDir * rad * 0.04;
              const fy = gy + archH * 0.42;
              c.fillStyle = `rgba(255, 168, 56, ${(0.36 * flicker).toFixed(3)})`;
              c.beginPath();
              c.arc(fx, fy, rad * 0.16, 0, Math.PI * 2);
              c.fill();
              c.fillStyle = '#ffe58a';
              c.beginPath();
              c.arc(fx, fy, rad * 0.055, 0, Math.PI * 2);
              c.fill();
            }
          } else {
            // Тёсаные швы каменной кладки
            c.strokeStyle = 'rgba(30, 25, 20, 0.36)';
            c.lineWidth = 1;
            const rowsCount = Math.max(3, Math.round(bh / 14));
            for (let ri = 1; ri < rowsCount; ri++) {
              const ly = by + (bh * ri) / rowsCount;
              c.beginPath();
              c.moveTo(bx + 2, ly);
              c.lineTo(bx + bw - 2, ly);
              c.stroke();
              const off = ri % 2 === 0 ? bw * 0.32 : bw * 0.62;
              c.beginPath();
              c.moveTo(bx + off, ly - bh / rowsCount);
              c.lineTo(bx + off, ly);
              c.stroke();
            }
          }

          // Трещины и осыпи при повреждении
          if (hpRatio < 0.78) {
            c.strokeStyle = '#181411';
            c.lineWidth = hpRatio < 0.42 ? 2.4 : 1.5;
            c.beginPath();
            c.moveTo(p.x - rad * 0.18, by + bh * 0.22);
            c.lineTo(p.x + rad * 0.08, by + bh * 0.46);
            c.lineTo(p.x - rad * 0.12, by + bh * 0.74);
            c.stroke();
            if (hpRatio < 0.45) {
              c.beginPath();
              c.moveTo(p.x + rad * 0.08, by + bh * 0.46);
              c.lineTo(p.x + rad * 0.26, by + bh * 0.62);
              c.stroke();
            }
          }

          // Компактная полоска HP стены/ворот
          if (hpRatio < 0.999 || isHoverWall || w.isGate) {
            const barW = Math.max(28, bw * 0.85);
            const barH = 4.5;
            const barX = p.x - barW / 2;
            const barY = by - 9;
            c.fillStyle = 'rgba(12, 14, 16, 0.88)';
            c.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
            c.fillStyle = w.isGate ? '#f0b64f' : '#dfd8c7';
            c.fillRect(barX, barY, barW * hpRatio, barH);
          }
          c.restore();
        },
      };
    }),
    ...(siege?.towers || []).map((t) => {
      const p = hexToPixel(t.q, t.r, m);
      const isKeep = t.id === 'tower_keep' || t.r === siege.gateRow;
      const isAllyDef = siege.defenderTeam === 'ally';
      const roofBase = isAllyDef ? '#265288' : '#7b2a2a';
      const roofLit = isAllyDef ? '#3f76b8' : '#a83c3a';
      const bannerColor = isAllyDef ? '#2e72c9' : '#b8322c';
      const bannerTrim = '#f5d277';
      return {
        sortY: p.y + m.radius * 0.52 + (isKeep ? 18 : 6),
        draw: (c) => {
          const rad = m.radius;
          const scale = isKeep ? 1.18 : 0.98;
          const tw = rad * 0.72 * scale;
          const th = rad * 1.18 * scale;
          const tx = p.x + (isAllyDef ? -rad * 0.24 : rad * 0.24);
          const baseY = p.y - rad * 0.14;
          const topY = baseY - th;
          c.save();

          // Тень башни
          c.fillStyle = 'rgba(10, 12, 12, 0.45)';
          c.beginPath();
          c.ellipse(tx + (isAllyDef ? 8 : -8), baseY + 4, tw * 0.75, tw * 0.32, 0, 0, Math.PI * 2);
          c.fill();

          // Расширенный каменный цоколь
          c.fillStyle = '#5e584e';
          c.strokeStyle = '#211d18';
          c.lineWidth = 1.4;
          c.beginPath();
          c.roundRect(tx - tw * 0.58, baseY - rad * 0.24, tw * 1.16, rad * 0.3, 4);
          c.fill();
          c.stroke();

          // Цилиндрический каменный ствол башни с объёмным светом
          const bodyGrad = c.createLinearGradient(tx - tw / 2, topY, tx + tw / 2, topY);
          bodyGrad.addColorStop(0, isAllyDef ? '#736d62' : '#aaa294');
          bodyGrad.addColorStop(0.42, '#928b7e');
          bodyGrad.addColorStop(0.85, '#595349');
          bodyGrad.addColorStop(1, '#433e36');
          c.fillStyle = bodyGrad;
          c.strokeStyle = '#221d18';
          c.lineWidth = 1.6;
          c.beginPath();
          c.roundRect(tx - tw / 2, topY, tw, th, 4);
          c.fill();
          c.stroke();

          // Горизонтальные швы кладки башни
          c.strokeStyle = 'rgba(28, 24, 18, 0.32)';
          c.lineWidth = 1;
          for (let i = 1; i <= 4; i++) {
            const ly = topY + (th * i) / 5;
            c.beginPath();
            c.moveTo(tx - tw / 2 + 2, ly);
            c.lineTo(tx + tw / 2 - 2, ly);
            c.stroke();
          }

          // Выступающая машикули/балкон под крышей с зубцами
          const crownW = tw * 1.24;
          const crownH = rad * 0.24 * scale;
          c.fillStyle = '#8b8375';
          c.strokeStyle = '#221d18';
          c.lineWidth = 1.4;
          c.beginPath();
          c.roundRect(tx - crownW / 2, topY - crownH * 0.55, crownW, crownH, 2.5);
          c.fill();
          c.stroke();
          for (let i = 0; i < 4; i++) {
            const mx = tx - crownW / 2 + (crownW / 4) * i + 1.5;
            c.fillStyle = '#a89f90';
            c.fillRect(mx, topY - crownH * 0.85, crownW / 4 - 3, crownH * 0.38);
            c.strokeRect(mx, topY - crownH * 0.85, crownW / 4 - 3, crownH * 0.38);
          }

          // Тёмные узкие бойницы с силуэтом стрелка
          const slitH = rad * 0.28 * scale;
          const slitW = rad * 0.1 * scale;
          const slitY = topY + th * 0.26;
          c.fillStyle = '#1b1612';
          c.beginPath();
          c.roundRect(tx - slitW / 2, slitY, slitW, slitH, 2);
          c.fill();
          // Силуэт лучника / светящийся наконечник в бойнице
          c.fillStyle = '#f2d9a0';
          c.beginPath();
          c.arc(tx, slitY + slitH * 0.36, rad * 0.065 * scale, 0, Math.PI * 2);
          c.fill();

          // Высокая остроконечная черепичная крыша (как в HoMM3!)
          const roofH = rad * 0.68 * scale;
          const roofBaseY = topY - crownH * 0.72;
          const roofGrad = c.createLinearGradient(tx - crownW * 0.6, roofBaseY, tx + crownW * 0.6, roofBaseY);
          roofGrad.addColorStop(0, isAllyDef ? roofBase : roofLit);
          roofGrad.addColorStop(0.5, roofLit);
          roofGrad.addColorStop(1, '#1c1816');
          c.fillStyle = roofGrad;
          c.strokeStyle = '#1c1714';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(tx - crownW * 0.58, roofBaseY);
          c.lineTo(tx, roofBaseY - roofH);
          c.lineTo(tx + crownW * 0.58, roofBaseY);
          c.closePath();
          c.fill();
          c.stroke();

          // Шпиль и развевающийся вымпел защитника
          const spireTopY = roofBaseY - roofH - rad * 0.28;
          c.strokeStyle = '#d4b87a';
          c.lineWidth = 1.8;
          c.beginPath();
          c.moveTo(tx, roofBaseY - roofH + 1);
          c.lineTo(tx, spireTopY);
          c.stroke();
          const wave = Math.sin(timeSec * 4.5 + t.r) * 3;
          const flagDir = isAllyDef ? 1 : -1;
          c.fillStyle = bannerColor;
          c.strokeStyle = bannerTrim;
          c.lineWidth = 0.9;
          c.beginPath();
          c.moveTo(tx, spireTopY + 1);
          c.lineTo(tx + flagDir * rad * 0.34, spireTopY + 5 + wave);
          c.lineTo(tx, spireTopY + 11);
          c.closePath();
          c.fill();
          c.stroke();

          c.restore();
        },
      };
    }),
    ...unitEntries.map((e) => ({
      sortY: e.footY + (e.soaring ? 1000 : 0),
      draw: (c) => {
        // Герои с включённой и готовой 3D-моделью скрывают 2D-спрайт и рисуются в Three.js-оверлее
        if (hero3dActiveIds && e.unit?.unitKind === 'hero' && e.unit?.use3DModel && hero3dActiveIds.has(e.unit.id)) {
          return;
        }
        adapter.render(c, e.unit, {
          x: e.x,
          y: e.footY,
          altitude: e.altitude,
          facing: e.facing,
          drawSize: e.drawSize,
          hitFlash: e.vis.hitFlash || 0,
          animState: e.vis.animState || 'idle',
          animTime: e.vis.animTime || 0,
          animFps: e.vis.animFps,
          recoilX: e.vis.recoilX || 0,
          alpha: e.vis.alpha ?? 1,
        });
      },
    })),
    ...collectEffectDrawables(animator, m, battle, spriteDrawSize, adapter),
  ];
  depthItems.sort((a, b) => a.sortY - b.sortY);
  for (const item of depthItems) item.draw(ctx);

  // Линия огня для дальней атаки (стрела/луч) с подсветкой укрытий
  if (rangedLineTarget && active) {
    const a = getUnitCenterPixel(active, active.q, active.r, m);
    const b = getUnitCenterPixel(rangedLineTarget, rangedLineTarget.q, rangedLineTarget.r, m);
    const ax = a.x;
    const ay = a.y - m.radius * 0.12;
    const bx = b.x;
    const by = b.y - m.radius * 0.12;
    const ang = Math.atan2(by - ay, bx - ax);
    const hasCover = coverObstacleKeys.size > 0;
    ctx.save();
    ctx.strokeStyle = hasCover ? 'rgba(255, 148, 76, 0.92)' : 'rgba(248, 224, 134, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
    // Наконечник стрелы
    const head = 11;
    ctx.fillStyle = hasCover ? '#ff9d56' : '#ffe28c';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - head * Math.cos(ang - 0.42), by - head * Math.sin(ang - 0.42));
    ctx.lineTo(bx - head * Math.cos(ang + 0.42), by - head * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // HoMM3: стрелка ближней атаки с выбранного гекса подхода
  if (hoverApproach && hoverApproachTarget && active) {
    const attHexes = getUnitHexesAt(active, hoverApproach.q, hoverApproach.r);
    const tgtHexes = getUnitOccupiedHexes(hoverApproachTarget);
    const anchorMatch =
      typeof hoverApproach.fromQ === 'number' && typeof hoverApproach.fromR === 'number'
        ? attHexes.find((h) => h.q === hoverApproach.fromQ && h.r === hoverApproach.fromR) || null
        : null;
    let fromHex = anchorMatch || attHexes[0] || { q: hoverApproach.q, r: hoverApproach.r };
    let toHex = tgtHexes[0] || { q: hoverApproachTarget.q, r: hoverApproachTarget.r };
    let bestD = Infinity;
    const fromCandidates = anchorMatch ? [anchorMatch] : attHexes;
    for (const ah of fromCandidates) {
      for (const th of tgtHexes) {
        const d = hexDistance(ah, th);
        if (d < bestD) {
          bestD = d;
          fromHex = ah;
          toHex = th;
        }
      }
    }
    const fromPt = hexToPixel(fromHex.q, fromHex.r, m);
    const toPt = hexToPixel(toHex.q, toHex.r, m);
    const ang = Math.atan2(toPt.y - fromPt.y, toPt.x - fromPt.x);
    const sx = fromPt.x + Math.cos(ang) * m.radius * 0.25;
    const sy = fromPt.y + Math.sin(ang) * m.radius * 0.22;
    const ex = toPt.x - Math.cos(ang) * m.radius * 0.34;
    const ey = toPt.y - Math.sin(ang) * m.radius * 0.28;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 232, 128, 0.96)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const head = 12;
    ctx.fillStyle = '#ffe999';
    ctx.strokeStyle = '#3b2410';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(ang) * 4, ey + Math.sin(ang) * 4);
    ctx.lineTo(ex - head * Math.cos(ang - 0.5), ey - head * Math.sin(ang - 0.5));
    ctx.lineTo(ex - head * Math.cos(ang + 0.5), ey - head * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---------------- ПРОХОД 3: Компактные полоски HP и значки эффектов ----------------
  drawUnitHudOverlay(ctx, unitEntries, m.radius, height);

  // Всплывающий урон / лечение / опыт
  for (const ft of animator.floatTexts) {
    if (ft.age < 0) continue;
    const progress = Math.min(1, ft.age / ft.duration);
    const alpha = Math.max(0, 1 - progress * progress);
    const { x, y } = hexToPixel(ft.q, ft.r, m);
    const fy = y - m.radius * 1.15 + (ft.extraY || 0) - progress * 28;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 14.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12, 14, 12, 0.88)';
    ctx.fillText(ft.text, x + 1.5, fy + 1.5);
    ctx.fillStyle = ft.color || '#fff8ec';
    ctx.fillText(ft.text, x, fy);
    if (ft.subText) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(12, 14, 12, 0.85)';
      ctx.fillText(ft.subText, x + 1, fy + 15);
      ctx.fillStyle = ft.subColor || '#b7bcc2';
      ctx.fillText(ft.subText, x, fy + 14);
    }
    ctx.restore();
  }

  return m;
}
