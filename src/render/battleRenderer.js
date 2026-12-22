import { HEX_COLS, HEX_ROWS } from '../logic/constants.js';
import {
  canUnitUseRanged,
  getActiveUnit,
  getAliveStackCount,
  getReachableForActive,
  getUnitReachableHexes,
  getValidAttackTargets,
  getValidMagicTargets,
  getValidRangedTargets,
  getValidSkillTargets,
} from '../logic/battle.js';
import { computeHexMetrics, hexDistance, getHexLine, getHexNeighbors, hexKey, hexToPixel, inHexBounds } from '../logic/hex.js';
import { getAuraColor, getAuraRadius, getHeroActiveAuras, getRangedAffectedHexes } from '../perks.js';
import { getUnitVisual } from '../combat.js';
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

// ---------- Живописные элементы окружения предзапечённого фона ----------

function drawBoulder(ctx, cx, cy, rx, ry, rng) {
  // Ground cast shadow SE
  ctx.fillStyle = 'rgba(12, 16, 10, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.34, cy + ry * 0.42, rx * 1.15, ry * 0.48, 0.14, 0, Math.PI * 2);
  ctx.fill();

  const pts = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const jitter = 0.86 + rng() * 0.24;
    pts.push({
      x: cx + Math.cos(a) * rx * jitter,
      y: cy + Math.sin(a) * ry * jitter,
    });
  }

  const g = ctx.createRadialGradient(cx - rx * 0.35, cy - ry * 0.42, rx * 0.08, cx, cy, rx * 1.15);
  g.addColorStop(0, '#9ea092');
  g.addColorStop(0.38, '#6e7266');
  g.addColorStop(0.76, '#474a42');
  g.addColorStop(1, '#2a2d28');

  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(22, 24, 18, 0.6)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Moss cap on top-left lit face
  ctx.fillStyle = 'rgba(84, 128, 58, 0.62)';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.22, cy - ry * 0.48, rx * 0.62, ry * 0.32, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(132, 172, 82, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.3, cy - ry * 0.56, rx * 0.38, ry * 0.18, -0.25, 0, Math.PI * 2);
  ctx.fill();
}

function drawFernCluster(ctx, cx, cy, size, rng) {
  const fronds = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < fronds; i++) {
    const angle = -Math.PI + 0.3 + (i / (fronds - 1)) * (Math.PI - 0.6) + (rng() - 0.5) * 0.25;
    const len = size * (0.75 + rng() * 0.45);
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len * 0.65;
    const mx = (cx + ex) * 0.5;
    const my = (cy + ey) * 0.5 - len * 0.28;

    const g = ctx.createLinearGradient(cx, cy, ex, ey);
    g.addColorStop(0, '#203b1d');
    g.addColorStop(0.55, i % 2 === 0 ? '#3f7332' : '#4f853a');
    g.addColorStop(1, '#79ab50');

    ctx.strokeStyle = g;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();

    // Small frond leaflets
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 146, 62, 0.72)' : 'rgba(66, 114, 48, 0.72)';
    for (let s = 0.28; s <= 0.85; s += 0.2) {
      const inv = 1 - s;
      const lx = inv * inv * cx + 2 * inv * s * mx + s * s * ex;
      const ly = inv * inv * cy + 2 * inv * s * my + s * s * ey;
      ctx.beginPath();
      ctx.ellipse(lx, ly, size * 0.14 * (1.1 - s * 0.5), size * 0.06, angle + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTreeTrunkAndRoots(ctx, x, baseY, width, height, side, rng) {
  // Cast shadow on ground SE
  ctx.fillStyle = 'rgba(10, 16, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(x + 28, baseY + 12, width * 1.9, width * 0.45, 0.18, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createLinearGradient(x - width / 2, baseY, x + width / 2, baseY);
  g.addColorStop(0, '#6e523a');
  g.addColorStop(0.28, '#4a3525');
  g.addColorStop(0.75, '#2b1e16');
  g.addColorStop(1, '#1a120d');

  // Flaring roots
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.42, baseY - height);
  ctx.lineTo(x + width * 0.42, baseY - height);
  ctx.bezierCurveTo(x + width * 0.45, baseY - 26, x + width * 0.9, baseY + 6, x + width * 1.45, baseY + 14);
  ctx.quadraticCurveTo(x + width * 0.4, baseY + 6, x + width * 0.15, baseY + 18);
  ctx.quadraticCurveTo(x - width * 0.25, baseY + 6, x - width * 1.25, baseY + 16);
  ctx.bezierCurveTo(x - width * 0.72, baseY, x - width * 0.45, baseY - 28, x - width * 0.42, baseY - height);
  ctx.closePath();
  ctx.fill();

  // Bark furrows
  ctx.strokeStyle = 'rgba(18, 12, 8, 0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    const bx = x - width * 0.34 + (i / 5) * width * 0.68;
    ctx.beginPath();
    ctx.moveTo(bx, baseY - height + 10);
    ctx.quadraticCurveTo(bx + (rng() - 0.5) * 6, baseY - height * 0.45, bx + (rng() - 0.5) * 10, baseY - 4);
    ctx.stroke();
  }

  // Moss patches on left lit bark
  ctx.fillStyle = 'rgba(82, 124, 52, 0.44)';
  ctx.beginPath();
  ctx.ellipse(x - width * 0.22, baseY - height * 0.25, width * 0.22, 22, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Overhanging upper foliage clusters framing top corners
  const canopyX = x + side * width * 0.65;
  const canopyY = baseY - height + 24;
  for (let i = 0; i < 7; i++) {
    const ox = canopyX + (rng() - 0.35) * 130;
    const oy = canopyY + (rng() - 0.45) * 65;
    const r = 34 + rng() * 32;
    const cg = ctx.createRadialGradient(ox - r * 0.28, oy - r * 0.3, r * 0.1, ox, oy, r);
    cg.addColorStop(0, '#5a8a3e');
    cg.addColorStop(0.55, '#2d5228');
    cg.addColorStop(1, '#142614');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRuinedCastleSilhouette(ctx, cx, horizonY, scale) {
  ctx.save();
  ctx.translate(cx, horizonY);
  ctx.scale(scale, scale);

  // Subtle misty stone gradient blending into distant sky
  const g = ctx.createLinearGradient(0, -108, 0, 12);
  g.addColorStop(0, 'rgba(72, 86, 84, 0.85)');
  g.addColorStop(0.65, 'rgba(54, 68, 62, 0.9)');
  g.addColorStop(1, 'rgba(42, 56, 46, 0.96)');
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(-120, 10);
  ctx.lineTo(-110, -48);
  ctx.lineTo(-96, -48);
  ctx.lineTo(-96, -62);
  ctx.lineTo(-84, -62);
  ctx.lineTo(-84, -44);
  ctx.lineTo(-56, -44);
  ctx.lineTo(-56, -86);
  ctx.lineTo(-42, -98);
  ctx.lineTo(-32, -88);
  ctx.lineTo(-28, -56);
  ctx.lineTo(-10, -56);
  ctx.lineTo(-8, -104); // ruined tall central keep
  ctx.lineTo(12, -96);
  ctx.lineTo(22, -102);
  ctx.lineTo(26, -54);
  ctx.lineTo(54, -52);
  ctx.lineTo(62, -74);
  ctx.lineTo(78, -68);
  ctx.lineTo(84, -36);
  ctx.lineTo(116, -24);
  ctx.lineTo(128, 10);
  ctx.closePath();
  ctx.fill();

  // Warm rim kiss on left tower edges from top-left sun
  ctx.strokeStyle = 'rgba(232, 206, 152, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-56, -44);
  ctx.lineTo(-56, -86);
  ctx.lineTo(-42, -98);
  ctx.moveTo(-10, -56);
  ctx.lineTo(-8, -104);
  ctx.stroke();

  // Tiny warm lit arch/slit hints
  ctx.fillStyle = 'rgba(236, 192, 118, 0.28)';
  ctx.fillRect(-46, -74, 4, 9);
  ctx.fillRect(4, -84, 5, 11);

  ctx.restore();
}

function getArenaBackdrop(width, height) {
  const rw = Math.max(320, Math.round(width));
  const rh = Math.max(240, Math.round(height));
  const pad = 16; // bleed margin for camera shake
  const key = `${rw}x${rh}`;
  if (backdropCache.has(key)) return backdropCache.get(key);

  const c = document.createElement('canvas');
  c.width = rw + pad * 2;
  c.height = rh + pad * 2;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(pad, pad);

  const rng = mulberry32(rw * 73856093 ^ rh * 19349663 ^ 0x5f3759df);
  const horizonY = rh * 0.24;

  // 1) Multi-layered atmospheric sky (late-afternoon golden light from upper-left)
  const sky = ctx.createLinearGradient(0, -pad, 0, horizonY + 18);
  sky.addColorStop(0, '#364954');
  sky.addColorStop(0.36, '#587073');
  sky.addColorStop(0.72, '#9c9678');
  sky.addColorStop(1, '#d1b782');
  ctx.fillStyle = sky;
  ctx.fillRect(-pad, -pad, rw + pad * 2, horizonY + pad + 24);

  // Soft sunlit glow upper-left matching sprite light direction
  const sunGlow = ctx.createRadialGradient(rw * 0.14, rh * 0.05, 8, rw * 0.14, rh * 0.05, rw * 0.42);
  sunGlow.addColorStop(0, 'rgba(255, 236, 182, 0.42)');
  sunGlow.addColorStop(0.42, 'rgba(242, 208, 138, 0.16)');
  sunGlow.addColorStop(1, 'rgba(242, 208, 138, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(-pad, -pad, rw + pad * 2, horizonY + pad + 40);

  // Wispy painterly clouds
  for (let i = 0; i < 8; i++) {
    const cx = rng() * rw;
    const cy = rh * (0.03 + rng() * 0.13);
    const cw = 70 + rng() * 140;
    const ch = 12 + rng() * 18;
    const cg = ctx.createRadialGradient(cx - cw * 0.15, cy - ch * 0.2, 4, cx, cy, cw * 0.65);
    cg.addColorStop(0, 'rgba(252, 238, 202, 0.22)');
    cg.addColorStop(0.6, 'rgba(182, 176, 152, 0.1)');
    cg.addColorStop(1, 'rgba(182, 176, 152, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2) Far misty ridges & ruined castle silhouette
  ctx.fillStyle = 'rgba(72, 86, 78, 0.72)';
  ctx.beginPath();
  ctx.moveTo(-pad, horizonY + 12);
  for (let x = -pad; x <= rw + pad + 40; x += 36) {
    const ridge = Math.sin(x * 0.0065) * 26 + Math.cos(x * 0.017) * 11;
    ctx.lineTo(x, horizonY - 26 + ridge);
  }
  ctx.lineTo(rw + pad + 40, horizonY + 20);
  ctx.closePath();
  ctx.fill();

  drawRuinedCastleSilhouette(ctx, rw * 0.62, horizonY - 4, Math.min(1.15, Math.max(0.7, rw / 980)));

  // Midground hazy pine forest belt along horizon
  ctx.fillStyle = '#334832';
  ctx.beginPath();
  ctx.moveTo(-pad, horizonY + 18);
  for (let x = -pad; x <= rw + pad + 20; x += 14) {
    const treeH = 14 + Math.sin(x * 0.055) * 8 + rng() * 14;
    ctx.lineTo(x, horizonY - treeH * 0.65);
    ctx.lineTo(x + 7, horizonY + 2);
  }
  ctx.lineTo(rw + pad + 20, horizonY + 22);
  ctx.closePath();
  ctx.fill();

  // Warm atmospheric ground mist separating horizon from clearing
  const mist = ctx.createLinearGradient(0, horizonY - 18, 0, horizonY + 34);
  mist.addColorStop(0, 'rgba(218, 198, 152, 0.28)');
  mist.addColorStop(1, 'rgba(218, 198, 152, 0)');
  ctx.fillStyle = mist;
  ctx.fillRect(-pad, horizonY - 18, rw + pad * 2, 52);

  // 3) Ground clearing base (warm olive meadow -> rich shaded foreground)
  const ground = ctx.createLinearGradient(0, horizonY - 2, 0, rh + pad);
  ground.addColorStop(0, '#627644');
  ground.addColorStop(0.28, '#536838');
  ground.addColorStop(0.72, '#3d522b');
  ground.addColorStop(1, '#26361c');
  ctx.fillStyle = ground;
  ctx.fillRect(-pad, horizonY - 2, rw + pad * 2, rh - horizonY + pad + 4);

  // Organic sunlit clearing glow & trampled dirt battle lane across center
  const centerDirt = ctx.createRadialGradient(rw * 0.5, rh * 0.57, rw * 0.08, rw * 0.5, rh * 0.57, rw * 0.48);
  centerDirt.addColorStop(0, 'rgba(156, 128, 84, 0.52)');
  centerDirt.addColorStop(0.55, 'rgba(116, 98, 62, 0.28)');
  centerDirt.addColorStop(1, 'rgba(80, 92, 52, 0)');
  ctx.fillStyle = centerDirt;
  ctx.beginPath();
  ctx.ellipse(rw * 0.5, rh * 0.57, rw * 0.48, rh * 0.34, -0.02, 0, Math.PI * 2);
  ctx.fill();

  // Procedural soil mottling, moss patches & worn earth blotches
  for (let i = 0; i < 160; i++) {
    const gx = rng() * (rw + pad * 2) - pad;
    const gy = horizonY + rng() * (rh - horizonY + pad);
    const grx = 14 + rng() * 48;
    const gry = 7 + rng() * 18;
    const roll = rng();
    ctx.fillStyle =
      roll < 0.34
        ? `rgba(42, 58, 28, ${0.12 + rng() * 0.14})` // dark moss
        : roll < 0.68
          ? `rgba(132, 108, 68, ${0.09 + rng() * 0.14})` // warm earth
          : `rgba(114, 140, 68, ${0.09 + rng() * 0.12})`; // sunlit turf
    ctx.beginPath();
    ctx.ellipse(gx, gy, grx, gry, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine soil grain speckles & pebbles
  for (let i = 0; i < 420; i++) {
    const sx = rng() * rw;
    const sy = horizonY + 8 + rng() * (rh - horizonY);
    const sr = 0.8 + rng() * 2.1;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(26, 28, 18, 0.24)' : 'rgba(186, 168, 126, 0.22)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr * 1.4, sr * 0.85, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate scattered grass blades & dry stalks
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  for (let i = 0; i < 190; i++) {
    const tx = rng() * rw;
    const ty = horizonY + 10 + rng() * (rh - horizonY - 12);
    const bladeH = 4 + rng() * 7;
    const lean = (rng() - 0.5) * 4;
    ctx.strokeStyle =
      rng() < 0.35
        ? 'rgba(168, 152, 92, 0.38)'
        : rng() < 0.7
          ? 'rgba(108, 146, 68, 0.42)'
          : 'rgba(46, 74, 34, 0.48)';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + lean * 0.6, ty - bladeH * 0.6, tx + lean, ty - bladeH);
    ctx.stroke();
  }

  // 4) Framing perimeter props (outside hex combat lane!)
  const m = computeHexMetrics(rw, rh);
  const gridLeft = m.originX - m.hexW * 0.5;
  const gridRight = m.originX + HEX_COLS * m.hexW;
  const leftEdge = Math.max(24, gridLeft - 12);
  const rightEdge = Math.min(rw - 24, gridRight + 12);

  // Horizon shrubs & rocks behind the battlefield
  for (let i = 0; i < 8; i++) {
    const bx = (rw / 7) * i + (rng() - 0.5) * 40;
    const by = horizonY + 4 + rng() * 14;
    if (rng() < 0.5) drawBoulder(ctx, bx, by, 18 + rng() * 18, 10 + rng() * 8, rng);
    else drawFernCluster(ctx, bx, by + 6, 18 + rng() * 12, rng);
  }

  // Left and right flanking mossy boulders, ferns & ancient trunks
  drawBoulder(ctx, leftEdge * 0.45, rh * 0.36, 26, 16, rng);
  drawFernCluster(ctx, leftEdge * 0.65, rh * 0.44, 24, rng);
  drawBoulder(ctx, leftEdge * 0.35, rh * 0.74, 30, 18, rng);
  drawFernCluster(ctx, leftEdge * 0.62, rh * 0.84, 28, rng);

  drawBoulder(ctx, rw - (rw - rightEdge) * 0.48, rh * 0.38, 28, 16, rng);
  drawFernCluster(ctx, rw - (rw - rightEdge) * 0.65, rh * 0.46, 25, rng);
  drawBoulder(ctx, rw - (rw - rightEdge) * 0.38, rh * 0.78, 32, 19, rng);
  drawFernCluster(ctx, rw - (rw - rightEdge) * 0.68, rh * 0.86, 26, rng);

  // Bottom border foliage framing foreground
  for (const fx of [rw * 0.14, rw * 0.32, rw * 0.68, rw * 0.86]) {
    drawFernCluster(ctx, fx, rh - 6, 22 + rng() * 10, rng);
  }

  // Framing ancient tree trunks at far left and far right
  drawTreeTrunkAndRoots(ctx, -4, rh * 0.64, 38, rh * 0.66, 1, rng);
  drawTreeTrunkAndRoots(ctx, rw + 4, rh * 0.68, 42, rh * 0.7, -1, rng);

  // Subtle dark-olive warm vignette tying composition together
  const vig = ctx.createRadialGradient(rw * 0.5, rh * 0.52, rw * 0.28, rw * 0.5, rh * 0.52, rw * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(14, 18, 12, 0.38)');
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
    const barW = Math.max(36, Math.min(58, radius * 1.18));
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
      out.push({
        sortY: pos.y + m.radius * 0.2,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = 1 - p;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y, m.radius * (0.55 + p * 1.65), m.radius * (0.4 + p * 1.2) * m.yScale, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = (1 - p) * 0.2;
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
  ctx.fillStyle = 'rgba(10, 14, 8, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.14, cy + r * 0.16, r * 0.68, r * 0.3 * yScale, 0.08, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'log') {
    ctx.translate(cx, cy - r * 0.04);
    ctx.rotate(-0.18);
    const w = r * 1.12;
    const h = r * 0.36;
    const g = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
    g.addColorStop(0, '#8d6e4e');
    g.addColorStop(0.55, '#5d442c');
    g.addColorStop(1, '#362617');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.42);
    ctx.fill();
    ctx.strokeStyle = '#251a10';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Спилы бревна
    ctx.fillStyle = '#a88966';
    ctx.beginPath();
    ctx.ellipse(w * 0.48, 0, h * 0.24, h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2b1a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Мох сверху
    ctx.fillStyle = 'rgba(98, 128, 66, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-w * 0.14, -h * 0.36, w * 0.24, h * 0.22, -0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ruin') {
    const baseY = cy + r * 0.1;
    const w = r * 0.62;
    const h = r * 0.82;
    const g = ctx.createLinearGradient(cx - w * 0.5, baseY - h, cx + w * 0.5, baseY);
    g.addColorStop(0, '#9c9e92');
    g.addColorStop(0.55, '#6d7066');
    g.addColorStop(1, '#444640');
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
    ctx.strokeStyle = '#252622';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Трещина и мох
    ctx.strokeStyle = 'rgba(28, 30, 26, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.08, baseY - h * 0.85);
    ctx.lineTo(cx + w * 0.04, baseY - h * 0.44);
    ctx.lineTo(cx - w * 0.12, baseY - h * 0.18);
    ctx.stroke();
    ctx.fillStyle = 'rgba(86, 118, 60, 0.65)';
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.22, baseY - h * 0.82, w * 0.22, h * 0.12, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Камень-валун
    const g = ctx.createRadialGradient(cx - r * 0.18, cy - r * 0.24, r * 0.06, cx, cy - r * 0.04, r * 0.68);
    g.addColorStop(0, '#9a988b');
    g.addColorStop(0.55, '#6a685e');
    g.addColorStop(1, '#3e3d37');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.56, cy + r * 0.08);
    ctx.lineTo(cx - r * 0.46, cy - r * 0.28);
    ctx.lineTo(cx - r * 0.12, cy - r * 0.48);
    ctx.lineTo(cx + r * 0.28, cy - r * 0.36);
    ctx.lineTo(cx + r * 0.56, cy - r * 0.06);
    ctx.lineTo(cx + r * 0.46, cy + r * 0.16);
    ctx.lineTo(cx - r * 0.16, cy + r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#25241f';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Блик сверху
    ctx.fillStyle = 'rgba(232, 224, 202, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.14, cy - r * 0.26, r * 0.24, r * 0.11, -0.25, 0, Math.PI * 2);
    ctx.fill();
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

  const showGrid = viewOptions?.showGrid !== false;
  const showMoveOnHover = viewOptions?.showMoveOnHover !== false;

  const adapter = visualAdapter || defaultVisualAdapter;
  const m = computeHexMetrics(width, height);
  const active = getActiveUnit(battle);
  const isPlayerTurn = Boolean(active && active.team === 'ally' && !battle.finished && !locked);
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

  // Предпросмотр дальности при наведении на переключатель «Ближняя / Дальняя»
  const previewStance = isPlayerTurn ? battle.hoverStancePreview || null : null;
  const previewMeleeReach = new Set();
  const previewMeleeStrike = new Set();
  const previewRangedRange = new Set();
  const previewTargetIds = new Set();
  if (previewStance === 'melee' && active) {
    const reachMap = getUnitReachableHexes(battle, active);
    for (const k of reachMap.keys()) previewMeleeReach.add(k);
    const seedHexes = [{ q: active.q, r: active.r }];
    for (const k of reachMap.keys()) {
      const [qStr, rStr] = k.split(',');
      seedHexes.push({ q: Number(qStr), r: Number(rStr) });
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
    const maxR = Math.max(active.range || 1, active.rangedRange || 24);
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let q = 0; q < HEX_COLS; q++) {
        if (hexDistance(active, { q, r }) <= maxR) {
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
    const hu = battle.units.find(
      (u) => u.alive && u.q === battle.hoverHex.q && u.r === battle.hoverHex.r
    );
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
      const hoveredEnemy = battle.units.find(
        (u) => u.alive && u.q === battle.hoverHex.q && u.r === battle.hoverHex.r && rangedIds.has(u.id)
      );
      if (hoveredEnemy) {
        rangedLineTarget = hoveredEnemy;
        const rMode = battle.activeRangedMode || active.perks?.ranged?.mode || 'line';
        const rRank = active.perks?.rangedSkills?.[rMode] || active.perks?.ranged?.rank || 1;
        for (const hx of getRangedAffectedHexes(active, hoveredEnemy, { mode: rMode, rank: rRank })) {
          rangedPreviewSet.add(hexKey(hx.q, hx.r));
        }
      }
    } else if (battle.modeAction === 'move_attack' && stance === 'ranged') {
      const hoveredEnemy = battle.units.find(
        (u) => u.alive && u.q === battle.hoverHex.q && u.r === battle.hoverHex.r && attackIds.has(u.id)
      );
      if (hoveredEnemy) rangedLineTarget = hoveredEnemy;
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
  const hoverApproachKey = hoverApproach ? hexKey(hoverApproach.q, hoverApproach.r) : null;
  const hoverApproachTarget = hoverApproach
    ? battle.units.find((u) => u.alive && u.id === hoverApproach.targetId) || null
    : null;

  // ---------------- ПРОХОД 1: Фон, текстура земли, сетка гексов и кольца аур ----------------
  const backdrop = getArenaBackdrop(width, height);
  ctx.drawImage(backdrop, -16, -16);

  // Subtle bronze/olive hex grid (lets procedural painted earth show through!)
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let q = 0; q < HEX_COLS; q++) {
      const { x, y } = hexToPixel(q, r, m);
      const key = hexKey(q, r);
      const isHover = battle.hoverHex && battle.hoverHex.q === q && battle.hoverHex.r === r;
      const isActiveHex = active && active.q === q && active.r === r && !locked;

      traceHex(ctx, x, y, m.radius * 0.97, m.yScale);

      // Extremely faint alternating warmth when grid is enabled
      if (showGrid) {
        ctx.fillStyle = (q + r) % 2 === 0 ? 'rgba(220, 200, 148, 0.035)' : 'rgba(22, 28, 16, 0.045)';
        ctx.fill();
      }

      // Passive hero aura hex tint
      for (const au of battle.units) {
        if (!au.alive || au.auraSuspended) continue;
        const auras = getHeroActiveAuras(au);
        for (const aura of auras) {
          const rad = getAuraRadius(aura);
          if (hexDistance(au, { q, r }) <= rad) {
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
        ctx.fillStyle = isHover ? 'rgba(130, 238, 162, 0.34)' : 'rgba(118, 224, 152, 0.16)';
        ctx.fill();
      }

      if (hoverApproachKey === key) {
        ctx.fillStyle = 'rgba(248, 212, 92, 0.42)';
        ctx.fill();
      }

      if (rangedPreviewSet.has(key)) {
        ctx.fillStyle = 'rgba(255, 168, 72, 0.34)';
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
      if (hoverApproachKey === key) {
        ctx.strokeStyle = 'rgba(255, 236, 146, 0.98)';
        ctx.lineWidth = 2.6;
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
        ctx.strokeStyle = 'rgba(138, 232, 168, 0.48)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      } else if (hoveredMoveUnit && hoveredMoveMap.has(key)) {
        ctx.strokeStyle =
          hoveredMoveUnit.team === 'ally' ? 'rgba(128, 192, 255, 0.5)' : 'rgba(248, 174, 96, 0.56)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (showGrid) {
        ctx.strokeStyle = 'rgba(172, 154, 104, 0.42)';
        ctx.lineWidth = 1.1;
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

    const isHover = battle.hoverHex && battle.hoverHex.q === u.q && battle.hoverHex.r === u.r;
    const { x, y } = hexToPixel(u.q, u.r, m);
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
      const beneficial = u.team === 'ally';
      ctx.fillStyle = beneficial
        ? isHover ? 'rgba(98, 190, 255, 0.42)' : 'rgba(96, 178, 245, 0.22)'
        : isHover ? 'rgba(212, 134, 255, 0.44)' : 'rgba(196, 122, 242, 0.24)';
      ctx.fill();
      ctx.strokeStyle = beneficial ? '#b8e2ff' : '#e6bdff';
    }
    ctx.lineWidth = isHover || previewTargetIds.has(u.id) ? 2.8 : 2;
    ctx.stroke();
  }

  // Passive aura radius rings + subtle buff/debuff floor ellipses
  const aliveUnits = battle.units.filter((u) => u.alive);
  for (const u of aliveUnits) {
    const vis = getUnitVisual(animator, u);
    const { x, y } = hexToPixel(vis.q, vis.r, m);
    const footY = y + m.radius * 0.26;

    const auras = u.auraSuspended ? [] : getHeroActiveAuras(u);
    auras.forEach((aura, idx) => {
      const rad = getAuraRadius(aura);
      const rx = m.radius * (rad * 1.72 + 0.55 + idx * 0.1);
      const ry = rx * m.yScale * 0.88;
      ctx.save();
      ctx.strokeStyle = getAuraColor(aura);
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.ellipse(x, y + m.radius * 0.14, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    });

    if (u.unitKind === 'support') {
      const auraColor = u.skillType === 'debuff_enemy' ? 'rgba(196, 122, 245, 0.45)' : 'rgba(242, 202, 107, 0.45)';
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, footY, m.radius * 0.52, m.radius * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (u.buffs.length > 0) {
      ctx.strokeStyle = 'rgba(122, 188, 255, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, footY, m.radius * 0.58, m.radius * 0.23, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (u.debuffs.length > 0) {
      ctx.strokeStyle = 'rgba(212, 128, 255, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, footY, m.radius * 0.5, m.radius * 0.19, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Синхронизируем позиции, экипировку и вспышки попадания через UnitVisualAdapter
  const spriteDrawSize = m.radius * 2.05;
  const resolveVisPixel = (vis, u) => {
    if (vis.moveFrom && vis.moveTo) {
      const a = hexToPixel(vis.moveFrom.q, vis.moveFrom.r, m);
      const b = hexToPixel(vis.moveTo.q, vis.moveTo.r, m);
      const t = Math.max(0, Math.min(1, vis.moveT || 0));
      const hop = vis.isMoving ? Math.sin(t * Math.PI) * m.radius * 0.14 : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - hop };
    }
    return hexToPixel(vis.q ?? u.q, vis.r ?? u.r, m);
  };
  const unitEntries = aliveUnits.map((u) => {
    const vis = getUnitVisual(animator, u);
    const { x, y } = resolveVisPixel(vis, u);
    const footY = y + m.radius * 0.26;
    const facing = vis.facing ?? (u.team === 'enemy' ? -1 : 1);

    adapter.syncEquipment(u);
    adapter.setPosition(u.id, x, footY, { facing, drawSize: spriteDrawSize });
    if (vis.hitFlash > 0) {
      adapter.triggerEffect(u.id, 'hit', { intensity: vis.hitFlash });
    } else {
      adapter.triggerEffect(u.id, 'clear');
    }

    return { unit: u, vis, x, footY, facing };
  });

  // ---------------- ПРОХОД 2: Препятствия, статичные цельные спрайты и снаряды/лучи ----------------
  const depthItems = [
    ...obstacles.map((o) => {
      const p = hexToPixel(o.q, o.r, m);
      const isCover = coverObstacleKeys.has(hexKey(o.q, o.r));
      return {
        sortY: p.y + m.radius * 0.22,
        draw: (c) => drawBattleObstacle(c, p.x, p.y, m.radius, m.yScale, o.kind, isCover),
      };
    }),
    ...unitEntries.map((e) => ({
      sortY: e.footY,
      draw: (c) => {
        adapter.render(c, e.unit, {
          x: e.x,
          y: e.footY,
          facing: e.facing,
          drawSize: spriteDrawSize,
          hitFlash: e.vis.hitFlash || 0,
        });
      },
    })),
    ...collectEffectDrawables(animator, m, battle, spriteDrawSize, adapter),
  ];
  depthItems.sort((a, b) => a.sortY - b.sortY);
  for (const item of depthItems) item.draw(ctx);

  // Линия огня для дальней атаки (стрела/луч) с подсветкой укрытий
  if (rangedLineTarget && active) {
    const a = hexToPixel(active.q, active.r, m);
    const b = hexToPixel(rangedLineTarget.q, rangedLineTarget.r, m);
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
  if (hoverApproach && hoverApproachTarget) {
    const fromPt = hexToPixel(hoverApproach.q, hoverApproach.r, m);
    const toPt = hexToPixel(hoverApproachTarget.q, hoverApproachTarget.r, m);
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
