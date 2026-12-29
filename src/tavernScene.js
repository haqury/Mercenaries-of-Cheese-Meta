/**
 * Живописная 2.5D сцена фэнтези-таверны в духе предрендеренных залов конца 90-х.
 * Отображает 16:9 фон с сохранением пропорций (cover), живой свет камина и люстр,
 * пылинки в воздухе, 6 интерактивных зон и героев игрока (макс. 7) вокруг стола.
 * Все герои рисуются строго через статичный UnitVisualAdapter.
 */

import { MAX_ACTIVE_SQUAD, MAX_TAVERN_SLOTS, getCreatureTemplate } from './logic/constants.js';
import { getHeroSpecSlots, resolveSelectedServantStacks, syncTavernSquadSlotOrder } from './state.js';
import { createUnitVisualAdapter } from './unitVisualAdapter.js';

const tavernAdapter = createUnitVisualAdapter('canvas2d');

export const TAVERN_BACKDROP_SRC = '/src/assets/images/tavern_interior_homm3_1797931389966.jpg';

let backdropImage = null;
let backdropLoaded = false;
let backdropFailed = false;

export function setTavernBackdropForTest(img) {
  backdropImage = img || null;
  backdropLoaded = Boolean(img && img.width > 0 && img.height > 0);
  backdropFailed = false;
}

function ensureBackdropImage() {
  if (backdropImage || backdropFailed || typeof Image === 'undefined') return;
  const img = new Image();
  img.onload = () => {
    backdropLoaded = true;
  };
  img.onerror = () => {
    backdropFailed = true;
  };
  img.src = TAVERN_BACKDROP_SRC;
  backdropImage = img;
}

// Нормализованные координаты зон на исходной 16:9 иллюстрации таверны
export const TAVERN_ZONES = [
  { id: 'board', label: 'Доска объявлений', hint: 'Турнир и тест-бой', x: 0.08, y: 0.25, w: 0.18, h: 0.30 },
  { id: 'counter', label: 'Стойка трактирщика', hint: 'Состав отряда и найм', x: 0.34, y: 0.28, w: 0.24, h: 0.27 },
  { id: 'merchant', label: 'Лавка торговца', hint: 'Оружие, броня, зелья', x: 0.77, y: 0.24, w: 0.22, h: 0.43 },
  { id: 'table', label: 'Тактический стол', hint: 'Начать вылазку', x: 0.38, y: 0.56, w: 0.34, h: 0.29 },
  { id: 'recruiter', label: 'Вербовщик существ', hint: 'Найм и статы существ', x: 0.01, y: 0.58, w: 0.36, h: 0.40 },
  { id: 'chest', label: 'Сундук таверны', hint: 'Склад и пост в замке', x: 0.79, y: 0.73, w: 0.19, h: 0.25 },
];

// 7 мест вокруг резного дубового тактического стола
export const HERO_SLOT_ANCHORS = [
  { x: 0.34, y: 0.65 },
  { x: 0.43, y: 0.56 },
  { x: 0.55, y: 0.55 },
  { x: 0.67, y: 0.56 },
  { x: 0.75, y: 0.66 },
  { x: 0.45, y: 0.87 },
  { x: 0.64, y: 0.87 },
];

// Более плотное примыкание к карте для выбранных в отряд героев
const SQUAD_TABLE_OFFSET = [
  { dx: 0.024, dy: 0.008 },
  { dx: 0.008, dy: 0.018 },
  { dx: 0, dy: 0.022 },
  { dx: -0.008, dy: 0.018 },
  { dx: -0.024, dy: 0.008 },
  { dx: 0.018, dy: -0.028 },
  { dx: -0.018, dy: -0.028 },
];

// Частицы тёплой пыли в свете люстр и очага
const DUST_MOTES = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 73) % 97) / 97,
  y: ((i * 41) % 89) / 89,
  r: 1.0 + (i % 3) * 0.65,
  sp: 0.008 + (i % 5) * 0.003,
  ph: i * 1.37,
}));

export function computeCoverTransform(imgW, imgH, viewW, viewH) {
  const safeImgW = Math.max(1, imgW || 16);
  const safeImgH = Math.max(1, imgH || 9);
  const scale = Math.max(viewW / safeImgW, viewH / safeImgH);
  const drawW = safeImgW * scale;
  const drawH = safeImgH * scale;
  const offsetX = (viewW - drawW) / 2;
  const offsetY = (viewH - drawH) / 2;
  return { offsetX, offsetY, drawW, drawH, scale };
}

function getActiveTransform(width, height) {
  if (backdropLoaded && backdropImage) {
    return computeCoverTransform(backdropImage.width, backdropImage.height, width, height);
  }
  return { offsetX: 0, offsetY: 0, drawW: width, drawH: height, scale: 1 };
}

function mapRect(normRect, tf) {
  return {
    rx: Math.round(tf.offsetX + normRect.x * tf.drawW),
    ry: Math.round(tf.offsetY + normRect.y * tf.drawH),
    rw: Math.round(normRect.w * tf.drawW),
    rh: Math.round(normRect.h * tf.drawH),
  };
}

function mapPoint(nx, ny, tf) {
  return {
    x: tf.offsetX + nx * tf.drawW,
    y: tf.offsetY + ny * tf.drawH,
  };
}

export function getZoneRects(width, height) {
  const tf = getActiveTransform(width, height);
  return TAVERN_ZONES.map((z) => ({
    ...z,
    ...mapRect(z, tf),
  }));
}

export function getChairPlacement(slotIndex, width, height) {
  const tf = getActiveTransform(width, height);
  const safeIdx = Math.min(HERO_SLOT_ANCHORS.length - 1, Math.max(0, slotIndex));
  const anchor = HERO_SLOT_ANCHORS[safeIdx];
  const pt = mapPoint(anchor.x, anchor.y, tf);
  const drawSize = Math.max(58, Math.min(92, Math.min(width, height) * 0.145));
  return {
    slotIndex: safeIdx,
    x: pt.x,
    footY: pt.y,
    drawSize,
    hitBox: {
      x: pt.x - drawSize * 0.34,
      y: pt.y - drawSize * 0.52,
      w: drawSize * 0.68,
      h: drawSize * 0.68,
    },
  };
}

/**
 * Возвращает массив ровно из MAX_ACTIVE_SQUAD ячеек (запись или null), сохраняя позиции из save.squadSlotOrder.
 */
export function getTavernSquadSlots(save) {
  const empty = Array(MAX_ACTIVE_SQUAD).fill(null);
  if (!save) return empty;
  const order = syncTavernSquadSlotOrder(save);
  const activeIds = save.activeHeroIds || [];
  const activeHeroes = (save.heroes || []).filter((h) => activeIds.includes(h.id));
  const heroById = new Map(activeHeroes.map((h) => [h.id, h]));

  const stacks = resolveSelectedServantStacks(activeHeroes, save.creatureReserve, save.activeServants);
  const specSlots = getHeroSpecSlots(activeHeroes);
  const servantByType = new Map();
  for (const st of stacks) {
    const tpl = getCreatureTemplate(st.typeId);
    if (!tpl) continue;
    const specMult = 1 + (st.specRank || 0) * 0.1;
    const unitHp = Math.round(tpl.hp * specMult);
    servantByType.set(st.typeId, {
      kind: 'servant',
      id: st.typeId,
      typeId: st.typeId,
      count: st.count,
      specRank: st.specRank || 0,
      specCap: specSlots.byType[st.typeId] || 0,
      owned: save.creatureReserve?.[st.typeId] || 0,
      tpl,
      unit: {
        id: `tav_sup_${st.typeId}`,
        supportTypeId: st.typeId,
        enemyTypeId: tpl.enemyTypeId || null,
        unitKind: 'support',
        role: 'support',
        team: 'ally',
        name: tpl.name,
        color: tpl.color,
        unitHp,
        stackCount: st.count,
        hp: unitHp * st.count,
        maxHp: unitHp * st.count,
        atk: Math.round(tpl.atk * specMult),
        def: Math.round(tpl.def * specMult),
        spd: tpl.spd,
        range: tpl.range || 1,
        moveRange: tpl.moveRange || 3,
      },
      isActive: true,
      isPosted: false,
    });
  }

  return order.map((key, slotIdx) => {
    if (!key) return null;
    if (key.startsWith('hero:')) {
      const hero = heroById.get(key.slice(5));
      if (!hero) return null;
      return {
        kind: 'hero',
        id: hero.id,
        hero,
        slotIdx,
        isActive: true,
        isPosted: Boolean(hero.postedInCastle),
      };
    }
    if (key.startsWith('support:')) {
      const entry = servantByType.get(key.slice(8));
      if (!entry) return null;
      return { ...entry, slotIdx };
    }
    return null;
  });
}

/**
 * Формирует упорядоченный список всех юнитов, которые сейчас находятся в активном отряде (герои + стеки существ, до 7).
 */
export function buildTavernSquadUnits(save) {
  return getTavernSquadSlots(save).filter(Boolean);
}

export function getHeroPlacement(entryOrHero, index, activeIds, width, height) {
  const tf = getActiveTransform(width, height);
  const safeIdx = Math.min(HERO_SLOT_ANCHORS.length - 1, Math.max(0, index));
  const anchor = HERO_SLOT_ANCHORS[safeIdx];
  const isWrapped = Boolean(entryOrHero && (entryOrHero.kind === 'hero' || entryOrHero.kind === 'servant'));
  const kind = isWrapped ? entryOrHero.kind : 'hero';
  const hero = kind === 'hero' ? (isWrapped ? entryOrHero.hero : entryOrHero) : null;
  const isActive = isWrapped ? Boolean(entryOrHero.isActive) : Boolean(activeIds?.includes(hero?.id));
  const off = isActive ? SQUAD_TABLE_OFFSET[safeIdx] : { dx: 0, dy: 0 };
  const pt = mapPoint(anchor.x + off.dx, anchor.y + off.dy, tf);
  const baseSize = Math.max(60, Math.min(96, Math.min(width, height) * 0.15));
  const drawSize = baseSize;
  const spriteTopHeight = drawSize * 1.12;
  return {
    kind,
    id: isWrapped ? entryOrHero.id : hero?.id,
    hero,
    entry: isWrapped ? entryOrHero : null,
    index: safeIdx,
    isActive,
    isPosted: kind === 'hero' ? Boolean(hero?.postedInCastle) : false,
    x: pt.x,
    footY: pt.y,
    topY: pt.y - spriteTopHeight,
    drawSize,
    facing: anchor.x > 0.56 ? -1 : 1,
    hitBox: {
      x: pt.x - drawSize * 0.36,
      y: pt.y - spriteTopHeight,
      w: drawSize * 0.72,
      h: spriteTopHeight + 6,
    },
  };
}

export function hitTestTavernScene(px, py, width, height, entriesOrHeroes = [], activeIds = [], tavernSlots = MAX_TAVERN_SLOTS) {
  const usedCount = Math.min(MAX_TAVERN_SLOTS, entriesOrHeroes.length);

  // 1) Сначала юниты в таверне (спереди назад)
  const placements = entriesOrHeroes
    .slice(0, MAX_TAVERN_SLOTS)
    .map((h, i) => getHeroPlacement(h, i, activeIds, width, height))
    .sort((a, b) => b.footY - a.footY);

  for (const p of placements) {
    const hb = p.hitBox;
    if (px >= hb.x && px <= hb.x + hb.w && py >= hb.y && py <= hb.y + hb.h) {
      return { kind: p.kind, id: p.id, placement: p };
    }
  }

  // 2) Затем пустые кликабельные стулья (пока есть место в отряде или в резерве таверны)
  const hasAnyRoom = usedCount < MAX_ACTIVE_SQUAD || tavernSlots > 0;
  for (let i = usedCount; i < MAX_TAVERN_SLOTS; i++) {
    const ch = getChairPlacement(i, width, height);
    const hb = ch.hitBox;
    if (px >= hb.x && px <= hb.x + hb.w && py >= hb.y && py <= hb.y + hb.h) {
      return {
        kind: 'chair',
        slotIndex: i,
        locked: !hasAnyRoom,
        placement: ch,
      };
    }
  }

  // 3) Затем 6 интерактивных зон (стол проверяется первым)
  const zones = getZoneRects(width, height);
  const tableZone = zones.find((z) => z.id === 'table');
  if (
    tableZone &&
    px >= tableZone.rx &&
    px <= tableZone.rx + tableZone.rw &&
    py >= tableZone.ry &&
    py <= tableZone.ry + tableZone.rh
  ) {
    return { kind: 'zone', id: 'table', zone: tableZone };
  }
  for (const z of zones) {
    if (z.id === 'table') continue;
    if (px >= z.rx && px <= z.rx + z.rw && py >= z.ry && py <= z.ry + z.rh) {
      return { kind: 'zone', id: z.id, zone: z };
    }
  }
  return null;
}

function drawChair(ctx, x, y, scale = 1, { hovered = false, locked = false } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (hovered) {
    ctx.strokeStyle = locked ? 'rgba(205, 165, 110, 0.85)' : '#f2ca6b';
    ctx.fillStyle = locked ? 'rgba(48, 36, 22, 0.25)' : 'rgba(242, 202, 107, 0.18)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 6, 24, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.globalAlpha = locked ? 0.56 : 0.94;

  // Ground shadow
  ctx.fillStyle = 'rgba(10, 8, 5, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 7, 19, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.fillStyle = '#331f12';
  ctx.fillRect(-13, -4, 4, 14);
  ctx.fillRect(9, -4, 4, 14);

  // Seat
  ctx.fillStyle = locked ? '#4a3526' : '#6c4529';
  ctx.strokeStyle = hovered ? '#f2ca6b' : '#26150b';
  ctx.lineWidth = hovered ? 1.8 : 1.4;
  ctx.beginPath();
  ctx.roundRect(-16, -9, 32, 10, 3);
  ctx.fill();
  ctx.stroke();

  // Backrest
  ctx.fillStyle = locked ? '#3e2c20' : '#5a3820';
  ctx.beginPath();
  ctx.roundRect(-14, -30, 28, 19, 4);
  ctx.fill();
  ctx.stroke();

  // Subtle brass bevel / lock or plus sign
  ctx.fillStyle = locked ? 'rgba(218, 192, 142, 0.65)' : 'rgba(242, 202, 107, 0.88)';
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(locked ? '🔒' : '+', 0, -20);

  ctx.restore();

  if (hovered) {
    ctx.save();
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    const label = locked ? 'Открыть место у стойки' : 'Нанять героя';
    const tw = ctx.measureText(label).width + 14;
    const th = 20;
    const bx = Math.round(x - tw / 2);
    const by = Math.round(y - 54 * scale);
    ctx.fillStyle = 'rgba(28, 19, 11, 0.94)';
    ctx.strokeStyle = locked ? 'rgba(205, 165, 110, 0.7)' : 'rgba(242, 202, 107, 0.95)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff3cf';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + tw / 2, by + th / 2 + 0.5);
    ctx.restore();
  }
}

function drawZoneLabel(ctx, z, hovered, badgeText, viewWidth) {
  const cx = z.rx + z.rw / 2;
  const ly = z.id === 'table' ? z.ry + z.rh + 12 : Math.max(18, z.ry - 6);

  ctx.save();
  ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
  const text = badgeText ? `${z.label} · ${badgeText}` : z.label;
  const tw = ctx.measureText(text).width + 16;
  const th = 22;
  const bx = Math.max(8, Math.min(viewWidth - tw - 8, cx - tw / 2));
  const by = Math.max(8, ly - th / 2);

  ctx.fillStyle = hovered ? 'rgba(46, 30, 14, 0.95)' : 'rgba(24, 16, 10, 0.82)';
  ctx.strokeStyle = hovered ? 'rgba(242, 202, 107, 0.98)' : 'rgba(212, 174, 102, 0.45)';
  ctx.lineWidth = hovered ? 1.8 : 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw, th, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = hovered ? '#fff3cf' : '#e8dcc0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + tw / 2, by + th / 2 + 0.5);
  ctx.restore();
}

function drawZoneHoverFrame(ctx, z, hovered, save, viewWidth) {
  const squadEntries = buildTavernSquadUnits(save);
  const activeCount = squadEntries.length;
  const reserveCount = (save?.heroes || []).filter((h) => !save?.activeHeroIds?.includes(h.id)).length;
  const badgeText =
    z.id === 'board' && save?.tournament?.registered
      ? 'Турнир ✓'
      : z.id === 'counter'
        ? `Отряд ${activeCount}/${MAX_ACTIVE_SQUAD} · Резерв ${reserveCount}/${save?.tavernSlots || 7}`
        : z.id === 'recruiter'
          ? `Существа: ${Object.values(save?.creatureReserve || {}).reduce((a, b) => a + Number(b || 0), 0)}`
          : z.id === 'chest'
            ? `${save?.inventory?.length || 0} предм.`
            : z.id === 'table'
              ? `Отряд: ${activeCount}/${MAX_ACTIVE_SQUAD}`
              : null;

  if (hovered) {
    ctx.save();
    ctx.fillStyle = 'rgba(242, 202, 107, 0.11)';
    ctx.strokeStyle = 'rgba(246, 208, 114, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = 'rgba(242, 186, 72, 0.65)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.roundRect(z.rx + 2, z.ry + 2, Math.max(8, z.rw - 4), Math.max(8, z.rh - 4), 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawZoneLabel(ctx, z, hovered, badgeText, viewWidth);
}

function drawAtmosphericLighting(ctx, tf, t) {
  const flicker = 0.9 + Math.sin(t * 6.8) * 0.06 + Math.cos(t * 11.2) * 0.04;

  // Очаг / камин справа за стойкой (0.65, 0.44)
  const hearth = mapPoint(0.65, 0.44, tf);
  const hr = Math.max(120, tf.drawW * 0.24);
  const fireGrad = ctx.createRadialGradient(hearth.x, hearth.y, 10, hearth.x, hearth.y, hr);
  fireGrad.addColorStop(0, `rgba(255, 168, 72, ${0.26 * flicker})`);
  fireGrad.addColorStop(0.45, `rgba(218, 96, 28, ${0.1 * flicker})`);
  fireGrad.addColorStop(1, 'rgba(218, 96, 28, 0)');
  ctx.fillStyle = fireGrad;
  ctx.beginPath();
  ctx.arc(hearth.x, hearth.y, hr, 0, Math.PI * 2);
  ctx.fill();

  // Две кованые люстры (0.32, 0.16) и (0.70, 0.22)
  for (const [cx, cy, ph] of [[0.32, 0.16, 0], [0.7, 0.22, 1.9]]) {
    const p = mapPoint(cx, cy, tf);
    const pulse = 0.94 + Math.sin(t * 3.1 + ph) * 0.06;
    const rad = Math.max(90, tf.drawW * 0.18);
    const g = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, rad);
    g.addColorStop(0, `rgba(255, 220, 140, ${0.22 * pulse})`);
    g.addColorStop(0.5, `rgba(232, 168, 68, ${0.08 * pulse})`);
    g.addColorStop(1, 'rgba(232, 168, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Тёплые пылинки в воздухе
  ctx.fillStyle = 'rgba(255, 224, 152, 0.42)';
  for (const d of DUST_MOTES) {
    const mx = ((d.x + t * d.sp * 0.45) % 1) * tf.drawW + tf.offsetX;
    const my = ((d.y - t * d.sp + 10) % 1) * tf.drawH + tf.offsetY;
    const alpha = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.8 + d.ph));
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(mx, my, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawProceduralFallbackBackdrop(ctx, w, h, zones, hoverZoneId, save) {
  const wallG = ctx.createLinearGradient(0, 0, 0, h * 0.42);
  wallG.addColorStop(0, '#1e1610');
  wallG.addColorStop(1, '#312318');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, w, h * 0.42);

  const floorG = ctx.createLinearGradient(0, h * 0.42, 0, h);
  floorG.addColorStop(0, '#442c1a');
  floorG.addColorStop(1, '#26170e');
  ctx.fillStyle = floorG;
  ctx.fillRect(0, h * 0.42, w, h * 0.58);

  // Простая отрисовка зон для фолбека до загрузки картинки
  for (const z of zones) {
    const hovered = hoverZoneId === z.id;
    ctx.fillStyle = z.id === 'table' ? '#5e3920' : '#3a2618';
    ctx.strokeStyle = hovered ? '#f2ca6b' : '#24150c';
    ctx.lineWidth = hovered ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.roundRect(z.rx, z.ry, z.rw, z.rh, z.id === 'table' ? 16 : 6);
    ctx.fill();
    ctx.stroke();
    drawZoneHoverFrame(ctx, z, hovered, save, w);
  }
}

export function renderTavernScene(ctx, width, height, state) {
  const { save, hoverHit = null, timeSec = 0, hero3dActiveIds = null, hero3dDescriptors = null } = state;
  ensureBackdropImage();

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const tf = getActiveTransform(width, height);
  const zones = getZoneRects(width, height);
  const hoverZoneId = hoverHit?.kind === 'zone' ? hoverHit.id : null;
  const hoverHeroId = hoverHit?.kind === 'hero' ? hoverHit.id : null;
  const hoverChairIdx = hoverHit?.kind === 'chair' ? hoverHit.slotIndex : -1;

  if (backdropLoaded && backdropImage) {
    ctx.drawImage(backdropImage, tf.offsetX, tf.offsetY, tf.drawW, tf.drawH);
    drawAtmosphericLighting(ctx, tf, timeSec);
    for (const z of zones) {
      drawZoneHoverFrame(ctx, z, hoverZoneId === z.id, save, width);
    }
  } else {
    drawProceduralFallbackBackdrop(ctx, width, height, zones, hoverZoneId, save);
    drawAtmosphericLighting(ctx, tf, timeSec);
  }

  const activeIds = save?.activeHeroIds || [];
  const tavernSlots = save?.tavernSlots || 4;
  const squadEntries = buildTavernSquadUnits(save);
  const hoverUnitKey =
    hoverHit?.kind === 'hero' || hoverHit?.kind === 'servant' ? `${hoverHit.kind}:${hoverHit.id}` : null;
  const chairScale = Math.max(0.76, Math.min(1.08, Math.min(width, height) / 720));

  // Пустые места вокруг стола (открыты, пока есть место в отряде или резерве)
  const reserveCount = (save?.heroes || []).filter((h) => !activeIds.includes(h.id)).length;
  const canHireMore = squadEntries.length < MAX_ACTIVE_SQUAD || reserveCount < tavernSlots;
  for (let i = squadEntries.length; i < MAX_TAVERN_SLOTS; i++) {
    const ch = getChairPlacement(i, width, height);
    drawChair(ctx, ch.x, ch.footY, chairScale, {
      hovered: hoverChairIdx === i,
      locked: !canHireMore,
    });
  }

  // Все юниты отряда (герои и существа, сортировка по Y для правильного перекрытия), строго через UnitVisualAdapter
  const placements = squadEntries
    .map((entry, i) => getHeroPlacement(entry, i, activeIds, width, height))
    .sort((a, b) => a.footY - b.footY);

  for (const p of placements) {
    const isHover = hoverUnitKey === `${p.kind}:${p.id}`;
    const renderUnit = p.kind === 'servant' ? p.entry.unit : p.hero;

    // Контактная тень и кольцо под активным юнитом
    ctx.save();
    ctx.fillStyle = 'rgba(10, 7, 4, 0.45)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.footY + 3, p.drawSize * 0.28, p.drawSize * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    if (p.isActive || isHover) {
      ctx.strokeStyle = p.kind === 'servant' ? (p.entry.tpl?.color || '#75c48c') : '#f2ca6b';
      ctx.fillStyle = p.kind === 'servant' ? 'rgba(117, 196, 140, 0.16)' : 'rgba(242, 202, 107, 0.16)';
      ctx.lineWidth = isHover ? 2.8 : 2.3;
      ctx.beginPath();
      ctx.ellipse(p.x, p.footY + 2, p.drawSize * 0.34, p.drawSize * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    const use3D = p.kind === 'hero' && Boolean(p.hero?.use3DModel);
    if (use3D && Array.isArray(hero3dDescriptors)) {
      hero3dDescriptors.push({
        id: p.hero.id,
        hero: p.hero,
        x: p.x,
        footY: p.footY,
        facing: p.facing,
        drawSize: p.drawSize * 1.04,
        animState: 'idle',
        alpha: p.isPosted ? 0.65 : 1,
      });
    }

    if (use3D && hero3dActiveIds instanceof Set && hero3dActiveIds.has(p.hero.id)) {
      continue;
    }

    tavernAdapter.syncEquipment(renderUnit);
    tavernAdapter.setPosition(renderUnit.id, p.x, p.footY, { facing: p.facing, drawSize: p.drawSize });
    tavernAdapter.render(ctx, renderUnit, {
      x: p.x,
      y: p.footY,
      facing: p.facing,
      drawSize: p.drawSize,
      alpha: p.isPosted ? 0.65 : 1,
    });
  }

  // Мягкая тёплая виньетка по краям зала
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.28,
    width * 0.5,
    height * 0.5,
    width * 0.68
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(10, 7, 4, 0.36)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return { zones, placements };
}
