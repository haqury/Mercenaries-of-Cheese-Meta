import {
  BASE_MOVE_POINTS,
  INFIRMARY_LEVELS,
  MAGE_GUILD_LEVELS,
  MAX_EXPEDITION_UNITS,
  OBJECT_TYPES,
  RESOURCE_META,
  TOWN_HALL_LEVELS,
  getCastleUnitIds,
  getCreatureTemplate,
  getStackSizeLabel,
} from './constants.js';
import { applyHeroXp, calcSquadPower, getHeroCurrentMp, getHeroTotalStats, xpToNextLevel } from './formulas.js';
import { findMapPath, getStepCost, getActiveSquad, ensureCastleState, getDwellingUpgradeInfo, checkResourceCost, spendResourceCost, recalcCastleBonuses, isSouthOnlyEntranceObject, getResurrectCost, getSquadAt } from './mapLogic.js';
import { isPassable } from './mapGen.js';
import { getSquadGlobalBonuses } from '../perks.js';
import { autoInvestHeroPoints } from './pvp.js';
import { makeId } from './rng.js';

function getOwnedObjects(expedition, type, ownerId) {
  const out = [];
  for (let y = 0; y < expedition.rows; y++) {
    for (let x = 0; x < expedition.cols; x++) {
      const o = expedition.tiles[y]?.[x]?.object;
      if (o && o.type === type && o.owner === ownerId) {
        out.push({ obj: o, x, y });
      }
    }
  }
  return out;
}

export function getRivalOwnedCastles(expedition, factionId) {
  if (!expedition || !factionId) return [];
  return getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, factionId);
}

export function isRivalEliminated(expedition, faction) {
  if (!faction) return true;
  if (faction.defeated || !faction.alive) return true;
  const hasHeroes = !faction.heroesDefeated && Array.isArray(faction.heroes) && faction.heroes.length > 0;
  const hasCastles = getRivalOwnedCastles(expedition, faction.id).length > 0;
  return !hasHeroes && !hasCastles;
}

export function syncRivalGoalStatus(expedition) {
  if (!expedition) return { defeated: 0, total: 0, allEliminated: false };
  const list = expedition.rivalFactions || [];
  let defeated = 0;
  for (const rf of list) {
    if (!rf || !rf.alive || rf.defeated) defeated += 1;
  }
  const total = list.length || (expedition.goal?.total || 0);
  if (expedition.goal?.type === 'rival') {
    expedition.goal.defeated = defeated;
    expedition.goal.total = total;
  }
  return { defeated, total, allEliminated: total > 0 && defeated >= total };
}

function releaseRivalProperties(expedition, factionId) {
  for (let y = 0; y < expedition.rows; y++) {
    for (let x = 0; x < expedition.cols; x++) {
      const o = expedition.tiles[y]?.[x]?.object;
      if (!o || o.owner !== factionId) continue;
      o.owner = null;
      o.captured = false;
    }
  }
}

function findSpawnTileNearCastle(expedition, castleX, castleY) {
  const candidates = [
    { x: castleX, y: castleY + 1 },
    { x: castleX - 1, y: castleY + 1 },
    { x: castleX + 1, y: castleY + 1 },
    { x: castleX, y: castleY + 2 },
  ];
  for (let r = 1; r <= 2; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx === 0 && dy === 0) continue;
        candidates.push({ x: castleX + dx, y: castleY + dy });
      }
    }
  }
  for (const c of candidates) {
    if (c.x < 0 || c.y < 0 || c.x >= expedition.cols || c.y >= expedition.rows) continue;
    const tile = expedition.tiles[c.y]?.[c.x];
    if (!tile || !isPassable(tile) || tile.object) continue;
    if (getSquadAt(expedition, c.x, c.y)) continue;
    return c;
  }
  return null;
}

function placeResurrectedRivalSquad(expedition, faction, castleEntry) {
  const spawn = findSpawnTileNearCastle(expedition, castleEntry.x, castleEntry.y);
  if (!spawn) return null;
  const rHeroes = faction.heroes || [];
  const totalCount = Math.max(
    1,
    rHeroes.length + (faction.supportUnits || []).reduce((s, u) => s + Math.max(1, u.count || 1), 0)
  );
  const objId = makeId('rival');
  const obj = {
    id: objId,
    type: OBJECT_TYPES.ENEMY,
    isRivalHeroSquad: true,
    rivalFactionId: faction.id,
    factionColor: faction.color || '#cf4a44',
    goalTarget: true,
    label: `Соперник: ${faction.name}`,
    rival: faction.rival,
    enemy: {
      name: faction.name,
      units: [{ typeId: 'captain', count: Math.min(4, Math.max(1, rHeroes.length)) }],
      totalCount,
      sizeLabel: getStackSizeLabel(totalCount),
      power: calcRivalFactionPower(faction),
      statScale: 1,
      scale: 1,
    },
    lootLevel: Math.max(expedition.lootLevel || 1, Math.round(calcRivalFactionPower(faction) / 200)),
    goldReward: Math.max(80, faction.rival?.rewardMetaGold || 100),
    cleared: false,
  };
  expedition.tiles[spawn.y][spawn.x].object = obj;
  faction.objId = objId;
  faction.x = spawn.x;
  faction.y = spawn.y;
  faction.underObj = null;
  faction._pendingUnderObj = null;
  faction.heroesDefeated = false;
  syncRivalMapObject(expedition, faction, { obj, x: spawn.x, y: spawn.y });
  return { obj, x: spawn.x, y: spawn.y };
}

export function findRivalMapObject(expedition, faction) {
  if (!expedition || !faction) return null;
  const cur = expedition.tiles[faction.y]?.[faction.x]?.object;
  if (cur && cur.id === faction.objId) return { obj: cur, x: faction.x, y: faction.y };
  for (let y = 0; y < expedition.rows; y++) {
    for (let x = 0; x < expedition.cols; x++) {
      const o = expedition.tiles[y]?.[x]?.object;
      if (o && o.id === faction.objId) {
        faction.x = x;
        faction.y = y;
        return { obj: o, x, y };
      }
    }
  }
  return null;
}

export function calcRivalFactionPower(faction) {
  if (!faction) return 100;
  const heroPower = calcSquadPower(faction.heroes || []).total;
  let supPower = 0;
  for (const su of faction.supportUnits || []) {
    const tpl = getCreatureTemplate(su.typeId);
    const weight = tpl?.powerWeight || Math.round((tpl?.cost || 50) * 0.65);
    supPower += weight * Math.max(1, Number(su.count || 1));
  }
  const baseHero = Math.max(heroPower, Number(faction.rival?.basePower || 0));
  return Math.max(50, Math.round(baseHero + supPower));
}

export function syncRivalMapObject(expedition, faction, objRef = null) {
  const entry = objRef || findRivalMapObject(expedition, faction);
  if (!entry?.obj) return;
  const obj = entry.obj;
  if (faction.rival) {
    faction.rival.heroes = faction.heroes;
    faction.rival.supportUnits = faction.supportUnits;
    faction.rival.power = calcRivalFactionPower(faction);
    obj.rival = faction.rival;
  }
  const totalCount = Math.max(1, (faction.heroes?.length || 0) + (faction.supportUnits?.reduce((s, u) => s + Math.max(1, u.count || 1), 0) || 0));
  if (obj.enemy) {
    obj.enemy.totalCount = totalCount;
    obj.enemy.sizeLabel = getStackSizeLabel(totalCount);
    obj.enemy.power = calcRivalFactionPower(faction);
  }
}

function addFactionSupport(faction, typeId, count) {
  const tpl = getCreatureTemplate(typeId);
  const qty = Math.max(1, Math.floor(Number(count || 1)));
  if (!Array.isArray(faction.supportUnits)) faction.supportUnits = [];
  const existing = faction.supportUnits.find((u) => u && u.typeId === typeId);
  if (existing) {
    existing.count = Math.max(1, Number(existing.count || 1)) + qty;
    return true;
  }
  const used = (faction.heroes?.length || 0) + faction.supportUnits.length;
  if (used >= MAX_EXPEDITION_UNITS) return false;
  faction.supportUnits.push({
    id: makeId('rsup'),
    typeId,
    name: tpl?.name || typeId,
    count: qty,
    role: tpl?.role || 'Боец',
    color: tpl?.color || faction.color || '#cf4a44',
  });
  return true;
}

function canFactionAfford(faction, cost = {}) {
  for (const [k, v] of Object.entries(cost || {})) {
    const need = Math.max(0, Number(v || 0));
    if (need <= 0) continue;
    const have = k === 'gold' ? Number(faction.localGold || 0) : Number(faction[k] || 0);
    if (have < need) return false;
  }
  return true;
}

function spendFactionCost(faction, cost = {}) {
  for (const [k, v] of Object.entries(cost || {})) {
    const need = Math.max(0, Number(v || 0));
    if (need <= 0) continue;
    if (k === 'gold') faction.localGold = Math.max(0, Number(faction.localGold || 0) - need);
    else faction[k] = Math.max(0, Number(faction[k] || 0) - need);
  }
}

export function collectRivalIncome(expedition, faction, isNewWeek = false) {
  const castles = getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, faction.id);
  const mines = getOwnedObjects(expedition, OBJECT_TYPES.MINE, faction.id);
  let gold = 0;
  let wood = 0;
  let metal = 0;
  let sulfur = 0;
  let crystals = 0;
  let mercury = 0;
  let gems = 0;

  for (const { obj: c } of castles) {
    ensureCastleState(c, expedition);
    gold += c.income || 45;
    wood += 1 + (c.townHall.level >= 3 ? 1 : 0);
    metal += 1 + (c.townHall.level >= 3 ? 1 : 0);
    if (isNewWeek && c.dwellings) {
      for (const cd of Object.values(c.dwellings)) {
        if (cd && cd.built) cd.stock = (cd.stock || 0) + (cd.weeklyGrowth || 1);
      }
    }
    // Если бот рядом со своим замком — восстановление MP (гильдия магов) и HP (лазарет/город)
    const mLv = c.mageGuild?.level || 0;
    const infLv = c.infirmary?.level || 0;
    if (Math.hypot(faction.x - c.x, faction.y - c.y) <= 2) {
      for (const h of faction.heroes || []) {
        const stats = getHeroTotalStats(h);
        if (mLv > 0) {
          const maxMp = Math.max(0, stats.mp);
          h.currentMp = Math.min(maxMp, getHeroCurrentMp(h, maxMp) + mLv * 12);
        }
        const healPct = 0.2 + infLv * 0.12;
        h.currentHpRatio = Math.min(1, Number(h.currentHpRatio ?? 1) + healPct);
        h.currentHp = Math.max(1, Math.round(stats.hp * h.currentHpRatio));
      }
    }
  }
  for (const { obj: m } of mines) {
    const rk = m.resource || 'gold';
    const amt = m.income || (rk === 'gold' ? 45 : 1);
    if (rk === 'gold') gold += amt;
    else if (rk === 'wood') wood += amt;
    else if (rk === 'metal') metal += amt;
    else if (rk === 'sulfur') sulfur += amt;
    else if (rk === 'crystals') crystals += amt;
    else if (rk === 'mercury') mercury += amt;
    else if (rk === 'gems') gems += amt;
  }
  faction.localGold = (faction.localGold || 0) + gold;
  faction.wood = (faction.wood || 0) + wood;
  faction.metal = (faction.metal || 0) + metal;
  faction.sulfur = (faction.sulfur || 0) + sulfur;
  faction.crystals = (faction.crystals || 0) + crystals;
  faction.mercury = (faction.mercury || 0) + mercury;
  faction.gems = (faction.gems || 0) + gems;
  return { gold, wood, metal, sulfur, crystals, mercury, gems };
}

export function runRivalCastleManagement(expedition, faction, opts = {}) {
  const castles = getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, faction.id);
  const actions = [];
  const needInfirmaryForRevive =
    Boolean(opts.prioritizeInfirmary) ||
    Boolean(faction.heroesDefeated) ||
    (Array.isArray(faction.fallenHeroes) && faction.fallenHeroes.length > 0);
  const hasAnyInfirmary = castles.some(({ obj: c }) => (c.infirmary?.level || 0) >= 1);

  if (needInfirmaryForRevive && !hasAnyInfirmary) {
    const infCost = INFIRMARY_LEVELS[1]?.upgradeCost || { gold: 100, wood: 2, metal: 2 };
    for (const { obj: c } of castles) {
      ensureCastleState(c, expedition);
      if ((c.infirmary?.level || 0) <= 0 && canFactionAfford(faction, infCost)) {
        spendFactionCost(faction, infCost);
        c.infirmary.level = 1;
        actions.push(`построил «${INFIRMARY_LEVELS[1].name}» в «${c.label}»`);
        break;
      }
    }
    // Если герои пали и лазарет ещё не построен — копим ресурсы на него и не тратим их на прочие постройки
    const stillNoInfirmary = !castles.some(({ obj: c }) => (c.infirmary?.level || 0) >= 1);
    if (faction.heroesDefeated && stillNoInfirmary) {
      return actions;
    }
  }

  // Воскрешаем павших героев в любом замке с лазаретом
  const infirmaryCastle = castles.find(({ obj: c }) => (c.infirmary?.level || 0) >= 1) || null;
  if (infirmaryCastle && Array.isArray(faction.fallenHeroes) && faction.fallenHeroes.length > 0) {
    const orderedFallen = faction.fallenHeroes
      .slice()
      .sort((a, b) => Number(b.level || b.hero?.level || 1) - Number(a.level || a.hero?.level || 1));
    let revivedCount = 0;
    for (const entry of orderedFallen) {
      const cost = getResurrectCost(entry);
      if ((faction.localGold || 0) < cost) continue;
      const hero = entry.hero;
      if (!hero) continue;
      faction.localGold -= cost;
      const idx = faction.fallenHeroes.findIndex((x) => (x.id || x.hero?.id) === (entry.id || hero.id));
      if (idx >= 0) faction.fallenHeroes.splice(idx, 1);
      const stats = getHeroTotalStats(hero);
      const maxHp = Math.max(1, stats.hp);
      const reviveHp = Math.max(1, Math.round(maxHp * 0.5));
      hero.currentHp = reviveHp;
      hero.currentHpRatio = reviveHp / maxHp;
      hero.currentMp = Math.max(0, Math.round((stats.mp || 0) * 0.5));
      if (!Array.isArray(faction.heroes)) faction.heroes = [];
      faction.heroes.push(hero);
      revivedCount += 1;
    }
    if (revivedCount > 0) {
      actions.push(`воскресил героев (${revivedCount}) в «${infirmaryCastle.obj.label}»`);
    }
  }

  // Если все герои всё ещё пали — копим золото на воскрешение, не тратя его на улучшения
  if (faction.heroesDefeated && (faction.heroes?.length || 0) === 0) {
    return actions;
  }

  for (const { obj: c } of castles) {
    ensureCastleState(c, expedition);
    // 1. Сначала экономика: улучшаем Ратушу когда хватает ресурсов
    const thLv = Math.max(1, c.townHall?.level || 1);
    if (thLv < TOWN_HALL_LEVELS.length) {
      const nextTh = TOWN_HALL_LEVELS[thLv];
      if (nextTh?.upgradeCost && canFactionAfford(faction, nextTh.upgradeCost)) {
        spendFactionCost(faction, nextTh.upgradeCost);
        c.townHall.level = nextTh.level;
        c.income = nextTh.goldIncome;
        actions.push(`улучшил ратушу в «${c.label}» до «${nextTh.name}»`);
      }
    }
    // 1б. Укрепления замка (стена/ворота/вышки/ров) при избытке золота
    const fortCost = Math.max(10, Math.round(Number(c.upgradeCost || 120)));
    if ((c.level || 1) < 6 && faction.localGold >= fortCost + 280) {
      faction.localGold -= fortCost;
      c.level = Math.max(1, Number(c.level || 1)) + 1;
      c.upgradeCost = Math.round(fortCost * 1.45);
      actions.push(`укрепил замок «${c.label}» до ур. ${c.level}`);
    }
    // 2. Постройка новых жилищ от младших рангов к старшим
    const unitIds = getCastleUnitIds(c.faction);
    for (const uid of unitIds) {
      const d = c.dwellings?.[uid];
      if (!d || d.built) continue;
      if (canFactionAfford(faction, d.buildCost)) {
        spendFactionCost(faction, d.buildCost);
        d.built = true;
        d.level = 1;
        d.stock = Math.max(1, d.weeklyGrowth || 1);
        actions.push(`построил «${d.name}» в «${c.label}»`);
        break;
      }
    }
    // 3. Гильдия магов, если есть запас ресурсов
    const mgLv = c.mageGuild?.level || 0;
    if (c.townHall.level >= 2 && mgLv < MAGE_GUILD_LEVELS.length - 1) {
      const nextMg = MAGE_GUILD_LEVELS[mgLv + 1];
      if (nextMg?.upgradeCost && faction.localGold >= nextMg.upgradeCost.gold + 150 && canFactionAfford(faction, nextMg.upgradeCost)) {
        spendFactionCost(faction, nextMg.upgradeCost);
        c.mageGuild.level = nextMg.level;
      }
    }
    // 4. Апгрейд построенных жилищ, если есть излишек золота
    for (const uid of unitIds) {
      const d = c.dwellings?.[uid];
      if (!d || !d.built) continue;
      const up = getDwellingUpgradeInfo(d);
      if (up.nextLevel && up.cost && faction.localGold >= (up.cost.gold || 0) + 120 && canFactionAfford(faction, up.cost)) {
        spendFactionCost(faction, up.cost);
        d.level = up.nextLevel;
        d.weeklyGrowth = up.nextGrowth;
        d.stock = (d.stock || 0) + up.delta;
        break;
      }
    }
    // 5. Нанимаем существ в армию соперника (приоритет существам под специализацию героев, затем старшие тиры)
    const specRanks = {};
    for (const h of faction.heroes || []) {
      const specs = h?.perks?.creatureSpecs || {};
      for (const [uid, rawRank] of Object.entries(specs)) {
        const rk = Math.max(0, Math.floor(Number(rawRank || 0)));
        if (rk > 0) specRanks[uid] = (specRanks[uid] || 0) + rk;
      }
    }
    const hireOrder = unitIds.slice().sort((a, b) => {
      const specDiff = (specRanks[b] || 0) - (specRanks[a] || 0);
      if (specDiff !== 0) return specDiff;
      return unitIds.indexOf(b) - unitIds.indexOf(a);
    });
    for (const uid of hireOrder) {
      const d = c.dwellings?.[uid];
      if (!d || !d.built || (d.stock || 0) <= 0) continue;
      const tpl = getCreatureTemplate(uid);
      const unitCost = Math.max(15, Number(d.unitCost || tpl?.cost || 60));
      const canBuy = Math.min(d.stock, Math.floor((faction.localGold || 0) / unitCost));
      if (canBuy <= 0) continue;
      if (addFactionSupport(faction, uid, canBuy)) {
        faction.localGold -= canBuy * unitCost;
        d.stock -= canBuy;
      }
    }
  }
  syncRivalMapObject(expedition, faction);
  return actions;
}

function isNeutralEnemyObj(obj) {
  return Boolean(obj && obj.type === OBJECT_TYPES.ENEMY && !obj.cleared && !obj.isRivalHeroSquad);
}

function findNearestEmptyNeighbor(expedition, tx, ty, fromX, fromY, allowNeutralGuard = false) {
  const targetObj = expedition.tiles[ty]?.[tx]?.object;
  if (isSouthOnlyEntranceObject(targetObj)) {
    const sy = ty + 1;
    if (sy < expedition.rows) {
      const sTile = expedition.tiles[sy]?.[tx];
      const okObj =
        !sTile?.object ||
        (tx === fromX && sy === fromY) ||
        (allowNeutralGuard && isNeutralEnemyObj(sTile.object));
      if (sTile && isPassable(sTile) && okObj) {
        return { x: tx, y: sy };
      }
    }
    return null;
  }
  let best = null;
  let bestDist = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = tx + dx;
      const y = ty + dy;
      if (x < 0 || y < 0 || x >= expedition.cols || y >= expedition.rows) continue;
      const tile = expedition.tiles[y][x];
      if (!isPassable(tile)) continue;
      if (tile.object && !(allowNeutralGuard && isNeutralEnemyObj(tile.object))) continue;
      const d = Math.hypot(x - fromX, y - fromY);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}

export function pickRivalTarget(expedition, faction, skippedKeys = null) {
  const ownedCastles = getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, faction.id);
  const ownedMines = getOwnedObjects(expedition, OBJECT_TYPES.MINE, faction.id);
  const hasWoodMine = ownedMines.some((m) => m.obj?.resource === 'wood');
  const hasMetalMine = ownedMines.some((m) => m.obj?.resource === 'metal');
  const botPower = calcRivalFactionPower(faction);
  const playerSq = getActiveSquad(expedition);
  const playerPower = playerSq ? calcSquadPower(playerSq.heroes || []).total : 200;
  const isSkipped = (x, y) => Boolean(skippedKeys && skippedKeys.has(`${x},${y}`));

  // Приоритет 1: Если у бота ещё нет НИ ОДНОГО замка — захватывает ближайший доступный замок (или сперва качается, если охрана слишком сильна)
  if (ownedCastles.length === 0) {
    let bestCastle = null;
    let bestScore = Infinity;
    for (let y = 0; y < expedition.rows; y++) {
      for (let x = 0; x < expedition.cols; x++) {
        if (isSkipped(x, y)) continue;
        const o = expedition.tiles[y][x].object;
        if (o && o.type === OBJECT_TYPES.CASTLE && !o.owner) {
          const guardPwr = Math.max(40, o.enemy?.power || 100);
          if (botPower < guardPwr * 0.62) continue;
          let dist = Math.hypot(x - faction.x, y - faction.y);
          if (o.id === faction.homeCastleId) dist *= 0.4;
          if (dist < bestScore) {
            bestScore = dist;
            bestCastle = { kind: 'castle', x, y, obj: o };
          }
        }
      }
    }
    if (bestCastle) return bestCastle;
  }

  // Приоритет 2: Если игрок рядом и бот достаточно силён (или игрок у ворот его замка) — перехватывает игрока!
  if (playerSq && !isSkipped(playerSq.x, playerSq.y)) {
    const pDist = Math.hypot(playerSq.x - faction.x, playerSq.y - faction.y);
    const playerNearOwnCastle = ownedCastles.some((c) => Math.hypot(playerSq.x - c.x, playerSq.y - c.y) <= 7);
    if ((pDist <= faction.maxMovePoints + 2 && botPower >= playerPower * 0.82) || (playerNearOwnCastle && botPower >= playerPower * 0.68)) {
      return { kind: 'player', x: playerSq.x, y: playerSq.y, squad: playerSq };
    }
  }

  // Сканируем окрестности как живой игрок: шахты дерева/металла -> сундуки/ресурсы -> святилища -> жилища -> слабые враги -> замки
  let best = null;
  let bestScore = Infinity;
  const searchRadius = Math.max(18, Math.round(Math.max(expedition.cols, expedition.rows) * 0.35));

  for (let y = 0; y < expedition.rows; y++) {
    for (let x = 0; x < expedition.cols; x++) {
      if (isSkipped(x, y)) continue;
      const o = expedition.tiles[y][x].object;
      if (!o) continue;
      const dist = Math.hypot(x - faction.x, y - faction.y);

      if (o.type === OBJECT_TYPES.MINE && o.owner !== faction.id && dist <= searchRadius) {
        const southGuard = expedition.tiles[y + 1]?.[x]?.object;
        if (isNeutralEnemyObj(southGuard) && botPower < (southGuard.enemy?.power || 60) * 0.72) continue;
        let mult = o.owner ? 1.35 : 0.82;
        if (!hasWoodMine && o.resource === 'wood') mult *= 0.6;
        if (!hasMetalMine && o.resource === 'metal') mult *= 0.6;
        const sc = dist * mult;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'mine', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.CHEST && !o.opened && dist <= Math.min(16, searchRadius)) {
        const sc = dist * 0.88;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'chest', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.GOLD_PILE && !o.collected && dist <= Math.min(14, searchRadius)) {
        const sc = dist * 1.02;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'gold', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.SHRINE && !o.visited && dist <= 12) {
        const sc = dist * 1.08;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'shrine', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.DWELLING && (o.stock || 0) > 0 && faction.localGold >= (o.unitCost || 45) && dist <= 15) {
        const southGuard = expedition.tiles[y + 1]?.[x]?.object;
        if (isNeutralEnemyObj(southGuard) && botPower < (southGuard.enemy?.power || 60) * 0.72) continue;
        const sc = dist * 1.1;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'dwelling', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.CASTLE && o.owner !== faction.id) {
        const guardPwr = Math.max(40, o.enemy?.power || 120);
        if (botPower >= guardPwr * 0.78) {
          const sc = dist * (o.owner === 'p1' ? 1.18 : 0.96);
          if (sc < bestScore) { bestScore = sc; best = { kind: 'castle', x, y, obj: o }; }
        }
      } else if (isNeutralEnemyObj(o) && dist <= 12) {
        const guardPwr = Math.max(30, o.enemy?.power || 60);
        if (botPower >= guardPwr * 0.75) {
          const sc = dist * 1.32;
          if (sc < bestScore) { bestScore = sc; best = { kind: 'enemy', x, y, obj: o }; }
        }
      }
    }
  }
  if (best) return best;

  // Фоллбэк: если заметно слабее игрока — отступаем к своему замку, чтобы копить силы; иначе идём к игроку
  if (playerSq && botPower < playerPower * 0.78 && ownedCastles.length > 0) {
    const home = ownedCastles[0];
    if (!isSkipped(home.x, home.y) && Math.hypot(home.x - faction.x, home.y - faction.y) > 2) {
      return { kind: 'retreat', x: home.x, y: home.y, obj: home.obj };
    }
  }
  if (playerSq && !isSkipped(playerSq.x, playerSq.y)) {
    return { kind: 'player', x: playerSq.x, y: playerSq.y, squad: playerSq };
  }
  return null;
}

function applyBotAttrition(faction, lossRatio, xpAmount = null) {
  const r = Math.max(0.03, Math.min(0.45, lossRatio));
  const nextSupports = [];
  for (const su of faction.supportUnits || []) {
    const keep = Math.max(1, Math.floor((su.count || 1) * (1 - r)));
    if (keep > 0) nextSupports.push({ ...su, count: keep });
  }
  faction.supportUnits = nextSupports;
  const xpGain = Math.max(15, Math.round(xpAmount ?? xpToNextLevel(1) * 0.65));
  const heroes = faction.heroes || [];
  if (heroes.length > 0) {
    const share = Math.max(10, Math.floor(xpGain / heroes.length));
    for (const h of heroes) {
      applyHeroXp(h, share);
      autoInvestHeroPoints(h, h.role, faction.faction || 'human');
    }
  }
}

function resolveNeutralGuardCombat(expedition, faction, guardTile, objEntry) {
  const guardObj = guardTile?.object;
  if (!isNeutralEnemyObj(guardObj)) return { cleared: true, fought: false, event: null };
  const botPower = calcRivalFactionPower(faction);
  const guardPower = Math.max(25, Number(guardObj.enemy?.power || 60));
  if (botPower < guardPower * 0.72) {
    return { cleared: false, fought: false, event: null };
  }
  const lossRatio = Math.min(0.32, Math.max(0.04, (guardPower / Math.max(60, botPower)) * 0.2));
  const xpGain = Math.max(30, Math.round(guardPower * 0.42));
  applyBotAttrition(faction, lossRatio, xpGain);
  const goldGain = Math.max(25, Number(guardObj.goldReward || Math.round(30 + guardPower * 0.35)));
  faction.localGold = (faction.localGold || 0) + goldGain;
  guardObj.cleared = true;
  guardTile.object = null;
  syncRivalMapObject(expedition, faction, objEntry);
  return {
    cleared: true,
    fought: true,
    event: `«${faction.name}» разбил охрану «${guardObj.label}» (+${goldGain} зол.).`,
  };
}

function resolveRivalInteraction(expedition, faction, target, objEntry) {
  const o = target.obj;
  if (target.kind === 'player') {
    const sq = getActiveSquad(expedition);
    if (!sq) return { event: null, attackedPlayer: false };
    return {
      event: `«${faction.name}» атакует ваш отряд!`,
      attackedPlayer: true,
      squad: sq,
    };
  }
  if (target.kind === 'chest' && o && !o.opened) {
    o.opened = true;
    faction.chestsOpened = (faction.chestsOpened || 0) + 1;
    if (o.item && !o.isChoice) {
      // Бот нашёл артефакт в сундуке (конвертируется в небольшое усиление и золото)
      const val = Math.max(80, Number(o.item.mapValue || 100));
      faction.localGold = (faction.localGold || 0) + val;
      if (faction.rival) faction.rival.basePower = Number(faction.rival.basePower || 120) + 12;
      syncRivalMapObject(expedition, faction, objEntry);
      return { event: `«${faction.name}» нашёл артефакт в сундуке.` };
    }
    const opts = o.options || (o.instantReward ? [o.instantReward] : []);
    const picked = opts.find((opt) => opt.kind === 'creatures') || opts.find((opt) => opt.kind === 'gold') || opts[0];
    if (picked?.kind === 'gold') {
      faction.localGold = (faction.localGold || 0) + Number(picked.amount || 100);
    } else if (picked?.kind === 'resources') {
      for (const [rk, rv] of Object.entries(picked.resources || {})) {
        faction[rk] = (faction[rk] || 0) + Number(rv || 0);
      }
    } else if (picked?.kind === 'creatures') {
      addFactionSupport(faction, picked.unitTypeId, picked.count || 2);
    } else if (picked?.kind === 'xp') {
      const hs = faction.heroes || [];
      if (hs.length) {
        const sh = Math.floor(Number(picked.amount || xpToNextLevel(1)) / hs.length);
        for (const h of hs) applyHeroXp(h, sh);
      }
    }
    syncRivalMapObject(expedition, faction, objEntry);
    return { event: `«${faction.name}» открыл сундук.` };
  }
  if (target.kind === 'gold' && o && !o.collected) {
    o.collected = true;
    const resKey = o.resource || 'gold';
    const amount = Math.max(1, Number(o.amount ?? o.gold ?? 50));
    if (resKey === 'gold') {
      faction.localGold = (faction.localGold || 0) + amount;
    } else {
      faction[resKey] = (faction[resKey] || 0) + amount;
    }
    return { event: null };
  }
  if (target.kind === 'shrine' && o && !o.visited) {
    o.visited = true;
    const val = Math.max(1, Number(o.value || 40));
    if (o.effect === 'gold') {
      faction.localGold = (faction.localGold || 0) + val;
    } else if (o.effect === 'xp') {
      const hs = faction.heroes || [];
      if (hs.length) {
        const sh = Math.max(10, Math.floor(val / hs.length));
        for (const h of hs) {
          applyHeroXp(h, sh);
          autoInvestHeroPoints(h, h.role, faction.faction || 'human');
        }
      }
    } else {
      for (const h of faction.heroes || []) {
        const stats = getHeroTotalStats(h);
        h.currentHpRatio = 1;
        h.currentHp = stats.hp;
        h.currentMp = stats.mp;
      }
    }
    syncRivalMapObject(expedition, faction, objEntry);
    return { event: `«${faction.name}» посетил «${o.label}».` };
  }
  if (target.kind === 'enemy' && o) {
    const gTile = expedition.tiles[target.y]?.[target.x];
    const combat = resolveNeutralGuardCombat(expedition, faction, gTile, objEntry);
    return { event: combat.event };
  }
  if (target.kind === 'retreat') {
    return { event: null };
  }
  if (target.kind === 'mine' && o && o.owner !== faction.id) {
    const prevOwner = o.owner;
    o.owner = faction.id;
    o.captured = false;
    faction.minesCaptured = (faction.minesCaptured || 0) + 1;
    const meta = RESOURCE_META[o.resource || 'gold'] || RESOURCE_META.gold;
    return {
      event: prevOwner === 'p1'
        ? `«${faction.name}» отбил у вас шахту «${o.label}» (${meta.name})!`
        : `«${faction.name}» захватил шахту «${o.label}».`,
    };
  }
  if (target.kind === 'dwelling' && o && (o.stock || 0) > 0) {
    const cost = Math.max(20, Math.round((o.unitCost || 55) * 0.85));
    const canBuy = Math.min(o.stock, Math.floor((faction.localGold || 0) / cost));
    if (canBuy > 0 && addFactionSupport(faction, o.unitTypeId, canBuy)) {
      o.stock -= canBuy;
      faction.localGold -= canBuy * cost;
      syncRivalMapObject(expedition, faction, objEntry);
      return { event: `«${faction.name}» нанял ${o.unitName} ×${canBuy} в «${o.label}».` };
    }
  }
  if (target.kind === 'castle' && o && o.owner !== faction.id) {
    const botPower = calcRivalFactionPower(faction);
    const guardPower = Math.max(40, o.enemy?.power || 110);
    const isPlayerCastle = o.owner === 'p1';
    if (botPower >= guardPower * 0.65) {
      const lossRatio = Math.min(0.32, Math.max(0.06, (guardPower / Math.max(60, botPower)) * 0.24));
      applyBotAttrition(faction, lossRatio);
      o.owner = faction.id;
      o.captured = false;
      ensureCastleState(o, expedition);
      faction.castlesCaptured = (faction.castlesCaptured || 0) + 1;
      faction.wood = (faction.wood || 0) + 3;
      faction.metal = (faction.metal || 0) + 2;
      faction.sulfur = (faction.sulfur || 0) + 1;
      faction.crystals = (faction.crystals || 0) + 1;
      if (isPlayerCastle) recalcCastleBonuses(expedition);
      syncRivalMapObject(expedition, faction, objEntry);
      return {
        event: isPlayerCastle
          ? `«${faction.name}» захватил ВАШ замок «${o.label}»!`
          : `«${faction.name}» захватил замок «${o.label}»!`,
      };
    }
    return { event: null };
  }
  return { event: null };
}

export function executeRivalTurn(expedition, faction, isNewWeek = false) {
  if (!expedition || !faction || !faction.alive || faction.defeated) {
    return { events: [], pendingAttack: null };
  }
  const events = [];

  // Если герои соперника пали, но остались замки — копим ресурсы, строим лазарет, воскрешаем героев и возвращаемся в игру!
  if (faction.heroesDefeated) {
    const ownedCastles = getRivalOwnedCastles(expedition, faction.id);
    if (ownedCastles.length === 0) {
      faction.alive = false;
      faction.defeated = true;
      faction.lastAction = 'Повержен';
      releaseRivalProperties(expedition, faction.id);
      syncRivalGoalStatus(expedition);
      return { events: [], pendingAttack: null };
    }
    collectRivalIncome(expedition, faction, isNewWeek);
    const revActs = runRivalCastleManagement(expedition, faction, { prioritizeInfirmary: true });
    if ((faction.heroes?.length || 0) > 0) {
      const spawnCastle = ownedCastles.find(({ obj: c }) => (c.infirmary?.level || 0) >= 1) || ownedCastles[0];
      const spawned = placeResurrectedRivalSquad(expedition, faction, spawnCastle);
      if (spawned) {
        const msg = `«${faction.name}» воскресил героев в замке «${spawnCastle.obj.label}» и продолжает борьбу!`;
        events.push(msg);
        faction.lastAction = 'Воскресил героев и возвращается в бой!';
      } else {
        faction.lastAction = revActs[0] ? `«${faction.name}» ${revActs[0]}` : 'Ждёт свободный выход из замка';
        for (const ev of events) expedition.log.unshift(ev);
        return { events, pendingAttack: null };
      }
    } else {
      const status = revActs[0]
        ? `«${faction.name}» ${revActs[0]}.`
        : null;
      if (status) events.push(status);
      faction.lastAction = revActs[0]
        ? `Восстановление: ${revActs[0]}`
        : 'Копит ресурсы на воскрешение героев';
      for (const ev of events) {
        expedition.log.unshift(ev);
      }
      if (expedition.log.length > 24) expedition.log.length = 24;
      return { events, pendingAttack: null };
    }
  }

  let objEntry = findRivalMapObject(expedition, faction);
  if (!objEntry) {
    const ownedCastles = getRivalOwnedCastles(expedition, faction.id);
    if (ownedCastles.length > 0) {
      if ((faction.heroes?.length || 0) > 0) {
        objEntry = placeResurrectedRivalSquad(expedition, faction, ownedCastles[0]);
      } else {
        faction.heroesDefeated = true;
        faction.lastAction = 'Герои пали — готовит воскрешение в замке';
        return { events, pendingAttack: null };
      }
    }
    if (!objEntry) {
      faction.alive = false;
      faction.defeated = true;
      faction.lastAction = 'Повержен';
      releaseRivalProperties(expedition, faction.id);
      syncRivalGoalStatus(expedition);
      return { events: [], pendingAttack: null };
    }
  }
  const maxMove = BASE_MOVE_POINTS + getSquadGlobalBonuses(faction.heroes || []).mapSpeed;
  faction.maxMovePoints = maxMove;
  faction.movePoints = maxMove;
  const travelSteps = [{ x: faction.x, y: faction.y }];

  // Экономика, прокачка героев и найм в своих замках (если ещё не собрали доход на фазе воскрешения)
  for (const h of faction.heroes || []) {
    autoInvestHeroPoints(h, h.role, faction.faction || 'human');
  }
  if (events.length === 0) {
    collectRivalIncome(expedition, faction, isNewWeek);
    const buildActs = runRivalCastleManagement(expedition, faction);
    if (buildActs[0]) {
      events.push(`«${faction.name}» ${buildActs[0]}.`);
    }
  }

  let pendingAttack = null;
  let guardLoops = 0;
  const skippedKeys = new Set();

  while (faction.movePoints >= 1 && guardLoops < 10) {
    guardLoops += 1;
    const target = pickRivalTarget(expedition, faction, skippedKeys);
    if (!target) break;
    const targetKey = `${target.x},${target.y}`;

    const targetObj = expedition.tiles[target.y]?.[target.x]?.object;
    const isSouthOnlyTarget = isSouthOnlyEntranceObject(targetObj);
    const alreadyAtEntrance = isSouthOnlyTarget
      ? (faction.x === target.x && faction.y === target.y + 1)
      : Math.max(Math.abs(target.x - faction.x), Math.abs(target.y - faction.y)) <= 1;
    if (alreadyAtEntrance) {
      const res = resolveRivalInteraction(expedition, faction, target, objEntry);
      if (res.event) events.push(res.event);
      if (res.attackedPlayer) {
        pendingAttack = { faction, squad: res.squad, rivalObj: objEntry.obj, pos: { x: faction.x, y: faction.y } };
        break;
      }
      skippedKeys.add(targetKey);
      faction.movePoints = Math.max(0, faction.movePoints - 1);
      continue;
    }

    // Выбираем проходимую цель для pathfinder (для замков/шахт/жилищ — строго южный вход, даже если там стоит нейтральная охрана)
    const walkTarget = targetObj
      ? findNearestEmptyNeighbor(expedition, target.x, target.y, faction.x, faction.y, true)
      : { x: target.x, y: target.y };
    if (!walkTarget) {
      skippedKeys.add(targetKey);
      continue;
    }

    const pathRes = findMapPath(
      expedition,
      walkTarget.x,
      walkTarget.y,
      { x: faction.x, y: faction.y },
      { ignoreAggro: true }
    );
    const steps = pathRes?.path || [];
    if (!steps.length) {
      skippedKeys.add(targetKey);
      continue;
    }

    let moved = false;
    let blockedByStrongEnemy = false;
    for (const step of steps) {
      const cost = getStepCost(expedition, faction.x, faction.y, step.x, step.y);
      if (cost > faction.movePoints) break;
      const destTile = expedition.tiles[step.y]?.[step.x];
      if (!destTile || !isPassable(destTile)) break;
      if (destTile.object && destTile.object.id !== objEntry.obj.id) {
        const dObj = destTile.object;
        if (isNeutralEnemyObj(dObj)) {
          const combat = resolveNeutralGuardCombat(expedition, faction, destTile, objEntry);
          if (combat.event) events.push(combat.event);
          if (!combat.cleared) {
            blockedByStrongEnemy = true;
            break;
          }
        } else if (dObj.type === OBJECT_TYPES.GOLD_PILE) {
          if (!dObj.collected) {
            const res = resolveRivalInteraction(expedition, faction, { kind: 'gold', x: step.x, y: step.y, obj: dObj }, objEntry);
            if (res.event) events.push(res.event);
          }
          destTile.object = null;
        } else if (dObj.type === OBJECT_TYPES.CHEST) {
          if (!dObj.opened) {
            const res = resolveRivalInteraction(expedition, faction, { kind: 'chest', x: step.x, y: step.y, obj: dObj }, objEntry);
            if (res.event) events.push(res.event);
          }
          destTile.object = null;
        } else if (dObj.type === OBJECT_TYPES.SHRINE) {
          if (!dObj.visited) {
            const res = resolveRivalInteraction(expedition, faction, { kind: 'shrine', x: step.x, y: step.y, obj: dObj }, objEntry);
            if (res.event) events.push(res.event);
          }
          destTile.object = null;
          faction._pendingUnderObj = dObj;
        } else if (dObj.type === OBJECT_TYPES.START || dObj.type === OBJECT_TYPES.PORTAL) {
          destTile.object = null;
          faction._pendingUnderObj = dObj;
        } else {
          break;
        }
      }

      // Передвигаем объект соперника на новую свободную клетку (восстанавливая объект под ногами, если был)
      expedition.tiles[faction.y][faction.x].object = faction.underObj || null;
      faction.underObj = faction._pendingUnderObj || null;
      faction._pendingUnderObj = null;
      faction.x = step.x;
      faction.y = step.y;
      destTile.object = objEntry.obj;
      objEntry.x = step.x;
      objEntry.y = step.y;
      faction.movePoints = Math.max(0, faction.movePoints - cost);
      travelSteps.push({ x: step.x, y: step.y });
      moved = true;

      // Если подошли вплотную к игроку — атакуем только если не заведомо слабее!
      const pSq = getActiveSquad(expedition);
      if (pSq && Math.max(Math.abs(pSq.x - faction.x), Math.abs(pSq.y - faction.y)) <= 1) {
        const curBotPwr = calcRivalFactionPower(faction);
        const curPlrPwr = calcSquadPower(pSq.heroes || []).total;
        if (curBotPwr >= curPlrPwr * 0.72) {
          const atkRes = resolveRivalInteraction(expedition, faction, { kind: 'player', x: pSq.x, y: pSq.y, squad: pSq }, objEntry);
          if (atkRes.event) events.push(atkRes.event);
          pendingAttack = { faction, squad: pSq, rivalObj: objEntry.obj, pos: { x: faction.x, y: faction.y } };
          break;
        }
      }

      // Если подошли к своей цели — взаимодействуем
      const reachedTarget = isSouthOnlyTarget
        ? (faction.x === target.x && faction.y === target.y + 1)
        : Math.max(Math.abs(target.x - faction.x), Math.abs(target.y - faction.y)) <= 1;
      if (reachedTarget) {
        const res = resolveRivalInteraction(expedition, faction, target, objEntry);
        if (res.event) events.push(res.event);
        if (res.attackedPlayer) {
          pendingAttack = { faction, squad: res.squad, rivalObj: objEntry.obj, pos: { x: faction.x, y: faction.y } };
        }
        skippedKeys.add(targetKey);
        break;
      }
    }
    if (blockedByStrongEnemy) {
      skippedKeys.add(targetKey);
      continue;
    }
    if (pendingAttack || !moved) break;
  }

  faction.lastAction = events[events.length - 1] || 'Продвигается по карте';
  syncRivalMapObject(expedition, faction, objEntry);
  for (const ev of events) {
    expedition.log.unshift(ev);
  }
  if (expedition.log.length > 24) expedition.log.length = 24;
  return { events, pendingAttack, travelSteps };
}

export function runAllRivalTurns(expedition, isNewWeek = false) {
  const list = expedition?.rivalFactions || [];
  if (!list.length) return { events: [], pendingAttack: null, rivalMoves: [] };
  const allEvents = [];
  const rivalMoves = [];
  let pendingAttack = null;
  for (const faction of list) {
    if (!faction || !faction.alive || faction.defeated) continue;
    const res = executeRivalTurn(expedition, faction, isNewWeek);
    allEvents.push(...res.events);
    if (Array.isArray(res.travelSteps) && res.travelSteps.length > 1) {
      rivalMoves.push({
        factionId: faction.id,
        name: faction.name,
        color: faction.color || '#cf4a44',
        steps: res.travelSteps,
        events: res.events,
      });
    }
    if (res.pendingAttack && !pendingAttack) {
      pendingAttack = res.pendingAttack;
      break;
    }
  }
  return { events: allEvents, pendingAttack, rivalMoves };
}

export function markRivalDefeated(expedition, factionId, mapTilePos = null) {
  if (!expedition) return { eliminated: true, castlesLeft: 0 };
  const f = (expedition.rivalFactions || []).find((r) => r.id === factionId);
  if (mapTilePos) {
    const obj = expedition.tiles[mapTilePos.y]?.[mapTilePos.x]?.object;
    if (obj && obj.isRivalHeroSquad) {
      obj.cleared = true;
      expedition.tiles[mapTilePos.y][mapTilePos.x].object = f?.underObj || null;
      if (f) f.underObj = null;
    }
  }
  if (!f) {
    syncRivalGoalStatus(expedition);
    return { eliminated: true, castlesLeft: 0 };
  }
  const castles = getRivalOwnedCastles(expedition, f.id);
  if (castles.length > 0) {
    // У соперника остались замки — он НЕ выбывает, а будет копить ресурсы и воскрешать героев!
    const fallen = Array.isArray(f.fallenHeroes) ? f.fallenHeroes.slice() : [];
    for (const h of f.heroes || []) {
      if (!h) continue;
      if (!fallen.some((e) => (e.id || e.hero?.id) === h.id)) {
        h.currentHp = 0;
        h.currentHpRatio = 0;
        h.currentMp = 0;
        fallen.push({ id: h.id, name: h.name, role: h.role, level: h.level || 1, status: 'dead', hero: h });
      }
    }
    f.fallenHeroes = fallen;
    f.heroes = [];
    f.supportUnits = [];
    f.heroesDefeated = true;
    f.alive = true;
    f.defeated = false;
    f.objId = null;
    f.lastAction = 'Герои пали — готовит воскрешение в замке';
    syncRivalGoalStatus(expedition);
    return { eliminated: false, castlesLeft: castles.length };
  }
  // Ни героев, ни замков — соперник полностью повержен
  f.heroes = [];
  f.supportUnits = [];
  f.fallenHeroes = [];
  f.heroesDefeated = true;
  f.alive = false;
  f.defeated = true;
  f.objId = null;
  f.lastAction = 'Повержен';
  releaseRivalProperties(expedition, f.id);
  syncRivalGoalStatus(expedition);
  return { eliminated: true, castlesLeft: 0 };
}

export function checkRivalEliminationOnCastleLoss(expedition, prevOwnerId) {
  if (!expedition || !prevOwnerId || prevOwnerId === 'p1') return { eliminated: false, castlesLeft: 0 };
  const f = (expedition.rivalFactions || []).find((r) => r.id === prevOwnerId);
  if (!f || f.defeated || !f.alive) return { eliminated: Boolean(f?.defeated), castlesLeft: 0 };
  const castles = getRivalOwnedCastles(expedition, f.id);
  const hasHeroes = !f.heroesDefeated && Array.isArray(f.heroes) && f.heroes.length > 0;
  if (!hasHeroes && castles.length === 0) {
    f.heroes = [];
    f.supportUnits = [];
    f.fallenHeroes = [];
    f.heroesDefeated = true;
    f.alive = false;
    f.defeated = true;
    f.objId = null;
    f.lastAction = 'Повержен (потерял все замки)';
    releaseRivalProperties(expedition, f.id);
    syncRivalGoalStatus(expedition);
    expedition.log.unshift(`Соперник «${f.name}» потерял последний замок и полностью повержен!`);
    return { eliminated: true, castlesLeft: 0, faction: f };
  }
  syncRivalGoalStatus(expedition);
  return { eliminated: false, castlesLeft: castles.length, faction: f };
}
