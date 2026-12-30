/**
 * Предзапечённые живописные 2.5D-спрайты карты приключений (offscreen canvas)
 * в духе Heroes of Might and Magic III.
 *
 * Все постройки, деревья, горы и сокровища рендерятся один раз при старте
 * через попиксельный шум, направленное освещение сверху-слева и мягкие
 * контактные тени — без плоских однотонных заливок и чёрных векторных контуров.
 *
 * Поддерживается опциональная подмена готовыми PNG-спрайтами из assets/sprites/map/
 * с автоматическим удалением хромакея #FF00FF.
 */

// ---------- Детерминированный шум (общие хелперы для карты и спрайтов) ----------
export function hash2(x, y, seed = 1) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x, y, seed = 1) {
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

export function fbm2D(x, y, seed = 1, octaves = 4) {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq + i * 11.37, y * freq - i * 7.91, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / Math.max(0.0001, norm);
}

export function ridgeNoise2D(x, y, seed = 1, octaves = 4) {
  let sum = 0;
  let amp = 0.54;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const v = valueNoise2D(x * freq + i * 17.13, y * freq + i * 5.71, seed + i * 53);
    const r = 1 - Math.abs(v * 2 - 1);
    sum += r * r * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.11;
  }
  return sum / Math.max(0.0001, norm);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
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

function makeOffscreen(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---------- Попиксельная поверхность для объёмного процедурного запекания ----------
class PixelSurface {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.canvas = makeOffscreen(w, h);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.img = this.ctx ? this.ctx.createImageData(w, h) : null;
    this.d = this.img ? this.img.data : null;
  }

  blend(x, y, r, g, b, a = 1) {
    const ix = x | 0;
    const iy = y | 0;
    if (!this.d || ix < 0 || iy < 0 || ix >= this.w || iy >= this.h || a <= 0) return;
    const sa = a > 1 ? 1 : a;
    const idx = (iy * this.w + ix) * 4;
    const da = this.d[idx + 3] / 255;
    const oa = sa + da * (1 - sa);
    if (oa <= 0.0001) return;
    const inv = 1 / oa;
    this.d[idx] = clampByte((r * sa + this.d[idx] * da * (1 - sa)) * inv);
    this.d[idx + 1] = clampByte((g * sa + this.d[idx + 1] * da * (1 - sa)) * inv);
    this.d[idx + 2] = clampByte((b * sa + this.d[idx + 2] * da * (1 - sa)) * inv);
    this.d[idx + 3] = clampByte(oa * 255);
  }

  /** Мягкая падающая тень на землю (свет сверху-слева → тень вправо-вниз) */
  addShadowEllipse(cx, cy, rx, ry, maxAlpha = 0.42, tilt = 0) {
    if (!this.d) return;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const pad = Math.max(rx, ry) + 2;
    const x0 = Math.max(0, Math.floor(cx - pad));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + pad));
    const y0 = Math.max(0, Math.floor(cy - pad));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + pad));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const lx = (dx * cos + dy * sin) / rx;
        const ly = (-dx * sin + dy * cos) / ry;
        const dist = Math.hypot(lx, ly);
        if (dist >= 1) continue;
        const falloff = (1 - dist * dist);
        const a = falloff * falloff * maxAlpha;
        this.blend(x, y, 10, 18, 12, a);
      }
    }
  }

  /** Органическое мощение камнями с фактурой, бликами и мхом */
  drawCobblePlaza(cx, cy, rx, ry, seed = 101) {
    if (!this.d) return;
    const x0 = Math.max(0, Math.floor(cx - rx - 4));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx + 4));
    const y0 = Math.max(0, Math.floor(cy - ry - 4));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry + 4));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const edgeNoise = (fbm2D(x * 0.08, y * 0.08, seed + 5, 3) - 0.5) * 0.28;
        const dist = Math.hypot(nx, ny) + edgeNoise;
        if (dist > 1) continue;
        const alpha = clamp01((1 - dist) * 5.2);
        const n = fbm2D(x * 0.14, y * 0.14, seed, 3);
        const grain = (hash2(x, y, seed + 77) - 0.5) * 18;
        // Сетка сдвинутой брусчатки
        const row = Math.floor(y / 5);
        const shift = (row & 1) * 4;
        const bx = (x + shift) % 8;
        const by = y % 5;
        const mortar = bx === 0 || by === 0 ? 1 : 0;
        const stoneTint = hash2(Math.floor((x + shift) / 8), row, seed + 19);
        const topRim = by === 1 && bx > 0 ? 14 : 0;
        const base = lerpRgb([118, 108, 92], [174, 160, 134], stoneTint * 0.72 + n * 0.28);
        let r = base[0] + grain + topRim;
        let g = base[1] + grain + topRim;
        let b = base[2] + grain + topRim * 0.85;
        if (mortar) {
          r = lerp(r * 0.52, 68, clamp01((dist - 0.55) * 2.2));
          g = lerp(g * 0.55, 86, clamp01((dist - 0.55) * 2.2));
          b = lerp(b * 0.48, 48, clamp01((dist - 0.55) * 2.2));
        }
        // Травка по краям площади
        if (dist > 0.72) {
          const moss = fbm2D(x * 0.2, y * 0.2, seed + 91, 2);
          if (moss > 0.46) {
            r = lerp(r, 78, 0.55);
            g = lerp(g, 114, 0.55);
            b = lerp(b, 50, 0.55);
          }
        }
        this.blend(x, y, r, g, b, alpha);
      }
    }
  }

  /** Цилиндрическая/плоская каменная стена с поштучной кладкой и светом сверху-слева */
  drawMasonryBlock(x0, y0, w, h, opts = {}) {
    if (!this.d) return;
    const {
      seed = 1,
      cylindrical = false,
      brickW = 10,
      brickH = 6,
      lightColor = [224, 214, 192],
      midColor = [166, 158, 144],
      shadowColor = [78, 76, 86],
      mossBottom = 0.35,
      topArch = 0,
    } = opts;

    const ix0 = Math.max(0, Math.floor(x0));
    const ix1 = Math.min(this.w - 1, Math.ceil(x0 + w));
    const iy0 = Math.max(0, Math.floor(y0));
    const iy1 = Math.min(this.h - 1, Math.ceil(y0 + h));
    for (let y = iy0; y <= iy1; y++) {
      const ty = (y - y0) / Math.max(1, h);
      for (let x = ix0; x <= ix1; x++) {
        const tx = (x - x0) / Math.max(1, w);
        if (topArch > 0) {
          const curve = Math.sin(tx * Math.PI) * topArch;
          if (y < y0 + topArch - curve) continue;
        }
        // Вычисляем направленный свет сверху-слева
        let lum;
        if (cylindrical) {
          const nx = tx * 2 - 1;
          const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
          // Свет с (-0.65, -0.35, 0.67)
          lum = nx * -0.68 + 0.32 * (1 - ty) + nz * 0.58;
          lum = clamp01(lum * 0.92 + 0.08);
        } else {
          lum = clamp01(0.76 - tx * 0.24 - ty * 0.26);
        }

        // Кладка камней разного оттенка
        const rowIdx = Math.floor((y - y0) / brickH);
        const rowShift = (rowIdx & 1) * (brickW * 0.5);
        const lx = (x - x0 + rowShift);
        const colIdx = Math.floor(lx / brickW);
        const bx = ((lx % brickW) + brickW) % brickW;
        const by = (((y - y0) % brickH) + brickH) % brickH;

        const blockRand = hash2(colIdx, rowIdx, seed + 17);
        const mortar = bx < 1.15 || by < 1.05;
        const micro = (fbm2D(x * 0.22, y * 0.22, seed + 53, 3) - 0.5) * 26;
        const grain = (hash2(x, y, seed + 99) - 0.5) * 14;

        let col = lum > 0.52
          ? lerpRgb(midColor, lightColor, (lum - 0.52) / 0.48)
          : lerpRgb(shadowColor, midColor, lum / 0.52);

        const blockShade = (blockRand - 0.5) * 32;
        let r = col[0] + blockShade + micro + grain;
        let g = col[1] + blockShade * 0.95 + micro * 0.95 + grain;
        let b = col[2] + blockShade * 0.85 + micro * 0.9 + grain;

        // Фаска каждого камня: светлый верхний левый край, тёмный нижний правый
        if (!mortar && (by < 2.1 || bx < 2.1)) {
          r += 16 * lum;
          g += 15 * lum;
          b += 12 * lum;
        } else if (!mortar && (by > brickH - 1.4 || bx > brickW - 1.4)) {
          r -= 20;
          g -= 20;
          b -= 16;
        }
        if (mortar) {
          r *= 0.56;
          g *= 0.56;
          b *= 0.58;
        }
        // Мягкий мох и сырость у подножия стен
        if (mossBottom > 0 && ty > 1 - mossBottom) {
          const mt = (ty - (1 - mossBottom)) / mossBottom;
          const mn = fbm2D(x * 0.17, y * 0.17, seed + 211, 3);
          const mMix = clamp01((mt * 1.15 + mn * 0.55 - 0.55) * 1.25);
          r = lerp(r, 64, mMix * 0.68);
          g = lerp(g, 92, mMix * 0.68);
          b = lerp(b, 48, mMix * 0.68);
        }
        // Лёгкое затемнение самого нижнего ряда (ambient occlusion у земли)
        if (ty > 0.88) {
          const ao = 1 - ((ty - 0.88) / 0.12) * 0.28;
          r *= ao; g *= ao; b *= ao;
        }
        this.blend(x, y, r, g, b, 1);
      }
    }
  }

  /** Коническая черепичная крыша башни с направленным светом */
  drawConicalRoof(cx, topY, baseY, baseRx, opts = {}) {
    if (!this.d) return;
    const {
      seed = 42,
      lightColor = [188, 88, 56],
      midColor = [132, 54, 38],
      shadowColor = [62, 26, 26],
      curve = 0.08,
      shingleRows = 9,
      trimColor = [212, 184, 128],
    } = opts;
    const h = Math.max(1, baseY - topY);
    const iy0 = Math.max(0, Math.floor(topY));
    const iy1 = Math.min(this.h - 1, Math.ceil(baseY + 4));
    for (let y = iy0; y <= iy1; y++) {
      const t = clamp01((y - topY) / h);
      const flare = Math.pow(t, 1 - curve);
      const hw = Math.max(0.8, baseRx * flare);
      const arcDip = Math.sqrt(Math.max(0, t)) * baseRx * 0.14;
      const ix0 = Math.max(0, Math.floor(cx - hw - 1));
      const ix1 = Math.min(this.w - 1, Math.ceil(cx + hw + 1));
      for (let x = ix0; x <= ix1; x++) {
        const dx = x - cx;
        if (Math.abs(dx) > hw) continue;
        const nx = dx / hw;
        const rowT = (y - topY + nx * nx * arcDip * 0.3) / (h / shingleRows);
        const row = Math.floor(rowT);
        const inRow = rowT - row;
        const shingleW = Math.max(3, hw * 0.32);
        const sx = ((x - cx + (row & 1) * shingleW * 0.5) / shingleW);
        const tileEdge = Math.abs(sx - Math.round(sx)) < 0.1;
        const tileRand = hash2(Math.floor(sx + 50), row, seed);

        // Нормаль конуса, свет сверху-слева
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
        let lum = clamp01(nx * -0.72 + nz * 0.56 + (1 - t) * 0.25);
        let col = lum > 0.5
          ? lerpRgb(midColor, lightColor, (lum - 0.5) / 0.5)
          : lerpRgb(shadowColor, midColor, lum / 0.5);

        const jitter = (tileRand - 0.5) * 26 + (hash2(x, y, seed + 13) - 0.5) * 10;
        let r = col[0] + jitter;
        let g = col[1] + jitter * 0.8;
        let b = col[2] + jitter * 0.7;

        // Горизонтальный нахлёст черепицы
        if (inRow > 0.82) { r *= 0.62; g *= 0.62; b *= 0.65; }
        else if (inRow < 0.18) { r += 16 * lum; g += 12 * lum; b += 10 * lum; }
        if (tileEdge) { r *= 0.78; g *= 0.78; b *= 0.8; }

        // Мягкое закругление нижнего края карниза
        let alpha = 1;
        const distFromEdge = hw - Math.abs(dx);
        if (distFromEdge < 1.2) alpha = clamp01(distFromEdge / 1.2);
        if (t > 0.94 && trimColor) {
          r = lerp(r, trimColor[0] * (0.5 + lum * 0.65), 0.72);
          g = lerp(g, trimColor[1] * (0.5 + lum * 0.65), 0.72);
          b = lerp(b, trimColor[2] * (0.5 + lum * 0.65), 0.72);
        }
        this.blend(x, y, r, g, b, alpha);
      }
    }
  }

  /** Многослойная пушистая крона дерева с попиксельными листьями (никаких гладких кругов!) */
  drawLeafLobe(cx, cy, rx, ry, seed, palette, lightBias = 0) {
    if (!this.d) return;
    const x0 = Math.max(0, Math.floor(cx - rx - 6));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx + 6));
    const y0 = Math.max(0, Math.floor(cy - ry - 6));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry + 6));
    const [darkC, midC, lightC, hiC] = palette;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const lobeNoise = (fbm2D(x * 0.14, y * 0.14, seed, 3) - 0.5) * 0.52;
        const leafEdge = (hash2(x, y, seed + 23) - 0.5) * 0.14;
        const dist = Math.hypot(nx, ny) + lobeNoise + leafEdge;
        if (dist > 0.96) continue;
        const alpha = clamp01((0.96 - dist) * 4.5);

        // Освещённость сверху-слева + мелкий кластерный рельеф листвы
        const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny)));
        const cluster = fbm2D(x * 0.28, y * 0.28, seed + 71, 3);
        const leafSpeck = hash2(x, y, seed + 137);
        let lum = clamp01(
          nx * -0.34 +
          ny * -0.44 +
          nz * 0.34 +
          cluster * 0.42 +
          lightBias -
          0.08
        );
        if (leafSpeck > 0.88) lum = clamp01(lum + 0.18);
        else if (leafSpeck < 0.1) lum = clamp01(lum - 0.16);

        let col;
        if (lum < 0.32) col = lerpRgb(darkC, midC, lum / 0.32);
        else if (lum < 0.7) col = lerpRgb(midC, lightC, (lum - 0.32) / 0.38);
        else col = lerpRgb(lightC, hiC, (lum - 0.7) / 0.3);

        this.blend(x, y, col[0], col[1], col[2], alpha);
      }
    }
  }

  /** Ствол и корни с фактурой коры и освещением слева */
  drawTrunk(xTop, yTop, xBot, yBot, rTop, rBot, seed = 11, barkPalette = [[48, 34, 22], [92, 66, 44], [134, 98, 66]]) {
    if (!this.d) return;
    const [darkC, midC, lightC] = barkPalette;
    const y0 = Math.max(0, Math.floor(Math.min(yTop, yBot)));
    const y1 = Math.min(this.h - 1, Math.ceil(Math.max(yTop, yBot) + 3));
    const h = Math.max(1, yBot - yTop);
    for (let y = y0; y <= y1; y++) {
      const t = clamp01((y - yTop) / h);
      const sway = Math.sin(t * Math.PI * 1.3 + seed) * 2.1;
      const cx = lerp(xTop, xBot, t) + sway;
      const flare = t > 0.74 ? Math.pow((t - 0.74) / 0.26, 2) * rBot * 0.55 : 0;
      const r = lerp(rTop, rBot, t) + flare;
      const ix0 = Math.max(0, Math.floor(cx - r - 2));
      const ix1 = Math.min(this.w - 1, Math.ceil(cx + r + 2));
      for (let x = ix0; x <= ix1; x++) {
        const dx = x - cx;
        const nEdge = (fbm2D(x * 0.25, y * 0.12, seed + 17, 2) - 0.5) * 1.4;
        if (Math.abs(dx) > r + nEdge) continue;
        const nx = dx / Math.max(1, r);
        const ridge = Math.sin(nx * 9 + fbm2D(x * 0.25, y * 0.08, seed + 41, 2) * 5) * 0.5 + 0.5;
        const lum = clamp01(nx * -0.62 + 0.45 + ridge * 0.26 - t * 0.1);
        const col = lum > 0.5
          ? lerpRgb(midC, lightC, (lum - 0.5) * 2)
          : lerpRgb(darkC, midC, lum * 2);
        // Зелёный мох на нижней коре слева
        const moss = t > 0.65 && nx < 0.15 ? clamp01((t - 0.65) * 2.2) * (hash2(x, y, seed + 88) > 0.4 ? 0.5 : 0) : 0;
        const rr = lerp(col[0], 66, moss);
        const gg = lerp(col[1], 92, moss);
        const bb = lerp(col[2], 44, moss);
        const alpha = clamp01((r + nEdge - Math.abs(dx)) + 0.6);
        this.blend(x, y, rr, gg, bb, alpha);
      }
    }
  }

  /** Цилиндрическое деревянное бревно (для жилищ, шахт, частокола) */
  drawLog(x0, y0, x1, y1, radius, seed = 21, vertical = false) {
    if (!this.d) return;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 2));
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + radius + 2));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 2));
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + radius + 2));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = Math.max(0.001, dx * dx + dy * dy);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const proj = clamp01(((x - x0) * dx + (y - y0) * dy) / len2);
        const px = x0 + dx * proj;
        const py = y0 + dy * proj;
        const vx = x - px;
        const vy = y - py;
        const dist = Math.hypot(vx, vy);
        if (dist > radius + 0.8) continue;
        const n = vertical ? vx / radius : vy / radius;
        const grain = fbm2D(vertical ? x * 0.45 : x * 0.14, vertical ? y * 0.14 : y * 0.45, seed, 3);
        const lum = clamp01((vertical ? -n * 0.55 : -n * 0.65) + 0.48 + (grain - 0.5) * 0.34);
        const col = lum > 0.5
          ? lerpRgb([112, 78, 48], [168, 124, 78], (lum - 0.5) * 2)
          : lerpRgb([46, 30, 18], [112, 78, 48], lum * 2);
        this.blend(x, y, col[0], col[1], col[2], clamp01(radius + 0.8 - dist));
      }
    }
  }

  /** Срез бревна (светлая сердцевина с годовыми кольцами) */
  drawLogCap(cx, cy, r, seed = 1) {
    if (!this.d) return;
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > r + 0.5) continue;
        const t = dist / r;
        const ring = Math.sin(t * 14 + hash2(x, y, seed) * 0.8) * 0.5 + 0.5;
        const col = t > 0.82
          ? [68, 46, 28]
          : lerpRgb([148, 108, 66], [198, 160, 108], ring * 0.7 + (1 - t) * 0.3);
        this.blend(x, y, col[0], col[1], col[2], clamp01(r + 0.5 - dist));
      }
    }
  }

  /** Окованный прямоугольный элемент с заклёпками / глянцем (для сундука, дверей, щитов) */
  drawShadedPlate(x0, y0, w, h, lightC, midC, darkC, seed = 1, curve = 0) {
    if (!this.d) return;
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y0 + h)); y++) {
      const ty = (y - y0) / Math.max(1, h);
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.w - 1, Math.ceil(x0 + w)); x++) {
        const tx = (x - x0) / Math.max(1, w);
        const edge = curve > 0 ? Math.sin(tx * Math.PI) * curve : 0;
        if (y < y0 - edge) continue;
        const lum = clamp01(0.75 - tx * 0.34 - ty * 0.38 + (fbm2D(x * 0.25, y * 0.25, seed, 2) - 0.5) * 0.22);
        const col = lum > 0.5
          ? lerpRgb(midC, lightC, (lum - 0.5) * 2)
          : lerpRgb(darkC, midC, lum * 2);
        const grain = (hash2(x, y, seed + 5) - 0.5) * 12;
        this.blend(x, y, col[0] + grain, col[1] + grain, col[2] + grain, 1);
      }
    }
  }

  /** Пучок мелких кустиков/плюща у стен построек */
  drawBush(cx, cy, rx, ry, seed = 1, tint = 'meadow') {
    const pal = tint === 'ivy'
      ? [[24, 48, 22], [44, 86, 36], [76, 128, 52], [116, 166, 70]]
      : [[28, 54, 22], [56, 96, 38], [94, 144, 54], [140, 184, 78]];
    this.drawLeafLobe(cx, cy, rx, ry, seed, pal, -0.05);
    this.drawLeafLobe(cx - rx * 0.4, cy - ry * 0.15, rx * 0.65, ry * 0.68, seed + 19, pal, 0.08);
    this.drawLeafLobe(cx + rx * 0.38, cy + ry * 0.1, rx * 0.6, ry * 0.6, seed + 37, pal, -0.12);
  }

  commit() {
    if (this.ctx && this.img) {
      this.ctx.putImageData(this.img, 0, 0);
    }
    return this.canvas;
  }
}

// ---------- Фабрики конкретных 2.5D-спрайтов ----------

function bakeCastleSprite(captured = false) {
  const s = new PixelSurface(240, 176);
  const stoneLight = captured ? [226, 226, 232] : [224, 212, 188];
  const stoneMid = captured ? [168, 174, 186] : [168, 156, 136];
  const stoneDark = captured ? [76, 84, 102] : [78, 74, 82];
  const roofLight = captured ? [74, 132, 212] : [188, 76, 52];
  const roofMid = captured ? [42, 86, 158] : [132, 46, 34];
  const roofDark = captured ? [24, 46, 92] : [62, 22, 22];

  // Падающая тень и мощёная площадь перед входом (вход ровно в центре anchor = (120, 134))
  s.addShadowEllipse(136, 130, 88, 34, 0.46, 0.06);
  s.addShadowEllipse(122, 128, 76, 26, 0.28, 0);
  s.drawCobblePlaza(120, 138, 66, 24, captured ? 311 : 117);

  // Дальние боковые и центральный донжон (верхний ярус)
  s.drawMasonryBlock(86, 46, 68, 74, {
    seed: 101,
    brickW: 11,
    brickH: 7,
    lightColor: stoneLight,
    midColor: stoneMid,
    shadowColor: stoneDark,
    mossBottom: 0.22,
  });
  // Зубцы донжона
  for (let i = 0; i < 6; i++) {
    s.drawMasonryBlock(85 + i * 12, 39, 8, 9, {
      seed: 140 + i,
      brickW: 8,
      brickH: 5,
      lightColor: stoneLight,
      midColor: stoneMid,
      shadowColor: stoneDark,
      mossBottom: 0,
    });
  }
  // Центральная высокая башня (keep spire)
  s.drawMasonryBlock(102, 24, 36, 48, {
    seed: 202,
    cylindrical: true,
    brickW: 9,
    brickH: 6,
    lightColor: stoneLight,
    midColor: stoneMid,
    shadowColor: stoneDark,
    mossBottom: 0.05,
  });
  s.drawConicalRoof(120, 4, 30, 23, {
    seed: 303,
    lightColor: roofLight,
    midColor: roofMid,
    shadowColor: roofDark,
    shingleRows: 8,
  });
  // Бойницы в донжоне
  const drawArrowSlit = (x, y, w, h, warm = true) => {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        const glow = warm && yy > y + 2 ? 0.45 : 0;
        s.blend(xx, yy, lerp(20, 246, glow), lerp(18, 188, glow), lerp(26, 98, glow), 0.95);
      }
    }
  };
  drawArrowSlit(117, 36, 6, 11, true);
  drawArrowSlit(96, 60, 5, 10, false);
  drawArrowSlit(139, 60, 5, 10, false);

  // Левая и правая задние башенки
  s.drawMasonryBlock(58, 56, 30, 62, {
    seed: 211, cylindrical: true, brickW: 9, brickH: 6,
    lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0.2,
  });
  s.drawConicalRoof(73, 30, 61, 20, { seed: 311, lightColor: roofLight, midColor: roofMid, shadowColor: roofDark });
  s.drawMasonryBlock(152, 56, 30, 62, {
    seed: 219, cylindrical: true, brickW: 9, brickH: 6,
    lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0.2,
  });
  s.drawConicalRoof(167, 30, 61, 20, { seed: 319, lightColor: roofLight, midColor: roofMid, shadowColor: roofDark });

  // Передняя крепостная стена (широкая, 3x2 тайла визуально)
  s.drawMasonryBlock(38, 88, 164, 46, {
    seed: 401,
    brickW: 11,
    brickH: 7,
    lightColor: stoneLight,
    midColor: stoneMid,
    shadowColor: stoneDark,
    mossBottom: 0.34,
  });
  // Карниз и зубцы по всей передней стене
  for (let i = 0; i < 12; i++) {
    const bx = 42 + i * 13.5;
    if (bx > 96 && bx < 136) continue;
    s.drawMasonryBlock(bx, 80, 9, 10, {
      seed: 450 + i, brickW: 8, brickH: 5,
      lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0,
    });
  }

  // Надвратная башня (gatehouse)
  s.drawMasonryBlock(96, 72, 48, 64, {
    seed: 501,
    brickW: 10,
    brickH: 6,
    lightColor: stoneLight,
    midColor: stoneMid,
    shadowColor: stoneDark,
    mossBottom: 0.25,
  });
  for (let i = 0; i < 4; i++) {
    s.drawMasonryBlock(96 + i * 12.5, 65, 9, 9, {
      seed: 520 + i, brickW: 8, brickH: 5,
      lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0,
    });
  }

  // Мощные передние круглые угловые башни с остроконечными черепичными крышами
  s.drawMasonryBlock(24, 72, 34, 68, {
    seed: 601, cylindrical: true, brickW: 9, brickH: 6,
    lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0.32,
  });
  s.drawConicalRoof(41, 44, 76, 23, { seed: 701, lightColor: roofLight, midColor: roofMid, shadowColor: roofDark });
  drawArrowSlit(39, 92, 5, 11, true);

  s.drawMasonryBlock(182, 72, 34, 68, {
    seed: 609, cylindrical: true, brickW: 9, brickH: 6,
    lightColor: stoneLight, midColor: stoneMid, shadowColor: stoneDark, mossBottom: 0.32,
  });
  s.drawConicalRoof(199, 44, 76, 23, { seed: 709, lightColor: roofLight, midColor: roofMid, shadowColor: roofDark });
  drawArrowSlit(196, 92, 5, 11, false);

  // Арочные кованые ворота с решёткой (portcullis) и тёплым светом двора внутри
  const gx = 120;
  const gTop = 98;
  const gBot = 136;
  const gRx = 15;
  for (let y = gTop - gRx; y <= gBot; y++) {
    for (let x = gx - gRx - 4; x <= gx + gRx + 4; x++) {
      const dx = x - gx;
      const inArch = y < gTop ? Math.hypot(dx, y - gTop) : Math.abs(dx);
      // Каменные замковые клинья арки (voussoirs)
      if (inArch > gRx && inArch <= gRx + 4.2 && y <= gBot) {
        const ang = Math.atan2(y - gTop, dx);
        const stoneEdge = Math.abs(Math.sin(ang * 5.5)) < 0.14;
        const lum = clamp01(0.78 - (dx / (gRx + 4)) * 0.35 - ((y - gTop) / 40) * 0.2);
        const col = lerpRgb(stoneDark, stoneLight, lum);
        const f = stoneEdge ? 0.6 : 1;
        s.blend(x, y, col[0] * f, col[1] * f, col[2] * f, 1);
      } else if (inArch <= gRx && y <= gBot) {
        // Внутренний проём ворот + тёплый отблеск факела сверху
        const depth = clamp01((y - (gTop - gRx)) / 42);
        const glow = Math.pow(clamp01(1 - Math.hypot(dx / 12, (y - (gTop + 12)) / 24)), 2) * (captured ? 0.72 : 0.42);
        let r = lerp(24, 14, depth) + glow * 210;
        let g = lerp(20, 12, depth) + glow * 135;
        let b = lerp(24, 16, depth) + glow * 52;
        // Кованые прутья решётки
        const barV = Math.abs(((dx + 30) % 6) - 3) < 0.9;
        const barH = y > gTop - 6 && Math.abs(((y - gTop) % 7) - 3.5) < 0.9;
        if (barV || barH) {
          r = lerp(r, 46, 0.88);
          g = lerp(g, 48, 0.88);
          b = lerp(b, 56, 0.88);
          if (barV && ((dx + 30) % 6) < 2.6) { r += 26; g += 26; b += 30; }
        }
        s.blend(x, y, r, g, b, 1);
      }
    }
  }

  // Тёплые факелы по бокам ворот
  for (const fx of [99, 141]) {
    for (let y = 100; y <= 116; y++) {
      for (let x = fx - 6; x <= fx + 6; x++) {
        const d = Math.hypot(x - fx, y - 108);
        if (d < 6) {
          const glow = Math.pow(1 - d / 6, 2);
          s.blend(x, y, 255, 178, 68, glow * 0.45);
        }
      }
    }
    s.blend(fx, 108, 255, 240, 150, 1);
    s.blend(fx - 1, 109, 255, 162, 54, 0.95);
    s.blend(fx + 1, 109, 255, 152, 48, 0.9);
  }

  // Кусты и плющ у основания стен
  s.drawBush(56, 138, 12, 8, 801, 'ivy');
  s.drawBush(74, 140, 10, 7, 811, 'meadow');
  s.drawBush(162, 139, 12, 8, 821, 'meadow');
  s.drawBush(182, 137, 13, 8, 831, 'ivy');
  s.drawBush(26, 137, 11, 7, 841, 'meadow');
  s.drawBush(214, 136, 10, 7, 851, 'ivy');

  return {
    canvas: s.commit(),
    w: 240,
    h: 176,
    anchorX: 120,
    anchorY: 134,
    // Позиции флагштоков для живой анимации флага в mapRenderer
    flags: [
      { x: 120, y: 5, scale: 1.15 },
      { x: 41, y: 45, scale: 0.85 },
      { x: 199, y: 45, scale: 0.85 },
    ],
  };
}

function bakeOakSprite(variant = 0) {
  const s = new PixelSurface(128, 144);
  const seed = 1000 + variant * 271;
  const palettes = [
    [[18, 42, 18], [44, 88, 30], [88, 142, 46], [150, 194, 78]], // сочный летний дуб
    [[22, 46, 20], [52, 96, 32], [104, 148, 44], [168, 196, 76]], // тёплый солнечный дуб
    [[24, 42, 22], [58, 92, 34], [122, 134, 48], [184, 168, 68]], // золотисто-оливковый старый дуб
  ];
  const pal = palettes[variant % palettes.length];
  const tx = 62 + (variant - 1) * 3;

  // Глубокая тень под широкой кроной
  s.addShadowEllipse(tx + 12, 125, 42, 16, 0.44, 0.08);
  s.addShadowEllipse(tx + 3, 124, 28, 11, 0.25, 0);

  // Узловатый ствол и расходящиеся корни
  s.drawTrunk(tx + (variant - 1) * 2, 74, tx, 124, 6.5, 11.5, seed);
  s.drawTrunk(tx - 2, 112, tx - 16, 127, 4.2, 2.2, seed + 7);
  s.drawTrunk(tx + 3, 112, tx + 18, 128, 4.0, 2.0, seed + 13);
  // Толстые ветви, проглядывающие из-под нижней листвы
  s.drawLog(tx - 2, 86, tx - 22, 68, 3.6, seed + 29, false);
  s.drawLog(tx + 2, 84, tx + 24, 66, 3.4, seed + 41, false);

  // 5-слойная многолопастная крона с освещённым верхним левым краем
  const lobes = variant === 1
    ? [
      [tx + 14, 70, 30, 22, -0.22],
      [tx - 18, 68, 28, 21, -0.14],
      [tx + 2, 62, 34, 24, -0.05],
      [tx - 14, 48, 27, 22, 0.14],
      [tx + 16, 46, 25, 21, 0.04],
      [tx - 2, 34, 26, 21, 0.26],
      [tx - 18, 36, 18, 16, 0.3],
    ]
    : [
      [tx + 16, 72, 29, 21, -0.24],
      [tx - 20, 70, 27, 20, -0.12],
      [tx + 0, 58, 34, 25, -0.04],
      [tx - 18, 46, 26, 21, 0.16],
      [tx + 18, 49, 24, 20, -0.02],
      [tx - 4, 34, 25, 20, 0.24],
      [tx + 10, 32, 18, 15, 0.18],
    ];
  lobes.forEach(([lx, ly, rx, ry, bias], idx) => {
    s.drawLeafLobe(lx, ly, rx, ry, seed + 100 + idx * 43, pal, bias);
  });

  return { canvas: s.commit(), w: 128, h: 144, anchorX: 64, anchorY: 125 };
}

function bakePineSprite(variant = 0) {
  const s = new PixelSurface(116, 152);
  const seed = 2000 + variant * 313;
  const pal = variant === 0
    ? [[12, 28, 22], [24, 58, 36], [46, 98, 52], [92, 146, 72]]
    : [[14, 30, 26], [28, 64, 42], [54, 108, 60], [108, 162, 84]];
  const cx = 56;
  const topY = variant === 0 ? 12 : 18;
  const baseY = 136;

  s.addShadowEllipse(cx + 12, baseY + 1, 30, 12, 0.44, 0.08);
  s.drawTrunk(cx, 88, cx, baseY + 1, 4.2, 6.8, seed);

  // Ярусы раскидистых рваных лап (НИКАКИХ гладких треугольников!)
  const tiers = variant === 0 ? 7 : 6;
  const [darkC, midC, lightC, hiC] = pal;
  for (let i = tiers - 1; i >= 0; i--) {
    const t = i / (tiers - 1);
    const ty = lerp(topY + 10, 114, t);
    const maxW = lerp(11, 42, Math.pow(t, 0.85));
    const tierH = lerp(16, 28, t);

    for (let y = Math.max(0, Math.floor(ty - tierH * 0.5)); y <= Math.min(s.h - 1, Math.ceil(ty + tierH * 0.9)); y++) {
      const py = (y - (ty - tierH * 0.35)) / tierH;
      if (py < 0 || py > 1.2) continue;
      const spread = Math.pow(Math.max(0, py), 0.72) * maxW;
      for (let x = Math.max(0, Math.floor(cx - maxW - 8)); x <= Math.min(s.w - 1, Math.ceil(cx + maxW + 8)); x++) {
        const dx = x - cx;
        const absDx = Math.abs(dx);
        const branchWave = Math.sin((dx / maxW) * 10 + i * 2.1 + variant) * 4.2 + (fbm2D(x * 0.22, y * 0.22, seed + i * 31, 3) - 0.5) * 11;
        const edge = spread + branchWave;
        if (absDx > edge) continue;
        // Провисание кончиков еловых веток
        const droop = (absDx / Math.max(1, maxW)) * 0.22;
        if (py > 0.86 + droop + (hash2(x, y, seed + i * 17) - 0.5) * 0.28) continue;

        const nx = dx / Math.max(1, maxW);
        const needle = fbm2D(x * 0.38, y * 0.3, seed + i * 57, 3);
        const speck = hash2(x, y, seed + i * 91);
        let lum = clamp01(
          nx * -0.45 +
          (1 - py) * 0.42 +
          needle * 0.36 +
          (1 - t) * 0.14 -
          0.14
        );
        if (speck > 0.9) lum = clamp01(lum + 0.18);
        else if (speck < 0.12) lum = clamp01(lum - 0.18);

        let col;
        if (lum < 0.3) col = lerpRgb(darkC, midC, lum / 0.3);
        else if (lum < 0.72) col = lerpRgb(midC, lightC, (lum - 0.3) / 0.42);
        else col = lerpRgb(lightC, hiC, (lum - 0.72) / 0.28);

        s.blend(x, y, col[0], col[1], col[2], clamp01((edge - absDx) * 0.8 + 0.3));
      }
    }
  }

  return { canvas: s.commit(), w: 116, h: 152, anchorX: 56, anchorY: 136 };
}

function bakeMountainSprite(variant = 0) {
  const w = 192;
  const h = 160;
  const s = new PixelSurface(w, h);
  const seed = 3100 + variant * 419;

  // Падающая тень у подножия горы вправо-вниз
  s.addShadowEllipse(108, 128, 76, 26, 0.44, 0.05);

  // Высотная карта хребта из 2-3 вершин + ridgeNoise2D (острые скальные грани!)
  const peaks = variant === 0
    ? [{ x: 0.46, y: 0.18, r: 0.38, p: 1.0 }, { x: 0.74, y: 0.36, r: 0.28, p: 0.74 }, { x: 0.24, y: 0.42, r: 0.26, p: 0.65 }]
    : variant === 1
      ? [{ x: 0.38, y: 0.2, r: 0.35, p: 0.96 }, { x: 0.66, y: 0.28, r: 0.34, p: 0.86 }, { x: 0.82, y: 0.5, r: 0.22, p: 0.52 }]
      : variant === 2
        ? [{ x: 0.54, y: 0.16, r: 0.4, p: 1.0 }, { x: 0.28, y: 0.36, r: 0.3, p: 0.72 }]
        : [{ x: 0.48, y: 0.24, r: 0.42, p: 0.92 }, { x: 0.22, y: 0.46, r: 0.26, p: 0.6 }, { x: 0.77, y: 0.42, r: 0.27, p: 0.64 }];

  const hmap = new Float32Array(w * h);
  const getH = (x, y) => {
    const nx = x / w;
    const ny = y / h;
    // Сужение к подножию снизу и мягкие крылья по бокам
    let base = 0;
    for (const pk of peaks) {
      const dx = (nx - pk.x) / pk.r;
      const dy = (ny - pk.y) / (0.86 - pk.y);
      if (dy < -0.15) continue;
      // Гребень: острее сверху, шире книзу
      const cone = (1 - Math.abs(dx) / Math.max(0.18, 0.22 + dy * 1.12)) * pk.p;
      const arch = 1 - Math.pow(Math.max(0, (ny - 0.74) / 0.16), 2);
      const v = Math.min(cone, 1) * arch;
      if (v > base) base = v;
    }
    if (base <= 0.01) return 0;
    const crag = ridgeNoise2D(nx * 5.2, ny * 5.6, seed, 4);
    const fine = fbm2D(nx * 14, ny * 14, seed + 89, 3);
    const val = base * (0.64 + crag * 0.48) + (fine - 0.5) * 0.16;
    return val > 0.18 ? val : 0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      hmap[y * w + x] = getH(x, y);
    }
  }

  // Направленное освещение граней по нормалям heightfield (солнце сверху-слева!)
  const sunX = -0.72;
  const sunY = -0.54;
  const sunZ = 0.44;
  const hasSnow = variant === 0 || variant === 2;

  for (let y = 2; y < h - 2; y++) {
    const ny = y / h;
    for (let x = 2; x < w - 2; x++) {
      const hc = hmap[y * w + x];
      if (hc <= 0) continue;
      const hx = (hmap[y * w + (x + 1)] - hmap[y * w + (x - 1)]) * 18;
      const hy = (hmap[(y + 1) * w + x] - hmap[(y - 1) * w + x]) * 18;
      const invLen = 1 / Math.hypot(-hx, -hy, 1);
      const nx = -hx * invLen;
      const nny = -hy * invLen;
      const nz = invLen;

      const dot = nx * sunX + nny * sunY + nz * sunZ;
      const shade = clamp01(dot * 0.85 + 0.44);
      const crevice = clamp01(ridgeNoise2D(x * 0.055, y * 0.055, seed + 211, 3));
      const grain = (hash2(x, y, seed + 307) - 0.5) * 14;

      // Палитра: освещённый известняк/охра ↔ серый гранит ↔ тёмно-синие расщелины
      let col;
      if (shade > 0.62) col = lerpRgb([144, 134, 118], [214, 198, 170], (shade - 0.62) / 0.38);
      else if (shade > 0.32) col = lerpRgb([78, 76, 84], [144, 134, 118], (shade - 0.32) / 0.3);
      else col = lerpRgb([34, 38, 48], [78, 76, 84], shade / 0.32);

      // Тёмные расщелины
      if (crevice < 0.28) {
        const cf = (0.28 - crevice) / 0.28;
        col = lerpRgb(col, [28, 30, 38], cf * 0.58);
      }

      // Снежная шапка на верхних склонах
      if (hasSnow && hc > 0.68 && ny < 0.46) {
        const st = clamp01((hc - 0.68) * 3.8 + (shade - 0.4) * 0.6);
        const snowCol = shade > 0.48 ? [242, 244, 248] : [166, 182, 204];
        col = lerpRgb(col, snowCol, st * 0.86);
      }

      // Мягкая травянисто-каменистая осыпь у самого подножия
      let alpha = 1;
      if (ny > 0.72) {
        const ft = clamp01((ny - 0.72) / 0.14);
        col = lerpRgb(col, [94, 96, 72], ft * 0.5);
        alpha = clamp01(1 - Math.pow(ft, 2.2));
      }
      if (hc < 0.26) alpha *= clamp01((hc - 0.18) / 0.08);

      s.blend(x, y, col[0] + grain, col[1] + grain, col[2] + grain, alpha);
    }
  }

  // Мелкие камешки-осыпи у подножия горы
  for (let i = 0; i < 24; i++) {
    const px = 28 + hash2(i, 1, seed + 55) * 136;
    const py = 114 + hash2(i, 2, seed + 55) * 26;
    const rr = 2 + hash2(i, 3, seed + 55) * 4.5;
    s.addShadowEllipse(px + 2, py + 2, rr * 1.1, rr * 0.55, 0.35, 0);
    s.drawShadedPlate(px - rr, py - rr * 0.7, rr * 2, rr * 1.4, [186, 174, 152], [134, 126, 114], [62, 60, 64], seed + i, rr * 0.5);
  }

  return { canvas: s.commit(), w, h, anchorX: 96, anchorY: 124 };
}

function bakeDwellingSprite() {
  const s = new PixelSurface(136, 128);
  s.addShadowEllipse(78, 102, 48, 18, 0.42, 0.06);
  s.drawCobblePlaza(68, 104, 42, 16, 405);

  // Каменный цоколь дома
  s.drawMasonryBlock(30, 82, 74, 20, {
    seed: 511, brickW: 9, brickH: 5,
    lightColor: [188, 180, 162], midColor: [132, 124, 110], shadowColor: [64, 62, 66], mossBottom: 0.45,
  });

  // Сруб из фактурных брёвен с выступающими концами
  for (let i = 0; i < 6; i++) {
    const ly = 78 - i * 6.5;
    s.drawLog(26, ly, 108, ly, 3.8, 600 + i * 17, false);
    s.drawLogCap(26, ly, 3.7, 700 + i);
    s.drawLogCap(108, ly, 3.7, 720 + i);
  }

  // Тёплая деревянная дверь и светящееся окно
  s.drawShadedPlate(58, 72, 18, 28, [118, 76, 42], [82, 50, 26], [36, 22, 12], 801, 6);
  s.blend(72, 87, 232, 198, 104, 1);
  // Окно слева
  s.drawShadedPlate(38, 66, 12, 12, [255, 228, 134], [244, 178, 64], [134, 82, 26], 812);
  s.drawLog(44, 66, 44, 78, 1.0, 813, true);
  s.drawLog(38, 72, 50, 72, 1.0, 814, false);

  // Каменная труба
  s.drawMasonryBlock(86, 20, 13, 30, {
    seed: 901, brickW: 6, brickH: 5,
    lightColor: [194, 184, 166], midColor: [128, 122, 114], shadowColor: [58, 56, 62], mossBottom: 0.1,
  });

  // Двускатная крыша с дранкой и мхом (попиксельный наклон и свет сверху-слева)
  for (let y = 18; y <= 58; y++) {
    const t = (y - 18) / 40;
    const hw = 10 + t * 44;
    const cx = 67;
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      const nx = (x - cx) / hw;
      const shingleRow = Math.floor((y - 18) / 5);
      const inRow = ((y - 18) % 5) / 5;
      const shX = Math.floor((x + (shingleRow & 1) * 3) / 6);
      const sr = hash2(shX, shingleRow, 955);
      const lum = clamp01(0.76 - nx * 0.36 - t * 0.18 + (sr - 0.5) * 0.2);
      let col = lum > 0.5
        ? lerpRgb([118, 74, 42], [176, 124, 68], (lum - 0.5) * 2)
        : lerpRgb([48, 30, 18], [118, 74, 42], lum * 2);
      if (inRow > 0.8) col = col.map((v) => v * 0.65);
      const moss = fbm2D(x * 0.16, y * 0.16, 977, 3);
      if (moss > 0.64 && t > 0.35) col = lerpRgb(col, [68, 108, 46], 0.55);
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  // Конёк крыши
  s.drawLog(56, 18, 78, 18, 2.8, 988, false);
  // Кусты и частокол
  s.drawBush(28, 102, 11, 8, 991, 'meadow');
  s.drawBush(106, 101, 10, 7, 992, 'ivy');
  for (const fx of [18, 114, 122]) {
    s.drawLog(fx, 86, fx, 102, 2.3, 993 + fx, true);
  }
  return { canvas: s.commit(), w: 136, h: 128, anchorX: 68, anchorY: 102, chimney: { x: 92, y: 18 } };
}

function bakeStartCampSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(80, 100, 52, 20, 0.4, 0.04);
  s.drawCobblePlaza(72, 100, 48, 18, 121);

  // Полосатый рыцарский шатёр со складками ткани
  const cx = 66;
  const topY = 20;
  const baseY = 92;
  for (let y = topY; y <= baseY; y++) {
    const t = (y - topY) / (baseY - topY);
    const hw = t < 0.45 ? lerp(3, 38, Math.pow(t / 0.45, 0.88)) : 36;
    const scallop = t >= 0.43 && t <= 0.49 ? Math.sin(((y - 50) * 1.4)) : 0;
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      const nx = (x - cx) / Math.max(1, hw);
      const fold = Math.sin(nx * Math.PI * 5) * 0.5 + 0.5;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
      const lum = clamp01(nx * -0.58 + nz * 0.52 + fold * 0.24 - t * 0.14);
      const stripe = Math.floor((nx + 1) * 3.5) % 2 === 0;
      const cDark = stripe ? [96, 26, 26] : [132, 118, 92];
      const cLight = stripe ? [214, 72, 62] : [244, 232, 202];
      let col = lerpRgb(cDark, cLight, lum);
      // Полог входа
      if (t > 0.54 && Math.abs(nx) < 0.28) {
        col = [26, 22, 20];
        if (Math.abs(nx) > 0.23) col = [212, 174, 88];
      }
      if (Math.abs(scallop) > 0.65 && t >= 0.43 && t <= 0.49) {
        col = lerpRgb([144, 108, 42], [244, 214, 118], lum);
      }
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  // Золотое навершие
  s.drawShadedPlate(cx - 3, 14, 6, 8, [255, 240, 152], [218, 172, 72], [116, 82, 26], 150);

  // Каменное кострище справа (угли запечены, пламя анимируется в mapRenderer)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rx = 108 + Math.cos(a) * 10;
    const ry = 98 + Math.sin(a) * 5;
    s.drawShadedPlate(rx - 3, ry - 2, 6, 4.5, [182, 174, 162], [118, 114, 108], [52, 50, 56], 200 + i, 1.5);
  }
  s.drawLog(101, 98, 115, 98, 2.2, 220, false);
  // Ящики снабжения слева
  s.drawShadedPlate(22, 82, 16, 15, [176, 132, 82], [122, 86, 48], [56, 36, 20], 240);
  s.drawShadedPlate(22, 88, 16, 2, [212, 184, 128], [134, 108, 62], [68, 52, 28], 241);

  return {
    canvas: s.commit(),
    w: 144,
    h: 128,
    anchorX: 72,
    anchorY: 100,
    fire: { x: 108, y: 96 },
    flag: { x: cx, y: 14, scale: 0.9 },
  };
}

function bakeAltarSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(78, 98, 54, 22, 0.42, 0.04);

  // Круглый мраморный ступенчатый подиум
  for (let step = 0; step < 3; step++) {
    const rx = 50 - step * 10;
    const ry = 22 - step * 4.5;
    const cy = 98 - step * 6;
    for (let y = Math.floor(cy - ry - 4); y <= Math.ceil(cy + ry + 6); y++) {
      for (let x = Math.floor(72 - rx - 2); x <= Math.ceil(72 + rx + 2); x++) {
        const nx = (x - 72) / rx;
        const ny = (y - cy) / ry;
        const dTop = Math.hypot(nx, ny);
        const dSide = Math.hypot(nx, (y - (cy + 5)) / ry);
        if (dTop <= 1) {
          const lum = clamp01(0.76 - nx * 0.25 - ny * 0.2 + (fbm2D(x * 0.16, y * 0.16, 300 + step, 3) - 0.5) * 0.2);
          const col = lerpRgb([118, 122, 128], [228, 226, 214], lum);
          // Золотой рунный круг на верхней ступени
          const isRune = step === 2 && dTop > 0.62 && dTop < 0.78;
          if (isRune) {
            s.blend(x, y, 248, 206, 98, 0.85);
          } else {
            s.blend(x, y, col[0], col[1], col[2], 1);
          }
        } else if (y > cy && dSide <= 1) {
          const lum = clamp01(0.62 - nx * 0.44);
          const col = lerpRgb([58, 62, 74], [156, 158, 156], lum);
          s.blend(x, y, col[0], col[1], col[2], 1);
        }
      }
    }
  }

  // Четыре мраморные колонны (задние и передние)
  const pillars = [
    { x: 40, y: 34, h: 48 },
    { x: 96, y: 34, h: 48 },
    { x: 32, y: 54, h: 40 },
    { x: 104, y: 54, h: 40 },
  ];
  for (const [i, p] of pillars.entries()) {
    s.drawMasonryBlock(p.x, p.y, 10, p.h, {
      seed: 410 + i * 17, cylindrical: true, brickW: 10, brickH: 8,
      lightColor: [232, 230, 218], midColor: [164, 168, 166], shadowColor: [68, 74, 86], mossBottom: 0.35,
    });
    // Капитель + чаша жаровни
    s.drawShadedPlate(p.x - 2, p.y - 4, 14, 5, [242, 214, 134], [186, 148, 72], [92, 68, 32], 420 + i);
  }

  // Центральный алтарь света
  s.drawMasonryBlock(61, 62, 22, 24, {
    seed: 499, brickW: 11, brickH: 8,
    lightColor: [238, 234, 222], midColor: [176, 178, 174], shadowColor: [74, 80, 92], mossBottom: 0.12,
  });
  s.drawBush(26, 98, 10, 7, 505, 'ivy');
  s.drawBush(118, 97, 9, 6, 506, 'meadow');

  return { canvas: s.commit(), w: 144, h: 128, anchorX: 72, anchorY: 98, orb: { x: 72, y: 54 } };
}

function bakeShrineSprite() {
  const s = new PixelSurface(128, 132);
  s.addShadowEllipse(72, 106, 36, 14, 0.42, 0.05);
  s.drawCobblePlaza(64, 106, 30, 12, 601);

  // Постамент
  s.drawMasonryBlock(42, 86, 44, 20, {
    seed: 611, brickW: 11, brickH: 7,
    lightColor: [204, 206, 198], midColor: [138, 142, 138], shadowColor: [64, 68, 78], mossBottom: 0.5,
  });
  // Высеченный обелиск-монолит (сужается кверху, свет слева, тень справа)
  for (let y = 18; y <= 88; y++) {
    const t = (y - 18) / 70;
    const hw = t < 0.16 ? lerp(1, 12, t / 0.16) : lerp(12, 17, (t - 0.16) / 0.84);
    for (let x = Math.floor(64 - hw); x <= Math.ceil(64 + hw); x++) {
      const dx = x - 64;
      const isLeftFacet = dx < 0;
      const n = (fbm2D(x * 0.2, y * 0.2, 622, 3) - 0.5) * 24;
      const lum = isLeftFacet ? clamp01(0.84 - t * 0.18 + n * 0.01) : clamp01(0.36 - t * 0.08 + n * 0.01);
      let col = lerpRgb([58, 66, 78], [218, 224, 218], lum);
      // Светящиеся руны по центру
      if (Math.abs(dx) < 3 && y > 32 && y < 78 && ((y + Math.abs(dx)) % 7 < 3)) {
        col = [118, 232, 255];
      }
      if (t > 0.72) {
        const m = fbm2D(x * 0.2, y * 0.2, 644, 2);
        if (m > 0.48) col = lerpRgb(col, [68, 108, 52], (t - 0.72) * 1.8);
      }
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  s.drawBush(40, 106, 9, 6, 650, 'ivy');
  s.drawBush(88, 105, 9, 6, 651, 'meadow');
  return { canvas: s.commit(), w: 128, h: 132, anchorX: 64, anchorY: 106, runeY: 54 };
}

function drawCrystalSpike(s, baseX, baseY, angle, len, halfW, lightC, midC, darkC, seed = 1) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = -dy;
  const py = dx;
  const pad = Math.ceil(len + halfW + 3);
  const xMin = Math.floor(baseX - pad);
  const xMax = Math.ceil(baseX + pad);
  const yMin = Math.floor(baseY - pad);
  const yMax = Math.ceil(baseY + pad);
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const vx = x - baseX;
      const vy = y - baseY;
      const along = vx * dx + vy * dy;
      if (along < -1.5 || along > len) continue;
      const across = vx * px + vy * py;
      const t = clamp01(along / Math.max(1, len));
      const w = t < 0.72 ? halfW * (1 - t * 0.14) : halfW * 0.9 * (1 - (t - 0.72) / 0.28);
      if (Math.abs(across) > w) continue;
      const edge = w - Math.abs(across);
      const ridge = across < 0 ? 0.85 - t * 0.18 : 0.34 - t * 0.12;
      const grain = (hash2(x, y, seed) - 0.5) * 0.08;
      const lum = clamp01(ridge + grain + (t > 0.76 ? 0.14 : 0));
      let col = lum > 0.55
        ? lerpRgb(midC, lightC, (lum - 0.55) / 0.45)
        : lerpRgb(darkC, midC, lum / 0.55);
      // Грань-блик вдоль ребра кристалла
      if (Math.abs(across + 0.6) < 0.85 || (t > 0.78 && across < 0.8)) {
        col = lerpRgb(col, [255, 255, 255], 0.35);
      }
      s.blend(x, y, col[0], col[1], col[2], clamp01(edge + 0.35));
    }
  }
}

function drawGemFacet(s, cx, cy, rx, ry, lightC, midC, darkC, seed = 1) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      // Ромбовидная огранка самоцвета
      const d = Math.abs(nx) + Math.abs(ny);
      if (d > 1.02) continue;
      let col;
      if (nx < 0 && ny < 0) col = lerpRgb(midC, lightC, 0.85);
      else if (nx >= 0 && ny < 0) col = midC;
      else if (nx < 0 && ny >= 0) col = lerpRgb(darkC, midC, 0.55);
      else col = darkC;
      if (d < 0.42) col = lerpRgb(col, [255, 255, 255], 0.42);
      if (Math.abs(nx + ny * 0.2) < 0.14 && ny < 0.2) col = lerpRgb(col, [255, 255, 255], 0.35);
      const n = (hash2(x, y, seed) - 0.5) * 14;
      s.blend(x, y, clampByte(col[0] + n), clampByte(col[1] + n), clampByte(col[2] + n), clamp01((1.02 - d) * 6));
    }
  }
}

function bakeRockMound(s, opts = {}) {
  const {
    cx = 72,
    topY = 24,
    botY = 104,
    maxHalfW = 58,
    minHalfW = 12,
    darkC = [48, 46, 54],
    lightC = [176, 162, 138],
    capC = [78, 114, 52],
    capHeight = 0.24,
    seed = 701,
  } = opts;
  const h = botY - topY;
  for (let y = topY; y <= botY; y++) {
    const t = (y - topY) / h;
    const hw = Math.sin(clamp01(t * 1.25) * Math.PI * 0.78) * maxHalfW + minHalfW;
    for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) {
      const nx = (x - cx) / hw;
      const edgeN = (fbm2D(x * 0.14, y * 0.14, seed, 3) - 0.5) * 0.26;
      if (Math.abs(nx) + edgeN > 1) continue;
      const crag = ridgeNoise2D(x * 0.08, y * 0.08, seed + 10, 3);
      const lum = clamp01(0.7 - nx * 0.44 - t * 0.22 + (crag - 0.5) * 0.42);
      let col = lerpRgb(darkC, lightC, lum);
      if (capC && t < capHeight) col = lerpRgb(col, capC, clamp01((capHeight - t) * (1 / Math.max(0.08, capHeight))));
      s.blend(x, y, col[0], col[1], col[2], clamp01((1 - Math.abs(nx) - edgeN) * 6));
    }
  }
}

function bakeGoldMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(78, 103, 55, 19, 0.44, 0.04);

  // Тёплый песчано-гранитный холм с золотыми прожилками
  bakeRockMound(s, {
    darkC: [56, 46, 38],
    lightC: [192, 168, 126],
    capC: [94, 118, 52],
    seed: 701,
  });

  // Сверкающие золотые жилы в скале
  const veins = [[36, 62, 12, 6], [104, 52, 10, 5], [112, 74, 9, 4], [32, 82, 8, 5]];
  for (const [vx, vy, vw, vh] of veins) {
    s.drawShadedPlate(vx, vy, vw, vh, [255, 240, 142], [228, 178, 54], [126, 86, 20], 715 + vx, 2);
  }

  // Тёмный вход в шахту и бревенчатая крепь
  s.drawShadedPlate(52, 62, 40, 38, [34, 26, 22], [16, 12, 10], [6, 4, 5], 722, 6);
  s.drawLog(50, 56, 50, 100, 4.2, 731, true);
  s.drawLog(94, 56, 94, 100, 4.2, 732, true);
  s.drawLog(46, 56, 98, 56, 4.6, 733, false);
  s.drawLogCap(46, 56, 4.2, 734);
  s.drawLogCap(98, 56, 4.2, 735);

  // Рельсы и тележка, доверху набитая золотыми самородками
  s.drawLog(66, 86, 60, 114, 1.4, 740, true);
  s.drawLog(78, 86, 84, 114, 1.4, 741, true);
  for (let i = 0; i < 4; i++) {
    s.drawLog(58, 92 + i * 6, 86, 92 + i * 6, 1.2, 742 + i, false);
  }
  s.drawShadedPlate(60, 82, 24, 15, [156, 142, 118], [92, 82, 68], [40, 34, 28], 750);
  const nuggets = [
    [64, 82, 4.4], [72, 77, 5.6], [80, 82, 4.6],
    [102, 100, 5.4], [109, 104, 4.6], [114, 97, 4.2],
  ];
  for (const [nx, ny, nr] of nuggets) {
    s.drawShadedPlate(nx - nr, ny - nr * 0.7, nr * 2, nr * 1.4, [255, 246, 168], [238, 184, 58], [134, 88, 22], 760 + nx, nr * 0.4);
  }
  return { canvas: s.commit(), w: 144, h: 128, anchorX: 72, anchorY: 102, flag: { x: 72, y: 26, scale: 0.9 } };
}

function bakeSawmillSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(74, 104, 58, 19, 0.42, 0.03);

  // Опилочная площадка и тёплая земляная насыпь
  for (let y = 84; y <= 112; y++) {
    for (let x = 22; x <= 122; x++) {
      const d = Math.hypot((x - 72) / 50, (y - 98) / 14);
      if (d > 1) continue;
      const n = (fbm2D(x * 0.16, y * 0.16, 1001, 2) - 0.5) * 0.25;
      const col = lerpRgb([118, 86, 52], [202, 164, 108], clamp01(0.65 - d * 0.4 + n));
      s.blend(x, y, col[0], col[1], col[2], clamp01((1 - d) * 3.5));
    }
  }

  // Задняя стена навеса из тёплых досок
  s.drawShadedPlate(34, 54, 72, 42, [132, 92, 54], [92, 62, 36], [46, 30, 18], 1010);

  // Бревна в штабеле слева (главный визуальный силуэт лесопилки!)
  const logRows = [
    [16, 98, 52, 98, 5.2], [20, 90, 56, 90, 5.2], [24, 82, 58, 82, 5.2],
    [16, 106, 50, 106, 5.2],
  ];
  for (let i = 0; i < logRows.length; i++) {
    const [x0, y0, x1, y1, r] = logRows[i];
    s.drawLog(x0, y0, x1, y1, r, 1020 + i, false);
    s.drawLogCap(x1, y1, r * 0.96, 1030 + i);
  }

  // Опорные столбы открытой лесопилки
  s.drawLog(38, 50, 38, 96, 3.8, 1040, true);
  s.drawLog(102, 50, 102, 96, 3.8, 1041, true);
  s.drawLog(70, 50, 70, 96, 3.2, 1042, true);

  // Круглая стальная пила на станке в центре
  const sawX = 72;
  const sawY = 78;
  const sawR = 13;
  for (let y = sawY - sawR - 2; y <= sawY + sawR + 2; y++) {
    for (let x = sawX - sawR - 2; x <= sawX + sawR + 2; x++) {
      const dx = x - sawX;
      const dy = y - sawY;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const teeth = 1 + Math.max(0, Math.sin(ang * 14)) * 0.16;
      if (d > sawR * teeth) continue;
      if (d < 3.2) {
        s.blend(x, y, 78, 62, 48, 1);
      } else {
        const lum = clamp01(0.75 - (dx + dy) / (sawR * 2.2) + (Math.sin(d * 1.4) * 0.08));
        const col = lerpRgb([96, 106, 118], [238, 244, 250], lum);
        s.blend(x, y, col[0], col[1], col[2], 1);
      }
    }
  }
  // Верстак перед пилой и распиливаемое бревно
  s.drawShadedPlate(52, 82, 42, 14, [154, 112, 66], [110, 74, 42], [58, 38, 22], 1048);
  s.drawLog(54, 80, 94, 80, 3.6, 1049, false);
  s.drawLogCap(94, 80, 3.5, 1050);

  // Покатая двускатная крыша из тёплого гонта (отчётливо НЕ пещера!)
  for (let y = 26; y <= 58; y++) {
    const t = (y - 26) / 32;
    const hw = 18 + t * 44;
    for (let x = Math.floor(70 - hw); x <= Math.ceil(70 + hw); x++) {
      const nx = (x - 70) / hw;
      const shingle = ((y >> 2) % 2 === 0 ? 0.06 : -0.05) + (Math.abs((x + (y >> 2) * 5) % 8) < 1 ? -0.18 : 0);
      const grain = (fbm2D(x * 0.2, y * 0.2, 1060, 2) - 0.5) * 0.14;
      const lum = clamp01(0.68 - nx * 0.34 - t * 0.18 + shingle + grain);
      const col = lerpRgb([72, 42, 22], [188, 122, 64], lum);
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  // Конёк крыши
  s.drawLog(52, 27, 88, 27, 3.4, 1065, false);

  // Штабель свежих светлых досок справа
  for (let p = 0; p < 5; p++) {
    const py = 104 - p * 4.5;
    s.drawShadedPlate(92 + (p % 2) * 2, py, 32, 4.2, [232, 198, 134], [192, 148, 86], [116, 82, 44], 1070 + p);
  }
  // Пень сбоку и ёлочка позади
  s.drawTrunk(114, 90, 114, 102, 5.5, 7, 1080);
  s.drawLogCap(114, 90, 5.4, 1081);
  s.drawBush(24, 72, 10, 7, 1085, 'pine');

  return { canvas: s.commit(), w: 144, h: 128, anchorX: 72, anchorY: 102, flag: { x: 70, y: 18, scale: 0.88 } };
}

function bakeMetalMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(78, 103, 56, 19, 0.46, 0.04);

  // Крутая тёмно-сланцевая гранитная скала
  bakeRockMound(s, {
    darkC: [36, 44, 58],
    lightC: [138, 152, 174],
    capC: [86, 100, 116],
    capHeight: 0.16,
    seed: 1101,
  });

  // Ступенчатая каменная кладка и стальные балки вокруг входа
  s.drawMasonryBlock(42, 50, 60, 52, {
    seed: 1110, brickW: 11, brickH: 7,
    lightColor: [152, 166, 186], midColor: [88, 100, 118], shadowColor: [38, 44, 56], mossBottom: 0.12,
  });
  // Тёмный портал шахты
  s.drawShadedPlate(52, 62, 40, 38, [22, 26, 34], [10, 12, 18], [4, 5, 8], 1120, 6);
  // Стальная арка с заклёпками
  s.drawShadedPlate(46, 54, 7, 46, [186, 198, 214], [104, 116, 134], [46, 54, 68], 1122);
  s.drawShadedPlate(91, 54, 7, 46, [186, 198, 214], [104, 116, 134], [46, 54, 68], 1123);
  s.drawShadedPlate(44, 50, 56, 9, [202, 214, 228], [116, 128, 148], [52, 60, 74], 1124);
  for (let i = 0; i < 6; i++) {
    s.blend(49 + i * 9, 54, 240, 246, 255, 0.9);
  }

  // Стальные рельсы
  s.drawShadedPlate(65, 86, 3, 28, [212, 222, 236], [134, 148, 166], [62, 72, 86], 1130);
  s.drawShadedPlate(77, 86, 3, 28, [212, 222, 236], [134, 148, 166], [62, 72, 86], 1131);
  for (let i = 0; i < 4; i++) {
    s.drawLog(58, 92 + i * 6, 86, 92 + i * 6, 1.3, 1132 + i, false);
  }
  // Железная вагонетка с сине-серой железной рудой
  s.drawShadedPlate(58, 82, 28, 15, [126, 138, 156], [68, 78, 94], [30, 36, 46], 1140);
  const ores = [[64, 80, 5.2], [72, 76, 6.2], [80, 81, 4.8], [30, 99, 6.0], [38, 102, 5.0]];
  for (const [ox, oy, or] of ores) {
    s.drawShadedPlate(ox - or, oy - or * 0.72, or * 2, or * 1.44, [202, 220, 240], [116, 136, 162], [48, 60, 78], 1150 + ox, 2);
  }
  // Стопка готовых металлических слитков справа
  const ingots = [[100, 100], [108, 100], [104, 94], [112, 103]];
  for (const [ix, iy] of ingots) {
    s.drawShadedPlate(ix, iy, 13, 6, [226, 236, 248], [138, 154, 176], [62, 74, 92], 1160 + ix, 1);
  }
  return { canvas: s.commit(), w: 144, h: 128, anchorX: 72, anchorY: 102, flag: { x: 72, y: 26, scale: 0.9 } };
}

function bakeSulfurMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(74, 104, 58, 19, 0.44, 0.03);

  // Вулканический охристо-обсидиановый холм
  bakeRockMound(s, {
    darkC: [54, 42, 24],
    lightC: [168, 138, 68],
    capC: [198, 178, 56],
    capHeight: 0.22,
    seed: 1201,
  });

  // Лужица кипящей серы у подножия слева
  for (let y = 94; y <= 112; y++) {
    for (let x = 22; x <= 62; x++) {
      const d = Math.hypot((x - 42) / 20, (y - 103) / 9);
      if (d > 1) continue;
      const n = (fbm2D(x * 0.25, y * 0.25, 1210, 2) - 0.5) * 0.3;
      const col = lerpRgb([166, 132, 22], [255, 244, 104], clamp01(0.82 - d * 0.65 + n));
      s.blend(x, y, col[0], col[1], col[2], clamp01((1 - d) * 4));
    }
  }

  // Яркие жёлтые серные сталагмиты/шпили (не спутаешь ни с чем!)
  drawCrystalSpike(s, 42, 92, -Math.PI / 2 - 0.26, 38, 7, [255, 252, 166], [238, 206, 52], [148, 114, 18], 1220);
  drawCrystalSpike(s, 54, 88, -Math.PI / 2 + 0.14, 28, 6, [255, 250, 152], [228, 194, 44], [136, 104, 16], 1221);
  drawCrystalSpike(s, 96, 86, -Math.PI / 2 + 0.28, 44, 8, [255, 252, 174], [242, 212, 58], [150, 116, 18], 1222);
  drawCrystalSpike(s, 108, 96, -Math.PI / 2 + 0.44, 26, 6, [255, 246, 138], [224, 186, 40], [132, 98, 16], 1223);
  drawCrystalSpike(s, 72, 46, -Math.PI / 2 - 0.08, 24, 6, [255, 252, 166], [238, 206, 52], [144, 108, 16], 1224);

  // Тёмная расщелина-выход серного пара
  s.drawShadedPlate(58, 66, 28, 32, [48, 36, 18], [26, 18, 10], [10, 6, 4], 1230, 6);
  // Деревянный жёлоб и бочки, полные жёлтой серы
  s.drawLog(62, 66, 86, 98, 3.2, 1235, false);
  const barrels = [[78, 92], [93, 96]];
  for (const [bx, by] of barrels) {
    s.drawShadedPlate(bx, by, 12, 14, [156, 108, 62], [104, 68, 36], [52, 34, 18], 1240 + bx, 2);
    s.drawShadedPlate(bx + 1, by - 3, 10, 5, [255, 248, 136], [234, 202, 46], [164, 132, 24], 1245 + bx, 2);
  }
  return {
    canvas: s.commit(),
    w: 144,
    h: 128,
    anchorX: 72,
    anchorY: 102,
    flag: { x: 72, y: 24, scale: 0.88 },
    ambient: { type: 'sulfur', x: 72, y: 60 },
  };
}

function bakeCrystalMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(74, 103, 56, 19, 0.46, 0.04);

  // Тёмно-аметистовый грот
  bakeRockMound(s, {
    darkC: [38, 22, 44],
    lightC: [122, 82, 122],
    capC: [148, 68, 114],
    capHeight: 0.18,
    seed: 1301,
  });

  // Светящаяся пурпурная пещера
  s.drawShadedPlate(52, 62, 40, 38, [96, 26, 62], [44, 10, 32], [18, 4, 14], 1310, 6);
  // Мягкое розовое свечение внутри
  for (let y = 66; y <= 98; y++) {
    for (let x = 56; x <= 88; x++) {
      const d = Math.hypot((x - 72) / 16, (y - 84) / 16);
      if (d < 1) s.blend(x, y, 255, 132, 186, (1 - d) * 0.42);
    }
  }

  // Высокие гранёные кристаллы со всех сторон (силуэт «короны»)
  drawCrystalSpike(s, 36, 94, -Math.PI / 2 - 0.36, 42, 7.5, [255, 206, 228], [234, 98, 152], [126, 30, 74], 1320);
  drawCrystalSpike(s, 48, 88, -Math.PI / 2 - 0.14, 54, 8.5, [255, 220, 238], [244, 116, 166], [136, 34, 80], 1321);
  drawCrystalSpike(s, 72, 58, -Math.PI / 2 + 0.04, 40, 8.0, [255, 228, 244], [246, 124, 174], [142, 38, 84], 1322);
  drawCrystalSpike(s, 96, 90, -Math.PI / 2 + 0.16, 52, 8.5, [255, 214, 234], [236, 102, 156], [128, 30, 76], 1323);
  drawCrystalSpike(s, 110, 96, -Math.PI / 2 + 0.42, 36, 6.8, [255, 198, 222], [224, 84, 140], [116, 26, 68], 1324);

  // Россыпь кристаллов у входа
  drawCrystalSpike(s, 62, 104, -Math.PI / 2 - 0.25, 18, 4.5, [255, 224, 240], [244, 114, 164], [138, 34, 80], 1330);
  drawCrystalSpike(s, 84, 105, -Math.PI / 2 + 0.35, 16, 4.2, [255, 224, 240], [244, 114, 164], [138, 34, 80], 1331);
  drawCrystalSpike(s, 74, 108, -Math.PI / 2 + 0.05, 13, 3.8, [255, 232, 246], [248, 128, 178], [144, 38, 84], 1332);

  return {
    canvas: s.commit(),
    w: 144,
    h: 128,
    anchorX: 72,
    anchorY: 102,
    flag: { x: 72, y: 20, scale: 0.88 },
    ambient: { type: 'crystals', x: 72, y: 66 },
  };
}

function bakeMercuryMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(72, 105, 56, 18, 0.42, 0.03);
  s.drawCobblePlaza(72, 104, 52, 15, 1401);

  // Каменный цоколь лаборатории алхимика
  s.drawMasonryBlock(32, 66, 80, 36, {
    seed: 1410, brickW: 11, brickH: 7,
    lightColor: [188, 198, 206], midColor: [112, 124, 136], shadowColor: [48, 56, 68], mossBottom: 0.25,
  });

  // Патинированный медный купол (абсолютно уникальный силуэт!)
  s.drawConicalRoof(72, 18, 66, 46, {
    seed: 1420,
    lightColor: [148, 224, 214],
    midColor: [64, 148, 146],
    shadowColor: [24, 64, 72],
    curved: true,
    tileMode: false,
  });
  // Латунный обруч под куполом и шпиль
  s.drawShadedPlate(28, 62, 88, 6, [246, 206, 114], [186, 138, 54], [96, 66, 24], 1425);
  s.drawShadedPlate(69, 10, 6, 12, [246, 216, 132], [188, 142, 58], [94, 64, 22], 1426);

  // Два светящихся стеклянных чана с жидкой ртутью по бокам
  for (const vx of [38, 92]) {
    s.drawShadedPlate(vx, 72, 14, 26, [232, 252, 255], [148, 222, 240], [56, 116, 138], 1430 + vx, 3);
    // Латунные ободы колб
    s.drawShadedPlate(vx - 1, 70, 16, 4, [246, 206, 114], [182, 134, 52], [92, 64, 22], 1435 + vx);
    s.drawShadedPlate(vx - 1, 95, 16, 4, [246, 206, 114], [182, 134, 52], [92, 64, 22], 1436 + vx);
    // Вертикальный стеклянный блик
    for (let y = 75; y <= 93; y++) s.blend(vx + 3, y, 255, 255, 255, 0.72);
  }

  // Арочный вход и медные трубы-змеевики
  s.drawShadedPlate(61, 74, 22, 28, [34, 42, 52], [16, 20, 28], [6, 8, 12], 1440, 6);
  s.drawShadedPlate(52, 68, 8, 4, [224, 152, 92], [166, 98, 52], [86, 46, 22], 1441);
  s.drawShadedPlate(84, 68, 8, 4, [224, 152, 92], [166, 98, 52], [86, 46, 22], 1442);

  // Каменная труба алхимической печи справа
  s.drawMasonryBlock(106, 36, 13, 62, {
    seed: 1450, brickW: 7, brickH: 6,
    lightColor: [168, 174, 184], midColor: [98, 104, 116], shadowColor: [44, 48, 58],
  });

  // Сверкающая лужа ртути спереди
  for (let y = 101; y <= 111; y++) {
    for (let x = 58; x <= 86; x++) {
      const d = Math.hypot((x - 72) / 14, (y - 106) / 5);
      if (d > 1) continue;
      const col = lerpRgb([112, 168, 188], [238, 254, 255], clamp01(0.9 - d * 0.7));
      s.blend(x, y, col[0], col[1], col[2], clamp01((1 - d) * 3.5));
    }
  }

  return {
    canvas: s.commit(),
    w: 144,
    h: 128,
    anchorX: 72,
    anchorY: 102,
    flag: { x: 72, y: 12, scale: 0.86 },
    ambient: { type: 'mercury', x: 112, y: 34 },
  };
}

function bakeGemsMineSprite() {
  const s = new PixelSurface(144, 128);
  s.addShadowEllipse(72, 104, 56, 19, 0.44, 0.03);

  // Покрытый изумрудным мхом скальный амфитеатр копей
  bakeRockMound(s, {
    darkC: [30, 44, 48],
    lightC: [116, 146, 136],
    capC: [64, 148, 98],
    capHeight: 0.28,
    seed: 1501,
  });

  // Изящная резная каменная арка с оправой из самоцветов
  s.drawMasonryBlock(46, 54, 52, 46, {
    seed: 1510, brickW: 10, brickH: 7,
    lightColor: [188, 200, 214], midColor: [108, 120, 142], shadowColor: [44, 52, 68], mossBottom: 0.35,
  });
  s.drawShadedPlate(56, 66, 32, 34, [24, 32, 54], [12, 16, 32], [4, 6, 14], 1515, 6);

  // Бирюзовый пруд самоцветов прямо перед копями
  for (let y = 96; y <= 114; y++) {
    for (let x = 32; x <= 112; x++) {
      const d = Math.hypot((x - 72) / 40, (y - 105) / 9);
      if (d > 1) continue;
      const n = (fbm2D(x * 0.2, y * 0.2, 1520, 2) - 0.5) * 0.25;
      const col = lerpRgb([34, 102, 138], [116, 224, 242], clamp01(0.75 - d * 0.45 + n));
      s.blend(x, y, col[0], col[1], col[2], clamp01((1 - d) * 4));
    }
  }

  // Многоцветные гранёные самоцветы: аметист, сапфир, изумруд, рубин!
  drawGemFacet(s, 72, 54, 9, 11, [224, 206, 255], [155, 126, 245], [76, 48, 148], 1530);
  drawGemFacet(s, 36, 78, 8, 10, [186, 240, 255], [78, 178, 246], [28, 76, 148], 1531);
  drawGemFacet(s, 108, 76, 8, 10, [196, 255, 220], [72, 214, 142], [24, 98, 62], 1532);
  drawGemFacet(s, 48, 96, 7, 8, [255, 200, 218], [228, 84, 132], [118, 28, 62], 1533);
  drawGemFacet(s, 96, 98, 7, 8, [224, 206, 255], [155, 126, 245], [76, 48, 148], 1534);
  drawGemFacet(s, 62, 104, 5.5, 6.5, [196, 255, 220], [72, 214, 142], [24, 98, 62], 1535);
  drawGemFacet(s, 84, 104, 5.5, 6.5, [186, 240, 255], [78, 178, 246], [28, 76, 148], 1536);

  // Зелёные кустики по бокам
  s.drawBush(24, 94, 9, 6, 1540, 'meadow');
  s.drawBush(120, 92, 9, 6, 1541, 'ivy');

  return {
    canvas: s.commit(),
    w: 144,
    h: 128,
    anchorX: 72,
    anchorY: 102,
    flag: { x: 72, y: 24, scale: 0.88 },
    ambient: { type: 'gems', x: 72, y: 74 },
  };
}

function bakeMineSprite() {
  return bakeGoldMineSprite();
}

function bakePortalSprite() {
  const s = new PixelSurface(144, 144);
  s.addShadowEllipse(78, 118, 48, 18, 0.44, 0.04);
  s.drawCobblePlaza(72, 118, 46, 17, 801);

  // Каменные ступени перед порталом
  s.drawMasonryBlock(34, 104, 76, 14, {
    seed: 811, brickW: 12, brickH: 7,
    lightColor: [188, 198, 212], midColor: [118, 128, 146], shadowColor: [48, 56, 74], mossBottom: 0.45,
  });

  // Массивная каменная рунная арка (оставляем внутренний овал прозрачным для живого вихря!)
  const cx = 72;
  const cy = 68;
  for (let y = 10; y <= 110; y++) {
    for (let x = 22; x <= 122; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const rxO = 44;
      const ryO = 52;
      const rxI = 25;
      const ryI = 35;
      const dO = Math.hypot(dx / rxO, dy / ryO);
      const dI = Math.hypot(dx / rxI, dy / ryI);
      if (dO > 1 || dI < 1 || y > 106) continue;
      if (y < cy && dO > 0.94 + (fbm2D(x * 0.2, y * 0.2, 822, 2) - 0.5) * 0.14) continue;

      const ang = Math.atan2(dy, dx);
      const joint = Math.abs(Math.sin(ang * 7.5)) < 0.1;
      const lum = clamp01(0.76 - (dx / rxO) * 0.36 - (dy / ryO) * 0.26 + (fbm2D(x * 0.2, y * 0.2, 833, 3) - 0.5) * 0.2);
      let col = lerpRgb([54, 64, 82], [198, 206, 216], lum);
      if (joint) col = col.map((v) => v * 0.56);

      // Светящиеся руны на границе арки
      const midR = Math.hypot(dx / 34.5, dy / 43.5);
      if (Math.abs(midR - 1) < 0.09 && Math.sin(ang * 14) > 0.35) {
        col = [110, 236, 255];
      }
      // Внутренний отсвет портала
      if (dI < 1.18) {
        const g = (1.18 - dI) / 0.18;
        col = lerpRgb(col, [94, 218, 255], g * 0.65);
      }
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  s.drawBush(28, 114, 11, 7, 845, 'ivy');
  s.drawBush(116, 113, 11, 7, 846, 'ivy');

  return { canvas: s.commit(), w: 144, h: 144, anchorX: 72, anchorY: 118, vortex: { x: 72, y: 68, rx: 24, ry: 34 } };
}

function bakeChestSprite() {
  const s = new PixelSurface(96, 96);
  s.addShadowEllipse(54, 70, 28, 11, 0.44, 0.05);

  // Нижний дубовый короб с фактурой досок
  s.drawShadedPlate(22, 46, 52, 24, [154, 102, 52], [108, 68, 32], [46, 28, 14], 901);
  // Золотая щель света под крышкой
  for (let x = 25; x <= 71; x++) {
    s.blend(x, 45, 255, 224, 102, 0.9);
    s.blend(x, 46, 255, 192, 64, 0.5);
  }
  // Выпуклая крышка сундука
  s.drawShadedPlate(20, 32, 56, 14, [176, 118, 62], [118, 76, 36], [52, 32, 16], 902, 6);

  // Окованные стальные полосы с заклёпками и бликами
  for (const bx of [24, 45, 66]) {
    s.drawShadedPlate(bx, 29, 6, 41, [196, 202, 212], [112, 116, 128], [46, 48, 58], 910 + bx);
    s.blend(bx + 2, 34, 244, 244, 252, 0.8);
    s.blend(bx + 2, 62, 232, 234, 242, 0.7);
  }
  // Золотой замок
  s.drawShadedPlate(43, 44, 10, 12, [255, 242, 148], [218, 168, 56], [106, 74, 20], 925, 1);
  s.blend(48, 49, 28, 22, 14, 1);
  s.blend(48, 51, 28, 22, 14, 1);

  return { canvas: s.commit(), w: 96, h: 96, anchorX: 48, anchorY: 70 };
}

function bakeGoldPileSprite() {
  const s = new PixelSurface(96, 96);
  s.addShadowEllipse(52, 68, 30, 12, 0.44, 0.04);

  // Базовая золотая насыпь
  for (let y = 38; y <= 70; y++) {
    const t = (y - 38) / 32;
    const hw = Math.pow(t, 0.65) * 28;
    for (let x = Math.floor(48 - hw); x <= Math.ceil(48 + hw); x++) {
      const nx = (x - 48) / Math.max(1, hw);
      const lum = clamp01(0.76 - nx * 0.42 - t * 0.25 + (hash2(x, y, 940) - 0.5) * 0.22);
      const col = lerpRgb([118, 76, 18], [250, 204, 72], lum);
      s.blend(x, y, col[0], col[1], col[2], 1);
    }
  }
  // 55 индивидуально затенённых блестящих монет поверх насыпи
  for (let i = 0; i < 55; i++) {
    const row = i / 55;
    const spread = Math.pow(row, 0.7) * 25;
    const cx = 48 + (hash2(i, 1, 951) - 0.5) * spread * 2;
    const cy = 41 + row * 25 + (hash2(i, 2, 951) - 0.5) * 4;
    const r = 3.2 + hash2(i, 3, 951) * 1.4;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.4);
        if (d > r) continue;
        const rim = d > r * 0.72;
        const hi = (x - cx) < -0.4 && (y - cy) < -0.3;
        const col = hi ? [255, 250, 198] : rim ? [146, 98, 22] : [242, 192, 62];
        s.blend(x, y, col[0], col[1], col[2], clamp01(r - d + 0.5));
      }
    }
  }
  return { canvas: s.commit(), w: 96, h: 96, anchorX: 48, anchorY: 68 };
}

// ---------- Кэш запечённых спрайтов и опциональный PNG-загрузчик ----------
const bakedSprites = new Map();
const externalOverrides = new Map();
let prebaked = false;
let optionalLoadStarted = false;

export function prebakeMapSprites() {
  if (prebaked || typeof document === 'undefined') return bakedSprites;
  prebaked = true;
  bakedSprites.set('castle_neutral', bakeCastleSprite(false));
  bakedSprites.set('castle_captured', bakeCastleSprite(true));
  bakedSprites.set('oak_0', bakeOakSprite(0));
  bakedSprites.set('oak_1', bakeOakSprite(1));
  bakedSprites.set('oak_2', bakeOakSprite(2));
  bakedSprites.set('pine_0', bakePineSprite(0));
  bakedSprites.set('pine_1', bakePineSprite(1));
  bakedSprites.set('mountain_0', bakeMountainSprite(0));
  bakedSprites.set('mountain_1', bakeMountainSprite(1));
  bakedSprites.set('mountain_2', bakeMountainSprite(2));
  bakedSprites.set('mountain_3', bakeMountainSprite(3));
  bakedSprites.set('dwelling', bakeDwellingSprite());
  bakedSprites.set('start', bakeStartCampSprite());
  bakedSprites.set('altar', bakeAltarSprite());
  bakedSprites.set('shrine', bakeShrineSprite());
  const goldMineSpr = bakeGoldMineSprite();
  bakedSprites.set('mine', goldMineSpr);
  bakedSprites.set('mine_gold', goldMineSpr);
  bakedSprites.set('mine_wood', bakeSawmillSprite());
  bakedSprites.set('mine_metal', bakeMetalMineSprite());
  bakedSprites.set('mine_sulfur', bakeSulfurMineSprite());
  bakedSprites.set('mine_crystals', bakeCrystalMineSprite());
  bakedSprites.set('mine_mercury', bakeMercuryMineSprite());
  bakedSprites.set('mine_gems', bakeGemsMineSprite());
  bakedSprites.set('portal', bakePortalSprite());
  bakedSprites.set('chest', bakeChestSprite());
  bakedSprites.set('gold_pile', bakeGoldPileSprite());
  return bakedSprites;
}

/** Удаление пурпурного хромакея #FF00FF и лёгкий despill по кромке спрайта */
function stripMagentaChromaKey(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = makeOffscreen(w, h);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const dist = Math.hypot(r - 255, g - 0, b - 255);
    if (r > 215 && b > 215 && g < 60 && dist < 85) {
      d[i + 3] = 0;
    } else if (r > 180 && b > 180 && g < 110 && Math.min(r, b) - g > 85) {
      // Мягкий деспилл полупрозрачной фиолетовой каймы
      const cap = Math.max(g, Math.round((r + b) * 0.32));
      d[i] = Math.min(r, cap);
      d[i + 2] = Math.min(b, cap);
      d[i + 3] = clampByte(d[i + 3] * 0.55);
    }
  }
  ctx.putImageData(id, 0, 0);
  return { canvas: c, w, h, anchorX: w * 0.5, anchorY: h * 0.8 };
}

/**
 * Опциональная загрузка пользовательских PNG/WEBP из assets/sprites/map/.
 * Использует /api/map-sprites, чтобы не генерировать 404 в консоли, когда папка пуста.
 */
export async function loadOptionalMapSprites() {
  if (optionalLoadStarted || typeof window === 'undefined' || typeof fetch !== 'function') return;
  optionalLoadStarted = true;
  try {
    const res = await fetch('/api/map-sprites', { cache: 'no-cache' });
    if (!res.ok) return;
    const data = await res.json();
    const files = Array.isArray(data?.files) ? data.files : [];
    for (const fileName of files) {
      if (typeof fileName !== 'string' || !/^[a-z0-9_.-]+\.(png|webp)$/i.test(fileName)) continue;
      const stem = fileName.replace(/\.(png|webp)$/i, '').toLowerCase();
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const cleaned = stripMagentaChromaKey(img);
        if (cleaned) {
          const baseMeta = bakedSprites.get(stem) || bakedSprites.get(stem === 'castle' ? 'castle_neutral' : stem);
          externalOverrides.set(stem, {
            ...cleaned,
            anchorX: baseMeta ? (cleaned.w * (baseMeta.anchorX / baseMeta.w)) : cleaned.anchorX,
            anchorY: baseMeta ? (cleaned.h * (baseMeta.anchorY / baseMeta.h)) : cleaned.anchorY,
            flags: baseMeta?.flags,
            flag: baseMeta?.flag,
            chimney: baseMeta?.chimney,
            fire: baseMeta?.fire,
            orb: baseMeta?.orb,
            vortex: baseMeta?.vortex,
          });
        }
      };
      img.src = `./assets/sprites/map/${encodeURIComponent(fileName)}`;
    }
  } catch {
    // Тихо работаем на процедурно запечённых спрайтах
  }
}

export function getMapSprite(key) {
  if (!prebaked) prebakeMapSprites();
  if (externalOverrides.has(key)) return externalOverrides.get(key);
  if (key === 'castle_neutral' && externalOverrides.has('castle')) return externalOverrides.get('castle');
  if (key === 'castle_captured' && externalOverrides.has('castle_captured')) return externalOverrides.get('castle_captured');
  if (key === 'castle_captured' && externalOverrides.has('castle')) return externalOverrides.get('castle');
  return bakedSprites.get(key) || null;
}

export function clearMapSpritesCache() {
  bakedSprites.clear();
  prebaked = false;
}
