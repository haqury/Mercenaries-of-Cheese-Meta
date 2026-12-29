import {
  BASE_MOVE_POINTS,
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
import { findMapPath, getStepCost, getActiveSquad, ensureCastleState, getDwellingUpgradeInfo, checkResourceCost, spendResourceCost, recalcCastleBonuses, isSouthOnlyEntranceObject } from './mapLogic.js';
import { isPassable } from './mapGen.js';
import { getSquadGlobalBonuses } from '../perks.js';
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
    // Если бот рядом со своим замком и там есть гильдия магов — реген MP
    const mLv = c.mageGuild?.level || 0;
    if (mLv > 0 && Math.hypot(faction.x - c.x, faction.y - c.y) <= 2) {
      for (const h of faction.heroes || []) {
        const stats = getHeroTotalStats(h);
        const maxMp = Math.max(0, stats.mp);
        h.currentMp = Math.min(maxMp, getHeroCurrentMp(h, maxMp) + mLv * 10);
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

export function runRivalCastleManagement(expedition, faction) {
  const castles = getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, faction.id);
  const actions = [];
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
    // 5. Нанимаем существ в армию соперника
    for (const uid of unitIds.slice().reverse()) {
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

function findNearestEmptyNeighbor(expedition, tx, ty, fromX, fromY) {
  const targetObj = expedition.tiles[ty]?.[tx]?.object;
  if (isSouthOnlyEntranceObject(targetObj)) {
    const sy = ty + 1;
    if (sy < expedition.rows) {
      const sTile = expedition.tiles[sy]?.[tx];
      if (sTile && isPassable(sTile) && (!sTile.object || (tx === fromX && sy === fromY))) {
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
      if (tile.object) continue;
      const d = Math.hypot(x - fromX, y - fromY);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}

export function pickRivalTarget(expedition, faction) {
  const ownedCastles = getOwnedObjects(expedition, OBJECT_TYPES.CASTLE, faction.id);
  const botPower = calcRivalFactionPower(faction);
  const playerSq = getActiveSquad(expedition);
  const playerPower = playerSq ? calcSquadPower(playerSq.heroes || []).total + (playerSq.supportUnits || []).length * 45 : 200;

  // Приоритет 1: Если у бота ещё нет НИ ОДНОГО замка — срочно захватывает ближайший нейтральный!
  if (ownedCastles.length === 0) {
    let bestCastle = null;
    let bestScore = Infinity;
    for (let y = 0; y < expedition.rows; y++) {
      for (let x = 0; x < expedition.cols; x++) {
        const o = expedition.tiles[y][x].object;
        if (o && o.type === OBJECT_TYPES.CASTLE && !o.owner) {
          let dist = Math.hypot(x - faction.x, y - faction.y);
          if (o.id === faction.homeCastleId) dist *= 0.45;
          if (dist < bestScore) {
            bestScore = dist;
            bestCastle = { kind: 'castle', x, y, obj: o };
          }
        }
      }
    }
    if (bestCastle) return bestCastle;
  }

  // Приоритет 2: Если игрок рядом и бот достаточно силён — атакует игрока!
  if (playerSq) {
    const pDist = Math.hypot(playerSq.x - faction.x, playerSq.y - faction.y);
    if (pDist <= faction.maxMovePoints + 2 && botPower >= playerPower * 0.72) {
      return { kind: 'player', x: playerSq.x, y: playerSq.y, squad: playerSq };
    }
  }

  // Сканируем карту для лучшей точки интереса
  let best = null;
  let bestScore = Infinity;
  for (let y = 0; y < expedition.rows; y++) {
    for (let x = 0; x < expedition.cols; x++) {
      const o = expedition.tiles[y][x].object;
      if (!o) continue;
      const dist = Math.hypot(x - faction.x, y - faction.y);
      if (o.type === OBJECT_TYPES.CHEST && !o.opened && dist <= 7) {
        const sc = dist * 0.9;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'chest', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.GOLD_PILE && !o.collected && dist <= 6) {
        const sc = dist * 1.05;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'gold', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.MINE && o.owner !== faction.id && dist <= 10) {
        const sc = dist * (o.owner ? 1.5 : 0.95);
        if (sc < bestScore) { bestScore = sc; best = { kind: 'mine', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.DWELLING && (o.stock || 0) > 0 && faction.localGold >= (o.unitCost || 45) && dist <= 8) {
        const sc = dist * 1.15;
        if (sc < bestScore) { bestScore = sc; best = { kind: 'dwelling', x, y, obj: o }; }
      } else if (o.type === OBJECT_TYPES.CASTLE && o.owner !== faction.id) {
        const guardPwr = o.enemy?.power || 120;
        if (botPower >= guardPwr * 0.78) {
          const sc = dist * (o.owner === 'p1' ? 1.2 : 1.0);
          if (sc < bestScore) { bestScore = sc; best = { kind: 'castle', x, y, obj: o }; }
        }
      }
    }
  }
  if (best) return best;

  // Приоритет последний: выдвигаемся в сторону игрока
  if (playerSq) {
    return { kind: 'player', x: playerSq.x, y: playerSq.y, squad: playerSq };
  }
  return null;
}

function applyBotAttrition(faction, lossRatio) {
  const r = Math.max(0.05, Math.min(0.45, lossRatio));
  const nextSupports = [];
  for (const su of faction.supportUnits || []) {
    const keep = Math.max(1, Math.floor((su.count || 1) * (1 - r)));
    if (keep > 0) nextSupports.push({ ...su, count: keep });
  }
  faction.supportUnits = nextSupports;
  const xpGain = Math.round(xpToNextLevel(1) * 0.65);
  const heroes = faction.heroes || [];
  if (heroes.length > 0) {
    const share = Math.max(10, Math.floor(xpGain / heroes.length));
    for (const h of heroes) applyHeroXp(h, share);
  }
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
  const objEntry = findRivalMapObject(expedition, faction);
  if (!objEntry) {
    faction.alive = false;
    return { events: [], pendingAttack: null };
  }
  const events = [];
  const maxMove = BASE_MOVE_POINTS + getSquadGlobalBonuses(faction.heroes || []).mapSpeed;
  faction.maxMovePoints = maxMove;
  faction.movePoints = maxMove;

  // Экономика и найм в своих замках
  collectRivalIncome(expedition, faction, isNewWeek);
  const buildActs = runRivalCastleManagement(expedition, faction);
  if (buildActs[0]) {
    events.push(`«${faction.name}» ${buildActs[0]}.`);
  }

  let pendingAttack = null;
  let guardLoops = 0;

  while (faction.movePoints >= 1 && guardLoops < 4) {
    guardLoops += 1;
    const target = pickRivalTarget(expedition, faction);
    if (!target) break;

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
      faction.movePoints = Math.max(0, faction.movePoints - 1);
      continue;
    }

    // Выбираем проходимую цель для pathfinder (для замков и шахт — строго южный вход)
    const walkTarget = targetObj
      ? findNearestEmptyNeighbor(expedition, target.x, target.y, faction.x, faction.y)
      : { x: target.x, y: target.y };
    if (!walkTarget) break;

    const pathRes = findMapPath(
      expedition,
      walkTarget.x,
      walkTarget.y,
      { x: faction.x, y: faction.y }
    );
    const steps = pathRes?.path || [];
    if (!steps.length) break;

    let moved = false;
    for (const step of steps) {
      const cost = getStepCost(expedition, faction.x, faction.y, step.x, step.y);
      if (cost > faction.movePoints) break;
      const destTile = expedition.tiles[step.y]?.[step.x];
      if (!destTile || !isPassable(destTile)) break;
      if (destTile.object && destTile.object.id !== objEntry.obj.id) break;

      // Передвигаем объект соперника на новую свободную клетку
      expedition.tiles[faction.y][faction.x].object = null;
      faction.x = step.x;
      faction.y = step.y;
      destTile.object = objEntry.obj;
      objEntry.x = step.x;
      objEntry.y = step.y;
      faction.movePoints = Math.max(0, faction.movePoints - cost);
      moved = true;

      // Если подошли вплотную к игроку — немедленная атака!
      const pSq = getActiveSquad(expedition);
      if (pSq && Math.max(Math.abs(pSq.x - faction.x), Math.abs(pSq.y - faction.y)) <= 1) {
        const atkRes = resolveRivalInteraction(expedition, faction, { kind: 'player', x: pSq.x, y: pSq.y, squad: pSq }, objEntry);
        if (atkRes.event) events.push(atkRes.event);
        pendingAttack = { faction, squad: pSq, rivalObj: objEntry.obj, pos: { x: faction.x, y: faction.y } };
        break;
      }

      // Если подошли вплотную к своей цели — взаимодействуем
      if (Math.max(Math.abs(target.x - faction.x), Math.abs(target.y - faction.y)) <= 1) {
        const res = resolveRivalInteraction(expedition, faction, target, objEntry);
        if (res.event) events.push(res.event);
        if (res.attackedPlayer) {
          pendingAttack = { faction, squad: res.squad, rivalObj: objEntry.obj, pos: { x: faction.x, y: faction.y } };
        }
        break;
      }
    }
    if (pendingAttack || !moved) break;
  }

  faction.lastAction = events[events.length - 1] || 'Продвигается по карте';
  syncRivalMapObject(expedition, faction, objEntry);
  for (const ev of events) {
    expedition.log.unshift(ev);
  }
  if (expedition.log.length > 24) expedition.log.length = 24;
  return { events, pendingAttack };
}

export function runAllRivalTurns(expedition, isNewWeek = false) {
  const list = expedition?.rivalFactions || [];
  if (!list.length) return { events: [], pendingAttack: null };
  const allEvents = [];
  let pendingAttack = null;
  for (const faction of list) {
    if (!faction || !faction.alive || faction.defeated) continue;
    const res = executeRivalTurn(expedition, faction, isNewWeek);
    allEvents.push(...res.events);
    if (res.pendingAttack && !pendingAttack) {
      pendingAttack = res.pendingAttack;
      break;
    }
  }
  return { events: allEvents, pendingAttack };
}

export function markRivalDefeated(expedition, factionId, mapTilePos = null) {
  if (!expedition) return;
  const f = (expedition.rivalFactions || []).find((r) => r.id === factionId);
  if (f) {
    f.alive = false;
    f.defeated = true;
    f.lastAction = 'Повержен';
    // Освобождаем замки и шахты побеждённого соперника обратно в нейтральные
    for (let y = 0; y < expedition.rows; y++) {
      for (let x = 0; x < expedition.cols; x++) {
        const o = expedition.tiles[y]?.[x]?.object;
        if (!o) continue;
        if (o.owner === f.id) {
          o.owner = null;
          o.captured = false;
        }
      }
    }
  }
  if (mapTilePos) {
    const obj = expedition.tiles[mapTilePos.y]?.[mapTilePos.x]?.object;
    if (obj && obj.isRivalHeroSquad) {
      obj.cleared = true;
      expedition.tiles[mapTilePos.y][mapTilePos.x].object = null;
    }
  }
}
