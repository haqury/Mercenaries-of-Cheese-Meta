import { OBJECT_TYPES, TILE_TYPES } from '../logic/constants.js';
import { getEnemyThreatInfo } from '../logic/mapGen.js';
import { findMapPath, getActiveSquad, getSquadAt, getStepCost, getValidSplitTiles } from '../logic/mapLogic.js';
import { drawUnitSprite } from '../sprites.js';

// ---------- Детерминированный шум и хэши (единый бесшовный ландшафт без шахматки) ----------
function hash2(x, y, seed = 1) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, y, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);
  const v00 = hash2(xi, yi, seed);
  const v10 = hash2(xi + 1, yi, seed);
  const v01 = hash2(xi, yi + 1, seed);
  const v11 = hash2(xi + 1, yi + 1, seed);
  const a = v00 + (v10 - v00) * xf;
  const b = v01 + (v11 - v01) * xf;
  return a + (b - a) * yf;
}

function fbm(x, y, seed = 1) {
  return (
    valueNoise2D(x, y, seed) * 0.56 +
    valueNoise2D(x * 2.07 + 13.7, y * 2.07 - 9.3, seed + 17) * 0.29 +
    valueNoise2D(x * 4.19 - 5.1, y * 4.19 + 21.4, seed + 37) * 0.15
  );
}

function expSeedOf(expedition) {
  const id = String(expedition?.id || 'exp_default');
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getTile(expedition, x, y) {
  if (!expedition || x < 0 || y < 0 || x >= expedition.cols || y >= expedition.rows) return null;
  return expedition.tiles[y][x];
}

function isTileType(expedition, x, y, type) {
  const t = getTile(expedition, x, y);
  return Boolean(t && t.type === type);
}

// ---------- Камера и строгая математика координат (единый источник истины) ----------
export function clampCamera(expedition, viewW, viewH) {
  if (!expedition) return { x: 0, y: 0, tileSize: 48 };
  if (!expedition.camera) {
    const sq = getActiveSquad(expedition);
    expedition.camera = { x: sq?.x ?? 0, y: sq?.y ?? 0, tileSize: 48 };
  }
  const cam = expedition.camera;
  cam.tileSize = Math.max(24, Math.min(64, Math.round(cam.tileSize || 48)));
  const cols = expedition.cols;
  const rows = expedition.rows;
  const halfCols = viewW / (2 * cam.tileSize);
  const halfRows = viewH / (2 * cam.tileSize);

  if (halfCols * 2 >= cols) {
    cam.x = cols / 2;
  } else {
    cam.x = Math.max(halfCols - 0.5, Math.min(cols - halfCols + 0.5, cam.x));
  }
  if (halfRows * 2 >= rows) {
    cam.y = rows / 2;
  } else {
    cam.y = Math.max(halfRows - 0.5, Math.min(rows - halfRows + 0.5, cam.y));
  }
  return cam;
}

export function computeMapMetrics(width, height, expedition) {
  const cols = expedition?.cols || 72;
  const rows = expedition?.rows || 72;
  const cam = clampCamera(expedition, width, height);
  const size = cam.tileSize;
  const mapW = cols * size;
  const mapH = rows * size;
  const offsetX = Math.floor(width / 2 - cam.x * size);
  const offsetY = Math.floor(height / 2 - cam.y * size);
  const startX = Math.max(0, Math.floor(-offsetX / size) - 1);
  const endX = Math.min(cols - 1, Math.ceil((width - offsetX) / size) + 1);
  const startY = Math.max(0, Math.floor(-offsetY / size) - 1);
  const endY = Math.min(rows - 1, Math.ceil((height - offsetY) / size) + 1);
  return { size, mapW, mapH, offsetX, offsetY, startX, endX, startY, endY, cols, rows, cam };
}

export function pixelToMapTile(px, py, m) {
  const x = Math.floor((px - m.offsetX) / m.size);
  const y = Math.floor((py - m.offsetY) / m.size);
  if (x < 0 || y < 0 || x >= m.cols || y >= m.rows) return null;
  return { x, y };
}

// ---------- Кэш запечённого живописного ландшафта (чанки 16×16 для S..XL 144×144) ----------
const CHUNK_TILES = 16;
const CHUNK_TILE_PX = 36;
const MAX_CACHED_CHUNKS = 64;
let cachedExpId = null;
const groundChunkCache = new Map();

function ensureCacheForExpedition(expedition) {
  const id = expedition?.id || 'default';
  if (cachedExpId !== id) {
    groundChunkCache.clear();
    cachedExpId = id;
    minimapLastStamp = 0;
  }
}

function paintSmoothRoadNetwork(ctx, expedition, x0, y0, x1, y1, originX, originY, ts) {
  // Собираем гладкие рёбра и изгибы между соседними тайлами дороги в 3 живописных прохода
  const passes = [
    { width: ts * 0.62, color: 'rgba(54, 38, 22, 0.72)' }, // тёмная земляная кайма
    { width: ts * 0.48, color: '#9c7d4c' }, // утрамбованный суглинок
    { width: ts * 0.28, color: '#c8ac76' }, // солнечная колея
  ];

  const minX = Math.max(0, x0 - 1);
  const minY = Math.max(0, y0 - 1);
  const maxX = Math.min(expedition.cols - 1, x1 + 1);
  const maxY = Math.min(expedition.rows - 1, y1 + 1);

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.fillStyle = pass.color;
    ctx.lineWidth = pass.width;
    ctx.beginPath();

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!isTileType(expedition, x, y, TILE_TYPES.ROAD)) continue;
        const cx = (x - originX + 0.5) * ts;
        const cy = (y - originY + 0.5) * ts;

        const neighbors = [];
        for (const [dx, dy] of dirs) {
          if (isTileType(expedition, x + dx, y + dy, TILE_TYPES.ROAD)) {
            neighbors.push([cx + dx * ts * 0.5, cy + dy * ts * 0.5]);
          }
        }

        if (neighbors.length === 0) {
          ctx.moveTo(cx + pass.width * 0.45, cy);
          ctx.arc(cx, cy, pass.width * 0.45, 0, Math.PI * 2);
        } else if (neighbors.length === 2) {
          // Скругляем повороты квадратичной кривой Безье!
          const [a, b] = neighbors;
          ctx.moveTo(a[0], a[1]);
          ctx.quadraticCurveTo(cx, cy, b[0], b[1]);
        } else {
          for (const [nx, ny] of neighbors) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(nx, ny);
          }
        }
      }
    }
    ctx.stroke();
  }

  // Лёгкие камешки и светлые потёртости вдоль дороги
  for (let y = Math.max(0, y0); y <= Math.min(expedition.rows - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(expedition.cols - 1, x1); x++) {
      if (!isTileType(expedition, x, y, TILE_TYPES.ROAD)) continue;
      const cx = (x - originX + 0.5) * ts;
      const cy = (y - originY + 0.5) * ts;
      const r1 = hash2(x, y, 711);
      const r2 = hash2(x, y, 919);
      ctx.fillStyle = 'rgba(244, 228, 190, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx + (r1 - 0.5) * ts * 0.24, cy + (r2 - 0.5) * ts * 0.24, ts * 0.055, ts * 0.038, r1 * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(72, 54, 34, 0.35)';
      ctx.beginPath();
      ctx.arc(cx + (r2 - 0.5) * ts * 0.32, cy + (r1 - 0.5) * ts * 0.3, Math.max(1, ts * 0.03), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintGroundRegion(ctx, expedition, x0, y0, x1, y1, originX, originY, ts, seed) {
  // 1) Единый базовый живописный градиент луга без чередования квадратов
  const pxW = (x1 - x0 + 1) * ts;
  const pxH = (y1 - y0 + 1) * ts;
  ctx.fillStyle = '#538239';
  ctx.fillRect((x0 - originX) * ts, (y0 - originY) * ts, pxW, pxH);

  // 2) Плавные органические цветовые поля (мох, сочная трава, тёплая земля)
  const sampleStep = 0.5;
  for (let gy = y0 - 0.5; gy <= y1 + 1.0; gy += sampleStep) {
    for (let gx = x0 - 0.5; gx <= x1 + 1.0; gx += sampleStep) {
      const n = fbm(gx * 0.22, gy * 0.22, seed);
      const warm = fbm(gx * 0.14 + 41.2, gy * 0.14 - 19.7, seed + 101);
      const wx = (gx - originX) * ts;
      const wy = (gy - originY) * ts;
      const rad = ts * 0.72;

      if (warm > 0.61) {
        // Тёплые суглинисто-охристые проплешины луга
        const a = Math.min(0.46, (warm - 0.61) * 1.65);
        ctx.fillStyle = `rgba(146, 128, 72, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, rad * 1.1, rad * 0.85, n * 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (n > 0.54) {
        // Солнечные поляны сочной травы
        const a = Math.min(0.42, (n - 0.54) * 1.4);
        ctx.fillStyle = `rgba(128, 174, 72, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, rad, rad * 0.82, warm * 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (n < 0.42) {
        // Глубокий прохладный мох и влажные ложбинки
        const a = Math.min(0.4, (0.42 - n) * 1.5);
        ctx.fillStyle = `rgba(48, 86, 38, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, rad * 1.05, rad * 0.85, n * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3) Мягкий подлесок/тень под лесами и предгорьями (чтобы деревья и горы «врастали» в землю)
  for (let y = Math.max(0, y0 - 1); y <= Math.min(expedition.rows - 1, y1 + 1); y++) {
    for (let x = Math.max(0, x0 - 1); x <= Math.min(expedition.cols - 1, x1 + 1); x++) {
      const t = expedition.tiles[y][x];
      const cx = (x - originX + 0.5) * ts;
      const cy = (y - originY + 0.5) * ts;
      if (t.type === TILE_TYPES.FOREST) {
        ctx.fillStyle = 'rgba(26, 52, 22, 0.58)';
        ctx.beginPath();
        ctx.ellipse(cx + ts * 0.06, cy + ts * 0.14, ts * 0.72, ts * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (t.type === TILE_TYPES.MOUNTAIN) {
        ctx.fillStyle = 'rgba(66, 60, 48, 0.52)';
        ctx.beginPath();
        ctx.ellipse(cx + ts * 0.05, cy + ts * 0.16, ts * 0.74, ts * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 4) Озёра с плавной песчаной береговой линией и глубиной (без квадратных плиток)
  const waterPasses = [
    { pad: ts * 0.16, color: '#ab9464' }, // влажный песок и галька
    { pad: ts * 0.07, color: '#397f96' }, // прибрежная отмель
    { pad: -ts * 0.06, color: '#215880' }, // глубокая вода
  ];
  for (const pass of waterPasses) {
    ctx.fillStyle = pass.color;
    for (let y = Math.max(0, y0 - 1); y <= Math.min(expedition.rows - 1, y1 + 1); y++) {
      for (let x = Math.max(0, x0 - 1); x <= Math.min(expedition.cols - 1, x1 + 1); x++) {
        if (!isTileType(expedition, x, y, TILE_TYPES.WATER)) continue;
        const px = (x - originX) * ts - pass.pad;
        const py = (y - originY) * ts - pass.pad;
        const sz = ts + pass.pad * 2;
        ctx.beginPath();
        ctx.roundRect(px, py, sz, sz, Math.max(2, ts * 0.32));
        ctx.fill();
      }
    }
  }

  // 5) Плавная извилистая грунтовая дорога с тёмной окантовкой
  paintSmoothRoadNetwork(ctx, expedition, x0, y0, x1, y1, originX, originY, ts);

  // 6) Мелкие детали луга: травинки, кустики, полевые цветы и камушки
  for (let y = Math.max(0, y0); y <= Math.min(expedition.rows - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(expedition.cols - 1, x1); x++) {
      const tile = expedition.tiles[y][x];
      if (tile.type !== TILE_TYPES.GRASS) continue;
      const px = (x - originX) * ts;
      const py = (y - originY) * ts;
      const h1 = hash2(x, y, seed + 201);
      const h2 = hash2(x, y, seed + 307);
      const h3 = hash2(x, y, seed + 419);

      // Тонкие пучки травы
      ctx.strokeStyle = h1 > 0.5 ? 'rgba(42, 74, 28, 0.55)' : 'rgba(154, 194, 92, 0.45)';
      ctx.lineWidth = Math.max(1, ts * 0.032);
      const tx = px + ts * (0.2 + h1 * 0.6);
      const ty = py + ts * (0.25 + h2 * 0.55);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - ts * 0.05, ty - ts * 0.11);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + ts * 0.01, ty - ts * 0.13);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + ts * 0.06, ty - ts * 0.09);
      ctx.stroke();

      // Полевые цветы (редкие тёплые акценты)
      if (h3 > 0.72) {
        const fx = px + ts * (0.18 + h2 * 0.64);
        const fy = py + ts * (0.18 + h1 * 0.64);
        ctx.fillStyle = h3 > 0.9 ? '#f7dc7a' : h3 > 0.82 ? '#f6f2df' : '#c8b4f0';
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1.2, ts * 0.042), 0, Math.PI * 2);
        ctx.arc(fx + ts * 0.08, fy + ts * 0.04, Math.max(1, ts * 0.034), 0, Math.PI * 2);
        ctx.fill();
      }

      // Низкие зелёные кустики на пустых клетках без объектов
      if (!tile.object && h1 < 0.16) {
        const bx = px + ts * (0.25 + h2 * 0.5);
        const by = py + ts * (0.3 + h3 * 0.45);
        ctx.fillStyle = 'rgba(20, 42, 16, 0.34)';
        ctx.beginPath();
        ctx.ellipse(bx + ts * 0.03, by + ts * 0.05, ts * 0.12, ts * 0.06, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#336226';
        ctx.beginPath();
        ctx.arc(bx, by, ts * 0.09, 0, Math.PI * 2);
        ctx.arc(bx + ts * 0.07, by + ts * 0.02, ts * 0.068, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#62983f';
        ctx.beginPath();
        ctx.arc(bx - ts * 0.025, by - ts * 0.025, ts * 0.048, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function getGroundChunkCanvas(expedition, cx, cy, seed) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const key = `${cx}_${cy}`;
  const cached = groundChunkCache.get(key);
  if (cached) {
    groundChunkCache.delete(key);
    groundChunkCache.set(key, cached);
    return cached;
  }

  const chunkCanvas = document.createElement('canvas');
  if (!chunkCanvas || typeof chunkCanvas.getContext !== 'function') return null;
  const x0 = cx * CHUNK_TILES;
  const y0 = cy * CHUNK_TILES;
  const x1 = Math.min(expedition.cols - 1, x0 + CHUNK_TILES - 1);
  const y1 = Math.min(expedition.rows - 1, y0 + CHUNK_TILES - 1);
  const wTiles = x1 - x0 + 1;
  const hTiles = y1 - y0 + 1;
  chunkCanvas.width = wTiles * CHUNK_TILE_PX;
  chunkCanvas.height = hTiles * CHUNK_TILE_PX;
  const cctx = chunkCanvas.getContext('2d');
  if (!cctx) return null;

  paintGroundRegion(cctx, expedition, x0, y0, x1, y1, x0, y0, CHUNK_TILE_PX, seed);

  if (groundChunkCache.size >= MAX_CACHED_CHUNKS) {
    const oldestKey = groundChunkCache.keys().next().value;
    groundChunkCache.delete(oldestKey);
  }
  groundChunkCache.set(key, chunkCanvas);
  return chunkCanvas;
}

// ---------- Анимированные детали и 2.5D-спрайты мира ----------
function drawFlagWave(ctx, x, y, s, color = '#3f84db', trim = '#f5ca64', t = 0, scale = 1) {
  const h = s * 0.34 * scale;
  const fw = s * 0.28 * scale;
  const wave = Math.sin(t * 5.2 + x * 0.08) * 2.5 * scale;
  ctx.save();
  ctx.strokeStyle = '#2d2015';
  ctx.lineWidth = Math.max(1.4, 1.8 * scale);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();

  // Навершие древка
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.arc(x, y - h - 1.5, Math.max(1.5, 2.2 * scale), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(20, 14, 10, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y - h + 1);
  ctx.quadraticCurveTo(x + fw * 0.55, y - h + fw * 0.14 + wave, x + fw, y - h + fw * 0.28 + wave * 0.75);
  ctx.lineTo(x + fw * 0.78, y - h + fw * 0.42 + wave * 0.5);
  ctx.lineTo(x + fw, y - h + fw * 0.56 + wave * 0.7);
  ctx.lineTo(x, y - h + fw * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = trim;
  ctx.fillRect(Math.round(x + 2), Math.round(y - h + fw * 0.28 + wave * 0.3), Math.round(fw * 0.52), Math.max(1.5, 2 * scale));
  ctx.restore();
}

function drawChimneySmoke(ctx, x, y, s, t, seed = 0) {
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const phase = ((t * 0.48 + i * 0.25 + seed * 0.1) % 1);
    const px = x + Math.sin(t * 1.4 + i + seed) * s * 0.08 + phase * s * 0.26;
    const py = y - phase * s * 0.52;
    const rad = s * (0.055 + phase * 0.11);
    ctx.fillStyle = `rgba(226, 224, 218, ${(1 - phase) * 0.34})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Сплошной горный хребет с гранями, трещинами, освещённым левым и тёмным правым склоном
function drawMountainMassif(ctx, expedition, x, y, cx, cy, s, seed) {
  const n = isTileType(expedition, x, y - 1, TILE_TYPES.MOUNTAIN);
  const so = isTileType(expedition, x, y + 1, TILE_TYPES.MOUNTAIN);
  const w = isTileType(expedition, x - 1, y, TILE_TYPES.MOUNTAIN);
  const e = isTileType(expedition, x + 1, y, TILE_TYPES.MOUNTAIN);
  const neighborCount = (n ? 1 : 0) + (so ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);

  const r1 = hash2(x, y, seed + 511);
  const r2 = hash2(x, y, seed + 613);
  const peakH = s * (0.86 + neighborCount * 0.12 + r1 * 0.24);
  const baseW = s * (w || e ? 0.86 : 0.72);
  const apexX = cx + (r2 - 0.5) * s * 0.22;
  const baseY = cy + s * 0.38;
  const apexY = baseY - peakH;

  // Падающая тень на юго-восток (единый свет сверху-слева)
  ctx.fillStyle = 'rgba(18, 22, 18, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.2, baseY + s * 0.02, baseW * 0.94, s * 0.24, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Вторичный боковой отрог для ощущения цельного хребта
  if (w || r1 > 0.45) {
    const sx = cx - s * (0.34 + r2 * 0.14);
    const sy = baseY - peakH * (0.58 + r1 * 0.12);
    ctx.fillStyle = '#434b54';
    ctx.beginPath();
    ctx.moveTo(sx - s * 0.38, baseY);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + s * 0.34, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8b8a7d';
    ctx.beginPath();
    ctx.moveTo(sx - s * 0.38, baseY);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + s * 0.04, baseY);
    ctx.closePath();
    ctx.fill();
  }

  // Основная скала (теневой правый склон)
  ctx.fillStyle = '#3b434f';
  ctx.beginPath();
  ctx.moveTo(apexX, apexY);
  ctx.lineTo(cx + baseW * 0.52, baseY - s * 0.26);
  ctx.lineTo(cx + baseW * 0.88, baseY);
  ctx.lineTo(cx - baseW * 0.84, baseY);
  ctx.lineTo(cx - baseW * 0.46, baseY - s * 0.3);
  ctx.closePath();
  ctx.fill();

  // Освещённый левый склон (тёплый камень HoMM3)
  const ridgeX = apexX + (r1 - 0.35) * s * 0.18;
  ctx.fillStyle = '#999284';
  ctx.beginPath();
  ctx.moveTo(apexX, apexY);
  ctx.lineTo(ridgeX + s * 0.05, baseY);
  ctx.lineTo(cx - baseW * 0.84, baseY);
  ctx.lineTo(cx - baseW * 0.46, baseY - s * 0.3);
  ctx.closePath();
  ctx.fill();

  // Вторичный светлый гребень
  ctx.fillStyle = '#b4ad9d';
  ctx.beginPath();
  ctx.moveTo(apexX, apexY);
  ctx.lineTo(apexX - s * 0.18, baseY - peakH * 0.45);
  ctx.lineTo(cx - baseW * 0.64, baseY - s * 0.12);
  ctx.lineTo(cx - baseW * 0.46, baseY - s * 0.3);
  ctx.closePath();
  ctx.fill();

  // Заснеженная вершина у высоких внутренних пиков
  if (neighborCount >= 2 || r1 > 0.68) {
    const snowY = apexY + peakH * 0.34;
    ctx.fillStyle = '#e8edf0';
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(apexX + s * 0.22, snowY);
    ctx.lineTo(apexX + s * 0.06, snowY - s * 0.06);
    ctx.lineTo(apexX - s * 0.05, snowY + s * 0.04);
    ctx.lineTo(apexX - s * 0.22, snowY - s * 0.02);
    ctx.closePath();
    ctx.fill();

    // Тень на правой половине снега
    ctx.fillStyle = 'rgba(130, 152, 178, 0.55)';
    ctx.beginPath();
    ctx.moveTo(apexX, apexY);
    ctx.lineTo(apexX + s * 0.22, snowY);
    ctx.lineTo(apexX + s * 0.06, snowY - s * 0.06);
    ctx.lineTo(ridgeX * 0.25 + apexX * 0.75, snowY + s * 0.02);
    ctx.closePath();
    ctx.fill();
  }

  // Трещины и резкие контуры уступов
  ctx.strokeStyle = 'rgba(26, 28, 30, 0.62)';
  ctx.lineWidth = Math.max(1, s * 0.032);
  ctx.beginPath();
  ctx.moveTo(cx - baseW * 0.84, baseY);
  ctx.lineTo(cx - baseW * 0.46, baseY - s * 0.3);
  ctx.lineTo(apexX, apexY);
  ctx.lineTo(cx + baseW * 0.52, baseY - s * 0.26);
  ctx.lineTo(cx + baseW * 0.88, baseY);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 30, 34, 0.42)';
  ctx.lineWidth = Math.max(1, s * 0.024);
  ctx.beginPath();
  ctx.moveTo(apexX + s * 0.02, apexY + peakH * 0.22);
  ctx.lineTo(apexX - s * 0.06, apexY + peakH * 0.52);
  ctx.lineTo(ridgeX + s * 0.05, baseY - s * 0.06);
  ctx.stroke();

  // Зелёный мох у подножия
  ctx.fillStyle = 'rgba(72, 108, 48, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cx - s * 0.36, baseY - s * 0.03, s * 0.22, s * 0.08, -0.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawOakTree(ctx, tx, ty, r) {
  // Тень под кроной
  ctx.fillStyle = 'rgba(16, 32, 14, 0.38)';
  ctx.beginPath();
  ctx.ellipse(tx + r * 0.24, ty + r * 0.14, r * 0.96, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ствол
  ctx.fillStyle = '#533923';
  ctx.fillRect(tx - r * 0.14, ty - r * 0.52, r * 0.28, r * 0.62);
  // Тёмная нижняя листва
  ctx.fillStyle = '#1f441a';
  ctx.beginPath();
  ctx.arc(tx, ty - r * 0.72, r * 0.74, 0, Math.PI * 2);
  ctx.arc(tx - r * 0.44, ty - r * 0.56, r * 0.48, 0, Math.PI * 2);
  ctx.arc(tx + r * 0.46, ty - r * 0.58, r * 0.46, 0, Math.PI * 2);
  ctx.fill();
  // Основная сочная крона
  ctx.fillStyle = '#336b28';
  ctx.beginPath();
  ctx.arc(tx - r * 0.06, ty - r * 0.86, r * 0.66, 0, Math.PI * 2);
  ctx.arc(tx - r * 0.42, ty - r * 0.68, r * 0.42, 0, Math.PI * 2);
  ctx.arc(tx + r * 0.36, ty - r * 0.7, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Солнечный верхне-левый блик
  ctx.fillStyle = '#62a33f';
  ctx.beginPath();
  ctx.arc(tx - r * 0.24, ty - r * 1.06, r * 0.38, 0, Math.PI * 2);
  ctx.arc(tx + r * 0.14, ty - r * 0.96, r * 0.26, 0, Math.PI * 2);
  ctx.fill();
}

function drawPineTree(ctx, tx, ty, r) {
  ctx.fillStyle = 'rgba(16, 30, 14, 0.38)';
  ctx.beginPath();
  ctx.ellipse(tx + r * 0.22, ty + r * 0.1, r * 0.76, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4c3420';
  ctx.fillRect(tx - r * 0.1, ty - r * 0.3, r * 0.2, r * 0.4);

  const layers = [
    { y: -0.22, w: 0.78, h: 0.74 },
    { y: -0.68, w: 0.62, h: 0.7 },
    { y: -1.1, w: 0.45, h: 0.64 },
  ];
  for (const ly of layers) {
    const by = ty + ly.y * r;
    const topY = by - ly.h * r;
    // Теневой ярус
    ctx.fillStyle = '#1b4022';
    ctx.beginPath();
    ctx.moveTo(tx, topY);
    ctx.lineTo(tx + ly.w * r, by);
    ctx.lineTo(tx - ly.w * r, by);
    ctx.closePath();
    ctx.fill();
    // Освещённая левая половина хвои
    ctx.fillStyle = '#326b36';
    ctx.beginPath();
    ctx.moveTo(tx, topY);
    ctx.lineTo(tx + ly.w * r * 0.12, by);
    ctx.lineTo(tx - ly.w * r, by);
    ctx.closePath();
    ctx.fill();
    // Блик на макушке яруса
    ctx.fillStyle = '#4e8f48';
    ctx.beginPath();
    ctx.moveTo(tx, topY);
    ctx.lineTo(tx - ly.w * r * 0.1, topY + ly.h * r * 0.55);
    ctx.lineTo(tx - ly.w * r * 0.52, topY + ly.h * r * 0.58);
    ctx.closePath();
    ctx.fill();
  }
}

// Густая роща из перекрывающихся дубов и елей
function drawForestCluster(ctx, x, y, cx, cy, s, seed) {
  const count = 3 + (hash2(x, y, seed + 809) > 0.45 ? 1 : 0);
  const trees = [];
  for (let i = 0; i < count; i++) {
    const ox = (hash2(x * 7 + i, y * 11, seed + 823) - 0.5) * s * 0.78;
    const oy = (hash2(x * 13, y * 5 + i, seed + 853) - 0.42) * s * 0.62;
    const isPine = hash2(x + i * 3, y - i, seed + 887) > 0.46;
    const r = s * (0.31 + hash2(x + i, y + i * 2, seed + 907) * 0.13);
    trees.push({ tx: cx + ox, ty: cy + oy + s * 0.12, r, isPine });
  }
  trees.sort((a, b) => a.ty - b.ty);
  for (const tr of trees) {
    if (tr.isPine) drawPineTree(ctx, tr.tx, tr.ty, tr.r);
    else drawOakTree(ctx, tr.tx, tr.ty, tr.r);
  }
}

// Детализированный 2.5D-замок (визуально 2.3×2.0 тайла, кликабельные ворота ровно в (cx, cy))
function drawCastleObject(ctx, cx, cy, s, obj, t) {
  const captured = Boolean(obj.captured);
  const lvl = Math.max(1, obj.level || 1);
  const roofMain = captured ? '#2d5c9a' : '#8d3a34';
  const roofLight = captured ? '#4c84ca' : '#b45249';
  const flagCol = captured ? '#387ad6' : '#c9433b';
  const flagTrim = captured ? '#f5cd64' : '#e0d6be';

  // Мощёный двор прямо перед воротами (подчёркивает кликабельный вход)
  ctx.fillStyle = 'rgba(156, 144, 118, 0.78)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.22, s * 0.52, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(62, 52, 38, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Общая тень от стен и башен
  ctx.fillStyle = 'rgba(14, 18, 12, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.16, cy + s * 0.18, s * 1.12, s * 0.42, 0.04, 0, Math.PI * 2);
  ctx.fill();

  const baseY = cy + s * 0.14;
  const wallW = s * 1.66;
  const wallH = s * 0.62;

  // Задний донжон (выше при улучшении замка)
  const keepW = s * (0.68 + Math.min(0.24, (lvl - 1) * 0.08));
  const keepH = s * (1.02 + Math.min(0.32, (lvl - 1) * 0.12));
  const keepX = cx - keepW / 2;
  const keepY = baseY - wallH - keepH * 0.56;

  // Дым из трубы донжона
  drawChimneySmoke(ctx, keepX + keepW * 0.78, keepY - s * 0.08, s, t, cx);

  ctx.fillStyle = '#aba69a';
  ctx.strokeStyle = '#2d2822';
  ctx.lineWidth = 1.4;
  ctx.fillRect(keepX, keepY, keepW, keepH);
  ctx.strokeRect(keepX, keepY, keepW, keepH);
  ctx.fillStyle = '#6f6c64';
  ctx.fillRect(cx + keepW * 0.1, keepY, keepW * 0.4, keepH);

  // Коническая крыша донжона
  ctx.fillStyle = roofMain;
  ctx.beginPath();
  ctx.moveTo(keepX - s * 0.08, keepY + 2);
  ctx.lineTo(cx, keepY - s * 0.56);
  ctx.lineTo(keepX + keepW + s * 0.08, keepY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = roofLight;
  ctx.beginPath();
  ctx.moveTo(keepX - s * 0.08, keepY + 2);
  ctx.lineTo(cx, keepY - s * 0.56);
  ctx.lineTo(cx - keepW * 0.04, keepY + 2);
  ctx.closePath();
  ctx.fill();

  // Тёплое светящееся окно в донжоне
  ctx.fillStyle = '#ffdc8a';
  ctx.fillRect(cx - s * 0.055, keepY + s * 0.16, s * 0.11, s * 0.16);

  // Крепостная стена с зубцами
  ctx.fillStyle = '#b8b2a4';
  ctx.fillRect(cx - wallW / 2, baseY - wallH, wallW, wallH);
  ctx.strokeRect(cx - wallW / 2, baseY - wallH, wallW, wallH);
  ctx.fillStyle = '#7e7a70';
  ctx.fillRect(cx + s * 0.18, baseY - wallH, wallW / 2 - s * 0.18, wallH);

  // Зубцы на стене
  const crenelCount = 7;
  const cw = wallW / (crenelCount * 1.45);
  for (let i = 0; i < crenelCount; i++) {
    const bx = cx - wallW / 2 + i * (wallW / crenelCount) + 2;
    ctx.fillStyle = i < 4 ? '#c4beb0' : '#8a857b';
    ctx.fillRect(bx, baseY - wallH - s * 0.11, cw, s * 0.12);
    ctx.strokeRect(bx, baseY - wallH - s * 0.11, cw, s * 0.12);
  }

  // Арочные ворота строго по центру (x, y)
  ctx.fillStyle = '#1f1812';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.24, baseY);
  ctx.lineTo(cx - s * 0.24, baseY - s * 0.28);
  ctx.arc(cx, baseY - s * 0.28, s * 0.24, Math.PI, 0);
  ctx.lineTo(cx + s * 0.24, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5c4b3a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Решётка ворот
  ctx.strokeStyle = '#6c6f75';
  ctx.lineWidth = 1.2;
  for (let gx = -1; gx <= 1; gx++) {
    ctx.beginPath();
    ctx.moveTo(cx + gx * s * 0.08, baseY - s * 0.48);
    ctx.lineTo(cx + gx * s * 0.08, baseY);
    ctx.stroke();
  }

  // Две массивные фланговые башни с коническими крышами
  for (const side of [-1, 1]) {
    const tx = cx + side * s * 0.82;
    const tw = s * 0.46;
    const th = s * 0.94;
    const top = baseY - th;
    ctx.fillStyle = side < 0 ? '#c2bcb0' : '#969086';
    ctx.strokeStyle = '#2c261f';
    ctx.lineWidth = 1.4;
    ctx.fillRect(tx - tw / 2, top, tw, th);
    ctx.strokeRect(tx - tw / 2, top, tw, th);
    ctx.fillStyle = 'rgba(40, 38, 36, 0.28)';
    ctx.fillRect(tx + tw * 0.05, top, tw * 0.45, th);

    // Бойница
    ctx.fillStyle = '#261e16';
    ctx.fillRect(tx - 2.5, top + s * 0.22, 5, s * 0.16);

    // Крыша башни
    ctx.fillStyle = roofMain;
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.66, top + 2);
    ctx.lineTo(tx, top - s * 0.42);
    ctx.lineTo(tx + tw * 0.66, top + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = roofLight;
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.66, top + 2);
    ctx.lineTo(tx, top - s * 0.42);
    ctx.lineTo(tx, top + 2);
    ctx.closePath();
    ctx.fill();
  }

  // Анимированные знамёна владельца
  drawFlagWave(ctx, cx, keepY - s * 0.56, s, flagCol, flagTrim, t, 1.15);
  drawFlagWave(ctx, cx - s * 0.82, baseY - s * 1.36, s, flagCol, flagTrim, t + 0.7, 0.72);
  drawFlagWave(ctx, cx + s * 0.82, baseY - s * 1.36, s, flagCol, flagTrim, t + 1.4, 0.72);

  if (captured) {
    ctx.fillStyle = 'rgba(18, 16, 12, 0.88)';
    ctx.beginPath();
    ctx.roundRect(cx - 20, cy + s * 0.24, 40, 14, 3);
    ctx.fill();
    ctx.strokeStyle = '#d4aa4c';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#fae08f';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Ур.${lvl}`, cx, cy + s * 0.24 + 10.5);
  }
}

function drawMineObject(ctx, cx, cy, s, obj, t) {
  ctx.fillStyle = 'rgba(14, 16, 12, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.08, cy + s * 0.28, s * 0.52, s * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Скальный массив шахты
  ctx.fillStyle = '#5c5850';
  ctx.strokeStyle = '#26211c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.48, cy + s * 0.26);
  ctx.lineTo(cx - s * 0.34, cy - s * 0.24);
  ctx.lineTo(cx + s * 0.02, cy - s * 0.36);
  ctx.lineTo(cx + s * 0.36, cy - s * 0.18);
  ctx.lineTo(cx + s * 0.48, cy + s * 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Светлая грань камня
  ctx.fillStyle = '#8b8374';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.48, cy + s * 0.26);
  ctx.lineTo(cx - s * 0.34, cy - s * 0.24);
  ctx.lineTo(cx + s * 0.02, cy - s * 0.36);
  ctx.lineTo(cx - s * 0.04, cy + s * 0.26);
  ctx.closePath();
  ctx.fill();

  // Штольня с бревенчатой крепью
  ctx.fillStyle = '#181410';
  ctx.fillRect(cx - s * 0.18, cy - s * 0.04, s * 0.36, s * 0.3);
  ctx.fillStyle = '#7e552e';
  ctx.fillRect(cx - s * 0.22, cy - s * 0.08, s * 0.44, s * 0.075);
  ctx.fillRect(cx - s * 0.22, cy - s * 0.04, s * 0.065, s * 0.3);
  ctx.fillRect(cx + s * 0.155, cy - s * 0.04, s * 0.065, s * 0.3);

  // Рельсы наружу
  ctx.strokeStyle = '#6c7076';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.09, cy + s * 0.24);
  ctx.lineTo(cx - s * 0.14, cy + s * 0.42);
  ctx.moveTo(cx + s * 0.09, cy + s * 0.24);
  ctx.lineTo(cx + s * 0.14, cy + s * 0.42);
  ctx.stroke();

  // Самородки золота
  const glint = 0.65 + Math.sin(t * 4.5 + cx) * 0.32;
  ctx.fillStyle = `rgba(250, 212, 96, ${glint})`;
  ctx.beginPath();
  ctx.arc(cx - s * 0.06, cy + s * 0.2, Math.max(2.6, s * 0.07), 0, Math.PI * 2);
  ctx.arc(cx + s * 0.07, cy + s * 0.22, Math.max(2.2, s * 0.055), 0, Math.PI * 2);
  ctx.fill();

  drawFlagWave(ctx, cx + s * 0.28, cy - s * 0.14, s, obj.captured ? '#387ad6' : '#8a8e94', '#f5cd64', t, 0.9);
}

function drawDwellingObject(ctx, cx, cy, s, obj, t) {
  ctx.fillStyle = 'rgba(14, 18, 12, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.06, cy + s * 0.28, s * 0.46, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  drawChimneySmoke(ctx, cx + s * 0.22, cy - s * 0.32, s * 0.65, t, cy);

  // Каменно-деревянная застава
  ctx.fillStyle = '#927858';
  ctx.strokeStyle = '#2d2014';
  ctx.lineWidth = 1.4;
  ctx.fillRect(cx - s * 0.34, cy - s * 0.08, s * 0.68, s * 0.34);
  ctx.strokeRect(cx - s * 0.34, cy - s * 0.08, s * 0.68, s * 0.34);
  ctx.fillStyle = '#6c563d';
  ctx.fillRect(cx + s * 0.04, cy - s * 0.08, s * 0.3, s * 0.34);

  // Крутая черепичная крыша
  ctx.fillStyle = obj.stock > 0 ? '#a14436' : '#5f554f';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.44, cy - s * 0.04);
  ctx.lineTo(cx, cy - s * 0.42);
  ctx.lineTo(cx + s * 0.44, cy - s * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Дверь и тёплый свет в окошке
  ctx.fillStyle = '#241810';
  ctx.fillRect(cx - s * 0.1, cy + s * 0.06, s * 0.2, s * 0.2);
  ctx.fillStyle = '#ffda86';
  ctx.fillRect(cx + s * 0.16, cy + s * 0.03, s * 0.09, s * 0.09);

  const txt = `${obj.stock || 0}`;
  const bw = Math.max(16, s * 0.34);
  ctx.fillStyle = obj.stock > 0 ? 'rgba(20, 46, 26, 0.92)' : 'rgba(26, 22, 20, 0.88)';
  ctx.beginPath();
  ctx.roundRect(cx + s * 0.12, cy - s * 0.44, bw, 14, 3);
  ctx.fill();
  ctx.strokeStyle = obj.stock > 0 ? '#74e39c' : '#857d76';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = obj.stock > 0 ? '#d2ffe2' : '#a8a098';
  ctx.font = 'bold 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(txt, cx + s * 0.12 + bw / 2, cy - s * 0.44 + 10);
}

function drawAltarObject(ctx, cx, cy, s, t) {
  // Тень и каменный рунический круг
  ctx.fillStyle = 'rgba(14, 20, 14, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.22, s * 0.56, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8b8a7f';
  ctx.strokeStyle = '#33312b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.12, s * 0.5, s * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const pulse = 0.65 + Math.sin(t * 3.8) * 0.3;
  ctx.strokeStyle = `rgba(98, 236, 178, ${pulse})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.12, s * 0.34, s * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Две жаровни по бокам
  for (const side of [-1, 1]) {
    const bx = cx + side * s * 0.38;
    const by = cy + s * 0.08;
    ctx.fillStyle = '#737067';
    ctx.fillRect(bx - s * 0.06, by - s * 0.26, s * 0.12, s * 0.28);
    ctx.strokeRect(bx - s * 0.06, by - s * 0.26, s * 0.12, s * 0.28);
    const fl = Math.sin(t * 11 + side * 2) * s * 0.03;
    ctx.fillStyle = '#ff9836';
    ctx.beginPath();
    ctx.moveTo(bx - s * 0.07, by - s * 0.26);
    ctx.lineTo(bx + fl, by - s * 0.44 - Math.abs(fl));
    ctx.lineTo(bx + s * 0.07, by - s * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff0a4';
    ctx.beginPath();
    ctx.arc(bx, by - s * 0.3, s * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  // Парящий изумрудный кристалл
  const bob = Math.sin(t * 3.2) * s * 0.06;
  ctx.fillStyle = '#5ff0a8';
  ctx.strokeStyle = '#144d31';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.42 + bob);
  ctx.lineTo(cx + s * 0.14, cy - s * 0.16 + bob);
  ctx.lineTo(cx, cy + s * 0.04 + bob);
  ctx.lineTo(cx - s * 0.14, cy - s * 0.16 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawShrineObject(ctx, cx, cy, s, obj, t) {
  const pulse = 0.55 + Math.sin(t * 3.4 + cx) * 0.3;
  if (!obj.visited) {
    ctx.fillStyle = obj.color || '#75c4ff';
    ctx.globalAlpha = 0.26 * pulse;
    ctx.beginPath();
    ctx.arc(cx, cy - s * 0.06, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#757770';
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.22, s * 0.32, s * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  if (obj.effect === 'heal_full') {
    ctx.fillStyle = obj.visited ? '#5f736e' : '#52d6a6';
    ctx.beginPath();
    ctx.ellipse(cx, cy + s * 0.14, s * 0.22, s * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = obj.visited ? '#686b66' : '#c0bbb0';
    ctx.strokeStyle = '#2d2b26';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.14, cy + s * 0.2);
    ctx.lineTo(cx - s * 0.09, cy - s * 0.28);
    ctx.lineTo(cx, cy - s * 0.42);
    ctx.lineTo(cx + s * 0.09, cy - s * 0.28);
    ctx.lineTo(cx + s * 0.14, cy + s * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!obj.visited) {
      ctx.fillStyle = obj.color || '#f2c15a';
      ctx.fillRect(cx - 2.2, cy - s * 0.18, 4.4, s * 0.24);
    }
  }
}

function drawChestObject(ctx, cx, cy, s, t) {
  ctx.fillStyle = 'rgba(14, 16, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.04, cy + s * 0.22, s * 0.34, s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  const w = s * 0.54;
  const h = s * 0.34;
  const x = cx - w / 2;
  const y = cy - h * 0.36;

  // Деревянный корпус с железной оковкой
  ctx.fillStyle = '#7e4e26';
  ctx.strokeStyle = '#26180c';
  ctx.lineWidth = 1.4;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  // Выпуклая крышка
  ctx.fillStyle = '#9b6230';
  ctx.beginPath();
  ctx.roundRect(x - 1, y - h * 0.28, w + 2, h * 0.42, [6, 6, 1, 1]);
  ctx.fill();
  ctx.stroke();

  // Стальные ленты и золотой замок
  ctx.fillStyle = '#d4a644';
  ctx.fillRect(x + w * 0.14, y - h * 0.24, w * 0.1, h * 1.24);
  ctx.fillRect(x + w * 0.76, y - h * 0.24, w * 0.1, h * 1.24);
  ctx.fillStyle = '#fae07c';
  ctx.fillRect(cx - s * 0.055, y + h * 0.14, s * 0.11, s * 0.11);

  const shimmer = Math.max(0, Math.sin(t * 3.8 + cx * 0.15));
  if (shimmer > 0.65) {
    ctx.fillStyle = `rgba(255, 250, 200, ${(shimmer - 0.65) * 2.5})`;
    ctx.fillRect(cx + s * 0.1, y - s * 0.14, 3.5, 3.5);
  }
}

function drawGoldPileObject(ctx, cx, cy, s, t) {
  ctx.fillStyle = 'rgba(14, 14, 10, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.03, cy + s * 0.2, s * 0.3, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  const coins = [
    [-0.14, 0.1],
    [0.14, 0.1],
    [0, 0.12],
    [-0.08, 0.02],
    [0.09, 0.02],
    [0, -0.04],
    [-0.04, -0.11],
    [0.05, -0.1],
  ];
  for (const [dx, dy] of coins) {
    ctx.fillStyle = '#f2c144';
    ctx.strokeStyle = '#735012';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx + dx * s, cy + dy * s, Math.max(3.2, s * 0.1), Math.max(2.6, s * 0.075), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff0a4';
    ctx.beginPath();
    ctx.arc(cx + dx * s - s * 0.025, cy + dy * s - s * 0.02, Math.max(1, s * 0.028), 0, Math.PI * 2);
    ctx.fill();
  }
  const shimmer = Math.max(0, Math.sin(t * 4.8 + cx * 0.2));
  if (shimmer > 0.55) {
    ctx.fillStyle = `rgba(255, 252, 210, ${(shimmer - 0.55) * 2.2})`;
    ctx.fillRect(cx - 2, cy - s * 0.17, 4, 4);
  }
}

function drawPortalObject(ctx, cx, cy, s, t) {
  // Тень под аркой
  ctx.fillStyle = 'rgba(10, 14, 24, 0.44)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.28, s * 0.56, s * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Внешнее сияние портала
  const pulse = 0.85 + Math.sin(t * 3.1) * 0.15;
  const glow = ctx.createRadialGradient(cx, cy - s * 0.08, s * 0.06, cx, cy - s * 0.08, s * 0.72 * pulse);
  glow.addColorStop(0, 'rgba(168, 228, 255, 0.88)');
  glow.addColorStop(0.5, 'rgba(84, 148, 242, 0.42)');
  glow.addColorStop(1, 'rgba(64, 118, 232, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.08, s * 0.72 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Массивная каменная арка
  ctx.strokeStyle = '#737b86';
  ctx.lineWidth = Math.max(6, s * 0.22);
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.02, s * 0.42, Math.PI * 0.92, Math.PI * 2.08);
  ctx.stroke();

  ctx.strokeStyle = '#292e36';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.02, s * 0.52, Math.PI * 0.92, Math.PI * 2.08);
  ctx.stroke();

  // Вращающийся магический вихрь внутри арки
  ctx.save();
  ctx.translate(cx, cy - s * 0.06);
  const vortex = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 0.34);
  vortex.addColorStop(0, '#eefaff');
  vortex.addColorStop(0.45, '#59b4ff');
  vortex.addColorStop(1, '#1d3c94');
  ctx.fillStyle = vortex;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.3, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(t * 2.2);
  ctx.strokeStyle = 'rgba(218, 246, 255, 0.78)';
  ctx.lineWidth = Math.max(1.4, s * 0.045);
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.arc(s * 0.06, 0, s * 0.16, 0.15, Math.PI * 1.05);
    ctx.stroke();
  }
  ctx.restore();

  // Светящийся замковый камень сверху
  ctx.fillStyle = '#9fe2ff';
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.44, Math.max(3, s * 0.075), 0, Math.PI * 2);
  ctx.fill();
}

// ---------- Быстрая мини-карта с кэшем буфера и белой рамкой камеры (HoMM3) ----------
let minimapBufCanvas = null;
let minimapBufW = 0;
let minimapBufH = 0;
let minimapLastStamp = 0;

export function renderMapMinimap(ctx, width, height, expedition, viewW = 900, viewH = 560) {
  if (!expedition) return;
  const cols = expedition.cols;
  const rows = expedition.rows;
  if (!minimapBufCanvas || minimapBufW !== cols || minimapBufH !== rows) {
    minimapBufCanvas = document.createElement('canvas');
    minimapBufCanvas.width = cols;
    minimapBufCanvas.height = rows;
    minimapBufW = cols;
    minimapBufH = rows;
    minimapLastStamp = 0;
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - minimapLastStamp > 160) {
    minimapLastStamp = now;
    const bctx = minimapBufCanvas.getContext('2d');
    const img = bctx.createImageData(cols, rows);
    const d = img.data;

    for (let y = 0; y < rows; y++) {
      const row = expedition.tiles[y];
      for (let x = 0; x < cols; x++) {
        const idx = (y * cols + x) * 4;
        const tile = row[x];
        if (tile.explored === false) {
          d[idx] = 16;
          d[idx + 1] = 20;
          d[idx + 2] = 14;
          d[idx + 3] = 255;
          continue;
        }
        let r = 84;
        let g = 128;
        let b = 58;
        if (tile.type === TILE_TYPES.WATER) {
          r = 40;
          g = 104;
          b = 148;
        } else if (tile.type === TILE_TYPES.MOUNTAIN) {
          r = 122;
          g = 118;
          b = 108;
        } else if (tile.type === TILE_TYPES.FOREST) {
          r = 42;
          g = 88;
          b = 40;
        } else if (tile.type === TILE_TYPES.ROAD) {
          r = 198;
          g = 168;
          b = 114;
        }
        const obj = tile.object;
        if (obj) {
          if (obj.type === OBJECT_TYPES.CASTLE) {
            r = obj.captured ? 86 : 230;
            g = obj.captured ? 168 : 226;
            b = obj.captured ? 255 : 210;
          } else if (obj.type === OBJECT_TYPES.MINE) {
            r = obj.captured ? 86 : 226;
            g = obj.captured ? 168 : 182;
            b = obj.captured ? 255 : 68;
          } else if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
            r = 242;
            g = 92;
            b = 82;
          } else if (obj.type === OBJECT_TYPES.PORTAL) {
            r = 118;
            g = 224;
            b = 255;
          }
        }
        d[idx] = r;
        d[idx + 1] = g;
        d[idx + 2] = b;
        d[idx + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
  }

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(minimapBufCanvas, 0, 0, width, height);

  const sx = width / cols;
  const sy = height / rows;
  const active = getActiveSquad(expedition);
  for (const sq of expedition.squads || []) {
    const isAct = active && sq.id === active.id;
    ctx.fillStyle = isAct ? '#fff2a8' : '#7ac2ff';
    ctx.strokeStyle = '#18120a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc((sq.x + 0.5) * sx, (sq.y + 0.5) * sy, isAct ? 3.5 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const cam = clampCamera(expedition, viewW, viewH);
  const visCols = viewW / cam.tileSize;
  const visRows = viewH / cam.tileSize;
  const vx = (cam.x - visCols / 2) * sx;
  const vy = (cam.y - visRows / 2) * sy;
  const vw = visCols * sx;
  const vh = visRows * sy;
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.94)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(vx, vy, Math.min(width, vw), Math.min(height, vh));
}

// ---------- Стрелки маршрута (HoMM3: зелёные — сегодня, красные — следующие дни) ----------
function drawPathArrows(ctx, expedition, activeSquad, path, m) {
  if (!path || !path.length || !activeSquad) return;
  let acc = 0;
  let px = activeSquad.x;
  let py = activeSquad.y;
  const dailyMax = Math.max(1, activeSquad.maxMovePoints || 15);
  let lastDay = 1;

  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    acc += getStepCost(expedition, px, py, step.x, step.y);
    const affordable = acc <= activeSquad.movePoints + 0.001;
    const dayNum = affordable ? 1 : 2 + Math.floor(Math.max(0, acc - activeSquad.movePoints - 0.001) / dailyMax);
    const cx = m.offsetX + (step.x + 0.5) * m.size;
    const cy = m.offsetY + (step.y + 0.5) * m.size;
    const isLast = i === path.length - 1;

    if (isLast) {
      // Финальный маркер пути (кольцо и крестик в духе HoMM3)
      const col = affordable ? '#6df296' : '#f26a5c';
      const fillCol = affordable ? 'rgba(90, 235, 134, 0.28)' : 'rgba(235, 86, 74, 0.28)';
      ctx.strokeStyle = 'rgba(18, 14, 10, 0.85)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(8, m.size * 0.22), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(8, m.size * 0.22), 0, Math.PI * 2);
      ctx.stroke();

      const cr = Math.max(4, m.size * 0.11);
      ctx.beginPath();
      ctx.moveTo(cx - cr, cy - cr);
      ctx.lineTo(cx + cr, cy + cr);
      ctx.moveTo(cx + cr, cy - cr);
      ctx.lineTo(cx - cr, cy + cr);
      ctx.stroke();
    } else {
      const dx = step.x - px;
      const dy = step.y - py;
      const ang = Math.atan2(dy, dx);
      const sz = Math.max(6, m.size * 0.18);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = affordable ? '#6cf296' : '#ee6356';
      ctx.strokeStyle = 'rgba(18, 14, 10, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.72, -sz * 0.74);
      ctx.lineTo(-sz * 0.3, 0);
      ctx.lineTo(-sz * 0.72, sz * 0.74);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (dayNum > lastDay) {
      lastDay = dayNum;
      ctx.fillStyle = 'rgba(24, 16, 12, 0.9)';
      ctx.beginPath();
      ctx.roundRect(cx - 12, cy - m.size * 0.42, 24, 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#ee6356';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffd1cb';
      ctx.font = 'bold 8.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${dayNum} д.`, cx, cy - m.size * 0.42 + 8.5);
    }

    px = step.x;
    py = step.y;
  }
}

// ---------- Главный рендер карты с единым Y-sorted 2.5D-проходом ----------
export function renderMapCanvas(ctx, width, height, expedition, hoverTile, timeSec, travelState = null, dragState = null) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f140d';
  ctx.fillRect(0, 0, width, height);

  ensureCacheForExpedition(expedition);
  const seed = expSeedOf(expedition);
  const m = computeMapMetrics(width, height, expedition);
  const activeSquad = getActiveSquad(expedition);

  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

  // 1) Сплошная запечённая земля (без «шахматной доски») через кэшированные чанки 16×16
  const cx0 = Math.floor(m.startX / CHUNK_TILES);
  const cy0 = Math.floor(m.startY / CHUNK_TILES);
  const cx1 = Math.floor(m.endX / CHUNK_TILES);
  const cy1 = Math.floor(m.endY / CHUNK_TILES);

  let usedChunkCache = false;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const chunkCanvas = getGroundChunkCanvas(expedition, cx, cy, seed);
      if (chunkCanvas) {
        usedChunkCache = true;
        const dx = Math.floor(m.offsetX + cx * CHUNK_TILES * m.size);
        const dy = Math.floor(m.offsetY + cy * CHUNK_TILES * m.size);
        const dw = Math.ceil((chunkCanvas.width / CHUNK_TILE_PX) * m.size);
        const dh = Math.ceil((chunkCanvas.height / CHUNK_TILE_PX) * m.size);
        ctx.drawImage(chunkCanvas, dx, dy, dw, dh);
      }
    }
  }
  if (!usedChunkCache) {
    ctx.save();
    ctx.translate(m.offsetX + m.startX * m.size, m.offsetY + m.startY * m.size);
    paintGroundRegion(ctx, expedition, m.startX, m.startY, m.endX, m.endY, m.startX, m.startY, m.size, seed);
    ctx.restore();
  }

  // Живая рябь на видимой воде
  ctx.strokeStyle = 'rgba(182, 232, 255, 0.42)';
  ctx.lineWidth = Math.max(1.2, m.size * 0.032);
  for (let y = m.startY; y <= m.endY; y++) {
    const row = expedition.tiles[y];
    const py = m.offsetY + y * m.size;
    for (let x = m.startX; x <= m.endX; x++) {
      const tile = row[x];
      if (tile.explored === false || tile.type !== TILE_TYPES.WATER) continue;
      const px = m.offsetX + x * m.size;
      const wave = Math.sin(timeSec * 2.1 + tile.decorSeed) * (m.size * 0.06);
      ctx.beginPath();
      ctx.moveTo(px + m.size * 0.16 + wave, py + m.size * 0.36);
      ctx.lineTo(px + m.size * 0.48 + wave, py + m.size * 0.36);
      ctx.moveTo(px + m.size * 0.42 - wave, py + m.size * 0.68);
      ctx.lineTo(px + m.size * 0.78 - wave, py + m.size * 0.68);
      ctx.stroke();
    }
  }

  // 2) Полупрозрачная сетка (opacity 0.08) только для разведанных проходимых клеток
  ctx.strokeStyle = 'rgba(255, 248, 220, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = m.startX; x <= m.endX + 1; x++) {
    const gx = Math.floor(m.offsetX + x * m.size) + 0.5;
    ctx.moveTo(gx, m.offsetY + m.startY * m.size);
    ctx.lineTo(gx, m.offsetY + (m.endY + 1) * m.size);
  }
  for (let y = m.startY; y <= m.endY + 1; y++) {
    const gy = Math.floor(m.offsetY + y * m.size) + 0.5;
    ctx.moveTo(m.offsetX + m.startX * m.size, gy);
    ctx.lineTo(m.offsetX + (m.endX + 1) * m.size, gy);
  }
  ctx.stroke();

  // 2.5) Туман войны поверх земли (ДО 2.5D-башен и знамён, чтобы высокие замки и пики не срезались сверху!)
  for (let y = m.startY; y <= m.endY; y++) {
    const row = expedition.tiles[y];
    const py = m.offsetY + y * m.size;
    for (let x = m.startX; x <= m.endX; x++) {
      const tile = row[x];
      if (tile.explored !== false) continue;
      const px = m.offsetX + x * m.size;
      if (tile.object?.type === OBJECT_TYPES.PORTAL) {
        ctx.fillStyle = 'rgba(16, 28, 38, 0.56)';
        ctx.fillRect(px, py, m.size + 0.5, m.size + 0.5);
        continue;
      }
      ctx.fillStyle = '#0f130d';
      ctx.fillRect(px, py, m.size + 0.5, m.size + 0.5);
    }
  }

  // Подсветка допустимых соседних клеток при перетаскивании героя/существа на карту
  let hoverPath = null;
  if (dragState?.active && activeSquad) {
    const canSplitHero = dragState.kind === 'hero' && (activeSquad.heroes?.length || 0) > 1;
    if (canSplitHero) {
      const validTiles = getValidSplitTiles(expedition, activeSquad, 1);
      const pulse = 0.55 + Math.sin(timeSec * 6.5) * 0.25;
      for (const vt of validTiles) {
        const vx = m.offsetX + vt.x * m.size;
        const vy = m.offsetY + vt.y * m.size;
        const isHov = dragState.hoverTile && dragState.hoverTile.x === vt.x && dragState.hoverTile.y === vt.y;
        ctx.fillStyle = isHov ? 'rgba(250, 214, 108, 0.36)' : `rgba(92, 232, 138, ${(0.18 * pulse).toFixed(3)})`;
        ctx.fillRect(vx + 2, vy + 2, m.size - 4, m.size - 4);
        ctx.strokeStyle = isHov ? '#ffe284' : `rgba(110, 242, 152, ${(0.7 + 0.3 * pulse).toFixed(3)})`;
        ctx.lineWidth = isHov ? 2.8 : 2;
        ctx.strokeRect(vx + 2, vy + 2, m.size - 4, m.size - 4);
      }
    }
    // Подсвечиваем соседние дружественные отряды (передача героя или стека существ)
    for (const sq of expedition.squads || []) {
      if (sq.id === activeSquad.id) continue;
      if (Math.max(Math.abs(sq.x - activeSquad.x), Math.abs(sq.y - activeSquad.y)) > 2) continue;
      const vx = m.offsetX + sq.x * m.size;
      const vy = m.offsetY + sq.y * m.size;
      const isHov = dragState.hoverTile && dragState.hoverTile.x === sq.x && dragState.hoverTile.y === sq.y;
      ctx.fillStyle = isHov ? 'rgba(118, 198, 255, 0.38)' : 'rgba(92, 168, 248, 0.2)';
      ctx.fillRect(vx + 2, vy + 2, m.size - 4, m.size - 4);
      ctx.strokeStyle = isHov ? '#cdeaff' : '#74baff';
      ctx.lineWidth = isHov ? 2.8 : 2;
      ctx.strokeRect(vx + 2, vy + 2, m.size - 4, m.size - 4);
    }
    if (dragState.hoverTile) {
      const hx = m.offsetX + dragState.hoverTile.x * m.size;
      const hy = m.offsetY + dragState.hoverTile.y * m.size;
      const adjFriend = getSquadAt(expedition, dragState.hoverTile.x, dragState.hoverTile.y, activeSquad.id);
      const validEmpty = canSplitHero && Math.max(Math.abs(dragState.hoverTile.x - activeSquad.x), Math.abs(dragState.hoverTile.y - activeSquad.y)) <= 2;
      if (!adjFriend && !validEmpty) {
        ctx.strokeStyle = 'rgba(235, 92, 82, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(hx + 2, hy + 2, m.size - 4, m.size - 4);
      }
    }
  } else if (hoverTile && !travelState?.active && activeSquad) {
    // Подсветка только клетки под курсором
    hoverPath = findMapPath(expedition, hoverTile.x, hoverTile.y, activeSquad);
    const hx = m.offsetX + hoverTile.x * m.size;
    const hy = m.offsetY + hoverTile.y * m.size;
    ctx.fillStyle = hoverPath ? 'rgba(250, 218, 120, 0.14)' : 'rgba(230, 86, 76, 0.14)';
    ctx.fillRect(hx + 1, hy + 1, m.size - 2, m.size - 2);
    ctx.strokeStyle = hoverPath ? 'rgba(252, 220, 122, 0.92)' : 'rgba(232, 96, 86, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 1.5, hy + 1.5, m.size - 3, m.size - 3);
  }

  // 3) Единая Y-сортировка (painter's algorithm) всех гор, лесов, замков, объектов и отрядов
  const drawList = [];
  const yStart = Math.max(0, m.startY - 2);
  const yEnd = Math.min(m.rows - 1, m.endY + 3);
  const xStart = Math.max(0, m.startX - 2);
  const xEnd = Math.min(m.cols - 1, m.endX + 2);

  for (let y = yStart; y <= yEnd; y++) {
    const row = expedition.tiles[y];
    for (let x = xStart; x <= xEnd; x++) {
      const tile = row[x];
      const cx = m.offsetX + (x + 0.5) * m.size;
      const cy = m.offsetY + (y + 0.5) * m.size;

      if (tile.explored !== false) {
        if (tile.type === TILE_TYPES.MOUNTAIN) {
          drawList.push({
            sortY: y + 0.36,
            draw: () => drawMountainMassif(ctx, expedition, x, y, cx, cy, m.size, seed),
          });
        } else if (tile.type === TILE_TYPES.FOREST) {
          drawList.push({
            sortY: y + 0.32,
            draw: () => drawForestCluster(ctx, x, y, cx, cy, m.size, seed),
          });
        }
      }

      const obj = tile.object;
      if (!obj) continue;
      if (tile.explored === false && obj.type !== OBJECT_TYPES.PORTAL && !obj.isRivalHeroSquad && !obj.isMonsterTarget) continue;

      if (obj.type === OBJECT_TYPES.CASTLE) {
        drawList.push({
          sortY: y + 0.58,
          draw: () => drawCastleObject(ctx, cx, cy, m.size, obj, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.ALTAR) {
        drawList.push({
          sortY: y + 0.5,
          draw: () => drawAltarObject(ctx, cx, cy, m.size, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
        drawList.push({
          sortY: y + 0.46,
          draw: () => drawChestObject(ctx, cx, cy, m.size, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.PORTAL) {
        drawList.push({
          sortY: y + 0.54,
          draw: () => drawPortalObject(ctx, cx, cy, m.size, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.MINE) {
        drawList.push({
          sortY: y + 0.48,
          draw: () => drawMineObject(ctx, cx, cy, m.size, obj, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.DWELLING) {
        drawList.push({
          sortY: y + 0.5,
          draw: () => drawDwellingObject(ctx, cx, cy, m.size, obj, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.SHRINE) {
        drawList.push({
          sortY: y + 0.48,
          draw: () => drawShrineObject(ctx, cx, cy, m.size, obj, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.GOLD_PILE && !obj.collected) {
        drawList.push({
          sortY: y + 0.44,
          draw: () => drawGoldPileObject(ctx, cx, cy, m.size, timeSec),
        });
      } else if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
        drawList.push({
          sortY: y + 0.62,
          draw: () => {
            const firstEntry = obj.enemy?.units?.[0];
            const leadTpl = firstEntry && typeof firstEntry === 'object' ? firstEntry.typeId : firstEntry || 'bandit';
            const totalCount =
              obj.enemy?.totalCount ||
              (obj.enemy?.units || []).reduce((acc, u) => acc + (u && typeof u === 'object' ? Number(u.count || 1) : 1), 0) ||
              1;
            const threat = getEnemyThreatInfo(obj.enemy, expedition.entryPower);

            const isGoalTarget = Boolean(obj.isRivalHeroSquad || obj.isMonsterTarget);
            const ringColor = obj.isMonsterTarget ? '#f0655d' : obj.isRivalHeroSquad ? '#f59553' : threat.color;

            ctx.strokeStyle = ringColor;
            ctx.globalAlpha = isGoalTarget ? 0.92 : 0.72;
            ctx.lineWidth = isGoalTarget ? 2.6 : 2;
            ctx.beginPath();
            ctx.ellipse(cx, cy + m.size * 0.28, m.size * (isGoalTarget ? 0.42 : 0.36), m.size * (isGoalTarget ? 0.16 : 0.14), 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;

            if (obj.isRivalHeroSquad) {
              drawFlagWave(ctx, cx + m.size * 0.26, cy + m.size * 0.16, m.size, '#c9433d', '#f7d694', timeSec, 1.12);
            }

            drawUnitSprite(
              ctx,
              { id: obj.id, unitKind: 'enemy', enemyTypeId: leadTpl, team: 'enemy' },
              cx,
              cy + m.size * 0.3,
              m.size * (isGoalTarget ? 1.18 : 1.0),
              timeSec,
              { facing: -1, anchorFeet: true }
            );

            const badgeText = obj.isMonsterTarget
              ? `★ ур.${obj.monsterTier || 7}`
              : obj.isRivalHeroSquad
                ? `⚔ ×${totalCount}`
                : `×${totalCount}`;
            ctx.font = 'bold 10px system-ui, sans-serif';
            const bw = Math.max(22, ctx.measureText(badgeText).width + 8);
            const bx = Math.round(cx - bw / 2);
            const by = Math.round(cy + m.size * 0.18);
            ctx.fillStyle = 'rgba(18, 14, 12, 0.92)';
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, 13.5, 3);
            ctx.fill();
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.fillStyle = ringColor;
            ctx.textAlign = 'center';
            ctx.fillText(badgeText, cx, by + 10);
          },
        });
      }
    }
  }

  // Дружественные отряды (крупнее + развевающееся знамя игрока)
  for (const sq of expedition.squads || []) {
    const isAct = activeSquad && sq.id === activeSquad.id;
    const drawX = isAct && travelState?.active ? travelState.renderX : sq.x;
    const drawY = isAct && travelState?.active ? travelState.renderY : sq.y;
    if (drawX < m.startX - 2 || drawX > m.endX + 2 || drawY < m.startY - 2 || drawY > m.endY + 2) continue;

    drawList.push({
      sortY: drawY + 0.72,
      draw: () => {
        const facing = isAct ? travelState?.facing ?? 1 : 1;
        const hopLift = isAct ? travelState?.hopLift ?? 0 : 0;
        const hx = m.offsetX + (drawX + 0.5) * m.size;
        const hy = m.offsetY + (drawY + 0.5) * m.size;
        const leadHero = sq.heroes?.[0] || { role: 'warrior', id: sq.id, level: 1 };

        const isP2 = sq.owner === 'p2';
        // Золотое/синее/алое кольцо выбора
        const pulse = isAct ? 0.8 + Math.sin(timeSec * 5) * 0.2 : 0.75;
        ctx.strokeStyle = isAct
          ? isP2
            ? `rgba(244, 122, 114, ${pulse})`
            : `rgba(250, 214, 108, ${pulse})`
          : isP2
            ? 'rgba(217, 83, 79, 0.88)'
            : 'rgba(110, 178, 245, 0.88)';
        ctx.lineWidth = isAct ? 3 : 2.2;
        ctx.beginPath();
        ctx.ellipse(hx, hy + m.size * 0.28, m.size * 0.42, m.size * 0.16, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Высокое развевающееся знамя отряда игрока
        drawFlagWave(
          ctx,
          hx - facing * m.size * 0.28,
          hy + m.size * 0.16 + hopLift,
          m.size,
          isP2 ? '#c9433d' : isAct ? '#2f76d4' : '#4a90d8',
          isP2 ? '#f7d694' : '#f5cd64',
          timeSec,
          1.28
        );

        // Крупный силуэт героя (читается сразу на любом масштабе!)
        drawUnitSprite(
          ctx,
          { ...leadHero, unitKind: 'hero', team: isP2 ? 'enemy' : 'ally' },
          hx,
          hy + m.size * 0.3,
          m.size * 1.38,
          timeSec,
          { facing, offsetY: hopLift, anchorFeet: true }
        );

        const totalMembers = (sq.heroes?.length || 0) + (sq.supportUnits?.length || 0);
        if (totalMembers > 1) {
          const lbl = `${sq.heroes.length}г${sq.supportUnits.length ? `+${sq.supportUnits.length}` : ''}`;
          ctx.font = 'bold 10px system-ui, sans-serif';
          const lw = Math.max(24, ctx.measureText(lbl).width + 8);
          ctx.fillStyle = 'rgba(16, 18, 14, 0.92)';
          ctx.beginPath();
          ctx.roundRect(hx - lw / 2, hy + m.size * 0.22, lw, 14, 3);
          ctx.fill();
          ctx.strokeStyle = isAct ? '#f2ca6b' : '#7ac2ff';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = isAct ? '#ffe8a8' : '#b8dcff';
          ctx.textAlign = 'center';
          ctx.fillText(lbl, hx, hy + m.size * 0.22 + 10);
        }
      },
    });
  }

  drawList.sort((a, b) => a.sortY - b.sortY);
  for (let i = 0; i < drawList.length; i++) {
    drawList[i].draw();
  }

  // 4) Стрелки маршрута поверх карты, чтобы путь никогда не терялся за деревьями и горами
  if (hoverPath?.path?.length && !travelState?.active && activeSquad) {
    drawPathArrows(ctx, expedition, activeSquad, hoverPath.path, m);
  } else if (activeSquad?.queuedPath?.length && !travelState?.active) {
    drawPathArrows(ctx, expedition, activeSquad, activeSquad.queuedPath, m);
  }

  // 6) Резная золотая граница мира
  ctx.strokeStyle = 'rgba(218, 174, 78, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(m.offsetX, m.offsetY, m.mapW, m.mapH);

  return { metrics: m, hoverPath };
}
