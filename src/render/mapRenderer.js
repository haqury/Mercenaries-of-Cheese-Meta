import { MAP_COLS, MAP_ROWS, OBJECT_TYPES, TILE_TYPES } from '../logic/constants.js';
import { findMapPath } from '../logic/mapLogic.js';
import {
  drawUnitSprite,
  getAltarSprite,
  getCastleSprite,
  getChestSprite,
  getForestClusterSprite,
  getGrassTileSprite,
  getPortalArchSprite,
} from '../sprites.js';

export function computeMapMetrics(width, height) {
  const pad = 16;
  const tileW = Math.floor(Math.min((width - pad * 2) / MAP_COLS, ((height - pad * 2) / MAP_ROWS) * 1.12));
  const tileH = Math.floor(Math.min((height - pad * 2) / MAP_ROWS, tileW / 1.06));
  const size = Math.max(24, Math.min(tileW, tileH));
  const mapW = size * MAP_COLS;
  const mapH = size * MAP_ROWS;
  const offsetX = Math.floor((width - mapW) / 2);
  const offsetY = Math.floor((height - mapH) / 2);
  return { size, mapW, mapH, offsetX, offsetY };
}

export function pixelToMapTile(px, py, m) {
  const x = Math.floor((px - m.offsetX) / m.size);
  const y = Math.floor((py - m.offsetY) / m.size);
  if (x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) return null;
  return { x, y };
}

function isTileType(expedition, x, y, type) {
  if (x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) return false;
  return expedition.tiles[y][x].type === type;
}

function drawAutoRoad(ctx, expedition, x, y, px, py, s) {
  const n = isTileType(expedition, x, y - 1, TILE_TYPES.ROAD);
  const e = isTileType(expedition, x + 1, y, TILE_TYPES.ROAD);
  const so = isTileType(expedition, x, y + 1, TILE_TYPES.ROAD);
  const w = isTileType(expedition, x - 1, y, TILE_TYPES.ROAD);

  // Сначала рисуем подложку травы, чтобы дорога естественно вписывалась
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(getGrassTileSprite((x * 3 + y * 5) % 4), px, py, s, s);

  const cx = px + s * 0.5;
  const cy = py + s * 0.5;
  const rw = Math.max(10, Math.round(s * 0.48));
  const half = rw / 2;

  const paintLayer = (pad, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(cx - half - pad, cy - half - pad, rw + pad * 2, rw + pad * 2);
    if (n) ctx.fillRect(cx - half - pad, py, rw + pad * 2, s * 0.5 + pad);
    if (so) ctx.fillRect(cx - half - pad, cy - pad, rw + pad * 2, s * 0.5 + pad);
    if (w) ctx.fillRect(px, cy - half - pad, s * 0.5 + pad, rw + pad * 2);
    if (e) ctx.fillRect(cx - pad, cy - half - pad, s * 0.5 + pad, rw + pad * 2);
  };

  paintLayer(3, '#574832'); // dirt bank shadow
  paintLayer(1, '#9c8358'); // road edge
  paintLayer(0, '#c4ac7c'); // warm sandy cobblestone center

  // Subtle wagon tracks & stones
  ctx.fillStyle = 'rgba(244, 232, 200, 0.42)';
  ctx.fillRect(Math.round(cx - s * 0.12), Math.round(cy - s * 0.08), 4, 3);
  ctx.fillRect(Math.round(cx + s * 0.06), Math.round(cy + s * 0.1), 4, 3);
  ctx.fillStyle = 'rgba(110, 88, 56, 0.35)';
  if (n || so) ctx.fillRect(Math.round(cx - s * 0.14), py + 2, 2, s - 4);
  if (e || w) ctx.fillRect(px + 2, Math.round(cy + s * 0.1), s - 4, 2);
}

function drawTileBase(ctx, expedition, tile, px, py, s, t) {
  const { x, y } = tile;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (tile.type === TILE_TYPES.ROAD) {
    drawAutoRoad(ctx, expedition, x, y, px, py, s);
  } else if (tile.type === TILE_TYPES.GRASS) {
    ctx.drawImage(getGrassTileSprite(tile.decorSeed % 4), px, py, s, s);
  } else if (tile.type === TILE_TYPES.FOREST) {
    ctx.drawImage(getGrassTileSprite((tile.decorSeed + 1) % 4), px, py, s, s);
    // Darker mossy undergrowth under trees
    ctx.fillStyle = 'rgba(18, 40, 20, 0.34)';
    ctx.beginPath();
    ctx.ellipse(px + s * 0.5, py + s * 0.62, s * 0.46, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(getForestClusterSprite(), px - s * 0.08, py - s * 0.18, s * 1.16, s * 1.16);
  } else if (tile.type === TILE_TYPES.MOUNTAIN) {
    ctx.drawImage(getGrassTileSprite(2), px, py, s, s);
    // Multi-tone rocky strata
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(px + s * 0.54, py + s * 0.78, s * 0.44, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#535854';
    ctx.beginPath();
    ctx.moveTo(px + s * 0.08, py + s * 0.88);
    ctx.lineTo(px + s * 0.46, py + s * 0.1);
    ctx.lineTo(px + s * 0.92, py + s * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7e857e';
    ctx.beginPath();
    ctx.moveTo(px + s * 0.46, py + s * 0.1);
    ctx.lineTo(px + s * 0.58, py + s * 0.88);
    ctx.lineTo(px + s * 0.08, py + s * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e3e8e4';
    ctx.beginPath();
    ctx.moveTo(px + s * 0.46, py + s * 0.1);
    ctx.lineTo(px + s * 0.6, py + s * 0.38);
    ctx.lineTo(px + s * 0.33, py + s * 0.35);
    ctx.closePath();
    ctx.fill();
  } else if (tile.type === TILE_TYPES.WATER) {
    ctx.fillStyle = '#204f73';
    ctx.fillRect(px, py, s, s);
    ctx.fillStyle = '#2c6894';
    ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
    // Shoreline foam where touching land
    ctx.fillStyle = 'rgba(182, 224, 245, 0.55)';
    if (!isTileType(expedition, x, y - 1, TILE_TYPES.WATER)) ctx.fillRect(px, py, s, 3);
    if (!isTileType(expedition, x, y + 1, TILE_TYPES.WATER)) ctx.fillRect(px, py + s - 3, s, 3);
    if (!isTileType(expedition, x - 1, y, TILE_TYPES.WATER)) ctx.fillRect(px, py, 3, s);
    if (!isTileType(expedition, x + 1, y, TILE_TYPES.WATER)) ctx.fillRect(px + s - 3, py, 3, s);
    // Animated wave glint
    const wave = Math.sin(t * 2.1 + tile.decorSeed) * 3;
    ctx.strokeStyle = 'rgba(165, 218, 248, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + s * 0.16 + wave, py + s * 0.38);
    ctx.lineTo(px + s * 0.48 + wave, py + s * 0.38);
    ctx.moveTo(px + s * 0.4 - wave, py + s * 0.68);
    ctx.lineTo(px + s * 0.78 - wave, py + s * 0.68);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

function drawFlagWave(ctx, x, y, s, captured, t) {
  const wave = Math.sin(t * 5.2 + x * 0.1) * 2.4;
  ctx.strokeStyle = '#332619';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - s * 0.28);
  ctx.stroke();

  ctx.fillStyle = captured ? '#3f84db' : '#8d9196';
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.28);
  ctx.quadraticCurveTo(x + s * 0.14, y - s * 0.24 + wave, x + s * 0.26, y - s * 0.2 + wave * 0.6);
  ctx.lineTo(x, y - s * 0.12);
  ctx.closePath();
  ctx.fill();

  // Gold stripe for captured player castle
  if (captured) {
    ctx.fillStyle = '#f5ca64';
    ctx.fillRect(Math.round(x + 2), Math.round(y - s * 0.22 + wave * 0.35), Math.round(s * 0.15), 2);
  }
}

export function renderMapCanvas(ctx, width, height, expedition, hoverTile, timeSec, travelState = null) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#121611';
  ctx.fillRect(0, 0, width, height);

  const m = computeMapMetrics(width, height);

  // Ornamental timber frame
  ctx.fillStyle = '#2d2419';
  ctx.fillRect(m.offsetX - 9, m.offsetY - 9, m.mapW + 18, m.mapH + 18);
  ctx.strokeStyle = 'rgba(223, 179, 80, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(m.offsetX - 8, m.offsetY - 8, m.mapW + 16, m.mapH + 16);

  // Base terrain layer
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const tile = expedition.tiles[y][x];
      drawTileBase(ctx, expedition, tile, m.offsetX + x * m.size, m.offsetY + y * m.size, m.size, timeSec);
    }
  }

  // Path preview dots
  let hoverPath = null;
  if (hoverTile && !travelState?.active) {
    hoverPath = findMapPath(expedition, hoverTile.x, hoverTile.y);
    if (hoverPath && hoverPath.path.length > 0) {
      let acc = 0;
      for (const step of hoverPath.path) {
        const tile = expedition.tiles[step.y][step.x];
        const stepCost = tile.type === TILE_TYPES.ROAD ? 1 : tile.type === TILE_TYPES.FOREST ? 2 : 1.5;
        acc += stepCost;
        const cx = m.offsetX + (step.x + 0.5) * m.size;
        const cy = m.offsetY + (step.y + 0.5) * m.size;
        const affordable = acc <= expedition.movePoints + 0.001;
        ctx.fillStyle = affordable ? 'rgba(245, 210, 110, 0.94)' : 'rgba(220, 92, 82, 0.8)';
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, m.size * 0.11), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 16, 10, 0.78)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    const hx = m.offsetX + hoverTile.x * m.size;
    const hy = m.offsetY + hoverTile.y * m.size;
    ctx.strokeStyle = hoverPath ? 'rgba(248, 218, 128, 0.94)' : 'rgba(220, 90, 80, 0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 2, hy + 2, m.size - 4, m.size - 4);
  }

  // Selected tile highlight
  if (expedition.selectedTile) {
    const sx = m.offsetX + expedition.selectedTile.x * m.size;
    const sy = m.offsetY + expedition.selectedTile.y * m.size;
    ctx.strokeStyle = 'rgba(126, 216, 152, 0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 3, sy + 3, m.size - 6, m.size - 6);
  }

  // Map Objects (pre-baked multi-part sprites!)
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const obj = expedition.tiles[y][x].object;
      if (!obj) continue;
      const cx = m.offsetX + (x + 0.5) * m.size;
      const cy = m.offsetY + (y + 0.5) * m.size;

      if (obj.type === OBJECT_TYPES.CASTLE) {
        const sp = getCastleSprite(obj.captured, obj.level);
        const w = m.size * 1.24;
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + m.size * 0.34, m.size * 0.48, m.size * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(sp, Math.round(cx - w / 2), Math.round(cy - w * 0.56), Math.round(w), Math.round(w));
        drawFlagWave(ctx, cx, cy - m.size * 0.38 - Math.min(4, (obj.level - 1) * 2), m.size, obj.captured, timeSec);
        if (obj.captured) {
          ctx.fillStyle = 'rgba(18, 22, 18, 0.85)';
          ctx.fillRect(cx - 16, cy + m.size * 0.25, 32, 13);
          ctx.fillStyle = '#f2ca6b';
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`Ур.${obj.level}`, cx, cy + m.size * 0.25 + 10);
        }
      } else if (obj.type === OBJECT_TYPES.ALTAR) {
        const sp = getAltarSprite();
        const w = m.size * 1.06;
        ctx.drawImage(sp, Math.round(cx - w / 2), Math.round(cy - w * 0.54), Math.round(w), Math.round(w));
        // Brazier flicker glow
        const flick = 0.55 + Math.sin(timeSec * 9.5) * 0.22;
        ctx.fillStyle = `rgba(255, 198, 92, ${flick * 0.45})`;
        ctx.beginPath();
        ctx.arc(cx - w * 0.22, cy - w * 0.12, m.size * 0.16, 0, Math.PI * 2);
        ctx.arc(cx + w * 0.22, cy - w * 0.12, m.size * 0.16, 0, Math.PI * 2);
        ctx.fill();
        // Floating emerald crystal
        const bob = Math.sin(timeSec * 3.4) * 2.5;
        ctx.fillStyle = '#73f0a4';
        ctx.beginPath();
        ctx.moveTo(cx, cy - m.size * 0.28 + bob);
        ctx.lineTo(cx + m.size * 0.1, cy - m.size * 0.14 + bob);
        ctx.lineTo(cx, cy + bob);
        ctx.lineTo(cx - m.size * 0.1, cy - m.size * 0.14 + bob);
        ctx.closePath();
        ctx.fill();
      } else if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
        const sp = getChestSprite();
        const w = m.size * 0.84;
        const h = w * (sp.height / sp.width);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + m.size * 0.24, m.size * 0.28, m.size * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(sp, Math.round(cx - w / 2), Math.round(cy - h * 0.55), Math.round(w), Math.round(h));
        // Diagonal glint shimmer
        const shimmer = Math.max(0, Math.sin(timeSec * 3.8 + x + y));
        if (shimmer > 0.6) {
          ctx.fillStyle = `rgba(255, 245, 190, ${(shimmer - 0.6) * 2.2})`;
          ctx.fillRect(cx - 2, cy - h * 0.25, 4, 4);
        }
      } else if (obj.type === OBJECT_TYPES.PORTAL) {
        // Swirling vortex behind arch
        const glow = ctx.createRadialGradient(cx, cy - m.size * 0.04, 4, cx, cy - m.size * 0.04, m.size * 0.48);
        glow.addColorStop(0, 'rgba(138, 212, 255, 0.82)');
        glow.addColorStop(0.6, 'rgba(72, 128, 232, 0.34)');
        glow.addColorStop(1, 'rgba(72, 128, 232, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy - m.size * 0.04, m.size * 0.48, 0, Math.PI * 2);
        ctx.fill();

        const sp = getPortalArchSprite();
        const w = m.size * 1.08;
        ctx.drawImage(sp, Math.round(cx - w / 2), Math.round(cy - w * 0.54), Math.round(w), Math.round(w));

        // Rotating runes inside arch
        ctx.strokeStyle = 'rgba(182, 232, 255, 0.9)';
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 3; i++) {
          const a = timeSec * 2.4 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(cx, cy - m.size * 0.04, m.size * (0.09 + i * 0.05), a, a + Math.PI * 0.72);
          ctx.stroke();
        }
        // Floating rune dots
        for (let i = 0; i < 4; i++) {
          const a = -timeSec * 1.6 + (i * Math.PI) / 2;
          ctx.fillStyle = '#fff5c2';
          ctx.fillRect(
            Math.round(cx + Math.cos(a) * m.size * 0.24 - 1.5),
            Math.round(cy - m.size * 0.04 + Math.sin(a) * m.size * 0.28 - 1.5),
            3,
            3
          );
        }
      } else if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
        const leadTpl = obj.enemy?.units?.[0] || 'bandit';
        drawUnitSprite(
          ctx,
          { id: obj.id, unitKind: 'enemy', enemyTypeId: leadTpl, team: 'enemy' },
          cx,
          cy + m.size * 0.34,
          m.size * 0.96,
          timeSec,
          { facing: -1, anchorFeet: true }
        );
      }
    }
  }

  // Player squad token (uses pre-baked lead hero sprite + smooth movement interpolation!)
  const leadHero = expedition.heroes[0] || { role: 'warrior', id: 'lead', level: 1 };
  const drawX = travelState?.active ? travelState.renderX : expedition.heroPos.x;
  const drawY = travelState?.active ? travelState.renderY : expedition.heroPos.y;
  const facing = travelState?.facing ?? 1;
  const hopLift = travelState?.hopLift ?? 0;

  const hx = m.offsetX + (drawX + 0.5) * m.size;
  const hy = m.offsetY + (drawY + 0.5) * m.size;

  // Golden selection ring under feet
  ctx.strokeStyle = 'rgba(248, 212, 108, 0.92)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(hx, hy + m.size * 0.28, m.size * 0.34, m.size * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();

  drawUnitSprite(
    ctx,
    { ...leadHero, unitKind: 'hero', team: 'ally' },
    hx,
    hy + m.size * 0.28,
    m.size * 1.08,
    timeSec,
    { facing, offsetY: hopLift, anchorFeet: true }
  );

  return { metrics: m, hoverPath };
}
