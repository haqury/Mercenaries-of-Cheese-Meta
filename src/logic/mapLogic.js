import {
  BASE_MOVE_POINTS,
  MAP_COLS,
  MAP_ROWS,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  MAX_SUPPORT_UNITS,
  OBJECT_TYPES,
  SUPPORT_UNIT_TYPES,
} from './constants.js';
import { getTileMoveCost, isPassable } from './mapGen.js';
import { makeId } from './rng.js';

const DIRS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

export function inMapBounds(x, y) {
  return x >= 0 && y >= 0 && x < MAP_COLS && y < MAP_ROWS;
}

/**
 * Поиск кратчайшего пути по стоимости хода (алгоритм Дейкстры для 14x10).
 */
export function findMapPath(expedition, targetX, targetY) {
  const start = expedition.heroPos;
  if (!inMapBounds(targetX, targetY)) return null;
  if (start.x === targetX && start.y === targetY) return { path: [], cost: 0 };
  const targetTile = expedition.tiles[targetY][targetX];
  if (!isPassable(targetTile)) return null;

  const dist = new Map();
  const prev = new Map();
  const key = (x, y) => `${x},${y}`;
  const queue = [{ x: start.x, y: start.y, cost: 0 }];
  dist.set(key(start.x, start.y), 0);

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.x === targetX && cur.y === targetY) {
      const path = [];
      let k = key(targetX, targetY);
      while (prev.has(k)) {
        const [px, py] = k.split(',').map(Number);
        path.unshift({ x: px, y: py });
        k = prev.get(k);
      }
      return { path, cost: cur.cost };
    }

    if (cur.cost > (dist.get(key(cur.x, cur.y)) ?? Infinity)) continue;

    // Не проходим сквозь живых врагов или незахваченные замки, кроме конечной цели
    const curObj = expedition.tiles[cur.y][cur.x].object;
    const isBlockedByEncounter =
      !(cur.x === start.x && cur.y === start.y) &&
      curObj &&
      ((curObj.type === OBJECT_TYPES.ENEMY && !curObj.cleared) ||
        (curObj.type === OBJECT_TYPES.CASTLE && !curObj.captured));
    if (isBlockedByEncounter) continue;

    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inMapBounds(nx, ny)) continue;
      const nextTile = expedition.tiles[ny][nx];
      if (!isPassable(nextTile)) continue;
      const stepCost = getTileMoveCost(nextTile);
      const nextCost = cur.cost + stepCost;
      const nk = key(nx, ny);
      if (nextCost < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nextCost);
        prev.set(nk, key(cur.x, cur.y));
        queue.push({ x: nx, y: ny, cost: nextCost });
      }
    }
  }

  return null;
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

export function recalcCastleBonuses(expedition) {
  const castles = getCapturedCastles(expedition);
  let atkPct = 0;
  let defPct = 0;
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
  if (expedition.heroes.length <= 1) {
    return { ok: false, reason: 'В отряде должен остаться минимум 1 герой.' };
  }
  const idx = expedition.heroes.findIndex((h) => h.id === heroId);
  if (idx === -1) return { ok: false, reason: 'Герой не найден.' };

  const [hero] = expedition.heroes.splice(idx, 1);
  castleObj.garrisonHero = hero;
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`${hero.name} оставлен в гарнизоне замка «${castleObj.label}».`);
  return { ok: true, hero };
}

export function retrieveHeroFromCastle(expedition, castleObj) {
  if (!castleObj || !castleObj.garrisonHero) {
    return { ok: false, reason: 'Гарнизон пуст.' };
  }
  const hero = castleObj.garrisonHero;
  castleObj.garrisonHero = null;
  expedition.heroes.push(hero);
  recalcCastleBonuses(expedition);
  expedition.log.unshift(`${hero.name} вернулся в активный отряд из замка «${castleObj.label}».`);
  return { ok: true, hero };
}

export function endExpeditionTurn(expedition) {
  expedition.turn += 1;
  const castles = getCapturedCastles(expedition);
  let income = 0;
  let bonusMove = 0;
  let healPct = 0;

  for (const c of castles) {
    income += c.income;
    if (c.garrisonHero) {
      income += 22 + c.garrisonHero.level * 8;
    }
    if (c.level >= 2) bonusMove += 1;
    healPct += 0.12 * c.level + (c.garrisonHero ? 0.06 : 0);
  }

  expedition.localGold += income;
  expedition.maxMovePoints = BASE_MOVE_POINTS + Math.min(2, bonusMove);
  expedition.movePoints = expedition.maxMovePoints;

  if (healPct > 0) {
    for (const h of expedition.heroes) {
      h.currentHpRatio = Math.min(1, (h.currentHpRatio ?? 1) + healPct);
    }
  }

  const msg =
    income > 0
      ? `Ход ${expedition.turn}. Доход с замков и гарнизонов: +${income} золота карты.`
      : `Ход ${expedition.turn}. Очки хода восстановлены.`;
  expedition.log.unshift(msg);
  if (expedition.log.length > 20) expedition.log.length = 20;
  return { income, healPct };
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
  const tpl = SUPPORT_UNIT_TYPES[unitTypeId];
  if (!tpl) return { ok: false, reason: 'Неизвестный юнит.' };
  const cap = expedition.maxSupportUnits ?? MAX_SUPPORT_UNITS;
  const totalCap = Math.max(0, MAX_EXPEDITION_UNITS - (expedition.heroes?.length || 0));
  const effectiveCap = Math.min(cap, totalCap);
  if (expedition.supportUnits.length >= effectiveCap) {
    return {
      ok: false,
      reason: `Лимит отряда на вылазку: ${MAX_EXPEDITION_UNITS} юнитов (${expedition.heroes.length} героев + ${expedition.supportUnits.length} поддержки).`,
    };
  }
  const finalCost = Math.max(20, Math.round(tpl.cost * (1 - discountPct)));
  if (expedition.localGold < finalCost) {
    return { ok: false, reason: 'Недостаточно золота карты.' };
  }
  expedition.localGold -= finalCost;
  const unit = {
    id: makeId('sup'),
    typeId: tpl.id,
    name: tpl.name,
    specRank,
  };
  expedition.supportUnits.push(unit);
  expedition.log.unshift(`Нанят юнит поддержки: ${tpl.name} (-${finalCost} зол.).`);
  return { ok: true, unit };
}

export function dismissSupportUnit(expedition, unitId) {
  const idx = expedition.supportUnits.findIndex((u) => u.id === unitId);
  if (idx === -1) return false;
  const [removed] = expedition.supportUnits.splice(idx, 1);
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
