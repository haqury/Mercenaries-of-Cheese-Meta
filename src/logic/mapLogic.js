import {
  BASE_MOVE_POINTS,
  EXPEDITION_RESOURCE_KEYS,
  INFIRMARY_LEVELS,
  MAGE_GUILD_LEVELS,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  MAX_SUPPORT_UNITS,
  OBJECT_TYPES,
  RESOURCE_META,
  ROAD_MOVE_COST,
  TOWN_HALL_LEVELS,
  getCastleDwellingsDef,
  getCastleFortificationSpec,
  getCreatureTemplate,
} from './constants.js';
import { getCalendarDate, getTileMoveCost, isPassable, revealTilesAround } from './mapGen.js';
import { applyHeroXp, getHeroCurrentHp, getHeroCurrentMp, getHeroTotalStats, xpToNextLevel } from './formulas.js';
import { getHeroGlobalSkillBonuses, getSquadGlobalBonuses } from '../perks.js';
import { makeId } from './rng.js';

// 8-направленное движение как в Heroes of Might and Magic III (включая диагонали ×1.41)
const DIRS_8 = [
  { dx: 1, dy: 0, mult: 1 },
  { dx: -1, dy: 0, mult: 1 },
  { dx: 0, dy: 1, mult: 1 },
  { dx: 0, dy: -1, mult: 1 },
  { dx: 1, dy: 1, mult: 1.41 },
  { dx: -1, dy: 1, mult: 1.41 },
  { dx: 1, dy: -1, mult: 1.41 },
  { dx: -1, dy: -1, mult: 1.41 },
];

export function inMapBounds(x, y, expedition = null) {
  const cols = expedition?.cols || 72;
  const rows = expedition?.rows || 72;
  return x >= 0 && y >= 0 && x < cols && y < rows;
}

export function getActiveSquad(expedition) {
  if (!expedition) return null;
  if (!Array.isArray(expedition.squads)) {
    const hasLegacy = (expedition.heroes?.length || 0) > 0 || (expedition.supportUnits?.length || 0) > 0;
    if (!hasLegacy) {
      expedition.squads = [];
      expedition.activeSquadId = null;
      return null;
    }
    const sq = {
      id: makeId('sq'),
      name: expedition.heroes?.[0]?.name || 'Отряд',
      x: expedition.heroPos?.x ?? 0,
      y: expedition.heroPos?.y ?? 0,
      movePoints: expedition.movePoints ?? BASE_MOVE_POINTS,
      maxMovePoints: expedition.maxMovePoints ?? BASE_MOVE_POINTS,
      heroes: expedition.heroes || [],
      supportUnits: expedition.supportUnits || [],
      queuedPath: null,
    };
    expedition.squads = [sq];
    expedition.activeSquadId = sq.id;
  }
  if (expedition.squads.length === 0) {
    expedition.activeSquadId = null;
    return null;
  }
  let active = expedition.squads.find((s) => s.id === expedition.activeSquadId);
  if (!active) {
    active = expedition.squads[0];
    expedition.activeSquadId = active.id;
  }
  return active;
}

export function syncActiveSquadMirror(expedition) {
  const sq = getActiveSquad(expedition);
  if (!sq) {
    if (expedition) {
      expedition.heroes = [];
      expedition.supportUnits = [];
      expedition.movePoints = 0;
      expedition.maxMovePoints = 0;
      expedition.maxSupportUnits = MAX_EXPEDITION_UNITS;
    }
    return null;
  }
  expedition.heroes = sq.heroes;
  expedition.supportUnits = sq.supportUnits;
  expedition.heroPos = { x: sq.x, y: sq.y };
  expedition.movePoints = sq.movePoints;
  expedition.maxMovePoints = sq.maxMovePoints;
  expedition.maxSupportUnits = Math.max(sq.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - sq.heroes.length));
  return sq;
}

export function pruneEmptySquads(expedition) {
  if (!expedition || !Array.isArray(expedition.squads)) return 0;
  const before = expedition.squads.length;
  expedition.squads = expedition.squads.filter(
    (s) => s && ((s.heroes?.length || 0) > 0 || (s.supportUnits?.length || 0) > 0)
  );
  if (
    expedition.activeSquadId &&
    !expedition.squads.some((s) => s.id === expedition.activeSquadId)
  ) {
    expedition.activeSquadId = expedition.squads[0]?.id || null;
  }
  syncActiveSquadMirror(expedition);
  return before - expedition.squads.length;
}

export function getSquadAt(expedition, x, y, ignoreSquadId = null) {
  if (!expedition || !Array.isArray(expedition.squads)) return null;
  return expedition.squads.find((s) => s.id !== ignoreSquadId && s.x === x && s.y === y) || null;
}

export function getAllExpeditionHeroes(expedition) {
  const heroes = [];
  const seen = new Set();
  for (const sq of expedition?.squads || []) {
    for (const h of sq.heroes || []) {
      if (h && !seen.has(h.id)) {
        seen.add(h.id);
        heroes.push(h);
      }
    }
  }
  for (const { hero } of getGarrisonedHeroes(expedition)) {
    if (hero && !seen.has(hero.id)) {
      seen.add(hero.id);
      heroes.push(hero);
    }
  }
  return heroes;
}

export function selectSquad(expedition, squadId) {
  if (!expedition || !Array.isArray(expedition.squads)) return null;
  const target = expedition.squads.find((s) => s.id === squadId);
  if (!target) return null;
  if (expedition.hotseat && expedition.hotseatTurn && (target.owner || 'p1') !== expedition.hotseatTurn) {
    return null;
  }
  expedition.activeSquadId = target.id;
  expedition.selectedTile = { x: target.x, y: target.y };
  return syncActiveSquadMirror(expedition);
}

function makeSlotKey(kind, id) {
  return `${kind}:${id}`;
}

export function syncSquadSlotOrder(squad) {
  if (!squad) return Array(MAX_EXPEDITION_UNITS).fill(null);
  const heroes = Array.isArray(squad.heroes) ? squad.heroes : [];
  const supports = Array.isArray(squad.supportUnits) ? squad.supportUnits : [];
  const usedSupIds = new Set();
  for (let i = 0; i < supports.length; i++) {
    const s = supports[i];
    if (!s) continue;
    if (!s.id || usedSupIds.has(s.id)) {
      let idx = i;
      let candidate = `sup_${s.typeId || 'unit'}_${idx}`;
      while (usedSupIds.has(candidate)) {
        idx += 1;
        candidate = `sup_${s.typeId || 'unit'}_${idx}`;
      }
      s.id = candidate;
    }
    usedSupIds.add(s.id);
  }
  const validKeys = new Set();
  for (const h of heroes) if (h?.id) validKeys.add(makeSlotKey('hero', h.id));
  for (const s of supports) if (s?.id) validKeys.add(makeSlotKey('support', s.id));

  const next = Array(MAX_EXPEDITION_UNITS).fill(null);
  const placed = new Set();

  if (Array.isArray(squad.slotOrder)) {
    for (let i = 0; i < MAX_EXPEDITION_UNITS; i++) {
      const k = squad.slotOrder[i];
      if (typeof k === 'string' && validKeys.has(k) && !placed.has(k)) {
        next[i] = k;
        placed.add(k);
      }
    }
  }

  const placeInFirstFree = (k) => {
    if (placed.has(k)) return;
    const freeIdx = next.findIndex((v) => v === null);
    if (freeIdx !== -1) {
      next[freeIdx] = k;
      placed.add(k);
    }
  };

  for (const h of heroes) if (h?.id) placeInFirstFree(makeSlotKey('hero', h.id));
  for (const s of supports) if (s?.id) placeInFirstFree(makeSlotKey('support', s.id));

  squad.slotOrder = next;
  return next;
}

export function getSquadSlots(squad) {
  if (!squad) return Array(MAX_EXPEDITION_UNITS).fill(null);
  const order = syncSquadSlotOrder(squad);
  const heroMap = new Map((squad.heroes || []).map((h) => [h.id, h]));
  const supMap = new Map((squad.supportUnits || []).map((s) => [s.id, s]));
  return order.map((key) => {
    if (!key) return null;
    if (key.startsWith('hero:')) {
      const id = key.slice(5);
      const data = heroMap.get(id);
      return data ? { kind: 'hero', id, data } : null;
    }
    if (key.startsWith('support:')) {
      const id = key.slice(8);
      const data = supMap.get(id);
      return data ? { kind: 'support', id, data } : null;
    }
    return null;
  });
}

export function moveSquadSlot(squad, fromIdx, toIdx) {
  if (!squad) return { ok: false, reason: 'Отряд не найден.' };
  const f = Number(fromIdx);
  const t = Number(toIdx);
  if (!Number.isInteger(f) || !Number.isInteger(t) || f < 0 || t < 0 || f >= MAX_EXPEDITION_UNITS || t >= MAX_EXPEDITION_UNITS) {
    return { ok: false, reason: 'Неверный номер ячейки.' };
  }
  if (f === t) return { ok: true, swapped: false };
  const order = syncSquadSlotOrder(squad);
  if (!order[f]) return { ok: false, reason: 'Ячейка пуста.' };

  const tmp = order[t];
  order[t] = order[f];
  order[f] = tmp;

  // Синхронизируем порядок героев и существ, чтобы первый герой в слотах становился лидером отряда на карте
  const heroById = new Map((squad.heroes || []).map((h) => [h.id, h]));
  const supById = new Map((squad.supportUnits || []).map((s) => [s.id, s]));
  const reorderedHeroes = [];
  const reorderedSups = [];
  for (const k of order) {
    if (!k) continue;
    if (k.startsWith('hero:')) {
      const h = heroById.get(k.slice(5));
      if (h) reorderedHeroes.push(h);
    } else if (k.startsWith('support:')) {
      const s = supById.get(k.slice(8));
      if (s) reorderedSups.push(s);
    }
  }
  for (const h of squad.heroes || []) if (!reorderedHeroes.includes(h)) reorderedHeroes.push(h);
  for (const s of squad.supportUnits || []) if (!reorderedSups.includes(s)) reorderedSups.push(s);
  squad.heroes = reorderedHeroes;
  squad.supportUnits = reorderedSups;
  if (squad.heroes[0]?.name) squad.name = squad.heroes[0].name;

  return { ok: true, swapped: true };
}

export function isValidSplitTile(expedition, sourceSquad, x, y, maxDist = 2) {
  if (!expedition || !sourceSquad) return false;
  if (x === sourceSquad.x && y === sourceSquad.y) return false;
  const dist = Math.max(Math.abs(x - sourceSquad.x), Math.abs(y - sourceSquad.y));
  if (dist > maxDist) return false;
  if (!inMapBounds(x, y, expedition)) return false;
  const tile = expedition.tiles[y][x];
  if (!isPassable(tile)) return false;
  if (getSquadAt(expedition, x, y)) return false;
  const obj = tile.object;
  if (
    obj &&
    ((obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) ||
      obj.type === OBJECT_TYPES.CASTLE ||
      obj.type === OBJECT_TYPES.MINE)
  ) {
    return false;
  }
  return true;
}

export function getValidSplitTiles(expedition, sourceSquad, radius = 1) {
  const result = [];
  if (!expedition || !sourceSquad) return result;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = sourceSquad.x + dx;
      const ny = sourceSquad.y + dy;
      if (isValidSplitTile(expedition, sourceSquad, nx, ny, radius)) {
        result.push({ x: nx, y: ny });
      }
    }
  }
  return result;
}

export function transferUnitBetweenSquads(expedition, sourceSquadId, targetSquadId, kind, unitId) {
  const source = expedition?.squads?.find((s) => s.id === sourceSquadId);
  const target = expedition?.squads?.find((s) => s.id === targetSquadId);
  if (!source || !target || source.id === target.id) {
    return { ok: false, reason: 'Невозможно передать юнита.' };
  }
  const dist = Math.max(Math.abs(target.x - source.x), Math.abs(target.y - source.y));
  if (dist > 2) return { ok: false, reason: 'Отряды слишком далеко друг от друга.' };

  if (kind === 'hero') {
    if (source.heroes.length <= 1) return { ok: false, reason: 'В отряде должен остаться минимум 1 герой.' };
    if (target.heroes.length + target.supportUnits.length >= MAX_EXPEDITION_UNITS) {
      return { ok: false, reason: `В отряде «${target.name}» нет свободных ячеек.` };
    }
    const idx = source.heroes.findIndex((h) => h.id === unitId);
    if (idx === -1) return { ok: false, reason: 'Герой не найден.' };
    const [hero] = source.heroes.splice(idx, 1);
    target.heroes.push(hero);
    source.name = source.heroes[0]?.name || source.name;
    target.name = target.heroes[0]?.name || target.name;
    syncSquadSlotOrder(source);
    syncSquadSlotOrder(target);
    syncActiveSquadMirror(expedition);
    expedition.log.unshift(`${hero.name} перешёл в отряд «${target.name}».`);
    return { ok: true, kind: 'hero', unit: hero, target };
  }

  if (kind === 'support') {
    const idx = source.supportUnits.findIndex((u) => u.id === unitId);
    if (idx === -1) return { ok: false, reason: 'Стек существ не найден.' };
    const sup = source.supportUnits[idx];
    const existing = target.supportUnits.find((u) => u.typeId === sup.typeId);
    if (!existing && target.heroes.length + target.supportUnits.length >= MAX_EXPEDITION_UNITS) {
      return { ok: false, reason: `В отряде «${target.name}» нет свободных ячеек.` };
    }
    source.supportUnits.splice(idx, 1);
    if (existing) {
      existing.count = Math.max(1, Number(existing.count || 1)) + Math.max(1, Number(sup.count || 1));
      existing.specRank = Math.max(existing.specRank || 0, sup.specRank || 0);
      if (sup.fromReserve) existing.fromReserve = true;
      if (sup.necroOwners && typeof sup.necroOwners === 'object') {
        const merged = { ...(existing.necroOwners || {}) };
        for (const [hid, cnt] of Object.entries(sup.necroOwners)) {
          merged[hid] = (merged[hid] || 0) + Math.max(0, Number(cnt || 0));
        }
        existing.necroOwners = merged;
      }
    } else {
      target.supportUnits.push(sup);
    }
    syncSquadSlotOrder(source);
    syncSquadSlotOrder(target);
    syncActiveSquadMirror(expedition);
    expedition.log.unshift(`Стек «${sup.name}» передан в отряд «${target.name}».`);
    return { ok: true, kind: 'support', unit: sup, target };
  }

  return { ok: false, reason: 'Неизвестный тип юнита.' };
}

/**
 * Разделяет отряд в духе HoMM3: выносит выбранного героя на указанную или ближайшую свободную клетку.
 */
export function splitHeroToNewSquad(expedition, sourceSquadId, heroId, moveSupportTypeId = null, preferredPos = null) {
  if (!expedition) return { ok: false, reason: 'Вылазка не найдена.' };
  const source = expedition.squads.find((s) => s.id === sourceSquadId) || getActiveSquad(expedition);
  if (!source) return { ok: false, reason: 'Исходный отряд не найден.' };
  if (source.heroes.length <= 1) {
    return { ok: false, reason: 'В отряде должен остаться минимум 1 герой.' };
  }
  const hIdx = source.heroes.findIndex((h) => h.id === heroId);
  if (hIdx === -1) return { ok: false, reason: 'Герой не найден в этом отряде.' };

  let spawn = null;
  if (preferredPos && typeof preferredPos.x === 'number' && typeof preferredPos.y === 'number') {
    if (isValidSplitTile(expedition, source, preferredPos.x, preferredPos.y, 2)) {
      spawn = { x: preferredPos.x, y: preferredPos.y };
    } else {
      return { ok: false, reason: 'На эту клетку нельзя отделить отряд (далеко, занято или непроходимо).' };
    }
  } else {
    for (let radius = 1; radius <= 2 && !spawn; radius++) {
      const candidates = getValidSplitTiles(expedition, source, radius);
      if (candidates.length > 0) spawn = candidates[0];
    }
  }
  if (!spawn) {
    return { ok: false, reason: 'Рядом нет свободной проходимой клетки для разделения отряда.' };
  }

  const [hero] = source.heroes.splice(hIdx, 1);
  const movedSupport = [];
  if (moveSupportTypeId) {
    const sIdx = source.supportUnits.findIndex((u) => u.typeId === moveSupportTypeId);
    if (sIdx !== -1) {
      const [sup] = source.supportUnits.splice(sIdx, 1);
      movedSupport.push(sup);
    }
  }

  source.name = source.heroes[0]?.name || 'Отряд';
  source.queuedPath = null;
  syncSquadSlotOrder(source);

  const newSquad = {
    id: makeId('sq'),
    name: hero.name,
    x: spawn.x,
    y: spawn.y,
    movePoints: Math.min(source.maxMovePoints, Math.max(0, source.movePoints)),
    maxMovePoints: source.maxMovePoints,
    heroes: [hero],
    supportUnits: movedSupport,
    queuedPath: null,
  };
  syncSquadSlotOrder(newSquad);
  expedition.squads.push(newSquad);
  revealTilesAround(expedition, spawn.x, spawn.y, 5);
  syncActiveSquadMirror(expedition);

  expedition.log.unshift(
    `Отряд разделён: ${hero.name} выступил отдельно${movedSupport.length ? ` (с отрядом «${movedSupport[0].name}»)` : ''}.`
  );
  return { ok: true, squad: newSquad, hero, spawn };
}

/**
 * Объединяет два дружественных отряда в один (слоты героев и стеки существ суммируются, до 7 ячеек).
 */
export function mergeSquads(expedition, fromSquadId, intoSquadId) {
  const from = expedition.squads.find((s) => s.id === fromSquadId);
  const into = expedition.squads.find((s) => s.id === intoSquadId);
  if (!from || !into || from.id === into.id) {
    return { ok: false, reason: 'Невозможно объединить отряды.' };
  }

  // Подсчитаем итоговое число ячеек после слияния одинаковых стеков существ
  const mergedSupportMap = new Map();
  for (const s of into.supportUnits || []) {
    mergedSupportMap.set(s.typeId, { ...s, count: Math.max(1, Number(s.count || 1)) });
  }
  for (const s of from.supportUnits || []) {
    const cur = mergedSupportMap.get(s.typeId);
    if (cur) {
      cur.count += Math.max(1, Number(s.count || 1));
      cur.specRank = Math.max(cur.specRank || 0, s.specRank || 0);
      if (s.fromReserve) cur.fromReserve = true;
      if (s.necroOwners && typeof s.necroOwners === 'object') {
        const merged = { ...(cur.necroOwners || {}) };
        for (const [hid, cnt] of Object.entries(s.necroOwners)) {
          merged[hid] = (merged[hid] || 0) + Math.max(0, Number(cnt || 0));
        }
        cur.necroOwners = merged;
      }
    } else {
      mergedSupportMap.set(s.typeId, { ...s, count: Math.max(1, Number(s.count || 1)) });
    }
  }

  const totalSlots = into.heroes.length + from.heroes.length + mergedSupportMap.size;
  if (totalSlots > MAX_EXPEDITION_UNITS) {
    return {
      ok: false,
      reason: `Не хватает места для слияния: нужно ${totalSlots} ячеек из ${MAX_EXPEDITION_UNITS}.`,
    };
  }

  into.heroes.push(...from.heroes);
  into.supportUnits = [...mergedSupportMap.values()];
  into.name = into.heroes[0]?.name || into.name;
  into.movePoints = Math.min(into.movePoints, from.movePoints);
  into.queuedPath = null;

  expedition.squads = expedition.squads.filter((s) => s.id !== from.id);
  expedition.activeSquadId = into.id;
  syncActiveSquadMirror(expedition);

  expedition.log.unshift(`Отряды объединены под началом «${into.name}».`);
  return { ok: true, squad: into };
}

/**
 * Послотовый обмен/перенос/слияние героев и существ между двумя союзными отрядами (как в HoMM3).
 */
export function transferSquadExchangeSlot(expedition, leftSquadId, rightSquadId, fromSide, fromIdx, toSide, toIdx) {
  const left = expedition?.squads?.find((s) => s.id === leftSquadId);
  const right = expedition?.squads?.find((s) => s.id === rightSquadId);
  if (!left || !right || left.id === right.id) {
    return { ok: false, reason: 'Отряд для обмена не найден.' };
  }
  const dist = Math.max(Math.abs(left.x - right.x), Math.abs(left.y - right.y));
  if (dist > 2) return { ok: false, reason: 'Отряды слишком далеко друг от друга.' };
  if (fromSide === toSide && fromIdx === toIdx) return { ok: true, noop: true };

  const buildSlotArr = (sq) => {
    const arr = new Array(MAX_EXPEDITION_UNITS).fill(null);
    let i = 0;
    for (const h of sq.heroes || []) if (i < MAX_EXPEDITION_UNITS) arr[i++] = { kind: 'hero', hero: h };
    for (const u of sq.supportUnits || []) if (i < MAX_EXPEDITION_UNITS) arr[i++] = { kind: 'support', unit: u };
    return arr;
  };

  const srcSq = fromSide === 'left' ? left : right;
  const dstSq = toSide === 'left' ? left : right;
  const srcSlots = buildSlotArr(srcSq);
  const dstSlots = buildSlotArr(dstSq);
  const src = srcSlots[fromIdx] || null;
  const dst = dstSlots[toIdx] || null;
  if (!src) return { ok: false, reason: 'Исходная ячейка пуста.' };

  // 1) Внутри одного отряда — слияние одинаковых существ или перестановка существ
  if (fromSide === toSide) {
    if (src.kind === 'support' && dst && dst.kind === 'support') {
      const sIdx = srcSq.supportUnits.findIndex((u) => u.id === src.unit.id);
      const dIdx = srcSq.supportUnits.findIndex((u) => u.id === dst.unit.id);
      if (sIdx === -1 || dIdx === -1) return { ok: true, noop: true };
      if (src.unit.typeId === dst.unit.typeId) {
        dst.unit.count = Math.max(1, Number(dst.unit.count || 1)) + Math.max(1, Number(src.unit.count || 1));
        dst.unit.specRank = Math.max(dst.unit.specRank || 0, src.unit.specRank || 0);
        if (src.unit.fromReserve) dst.unit.fromReserve = true;
        if (src.unit.necroOwners && typeof src.unit.necroOwners === 'object') {
          const merged = { ...(dst.unit.necroOwners || {}) };
          for (const [hid, cnt] of Object.entries(src.unit.necroOwners)) {
            merged[hid] = (merged[hid] || 0) + Math.max(0, Number(cnt || 0));
          }
          dst.unit.necroOwners = merged;
        }
        srcSq.supportUnits.splice(sIdx, 1);
      } else {
        const tmp = srcSq.supportUnits[sIdx];
        srcSq.supportUnits[sIdx] = srcSq.supportUnits[dIdx];
        srcSq.supportUnits[dIdx] = tmp;
      }
      syncSquadSlotOrder(srcSq);
      syncActiveSquadMirror(expedition);
      return { ok: true, action: 'reorder' };
    }
    return { ok: true, noop: true };
  }

  // 2) Перенос / обмен героя между отрядами
  if (src.kind === 'hero' || (dst && dst.kind === 'hero')) {
    if (src.kind === 'hero' && dst && dst.kind === 'hero') {
      const sIdx = srcSq.heroes.findIndex((h) => h.id === src.hero.id);
      const dIdx = dstSq.heroes.findIndex((h) => h.id === dst.hero.id);
      if (sIdx === -1 || dIdx === -1) return { ok: false, reason: 'Герой не найден.' };
      const tmp = srcSq.heroes[sIdx];
      srcSq.heroes[sIdx] = dstSq.heroes[dIdx];
      dstSq.heroes[dIdx] = tmp;
      srcSq.name = srcSq.heroes[0]?.name || srcSq.name;
      dstSq.name = dstSq.heroes[0]?.name || dstSq.name;
      syncSquadSlotOrder(srcSq);
      syncSquadSlotOrder(dstSq);
      syncActiveSquadMirror(expedition);
      expedition.log.unshift(`Обмен героями: ${src.hero.name} ↔ ${dst.hero.name}.`);
      return { ok: true, action: 'swap_hero' };
    }
    if (src.kind === 'hero') {
      if ((srcSq.heroes?.length || 0) <= 1) {
        return { ok: false, reason: 'В отряде должен остаться минимум 1 герой (или обменяйте его с другим героем).' };
      }
      if ((dstSq.heroes?.length || 0) + (dstSq.supportUnits?.length || 0) >= MAX_EXPEDITION_UNITS) {
        return { ok: false, reason: `В отряде «${dstSq.name}» нет свободных ячеек.` };
      }
      const sIdx = srcSq.heroes.findIndex((h) => h.id === src.hero.id);
      if (sIdx === -1) return { ok: false, reason: 'Герой не найден.' };
      const [movedHero] = srcSq.heroes.splice(sIdx, 1);
      dstSq.heroes.push(movedHero);
      srcSq.name = srcSq.heroes[0]?.name || srcSq.name;
      dstSq.name = dstSq.heroes[0]?.name || dstSq.name;
      syncSquadSlotOrder(srcSq);
      syncSquadSlotOrder(dstSq);
      syncActiveSquadMirror(expedition);
      expedition.log.unshift(`${movedHero.name} перешёл в отряд «${dstSq.name}».`);
      return { ok: true, action: 'move_hero' };
    }
    return { ok: false, reason: 'Нельзя обменять существо на героя.' };
  }

  // 3) Слияние / перенос / обмен стеков существ между двумя отрядами
  if (dst && dst.kind === 'support' && src.unit.typeId === dst.unit.typeId) {
    const sIdx = srcSq.supportUnits.findIndex((u) => u.id === src.unit.id);
    if (sIdx !== -1) srcSq.supportUnits.splice(sIdx, 1);
    dst.unit.count = Math.max(1, Number(dst.unit.count || 1)) + Math.max(1, Number(src.unit.count || 1));
    dst.unit.specRank = Math.max(dst.unit.specRank || 0, src.unit.specRank || 0);
    if (src.unit.fromReserve) dst.unit.fromReserve = true;
    if (src.unit.necroOwners && typeof src.unit.necroOwners === 'object') {
      const merged = { ...(dst.unit.necroOwners || {}) };
      for (const [hid, cnt] of Object.entries(src.unit.necroOwners)) {
        merged[hid] = (merged[hid] || 0) + Math.max(0, Number(cnt || 0));
      }
      dst.unit.necroOwners = merged;
    }
    syncSquadSlotOrder(srcSq);
    syncSquadSlotOrder(dstSq);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: 'merge' };
  }

  if (!dst) {
    const existingDst = dstSq.supportUnits.find((u) => u.typeId === src.unit.typeId);
    if (!existingDst && (dstSq.heroes?.length || 0) + (dstSq.supportUnits?.length || 0) >= MAX_EXPEDITION_UNITS) {
      return { ok: false, reason: `В отряде «${dstSq.name}» все ${MAX_EXPEDITION_UNITS} ячеек заняты.` };
    }
    const sIdx = srcSq.supportUnits.findIndex((u) => u.id === src.unit.id);
    if (sIdx === -1) return { ok: false, reason: 'Стек не найден.' };
    const [moved] = srcSq.supportUnits.splice(sIdx, 1);
    mergeOrPushSupport(dstSq.supportUnits, moved);
    syncSquadSlotOrder(srcSq);
    syncSquadSlotOrder(dstSq);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: existingDst ? 'merge' : 'move' };
  }

  // Обмен двух разных стеков существ
  const sIdx = srcSq.supportUnits.findIndex((u) => u.id === src.unit.id);
  const dIdx = dstSq.supportUnits.findIndex((u) => u.id === dst.unit.id);
  if (sIdx !== -1 && dIdx !== -1) {
    const tmp = srcSq.supportUnits[sIdx];
    srcSq.supportUnits[sIdx] = dstSq.supportUnits[dIdx];
    dstSq.supportUnits[dIdx] = tmp;
    syncSquadSlotOrder(srcSq);
    syncSquadSlotOrder(dstSq);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: 'swap' };
  }
  return { ok: false, reason: 'Не удалось обменять стеки.' };
}

export function swapAllSquadCreatures(expedition, leftSquadId, rightSquadId) {
  const left = expedition?.squads?.find((s) => s.id === leftSquadId);
  const right = expedition?.squads?.find((s) => s.id === rightSquadId);
  if (!left || !right || left.id === right.id) {
    return { ok: false, reason: 'Отряд для обмена не найден.' };
  }
  const leftSupports = left.supportUnits || [];
  const rightSupports = right.supportUnits || [];
  if (leftSupports.length === 0 && rightSupports.length === 0) {
    return { ok: false, reason: 'В обоих отрядах нет существ для обмена.' };
  }
  if (
    (left.heroes?.length || 0) + rightSupports.length > MAX_EXPEDITION_UNITS ||
    (right.heroes?.length || 0) + leftSupports.length > MAX_EXPEDITION_UNITS
  ) {
    return { ok: false, reason: `Не хватает ячеек (макс. ${MAX_EXPEDITION_UNITS}) для обмена всеми существами.` };
  }
  left.supportUnits = rightSupports;
  right.supportUnits = leftSupports;
  syncSquadSlotOrder(left);
  syncSquadSlotOrder(right);
  syncActiveSquadMirror(expedition);
  expedition.log.unshift(`Обмен существами между отрядами «${left.name}» и «${right.name}».`);
  return { ok: true };
}

export function moveAllCreaturesBetweenSquads(expedition, fromSquadId, intoSquadId) {
  const from = expedition?.squads?.find((s) => s.id === fromSquadId);
  const into = expedition?.squads?.find((s) => s.id === intoSquadId);
  if (!from || !into || from.id === into.id) {
    return { ok: false, reason: 'Отряд не найден.' };
  }
  if (!Array.isArray(from.supportUnits) || from.supportUnits.length === 0) {
    return { ok: false, reason: `В отряде «${from.name}» нет существ для передачи.` };
  }
  let moved = 0;
  for (let i = 0; i < from.supportUnits.length; ) {
    const unit = from.supportUnits[i];
    const existing = into.supportUnits.find((u) => u.typeId === unit.typeId);
    const hasSlot = (into.heroes?.length || 0) + (into.supportUnits?.length || 0) < MAX_EXPEDITION_UNITS;
    if (!existing && !hasSlot) {
      i += 1;
      continue;
    }
    from.supportUnits.splice(i, 1);
    mergeOrPushSupport(into.supportUnits, unit);
    moved += 1;
  }
  if (moved === 0) {
    return { ok: false, reason: `В отряде «${into.name}» нет свободных ячеек.` };
  }
  syncSquadSlotOrder(from);
  syncSquadSlotOrder(into);
  syncActiveSquadMirror(expedition);
  return { ok: true, moved };
}

// ---------- Быстрый A* с двоичной кучей для карт до 144×144 (8 направлений!) ----------
class MinHeap {
  constructor() {
    this.data = [];
  }
  push(node) {
    const d = this.data;
    d.push(node);
    let i = d.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (d[p].f <= d[i].f) break;
      const tmp = d[p];
      d[p] = d[i];
      d[i] = tmp;
      i = p;
    }
  }
  pop() {
    const d = this.data;
    if (d.length === 0) return null;
    const top = d[0];
    const last = d.pop();
    if (d.length > 0) {
      d[0] = last;
      let i = 0;
      const n = d.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < n && d[l].f < d[s].f) s = l;
        if (r < n && d[r].f < d[s].f) s = r;
        if (s === i) break;
        const tmp = d[s];
        d[s] = d[i];
        d[i] = tmp;
        i = s;
      }
    }
    return top;
  }
  get size() {
    return this.data.length;
  }
}

export function isSouthOnlyEntranceObject(obj) {
  return Boolean(
    obj &&
      (obj.type === OBJECT_TYPES.CASTLE ||
        obj.type === OBJECT_TYPES.MINE ||
        obj.type === OBJECT_TYPES.DWELLING)
  );
}

const CASTLE_WALL_INVERSE_OFFSETS = [
  [0, 1],   // tile is north (cx, cy - 1) of castle
  [-1, 0],  // tile is east (cx + 1, cy) of castle
  [1, 0],   // tile is west (cx - 1, cy) of castle
  [-1, 1],  // tile is north-east (cx + 1, cy - 1) of castle
  [1, 1],   // tile is north-west (cx - 1, cy - 1) of castle
];

/**
 * 5 заблокированных клеток вокруг входа в замок:
 * сверху (0,-1), справа (+1,0), слева (-1,0), сверху-справа (+1,-1), сверху-слева (-1,-1).
 */
export function isBlockedByCastleWall(expedition, x, y) {
  const tiles = expedition?.tiles;
  if (!tiles) return false;
  for (let i = 0; i < CASTLE_WALL_INVERSE_OFFSETS.length; i++) {
    const [dx, dy] = CASTLE_WALL_INVERSE_OFFSETS[i];
    const obj = tiles[y + dy]?.[x + dx]?.object;
    if (obj && obj.type === OBJECT_TYPES.CASTLE) return true;
  }
  return false;
}

/**
 * Проверка перехода с (fromX, fromY) на (toX, toY):
 * - в замки, шахты и жилища существ можно зайти строго с южной клетки (x, y + 1);
 * - из них отряд выходит также строго на юг (x, y + 1);
 * - 5 клеток вокруг замка (N, E, W, NE, NW) полностью заблокированы.
 */
export function canEnterTileFrom(expedition, fromX, fromY, toX, toY) {
  const fromTile = expedition?.tiles?.[fromY]?.[fromX];
  const toTile = expedition?.tiles?.[toY]?.[toX];
  if (!toTile || !isPassable(toTile)) return false;
  if (fromTile && isSouthOnlyEntranceObject(fromTile.object)) {
    if (toX !== fromX || toY !== fromY + 1) return false;
  }
  if (isSouthOnlyEntranceObject(toTile.object)) {
    return fromX === toX && fromY === toY + 1;
  }
  if (isBlockedByCastleWall(expedition, toX, toY)) return false;
  return true;
}

function octileHeuristic(ax, ay, bx, by) {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  // Допустимая эвристика с минимальной стоимостью шага по дороге (ROAD_MOVE_COST)
  return (Math.max(dx, dy) + (1.41 - 1) * Math.min(dx, dy)) * ROAD_MOVE_COST;
}

/**
 * HoMM3-зона контроля (агра) бродячих существ:
 * сначала проверяет саму клетку (прямой бой), затем 8 соседних проходимых клеток.
 * Если рядом сразу 2+ моба, выбор детерминированный (ближайший, затем сильнее, затем по id).
 */
export function getAggroEnemyAt(expedition, x, y) {
  if (!expedition || !inMapBounds(x, y, expedition)) return null;
  const direct = expedition.tiles[y]?.[x]?.object;
  if (direct && direct.type === OBJECT_TYPES.ENEMY && !direct.cleared && !direct.isRivalHeroSquad) {
    return { x, y, obj: direct, direct: true };
  }
  let best = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inMapBounds(nx, ny, expedition)) continue;
      const obj = expedition.tiles[ny]?.[nx]?.object;
      if (!obj || obj.type !== OBJECT_TYPES.ENEMY || obj.cleared || obj.isRivalHeroSquad) continue;
      const isDiag = dx !== 0 && dy !== 0;
      if (isDiag) {
        const side1 = expedition.tiles[y]?.[nx];
        const side2 = expedition.tiles[ny]?.[x];
        if (!isPassable(side1) && !isPassable(side2)) continue;
      }
      const dist = Math.hypot(dx, dy);
      const power = Number(obj.enemy?.power || 0);
      if (
        !best ||
        dist < best.dist - 0.001 ||
        (Math.abs(dist - best.dist) <= 0.001 && power > best.power) ||
        (Math.abs(dist - best.dist) <= 0.001 && power === best.power && String(obj.id).localeCompare(String(best.obj.id)) < 0)
      ) {
        best = { x: nx, y: ny, obj, direct: false, dist, power };
      }
    }
  }
  return best ? { x: best.x, y: best.y, obj: best.obj, direct: false } : null;
}

/**
 * Поиск кратчайшего 8-направленного пути (HoMM3 A*) с приоритетом ускоренных дорог,
 * запретом диагонального протискивания, входом в замки/шахты строго с юга
 * и запретом прокладывать маршрут сквозь зоны агра бродячих существ.
 */
export function findMapPath(expedition, targetX, targetY, fromSquad = null, options = null) {
  const sq = fromSquad || getActiveSquad(expedition);
  if (!sq || !expedition) return null;
  const ignoreAggro = Boolean(options?.ignoreAggro);
  const cols = expedition.cols;
  const rows = expedition.rows;
  if (targetX < 0 || targetY < 0 || targetX >= cols || targetY >= rows) return null;
  if (sq.x === targetX && sq.y === targetY) return { path: [], cost: 0 };
  const targetTile = expedition.tiles[targetY][targetX];
  if (!isPassable(targetTile)) return null;
  if (!isSouthOnlyEntranceObject(targetTile.object) && isBlockedByCastleWall(expedition, targetX, targetY)) {
    return null;
  }

  const size = cols * rows;
  const gScore = new Float32Array(size);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(size);
  cameFrom.fill(-1);
  const closed = new Uint8Array(size);

  const startIdx = sq.y * cols + sq.x;
  const targetIdx = targetY * cols + targetX;
  gScore[startIdx] = 0;

  const heap = new MinHeap();
  heap.push({ idx: startIdx, x: sq.x, y: sq.y, g: 0, f: octileHeuristic(sq.x, sq.y, targetX, targetY) });

  let iterations = 0;
  const maxIterations = Math.min(45000, Math.round(size * 2.5));

  while (heap.size > 0 && iterations++ < maxIterations) {
    const cur = heap.pop();
    if (closed[cur.idx]) continue;
    if (cur.idx === targetIdx) {
      const path = [];
      let p = targetIdx;
      while (p !== startIdx && p !== -1) {
        const px = p % cols;
        const py = (p - px) / cols;
        path.push({ x: px, y: py });
        p = cameFrom[p];
      }
      path.reverse();
      return { path, cost: cur.g };
    }
    closed[cur.idx] = 1;

    // Не проходим сквозь живых врагов, их зоны агра (HoMM3), замки и шахты (кроме конечной цели)
    if (cur.idx !== startIdx) {
      const curObj = expedition.tiles[cur.y][cur.x].object;
      const blockedByEnemy =
        !ignoreAggro &&
        ((curObj && curObj.type === OBJECT_TYPES.ENEMY && !curObj.cleared) ||
          Boolean(getAggroEnemyAt(expedition, cur.x, cur.y)));
      const isBlockedByEncounter =
        blockedByEnemy ||
        Boolean(curObj && (isSouthOnlyEntranceObject(curObj) || (ignoreAggro && curObj.type === OBJECT_TYPES.ENEMY && !curObj.cleared && curObj.isRivalHeroSquad)));
      if (isBlockedByEncounter) continue;
    }

    for (let dIdx = 0; dIdx < DIRS_8.length; dIdx++) {
      const d = DIRS_8[dIdx];
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nextIdx = ny * cols + nx;
      if (closed[nextIdx]) continue;
      if (!canEnterTileFrom(expedition, cur.x, cur.y, nx, ny)) continue;

      // Запрет «протискивания» по диагонали между двумя горами/водой/лесом
      if (d.dx !== 0 && d.dy !== 0) {
        const side1 = expedition.tiles[cur.y][nx];
        const side2 = expedition.tiles[ny][cur.x];
        if (!isPassable(side1) && !isPassable(side2)) continue;
      }

      const nextTile = expedition.tiles[ny][nx];
      const stepCost = getTileMoveCost(nextTile) * d.mult;
      const tentativeG = cur.g + stepCost;
      if (tentativeG < gScore[nextIdx]) {
        gScore[nextIdx] = tentativeG;
        cameFrom[nextIdx] = cur.idx;
        const f = tentativeG + octileHeuristic(nx, ny, targetX, targetY);
        heap.push({ idx: nextIdx, x: nx, y: ny, g: tentativeG, f });
      }
    }
  }

  return null;
}

export function getStepCost(expedition, fromX, fromY, toX, toY) {
  const tile = expedition.tiles[toY]?.[toX];
  if (!tile) return Infinity;
  const isDiag = fromX !== toX && fromY !== toY;
  return getTileMoveCost(tile) * (isDiag ? 1.41 : 1);
}

export function getCapturedCastles(expedition) {
  const list = [];
  for (const row of expedition.tiles) {
    for (const t of row) {
      if (t.object && t.object.type === OBJECT_TYPES.CASTLE && t.object.captured) {
        list.push(t.object);
      }
    }
  }
  return list;
}

export function getGarrisonedHeroes(expedition) {
  const list = [];
  for (const row of expedition.tiles) {
    for (const t of row) {
      if (t.object && t.object.type === OBJECT_TYPES.CASTLE && t.object.garrisonHero) {
        list.push({ castle: t.object, hero: t.object.garrisonHero });
      }
    }
  }
  return list;
}

export function isExpeditionFailed(expedition) {
  if (!expedition || expedition.hotseat || expedition.mode === 'hotseat_raid') return false;
  const hasHero =
    (expedition.squads || []).some(
      (sq) => sq && (sq.owner || 'p1') === 'p1' && (sq.heroes || []).length > 0
    ) ||
    getGarrisonedHeroes(expedition).some(
      ({ castle, hero }) => Boolean(hero) && castle?.captured && (!castle.owner || castle.owner === 'p1')
    );
  const hasCastle = getCapturedCastles(expedition).some((c) => !c.owner || c.owner === 'p1');
  return !hasHero && !hasCastle;
}

export function getCapturedMines(expedition) {
  const list = [];
  for (const row of expedition.tiles) {
    for (const t of row) {
      if (t.object && t.object.type === OBJECT_TYPES.MINE && t.object.captured) {
        list.push(t.object);
      }
    }
  }
  return list;
}

export function getDwellings(expedition) {
  const list = [];
  for (const row of expedition.tiles) {
    for (const t of row) {
      if (t.object && t.object.type === OBJECT_TYPES.DWELLING) {
        list.push(t.object);
      }
    }
  }
  return list;
}

export function recalcCastleBonuses(expedition) {
  const castles = getCapturedCastles(expedition);
  let atkPct = expedition.shrineBonusAtk || 0;
  let defPct = expedition.shrineBonusDef || 0;
  let regenPct = 0;
  for (const c of castles) {
    atkPct += 0.05 * c.level;
    defPct += 0.08 * c.level;
    if (c.garrisonHero) {
      defPct += 0.06 + Math.min(0.12, (c.garrisonHero.level - 1) * 0.015);
      regenPct += 0.08 + (c.garrisonHero.perks?.magic?.rank || 0) * 0.02;
    }
  }
  expedition.capturedCastleBonusAtk = atkPct;
  expedition.capturedCastleBonusDef = defPct;
  expedition.capturedCastleRegenPct = regenPct;
}

export function getExpeditionResourceValue(expedition, key) {
  if (!expedition) return 0;
  if (key === 'gold') return Number(expedition.localGold || 0);
  return Number(expedition[key] || 0);
}

export function checkResourceCost(expedition, cost = {}) {
  for (const key of EXPEDITION_RESOURCE_KEYS) {
    const need = Math.max(0, Math.floor(Number(cost?.[key] || 0)));
    if (need <= 0) continue;
    const have = getExpeditionResourceValue(expedition, key);
    if (have < need) {
      const meta = RESOURCE_META[key] || { name: key };
      return { ok: false, missingKey: key, reason: `Недостаточно: ${meta.name} (нужно ${need}, есть ${have}).` };
    }
  }
  return { ok: true };
}

export function spendResourceCost(expedition, cost = {}) {
  for (const key of EXPEDITION_RESOURCE_KEYS) {
    const need = Math.max(0, Math.floor(Number(cost?.[key] || 0)));
    if (need <= 0) continue;
    if (key === 'gold') expedition.localGold = Math.max(0, (expedition.localGold || 0) - need);
    else expedition[key] = Math.max(0, (expedition[key] || 0) - need);
  }
}

export function ensureCastleState(castleObj, expedition = null) {
  if (!castleObj) return castleObj;
  if (!castleObj.townHall || typeof castleObj.townHall !== 'object') {
    const lv = Math.max(1, Math.min(4, Number(castleObj.level || 1)));
    castleObj.townHall = { level: lv, maxLevel: TOWN_HALL_LEVELS.length };
  }
  if (!castleObj.mageGuild || typeof castleObj.mageGuild !== 'object') {
    castleObj.mageGuild = { level: 0, maxLevel: MAGE_GUILD_LEVELS.length - 1 };
  }
  if (!castleObj.infirmary || typeof castleObj.infirmary !== 'object') {
    castleObj.infirmary = { level: 0, maxLevel: INFIRMARY_LEVELS.length - 1 };
  }
  if (expedition && !Array.isArray(expedition.fallenHeroes)) {
    expedition.fallenHeroes = [];
  }
  if (!Array.isArray(castleObj.garrisonSupports)) {
    castleObj.garrisonSupports = [];
  }
  const thDef = TOWN_HALL_LEVELS.find((t) => t.level === castleObj.townHall.level) || TOWN_HALL_LEVELS[0];
  castleObj.income = thDef.goldIncome;
  if (castleObj.dwellings && typeof castleObj.dwellings === 'object') {
    const defs = getCastleDwellingsDef(castleObj.faction);
    for (const [id, d] of Object.entries(castleObj.dwellings)) {
      if (!d) continue;
      const def = defs[id];
      if (d.baseWeeklyGrowth == null) d.baseWeeklyGrowth = def?.weeklyGrowth || d.weeklyGrowth || 1;
      if (d.maxLevel == null) d.maxLevel = def?.maxLevel || 3;
      if (d.level == null) d.level = d.built ? 1 : 0;
      if (!Array.isArray(d.upgradeCosts)) {
        d.upgradeCosts = (def?.upgradeCosts || []).map((c) => ({ ...c }));
      }
      if (!d.buildCost && def?.buildCost) d.buildCost = { ...def.buildCost };
    }
  }
  if ((castleObj.x == null || castleObj.y == null) && expedition?.tiles) {
    for (let y = 0; y < expedition.rows; y++) {
      for (let x = 0; x < expedition.cols; x++) {
        if (expedition.tiles[y]?.[x]?.object?.id === castleObj.id) {
          castleObj.x = x;
          castleObj.y = y;
          return castleObj;
        }
      }
    }
  }
  return castleObj;
}

export function getTownHallInfo(castleObj) {
  ensureCastleState(castleObj);
  const curLv = Math.max(1, Math.min(TOWN_HALL_LEVELS.length, castleObj.townHall.level || 1));
  const current = TOWN_HALL_LEVELS[curLv - 1] || TOWN_HALL_LEVELS[0];
  const next = curLv < TOWN_HALL_LEVELS.length ? TOWN_HALL_LEVELS[curLv] : null;
  return { current, next, maxLevel: TOWN_HALL_LEVELS.length };
}

export function upgradeTownHall(expedition, castleObj) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const { next } = getTownHallInfo(castleObj);
  if (!next) return { ok: false, reason: 'Ратуша уже улучшена до максимума (Капитолий).' };
  const check = checkResourceCost(expedition, next.upgradeCost);
  if (!check.ok) return check;
  spendResourceCost(expedition, next.upgradeCost);
  castleObj.townHall.level = next.level;
  castleObj.income = next.goldIncome;
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`В замке «${castleObj.label}» построено: ${next.name} (доход +${next.goldIncome} зол./день).`);
  return { ok: true, townHall: next };
}

export function getMageGuildInfo(castleObj) {
  ensureCastleState(castleObj);
  const curLv = Math.max(0, Math.min(MAGE_GUILD_LEVELS.length - 1, castleObj.mageGuild.level || 0));
  const current = MAGE_GUILD_LEVELS[curLv] || MAGE_GUILD_LEVELS[0];
  const next = curLv < MAGE_GUILD_LEVELS.length - 1 ? MAGE_GUILD_LEVELS[curLv + 1] : null;
  return { current, next, maxLevel: MAGE_GUILD_LEVELS.length - 1 };
}

export function upgradeMageGuild(expedition, castleObj) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const { next } = getMageGuildInfo(castleObj);
  if (!next) return { ok: false, reason: 'Гильдия магов уже на максимальном уровне (5).' };
  const check = checkResourceCost(expedition, next.upgradeCost);
  if (!check.ok) return check;
  spendResourceCost(expedition, next.upgradeCost);
  castleObj.mageGuild.level = next.level;
  expedition.log.unshift(`В замке «${castleObj.label}» улучшена ${next.name} (+${next.mpRegen} MP/ход героям в замке).`);
  return { ok: true, mageGuild: next };
}

export function getInfirmaryInfo(castleObj) {
  ensureCastleState(castleObj);
  const curLv = Math.max(0, Math.min(INFIRMARY_LEVELS.length - 1, castleObj.infirmary?.level || 0));
  const current = INFIRMARY_LEVELS[curLv] || INFIRMARY_LEVELS[0];
  const next = curLv < INFIRMARY_LEVELS.length - 1 ? INFIRMARY_LEVELS[curLv + 1] : null;
  return { current, next, maxLevel: INFIRMARY_LEVELS.length - 1 };
}

export function upgradeInfirmary(expedition, castleObj) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const { next } = getInfirmaryInfo(castleObj);
  if (!next) return { ok: false, reason: 'Лазарет уже на максимальном уровне (5).' };
  const check = checkResourceCost(expedition, next.upgradeCost);
  if (!check.ok) return check;
  spendResourceCost(expedition, next.upgradeCost);
  castleObj.infirmary.level = next.level;
  expedition.log.unshift(`В замке «${castleObj.label}» построен ${next.name} (+${next.hpRegen} HP/ход героям в замке).`);
  return { ok: true, infirmary: next };
}

export const CASTLE_HEAL_STEP_HP = 10;
export const CASTLE_HEAL_STEP_COST = 30;
export const CASTLE_MP_STEP_AMOUNT = 10;
export const CASTLE_MP_STEP_COST = 30;

export function getHeroHealCost(hero) {
  if (!hero) return 0;
  const stats = getHeroTotalStats(hero);
  const maxHp = Math.max(1, stats.hp);
  const curHp = getHeroCurrentHp(hero, maxHp);
  return Math.max(0, Math.round(maxHp - curHp)) > 0 ? CASTLE_HEAL_STEP_COST : 0;
}

export function getCastleHealableHeroes(expedition, castleObj) {
  if (!castleObj || !expedition) return [];
  const list = [];
  const seen = new Set();
  const pushHero = (h, locationLabel) => {
    if (!h || seen.has(h.id)) return;
    seen.add(h.id);
    const stats = getHeroTotalStats(h);
    const maxHp = Math.max(1, stats.hp);
    const curHp = getHeroCurrentHp(h, maxHp);
    const missingHp = Math.max(0, Math.round(maxHp - curHp));
    const maxMp = Math.max(0, stats.mp || 0);
    const curMp = getHeroCurrentMp(h, maxMp);
    const missingMp = Math.max(0, Math.round(maxMp - curMp));
    list.push({
      hero: h,
      curHp,
      maxHp,
      missingHp,
      cost: missingHp > 0 ? CASTLE_HEAL_STEP_COST : 0,
      curMp,
      maxMp,
      missingMp,
      mpCost: missingMp > 0 ? CASTLE_MP_STEP_COST : 0,
      locationLabel,
    });
  };
  if (castleObj.garrisonHero) {
    pushHero(castleObj.garrisonHero, 'Гарнизон');
  }
  const visitingSq = getSquadAt(expedition, castleObj.x, castleObj.y) || getActiveSquad(expedition);
  if (visitingSq) {
    for (const h of visitingSq.heroes || []) {
      pushHero(h, 'Отряд в замке');
    }
  }
  return list;
}

export function healHeroInCastle(expedition, castleObj, heroId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  ensureCastleState(castleObj, expedition);
  if ((castleObj.infirmary?.level || 0) <= 0) {
    return { ok: false, reason: 'Сначала постройте лазарет в замке.' };
  }
  const entry = getCastleHealableHeroes(expedition, castleObj).find((e) => e.hero.id === heroId);
  if (!entry) return { ok: false, reason: 'Герой не найден в замке.' };
  if (entry.missingHp <= 0) return { ok: false, reason: 'У героя уже полное здоровье.' };
  if ((expedition.localGold || 0) < CASTLE_HEAL_STEP_COST) {
    return { ok: false, reason: `Нужно ${CASTLE_HEAL_STEP_COST} зол. карты (+${CASTLE_HEAL_STEP_HP} HP).` };
  }
  expedition.localGold -= CASTLE_HEAL_STEP_COST;
  const healed = Math.min(CASTLE_HEAL_STEP_HP, entry.missingHp);
  const nextHp = Math.min(entry.maxHp, entry.curHp + healed);
  entry.hero.currentHp = nextHp;
  entry.hero.currentHpRatio = nextHp / entry.maxHp;
  expedition.log.unshift(`Лазарет («${castleObj.label}»): ${entry.hero.name} исцелён (+${healed} HP за ${CASTLE_HEAL_STEP_COST} зол.).`);
  return { ok: true, hero: entry.hero, cost: CASTLE_HEAL_STEP_COST, healed };
}

export function restoreHeroMpInCastle(expedition, castleObj, heroId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  ensureCastleState(castleObj, expedition);
  if ((castleObj.mageGuild?.level || 0) <= 0) {
    return { ok: false, reason: 'Сначала постройте гильдию магов в замке.' };
  }
  const entry = getCastleHealableHeroes(expedition, castleObj).find((e) => e.hero.id === heroId);
  if (!entry) return { ok: false, reason: 'Герой не найден в замке.' };
  if (entry.maxMp <= 0) return { ok: false, reason: 'У героя нет маны.' };
  if (entry.missingMp <= 0) return { ok: false, reason: 'У героя уже полная мана.' };
  if ((expedition.localGold || 0) < CASTLE_MP_STEP_COST) {
    return { ok: false, reason: `Нужно ${CASTLE_MP_STEP_COST} зол. карты (+${CASTLE_MP_STEP_AMOUNT} MP).` };
  }
  expedition.localGold -= CASTLE_MP_STEP_COST;
  const restored = Math.min(CASTLE_MP_STEP_AMOUNT, entry.missingMp);
  entry.hero.currentMp = Math.min(entry.maxMp, entry.curMp + restored);
  expedition.log.unshift(`Гильдия магов («${castleObj.label}»): ${entry.hero.name} восстановил ману (+${restored} MP за ${CASTLE_MP_STEP_COST} зол.).`);
  return { ok: true, hero: entry.hero, cost: CASTLE_MP_STEP_COST, restored };
}

export function getResurrectCost(fallenEntry) {
  if (!fallenEntry) return 0;
  const lv = Math.max(1, Number(fallenEntry.hero?.level || fallenEntry.level || 1));
  return fallenEntry.status === 'fled' ? Math.max(40, lv * 50) : Math.max(80, lv * 90);
}

export function resurrectHeroInCastle(expedition, castleObj, heroId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  ensureCastleState(castleObj, expedition);
  if ((castleObj.infirmary?.level || 0) <= 0) {
    return { ok: false, reason: 'Сначала постройте лазарет в замке.' };
  }
  const fallen = expedition.fallenHeroes || [];
  const idx = fallen.findIndex((e) => (e.id || e.hero?.id) === heroId);
  if (idx < 0) return { ok: false, reason: 'Герой не найден в списке павших или сбежавших.' };
  const entry = fallen[idx];
  const cost = getResurrectCost(entry);
  if ((expedition.localGold || 0) < cost) {
    return { ok: false, reason: `Недостаточно золота: нужно ${cost} зол. карты.` };
  }
  const hero = entry.hero;
  if (!hero) return { ok: false, reason: 'Данные героя недоступны.' };

  expedition.localGold -= cost;
  fallen.splice(idx, 1);

  const stats = getHeroTotalStats(hero);
  const maxHp = Math.max(1, stats.hp);
  if (entry.status === 'fled') {
    const savedHp = Math.max(1, Math.min(maxHp, Math.round(hero.currentHp || maxHp)));
    hero.currentHp = savedHp;
    hero.currentHpRatio = savedHp / maxHp;
  } else {
    const reviveHp = Math.max(1, Math.round(maxHp * 0.5));
    hero.currentHp = reviveHp;
    hero.currentHpRatio = reviveHp / maxHp;
    hero.currentMp = Math.max(0, Math.round((stats.mp || 0) * 0.5));
  }

  let placement = 'new_squad';
  const sqAtCastle = getSquadAt(expedition, castleObj.x, castleObj.y);
  const visitingSq = sqAtCastle && (!sqAtCastle.owner || sqAtCastle.owner === 'p1') ? sqAtCastle : null;
  if (visitingSq && (visitingSq.heroes?.length || 0) + (visitingSq.supportUnits?.length || 0) < MAX_EXPEDITION_UNITS) {
    visitingSq.heroes.push(hero);
    syncSquadSlotOrder(visitingSq);
    expedition.activeSquadId = visitingSq.id;
    placement = 'squad';
  } else if (visitingSq && !castleObj.garrisonHero) {
    castleObj.garrisonHero = hero;
    placement = 'garrison';
  } else {
    if (!Array.isArray(expedition.squads)) expedition.squads = [];
    const newSq = {
      id: makeId('sq'),
      name: hero.name,
      owner: 'p1',
      x: castleObj.x,
      y: castleObj.y,
      movePoints: BASE_MOVE_POINTS,
      maxMovePoints: BASE_MOVE_POINTS,
      heroes: [hero],
      supportUnits: [],
      queuedPath: null,
    };
    syncSquadSlotOrder(newSq);
    expedition.squads.push(newSq);
    expedition.activeSquadId = newSq.id;
    placement = 'new_squad';
  }

  if (placement !== 'garrison' && castleObj.x != null && castleObj.y != null) {
    expedition.selectedTile = { x: castleObj.x, y: castleObj.y };
    if (expedition.camera) {
      expedition.camera.x = castleObj.x;
      expedition.camera.y = castleObj.y;
    }
  }

  recalcCastleBonuses(expedition);
  syncActiveSquadMirror(expedition);
  const verb = entry.status === 'fled' ? 'возвращён в строй' : 'воскрешён';
  expedition.log.unshift(`Лазарет («${castleObj.label}»): ${hero.name} ${verb} за ${cost} зол.`);
  return { ok: true, hero, cost, status: entry.status, placement };
}

export function getDwellingUpgradeInfo(dwelling) {
  if (!dwelling || !dwelling.built) return { nextLevel: null, cost: null, nextGrowth: dwelling?.weeklyGrowth || 0 };
  const curLv = Math.max(1, dwelling.level || 1);
  const maxLv = dwelling.maxLevel || 3;
  if (curLv >= maxLv) return { nextLevel: null, cost: null, nextGrowth: dwelling.weeklyGrowth || 1 };
  const cost = dwelling.upgradeCosts?.[curLv - 1] || null;
  const base = Math.max(1, dwelling.baseWeeklyGrowth || dwelling.weeklyGrowth || 1);
  const bonusPerLevel = Math.max(1, Math.ceil(base * 0.5));
  const nextGrowth = base + bonusPerLevel * curLv;
  return { nextLevel: curLv + 1, cost, nextGrowth, delta: Math.max(1, nextGrowth - (dwelling.weeklyGrowth || base)) };
}

export function upgradeCastleDwelling(expedition, castleObj, unitTypeId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  ensureCastleState(castleObj, expedition);
  const d = castleObj.dwellings?.[unitTypeId];
  if (!d || !d.built) return { ok: false, reason: 'Сначала постройте это здание.' };
  const info = getDwellingUpgradeInfo(d);
  if (!info.nextLevel || !info.cost) return { ok: false, reason: 'Здание уже улучшено до максимума.' };
  const check = checkResourceCost(expedition, info.cost);
  if (!check.ok) return check;
  spendResourceCost(expedition, info.cost);
  d.level = info.nextLevel;
  d.weeklyGrowth = info.nextGrowth;
  d.stock = (d.stock || 0) + info.delta;
  expedition.log.unshift(`В замке «${castleObj.label}» улучшено здание «${d.name}» до ур. ${d.level} (прирост ${d.weeklyGrowth}/нед., +${info.delta} в наличии).`);
  return { ok: true, dwelling: d, addedStock: info.delta };
}

/** Синхронизирует порядок 7 ячеек гарнизона замка (с сохранением пустых мест). */
export function syncCastleGarrisonSlotOrder(castleObj) {
  if (!castleObj) return Array(MAX_EXPEDITION_UNITS).fill(null);
  if (!Array.isArray(castleObj.garrisonSupports)) castleObj.garrisonSupports = [];
  const usedSupIds = new Set();
  for (let i = 0; i < castleObj.garrisonSupports.length; i++) {
    const s = castleObj.garrisonSupports[i];
    if (!s) continue;
    if (!s.id || usedSupIds.has(s.id)) {
      let idx = i;
      let candidate = `gsup_${s.typeId || 'unit'}_${idx}`;
      while (usedSupIds.has(candidate)) {
        idx += 1;
        candidate = `gsup_${s.typeId || 'unit'}_${idx}`;
      }
      s.id = candidate;
    }
    usedSupIds.add(s.id);
  }
  const validKeys = new Set();
  if (castleObj.garrisonHero?.id) validKeys.add(makeSlotKey('hero', castleObj.garrisonHero.id));
  for (const s of castleObj.garrisonSupports) {
    if (s?.id) validKeys.add(makeSlotKey('support', s.id));
  }
  const next = Array(MAX_EXPEDITION_UNITS).fill(null);
  const placed = new Set();
  if (Array.isArray(castleObj.garrisonSlotOrder)) {
    for (let i = 0; i < MAX_EXPEDITION_UNITS; i++) {
      const k = castleObj.garrisonSlotOrder[i];
      if (typeof k === 'string' && validKeys.has(k) && !placed.has(k)) {
        next[i] = k;
        placed.add(k);
      }
    }
  }
  const placeFirstFree = (k) => {
    if (placed.has(k)) return;
    const freeIdx = next.findIndex((v) => v === null);
    if (freeIdx !== -1) {
      next[freeIdx] = k;
      placed.add(k);
    }
  };
  if (castleObj.garrisonHero?.id) placeFirstFree(makeSlotKey('hero', castleObj.garrisonHero.id));
  for (const s of castleObj.garrisonSupports) {
    if (s?.id) placeFirstFree(makeSlotKey('support', s.id));
  }
  castleObj.garrisonSlotOrder = next;
  return next;
}

/** 7 слотов гарнизона замка (как в HoMM3: герой + отряды существ с сохранением позиций) */
export function getCastleGarrisonSlots(castleObj) {
  ensureCastleState(castleObj);
  const order = syncCastleGarrisonSlotOrder(castleObj);
  const supMap = new Map((castleObj.garrisonSupports || []).map((u) => [u.id, u]));
  return order.map((key) => {
    if (!key) return null;
    if (key.startsWith('hero:') && castleObj.garrisonHero?.id === key.slice(5)) {
      return { kind: 'hero', id: castleObj.garrisonHero.id, hero: castleObj.garrisonHero };
    }
    if (key.startsWith('support:')) {
      const id = key.slice(8);
      const unit = supMap.get(id);
      return unit ? { kind: 'support', id, unit } : null;
    }
    return null;
  });
}

function mergeOrPushSupport(list, unit) {
  const existing = list.find((u) => u && u.typeId === unit.typeId);
  if (existing) {
    existing.count = Math.max(1, Number(existing.count || 1)) + Math.max(1, Number(unit.count || 1));
    return { merged: true, unit: existing };
  }
  list.push(unit);
  return { merged: false, unit };
}

/**
 * Перемещение/обмен/слияние слотов между гарнизоном замка ('garrison')
 * и отрядом у ворот ('visiting') — сохраняет пустые ячейки и не сдвигает остальных юнитов.
 */
export function transferCastleSlot(expedition, castleObj, fromRow, fromIdx, toRow, toIdx) {
  if (!castleObj || !castleObj.captured) return { ok: false, reason: 'Замок не захвачен.' };
  ensureCastleState(castleObj, expedition);
  const sq = getActiveSquad(expedition);
  if (!sq) return { ok: false, reason: 'Нет активного отряда.' };
  const f = Number(fromIdx);
  const t = Number(toIdx);
  if (!Number.isInteger(f) || !Number.isInteger(t) || f < 0 || t < 0 || f >= MAX_EXPEDITION_UNITS || t >= MAX_EXPEDITION_UNITS) {
    return { ok: false, reason: 'Неверный номер ячейки.' };
  }
  if (fromRow === toRow && f === t) return { ok: true, noop: true };

  const gSlots = getCastleGarrisonSlots(castleObj);
  const vSlots = getSquadSlots(sq).map((s) => {
    if (!s) return null;
    return s.kind === 'hero' ? { kind: 'hero', id: s.id, hero: s.data } : { kind: 'support', id: s.id, unit: s.data };
  });
  const gOrder = castleObj.garrisonSlotOrder;
  const vOrder = sq.slotOrder;

  const src = (fromRow === 'garrison' ? gSlots : vSlots)[f] || null;
  const dst = (toRow === 'garrison' ? gSlots : vSlots)[t] || null;
  if (!src) return { ok: false, reason: 'Исходный слот пуст.' };

  // Перестановка/слияние внутри отряда у ворот
  if (fromRow === 'visiting' && toRow === 'visiting') {
    if (src.kind === 'support' && dst && dst.kind === 'support' && src.unit.typeId === dst.unit.typeId) {
      const sIdx = sq.supportUnits.findIndex((u) => u.id === src.unit.id);
      if (sIdx !== -1) sq.supportUnits.splice(sIdx, 1);
      dst.unit.count = Math.max(1, Number(dst.unit.count || 1)) + Math.max(1, Number(src.unit.count || 1));
      vOrder[f] = null;
      syncSquadSlotOrder(sq);
      syncActiveSquadMirror(expedition);
      return { ok: true, action: 'merge', unit: dst.unit };
    }
    const mv = moveSquadSlot(sq, f, t);
    if (!mv.ok) return mv;
    syncActiveSquadMirror(expedition);
    return { ok: true, action: dst ? 'swap' : 'move' };
  }

  // Перестановка/слияние внутри гарнизона
  if (fromRow === 'garrison' && toRow === 'garrison') {
    if (src.kind === 'support' && dst && dst.kind === 'support' && src.unit.typeId === dst.unit.typeId) {
      const sIdx = castleObj.garrisonSupports.findIndex((u) => u.id === src.unit.id);
      if (sIdx !== -1) castleObj.garrisonSupports.splice(sIdx, 1);
      dst.unit.count = Math.max(1, Number(dst.unit.count || 1)) + Math.max(1, Number(src.unit.count || 1));
      gOrder[f] = null;
      syncCastleGarrisonSlotOrder(castleObj);
      return { ok: true, action: 'merge', unit: dst.unit };
    }
    const tmp = gOrder[t];
    gOrder[t] = gOrder[f];
    gOrder[f] = tmp;
    syncCastleGarrisonSlotOrder(castleObj);
    return { ok: true, action: dst ? 'swap' : 'move' };
  }

  // Слияние одинаковых существ между рядами (оставляет пустой слот в исходном ряду)
  if (src.kind === 'support' && dst && dst.kind === 'support' && src.unit.typeId === dst.unit.typeId) {
    const srcList = fromRow === 'garrison' ? castleObj.garrisonSupports : sq.supportUnits;
    const srcOrder = fromRow === 'garrison' ? gOrder : vOrder;
    const sIdx = srcList.findIndex((u) => u.id === src.unit.id);
    if (sIdx !== -1) srcList.splice(sIdx, 1);
    dst.unit.count = Math.max(1, Number(dst.unit.count || 1)) + Math.max(1, Number(src.unit.count || 1));
    srcOrder[f] = null;
    syncSquadSlotOrder(sq);
    syncCastleGarrisonSlotOrder(castleObj);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: 'merge', unit: dst.unit };
  }

  // Перемещение/обмен героя между рядами (без сдвига остальных слотов!)
  if (src.kind === 'hero' || (dst && dst.kind === 'hero')) {
    if (src.kind === 'hero' && fromRow === 'visiting' && toRow === 'garrison') {
      if (dst && dst.kind !== 'hero') {
        return { ok: false, reason: 'Нельзя поменять героя местами с отрядом существ.' };
      }
      if (dst && dst.kind === 'hero') {
        const visitingIdx = sq.heroes.findIndex((h) => h.id === src.hero.id);
        const gHero = castleObj.garrisonHero;
        castleObj.garrisonHero = src.hero;
        sq.heroes[visitingIdx] = gHero;
        vOrder[f] = makeSlotKey('hero', gHero.id);
        gOrder[t] = makeSlotKey('hero', src.hero.id);
        sq.name = sq.heroes[0]?.name || sq.name;
        syncSquadSlotOrder(sq);
        syncCastleGarrisonSlotOrder(castleObj);
        syncActiveSquadMirror(expedition);
        recalcCastleBonuses(expedition);
        expedition.log.unshift(`Обмен героями в «${castleObj.label}»: ${src.hero.name} ↔ ${gHero.name}.`);
        return { ok: true, action: 'swap_hero' };
      }
      if (castleObj.garrisonHero) {
        return { ok: false, reason: 'В гарнизоне уже есть герой (перетащите на него для обмена).' };
      }
      if ((sq.heroes?.length || 0) <= 1) {
        return { ok: false, reason: 'В отряде должен остаться хотя бы 1 герой (или обменяйте его с гарнизоном).' };
      }
      const visitingIdx = sq.heroes.findIndex((h) => h.id === src.hero.id);
      if (visitingIdx === -1) return { ok: false, reason: 'Герой не найден.' };
      const [movedHero] = sq.heroes.splice(visitingIdx, 1);
      castleObj.garrisonHero = movedHero;
      vOrder[f] = null;
      gOrder[t] = makeSlotKey('hero', movedHero.id);
      sq.name = sq.heroes[0]?.name || sq.name;
      syncSquadSlotOrder(sq);
      syncCastleGarrisonSlotOrder(castleObj);
      syncActiveSquadMirror(expedition);
      recalcCastleBonuses(expedition);
      expedition.log.unshift(`${movedHero.name} оставлен в гарнизоне замка «${castleObj.label}».`);
      return { ok: true, action: 'move_hero', hero: movedHero };
    }
    if (src.kind === 'hero' && fromRow === 'garrison' && toRow === 'visiting') {
      if (dst && dst.kind !== 'hero') {
        return { ok: false, reason: 'Нельзя поменять героя местами с отрядом существ.' };
      }
      if (dst && dst.kind === 'hero') {
        const visitingIdx = sq.heroes.findIndex((h) => h.id === dst.hero.id);
        const gHero = castleObj.garrisonHero;
        castleObj.garrisonHero = dst.hero;
        sq.heroes[visitingIdx] = gHero;
        vOrder[t] = makeSlotKey('hero', gHero.id);
        gOrder[f] = makeSlotKey('hero', dst.hero.id);
        sq.name = sq.heroes[0]?.name || sq.name;
        syncSquadSlotOrder(sq);
        syncCastleGarrisonSlotOrder(castleObj);
        syncActiveSquadMirror(expedition);
        recalcCastleBonuses(expedition);
        expedition.log.unshift(`Обмен героями в «${castleObj.label}»: ${gHero.name} ↔ ${dst.hero.name}.`);
        return { ok: true, action: 'swap_hero' };
      }
      const hero = castleObj.garrisonHero;
      castleObj.garrisonHero = null;
      sq.heroes.push(hero);
      gOrder[f] = null;
      vOrder[t] = makeSlotKey('hero', hero.id);
      sq.name = sq.heroes[0]?.name || sq.name;
      syncSquadSlotOrder(sq);
      syncCastleGarrisonSlotOrder(castleObj);
      syncActiveSquadMirror(expedition);
      recalcCastleBonuses(expedition);
      expedition.log.unshift(`${hero.name} вернулся в активный отряд из замка «${castleObj.label}».`);
      return { ok: true, action: 'move_hero', hero };
    }
    return { ok: false, reason: 'Нельзя поменять героя местами с отрядом существ.' };
  }

  // Перемещение или обмен существ между рядами (с точным сохранением индексов слотов!)
  const srcList = fromRow === 'garrison' ? castleObj.garrisonSupports : sq.supportUnits;
  const dstList = toRow === 'garrison' ? castleObj.garrisonSupports : sq.supportUnits;
  const srcOrder = fromRow === 'garrison' ? gOrder : vOrder;
  const dstOrder = toRow === 'garrison' ? gOrder : vOrder;
  if (!dst) {
    const sIdx = srcList.findIndex((u) => u.id === src.unit.id);
    if (sIdx === -1) return { ok: false, reason: 'Отряд не найден.' };
    const [moved] = srcList.splice(sIdx, 1);
    dstList.push(moved);
    srcOrder[f] = null;
    dstOrder[t] = makeSlotKey('support', moved.id);
    syncSquadSlotOrder(sq);
    syncCastleGarrisonSlotOrder(castleObj);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: 'move', unit: moved };
  }
  const sIdx = srcList.findIndex((u) => u.id === src.unit.id);
  const dIdx = dstList.findIndex((u) => u.id === dst.unit.id);
  if (sIdx !== -1 && dIdx !== -1) {
    const sUnit = srcList[sIdx];
    const dUnit = dstList[dIdx];
    srcList[sIdx] = dUnit;
    dstList[dIdx] = sUnit;
    srcOrder[f] = makeSlotKey('support', dUnit.id);
    dstOrder[t] = makeSlotKey('support', sUnit.id);
    syncSquadSlotOrder(sq);
    syncCastleGarrisonSlotOrder(castleObj);
    syncActiveSquadMirror(expedition);
    return { ok: true, action: 'swap' };
  }
  return { ok: true, noop: true };
}

export function swapCastleHeroes(expedition, castleObj) {
  if (!castleObj || !castleObj.captured) return { ok: false, reason: 'Замок не захвачен.' };
  const sq = getActiveSquad(expedition);
  if (!sq || !sq.heroes?.length) return { ok: false, reason: 'Нет активного героя.' };
  if (!castleObj.garrisonHero) {
    if (sq.heroes.length <= 1) return { ok: false, reason: 'В гарнизоне нет героя для обмена, а в отряде всего 1 герой.' };
    return assignHeroToCastle(expedition, castleObj, sq.heroes[sq.heroes.length - 1].id);
  }
  const vOrder = syncSquadSlotOrder(sq);
  const gOrder = syncCastleGarrisonSlotOrder(castleObj);
  const gHero = castleObj.garrisonHero;
  const vHero = sq.heroes[0];
  const vKey = makeSlotKey('hero', vHero.id);
  const gKey = makeSlotKey('hero', gHero.id);
  const vSlotIdx = vOrder.indexOf(vKey);
  const gSlotIdx = gOrder.indexOf(gKey);
  castleObj.garrisonHero = vHero;
  sq.heroes[0] = gHero;
  if (vSlotIdx !== -1) vOrder[vSlotIdx] = gKey;
  if (gSlotIdx !== -1) gOrder[gSlotIdx] = vKey;
  sq.name = gHero.name;
  syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  syncActiveSquadMirror(expedition);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`Обмен героями в «${castleObj.label}»: ${vHero.name} ↔ ${gHero.name}.`);
  return { ok: true, visitingHero: gHero, garrisonHero: vHero };
}

export function storeAllCreaturesInCastle(expedition, castleObj) {
  if (!castleObj || !castleObj.captured) return { ok: false, reason: 'Замок не захвачен.' };
  ensureCastleState(castleObj, expedition);
  const sq = getActiveSquad(expedition);
  if (!sq || !sq.supportUnits?.length) return { ok: false, reason: 'В отряде нет существ для передачи.' };
  const vOrder = syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  let moved = 0;
  const remaining = [];
  for (const su of sq.supportUnits) {
    const canMerge = castleObj.garrisonSupports.some((u) => u.typeId === su.typeId);
    const usedSlots = (castleObj.garrisonHero ? 1 : 0) + castleObj.garrisonSupports.length;
    if (canMerge || usedSlots < MAX_EXPEDITION_UNITS) {
      mergeOrPushSupport(castleObj.garrisonSupports, su);
      const oldSlot = vOrder.indexOf(makeSlotKey('support', su.id));
      if (oldSlot !== -1) vOrder[oldSlot] = null;
      moved += 1;
    } else {
      remaining.push(su);
    }
  }
  sq.supportUnits = remaining;
  syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  syncActiveSquadMirror(expedition);
  if (moved > 0) expedition.log.unshift(`В гарнизон замка «${castleObj.label}» оставлено отрядов: ${moved}.`);
  return { ok: moved > 0, moved, reason: moved > 0 ? null : 'Гарнизон заполнен.' };
}

export function takeAllCreaturesFromCastle(expedition, castleObj) {
  if (!castleObj || !castleObj.captured) return { ok: false, reason: 'Замок не захвачен.' };
  ensureCastleState(castleObj, expedition);
  const sq = getActiveSquad(expedition);
  if (!sq) return { ok: false, reason: 'Нет активного отряда.' };
  if (!castleObj.garrisonSupports.length) return { ok: false, reason: 'В гарнизоне нет существ.' };
  const gOrder = syncCastleGarrisonSlotOrder(castleObj);
  syncSquadSlotOrder(sq);
  let moved = 0;
  const remaining = [];
  for (const su of castleObj.garrisonSupports) {
    const canMerge = sq.supportUnits.some((u) => u.typeId === su.typeId);
    const usedSlots = (sq.heroes?.length || 0) + sq.supportUnits.length;
    if (canMerge || usedSlots < MAX_EXPEDITION_UNITS) {
      mergeOrPushSupport(sq.supportUnits, su);
      const oldSlot = gOrder.indexOf(makeSlotKey('support', su.id));
      if (oldSlot !== -1) gOrder[oldSlot] = null;
      moved += 1;
    } else {
      remaining.push(su);
    }
  }
  castleObj.garrisonSupports = remaining;
  syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  syncActiveSquadMirror(expedition);
  if (moved > 0) expedition.log.unshift(`Из гарнизона замка «${castleObj.label}» забрано отрядов: ${moved}.`);
  return { ok: moved > 0, moved, reason: moved > 0 ? null : 'В отряде нет свободных ячеек.' };
}

export function assignHeroToCastle(expedition, castleObj, heroId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  if (castleObj.garrisonHero) {
    return { ok: false, reason: 'В гарнизоне уже есть герой.' };
  }
  const sq = getActiveSquad(expedition);
  if (!sq || sq.heroes.length <= 1) {
    return { ok: false, reason: 'В отряде должен остаться минимум 1 герой.' };
  }
  const idx = sq.heroes.findIndex((h) => h.id === heroId);
  if (idx === -1) return { ok: false, reason: 'Герой не найден.' };

  const vOrder = syncSquadSlotOrder(sq);
  const oldSlot = vOrder.indexOf(makeSlotKey('hero', heroId));
  const [hero] = sq.heroes.splice(idx, 1);
  if (oldSlot !== -1) vOrder[oldSlot] = null;
  sq.name = sq.heroes[0]?.name || sq.name;
  castleObj.garrisonHero = hero;
  syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  syncActiveSquadMirror(expedition);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`${hero.name} оставлен в гарнизоне замка «${castleObj.label}».`);
  return { ok: true, hero };
}

export function retrieveHeroFromCastle(expedition, castleObj) {
  if (!castleObj || !castleObj.garrisonHero) {
    return { ok: false, reason: 'Гарнизон пуст.' };
  }
  const sq = getActiveSquad(expedition);
  if (!sq) return { ok: false, reason: 'Нет активного отряда.' };
  const gOrder = syncCastleGarrisonSlotOrder(castleObj);
  const hero = castleObj.garrisonHero;
  const oldSlot = gOrder.indexOf(makeSlotKey('hero', hero.id));
  if (oldSlot !== -1) gOrder[oldSlot] = null;
  castleObj.garrisonHero = null;
  sq.heroes.push(hero);
  syncSquadSlotOrder(sq);
  syncCastleGarrisonSlotOrder(castleObj);
  syncActiveSquadMirror(expedition);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`${hero.name} вернулся в активный отряд из замка «${castleObj.label}».`);
  return { ok: true, hero };
}

export function getSquadMaxMovePoints(expedition, squad) {
  const castles = getCapturedCastles(expedition);
  let bonusMove = expedition.bonusMovePerm || 0;
  for (const c of castles) {
    if (c.level >= 2) bonusMove += 1;
  }
  const skillMove = getSquadGlobalBonuses(squad?.heroes || []).mapSpeed;
  return BASE_MOVE_POINTS + Math.min(6, bonusMove) + skillMove;
}

export function endExpeditionTurn(expedition) {
  if (expedition.hotseat && expedition.hotseatTurn === 'p1') {
    expedition.hotseatTurn = 'p2';
    const p2Squads = (expedition.squads || []).filter((s) => (s.owner || 'p1') === 'p2');
    for (const sq of p2Squads) {
      const maxMove = BASE_MOVE_POINTS + Math.min(6, expedition.bonusMovePerm || 0) + getSquadGlobalBonuses(sq.heroes || []).mapSpeed;
      sq.maxMovePoints = maxMove;
      sq.movePoints = maxMove;
    }
    if (p2Squads[0]) {
      expedition.activeSquadId = p2Squads[0].id;
      expedition.selectedTile = { x: p2Squads[0].x, y: p2Squads[0].y };
      if (expedition.camera) {
        expedition.camera.x = p2Squads[0].x;
        expedition.camera.y = p2Squads[0].y;
      }
    }
    syncActiveSquadMirror(expedition);
    const date = getCalendarDate(expedition.turn);
    expedition.log.unshift(`Нед. ${date.week}, День ${date.day}. Ход Игрока 2.`);
    if (expedition.log.length > 24) expedition.log.length = 24;
    return { income: 0, healPct: 0, newWeek: false, date, hotseatNextPlayer: 'p2' };
  }

  expedition.turn += 1;
  if (expedition.hotseat) expedition.hotseatTurn = 'p1';
  const date = getCalendarDate(expedition.turn);
  const castles = getCapturedCastles(expedition);
  const mines = getCapturedMines(expedition);
  let income = 0;
  let castleWoodIncome = 0;
  let castleMetalIncome = 0;
  let sulfurIncome = 0;
  let crystalsIncome = 0;
  let mercuryIncome = 0;
  let gemsIncome = 0;
  let bonusMove = expedition.bonusMovePerm || 0;

  for (const c of castles) {
    ensureCastleState(c, expedition);
    income += c.income;
    castleWoodIncome += 1 + (c.townHall.level >= 3 ? 1 : 0);
    castleMetalIncome += 1 + (c.townHall.level >= 3 ? 1 : 0);
    if (c.garrisonHero) {
      income += 22 + c.garrisonHero.level * 8;
    }
    if (c.level >= 2 || c.townHall.level >= 2) bonusMove += 1;
  }
  for (const m of mines) {
    const resKey = m.resource || 'gold';
    const amt = m.income || (resKey === 'gold' ? 45 : 1);
    if (resKey === 'gold') income += amt;
    else if (resKey === 'wood') castleWoodIncome += amt;
    else if (resKey === 'metal') castleMetalIncome += amt;
    else if (resKey === 'sulfur') sulfurIncome += amt;
    else if (resKey === 'crystals') crystalsIncome += amt;
    else if (resKey === 'mercury') mercuryIncome += amt;
    else if (resKey === 'gems') gemsIncome += amt;
  }

  let newWeek = false;
  if (date.day === 1 && expedition.turn > 1) {
    newWeek = true;
    for (const d of getDwellings(expedition)) {
      d.stock = (d.stock || 0) + (d.weeklyGrowth || 2);
    }
    for (const c of castles) {
      if (!c.dwellings || typeof c.dwellings !== 'object') continue;
      for (const cd of Object.values(c.dwellings)) {
        if (cd && cd.built) {
          cd.stock = (cd.stock || 0) + (cd.weeklyGrowth || 1);
        }
      }
    }
  }

  const allExpHeroes = getAllExpeditionHeroes(expedition);
  const globalSum = getSquadGlobalBonuses(allExpHeroes);
  income += globalSum.gold;
  const woodIncome = castleWoodIncome + globalSum.wood;
  const metalIncome = castleMetalIncome + globalSum.metal;
  sulfurIncome += globalSum.sulfur;
  crystalsIncome += globalSum.crystals;
  mercuryIncome += globalSum.mercury;
  gemsIncome += globalSum.gems;

  expedition.localGold = (expedition.localGold || 0) + income;
  expedition.wood = (expedition.wood || 0) + woodIncome;
  expedition.metal = (expedition.metal || 0) + metalIncome;
  expedition.sulfur = (expedition.sulfur || 0) + sulfurIncome;
  expedition.crystals = (expedition.crystals || 0) + crystalsIncome;
  expedition.mercury = (expedition.mercury || 0) + mercuryIncome;
  expedition.gems = (expedition.gems || 0) + gemsIncome;

  const castleMageMap = new Map();
  const castleInfirmaryMap = new Map();
  for (const c of castles) {
    const mLv = c.mageGuild?.level || 0;
    if (mLv > 0 && c.x != null && c.y != null) {
      castleMageMap.set(`${c.x},${c.y}`, mLv * 10);
    }
    const iLv = c.infirmary?.level || 0;
    if (iLv > 0 && c.x != null && c.y != null) {
      castleInfirmaryMap.set(`${c.x},${c.y}`, iLv * 10);
    }
  }

  const applyHeroTurnRegen = (h, extraMp = 0, extraHp = 0) => {
    const stats = getHeroTotalStats(h);
    const maxHp = Math.max(1, stats.hp);
    const maxMp = Math.max(0, stats.mp);
    const gb = getHeroGlobalSkillBonuses(h);
    const nextHp = Math.min(maxHp, getHeroCurrentHp(h, maxHp) + gb.hpRegen + extraHp);
    const nextMp = Math.min(maxMp, getHeroCurrentMp(h, maxMp) + gb.mpRegen + extraMp);
    h.currentHp = nextHp;
    h.currentHpRatio = nextHp / maxHp;
    h.currentMp = nextMp;
  };

  // Восстанавливаем очки хода и применяем регенерацию от глобальных навыков, а также от Гильдии магов/Лазарета внутри замка.
  for (const sq of expedition.squads || []) {
    const sqMaxMove = BASE_MOVE_POINTS + Math.min(6, bonusMove) + getSquadGlobalBonuses(sq.heroes || []).mapSpeed;
    sq.maxMovePoints = sqMaxMove;
    sq.movePoints = sqMaxMove;
    const castleMpBonus = castleMageMap.get(`${sq.x},${sq.y}`) || 0;
    const castleHpBonus = castleInfirmaryMap.get(`${sq.x},${sq.y}`) || 0;
    for (const h of sq.heroes || []) {
      applyHeroTurnRegen(h, castleMpBonus, castleHpBonus);
    }
  }
  for (const c of castles) {
    if (c.garrisonHero) {
      applyHeroTurnRegen(c.garrisonHero, (c.mageGuild?.level || 0) * 10, (c.infirmary?.level || 0) * 10);
    }
  }
  if (expedition.hotseat) {
    const p1Squads = (expedition.squads || []).filter((s) => (s.owner || 'p1') === 'p1');
    if (p1Squads[0]) {
      expedition.activeSquadId = p1Squads[0].id;
      expedition.selectedTile = { x: p1Squads[0].x, y: p1Squads[0].y };
      if (expedition.camera) {
        expedition.camera.x = p1Squads[0].x;
        expedition.camera.y = p1Squads[0].y;
      }
    }
  }
  syncActiveSquadMirror(expedition);

  const incomeParts = [];
  if (income > 0) incomeParts.push(`+${income} зол.`);
  if (woodIncome > 0) incomeParts.push(`+${woodIncome} дер.`);
  if (metalIncome > 0) incomeParts.push(`+${metalIncome} мет.`);
  if (sulfurIncome > 0) incomeParts.push(`+${sulfurIncome} серы`);
  if (crystalsIncome > 0) incomeParts.push(`+${crystalsIncome} крис.`);
  if (mercuryIncome > 0) incomeParts.push(`+${mercuryIncome} ртути`);
  if (gemsIncome > 0) incomeParts.push(`+${gemsIncome} сам.`);
  const weekNote = newWeek ? ' Новая неделя — прирост существ в жилищах!' : '';
  const msg = expedition.hotseat
    ? `Нед. ${date.week}, День ${date.day}. Ход Игрока 1.${weekNote}`
    : incomeParts.length > 0
      ? `Нед. ${date.week}, День ${date.day}. Доход: ${incomeParts.join(', ')}.${weekNote}`
      : `Нед. ${date.week}, День ${date.day}. Очки хода всех отрядов восстановлены.${weekNote}`;
  expedition.log.unshift(msg);
  if (expedition.log.length > 24) expedition.log.length = 24;
  return {
    income,
    woodIncome,
    metalIncome,
    sulfurIncome,
    crystalsIncome,
    mercuryIncome,
    gemsIncome,
    healPct: 0,
    newWeek,
    date,
    hotseatNextPlayer: expedition.hotseat ? 'p1' : null,
  };
}

export function sellFieldItem(expedition, itemId) {
  const idx = expedition.fieldLoot.findIndex((it) => it.id === itemId);
  if (idx === -1) return null;
  const [item] = expedition.fieldLoot.splice(idx, 1);
  expedition.localGold += item.mapValue;
  expedition.log.unshift(`Продано: ${item.name} (+${item.mapValue} золота карты).`);
  return item;
}

export function moveItemToExtractSlot(expedition, itemId) {
  if (expedition.extractSlots.length >= MAX_EXTRACT_SLOTS) {
    return { ok: false, reason: 'Все 3 слота выноса заняты.' };
  }
  const idx = expedition.fieldLoot.findIndex((it) => it.id === itemId);
  if (idx === -1) return { ok: false, reason: 'Предмет не найден.' };
  const [item] = expedition.fieldLoot.splice(idx, 1);
  expedition.extractSlots.push(item);
  expedition.log.unshift(`В слот выноса добавлено: ${item.name}.`);
  return { ok: true, item };
}

export function moveItemToFieldLoot(expedition, itemId) {
  const idx = expedition.extractSlots.findIndex((it) => it.id === itemId);
  if (idx === -1) return { ok: false };
  const [item] = expedition.extractSlots.splice(idx, 1);
  expedition.fieldLoot.push(item);
  return { ok: true, item };
}

export function hireSupportUnit(expedition, unitTypeId, discountPct = 0, specRank = 0) {
  const tpl = getCreatureTemplate(unitTypeId);
  if (!tpl) return { ok: false, reason: 'Неизвестный юнит.' };
  const finalCost = Math.max(20, Math.round(tpl.cost * (1 - discountPct)));
  if (expedition.localGold < finalCost) {
    return { ok: false, reason: 'Недостаточно золота карты.' };
  }
  const sq = getActiveSquad(expedition);
  if (!sq) return { ok: false, reason: 'Нет активного отряда.' };

  const existing = sq.supportUnits.find((u) => u.typeId === tpl.id);
  if (existing) {
    expedition.localGold -= finalCost;
    existing.count = Math.max(1, Number(existing.count || 1)) + 1;
    if (specRank > (existing.specRank || 0)) existing.specRank = specRank;
    syncActiveSquadMirror(expedition);
    expedition.log.unshift(`Пополнен стек: ${tpl.name} ×${existing.count} (-${finalCost} зол.).`);
    return { ok: true, unit: existing, merged: true };
  }

  const totalCap = Math.max(0, MAX_EXPEDITION_UNITS - (sq.heroes?.length || 0));
  const effectiveCap = Math.min(MAX_SUPPORT_UNITS, totalCap);
  if (sq.supportUnits.length >= effectiveCap) {
    return {
      ok: false,
      reason: `Лимит ячеек отряда: ${MAX_EXPEDITION_UNITS} (${sq.heroes.length} гер. + ${sq.supportUnits.length} стек. существ).`,
    };
  }
  expedition.localGold -= finalCost;
  const unit = {
    id: makeId('sup'),
    typeId: tpl.id,
    name: tpl.name,
    count: 1,
    specRank,
  };
  sq.supportUnits.push(unit);
  syncActiveSquadMirror(expedition);
  expedition.log.unshift(`Нанят стек поддержки: ${tpl.name} (-${finalCost} зол.).`);
  return { ok: true, unit, merged: false };
}

export function hireFromDwelling(expedition, dwellingObj) {
  if (!dwellingObj || dwellingObj.type !== OBJECT_TYPES.DWELLING) {
    return { ok: false, reason: 'Жилище недоступно.' };
  }
  if ((dwellingObj.stock || 0) <= 0) {
    return { ok: false, reason: 'В жилище сейчас нет доступных бойцов — ждите новой недели.' };
  }
  const res = hireSupportUnit(expedition, dwellingObj.unitTypeId, 0.15, 0);
  if (!res.ok) return res;
  dwellingObj.stock = Math.max(0, (dwellingObj.stock || 0) - 1);
  return res;
}

export function buildCastleDwelling(expedition, castleObj, unitTypeId) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const d = castleObj.dwellings?.[unitTypeId];
  if (!d) {
    return { ok: false, reason: 'Постройка недоступна.' };
  }
  if (d.built) {
    return { ok: false, reason: 'Постройка уже возведена.' };
  }
  ensureCastleState(castleObj, expedition);
  const check = checkResourceCost(expedition, d.buildCost);
  if (!check.ok) return check;
  spendResourceCost(expedition, d.buildCost);
  d.built = true;
  d.level = 1;
  d.stock = Math.max(d.stock || 0, d.weeklyGrowth || 1);
  expedition.log.unshift(`В замке «${castleObj.label}» построено: ${d.name} (+${d.stock} ${d.unitName} к найму).`);
  return { ok: true, dwelling: d };
}

export function hireCastleCreature(expedition, castleObj, unitTypeId, qty = 1) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const d = castleObj.dwellings?.[unitTypeId];
  if (!d || !d.built) {
    return { ok: false, reason: 'Сначала постройте жилище этого существа.' };
  }
  const stock = Math.max(0, Math.floor(Number(d.stock || 0)));
  if (stock <= 0) {
    return { ok: false, reason: 'Запас существ исчерпан — ждите новой недели.' };
  }
  const tpl = getCreatureTemplate(unitTypeId);
  if (!tpl) return { ok: false, reason: 'Неизвестное существо.' };
  const unitCost = Math.max(15, Number(d.unitCost || tpl.cost || 35));
  const maxByGold = Math.floor((expedition.localGold || 0) / unitCost);
  const desired = qty === 'max' ? stock : Math.max(1, Math.floor(Number(qty || 1)));
  const count = Math.min(stock, desired, maxByGold);
  if (count <= 0) {
    return { ok: false, reason: `Недостаточно золота (${unitCost} зол. за ед.).` };
  }

  const sq = getActiveSquad(expedition);
  if (!sq) return { ok: false, reason: 'Нет активного отряда.' };

  let hired = 0;
  let lastUnit = null;
  let merged = false;
  for (let i = 0; i < count; i++) {
    const res = hireSupportUnit(expedition, unitTypeId, 0, 0);
    if (!res.ok) {
      if (hired === 0) return res;
      break;
    }
    hired += 1;
    lastUnit = res.unit;
    merged = merged || Boolean(res.merged);
  }
  d.stock = Math.max(0, stock - hired);
  if (hired > 1) {
    expedition.log.unshift(`В замке «${castleObj.label}» нанято: ${tpl.name} ×${hired}.`);
  }
  return { ok: true, count: hired, unit: lastUnit, merged, dwelling: d };
}

export function dismissSupportUnit(expedition, unitId) {
  const sq = getActiveSquad(expedition);
  if (!sq) return false;
  const idx = sq.supportUnits.findIndex((u) => u.id === unitId);
  if (idx === -1) return false;
  const [removed] = sq.supportUnits.splice(idx, 1);
  syncActiveSquadMirror(expedition);
  expedition.log.unshift(`Отпущен юнит поддержки: ${removed.name}.`);
  return true;
}

export function upgradeCastle(expedition, castleObj) {
  if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
    return { ok: false, reason: 'Замок не захвачен.' };
  }
  const cost = Math.max(10, Math.round(Number(castleObj.upgradeCost || 120)));
  if (expedition.localGold < cost) {
    return { ok: false, reason: 'Недостаточно золота карты.' };
  }
  expedition.localGold -= cost;
  castleObj.level = Math.max(1, Number(castleObj.level || 1)) + 1;
  castleObj.upgradeCost = Math.round(cost * 1.45);
  const fort = getCastleFortificationSpec(castleObj.level);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`Укрепления замка «${castleObj.label}» улучшены до ур. ${castleObj.level}: ${fort.name}.`);
  return { ok: true, fortification: fort };
}

export function getRivalFactionById(expedition, factionId) {
  if (!expedition || !factionId) return null;
  return (expedition.rivalFactions || []).find((f) => f && f.id === factionId) || null;
}

export function applyChestReward(expedition, reward) {
  if (!expedition || !reward) return { ok: false, message: 'Сундук пуст.' };
  const sq = getActiveSquad(expedition);
  if (reward.kind === 'gold') {
    const amount = Math.max(10, Math.round(Number(reward.amount || 100)));
    expedition.localGold = (expedition.localGold || 0) + amount;
    const msg = `+${amount} золота карты`;
    expedition.log.unshift(`Сундук: ${msg}.`);
    return { ok: true, kind: 'gold', message: msg, amount };
  }
  if (reward.kind === 'resources') {
    const parts = [];
    for (const key of EXPEDITION_RESOURCE_KEYS) {
      const amt = Math.max(0, Math.floor(Number(reward.resources?.[key] || 0)));
      if (amt <= 0) continue;
      if (key === 'gold') expedition.localGold = (expedition.localGold || 0) + amt;
      else expedition[key] = (expedition[key] || 0) + amt;
      const meta = RESOURCE_META[key];
      parts.push(`+${amt} ${meta.short.toLowerCase()}`);
    }
    const msg = parts.length ? parts.join(', ') : '+1 дер.';
    expedition.log.unshift(`Сундук: ресурсы (${msg}).`);
    return { ok: true, kind: 'resources', message: msg };
  }
  if (reward.kind === 'creatures') {
    const tpl = getCreatureTemplate(reward.unitTypeId);
    const count = Math.max(1, Math.floor(Number(reward.count || 1)));
    const name = tpl?.name || reward.unitName || 'Боец';
    if (!sq) return { ok: false, message: 'Нет активного отряда.' };
    const existing = sq.supportUnits.find((u) => u.typeId === reward.unitTypeId);
    if (existing) {
      existing.count = Math.max(1, Number(existing.count || 1)) + count;
      syncActiveSquadMirror(expedition);
      const msg = `к отряду присоединились: ${name} ×${count}`;
      expedition.log.unshift(`Сундук: ${msg}.`);
      return { ok: true, kind: 'creatures', merged: true, message: msg };
    }
    const usedSlots = (sq.heroes?.length || 0) + (sq.supportUnits?.length || 0);
    if (usedSlots >= MAX_EXPEDITION_UNITS) {
      const goldFallback = Math.max(50, Math.round((tpl?.cost || 45) * count * 0.65));
      expedition.localGold = (expedition.localGold || 0) + goldFallback;
      const msg = `нет места в отряде — продано за +${goldFallback} зол.`;
      expedition.log.unshift(`Сундук: ${name} ×${count} (${msg}).`);
      return { ok: true, kind: 'gold', message: msg, amount: goldFallback };
    }
    sq.supportUnits.push({
      id: makeId('sup'),
      typeId: reward.unitTypeId,
      name,
      count,
      role: tpl?.role || 'Поддержка',
      color: tpl?.color || '#c89a44',
    });
    syncSquadSlotOrder(sq);
    syncActiveSquadMirror(expedition);
    const msg = `к отряду присоединились: ${name} ×${count}`;
    expedition.log.unshift(`Сундук: ${msg}.`);
    return { ok: true, kind: 'creatures', merged: false, message: msg };
  }
  if (reward.kind === 'xp') {
    const heroes = sq?.heroes || [];
    const totalXp = Math.max(1, Math.round(Number(reward.amount || xpToNextLevel(1))));
    if (!heroes.length) return { ok: false, message: 'В отряде нет героев.' };
    const baseShare = Math.floor(totalXp / heroes.length);
    let rem = totalXp - baseShare * heroes.length;
    let totalLevels = 0;
    const perHero = [];
    for (const h of heroes) {
      const share = baseShare + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      const res = applyHeroXp(h, share);
      totalLevels += res.levelsGained;
      perHero.push(`${h.name} +${share}`);
    }
    const lvNote = totalLevels > 0 ? ` (новые уровни: ${totalLevels})` : '';
    const msg = `+${totalXp} опыта поровну (${perHero.join(', ')})${lvNote}`;
    expedition.log.unshift(`Сундук: ${msg}.`);
    return { ok: true, kind: 'xp', message: msg, totalXp, totalLevels };
  }
  return { ok: false, message: 'Неизвестная награда.' };
}
