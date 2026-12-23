import {
  BASE_MOVE_POINTS,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  MAX_SUPPORT_UNITS,
  OBJECT_TYPES,
  getCreatureTemplate,
} from './constants.js';
import { getCalendarDate, getTileMoveCost, isPassable, revealTilesAround } from './mapGen.js';
import { getHeroCurrentHp, getHeroCurrentMp, getHeroTotalStats } from './formulas.js';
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
  if (!Array.isArray(expedition.squads) || expedition.squads.length === 0) {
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
  let active = expedition.squads.find((s) => s.id === expedition.activeSquadId);
  if (!active) {
    active = expedition.squads[0];
    expedition.activeSquadId = active.id;
  }
  return active;
}

export function syncActiveSquadMirror(expedition) {
  const sq = getActiveSquad(expedition);
  if (!sq) return null;
  expedition.heroes = sq.heroes;
  expedition.supportUnits = sq.supportUnits;
  expedition.heroPos = { x: sq.x, y: sq.y };
  expedition.movePoints = sq.movePoints;
  expedition.maxMovePoints = sq.maxMovePoints;
  expedition.maxSupportUnits = Math.max(sq.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - sq.heroes.length));
  return sq;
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
      (obj.type === OBJECT_TYPES.CASTLE && !obj.captured))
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

function octileHeuristic(ax, ay, bx, by) {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  // Минимальная стоимость шага по дороге = 0.75
  return (Math.max(dx, dy) + (1.41 - 1) * Math.min(dx, dy)) * 0.75;
}

/**
 * Поиск кратчайшего 8-направленного пути (HoMM3 A*) с учётом дорог, лесов и диагоналей ×1.41.
 */
export function findMapPath(expedition, targetX, targetY, fromSquad = null) {
  const sq = fromSquad || getActiveSquad(expedition);
  if (!sq || !expedition) return null;
  const cols = expedition.cols;
  const rows = expedition.rows;
  if (targetX < 0 || targetY < 0 || targetX >= cols || targetY >= rows) return null;
  if (sq.x === targetX && sq.y === targetY) return { path: [], cost: 0 };
  const targetTile = expedition.tiles[targetY][targetX];
  if (!isPassable(targetTile)) return null;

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
  const maxIterations = Math.min(18000, size * 2);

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

    // Не проходим сквозь живых врагов или незахваченные замки, кроме конечной цели
    if (cur.idx !== startIdx) {
      const curObj = expedition.tiles[cur.y][cur.x].object;
      const isBlockedByEncounter =
        curObj &&
        ((curObj.type === OBJECT_TYPES.ENEMY && !curObj.cleared) ||
          (curObj.type === OBJECT_TYPES.CASTLE && !curObj.captured));
      if (isBlockedByEncounter) continue;
    }

    for (let dIdx = 0; dIdx < DIRS_8.length; dIdx++) {
      const d = DIRS_8[dIdx];
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nextIdx = ny * cols + nx;
      if (closed[nextIdx]) continue;
      const nextTile = expedition.tiles[ny][nx];
      if (!isPassable(nextTile)) continue;

      // Запрет «протискивания» по диагонали между двумя горами/водой
      if (d.dx !== 0 && d.dy !== 0) {
        const side1 = expedition.tiles[cur.y][nx];
        const side2 = expedition.tiles[ny][cur.x];
        if (!isPassable(side1) && !isPassable(side2)) continue;
      }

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

  const [hero] = sq.heroes.splice(idx, 1);
  sq.name = sq.heroes[0]?.name || sq.name;
  castleObj.garrisonHero = hero;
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
  const hero = castleObj.garrisonHero;
  castleObj.garrisonHero = null;
  sq.heroes.push(hero);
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
  let bonusMove = expedition.bonusMovePerm || 0;
  let healPct = 0;

  for (const c of castles) {
    income += c.income;
    castleWoodIncome += 1 + (c.level >= 3 ? 1 : 0);
    castleMetalIncome += 1 + (c.level >= 3 ? 1 : 0);
    if (c.garrisonHero) {
      income += 22 + c.garrisonHero.level * 8;
    }
    if (c.level >= 2) bonusMove += 1;
    healPct += 0.12 * c.level + (c.garrisonHero ? 0.06 : 0);
  }
  for (const m of mines) {
    income += m.income || 45;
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

  expedition.localGold = (expedition.localGold || 0) + income;
  expedition.wood = (expedition.wood || 0) + woodIncome;
  expedition.metal = (expedition.metal || 0) + metalIncome;

  const applyHeroTurnRegen = (h) => {
    const stats = getHeroTotalStats(h);
    const maxHp = Math.max(1, stats.hp);
    const maxMp = Math.max(0, stats.mp);
    const gb = getHeroGlobalSkillBonuses(h);
    const castleHeal = healPct > 0 ? Math.round(maxHp * healPct) : 0;
    const nextHp = Math.min(maxHp, getHeroCurrentHp(h, maxHp) + gb.hpRegen + castleHeal);
    const nextMp = Math.min(maxMp, getHeroCurrentMp(h, maxMp) + gb.mpRegen);
    h.currentHp = nextHp;
    h.currentHpRatio = nextHp / maxHp;
    h.currentMp = nextMp;
  };

  // Восстанавливаем очки хода и применяем регенерацию от навыков/замков ВСЕМ отрядам на карте!
  for (const sq of expedition.squads || []) {
    const sqMaxMove = BASE_MOVE_POINTS + Math.min(6, bonusMove) + getSquadGlobalBonuses(sq.heroes || []).mapSpeed;
    sq.maxMovePoints = sqMaxMove;
    sq.movePoints = sqMaxMove;
    for (const h of sq.heroes || []) {
      applyHeroTurnRegen(h);
    }
  }
  for (const c of castles) {
    if (c.garrisonHero) applyHeroTurnRegen(c.garrisonHero);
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
  const weekNote = newWeek ? ' Новая неделя — прирост существ в жилищах!' : '';
  const msg = expedition.hotseat
    ? `Нед. ${date.week}, День ${date.day}. Ход Игрока 1.${weekNote}`
    : incomeParts.length > 0
      ? `Нед. ${date.week}, День ${date.day}. Доход: ${incomeParts.join(', ')}.${weekNote}`
      : `Нед. ${date.week}, День ${date.day}. Очки хода всех отрядов восстановлены.${weekNote}`;
  expedition.log.unshift(msg);
  if (expedition.log.length > 24) expedition.log.length = 24;
  return { income, woodIncome, metalIncome, healPct, newWeek, date, hotseatNextPlayer: expedition.hotseat ? 'p1' : null };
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
  const goldCost = d.buildCost?.gold || 0;
  const woodCost = d.buildCost?.wood || 0;
  const metalCost = d.buildCost?.metal || 0;
  if ((expedition.localGold || 0) < goldCost) {
    return { ok: false, reason: `Недостаточно золота (${goldCost} зол.).` };
  }
  if ((expedition.wood || 0) < woodCost) {
    return { ok: false, reason: `Недостаточно дерева (${woodCost} дер.).` };
  }
  if ((expedition.metal || 0) < metalCost) {
    return { ok: false, reason: `Недостаточно металла (${metalCost} мет.).` };
  }
  expedition.localGold -= goldCost;
  expedition.wood = (expedition.wood || 0) - woodCost;
  expedition.metal = (expedition.metal || 0) - metalCost;
  d.built = true;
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
  if (expedition.localGold < castleObj.upgradeCost) {
    return { ok: false, reason: 'Недостаточно золота карты.' };
  }
  expedition.localGold -= castleObj.upgradeCost;
  castleObj.level += 1;
  castleObj.income += 25;
  castleObj.upgradeCost = Math.round(castleObj.upgradeCost * 1.45);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`Замок «${castleObj.label}» улучшен до ур. ${castleObj.level}.`);
  return { ok: true };
}
