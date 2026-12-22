import { HEX_COLS, HEX_ROWS } from '../logic/constants.js';
import {
  getActiveUnit,
  getReachableForActive,
  getValidAttackTargets,
  getValidMagicTargets,
  getValidRangedTargets,
  getValidSkillTargets,
} from '../logic/battle.js';
import { computeHexMetrics, hexDistance, hexKey, hexToPixel } from '../logic/hex.js';
import { getAuraColor, getAuraRadius, getRangedAffectedHexes } from '../perks.js';
import { getCameraShakeOffset, getUnitVisual } from '../combat.js';
import { drawUnitShadow, drawUnitSprite, getUnitTipWorldOffset } from '../sprites.js';

const backdropCache = new Map();

export function clearArenaCache() {
  backdropCache.clear();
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
    const hpLabel = `${unit.hp}/${unit.maxHp}`;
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

    // Subtle dark backing & thin bronze border
    ctx.fillStyle = 'rgba(12, 14, 11, 0.86)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.strokeStyle = 'rgba(218, 194, 138, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3);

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

    // Compact numeric HP pill below bar
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12, 15, 11, 0.82)';
    ctx.beginPath();
    ctx.roundRect(Math.round(x - labelW / 2), barY + barH + 2, Math.round(labelW), 12.5, 2.5);
    ctx.fill();
    ctx.fillStyle = unit.team === 'ally' ? '#edf7f0' : '#fceae8';
    ctx.fillText(hpLabel, x, barY + barH + 11.5);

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

function resolveCasterTip(battle, anim, m, spriteDrawSize, casterId, fallbackPos, fallbackYOffset) {
  if (battle && casterId && spriteDrawSize) {
    const caster = battle.units.find((u) => u.id === casterId);
    if (caster) {
      const cVis = getUnitVisual(anim, caster);
      const cBase = hexToPixel(cVis.q ?? caster.q, cVis.r ?? caster.r, m);
      const cFootY = cBase.y + m.radius * 0.26;
      const cFacing = cVis.facing ?? (caster.team === 'enemy' ? -1 : 1);
      const tip = getUnitTipWorldOffset(
        caster,
        spriteDrawSize,
        cVis.animState || 'idle',
        cVis.animPhase ?? 0,
        cFacing
      );
      if (tip) {
        return {
          x: cBase.x + (cVis.offsetX || 0) + tip.dx,
          y: cFootY + (cVis.lift || 0) + tip.dy,
        };
      }
    }
  }
  return { x: fallbackPos.x, y: fallbackPos.y - fallbackYOffset };
}

function collectEffectDrawables(anim, m, timeSec, battle = null, spriteDrawSize = 0) {
  const out = [];
  for (const ef of anim.effects) {
    if (ef.age < 0) continue;
    const p = Math.min(1, ef.age / ef.duration);

    if (ef.type === 'dust') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.28,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.56;
          ctx.fillStyle = '#c9b991';
          ctx.beginPath();
          ctx.arc(pos.x + ef.vx * p, pos.y + m.radius * 0.28 + ef.vy * p, ef.size * (0.8 + p * 0.9), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'footstep') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y - m.radius * 0.4,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.48;
          ctx.fillStyle = '#1b1a12';
          ctx.beginPath();
          ctx.ellipse(pos.x + (ef.side || 1) * 4, pos.y + m.radius * 0.26 + (ef.side || 1) * 2.5, 5.2, 2.4, ef.facing * 0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'runeCircle') {
      const pos = hexToPixel(ef.q, ef.r, m);
      const fade = p < 0.18 ? p / 0.18 : p > 0.78 ? (1 - p) / 0.22 : 1;
      out.push({
        sortY: pos.y - m.radius * 0.18,
        draw: (ctx) => {
          ctx.save();
          ctx.translate(pos.x, pos.y + m.radius * 0.25);
          ctx.scale(1, 0.44);
          ctx.rotate(timeSec * 2.4);
          ctx.globalAlpha = fade * 0.88;
          const rad = m.radius * (0.78 + 0.14 * Math.sin(p * Math.PI));
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.stroke();

          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, rad * 0.74, 0, Math.PI * 2);
          ctx.stroke();

          // Вписанная гексаграмма
          for (let t = 0; t < 2; t++) {
            ctx.beginPath();
            for (let i = 0; i < 3; i++) {
              const a = (i * Math.PI * 2) / 3 + t * (Math.PI / 3);
              const gx = Math.cos(a) * rad * 0.74;
              const gy = Math.sin(a) * rad * 0.74;
              if (i === 0) ctx.moveTo(gx, gy);
              else ctx.lineTo(gx, gy);
            }
            ctx.closePath();
            ctx.stroke();
          }
          ctx.restore();
        },
      });
    } else if (ef.type === 'charge') {
      const pos = hexToPixel(ef.q, ef.r, m);
      const dist = ef.startDist * (1 - p);
      const a = ef.startAngle + p * 2.2;
      const cx = pos.x + Math.cos(a) * dist;
      const cy = pos.y - m.radius * 0.48 + Math.sin(a) * dist * 0.72;
      out.push({
        sortY: pos.y + m.radius * 0.46,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.95;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.55;
          ctx.fillStyle = ef.color;
          ctx.beginPath();
          ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'healPillar') {
      const pos = hexToPixel(ef.q, ef.r, m);
      const fade = Math.sin(p * Math.PI);
      out.push({
        sortY: pos.y + m.radius * 0.28,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = fade * 0.52;
          const pw = m.radius * (0.95 - p * 0.2);
          const ph = m.radius * 3.1;
          const grad = ctx.createLinearGradient(pos.x, pos.y + m.radius * 0.26, pos.x, pos.y - ph);
          grad.addColorStop(0, ef.color || '#6ef2a6');
          grad.addColorStop(0.55, ef.color || '#6ef2a6');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(pos.x - pw / 2, pos.y + m.radius * 0.26 - ph, pw, ph);

          ctx.globalAlpha = fade * 0.45;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(pos.x - pw * 0.16, pos.y + m.radius * 0.26 - ph * 0.85, pw * 0.32, ph * 0.85);
          ctx.restore();
        },
      });
    } else if (ef.type === 'slash') {
      const pos = hexToPixel(ef.to.q, ef.to.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.42,
        draw: (ctx) => {
          ctx.save();
          const a = Math.sin((1 - p) * Math.PI);
          ctx.globalAlpha = a;

          if (ef.slashStyle === 'claw') {
            // Тройной след когтей лютоволка
            for (let c = -1; c <= 1; c++) {
              const ox = pos.x + c * 9;
              const oy = pos.y - m.radius * 0.34 + c * 5;
              ctx.strokeStyle = '#ff6b61';
              ctx.lineWidth = 4.6 * (1 - p * 0.45);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(ox - ef.facing * 20, oy - 16);
              ctx.quadraticCurveTo(ox + ef.facing * 4, oy - 2, ox + ef.facing * 22, oy + 18);
              ctx.stroke();
              ctx.strokeStyle = '#fff5f2';
              ctx.lineWidth = 1.9 * (1 - p * 0.4);
              ctx.stroke();
            }
          } else if (ef.slashStyle === 'dagger') {
            // Быстрый узкий укол по оси цели (без широкой дуги); встречный для offHand
            const isOff = Boolean(ef.offHandThrust);
            const yShift = isOff ? 7 : -6;
            const startX = pos.x - ef.facing * m.radius * 0.72;
            const endX = pos.x + ef.facing * m.radius * (0.28 + p * 0.46);
            const startY = pos.y - m.radius * 0.24 + yShift + (isOff ? -3 : 3);
            const endY = pos.y - m.radius * 0.24 + yShift + (isOff ? 3 : -3);

            ctx.lineCap = 'round';
            ctx.strokeStyle = isOff ? '#9be0ff' : ef.isSkill ? '#ffe078' : '#e6eef5';
            ctx.lineWidth = (ef.isSkill ? 5.2 : 3.8) * (1 - p * 0.55);
            ctx.beginPath();
            ctx.moveTo(startX + (endX - startX) * p * 0.45, startY + (endY - startY) * p * 0.45);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = (ef.isSkill ? 2.4 : 1.7) * (1 - p * 0.5);
            ctx.beginPath();
            ctx.moveTo(startX + (endX - startX) * p * 0.62, startY + (endY - startY) * p * 0.62);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            if (p < 0.65) {
              const fp = p / 0.65;
              const starR = m.radius * (0.2 + fp * 0.22);
              ctx.fillStyle = isOff ? '#dff6ff' : '#ffffff';
              ctx.globalAlpha = (1 - fp) * 0.96;
              ctx.beginPath();
              ctx.moveTo(endX, endY - starR);
              ctx.lineTo(endX + starR * 0.24, endY - starR * 0.24);
              ctx.lineTo(endX + starR, endY);
              ctx.lineTo(endX + starR * 0.24, endY + starR * 0.24);
              ctx.lineTo(endX, endY + starR);
              ctx.lineTo(endX - starR * 0.24, endY + starR * 0.24);
              ctx.lineTo(endX - starR, endY);
              ctx.lineTo(endX - starR * 0.24, endY - starR * 0.24);
              ctx.closePath();
              ctx.fill();
            }
          } else {
            const isHeavy = ef.slashStyle === 'heavy';
            const startA = ef.facing > 0 ? -Math.PI * 0.92 : -Math.PI * 0.08;
            const endA = ef.facing > 0 ? Math.PI * 0.46 : -Math.PI * 1.46;
            const arcR = m.radius * ((isHeavy ? 0.82 : 0.68) + p * 0.46);

            // Внешний цветной след клинка
            ctx.strokeStyle = isHeavy ? '#ff7d4f' : ef.isSkill ? '#ffbe4f' : '#f2ca7e';
            ctx.lineWidth = (isHeavy ? 13 : ef.isSkill ? 11 : 8) * (1 - p * 0.42);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(pos.x, pos.y - m.radius * 0.24, arcR, startA, endA, ef.facing < 0);
            ctx.stroke();

            // Яркая белая сердцевина дуги
            ctx.strokeStyle = ef.isSkill ? '#fff6b8' : '#ffffff';
            ctx.lineWidth = (isHeavy ? 5.5 : ef.isSkill ? 4.8 : 3.4) * (1 - p * 0.35);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y - m.radius * 0.24, arcR + 1, startA, endA, ef.facing < 0);
            ctx.stroke();

            if (p < 0.58) {
              const fp = p / 0.58;
              const starR = m.radius * ((isHeavy ? 0.46 : 0.36) + fp * 0.45);
              ctx.fillStyle = isHeavy ? '#ffd6a1' : ef.isSkill ? '#ffe994' : '#ffffff';
              ctx.globalAlpha = (1 - fp) * 0.94;
              ctx.beginPath();
              ctx.moveTo(pos.x, pos.y - m.radius * 0.24 - starR);
              ctx.lineTo(pos.x + starR * 0.22, pos.y - m.radius * 0.24 - starR * 0.22);
              ctx.lineTo(pos.x + starR, pos.y - m.radius * 0.24);
              ctx.lineTo(pos.x + starR * 0.22, pos.y - m.radius * 0.24 + starR * 0.22);
              ctx.lineTo(pos.x, pos.y - m.radius * 0.24 + starR);
              ctx.lineTo(pos.x - starR * 0.22, pos.y - m.radius * 0.24 + starR * 0.22);
              ctx.lineTo(pos.x - starR, pos.y - m.radius * 0.24);
              ctx.lineTo(pos.x - starR * 0.22, pos.y - m.radius * 0.24 - starR * 0.22);
              ctx.closePath();
              ctx.fill();
            }
          }
          ctx.restore();
        },
      });
    } else if (ef.type === 'spark') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.44,
        draw: (ctx) => {
          const sx = pos.x + ef.vx * p;
          const sy = pos.y - m.radius * 0.24 + ef.vy * p + p * p * 26;
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - p * p);
          ctx.fillStyle = ef.color || '#fff3d6';
          ctx.beginPath();
          ctx.arc(sx, sy, ef.size * (1 - p * 0.55), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'projectile') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const b = hexToPixel(ef.to.q, ef.to.r, m);
      const startPt = resolveCasterTip(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.42);
      const endY = b.y - m.radius * 0.36;
      const arcH = ef.arrow ? 18 : 14;
      const px = startPt.x + (b.x - startPt.x) * p;
      const py = startPt.y + (endY - startPt.y) * p - Math.sin(p * Math.PI) * arcH;
      const angle = Math.atan2(endY - startPt.y - Math.cos(p * Math.PI) * Math.PI * arcH, b.x - startPt.x);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.46,
        draw: (ctx) => {
          ctx.save();
          if (ef.arrow) {
            // Ветровой шлейф позади стрелы
            ctx.strokeStyle = ef.isSkill ? 'rgba(255, 224, 120, 0.7)' : 'rgba(242, 232, 200, 0.52)';
            ctx.lineWidth = ef.isSkill ? 4 : 2.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(px - Math.cos(angle) * 42, py - Math.sin(angle) * 42);
            ctx.lineTo(px, py);
            ctx.stroke();

            ctx.translate(px, py);
            ctx.rotate(angle);
            // Древко стрелы
            ctx.strokeStyle = ef.isSkill ? '#ffe078' : '#7a5230';
            ctx.lineWidth = ef.isSkill ? 3.2 : 2.6;
            ctx.beginPath();
            ctx.moveTo(-22, 0);
            ctx.lineTo(12, 0);
            ctx.stroke();

            // Стальной/золотой наконечник
            ctx.fillStyle = ef.isSkill ? '#fff6bd' : '#e4eaed';
            ctx.beginPath();
            ctx.moveTo(19, 0);
            ctx.lineTo(9, -4.5);
            ctx.lineTo(11, 0);
            ctx.lineTo(9, 4.5);
            ctx.closePath();
            ctx.fill();

            // Оперение
            ctx.fillStyle = ef.isSkill ? '#f29f38' : '#c95c48';
            ctx.beginPath();
            ctx.moveTo(-22, 0);
            ctx.lineTo(-16, -5);
            ctx.lineTo(-12, 0);
            ctx.lineTo(-16, 5);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.strokeStyle = ef.color;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = 4.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(px - (b.x - a.x) * 0.16, py - (b.y - a.y) * 0.16);
            ctx.lineTo(px, py);
            ctx.stroke();
            ctx.globalAlpha = 1;
            const glow = ctx.createRadialGradient(px, py, 1, px, py, 14);
            glow.addColorStop(0, '#ffffff');
            glow.addColorStop(0.45, ef.color);
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(px, py, 14, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        },
      });
    } else if (ef.type === 'beam') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const startPt = resolveCasterTip(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.24);
      const last = ef.hexes[ef.hexes.length - 1] || ef.from;
      const b = hexToPixel(last.q, last.r, m);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.42,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = Math.sin((1 - p) * Math.PI);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 7.5 * (1 - p * 0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(startPt.x, startPt.y);
          ctx.lineTo(b.x, b.y - m.radius * 0.24);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.6;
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
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y, m.radius * (0.6 + p * 1.9), m.radius * (0.45 + p * 1.4) * m.yScale, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = ef.color;
          ctx.globalAlpha = (1 - p) * 0.24;
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'healRing') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.22,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = 1 - p;
          ctx.strokeStyle = p < 0.5 ? '#7ef5aa' : '#ffe37a';
          ctx.lineWidth = 3.5 * (1 - p * 0.5);
          ctx.beginPath();
          ctx.ellipse(
            pos.x,
            pos.y + m.radius * 0.24,
            m.radius * (0.35 + p * 0.72),
            m.radius * (0.16 + p * 0.34),
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        },
      });
    } else if (ef.type === 'particle') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.38,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.95;
          ctx.fillStyle = ef.color;
          ctx.beginPath();
          ctx.arc(pos.x + ef.ox, pos.y + ef.oy + ef.vy * p, ef.size * 0.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (ef.type === 'buffRing') {
      const pos = hexToPixel(ef.q, ef.r, m);
      out.push({
        sortY: pos.y + m.radius * 0.22,
        draw: (ctx) => {
          ctx.save();
          ctx.globalAlpha = (1 - p * 0.85) * 0.9;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(
            pos.x,
            pos.y + m.radius * 0.24,
            m.radius * (0.42 + p * 0.52),
            m.radius * (0.2 + p * 0.24),
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          for (let i = 0; i < 4; i++) {
            const a = timeSec * 4 + (i * Math.PI) / 2;
            ctx.fillStyle = ef.color;
            ctx.beginPath();
            ctx.arc(pos.x + Math.cos(a) * m.radius * 0.55, pos.y + m.radius * 0.24 + Math.sin(a) * m.radius * 0.25, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        },
      });
    } else if (ef.type === 'tether') {
      const a = hexToPixel(ef.from.q, ef.from.r, m);
      const startPt = resolveCasterTip(battle, anim, m, spriteDrawSize, ef.casterId, a, m.radius * 0.25);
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
            Math.min(startPt.y, b.y - m.radius * 0.25) - m.radius * 0.72,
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
      const my = Math.min(a.y, b.y) - m.radius * 1.1;
      const inv = 1 - p;
      const sx = inv * inv * a.x + 2 * inv * p * mx + p * p * b.x;
      const sy = inv * inv * (a.y - m.radius * 0.25) + 2 * inv * p * my + p * p * (b.y - m.radius * 0.25);
      out.push({
        sortY: Math.max(a.y, b.y) + m.radius * 0.5,
        draw: (ctx) => {
          ctx.save();
          const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, 11);
          g.addColorStop(0, '#fff9d6');
          g.addColorStop(0.45, '#ffd966');
          g.addColorStop(1, 'rgba(255, 210, 90, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(247, 207, 102, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y - m.radius * 0.25);
          ctx.quadraticCurveTo(mx, my, sx, sy);
          ctx.stroke();
          ctx.restore();
        },
      });
    }
  }
  return out;
}

// =====================================================================
//  ОСНОВНОЙ РЕНДЕР БОЕВОЙ СЦЕНЫ (СТРОГО В 4 ПРОХОДА)
// =====================================================================
export function renderBattleCanvas(ctx, width, height, battle, animator, timeSec, locked = false) {
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const shake = getCameraShakeOffset(animator);
  ctx.save();
  ctx.translate(shake.dx, shake.dy);

  const m = computeHexMetrics(width, height);
  const active = getActiveUnit(battle);
  const isPlayerTurn = Boolean(active && active.team === 'ally' && !battle.finished && !locked);

  const reachable = isPlayerTurn && battle.modeAction === 'move_attack' ? getReachableForActive(battle) : new Map();
  const attackIds = new Set(
    isPlayerTurn && battle.modeAction === 'move_attack' ? getValidAttackTargets(battle, active).map((u) => u.id) : []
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

  const rangedPreviewSet = new Set();
  if (isPlayerTurn && battle.modeAction === 'ranged' && battle.hoverHex) {
    const hoveredEnemy = battle.units.find(
      (u) => u.alive && u.q === battle.hoverHex.q && u.r === battle.hoverHex.r && rangedIds.has(u.id)
    );
    if (hoveredEnemy) {
      for (const hx of getRangedAffectedHexes(active, hoveredEnemy, active.perks.ranged)) {
        rangedPreviewSet.add(hexKey(hx.q, hx.r));
      }
    }
  }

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

      // Extremely faint alternating warmth so terrain stays rich & natural
      ctx.fillStyle = (q + r) % 2 === 0 ? 'rgba(220, 200, 148, 0.03)' : 'rgba(22, 28, 16, 0.04)';
      ctx.fill();

      // Passive hero aura hex tint
      for (const au of battle.units) {
        if (!au.alive || !au.perks?.aura || au.perks.aura.rank <= 0) continue;
        const rad = getAuraRadius(au.perks.aura);
        if (hexDistance(au, { q, r }) <= rad) {
          ctx.save();
          ctx.globalAlpha = 0.13;
          ctx.fillStyle = getAuraColor(au.perks.aura);
          ctx.fill();
          ctx.restore();
        }
      }

      if (reachable.has(key)) {
        ctx.fillStyle = isHover ? 'rgba(130, 238, 162, 0.34)' : 'rgba(118, 224, 152, 0.16)';
        ctx.fill();
      }

      if (rangedPreviewSet.has(key)) {
        ctx.fillStyle = 'rgba(255, 168, 72, 0.34)';
        ctx.fill();
      }

      if (isActiveHex) {
        ctx.fillStyle = 'rgba(248, 208, 102, 0.22)';
        ctx.fill();
      }

      // Subtle translucent dark-olive / bronze outline; bright only when interactive/hovered
      if (rangedPreviewSet.has(key)) {
        ctx.strokeStyle = 'rgba(255, 224, 128, 0.95)';
        ctx.lineWidth = 2.2;
      } else if (isActiveHex) {
        ctx.strokeStyle = 'rgba(248, 214, 114, 0.88)';
        ctx.lineWidth = 2.1;
      } else if (isHover) {
        ctx.strokeStyle = 'rgba(252, 228, 146, 0.9)';
        ctx.lineWidth = 2;
      } else if (reachable.has(key)) {
        ctx.strokeStyle = 'rgba(138, 232, 168, 0.44)';
        ctx.lineWidth = 1.25;
      } else {
        ctx.strokeStyle = 'rgba(112, 102, 68, 0.24)';
        ctx.lineWidth = 1;
      }
      ctx.stroke();
    }
  }

  // Highlight valid attack / ranged / skill / magic target hexes
  for (const u of battle.units) {
    if (!u.alive) continue;
    const isAtk = attackIds.has(u.id) || rangedIds.has(u.id);
    const isSkill = skillIds.has(u.id) || magicIds.has(u.id);
    if (!isAtk && !isSkill) continue;

    const isHover = battle.hoverHex && battle.hoverHex.q === u.q && battle.hoverHex.r === u.r;
    const { x, y } = hexToPixel(u.q, u.r, m);
    traceHex(ctx, x, y, m.radius * 0.95, m.yScale);
    if (isAtk) {
      ctx.fillStyle = isHover ? 'rgba(232, 82, 74, 0.42)' : 'rgba(218, 76, 68, 0.22)';
      ctx.fill();
      ctx.strokeStyle = isHover ? '#fff0d6' : 'rgba(255, 118, 108, 0.88)';
    } else {
      const beneficial = u.team === 'ally';
      ctx.fillStyle = beneficial
        ? isHover ? 'rgba(98, 190, 255, 0.42)' : 'rgba(96, 178, 245, 0.22)'
        : isHover ? 'rgba(212, 134, 255, 0.44)' : 'rgba(196, 122, 242, 0.24)';
      ctx.fill();
      ctx.strokeStyle = beneficial ? '#b8e2ff' : '#e6bdff';
    }
    ctx.lineWidth = isHover ? 2.8 : 2;
    ctx.stroke();
  }

  // Passive aura radius rings + subtle buff/debuff floor ellipses
  const aliveUnits = battle.units.filter((u) => u.alive);
  for (const u of aliveUnits) {
    const vis = getUnitVisual(animator, u);
    const { x, y } = hexToPixel(vis.q, vis.r, m);
    const footY = y + m.radius * 0.26;

    if (u.perks?.aura && u.perks.aura.rank > 0) {
      const rad = getAuraRadius(u.perks.aura);
      const rx = m.radius * (rad * 1.72 + 0.55);
      const ry = rx * m.yScale * 0.88;
      ctx.save();
      ctx.strokeStyle = getAuraColor(u.perks.aura);
      ctx.globalAlpha = 0.48 + Math.sin(timeSec * 2.8) * 0.14;
      ctx.lineWidth = 1.9;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.ellipse(x, y + m.radius * 0.14, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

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

  // Prepare unit render metrics once for Passes 2, 3 & 4
  const spriteDrawSize = m.radius * 2.05;
  const unitEntries = aliveUnits.map((u) => {
    const vis = getUnitVisual(animator, u);
    const { x, y } = hexToPixel(vis.q, vis.r, m);
    const footY = y + m.radius * 0.26;
    return { unit: u, vis, x, footY };
  });

  const corpseEntries = (animator.corpses || [])
    .filter((c) => c.age >= 0 && c.age < c.dur)
    .map((c) => {
      const { x, y } = hexToPixel(c.q, c.r, m);
      const footY = y + m.radius * 0.26;
      return {
        unit: c.unit,
        x,
        footY,
        facing: c.facing,
        offsetX: 0,
        offsetY: 0,
        tilt: 0,
        scaleX: 1,
        scaleY: 1,
        animState: 'death',
        animPhase: c.animPhase ?? 0,
        darken: c.darken ?? 0,
        hitFlash: c.hitFlash ?? 0,
        alpha: c.alpha ?? 1,
      };
    });

  // ---------------- ПРОХОД 2: Косые и контактные тени всех бойцов ----------------
  for (const e of unitEntries) {
    drawUnitShadow(ctx, e.unit, e.x, e.footY, spriteDrawSize, {
      facing: e.vis.facing ?? (e.unit.team === 'enemy' ? -1 : 1),
      pose: e.vis.pose || 'idle',
      animState: e.vis.animState || 'idle',
      animPhase: e.vis.animPhase,
      offsetX: e.vis.offsetX || 0,
      offsetY: e.vis.lift || 0,
      scaleX: e.vis.scaleX ?? 1,
      scaleY: e.vis.scaleY ?? 1,
      tilt: e.vis.tilt || 0,
    });
  }
  for (const ce of corpseEntries) {
    drawUnitShadow(ctx, ce.unit, ce.x, ce.footY, spriteDrawSize, {
      facing: ce.facing,
      animState: ce.animState,
      animPhase: ce.animPhase,
      offsetX: ce.offsetX,
      offsetY: ce.offsetY,
      scaleX: ce.scaleX,
      scaleY: ce.scaleY,
      tilt: ce.tilt,
      alpha: ce.alpha,
    });
  }

  // ---------------- ПРОХОД 3: Спрайты бойцов, шлейф ходьбы, падающие тела и снаряды ----------------
  const moveTrailItems = [];
  for (const e of unitEntries) {
    if (e.vis.mode === 'move' && Array.isArray(e.vis.trail)) {
      e.vis.trail.forEach((tr, idx) => {
        const tp = hexToPixel(tr.q, tr.r, m);
        const tFootY = tp.y + m.radius * 0.26;
        const alpha = (0.14 + idx * 0.08) * Math.max(0, 1 - tr.age * 2.4);
        if (alpha <= 0.02) return;
        moveTrailItems.push({
          sortY: tFootY - 1,
          draw: (c) =>
            drawUnitSprite(c, e.unit, tp.x, tFootY, spriteDrawSize, timeSec, {
              anchorFeet: true,
              skipShadow: true,
              noBreath: true,
              facing: e.vis.facing ?? (e.unit.team === 'enemy' ? -1 : 1),
              animState: 'move',
              animPhase: e.vis.animPhase ?? 0,
              alpha,
            }),
        });
      });
    }
  }

  const depthItems = [
    ...moveTrailItems,
    ...unitEntries.map((e) => ({
      sortY: e.footY,
      draw: (c) => {
        if (e.vis.castGlow > 0.02 && e.vis.castColor) {
          c.save();
          const gr = m.radius * (1.05 + e.vis.castGlow * 0.55);
          const glow = c.createRadialGradient(
            e.x,
            e.footY - m.radius * 0.58 + (e.vis.lift || 0),
            2,
            e.x,
            e.footY - m.radius * 0.58 + (e.vis.lift || 0),
            gr
          );
          glow.addColorStop(0, e.vis.castColor);
          glow.addColorStop(1, 'rgba(0,0,0,0)');
          c.globalAlpha = 0.48 * e.vis.castGlow;
          c.fillStyle = glow;
          c.beginPath();
          c.arc(e.x, e.footY - m.radius * 0.58 + (e.vis.lift || 0), gr, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        drawUnitSprite(c, e.unit, e.x, e.footY, spriteDrawSize, timeSec, {
          anchorFeet: true,
          skipShadow: true,
          pose: e.vis.pose || 'idle',
          animState: e.vis.animState || 'idle',
          animPhase: e.vis.animPhase,
          facing: e.vis.facing ?? (e.unit.team === 'enemy' ? -1 : 1),
          offsetX: e.vis.offsetX || 0,
          offsetY: e.vis.lift || 0,
          scaleX: e.vis.scaleX ?? 1,
          scaleY: e.vis.scaleY ?? 1,
          tilt: e.vis.tilt || 0,
          hitFlash: e.vis.hitFlash || 0,
          darken: e.vis.darken || 0,
        });
      },
    })),
    ...corpseEntries.map((ce) => ({
      sortY: ce.footY - 0.5,
      draw: (c) =>
        drawUnitSprite(c, ce.unit, ce.x, ce.footY, spriteDrawSize, timeSec, {
          anchorFeet: true,
          skipShadow: true,
          noBreath: true,
          animState: ce.animState,
          animPhase: ce.animPhase,
          facing: ce.facing,
          offsetX: ce.offsetX,
          offsetY: ce.offsetY,
          scaleX: ce.scaleX,
          scaleY: ce.scaleY,
          tilt: ce.tilt,
          hitFlash: ce.hitFlash,
          darken: ce.darken,
          alpha: ce.alpha,
        }),
    })),
    ...collectEffectDrawables(animator, m, timeSec, battle, spriteDrawSize),
  ];
  depthItems.sort((a, b) => a.sortY - b.sortY);
  for (const item of depthItems) item.draw(ctx);

  // ---------------- ПРОХОД 4: Компактные полоски HP и значки эффектов поверх всех фигур ----------------
  drawUnitHudOverlay(ctx, unitEntries, m.radius, height);

  // Всплывающий урон / лечение / опыт
  for (const ft of animator.floatTexts) {
    if (ft.age < 0) continue;
    const progress = Math.min(1, ft.age / ft.duration);
    const alpha = Math.max(0, 1 - progress * progress);
    const { x, y } = hexToPixel(ft.q, ft.r, m);
    const fy = y - m.radius * 1.15 + (ft.extraY || 0) - progress * 30;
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

  ctx.restore();
  return m;
}
