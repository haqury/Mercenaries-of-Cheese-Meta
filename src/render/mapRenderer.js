import { drawDwellingFromCastle, preloadTownPanoramas } from '../castleScene.js';
import { OBJECT_TYPES, TILE_TYPES } from '../logic/constants.js';
import { getEnemyThreatInfo, isPassable } from '../logic/mapGen.js';
import { findMapPath, getActiveSquad, getAggroEnemyAt, getSquadAt, getStepCost, getValidSplitTiles } from '../logic/mapLogic.js';
import { drawUnitSprite } from '../sprites.js';
import {
  fbm2D,
  getMapSprite,
  hash2,
  loadOptionalMapSprites,
  prebakeMapSprites,
  smoothstep,
  valueNoise2D,
} from '../mapSprites.js';

// ---------- Вспомогательные функции карты ----------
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
  return expedition.tiles[y]?.[x] || null;
}

function isTileType(expedition, x, y, type) {
  const t = getTile(expedition, x, y);
  return Boolean(t && t.type === type);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  const k = clamp01(t);
  return [
    lerp(c1[0], c2[0], k),
    lerp(c1[1], c2[1], k),
    lerp(c1[2], c2[2], k),
  ];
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

// ---------- Кэши запечённого ландшафта, тумана войны и миникарты ----------
const CHUNK_TILES = 16;
const CHUNK_TILE_PX = 28;
const MAX_CACHED_CHUNKS = 72;

let cachedExpId = null;
const groundChunkCache = new Map();

let fogMaskCanvas = null;
let fogMaskW = 0;
let fogMaskH = 0;
let fogCloudPatternCanvas = null;
let fogLastStamp = 0;

let minimapBufCanvas = null;
let minimapBufW = 0;
let minimapBufH = 0;
let minimapLastStamp = 0;

function ensureCacheForExpedition(expedition) {
  const id = expedition?.id || 'default';
  if (cachedExpId !== id) {
    groundChunkCache.clear();
    cachedExpId = id;
    fogLastStamp = 0;
    minimapLastStamp = 0;
  }
}

function getPolylinesForRegion(expedition, x0, y0, x1, y1) {
  const pad = 3;
  const rx0 = x0 - pad;
  const ry0 = y0 - pad;
  const rx1 = x1 + 1 + pad;
  const ry1 = y1 + 1 + pad;

  if (Array.isArray(expedition.roadPaths) && expedition.roadPaths.length > 0) {
    const out = [];
    for (const edge of expedition.roadPaths) {
      const pts = edge?.points;
      if (!pts || pts.length < 2) continue;
      let touches = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.x >= rx0 && p.x <= rx1 && p.y >= ry0 && p.y <= ry1) {
          touches = true;
          break;
        }
      }
      if (touches) out.push(pts);
    }
    return out;
  }

  // Fallback для старых сохранений без roadPaths: восстанавливаем короткие отрезки из соседних тайлов дороги
  const out = [];
  const dirs = [[1, 0], [0, 1]];
  for (let y = Math.max(0, y0 - 1); y <= Math.min(expedition.rows - 1, y1 + 1); y++) {
    for (let x = Math.max(0, x0 - 1); x <= Math.min(expedition.cols - 1, x1 + 1); x++) {
      if (!isTileType(expedition, x, y, TILE_TYPES.ROAD)) continue;
      let hasNeighbor = false;
      for (const [dx, dy] of dirs) {
        if (isTileType(expedition, x + dx, y + dy, TILE_TYPES.ROAD)) {
          out.push([{ x: x + 0.5, y: y + 0.5 }, { x: x + dx + 0.5, y: y + dy + 0.5 }]);
          hasNeighbor = true;
        }
      }
      if (!hasNeighbor) {
        out.push([{ x: x + 0.48, y: y + 0.5 }, { x: x + 0.52, y: y + 0.5 }]);
      }
    }
  }
  return out;
}

/**
 * Многослойная живописная утрамбованная тропа поверх ImageData:
 * - широкая мягкая подложка из вытоптанной земли и мха
 * - средняя песчано-глинистая колея с зернистым шумом
 * - рваные органические обочины с пучками травы и мелкими камешками
 */
function paintOrganicRoadDabs(data, imgW, imgH, expedition, x0, y0, x1, y1, originX, originY, ts, seed) {
  const polylines = getPolylinesForRegion(expedition, x0, y0, x1, y1);
  if (polylines.length === 0) return;

  const blendPx = (ix, iy, r, g, b, a) => {
    if (ix < 0 || iy < 0 || ix >= imgW || iy >= imgH || a <= 0) return;
    const idx = (iy * imgW + ix) * 4;
    const k = a > 1 ? 1 : a;
    data[idx] = clampByte(data[idx] * (1 - k) + r * k);
    data[idx + 1] = clampByte(data[idx + 1] * (1 - k) + g * k);
    data[idx + 2] = clampByte(data[idx + 2] * (1 - k) + b * k);
  };

  const stampDab = (cx, cy, radius, layer) => {
    const pad = Math.ceil(radius + 2);
    const px0 = Math.max(0, Math.floor(cx - pad));
    const px1 = Math.min(imgW - 1, Math.ceil(cx + pad));
    const py0 = Math.max(0, Math.floor(cy - pad));
    const py1 = Math.min(imgH - 1, Math.ceil(cy + pad));
    for (let y = py0; y <= py1; y++) {
      for (let x = px0; x <= px1; x++) {
        const wx = x / ts + originX;
        const wy = y / ts + originY;
        const edgeJitter = (fbm2D(wx * 4.8, wy * 4.8, seed + 511, 2) - 0.5) * 0.56;
        const dist = Math.hypot(x - cx, y - cy) / radius + edgeJitter;
        if (dist >= 1) continue;
        const grain = (hash2(x, y, seed + 619) - 0.5) * 26;
        const grit = fbm2D(wx * 12, wy * 12, seed + 701, 2);
        const soft = smoothstep(1 - dist);

        if (layer === 0) {
          // Широкая вытоптанная земляная подложка
          const col = lerpRgb([72, 58, 36], [108, 86, 52], grit);
          blendPx(x, y, col[0] + grain * 0.6, col[1] + grain * 0.6, col[2] + grain * 0.5, soft * 0.84);
        } else if (layer === 1) {
          // Основная песчано-глинистая дорога
          const col = lerpRgb([138, 110, 68], [186, 152, 98], grit);
          blendPx(x, y, col[0] + grain, col[1] + grain * 0.9, col[2] + grain * 0.75, soft * 0.92);
        } else {
          // Центральная освещённая колея с камешками
          const col = lerpRgb([184, 154, 104], [220, 194, 138], grit);
          blendPx(x, y, col[0] + grain * 0.8, col[1] + grain * 0.75, col[2] + grain * 0.65, soft * 0.64);
        }
      }
    }
  };

  // Рисуем 3 прохода по полилиниям с лёгким суб-тайловым шагом (никаких ровных векторных труб!)
  const layers = [
    { rMul: 0.39, stepMul: 0.2, idx: 0 },  // широкая подложка вытоптанной земли
    { rMul: 0.26, stepMul: 0.16, idx: 1 }, // средняя песчано-глинистая полоса
    { rMul: 0.14, stepMul: 0.14, idx: 2 }, // солнечная колея
  ];

  for (const layer of layers) {
    const step = Math.max(0.08, layer.stepMul);
    for (const pts of polylines) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        const samples = Math.max(1, Math.ceil(segLen / step));
        for (let s = 0; s <= samples; s++) {
          const t = s / samples;
          const wx = lerp(a.x, b.x, t);
          const wy = lerp(a.y, b.y, t);
          const px = (wx - originX) * ts;
          const py = (wy - originY) * ts;
          if (px < -ts || py < -ts || px > imgW + ts || py > imgH + ts) continue;
          const nW = fbm2D(wx * 2.1, wy * 2.1, seed + 887, 2);
          const r = ts * layer.rMul * (0.86 + nW * 0.3);
          const jx = (hash2(Math.round(wx * 10), Math.round(wy * 10), seed + 907 + layer.idx) - 0.5) * ts * 0.08;
          const jy = (hash2(Math.round(wy * 10), Math.round(wx * 10), seed + 919 + layer.idx) - 0.5) * ts * 0.08;
          stampDab(px + jx, py + jy, r, layer.idx);
        }
      }
    }
  }

  // Пучки травы и мелкие камешки на рваных обочинах дороги
  for (const pts of polylines) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const dx = (b.x - a.x) / Math.max(0.001, segLen);
      const dy = (b.y - a.y) / Math.max(0.001, segLen);
      const nx = -dy;
      const ny = dx;
      const count = Math.ceil(segLen * 3.5);
      for (let k = 0; k < count; k++) {
        const t = k / Math.max(1, count);
        const side = hash2(i, k, seed + 1009) > 0.5 ? 1 : -1;
        const off = ts * (0.28 + hash2(k, i, seed + 1021) * 0.14) * side;
        const wx = lerp(a.x, b.x, t);
        const wy = lerp(a.y, b.y, t);
        const px = Math.round((wx - originX) * ts + nx * off);
        const py = Math.round((wy - originY) * ts + ny * off);
        if (px < 1 || py < 1 || px >= imgW - 1 || py >= imgH - 1) continue;
        if (hash2(px, py, seed + 1033) > 0.52) {
          // Травинка у обочины
          blendPx(px, py, 58, 98, 38, 0.85);
          blendPx(px, py - 1, 98, 146, 54, 0.72);
          blendPx(px + 1, py, 44, 78, 30, 0.65);
        } else {
          // Мелкий камешек
          blendPx(px, py, 198, 184, 152, 0.78);
          blendPx(px + 1, py + 1, 92, 78, 56, 0.62);
        }
      }
    }
  }
}

/**
 * Генератор бесшовной живописной земли (export согласно ТЗ).
 * Запекает участок карты [x0..x1, y0..y1] в отдельный offscreen canvas
 * с многооктавным шумом (трава, мох, сухая земля, цветущие лужайки,
 * микрошум травинок, мягкие тени облаков), берегами воды и многослойными дорогами.
 */
export function createTerrainCanvas(expedition, x0, y0, x1, y1, tilePx = CHUNK_TILE_PX, seed = null) {
  const actualSeed = seed ?? expSeedOf(expedition);
  const wTiles = x1 - x0 + 1;
  const hTiles = y1 - y0 + 1;
  const imgW = Math.max(1, Math.round(wTiles * tilePx));
  const imgH = Math.max(1, Math.round(hTiles * tilePx));

  if (typeof document === 'undefined' || !document.createElement) return null;
  const canvas = document.createElement('canvas');
  canvas.width = imgW;
  canvas.height = imgH;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(imgW, imgH);
  const d = img.data;

  // Палитры живописного луга HoMM3
  const grassRich = [88, 134, 52];
  const grassDeep = [58, 98, 38];
  const mossOlive = [112, 126, 54];
  const scorchedEarth = [132, 108, 66];
  const flowerMeadow = [104, 148, 56];

  const forestFloor = [44, 72, 30];
  const mountainFloor = [98, 92, 74];

  const waterDeep = [22, 68, 108];
  const waterMid = [38, 104, 142];
  const waterShallow = [68, 142, 152];
  const bankSand = [166, 142, 96];

  // Вычисляем плавное влияние соседних биомов по координатам
  const sampleInfluence = (wx, wy, targetType) => {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const fx = smoothstep(clamp01(wx - ix));
    const fy = smoothstep(clamp01(wy - iy));
    const v00 = isTileType(expedition, ix, iy, targetType) ? 1 : 0;
    const v10 = isTileType(expedition, ix + 1, iy, targetType) ? 1 : 0;
    const v01 = isTileType(expedition, ix, iy + 1, targetType) ? 1 : 0;
    const v11 = isTileType(expedition, ix + 1, iy + 1, targetType) ? 1 : 0;
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };

  for (let py = 0; py < imgH; py++) {
    const wy = y0 + (py + 0.5) / tilePx;
    for (let px = 0; px < imgW; px++) {
      const wx = x0 + (px + 0.5) / tilePx;
      const idx = (py * imgW + px) * 4;

      // Многооктавный шум для биомных пятен и органического рельефа
      const nMacro = fbm2D(wx * 0.14, wy * 0.14, actualSeed + 11, 3);
      const nMoss = fbm2D(wx * 0.28 + 19.3, wy * 0.28 - 11.7, actualSeed + 37, 2);
      const nDry = fbm2D(wx * 0.22 - 7.1, wy * 0.22 + 23.9, actualSeed + 73, 2);
      const nCloud = fbm2D(wx * 0.08 + 5.2, wy * 0.08 + 12.6, actualSeed + 131, 2);
      const nMicro = hash2(Math.floor(wx * tilePx), Math.floor(wy * tilePx), actualSeed + 211);
      const nBlade = valueNoise2D(wx * 9.5, wy * 13.0, actualSeed + 257);

      // Базовая смесь луговой травы, оливкового мха и сухих проплешин
      let col = lerpRgb(grassDeep, grassRich, clamp01(nMacro * 1.18 - 0.08));
      if (nMoss > 0.52) {
        col = lerpRgb(col, mossOlive, clamp01((nMoss - 0.52) * 2.1) * 0.72);
      }
      if (nDry > 0.64) {
        col = lerpRgb(col, scorchedEarth, clamp01((nDry - 0.64) * 2.4) * 0.52);
      }
      // Светлые цветущие лужайки
      if (nMacro > 0.62 && nDry < 0.52) {
        col = lerpRgb(col, flowerMeadow, clamp01((nMacro - 0.62) * 2.5) * 0.55);
        if (nMicro > 0.992) {
          const flType = hash2(px, py, actualSeed + 409);
          col = flType < 0.45 ? [248, 240, 206] : flType < 0.78 ? [248, 212, 88] : [238, 174, 188];
        }
      }

      // Микрошум травинок и редких камешков
      const bladeShade = (nBlade - 0.5) * 18 + (nMicro - 0.5) * 14;
      col[0] += bladeShade * 0.9;
      col[1] += bladeShade * 1.05;
      col[2] += bladeShade * 0.65;
      if (nMicro < 0.008) {
        col = lerpRgb(col, [168, 158, 138], 0.7);
      }

      // Мягкая лесная подстилка под рощами
      const warpX = wx + (nMoss - 0.5) * 0.36;
      const warpY = wy + (nDry - 0.5) * 0.36;
      const fInf = sampleInfluence(warpX - 0.5, warpY - 0.5, TILE_TYPES.FOREST);
      if (fInf > 0.01) {
        col = lerpRgb(col, forestFloor, clamp01(fInf * 1.15) * 0.62);
      }

      // Каменисто-пыльные склоны у подножия гор
      const mInf = sampleInfluence(warpX - 0.5, warpY - 0.5, TILE_TYPES.MOUNTAIN);
      if (mInf > 0.01) {
        col = lerpRgb(col, mountainFloor, clamp01(mInf * 1.15) * 0.72);
      }

      // Плавные естественные берега воды
      const wInf = sampleInfluence(warpX - 0.5, warpY - 0.5, TILE_TYPES.WATER);
      if (wInf > 0.14) {
        if (wInf < 0.36) {
          const bt = (wInf - 0.14) / 0.22;
          col = lerpRgb(col, bankSand, smoothstep(bt) * 0.92);
        } else if (wInf < 0.55) {
          const st = (wInf - 0.36) / 0.19;
          col = lerpRgb(bankSand, waterShallow, smoothstep(st));
          if (wInf > 0.4 && wInf < 0.46 && nBlade > 0.66) {
            col = lerpRgb(col, [216, 238, 240], 0.55); // береговая пена
          }
        } else {
          const dt = clamp01((wInf - 0.55) / 0.4);
          col = lerpRgb(waterMid, waterDeep, dt);
          const caust = fbm2D(wx * 2.4, wy * 2.4, actualSeed + 313, 2);
          col[0] += (caust - 0.5) * 14;
          col[1] += (caust - 0.5) * 20;
          col[2] += (caust - 0.5) * 24;
        }
      }

      // Мягкие тени от облаков, запечённые в ландшафт
      if (nCloud < 0.44) {
        const shade = clamp01((0.44 - nCloud) / 0.26) * 0.22;
        col[0] *= 1 - shade * 1.05;
        col[1] *= 1 - shade * 0.96;
        col[2] *= 1 - shade * 0.82;
      } else if (nCloud > 0.62) {
        const sun = clamp01((nCloud - 0.62) / 0.24) * 0.09;
        col[0] += sun * 38;
        col[1] += sun * 34;
        col[2] += sun * 18;
      }

      d[idx] = clampByte(col[0]);
      d[idx + 1] = clampByte(col[1]);
      d[idx + 2] = clampByte(col[2]);
      d[idx + 3] = 255;
    }
  }

  // Многослойные утрамбованные MST-дороги прямо поверх пиксельного буфера
  paintOrganicRoadDabs(d, imgW, imgH, expedition, x0, y0, x1, y1, x0, y0, tilePx, actualSeed);

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function getGroundChunkCanvas(expedition, cx, cy, seed) {
  const x0 = cx * CHUNK_TILES;
  const y0 = cy * CHUNK_TILES;
  const x1 = Math.min(expedition.cols - 1, x0 + CHUNK_TILES - 1);
  const y1 = Math.min(expedition.rows - 1, y0 + CHUNK_TILES - 1);
  if (x0 > x1 || y0 > y1) return null;

  const key = `${cx},${cy}`;
  if (groundChunkCache.has(key)) {
    const existing = groundChunkCache.get(key);
    groundChunkCache.delete(key);
    groundChunkCache.set(key, existing);
    return existing;
  }

  const chunk = createTerrainCanvas(expedition, x0, y0, x1, y1, CHUNK_TILE_PX, seed);
  if (!chunk) return null;

  groundChunkCache.set(key, chunk);
  if (groundChunkCache.size > MAX_CACHED_CHUNKS) {
    const oldest = groundChunkCache.keys().next().value;
    groundChunkCache.delete(oldest);
  }
  return chunk;
}

// ---------- Живые мини-эффекты поверх запечённых спрайтов ----------
function drawFlagWave(ctx, x, y, s, color = '#3f84db', trim = '#f5ca64', t = 0, scale = 1) {
  const poleH = s * 0.42 * scale;
  const flagW = s * 0.28 * scale;
  const flagH = s * 0.16 * scale;
  const wave1 = Math.sin(t * 5.2 + x * 0.05) * flagH * 0.22;
  const wave2 = Math.sin(t * 5.2 + x * 0.05 - 1.4) * flagH * 0.28;

  ctx.save();
  ctx.strokeStyle = '#382a18';
  ctx.lineWidth = Math.max(1.2, s * 0.045 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - poleH);
  ctx.stroke();

  const grad = ctx.createLinearGradient(x, y - poleH, x + flagW, y - poleH + flagH);
  grad.addColorStop(0, trim);
  grad.addColorStop(0.28, color);
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - poleH);
  ctx.quadraticCurveTo(x + flagW * 0.48, y - poleH + wave1, x + flagW, y - poleH + flagH * 0.22 + wave2);
  ctx.lineTo(x + flagW * 0.78, y - poleH + flagH * 0.5 + wave2 * 0.65);
  ctx.lineTo(x + flagW, y - poleH + flagH * 0.8 + wave2);
  ctx.quadraticCurveTo(x + flagW * 0.48, y - poleH + flagH + wave1, x, y - poleH + flagH);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.arc(x, y - poleH - 1, Math.max(1.5, s * 0.042 * scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawChimneySmoke(ctx, x, y, s, t, seed = 0) {
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const phase = (t * 0.42 + i * 0.25 + seed * 0.13) % 1;
    const px = x + Math.sin(t * 1.1 + i * 1.7 + seed) * s * 0.06 + phase * s * 0.18;
    const py = y - phase * s * 0.52;
    const r = s * (0.04 + phase * 0.095);
    const alpha = Math.sin(phase * Math.PI) * 0.34;
    ctx.fillStyle = `rgba(226, 224, 214, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSpriteAnchored(ctx, sprite, cx, cy, targetW) {
  if (!sprite || !sprite.canvas) return null;
  const scale = targetW / sprite.w;
  const dw = sprite.w * scale;
  const dh = sprite.h * scale;
  const dx = cx - sprite.anchorX * scale;
  const dy = cy - sprite.anchorY * scale;
  ctx.drawImage(sprite.canvas, dx, dy, dw, dh);
  return { dx, dy, scale, dw, dh };
}

function drawSoftHalo(ctx, cx, cy, rx, ry, innerColor, outerColor) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / Math.max(1, rx));
  const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.68, innerColor.replace(/[\d.]+\)$/, '0.24)'));
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- Слой мягкого облачного тумана войны (без квадратных ступенек!) ----------
function getCloudTextureCanvas() {
  if (fogCloudPatternCanvas || typeof document === 'undefined') return fogCloudPatternCanvas;
  const sz = 160;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(sz, sz);
  const d = img.data;
  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      // Тороидальный (бесшовный) шум облаков
      const nx = x / sz;
      const ny = y / sz;
      const c1 = fbm2D(nx * 5, ny * 5, 7001, 4);
      const c2 = fbm2D(nx * 9 + 4.1, ny * 9 - 2.3, 7043, 3);
      const w = clamp01(c1 * 0.65 + c2 * 0.35);
      const idx = (y * sz + x) * 4;
      d[idx] = clampByte(lerp(18, 46, w));
      d[idx + 1] = clampByte(lerp(22, 52, w));
      d[idx + 2] = clampByte(lerp(18, 48, w));
      d[idx + 3] = clampByte(lerp(90, 210, w));
    }
  }
  ctx.putImageData(img, 0, 0);
  fogCloudPatternCanvas = c;
  return c;
}

function updateFogMaskCanvas(expedition, seed) {
  const cols = expedition.cols;
  const rows = expedition.rows;
  const res = 2; // 2px на тайл для плавного рваного облачного края
  const mw = cols * res;
  const mh = rows * res;
  if (!fogMaskCanvas || fogMaskW !== mw || fogMaskH !== mh) {
    fogMaskCanvas = document.createElement('canvas');
    fogMaskCanvas.width = mw;
    fogMaskCanvas.height = mh;
    fogMaskW = mw;
    fogMaskH = mh;
    fogLastStamp = 0;
  }
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - fogLastStamp < 95) return fogMaskCanvas;
  fogLastStamp = now;

  const fctx = fogMaskCanvas.getContext('2d');
  const img = fctx.createImageData(mw, mh);
  const d = img.data;

  const isExplored = (tx, ty) => {
    const t = getTile(expedition, tx, ty);
    return t ? t.explored !== false : false;
  };

  for (let py = 0; py < mh; py++) {
    const wy = (py + 0.5) / res;
    for (let px = 0; px < mw; px++) {
      const wx = (px + 0.5) / res;
      const idx = (py * mw + px) * 4;

      // Быстрая проверка: далеко от границы не считаем тяжёлый шум краёв
      const tx0 = Math.floor(wx);
      const ty0 = Math.floor(wy);
      const cState = isExplored(tx0, ty0);
      let nearEdge = false;
      for (let cy = -1; cy <= 1 && !nearEdge; cy++) {
        for (let cx = -1; cx <= 1; cx++) {
          if (isExplored(tx0 + cx, ty0 + cy) !== cState) { nearEdge = true; break; }
        }
      }
      if (!nearEdge) {
        if (cState) { d[idx + 3] = 0; continue; }
        const tile = getTile(expedition, tx0, ty0);
        const peek = tile?.object?.type === OBJECT_TYPES.PORTAL || tile?.object?.isRivalHeroSquad || tile?.object?.isMonsterTarget;
        const ct = valueNoise2D(wx * 0.35, wy * 0.35, seed + 997);
        d[idx] = clampByte(lerp(14, 34, ct));
        d[idx + 1] = clampByte(lerp(19, 40, ct));
        d[idx + 2] = clampByte(lerp(16, 36, ct));
        d[idx + 3] = clampByte((peek ? 0.58 : 1.0) * 255);
        continue;
      }

      // Рваное возмущение границы тумана (убираем квадратные ступеньки!)
      const edgeWarp = fbm2D(wx * 0.55, wy * 0.55, seed + 881, 2);
      const sx = wx + (edgeWarp - 0.5) * 0.85;
      const sy = wy + (fbm2D(wx * 0.55 + 7.2, wy * 0.55 - 5.1, seed + 911, 2) - 0.5) * 0.85;

      // Билинейная выборка разведанности в окрестности 3×3
      let unexploredSum = 0;
      let wSum = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = Math.floor(sx + ox * 0.65);
          const ty = Math.floor(sy + oy * 0.65);
          const w = ox === 0 && oy === 0 ? 2.4 : ox === 0 || oy === 0 ? 1.15 : 0.65;
          unexploredSum += (isExplored(tx, ty) ? 0 : 1) * w;
          wSum += w;
        }
      }
      const fogVal = unexploredSum / wSum;
      if (fogVal <= 0.04) {
        d[idx + 3] = 0;
        continue;
      }

      // Лёгкая прозрачность над ключевым порталом и целями
      const tile = getTile(expedition, Math.floor(wx), Math.floor(wy));
      const peek = tile?.object?.type === OBJECT_TYPES.PORTAL || tile?.object?.isRivalHeroSquad || tile?.object?.isMonsterTarget;
      const cloudTone = fbm2D(wx * 0.35, wy * 0.35, seed + 997, 3);
      const alpha = smoothstep(clamp01((fogVal - 0.04) / 0.72)) * (peek ? 0.58 : 1.0);

      d[idx] = clampByte(lerp(14, 34, cloudTone));
      d[idx + 1] = clampByte(lerp(19, 40, cloudTone));
      d[idx + 2] = clampByte(lerp(16, 36, cloudTone));
      d[idx + 3] = clampByte(alpha * 255);
    }
  }
  fctx.putImageData(img, 0, 0);
  return fogMaskCanvas;
}

function drawFogOfWarLayer(ctx, expedition, m, seed, timeSec) {
  const mask = updateFogMaskCanvas(expedition, seed);
  if (!mask) return;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  // Лёгкое многослойное размытие кромки тумана войны (с безопасным фоллбэком)
  if ('filter' in ctx) {
    ctx.filter = `blur(${Math.max(4, Math.round(m.size * 0.22))}px)`;
  }
  ctx.drawImage(mask, m.offsetX, m.offsetY, m.mapW, m.mapH);
  if ('filter' in ctx) ctx.filter = 'none';

  // Второй проход для глубокого центра тумана и чёткой мягкой тени на границе
  ctx.globalAlpha = 0.88;
  ctx.drawImage(mask, m.offsetX, m.offsetY, m.mapW, m.mapH);
  ctx.globalAlpha = 1;

  // Дрейфующие клубы тумана вдоль видимых границ неразведанной зоны
  const cloudTex = getCloudTextureCanvas();
  if (cloudTex) {
    const driftX = (timeSec * 8) % cloudTex.width;
    const driftY = (timeSec * 3.5) % cloudTex.height;
    ctx.save();
    ctx.globalAlpha = 0.14;
    for (let y = m.startY; y <= m.endY; y += 2) {
      const row = expedition.tiles[y];
      for (let x = m.startX; x <= m.endX; x += 2) {
        if (row[x].explored !== false) continue;
        // Рисуем облачный клуб только рядом с границей
        const nearOpen =
          getTile(expedition, x + 1, y)?.explored !== false ||
          getTile(expedition, x - 1, y)?.explored !== false ||
          getTile(expedition, x, y + 1)?.explored !== false ||
          getTile(expedition, x, y - 1)?.explored !== false;
        if (!nearOpen) continue;
        const px = m.offsetX + (x + 0.5) * m.size;
        const py = m.offsetY + (y + 0.5) * m.size;
        const rad = m.size * 1.45;
        ctx.drawImage(
          cloudTex,
          Math.floor(driftX) % 64,
          Math.floor(driftY) % 64,
          96,
          96,
          px - rad,
          py - rad * 0.85,
          rad * 2,
          rad * 1.7
        );
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

// ---------- Миникарта ----------
export function renderMapMinimap(ctx, width, height, expedition, viewW = 900, viewH = 560, rivalTravel = null) {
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
          r = 40; g = 104; b = 148;
        } else if (tile.type === TILE_TYPES.MOUNTAIN) {
          r = 122; g = 118; b = 108;
        } else if (tile.type === TILE_TYPES.FOREST) {
          r = 42; g = 88; b = 40;
        } else if (tile.type === TILE_TYPES.ROAD) {
          r = 198; g = 168; b = 114;
        }
        const obj = tile.object;
        if (obj) {
          if (obj.type === OBJECT_TYPES.CASTLE) {
            const rivalOwner =
              obj.owner && obj.owner !== 'p1'
                ? (expedition.rivalFactions || []).find((f) => f.id === obj.owner) || null
                : null;
            if (rivalOwner) {
              const hx = (rivalOwner.color || '#cf4a44').replace('#', '');
              if (hx.length === 6) {
                r = parseInt(hx.slice(0, 2), 16);
                g = parseInt(hx.slice(2, 4), 16);
                b = parseInt(hx.slice(4, 6), 16);
              } else {
                r = 224; g = 92; b = 82;
              }
            } else if (obj.faction === 'undead') {
              r = obj.captured ? 72 : 106;
              g = obj.captured ? 236 : 217;
              b = obj.captured ? 222 : 207;
            } else if (obj.faction === 'elemental') {
              r = obj.captured ? 92 : 87;
              g = obj.captured ? 224 : 212;
              b = obj.captured ? 255 : 255;
            } else {
              r = obj.captured ? 86 : 230;
              g = obj.captured ? 168 : 226;
              b = obj.captured ? 255 : 210;
            }
          } else if (obj.type === OBJECT_TYPES.MINE) {
            if (obj.captured) {
              r = 86; g = 168; b = 255;
            } else {
              const mineColors = {
                gold: [242, 202, 107],
                wood: [196, 154, 108],
                metal: [165, 182, 201],
                sulfur: [230, 211, 77],
                crystals: [229, 116, 156],
                mercury: [157, 224, 240],
                gems: [155, 126, 245],
              };
              [r, g, b] = mineColors[obj.resource] || [226, 182, 68];
            }
          } else if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared && !obj.isRivalHeroSquad) {
            r = obj.isMonsterTarget ? 255 : 196;
            g = obj.isMonsterTarget ? 78 : 78;
            b = obj.isMonsterTarget ? 68 : 72;
          } else if (obj.type === OBJECT_TYPES.PORTAL) {
            r = 118; g = 224; b = 255;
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

  // Отличительные значки героев противника на мини-карте (ромбовидный штандарт с тёмным ореолом и золотым центром)
  const pulse = 0.78 + Math.sin(now * 0.006) * 0.22;
  for (const rf of expedition.rivalFactions || []) {
    if (!rf || !rf.alive || rf.defeated) continue;
    const anim = rivalTravel?.byFactionId?.[rf.id] || null;
    if (rf.heroesDefeated && !anim) {
      // Если герои соперника пали, но замки остались — отмечаем его замки контурным квадратом
      for (let yy = 0; yy < rows; yy++) {
        for (let xx = 0; xx < cols; xx++) {
          const oo = expedition.tiles[yy]?.[xx]?.object;
          if (!oo || oo.type !== OBJECT_TYPES.CASTLE || oo.owner !== rf.id) continue;
          const cx = (xx + 0.5) * sx;
          const cy = (yy + 0.5) * sy;
          ctx.save();
          ctx.strokeStyle = '#140c0a';
          ctx.lineWidth = 3;
          ctx.strokeRect(cx - 4, cy - 4, 8, 8);
          ctx.strokeStyle = rf.color || '#cf4a44';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 4, cy - 4, 8, 8);
          ctx.restore();
        }
      }
      continue;
    }
    const rx = anim ? anim.renderX : rf.x;
    const ry = anim ? anim.renderY : rf.y;
    if (typeof rx !== 'number' || typeof ry !== 'number') continue;
    const mx = (rx + 0.5) * sx;
    const my = (ry + 0.5) * sy;
    const sz = anim ? 6.2 : 5.0;

    ctx.save();
    // Пульсирующее кольцо для активного соперника или при его ходе
    if (anim) {
      ctx.strokeStyle = `rgba(255, 224, 130, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx, my, sz + 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Внешний тёмный контур и ромбовидный щит фракции соперника
    ctx.beginPath();
    ctx.moveTo(mx, my - sz - 0.8);
    ctx.lineTo(mx + sz, my);
    ctx.lineTo(mx, my + sz + 0.8);
    ctx.lineTo(mx - sz, my);
    ctx.closePath();
    ctx.fillStyle = rf.color || '#cf4a44';
    ctx.strokeStyle = '#110a08';
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.fill();
    // Внутренний золотой знак (быстро отличает героя от замка и монстров)
    ctx.beginPath();
    ctx.moveTo(mx, my - sz * 0.42);
    ctx.lineTo(mx + sz * 0.42, my);
    ctx.lineTo(mx, my + sz * 0.42);
    ctx.lineTo(mx - sz * 0.42, my);
    ctx.closePath();
    ctx.fillStyle = '#fff0b8';
    ctx.fill();
    ctx.restore();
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

// ---------- Стрелки маршрута (скрываем стрелки в неразведанном тумане войны!) ----------
function drawCrossedSwordsIcon(ctx, cx, cy, sz, col = '#ff7b6b') {
  ctx.save();
  ctx.translate(cx, cy);
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.rotate(dir * Math.PI * 0.25);
    // Лезвие
    ctx.strokeStyle = 'rgba(18, 12, 10, 0.92)';
    ctx.lineWidth = Math.max(4, sz * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, sz * 0.65);
    ctx.lineTo(0, -sz * 0.85);
    ctx.stroke();

    ctx.strokeStyle = '#f2f5f9';
    ctx.lineWidth = Math.max(2, sz * 0.2);
    ctx.beginPath();
    ctx.moveTo(0, sz * 0.45);
    ctx.lineTo(0, -sz * 0.82);
    ctx.stroke();

    // Гарда
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2.2, sz * 0.24);
    ctx.beginPath();
    ctx.moveTo(-sz * 0.4, sz * 0.28);
    ctx.lineTo(sz * 0.4, sz * 0.28);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawResourcePile(ctx, resource, cx, cy, size, timeSec, seed) {
  const s = size * 0.46;
  const glowA = 0.22 + Math.sin(timeSec * 3.8 + seed) * 0.12;
  ctx.save();
  if (resource === 'wood') {
    drawSoftHalo(ctx, cx, cy + s * 0.35, s * 1.15, s * 0.62, 'rgba(12, 10, 6, 0.38)', 'rgba(0,0,0,0)');
    // Стопка брёвен
    const logs = [
      { ox: -s * 0.22, oy: s * 0.16, r: s * 0.22 },
      { ox: s * 0.22, oy: s * 0.16, r: s * 0.22 },
      { ox: 0, oy: -s * 0.14, r: s * 0.22 },
    ];
    for (const lg of logs) {
      ctx.fillStyle = '#7c4d25';
      ctx.strokeStyle = '#3b220e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(cx + lg.ox - s * 0.34, cy + lg.oy - lg.r, s * 0.68, lg.r * 2, lg.r);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d9b17c';
      ctx.beginPath();
      ctx.ellipse(cx + lg.ox + s * 0.24, cy + lg.oy, lg.r * 0.55, lg.r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (resource === 'metal') {
    drawSoftHalo(ctx, cx, cy + s * 0.35, s * 1.15, s * 0.6, 'rgba(14, 18, 24, 0.42)', 'rgba(0,0,0,0)');
    ctx.fillStyle = '#8fa4ba';
    ctx.strokeStyle = '#2d3744';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.72, cy + s * 0.36);
    ctx.lineTo(cx - s * 0.44, cy - s * 0.22);
    ctx.lineTo(cx + s * 0.05, cy - s * 0.48);
    ctx.lineTo(cx + s * 0.55, cy - s * 0.1);
    ctx.lineTo(cx + s * 0.72, cy + s * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d2e2f2';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.24, cy - s * 0.08);
    ctx.lineTo(cx + s * 0.05, cy - s * 0.38);
    ctx.lineTo(cx + s * 0.28, cy + s * 0.02);
    ctx.closePath();
    ctx.fill();
  } else if (resource === 'sulfur') {
    drawSoftHalo(ctx, cx, cy, s * 1.1, s * 0.8, `rgba(235, 208, 70, ${glowA.toFixed(3)})`, 'rgba(235, 208, 70, 0)');
    ctx.fillStyle = '#e5c63a';
    ctx.strokeStyle = '#5c4b0c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.6, cy + s * 0.32);
    ctx.lineTo(cx - s * 0.18, cy - s * 0.42);
    ctx.lineTo(cx + s * 0.25, cy - s * 0.18);
    ctx.lineTo(cx + s * 0.62, cy + s * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (resource === 'crystals') {
    drawSoftHalo(ctx, cx, cy, s * 1.1, s * 0.85, `rgba(116, 224, 255, ${glowA.toFixed(3)})`, 'rgba(116, 224, 255, 0)');
    const shards = [
      { ox: -s * 0.28, h: s * 0.62, w: s * 0.22, tilt: -0.25 },
      { ox: 0, h: s * 0.86, w: s * 0.26, tilt: 0 },
      { ox: s * 0.3, h: s * 0.56, w: s * 0.2, tilt: 0.28 },
    ];
    for (const sh of shards) {
      ctx.save();
      ctx.translate(cx + sh.ox, cy + s * 0.3);
      ctx.rotate(sh.tilt);
      ctx.fillStyle = '#73dcf7';
      ctx.strokeStyle = '#1b5066';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-sh.w, 0);
      ctx.lineTo(-sh.w * 0.6, -sh.h * 0.72);
      ctx.lineTo(0, -sh.h);
      ctx.lineTo(sh.w * 0.6, -sh.h * 0.72);
      ctx.lineTo(sh.w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (resource === 'mercury') {
    drawSoftHalo(ctx, cx, cy, s * 1.05, s * 0.8, `rgba(195, 220, 245, ${glowA.toFixed(3)})`, 'rgba(195, 220, 245, 0)');
    ctx.fillStyle = '#c9d8eb';
    ctx.strokeStyle = '#38465a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy + s * 0.08, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8aa4c2';
    ctx.fillRect(cx - s * 0.14, cy - s * 0.48, s * 0.28, s * 0.24);
    ctx.strokeRect(cx - s * 0.14, cy - s * 0.48, s * 0.28, s * 0.24);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - s * 0.14, cy - s * 0.04, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // gems
    drawSoftHalo(ctx, cx, cy, s * 1.1, s * 0.8, `rgba(218, 128, 255, ${glowA.toFixed(3)})`, 'rgba(218, 128, 255, 0)');
    const gems = [
      { ox: -s * 0.3, oy: s * 0.14, col: '#e85d75' },
      { ox: s * 0.3, oy: s * 0.14, col: '#69c2ff' },
      { ox: 0, oy: -s * 0.12, col: '#c77dff' },
    ];
    for (const gm of gems) {
      ctx.fillStyle = gm.col;
      ctx.strokeStyle = '#2d1638';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + gm.ox, cy + gm.oy - s * 0.28);
      ctx.lineTo(cx + gm.ox + s * 0.24, cy + gm.oy);
      ctx.lineTo(cx + gm.ox, cy + gm.oy + s * 0.26);
      ctx.lineTo(cx + gm.ox - s * 0.24, cy + gm.oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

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
    const tile = getTile(expedition, step.x, step.y);
    const explored = tile ? tile.explored !== false : false;

    if (isLast) {
      const aggroHere = explored ? getAggroEnemyAt(expedition, step.x, step.y) : null;
      const isCombatGoal = Boolean(aggroHere);
      // Конечный маркер цели (скрещённые мечи для боя/агра, иначе крестик пути)
      const col = isCombatGoal
        ? (affordable ? '#ff8b73' : '#f2574c')
        : explored ? (affordable ? '#76f59e' : '#f2786a') : 'rgba(242, 202, 108, 0.8)';
      const fillCol = isCombatGoal
        ? 'rgba(235, 72, 62, 0.34)'
        : explored
          ? (affordable ? 'rgba(90, 235, 134, 0.28)' : 'rgba(235, 86, 74, 0.28)')
          : 'rgba(242, 202, 108, 0.16)';
      drawSoftHalo(ctx, cx, cy, m.size * 0.48, m.size * 0.36, fillCol, 'rgba(0, 0, 0, 0)');
      ctx.strokeStyle = 'rgba(18, 14, 10, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(9, m.size * 0.23), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(9, m.size * 0.23), 0, Math.PI * 2);
      ctx.stroke();

      if (isCombatGoal) {
        drawCrossedSwordsIcon(ctx, cx, cy, Math.max(6.5, m.size * 0.155), affordable ? '#ffd166' : '#ff8b73');
      } else {
        const cr = Math.max(4, m.size * 0.1);
        ctx.beginPath();
        ctx.moveTo(cx - cr, cy - cr);
        ctx.lineTo(cx + cr, cy + cr);
        ctx.moveTo(cx + cr, cy - cr);
        ctx.lineTo(cx - cr, cy + cr);
        ctx.stroke();
      }
    } else if (explored) {
      // Стрелки промежуточного маршрута рисуем ТОЛЬКО на разведанной территории!
      const dx = step.x - px;
      const dy = step.y - py;
      const ang = Math.atan2(dy, dx);
      const sz = Math.max(6, m.size * 0.18);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = affordable ? '#72f29c' : '#ee695c';
      ctx.strokeStyle = 'rgba(18, 14, 10, 0.88)';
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

    if (explored && dayNum > lastDay) {
      lastDay = dayNum;
      ctx.fillStyle = 'rgba(22, 16, 12, 0.88)';
      ctx.beginPath();
      ctx.roundRect(cx - 12, cy - m.size * 0.42, 24, 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#ee695c';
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

// ---------- Главный 2.5D-рендер глобальной карты приключений ----------
export function renderMapCanvas(ctx, width, height, expedition, hoverTile, timeSec, travelState = null, dragState = null, rivalTravel = null) {
  prebakeMapSprites();
  loadOptionalMapSprites();

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#121710';
  ctx.fillRect(0, 0, width, height);

  ensureCacheForExpedition(expedition);
  const seed = expSeedOf(expedition);
  const m = computeMapMetrics(width, height, expedition);
  const activeSquad = getActiveSquad(expedition);

  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

  // 1) Сплошной запечённый живописный ландшафт и многослойные MST-дороги (чанки 16×16)
  const cx0 = Math.floor(m.startX / CHUNK_TILES);
  const cy0 = Math.floor(m.startY / CHUNK_TILES);
  const cx1 = Math.floor(m.endX / CHUNK_TILES);
  const cy1 = Math.floor(m.endY / CHUNK_TILES);

  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const chunkCanvas = getGroundChunkCanvas(expedition, cx, cy, seed);
      if (!chunkCanvas) continue;
      const dx = Math.floor(m.offsetX + cx * CHUNK_TILES * m.size);
      const dy = Math.floor(m.offsetY + cy * CHUNK_TILES * m.size);
      const dw = Math.ceil((chunkCanvas.width / CHUNK_TILE_PX) * m.size);
      const dh = Math.ceil((chunkCanvas.height / CHUNK_TILE_PX) * m.size);
      ctx.drawImage(chunkCanvas, dx, dy, dw, dh);
    }
  }

  // Живые световые блики/рябь на видимой воде
  ctx.strokeStyle = 'rgba(204, 240, 255, 0.36)';
  ctx.lineWidth = Math.max(1.1, m.size * 0.028);
  ctx.lineCap = 'round';
  for (let y = m.startY; y <= m.endY; y++) {
    const row = expedition.tiles[y];
    const py = m.offsetY + y * m.size;
    for (let x = m.startX; x <= m.endX; x++) {
      const tile = row[x];
      if (tile.explored === false || tile.type !== TILE_TYPES.WATER) continue;
      const px = m.offsetX + x * m.size;
      const wave = Math.sin(timeSec * 1.9 + (tile.decorSeed || (x * 1.3 + y * 2.1))) * (m.size * 0.07);
      ctx.beginPath();
      ctx.moveTo(px + m.size * 0.16 + wave, py + m.size * 0.34);
      ctx.quadraticCurveTo(px + m.size * 0.34 + wave, py + m.size * 0.28, px + m.size * 0.52 + wave, py + m.size * 0.35);
      ctx.moveTo(px + m.size * 0.4 - wave, py + m.size * 0.68);
      ctx.quadraticCurveTo(px + m.size * 0.6 - wave, py + m.size * 0.62, px + m.size * 0.78 - wave, py + m.size * 0.69);
      ctx.stroke();
    }
  }

  // Постоянная сетка полностью убрана (opacity = 0). Подсвечиваем только клетку под курсором мягким золотым ореолом!
  let hoverPath = null;
  if (dragState?.active && activeSquad) {
    const canSplitHero = dragState.kind === 'hero' && (activeSquad.heroes?.length || 0) > 1;
    if (canSplitHero) {
      const validTiles = getValidSplitTiles(expedition, activeSquad, 1);
      const pulse = 0.6 + Math.sin(timeSec * 6.0) * 0.24;
      for (const vt of validTiles) {
        const vx = m.offsetX + (vt.x + 0.5) * m.size;
        const vy = m.offsetY + (vt.y + 0.5) * m.size;
        const isHov = dragState.hoverTile && dragState.hoverTile.x === vt.x && dragState.hoverTile.y === vt.y;
        drawSoftHalo(
          ctx,
          vx,
          vy,
          m.size * 0.56,
          m.size * 0.46,
          isHov ? 'rgba(255, 224, 128, 0.58)' : `rgba(104, 236, 148, ${(0.38 * pulse).toFixed(3)})`,
          'rgba(0, 0, 0, 0)'
        );
      }
    }
    for (const sq of expedition.squads || []) {
      if (sq.id === activeSquad.id) continue;
      if (Math.max(Math.abs(sq.x - activeSquad.x), Math.abs(sq.y - activeSquad.y)) > 2) continue;
      const vx = m.offsetX + (sq.x + 0.5) * m.size;
      const vy = m.offsetY + (sq.y + 0.5) * m.size;
      const isHov = dragState.hoverTile && dragState.hoverTile.x === sq.x && dragState.hoverTile.y === sq.y;
      drawSoftHalo(
        ctx,
        vx,
        vy,
        m.size * 0.58,
        m.size * 0.46,
        isHov ? 'rgba(136, 212, 255, 0.6)' : 'rgba(98, 174, 248, 0.36)',
        'rgba(0, 0, 0, 0)'
      );
    }
    if (dragState.hoverTile) {
      const adjFriend = getSquadAt(expedition, dragState.hoverTile.x, dragState.hoverTile.y, activeSquad.id);
      const validEmpty = canSplitHero && Math.max(Math.abs(dragState.hoverTile.x - activeSquad.x), Math.abs(dragState.hoverTile.y - activeSquad.y)) <= 2;
      if (!adjFriend && !validEmpty) {
        drawSoftHalo(
          ctx,
          m.offsetX + (dragState.hoverTile.x + 0.5) * m.size,
          m.offsetY + (dragState.hoverTile.y + 0.5) * m.size,
          m.size * 0.52,
          m.size * 0.42,
          'rgba(235, 92, 82, 0.42)',
          'rgba(0, 0, 0, 0)'
        );
      }
    }
  } else if (hoverTile && !travelState?.active && activeSquad) {
    hoverPath = findMapPath(expedition, hoverTile.x, hoverTile.y, activeSquad);
    const hoverExplored = getTile(expedition, hoverTile.x, hoverTile.y)?.explored !== false;
    const hoverAggro = hoverExplored ? getAggroEnemyAt(expedition, hoverTile.x, hoverTile.y) : null;
    const hx = m.offsetX + (hoverTile.x + 0.5) * m.size;
    const hy = m.offsetY + (hoverTile.y + 0.5) * m.size;
    const pulse = 0.86 + Math.sin(timeSec * 3.8) * 0.14;
    if (hoverPath) {
      if (hoverAggro) {
        drawSoftHalo(ctx, hx, hy, m.size * 0.62 * pulse, m.size * 0.48 * pulse, 'rgba(240, 82, 72, 0.46)', 'rgba(240, 82, 72, 0)');
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 130, 112, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(hx, hy, m.size * 0.42, m.size * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (!hoverAggro.direct) {
          const ax = m.offsetX + (hoverAggro.x + 0.5) * m.size;
          const ay = m.offsetY + (hoverAggro.y + 0.5) * m.size;
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = 'rgba(255, 110, 96, 0.72)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(ax, ay);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        drawSoftHalo(ctx, hx, hy, m.size * 0.62 * pulse, m.size * 0.48 * pulse, 'rgba(255, 224, 128, 0.42)', 'rgba(255, 198, 72, 0)');
        // Мягкий золотой эллиптический контур
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 228, 146, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(hx, hy, m.size * 0.42, m.size * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      drawSoftHalo(ctx, hx, hy, m.size * 0.52, m.size * 0.4, 'rgba(232, 92, 78, 0.34)', 'rgba(232, 92, 78, 0)');
    }
  }

  // Тонкая подсветка зон агра бродячих существ (HoMM3, без наслоения при соседних мобах)
  const aggroZoneSet = new Set();
  const zY0 = Math.max(0, m.startY - 1);
  const zY1 = Math.min(m.rows - 1, m.endY + 1);
  const zX0 = Math.max(0, m.startX - 1);
  const zX1 = Math.min(m.cols - 1, m.endX + 1);
  for (let zy = zY0; zy <= zY1; zy++) {
    for (let zx = zX0; zx <= zX1; zx++) {
      const zt = expedition.tiles[zy]?.[zx];
      if (!zt || zt.explored === false) continue;
      const zo = zt.object;
      if (!zo || zo.type !== OBJECT_TYPES.ENEMY || zo.cleared || zo.isRivalHeroSquad) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const ax = zx + dx;
          const ay = zy + dy;
          if (ax < m.startX || ay < m.startY || ax > m.endX || ay > m.endY) continue;
          const at = expedition.tiles[ay]?.[ax];
          if (!at || at.explored === false || !isPassable(at)) continue;
          if (dx !== 0 && dy !== 0 && !isPassable(expedition.tiles[zy]?.[ax]) && !isPassable(expedition.tiles[ay]?.[zx])) continue;
          aggroZoneSet.add(`${ax},${ay}`);
        }
      }
    }
  }
  if (aggroZoneSet.size > 0) {
    ctx.save();
    for (const k of aggroZoneSet) {
      const [ax, ay] = k.split(',').map(Number);
      const px = m.offsetX + ax * m.size;
      const py = m.offsetY + ay * m.size;
      ctx.fillStyle = 'rgba(220, 68, 58, 0.11)';
      ctx.fillRect(px + 1, py + 1, m.size - 2, m.size - 2);
      ctx.strokeStyle = 'rgba(235, 92, 80, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, m.size - 3, m.size - 3);
    }
    ctx.restore();
  }

  // 2) Единая Y-сортировка (painter's algorithm) всех гор, лесов, построек и отрядов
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

      // Природные массивы: горы и плотные разновысотные рощи с перекрытием по Y
      if (tile.explored !== false) {
        if (tile.type === TILE_TYPES.MOUNTAIN) {
          const v = Math.floor(hash2(x, y, seed + 41) * 4);
          const spr = getMapSprite(`mountain_${v}`);
          const jitterX = (hash2(x, y, seed + 59) - 0.5) * m.size * 0.22;
          const jitterY = (hash2(x, y, seed + 67) - 0.5) * m.size * 0.16;
          const scaleW = m.size * (1.88 + hash2(x, y, seed + 73) * 0.32);
          drawList.push({
            sortY: y + 0.4 + jitterY / Math.max(1, m.size),
            draw: () => drawSpriteAnchored(ctx, spr, cx + jitterX, cy + m.size * 0.22 + jitterY, scaleW),
          });
        } else if (tile.type === TILE_TYPES.FOREST) {
          const hasObj = Boolean(tile.object);
          const treeCount = hasObj ? 1 : 2 + Math.floor(hash2(x, y, seed + 101) * 2.2);
          // Общая мягкая тень под кронами рощи
          drawList.push({
            sortY: y + 0.08,
            draw: () => drawSoftHalo(ctx, cx + m.size * 0.08, cy + m.size * 0.12, m.size * 0.72, m.size * 0.44, 'rgba(10, 20, 10, 0.32)', 'rgba(0,0,0,0)'),
          });
          for (let ti = 0; ti < treeCount; ti++) {
            const ox = (hash2(x * 7 + ti, y * 13, seed + 127) - 0.5) * m.size * 0.72;
            const oy = (hash2(y * 11 + ti, x * 5, seed + 139) - 0.5) * m.size * 0.56;
            const isPine = hash2(x + ti * 3, y - ti, seed + 149) > 0.58;
            const key = isPine
              ? `pine_${Math.floor(hash2(x, y + ti, seed + 163) * 2)}`
              : `oak_${Math.floor(hash2(x + ti, y, seed + 173) * 3)}`;
            const spr = getMapSprite(key);
            const tw = m.size * ((isPine ? 0.92 : 1.08) + hash2(x + ti, y + ti, seed + 181) * 0.36);
            drawList.push({
              sortY: y + 0.24 + oy / Math.max(1, m.size),
              draw: () => drawSpriteAnchored(ctx, spr, cx + ox, cy + m.size * 0.22 + oy, tw),
            });
          }
        }
      }

      const obj = tile.object;
      if (!obj) continue;
      if (tile.explored === false && obj.type !== OBJECT_TYPES.PORTAL && !obj.isPrimaryCastle && !obj.isRivalHeroSquad && !obj.isMonsterTarget) continue;

      if (obj.type === OBJECT_TYPES.CASTLE) {
        drawList.push({
          sortY: y + 0.58,
          draw: () => {
            const rivalOwner =
              obj.owner && obj.owner !== 'p1'
                ? (expedition.rivalFactions || []).find((f) => f.id === obj.owner) || null
                : null;
            const isUndead = obj.faction === 'undead';
            const isElemental = obj.faction === 'elemental';
            const isPrimary = Boolean(obj.isPrimaryCastle || obj.id === expedition.primaryCastleId);
            const key = obj.captured || rivalOwner ? 'castle_captured' : 'castle_neutral';
            const spr = getMapSprite(key);
            if (isUndead) {
              drawSoftHalo(
                ctx,
                cx,
                cy - m.size * 0.25,
                m.size * 1.45,
                m.size * 0.9,
                'rgba(66, 198, 188, 0.24)',
                'rgba(18, 44, 48, 0)'
              );
            } else if (isElemental) {
              drawSoftHalo(
                ctx,
                cx,
                cy - m.size * 0.25,
                m.size * 1.48,
                m.size * 0.94,
                'rgba(88, 212, 255, 0.28)',
                'rgba(24, 92, 168, 0)'
              );
            } else if (isPrimary) {
              drawSoftHalo(
                ctx,
                cx,
                cy - m.size * 0.2,
                m.size * 1.35,
                m.size * 0.8,
                'rgba(242, 202, 107, 0.22)',
                'rgba(120, 92, 32, 0)'
              );
            }
            // Визуальный размер замка ~3×2 тайла, ворота ровно на (cx, cy) — хитбокс не смещается!
            ctx.save();
            if (isUndead) {
              ctx.filter = 'hue-rotate(155deg) saturate(0.75) brightness(0.78)';
            } else if (isElemental) {
              ctx.filter = 'hue-rotate(188deg) saturate(1.35) brightness(1.12)';
            }
            const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.16, m.size * 3.05);
            ctx.restore();
            if (placed && spr?.flags) {
              const fc = obj.captured
                ? isUndead ? '#2aa89d' : '#2f76d4'
                : rivalOwner
                  ? rivalOwner.color
                  : isUndead ? '#2f5e62' : '#8b8375';
              const ft = isUndead ? '#8ef5eb' : '#f6d272';
              for (const fl of spr.flags) {
                drawFlagWave(
                  ctx,
                  placed.dx + fl.x * placed.scale,
                  placed.dy + fl.y * placed.scale,
                  m.size,
                  fc,
                  ft,
                  timeSec,
                  fl.scale * 0.92
                );
              }
            }
            if (obj.label) {
              const labelText = isPrimary ? `★ ${obj.label}` : obj.label;
              ctx.font = 'bold 10.5px "Palatino Linotype", Georgia, serif';
              const tw = Math.max(46, ctx.measureText(labelText).width + 12);
              const bx = Math.round(cx - tw / 2);
              const by = Math.round(cy + m.size * 0.34);
              ctx.fillStyle = isUndead ? 'rgba(10, 22, 24, 0.9)' : 'rgba(18, 16, 12, 0.86)';
              ctx.beginPath();
              ctx.roundRect(bx, by, tw, 15, 3);
              ctx.fill();
              if (isPrimary || isUndead) {
                ctx.strokeStyle = isUndead ? 'rgba(106, 217, 207, 0.65)' : 'rgba(242, 202, 107, 0.65)';
                ctx.lineWidth = 1;
                ctx.stroke();
              }
              ctx.fillStyle = obj.captured
                ? isUndead ? '#7ef0e6' : '#9ed0ff'
                : rivalOwner
                  ? '#ffb0a8'
                  : isUndead ? '#9ce6df' : '#f2d9a0';
              ctx.textAlign = 'center';
              ctx.fillText(labelText, cx, by + 11);
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.START) {
        drawList.push({
          sortY: y + 0.42,
          draw: () => {
            const spr = getMapSprite('start');
            const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.18, m.size * 1.55);
            if (placed && spr?.fire) {
              const fx = placed.dx + spr.fire.x * placed.scale;
              const fy = placed.dy + spr.fire.y * placed.scale;
              const flk = 0.8 + Math.sin(timeSec * 12) * 0.2;
              drawSoftHalo(ctx, fx, fy, m.size * 0.26 * flk, m.size * 0.22 * flk, 'rgba(255, 168, 56, 0.42)', 'rgba(255, 92, 24, 0)');
            }
            if (placed && spr?.flag) {
              drawFlagWave(ctx, placed.dx + spr.flag.x * placed.scale, placed.dy + spr.flag.y * placed.scale, m.size, '#c8423a', '#f7d684', timeSec, 0.85);
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.ALTAR) {
        drawList.push({
          sortY: y + 0.5,
          draw: () => {
            const spr = getMapSprite('altar');
            const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.2, m.size * 1.68);
            if (placed && spr?.orb) {
              const ox = placed.dx + spr.orb.x * placed.scale;
              const oy = placed.dy + spr.orb.y * placed.scale + Math.sin(timeSec * 2.8) * m.size * 0.04;
              drawSoftHalo(ctx, ox, oy, m.size * 0.34, m.size * 0.34, 'rgba(255, 226, 128, 0.55)', 'rgba(255, 198, 72, 0)');
              ctx.fillStyle = '#fff5cf';
              ctx.beginPath();
              ctx.arc(ox, oy, Math.max(2.5, m.size * 0.075), 0, Math.PI * 2);
              ctx.fill();
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.PORTAL) {
        drawList.push({
          sortY: y + 0.54,
          draw: () => {
            const spr = getMapSprite('portal');
            const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.24, m.size * 1.66);
            if (placed && spr?.vortex) {
              const vx = placed.dx + spr.vortex.x * placed.scale;
              const vy = placed.dy + spr.vortex.y * placed.scale;
              const vrx = spr.vortex.rx * placed.scale;
              const vry = spr.vortex.ry * placed.scale;
              ctx.save();
              ctx.translate(vx, vy);
              const g = ctx.createRadialGradient(0, 0, 2, 0, 0, vry);
              g.addColorStop(0, 'rgba(220, 252, 255, 0.96)');
              g.addColorStop(0.42, 'rgba(84, 210, 255, 0.85)');
              g.addColorStop(0.78, 'rgba(116, 86, 224, 0.55)');
              g.addColorStop(1, 'rgba(42, 64, 152, 0)');
              ctx.scale(1, vry / Math.max(1, vrx));
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(0, 0, vrx * (0.94 + Math.sin(timeSec * 3.2) * 0.05), 0, Math.PI * 2);
              ctx.fill();
              // Вращающиеся искры вихря
              for (let i = 0; i < 6; i++) {
                const a = timeSec * 2.4 + (i / 6) * Math.PI * 2;
                const rr = vrx * (0.35 + ((i * 0.17 + timeSec * 0.4) % 0.55));
                ctx.fillStyle = 'rgba(232, 252, 255, 0.85)';
                ctx.beginPath();
                ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(1.2, m.size * 0.03), 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.MINE) {
        drawList.push({
          sortY: y + 0.48,
          draw: () => {
            const sprKey = obj.resource ? `mine_${obj.resource}` : 'mine';
            const spr = getMapSprite(sprKey) || getMapSprite('mine');
            const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.2, m.size * 1.6);
            if (placed && spr?.ambient) {
              const ax = placed.dx + spr.ambient.x * placed.scale;
              const ay = placed.dy + spr.ambient.y * placed.scale;
              const phase = x * 1.7 + y * 2.3;
              if (spr.ambient.type === 'sulfur') {
                // Поднимающийся жёлтый серный пар
                for (let i = 0; i < 3; i++) {
                  const p = (timeSec * 0.45 + i * 0.33 + phase * 0.1) % 1;
                  const wy = ay - p * m.size * 0.42;
                  const wx = ax + Math.sin(timeSec * 1.9 + i * 2.2 + phase) * m.size * 0.12;
                  ctx.fillStyle = `rgba(246, 226, 98, ${(1 - p) * 0.32})`;
                  ctx.beginPath();
                  ctx.arc(wx, wy, m.size * (0.04 + p * 0.08), 0, Math.PI * 2);
                  ctx.fill();
                }
              } else if (spr.ambient.type === 'mercury') {
                // Мягкий бирюзово-серебряный пар из трубы лаборатории
                for (let i = 0; i < 3; i++) {
                  const p = (timeSec * 0.4 + i * 0.33 + phase * 0.1) % 1;
                  const wy = ay - p * m.size * 0.46;
                  const wx = ax + Math.sin(timeSec * 1.6 + i * 2.0 + phase) * m.size * 0.09 + p * m.size * 0.08;
                  ctx.fillStyle = `rgba(182, 238, 248, ${(1 - p) * 0.34})`;
                  ctx.beginPath();
                  ctx.arc(wx, wy, m.size * (0.035 + p * 0.07), 0, Math.PI * 2);
                  ctx.fill();
                }
              } else if (spr.ambient.type === 'crystals' || spr.ambient.type === 'gems') {
                // Мерцающие блики на кристаллах / самоцветах
                const colors = spr.ambient.type === 'crystals'
                  ? ['#ffd6ea', '#ff8ac0', '#fff2f8']
                  : ['#c6b6ff', '#8be6ff', '#8df7bd'];
                for (let i = 0; i < 3; i++) {
                  const twinkle = Math.max(0, Math.sin(timeSec * 3.1 + i * 2.1 + phase));
                  if (twinkle < 0.35) continue;
                  const ox = (i - 1) * m.size * 0.24 + Math.sin(phase + i * 4.1) * m.size * 0.08;
                  const oy = (i === 1 ? -0.18 : 0.04) * m.size;
                  const rad = m.size * 0.055 * twinkle;
                  ctx.save();
                  ctx.globalAlpha = (twinkle - 0.35) * 1.2;
                  ctx.fillStyle = colors[i % colors.length];
                  ctx.translate(ax + ox, ay + oy);
                  ctx.beginPath();
                  ctx.moveTo(0, -rad);
                  ctx.lineTo(rad * 0.32, -rad * 0.32);
                  ctx.lineTo(rad, 0);
                  ctx.lineTo(rad * 0.32, rad * 0.32);
                  ctx.lineTo(0, rad);
                  ctx.lineTo(-rad * 0.32, rad * 0.32);
                  ctx.lineTo(-rad, 0);
                  ctx.lineTo(-rad * 0.32, -rad * 0.32);
                  ctx.closePath();
                  ctx.fill();
                  ctx.restore();
                }
              }
            }
            if (placed && spr?.flag) {
              drawFlagWave(
                ctx,
                placed.dx + spr.flag.x * placed.scale,
                placed.dy + spr.flag.y * placed.scale,
                m.size,
                obj.captured ? '#2f76d4' : (obj.owner && obj.owner !== 'p1' ? ((expedition.rivalFactions || []).find((f) => f.id === obj.owner)?.color || '#cf4a44') : '#d49d34'),
                '#f7df96',
                timeSec,
                0.82
              );
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.DWELLING) {
        drawList.push({
          sortY: y + 0.5,
          draw: () => {
            preloadTownPanoramas();
            const drewCastle = drawDwellingFromCastle(ctx, obj.unitTypeId, cx, cy + m.size * 0.24, m.size * 1.56);
            if (!drewCastle) {
              const spr = getMapSprite('dwelling');
              const placed = drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.2, m.size * 1.48);
              if (placed && spr?.chimney) {
                drawChimneySmoke(ctx, placed.dx + spr.chimney.x * placed.scale, placed.dy + spr.chimney.y * placed.scale, m.size, timeSec, x + y);
              }
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.SHRINE) {
        drawList.push({
          sortY: y + 0.48,
          draw: () => {
            const spr = getMapSprite('shrine');
            drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.22, m.size * 1.24);
            const pulse = 0.24 + Math.sin(timeSec * 2.6 + x) * 0.14;
            drawSoftHalo(ctx, cx, cy - m.size * 0.18, m.size * 0.26, m.size * 0.34, `rgba(118, 228, 255, ${pulse.toFixed(3)})`, 'rgba(118, 228, 255, 0)');
          },
        });
      } else if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
        drawList.push({
          sortY: y + 0.46,
          draw: () => {
            const spr = getMapSprite('chest');
            drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.18, m.size * 0.96);
            const sp = 0.2 + Math.sin(timeSec * 4.4 + x * 2) * 0.16;
            drawSoftHalo(ctx, cx, cy, m.size * 0.24, m.size * 0.18, `rgba(255, 222, 112, ${sp.toFixed(3)})`, 'rgba(255, 198, 72, 0)');
          },
        });
      } else if (obj.type === OBJECT_TYPES.GOLD_PILE && !obj.collected) {
        drawList.push({
          sortY: y + 0.44,
          draw: () => {
            const resKey = obj.resource || 'gold';
            if (resKey === 'gold') {
              const spr = getMapSprite('gold_pile');
              drawSpriteAnchored(ctx, spr, cx, cy + m.size * 0.18, m.size * 0.94);
              const gx = cx + Math.sin(timeSec * 3.1 + x) * m.size * 0.08;
              const gy = cy - m.size * 0.04;
              const sa = 0.35 + Math.sin(timeSec * 5.2 + y) * 0.35;
              ctx.fillStyle = `rgba(255, 250, 200, ${Math.max(0, sa).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(gx, gy, Math.max(1.5, m.size * 0.045), 0, Math.PI * 2);
              ctx.fill();
            } else {
              drawResourcePile(ctx, resKey, cx, cy + m.size * 0.04, m.size, timeSec, x + y * 3);
            }
          },
        });
      } else if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
        if (obj.isRivalHeroSquad && rivalTravel?.byFactionId?.[obj.rivalFactionId]) {
          // Анимированный соперник рисуется отдельно ниже по плавным координатам
          continue;
        }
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

            drawSoftHalo(ctx, cx, cy + m.size * 0.26, m.size * 0.42, m.size * 0.18, isGoalTarget ? 'rgba(242, 102, 88, 0.34)' : 'rgba(18, 12, 10, 0.42)', 'rgba(0,0,0,0)');
            if (obj.isRivalHeroSquad) {
              drawFlagWave(ctx, cx + m.size * 0.26, cy + m.size * 0.16, m.size, obj.factionColor || '#c9433d', '#f7d694', timeSec, 1.12);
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
            ctx.fillStyle = 'rgba(18, 14, 12, 0.9)';
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, 13.5, 3);
            ctx.fill();
            ctx.fillStyle = ringColor;
            ctx.textAlign = 'center';
            ctx.fillText(badgeText, cx, by + 10);
          },
        });
      }
    }
  }

  // Анимированные передвигающиеся герои соперников (с видимым следом маршрута)
  if (rivalTravel?.byFactionId) {
    for (const [rfId, rt] of Object.entries(rivalTravel.byFactionId)) {
      if (!rt) continue;
      const rf = (expedition.rivalFactions || []).find((f) => f.id === rfId);
      const rColor = rt.color || rf?.color || '#cf4a44';
      const rx = m.offsetX + (rt.renderX + 0.5) * m.size;
      const ry = m.offsetY + (rt.renderY + 0.5) * m.size;

      // Пунктирная линия следа, чтобы было видно откуда и куда бежит соперник
      if (Array.isArray(rt.steps) && rt.steps.length > 1) {
        ctx.save();
        ctx.strokeStyle = rColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = Math.max(2, m.size * 0.075);
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        rt.steps.forEach((st, idx) => {
          const px = m.offsetX + (st.x + 0.5) * m.size;
          const py = m.offsetY + (st.y + 0.5) * m.size;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      if (rt.renderX >= m.startX - 2 && rt.renderX <= m.endX + 2 && rt.renderY >= m.startY - 2 && rt.renderY <= m.endY + 2) {
        drawList.push({
          sortY: rt.renderY + 0.65,
          draw: () => {
            const hop = rt.hopLift || 0;
            const totalCount =
              Math.max(1, (rf?.heroes?.length || 0) + (rf?.supportUnits || []).reduce((s, u) => s + Math.max(1, u.count || 1), 0));
            drawSoftHalo(ctx, rx, ry + m.size * 0.26, m.size * 0.48, m.size * 0.22, 'rgba(255, 210, 110, 0.45)', 'rgba(0,0,0,0)');
            drawFlagWave(ctx, rx + m.size * 0.26, ry + m.size * 0.16 + hop, m.size, rColor, '#f7d694', timeSec, 1.18);
            drawUnitSprite(
              ctx,
              { id: `rival_anim_${rfId}`, unitKind: 'enemy', enemyTypeId: 'captain', team: 'enemy' },
              rx,
              ry + m.size * 0.3 + hop,
              m.size * 1.2,
              timeSec,
              { facing: rt.facing || -1, anchorFeet: true }
            );
            const badgeText = `⚔ ${rf?.name || rt.name || 'Соперник'} ×${totalCount}`;
            ctx.font = 'bold 10px system-ui, sans-serif';
            const bw = Math.max(32, ctx.measureText(badgeText).width + 10);
            const bx = Math.round(rx - bw / 2);
            const by = Math.round(ry - m.size * 0.72 + hop);
            ctx.fillStyle = 'rgba(18, 14, 12, 0.92)';
            ctx.strokeStyle = rColor;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, 14, 3);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff0b8';
            ctx.textAlign = 'center';
            ctx.fillText(badgeText, rx, by + 10.5);
          },
        });
      }
    }
  }

  // Дружественные отряды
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
        const pulse = isAct ? 0.5 + Math.sin(timeSec * 4.5) * 0.18 : 0.34;
        const haloCol = isP2
          ? `rgba(244, 112, 102, ${pulse.toFixed(3)})`
          : isAct
            ? `rgba(255, 224, 122, ${pulse.toFixed(3)})`
            : 'rgba(110, 178, 245, 0.38)';
        drawSoftHalo(ctx, hx, hy + m.size * 0.28, m.size * 0.48, m.size * 0.2, haloCol, 'rgba(0,0,0,0)');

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
          ctx.fillStyle = 'rgba(16, 18, 14, 0.9)';
          ctx.beginPath();
          ctx.roundRect(hx - lw / 2, hy + m.size * 0.22, lw, 14, 3);
          ctx.fill();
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

  // 3) Мягкий облачный туман войны поверх мира на отдельном слое
  drawFogOfWarLayer(ctx, expedition, m, seed, timeSec);

  // 4) Стрелки маршрута (только разведанный отрезок + конечный маркер цели!)
  if (hoverPath?.path?.length && !travelState?.active && activeSquad) {
    drawPathArrows(ctx, expedition, activeSquad, hoverPath.path, m);
  } else if (activeSquad?.queuedPath?.length && !travelState?.active) {
    drawPathArrows(ctx, expedition, activeSquad, activeSquad.queuedPath, m);
  }

  return { metrics: m, hoverPath };
}
