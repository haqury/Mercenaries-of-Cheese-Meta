import {
  ELEMENTS,
  ELEMENT_IDS,
  ENEMY_TEMPLATES,
  HEX_COLS,
  HEX_ROWS,
  MAX_EXPEDITION_UNITS,
  ROLES,
  SUPPORT_UNIT_TYPES,
  getCastleFortificationSpec,
  getCreatureTemplate,
  getCreatureTypeMeta,
  getDefaultCreatureResists,
} from './constants.js';
import {
  applyElementalResist,
  applyHeroXp,
  calcDamage,
  calcHealAmount,
  calcSummonCount,
  calcXpPercent,
  getHeroCreatureType,
  getHeroResists,
  getHeroTotalStats,
  xpFromBuffCast,
  xpFromBuffShare,
  xpFromDamageAbsorbed,
  xpFromDamageDealt,
  xpFromDebuffCast,
  xpFromHeal,
  xpToNextLevelBigInt,
} from './formulas.js';
import { findHexPath, findHexStepToward, getFlyingReachableHexes, getHexLine, getHexNeighbors, getReachableHexes, hexDistance, hexKey, inHexBounds } from './hex.js';
import { generateItem } from './items.js';
import {
  COMBAT_SKILL_CATALOG,
  RANGED_MODES,
  SPELL_CATALOG,
  getAuraEffectNumbers,
  getAuraRadius,
  getAuraUpkeepMp,
  getHeroActiveAuras,
  getHeroUnlockedAuras,
  getHeroCombatPassiveBonuses,
  getHeroExplosiveMagicSpec,
  getHeroMagicAttackRange,
  getHeroUnlockedCombatSkills,
  getHeroUnlockedSpells,
  getMeleeArcHexes,
  getMeleeDebuffSpec,
  getMeleePierceHexes,
  getMeleeWhirlwindHexes,
  getRangedAffectedHexes,
  getRangedDamageMult,
  getRangedModeBase,
  getSpellMpCost,
  getSpellTierName,
  getHeroSpecBonus,
  getSquadBestCreatureSpec,
  getSquadGlobalBonuses,
  normalizeHeroPerks,
  resolveSquadNecromancyAllocations,
} from '../perks.js';
import {
  getHeroVisualStatBonus,
  getHeroWeaponAttackMode,
  getHeroWeaponDamageProfile,
  hasDualWieldAttack,
  isMagicWeapon,
  isMountItem,
  normalizeHeroProgressionAndStorage,
  normalizeHeroVisualEquipment,
} from '../state.js';
import { clone, makeId } from './rng.js';

export const WIDE_CREATURE_IDS = new Set([
  'royal_griffin',
  'paladin',
  'archangel',
  'seraph',
  'ud_dread_knight',
  'ud_bone_dragon',
  'el_phoenix',
  'dark_knight',
  'elder_dragon',
  'lich_archon',
  'void_behemoth',
]);

export const FLYING_CREATURE_IDS = new Set([
  'royal_griffin',
  'archangel',
  'seraph',
  'ud_wraith',
  'ud_bone_dragon',
  'el_pixie',
  'el_phoenix',
  'elder_dragon',
]);

export function isUnitFlying(unit) {
  if (!unit) return false;
  if (unit.flying === true || unit.moveType === 'fly') return true;
  const typeId = unit.supportTypeId || unit.enemyTypeId || '';
  return FLYING_CREATURE_IDS.has(typeId);
}

export function getUnitTailDx(unit) {
  if (!unit || (unit.width || 1) < 2) return 0;
  return unit.team === 'enemy' ? 1 : -1;
}

export function getUnitHexesAt(unit, q = unit?.q, r = unit?.r) {
  if (!unit) return [];
  if ((unit.width || 1) < 2) return [{ q, r }];
  return [
    { q, r },
    { q: q + getUnitTailDx(unit), r },
  ];
}

export function getUnitOccupiedHexes(unit) {
  return getUnitHexesAt(unit, unit?.q, unit?.r);
}

export function canUnitStandAt(unit, q, r, blockedSet) {
  for (const h of getUnitHexesAt(unit, q, r)) {
    if (!inHexBounds(h.q, h.r)) return false;
    if (blockedSet && blockedSet.has(hexKey(h.q, h.r))) return false;
  }
  return true;
}

export function getUnitHexDistance(a, b) {
  const aHexes = a && (a.width || 1) >= 2 && a.team !== undefined ? getUnitOccupiedHexes(a) : [a];
  const bHexes = b && (b.width || 1) >= 2 && b.team !== undefined ? getUnitOccupiedHexes(b) : [b];
  let best = Infinity;
  for (const ah of aHexes) {
    for (const bh of bHexes) {
      const d = hexDistance(ah, bh);
      if (d < best) best = d;
    }
  }
  return best;
}

function createHeroUnit(hero, team, q, r, castleAtkPct = 0, castleDefPct = 0) {
  normalizeHeroPerks(hero);
  normalizeHeroVisualEquipment(hero);
  normalizeHeroProgressionAndStorage(hero);
  const role = ROLES[hero.role] || ROLES.warrior;
  const stats = getHeroTotalStats(hero);
  const maxHp = stats.hp;
  const maxMp = Math.max(0, stats.mp || 0);
  const startHp = typeof hero.currentHp === 'number' && Number.isFinite(hero.currentHp)
    ? Math.max(1, Math.min(maxHp, Math.round(hero.currentHp)))
    : Math.max(1, Math.min(maxHp, Math.round(maxHp * Math.max(0, Math.min(1, hero.currentHpRatio ?? 1)))));
  const startMp = typeof hero.currentMp === 'number' && Number.isFinite(hero.currentMp)
    ? Math.max(0, Math.min(maxMp, Math.round(hero.currentMp)))
    : maxMp;
  const wt = hero.mainHand?.weaponType || null;
  const magicAtkRange = isMagicWeapon(wt) ? getHeroMagicAttackRange(hero) : 0;
  const attackMode = isMagicWeapon(wt)
    ? magicAtkRange > 0 ? 'magic' : 'melee'
    : getHeroWeaponAttackMode(hero);
  const visBonus = getHeroVisualStatBonus(hero);
  const weaponRange =
    attackMode === 'ranged'
      ? 24
      : attackMode === 'magic'
        ? magicAtkRange
        : 1;

  const typeMeta = getHeroCreatureType(hero);
  return {
    id: makeId('u'),
    sourceHeroId: hero.id,
    name: hero.name,
    short: role.short,
    role: role.id,
    roleName: role.name,
    unitKind: 'hero',
    team,
    color: role.color,
    portraitSeed: hero.portraitSeed || 0,
    use3DModel: Boolean(hero.use3DModel),
    level: hero.level,
    perks: clone(hero.perks),
    mainHand: clone(hero.mainHand),
    offHand: clone(hero.offHand),
    armor: clone(hero.armor),
    helmet: clone(hero.helmet),
    boots: clone(hero.boots),
    gloves: clone(hero.gloves),
    belt: clone(hero.belt || Array(6).fill(null)),
    quickSpells: clone(hero.quickSpells || Array(6).fill(null)),
    attackMode,
    width: isMountItem(hero.mainHand) ? 2 : 1,
    q,
    r,
    hp: startHp,
    maxHp,
    mp: startMp,
    maxMp,
    atk: Math.round(stats.atk * (1 + castleAtkPct)),
    def: Math.round(stats.def * (1 + castleDefPct)),
    ranged: Math.round((stats.ranged ?? stats.atk) * (1 + castleAtkPct)),
    mag: stats.mag,
    spd: stats.spd,
    range: weaponRange,
    skillRange: weaponRange,
    rangedRange: attackMode === 'ranged' ? 24 : attackMode === 'magic' ? magicAtkRange : 12,
    moveRange: 5 + (visBonus.moveRange || 0),
    creatureType: typeMeta.id,
    creatureTypeName: typeMeta.name,
    creatureTypeColor: typeMeta.color,
    resists: getHeroResists(hero),
    elemDmg: clone(stats.elemDmg || { water: 0, earth: 0, air: 0, fire: 0, light: 0, dark: 0 }),
    skillName: null,
    skillDesc: null,
    skillCooldown: 0,
    skillMpCost: 0,
    cooldown: 0,
    magicCooldown: 0,
    auraSuspended: false,
    enabledAuraIds: [],
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
    hasWaited: false,
    _waitResumed: false,
    maxRetaliationsPerRound: 1 + getHeroCombatPassiveBonuses(hero).retaliationBonus,
    retaliationsLeft: 1 + getHeroCombatPassiveBonuses(hero).retaliationBonus,
  };
}

export function getAliveStackCount(unit) {
  if (!unit || !unit.alive) return 0;
  if (unit.unitHp && unit.unitHp > 0) {
    return Math.max(0, Math.ceil(unit.hp / unit.unitHp));
  }
  return 1;
}

function createSupportUnit(sup, q, r, squadHeroes = [], team = 'ally') {
  const tpl = getCreatureTemplate(sup.typeId);
  if (!tpl) return null;
  const bestSpec = getSquadBestCreatureSpec(squadHeroes, sup.typeId);
  const specRank = bestSpec.rank > 0 ? bestSpec.rank : 0;
  const specStatPct = bestSpec.rank > 0 ? bestSpec.statPct : 0;
  const specMult = 1 + specStatPct;
  const count = Math.max(1, Math.floor(Number(sup.count || 1)));
  const unitHp = Math.round(tpl.hp * specMult);
  const maxHp = unitHp * count;
  const typeMeta = getCreatureTypeMeta(tpl);

  // Доли владения существом для распределения боевого опыта (некромантия и специализация)
  let ownerShares = null;
  let necroOwnersCopy = null;
  const specRanksByHero = {};
  if (team === 'ally' && Array.isArray(squadHeroes) && squadHeroes.length > 0) {
    const shares = {};
    let necroSum = 0;
    if (sup.necroOwners && typeof sup.necroOwners === 'object') {
      necroOwnersCopy = {};
      for (const [hid, rawW] of Object.entries(sup.necroOwners)) {
        const w = Math.max(0, Number(rawW || 0));
        if (w > 0) {
          necroOwnersCopy[hid] = w;
          shares[hid] = (shares[hid] || 0) + w;
          necroSum += w;
        }
      }
    }
    const specEntries = [];
    let specRankSum = 0;
    for (const h of squadHeroes) {
      const hid = h?.sourceHeroId || h?.id || null;
      if (!hid) continue;
      const bonus = getHeroSpecBonus(h, sup.typeId);
      if (bonus.rank > 0) {
        specRanksByHero[hid] = bonus.rank;
        specEntries.push({ hid, rank: bonus.rank });
        specRankSum += bonus.rank;
      }
    }
    const includeSpec = specEntries.length > 0 && (Boolean(sup.fromReserve) || specRank > 0 || necroSum === 0);
    if (includeSpec && specRankSum > 0) {
      if (necroSum > 0) {
        const specWeightTotal = Math.max(0, count - necroSum);
        if (specWeightTotal > 0) {
          for (const se of specEntries) {
            shares[se.hid] = (shares[se.hid] || 0) + (se.rank / specRankSum) * specWeightTotal;
          }
        }
      } else {
        for (const se of specEntries) {
          shares[se.hid] = (shares[se.hid] || 0) + se.rank;
        }
      }
    }
    if (Object.keys(shares).length > 0) ownerShares = shares;
  }

  return {
    id: makeId('u'),
    sourceHeroId: null,
    sourceSupportId: sup.id || null,
    supportTypeId: tpl.id,
    enemyTypeId: tpl.enemyTypeId || null,
    fromReserve: Boolean(sup.fromReserve),
    necroOwners: necroOwnersCopy,
    ownerShares,
    specRanksByHero,
    specRank,
    specStatPct,
    specHeroId: bestSpec.rank > 0 ? (bestSpec.heroId || null) : null,
    specHeroName: bestSpec.heroName || '',
    specHeroLevel: bestSpec.heroLevel || 0,
    unitHp,
    stackCount: count,
    initialStackCount: count,
    name: tpl.name,
    short: tpl.short || tpl.name.slice(0, 3).toUpperCase(),
    role: 'support',
    roleName: 'Существо',
    unitKind: 'support',
    team,
    color: tpl.color,
    level: Math.max(1, tpl.tier || 1),
    perks: null,
    width: WIDE_CREATURE_IDS.has(tpl.id) ? 2 : 1,
    q,
    r,
    hp: maxHp,
    maxHp,
    atk: tpl.atk,
    def: tpl.def,
    mag: tpl.mag || 8,
    spd: tpl.spd,
    attackMode: tpl.attackMode || null,
    range: tpl.skillType === 'ranged_volley' ? 24 : tpl.range || 1,
    skillRange: tpl.skillType === 'ranged_volley' ? 24 : tpl.range || 7,
    rangedRange: tpl.skillType === 'ranged_volley' ? 24 : (tpl.range > 1 ? tpl.range : 1),
    moveRange: tpl.moveRange,
    flying: FLYING_CREATURE_IDS.has(tpl.id),
    moveType: FLYING_CREATURE_IDS.has(tpl.id) ? 'fly' : 'walk',
    creatureType: typeMeta.id,
    creatureTypeName: typeMeta.name,
    creatureTypeColor: typeMeta.color,
    element: tpl.element || null,
    resists: getDefaultCreatureResists(tpl),
    skillType: tpl.skillType,
    skillName: tpl.skillName,
    skillDesc: tpl.skillDesc,
    auraRadius: tpl.auraRadius || 0,
    auraAtkPct: tpl.auraAtkPct || 0,
    auraDefPct: tpl.auraDefPct || 0,
    skillCooldown: tpl.skillType === 'passive_aura' ? 0 : 1,
    cooldown: 0,
    magicCooldown: 0,
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
    hasWaited: false,
    _waitResumed: false,
    maxRetaliationsPerRound: 1,
    retaliationsLeft: 1,
  };
}

function createEnemyUnit(entry, scale, q, r, index = 0, explicitStatScale = null) {
  const isObj = entry && typeof entry === 'object';
  const tplId = isObj ? entry.typeId : entry;
  const tpl = ENEMY_TEMPLATES[tplId] || SUPPORT_UNIT_TYPES[tplId] || ENEMY_TEMPLATES.goblin;
  const rawCount = isObj ? Number(entry.count || 1) : 1;
  const count = Math.max(1, Math.floor(rawCount));
  const statScale =
    explicitStatScale != null
      ? Math.max(0.65, Number(explicitStatScale))
      : isObj
        ? Math.max(0.85, Math.min(1.65, 0.9 + (Math.max(0.5, scale || 1) - 1) * 0.2))
        : Math.max(0.6, Number(scale || 1));
  const unitHp = Math.max(10, Math.round(tpl.hp * statScale));
  const maxHp = unitHp * count;
  const typeMeta = getCreatureTypeMeta(tpl);
  return {
    id: makeId('e'),
    sourceHeroId: null,
    enemyTypeId: tpl.id,
    name: tpl.name,
    short: tpl.short,
    role: 'enemy',
    roleName: tpl.tier >= 6 ? 'Элита' : 'Существо',
    unitKind: 'enemy',
    isStack: true,
    unitHp,
    stackCount: count,
    initialStackCount: count,
    team: 'enemy',
    color: tpl.color,
    level: Math.max(1, Math.round(tpl.tier || 1)),
    perks: null,
    width: WIDE_CREATURE_IDS.has(tpl.id) ? 2 : 1,
    q,
    r,
    hp: maxHp,
    maxHp,
    atk: Math.max(2, Math.round(tpl.atk * statScale)),
    def: Math.max(0, Math.round(tpl.def * statScale)),
    mag: Math.round((tpl.mag || 0) * statScale),
    spd: tpl.spd,
    range: tpl.range || 1,
    skillRange: tpl.range || 1,
    moveRange: tpl.moveRange || 3,
    flying: FLYING_CREATURE_IDS.has(tpl.id),
    moveType: FLYING_CREATURE_IDS.has(tpl.id) ? 'fly' : 'walk',
    creatureType: typeMeta.id,
    creatureTypeName: typeMeta.name,
    creatureTypeColor: typeMeta.color,
    element: tpl.element || null,
    resists: getDefaultCreatureResists(tpl),
    skillName: null,
    skillDesc: null,
    cooldown: 0,
    magicCooldown: 0,
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
    hasWaited: false,
    _waitResumed: false,
    maxRetaliationsPerRound: 1,
    retaliationsLeft: 1,
  };
}

/**
 * Рассчитывает итоговые боевые характеристики бойца с учётом бафов, дебафов,
 * обороны и пассивных аур (фиксированный радиус по рангу ауры) от героев на поле боя.
 */
export function getEffectiveStats(unit, battle = null) {
  let atkMult = 1;
  let defMult = 1;
  let defFlat = 0;
  let spdDelta = 0;

  for (const b of unit.buffs) {
    atkMult += b.atkPct || 0;
    defMult += b.defPct || 0;
    defFlat += b.defFlat || 0;
    spdDelta += b.spdFlat || 0;
  }
  for (const d of unit.debuffs) {
    atkMult -= d.atkPct || 0;
    defMult -= d.defPct || 0;
    spdDelta -= d.spdFlat || 0;
  }

  if (battle) {
    for (const source of battle.units) {
      if (!source.alive || source.auraSuspended) continue;
      if (source.unitKind === 'support' && source.skillType === 'passive_aura') {
        const rad = source.auraRadius || 1;
        if (source.team === unit.team && getUnitHexDistance(source, unit) <= rad) {
          atkMult += source.auraAtkPct || 0.15;
          defMult += source.auraDefPct || 0.12;
        }
        continue;
      }
      const auras = getHeroActiveAuras(source);
      if (!auras.length) continue;
      for (const aura of auras) {
        const rad = getAuraRadius(aura);
        if (getUnitHexDistance(source, unit) > rad) continue;
        const eff = getAuraEffectNumbers(aura);
        if (aura.mode === 'buff' && source.team === unit.team) {
          atkMult += eff.atkPct;
          defMult += eff.defPct;
        } else if (aura.mode === 'debuff' && source.team !== unit.team) {
          defMult += eff.defPct;
          atkMult += eff.atkPct;
        }
      }
    }
  }

  if (unit.defending) defMult += 0.35;

  // Существа работают как стеки HoMM3: сила атаки масштабируется числом живых бойцов
  const isStackedUnit = (unit.unitKind === 'support' || unit.isStack) && unit.unitHp > 0;
  const stackMult = isStackedUnit ? Math.max(1, getAliveStackCount(unit)) : 1;

  const specMult = unit.unitKind === 'support' && (unit.specStatPct || 0) > 0 ? 1 + unit.specStatPct : 1;

  return {
    atk: Math.max(2, Math.round(unit.atk * stackMult * specMult * Math.max(0.05, atkMult))),
    ranged: Math.max(2, Math.round((unit.ranged ?? unit.atk) * stackMult * specMult * Math.max(0.05, atkMult))),
    def: Math.max(0, Math.round((unit.def + defFlat) * specMult * Math.max(0.05, defMult))),
    mag: unit.mag,
    spd: Math.max(2, unit.spd + spdDelta),
    stackCount: stackMult,
  };
}

function initContribution(heroUnits) {
  const map = {};
  for (const u of heroUnits) {
    map[u.sourceHeroId] = {
      heroId: u.sourceHeroId,
      name: u.name,
      roleName: u.roleName,
      levelBefore: u.level,
      damageDealt: 0,
      damageAbsorbed: 0,
      healingDone: 0,
      buffBaseXp: 0,
      buffXpShare: 0,
      specXpShare: 0,
      debuffsApplied: 0,
      auraDamage: 0,
      magicContrib: 0,
      kills: 0,
      totalXp: 0,
      levelsGained: 0,
      levelAfter: u.level,
    };
  }
  return map;
}

export function createSiegeState(config = {}) {
  const level = Math.max(1, Math.floor(Number(config.siegeLevel || 0)));
  if (level < 2) return null;
  const spec = getCastleFortificationSpec(level);
  if (!spec.hasWall) return null;
  const defenderTeam = config.siegeDefenderTeam === 'ally' ? 'ally' : 'enemy';
  const wallQ = defenderTeam === 'enemy' ? 10 : 4;
  const moatQ = spec.hasMoat ? (defenderTeam === 'enemy' ? 9 : 5) : null;
  const gateRow = 5;
  const walls = [];
  for (let r = 0; r < HEX_ROWS; r++) {
    const isGate = r === gateRow;
    const maxHp = isGate ? spec.gateHp : spec.wallHp;
    walls.push({
      id: `siege_wall_${r}`,
      q: wallQ,
      r,
      isGate,
      name: isGate ? 'Ворота' : 'Стена',
      hp: maxHp,
      maxHp,
      destroyed: false,
    });
  }
  const towers = [];
  if (spec.towerCount >= 1) {
    towers.push({ id: 'tower_keep', name: 'Центральная вышка', q: wallQ, r: gateRow, damage: spec.towerDamage });
  }
  if (spec.towerCount >= 2) {
    towers.push({ id: 'tower_top', name: 'Северная вышка', q: wallQ, r: 0, damage: spec.towerDamage });
  }
  if (spec.towerCount >= 3) {
    towers.push({ id: 'tower_bot', name: 'Южная вышка', q: wallQ, r: HEX_ROWS - 1, damage: spec.towerDamage });
  }
  const moat = [];
  if (spec.hasMoat && moatQ != null) {
    for (let r = 0; r < HEX_ROWS; r++) {
      moat.push({ q: moatQ, r });
    }
  }
  return {
    level: spec.level,
    name: spec.name,
    castleName: config.siegeCastleName || 'Замок',
    defenderTeam,
    wallQ,
    moatQ,
    gateRow,
    walls,
    towers,
    moat,
    moatDamage: spec.moatDamage || 0,
    lastTowerRound: 0,
  };
}

export function getSiegeWallAt(battle, q, r) {
  if (!battle?.siege?.walls) return null;
  return battle.siege.walls.find((w) => w.q === q && w.r === r) || null;
}

export function createBattleState(config) {
  const units = [];
  const occupied = new Set();
  const siege = createSiegeState(config);
  if (siege) {
    for (const w of siege.walls) occupied.add(hexKey(w.q, w.r));
    for (const m of siege.moat) occupied.add(hexKey(m.q, m.r));
  }

  const canReserveSpawn = (q, r, width = 1, tailDx = 0) => {
    for (let i = 0; i < width; i++) {
      const hq = q + i * tailDx;
      if (!inHexBounds(hq, r) || occupied.has(hexKey(hq, r))) return false;
    }
    return true;
  };
  const reserveSpawn = (q, r, width = 1, tailDx = 0) => {
    for (let i = 0; i < width; i++) {
      occupied.add(hexKey(q + i * tailDx, r));
    }
    return { q, r };
  };
  const pickSpawnHex = (prefCols, prefRows, fallbackCols, width = 1, tailDx = 0) => {
    const allRows = [];
    for (const r of prefRows) {
      if (r >= 0 && r < HEX_ROWS && !allRows.includes(r)) allRows.push(r);
    }
    for (let r = 0; r < HEX_ROWS; r++) {
      if (!allRows.includes(r)) allRows.push(r);
    }
    for (const r of prefRows) {
      if (r < 0 || r >= HEX_ROWS) continue;
      for (const q of prefCols) {
        if (canReserveSpawn(q, r, width, tailDx)) return reserveSpawn(q, r, width, tailDx);
      }
    }
    for (const q of fallbackCols) {
      for (const r of allRows) {
        if (canReserveSpawn(q, r, width, tailDx)) return reserveSpawn(q, r, width, tailDx);
      }
    }
    // Последний резерв по всему полю, чтобы широкий юнит точно не перекрыл чужую клетку
    for (let q = 0; q < HEX_COLS; q++) {
      for (const r of allRows) {
        if (canReserveSpawn(q, r, width, tailDx)) return reserveSpawn(q, r, width, tailDx);
      }
    }
    return reserveSpawn(fallbackCols[0] ?? (tailDx < 0 ? 1 : 0), 0, 1, 0);
  };

  // Раскладка 7 ячеек отряда сверху вниз по левому краю поля боя (как в Heroes of Might and Magic III)
  const SLOT_TO_HEX_ROW = [0, 2, 4, 5, 6, 8, 10];
  const makeRowFallbackOrder = (targetRow) => {
    const rows = [targetRow];
    for (let d = 1; d < HEX_ROWS; d++) {
      if (targetRow - d >= 0) rows.push(targetRow - d);
      if (targetRow + d < HEX_ROWS) rows.push(targetRow + d);
    }
    return rows;
  };

  const heroList = (config.playerHeroes || []).slice(0, MAX_EXPEDITION_UNITS);
  const supportList = config.supportUnits || [];
  const heroUnits = [];

  const spawnAllyHero = (h, slotIdx) => {
    const wt = h?.mainHand?.weaponType || null;
    const isWide = isMountItem(h?.mainHand);
    const width = isWide ? 2 : 1;
    const tailDx = isWide ? -1 : 0;
    const mode = isMagicWeapon(wt)
      ? getHeroMagicAttackRange(h) > 0 ? 'magic' : 'melee'
      : getHeroWeaponAttackMode(h);
    const preferredCols = isWide
      ? (mode === 'melee' ? [2, 1, 3] : [1, 2, 3])
      : (mode === 'melee' ? [1, 0, 2] : [0, 1, 2]);
    const targetRow = SLOT_TO_HEX_ROW[Math.max(0, Math.min(SLOT_TO_HEX_ROW.length - 1, slotIdx))];
    const pos = pickSpawnHex(preferredCols, makeRowFallbackOrder(targetRow), isWide ? [1, 2, 3] : [0, 1, 2], width, tailDx);
    const u = createHeroUnit(h, 'ally', pos.q, pos.r, config.castleAtkPct || 0, config.castleDefPct || 0);
    u.slotIdx = slotIdx;
    heroUnits.push(u);
    units.push(u);
  };

  const spawnAllySupport = (s, slotIdx) => {
    const tpl = getCreatureTemplate(s.typeId);
    if (!tpl) return;
    const isWide = WIDE_CREATURE_IDS.has(tpl.id);
    const width = isWide ? 2 : 1;
    const tailDx = isWide ? -1 : 0;
    const isRanged = tpl.skillType === 'ranged_volley' || (tpl.range || 1) > 1;
    const preferredCols = isWide
      ? (isRanged ? [1, 2, 3] : [2, 1, 3])
      : (isRanged ? [0, 1, 2] : [1, 0, 2]);
    const targetRow = SLOT_TO_HEX_ROW[Math.max(0, Math.min(SLOT_TO_HEX_ROW.length - 1, slotIdx))];
    const pos = pickSpawnHex(preferredCols, makeRowFallbackOrder(targetRow), isWide ? [1, 2, 3, 4] : [0, 1, 2, 3], width, tailDx);
    const u = createSupportUnit(s, pos.q, pos.r, heroList);
    if (!u) return;
    u.slotIdx = slotIdx;
    units.push(u);
  };

  const placedHeroIds = new Set();
  const placedSupportKeys = new Set();
  const slotOrder = Array.isArray(config.slotOrder) ? config.slotOrder : null;
  const heroById = new Map(heroList.map((h) => [h.id, h]));
  const supportById = new Map();
  supportList.forEach((s, idx) => {
    const key = s?.id || `idx:${idx}`;
    supportById.set(key, s);
  });

  if (slotOrder) {
    for (let slotIdx = 0; slotIdx < MAX_EXPEDITION_UNITS; slotIdx++) {
      const token = slotOrder[slotIdx];
      if (typeof token !== 'string') continue;
      if (token.startsWith('hero:')) {
        const hid = token.slice(5);
        const h = heroById.get(hid);
        if (h && !placedHeroIds.has(h.id)) {
          placedHeroIds.add(h.id);
          spawnAllyHero(h, slotIdx);
        }
      } else if (token.startsWith('support:')) {
        const sid = token.slice(8);
        const s = supportById.get(sid);
        if (s && !placedSupportKeys.has(sid)) {
          placedSupportKeys.add(sid);
          spawnAllySupport(s, slotIdx);
        }
      }
    }
  }

  // Размещаем оставшихся героев и существ, если slotOrder не был передан или был неполным
  let nextFreeSlot = 0;
  const takeFreeSlot = () => {
    while (nextFreeSlot < MAX_EXPEDITION_UNITS && typeof slotOrder?.[nextFreeSlot] === 'string') {
      const tok = slotOrder[nextFreeSlot];
      const valid =
        (tok.startsWith('hero:') && placedHeroIds.has(tok.slice(5))) ||
        (tok.startsWith('support:') && placedSupportKeys.has(tok.slice(8)));
      if (!valid) break;
      nextFreeSlot += 1;
    }
    const chosen = Math.min(MAX_EXPEDITION_UNITS - 1, nextFreeSlot);
    nextFreeSlot += 1;
    return chosen;
  };

  for (const h of heroList) {
    if (placedHeroIds.has(h.id)) continue;
    placedHeroIds.add(h.id);
    spawnAllyHero(h, takeFreeSlot());
  }
  supportList.forEach((s, idx) => {
    const key = s?.id || `idx:${idx}`;
    if (placedSupportKeys.has(key)) return;
    placedSupportKeys.add(key);
    spawnAllySupport(s, takeFreeSlot());
  });

  const isHeroVsHeroMode =
    config.mode === 'pvp' || config.mode === 'pvp_hotseat' || config.mode === 'raid_duel';

  if (isHeroVsHeroMode && config.rival) {
    const enemyRows = [5, 3, 7, 1, 9, 2, 8, 4, 6, 0, 10];
    const rivalHeroes = (config.rival.heroes || []).slice(0, MAX_EXPEDITION_UNITS);
    rivalHeroes.forEach((h, i) => {
      const wt = h?.mainHand?.weaponType || null;
      const isWide = isMountItem(h?.mainHand);
      const width = isWide ? 2 : 1;
      const tailDx = isWide ? 1 : 0;
      const mode = isMagicWeapon(wt)
        ? getHeroMagicAttackRange(h) > 0 ? 'magic' : 'melee'
        : getHeroWeaponAttackMode(h);
      const preferredCols = isWide
        ? (mode === 'melee' ? [HEX_COLS - 3, HEX_COLS - 2, HEX_COLS - 4] : [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4])
        : (mode === 'melee' ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 1] : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3]);
      const rowOrder = [enemyRows[i % enemyRows.length], ...enemyRows];
      const pos = pickSpawnHex(preferredCols, rowOrder, isWide ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4] : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3], width, tailDx);
      units.push(createHeroUnit(h, 'enemy', pos.q, pos.r, 0, 0));
    });
    const rivalSupports = Array.isArray(config.rival.supportUnits) ? config.rival.supportUnits : [];
    rivalSupports.slice(0, Math.max(0, MAX_EXPEDITION_UNITS - rivalHeroes.length)).forEach((s, i) => {
      const tpl = s ? getCreatureTemplate(s.typeId) : null;
      if (!tpl) return;
      const isWide = WIDE_CREATURE_IDS.has(tpl.id);
      const width = isWide ? 2 : 1;
      const tailDx = isWide ? 1 : 0;
      const isRanged = tpl.skillType === 'ranged_volley' || (tpl.range || 1) > 1;
      const preferredCols = isWide
        ? (isRanged ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4] : [HEX_COLS - 3, HEX_COLS - 2, HEX_COLS - 4])
        : (isRanged ? [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3] : [HEX_COLS - 2, HEX_COLS - 1, HEX_COLS - 3]);
      const rowOrder = [enemyRows[(rivalHeroes.length + i) % enemyRows.length], ...enemyRows];
      const pos = pickSpawnHex(preferredCols, rowOrder, isWide ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4] : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3], width, tailDx);
      const u = createSupportUnit(s, pos.q, pos.r, rivalHeroes, 'enemy');
      if (u) units.push(u);
    });
  } else if (config.enemyGroup) {
    const rows = [5, 3, 7, 1, 9, 2, 8, 4, 6, 0, 10];
    const groupUnits = Array.isArray(config.enemyGroup.units) ? config.enemyGroup.units : [];
    const statScale = config.enemyGroup.statScale ?? null;
    groupUnits.forEach((entry, i) => {
      const tplId = entry && typeof entry === 'object' ? entry.typeId : entry;
      const isWide = WIDE_CREATURE_IDS.has(tplId);
      const width = isWide ? 2 : 1;
      const tailDx = isWide ? 1 : 0;
      const isRanged =
        tplId === 'cultist' ||
        tplId === 'lich_archon' ||
        (ENEMY_TEMPLATES[tplId]?.range || SUPPORT_UNIT_TYPES[tplId]?.range || 1) > 1;
      const preferredCols = isWide
        ? (isRanged ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4] : [HEX_COLS - 3, HEX_COLS - 2, HEX_COLS - 4])
        : isRanged
          ? [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3]
          : i % 2 === 0
            ? [HEX_COLS - 2, HEX_COLS - 1, HEX_COLS - 3]
            : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3];
      const rowOrder = [rows[i % rows.length], ...rows];
      const pos = pickSpawnHex(preferredCols, rowOrder, isWide ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 4] : [HEX_COLS - 2, HEX_COLS - 1, HEX_COLS - 3], width, tailDx);
      units.push(createEnemyUnit(entry, config.enemyGroup.scale || 1, pos.q, pos.r, i, statScale));
    });
  }

  const obstacles = siege
    ? []
    : generateBattleObstacles(
        `${config.mode}_${config.title || 'b'}_${units.length}_${config.mapTilePos?.x ?? 0}_${config.mapTilePos?.y ?? 0}`,
        occupied
      );

  const initialLog = siege
    ? [
        `Осада (${siege.name}): ${config.title || siege.castleName}.`,
        `Начался бой: ${config.title || 'Сражение'}.`,
      ]
    : [`Начался бой: ${config.title || 'Сражение'}.`];

  const battle = {
    id: makeId('btl'),
    mode: config.mode,
    hotseat: Boolean(config.hotseat || config.mode === 'pvp_hotseat'),
    title: config.title || 'Тактический бой',
    round: 1,
    units,
    obstacles,
    siege,
    queue: [],
    waitQueue: [],
    activeUnitId: null,
    modeAction: 'move_attack', // 'move_attack' | 'skill' | 'ranged' | 'magic' | 'consumable'
    attackStance: 'melee', // 'melee' | 'ranged'
    activeSpellId: null,
    activeRangedMode: null,
    activeCombatSkillId: null,
    hoverStancePreview: null, // 'melee' | 'ranged' | null
    selectedHex: null,
    hoverHex: null,
    hoverApproach: null, // { targetId, q, r }
    finished: false,
    winner: null,
    contributions: initContribution(heroUnits),
    sourceHeroesSnapshot: clone(config.playerHeroes),
    castleRegenPct: config.castleRegenPct || 0,
    lootLevel: config.lootLevel || 1,
    goldReward: config.goldReward || 0,
    rival: config.rival || null,
    mapTilePos: config.mapTilePos || null,
    log: initialLog,
    events: [],
  };

  rebuildTurnQueue(battle);
  advanceToNextTurn(battle, true);
  return battle;
}

function generateBattleObstacles(seedStr, occupied) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const rng = () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
  const obstacles = [];
  const used = new Set(occupied);
  const kinds = ['rock', 'rock', 'log', 'ruin'];
  const targetCount = 5 + Math.floor(rng() * 3);
  let tries = 0;
  while (obstacles.length < targetCount && tries < 60) {
    tries += 1;
    const q = 4 + Math.floor(rng() * (HEX_COLS - 8));
    const r = 1 + Math.floor(rng() * (HEX_ROWS - 2));
    const k = hexKey(q, r);
    if (used.has(k)) continue;
    // Избегаем слипания препятствий в сплошную стену
    if (obstacles.some((o) => hexDistance(o, { q, r }) < 2)) continue;
    used.add(k);
    obstacles.push({ q, r, kind: kinds[Math.floor(rng() * kinds.length)] });
  }
  return obstacles;
}

export function getUnitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function getUnitAt(battle, q, r) {
  return battle.units.find(
    (u) => u.alive && getUnitOccupiedHexes(u).some((h) => h.q === q && h.r === r)
  ) || null;
}

export function getActiveUnit(battle) {
  return getUnitById(battle, battle.activeUnitId);
}

export function getBlockedHexSet(battle, excludeUnitId = null) {
  const set = new Set();
  const movingUnit = excludeUnitId ? getUnitById(battle, excludeUnitId) : null;
  for (const o of battle.obstacles || []) {
    set.add(hexKey(o.q, o.r));
  }
  if (battle.siege?.walls) {
    for (const w of battle.siege.walls) {
      if (w.destroyed) continue;
      if (w.isGate && movingUnit && movingUnit.team === battle.siege.defenderTeam) continue;
      set.add(hexKey(w.q, w.r));
    }
  }
  for (const u of battle.units) {
    if (!u.alive || u.id === excludeUnitId) continue;
    for (const h of getUnitOccupiedHexes(u)) {
      set.add(hexKey(h.q, h.r));
    }
  }
  return set;
}

export function canUnitUseRanged(unit) {
  if (!unit) return false;
  const wt = unit.mainHand?.weaponType || null;
  if (isMagicWeapon(wt)) {
    return getHeroMagicAttackRange(unit) > 0;
  }
  return (
    wt === 'bow' ||
    unit.supportTypeId === 'archer_servant' ||
    unit.attackMode === 'ranged' ||
    unit.attackMode === 'magic' ||
    (unit.range || 1) > 1
  );
}

export function canUnitShootAdjacent(unit) {
  if (!unit) return false;
  if (unit.canShootAdjacent) return true;
  if ((unit.perks?.combatSkills?.close_shot || 0) > 0) return true;
  return false;
}

export function getUnitRangedMaxRange(unit) {
  if (!unit) return 1;
  const wt = unit.mainHand?.weaponType || null;
  if (isMagicWeapon(wt)) {
    return Math.max(1, getHeroMagicAttackRange(unit));
  }
  return Math.max(unit.range || 1, unit.rangedRange || 24);
}

export function getUnitReachableHexes(battle, unit) {
  if (!battle || !unit || !unit.alive) return new Map();
  const blocked = getBlockedHexSet(battle, unit.id);
  const canEnter = (unit.width || 1) >= 2 ? (q, r) => canUnitStandAt(unit, q, r, blocked) : null;
  if (isUnitFlying(unit)) {
    return getFlyingReachableHexes(unit, unit.moveRange || 4, blocked, canEnter);
  }
  return getReachableHexes(unit, unit.moveRange || 4, blocked, canEnter);
}

/**
 * Расчёт штрафа дальности и препятствий для выстрелов из лука / дальней атаки.
 * Стрелять можно через всю карту, но урон падает от расстояния (>4 гексов) и укрытий на линии огня.
 */
export function getRangedPenalty(battle, attacker, target) {
  const dist = getUnitHexDistance(attacker, target);
  const fullRangeDist = 4;
  const distFactor = dist <= fullRangeDist ? 1 : Math.max(0.35, 1 - (dist - fullRangeDist) * 0.07);

  const obsSet = new Set((battle?.obstacles || []).map((o) => hexKey(o.q, o.r)));
  if (battle?.siege?.walls) {
    for (const w of battle.siege.walls) {
      if (w.destroyed) continue;
      if (w.isGate && attacker.team === battle.siege.defenderTeam) continue;
      obsSet.add(hexKey(w.q, w.r));
    }
  }
  const line = getHexLine(attacker, target);
  let obstaclesHit = 0;
  for (const h of line) {
    if (obsSet.has(hexKey(h.q, h.r))) obstaclesHit += 1;
  }
  const obsFactor = obstaclesHit > 0 ? Math.max(0.45, 1 - obstaclesHit * 0.22) : 1;
  const totalMult = Math.max(0.3, Math.round(distFactor * obsFactor * 100) / 100);

  const parts = [];
  if (distFactor < 0.99) parts.push(`дальн. -${Math.round((1 - distFactor) * 100)}%`);
  if (obstaclesHit > 0) parts.push(`укр. ×${obstaclesHit} (-${Math.round((1 - obsFactor) * 100)}%)`);
  return {
    dist,
    distFactor,
    obstaclesHit,
    obsFactor,
    totalMult,
    label: parts.join(', '),
  };
}

function computeHeroStrikeValues(attacker, target, aStats, dStats, effectiveMult, opts = {}) {
  const variance = opts.variance ?? 0.08;
  const armorPen = opts.armorPen || 0;
  const profile = getHeroWeaponDamageProfile(attacker, Boolean(opts.useOffHand));
  const physDef = Math.max(0, Math.round(dStats.def * (1 - armorPen)));
  const magDef = Math.round(dStats.def * 0.45);
  const isMagicWep = Boolean(opts.useMagic || profile.isMagicWeaponEquipped);
  const physStat = opts.isRanged ? (aStats.ranged ?? aStats.atk) : aStats.atk;
  const magScale = 1 + Math.max(0, aStats.mag) * 0.05;
  const physScale = isMagicWep ? magScale : 1 + Math.max(0, physStat) * 0.05;

  let raw = 0;
  let absorbed = 0;
  let physFinal = 0;
  let elemDmgTotal = 0;
  let elemHealTotal = 0;
  const elemDetails = [];

  if (profile.physDmg > 0) {
    const res = calcDamage(profile.physDmg * physScale, isMagicWep ? magDef : physDef, effectiveMult, variance);
    raw += res.raw;
    absorbed += res.absorbed;
    physFinal = res.final;
  }

  for (const elId of ELEMENT_IDS) {
    const flatVal = Number(profile.elemFlat[elId] || 0);
    if (flatVal <= 0) continue;
    const elemPct = Number(attacker.elemDmg?.[elId] || 0);
    const elemMult = 1 + Math.max(0, elemPct) / 100;
    const res = calcDamage(flatVal * magScale, magDef, effectiveMult * elemMult, variance);
    raw += res.raw;
    absorbed += res.absorbed;
    const resistPct = Number(target.resists?.[elId] ?? 0);
    const out = applyElementalResist(res.final, resistPct);
    elemDetails.push({ elId, resistPct, ...out });
    if (out.damage > 0) elemDmgTotal += out.damage;
    if (out.heal > 0) elemHealTotal += out.heal;
  }

  // Если у героя вообще не оказалось ни физ., ни стих. урона (защитная ветка)
  if (profile.physDmg <= 0 && profile.totalFlatElem <= 0) {
    const fallbackAtk = isMagicWep ? Math.max(8, aStats.mag * 1.45) : physStat;
    const fallbackDef = isMagicWep ? magDef : physDef;
    const res = calcDamage(fallbackAtk, fallbackDef, effectiveMult, variance);
    raw = res.raw;
    absorbed = res.absorbed;
    physFinal = res.final;
  }

  const final = Math.max(0, physFinal + elemDmgTotal);
  const lifestealPct = !opts.isRanged && !opts.useMagic ? profile.lifestealPct : 0;
  const lifestealHeal = lifestealPct > 0 && final > 0 ? Math.max(1, Math.round((final * lifestealPct) / 100)) : 0;
  return { raw, absorbed, final, physFinal, elemDmgTotal, elemHealTotal, elemDetails, lifestealPct, lifestealHeal };
}

export function getUnitAttackElement(unit) {
  if (!unit || unit.unitKind === 'hero') return null;
  const el = unit.element;
  if (!el || !ELEMENTS[el]) return null;
  // Живые существа с element:'light' (фея, элементаль энергии) не должны лечить всех живых врагов (у живых 200% сопр. свету)
  if (unit.creatureType === 'living' && el === 'light') return null;
  return el;
}

function computeNonHeroStrikeValues(attacker, target, atkPower, effectiveDef, effectiveMult, variance = 0.08) {
  const res = calcDamage(atkPower, effectiveDef, effectiveMult, variance);
  const elId = getUnitAttackElement(attacker);
  if (!elId) {
    return { raw: res.raw, absorbed: res.absorbed, final: res.final, elemHealTotal: 0, elemDetails: [], attackElement: null };
  }
  const resistPct = Number(target.resists?.[elId] ?? 0);
  const out = applyElementalResist(res.final, resistPct);
  const elemDetails = [{ elId, resistPct, ...out }];
  return {
    raw: res.raw,
    absorbed: res.absorbed,
    final: out.damage,
    elemHealTotal: out.heal,
    elemDetails,
    attackElement: elId,
  };
}

export function estimateStrikeDamage(battle, attacker, target, opts = {}) {
  const aStats = getEffectiveStats(attacker, battle);
  const dStats = getEffectiveStats(target, battle);
  const isRanged = Boolean(opts.isRanged);
  const useMagic = Boolean(opts.useMagic);
  const armorPen = opts.armorPen || 0;
  const penalty = isRanged && !useMagic ? getRangedPenalty(battle, attacker, target) : null;
  const mult = (opts.mult ?? 1.0) * (penalty ? penalty.totalMult : 1.0);
  if (attacker.unitKind === 'hero') {
    const heroRes = computeHeroStrikeValues(attacker, target, aStats, dStats, mult, { ...opts, isRanged, useMagic, armorPen, variance: 0 });
    return { ...heroRes, penalty };
  }
  const atkPower = useMagic
    ? Math.max(8, aStats.mag * 1.45)
    : isRanged
      ? aStats.ranged
      : aStats.atk;
  const effectiveDef = useMagic
    ? Math.round(dStats.def * 0.45)
    : Math.max(0, Math.round(dStats.def * (1 - armorPen)));
  const nonHeroRes = computeNonHeroStrikeValues(attacker, target, atkPower, effectiveDef, mult, 0);
  return { ...nonHeroRes, penalty };
}

export function rebuildTurnQueue(battle) {
  const waitSet = new Set(battle.waitQueue || []);
  const alive = battle.units.filter((u) => u.alive && !u.actedThisRound && !waitSet.has(u.id));
  alive.sort((a, b) => {
    const sa = getEffectiveStats(a, battle).spd;
    const sb = getEffectiveStats(b, battle).spd;
    if (sb !== sa) return sb - sa;
    if (a.team !== b.team) return a.team === 'ally' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
  battle.queue = alive.map((u) => u.id);
}

function tickUnitStatuses(unit) {
  unit.buffs = unit.buffs
    .map((b) => ({ ...b, turns: b.turns - 1 }))
    .filter((b) => b.turns > 0);
  unit.debuffs = unit.debuffs
    .map((d) => ({ ...d, turns: d.turns - 1 }))
    .filter((d) => d.turns > 0);
  if (unit.cooldown > 0) unit.cooldown -= 1;
  if (unit.magicCooldown > 0) unit.magicCooldown -= 1;
  unit.defending = false;
}

function addXpRecord(battle, heroId, field, amount) {
  const rec = battle.contributions[heroId];
  if (!rec || amount <= 0) return;
  rec[field] += amount;
  rec.totalXp += amount;
}

function getSupportOwnerShareEntries(unit, battle) {
  if (!unit || unit.team !== 'ally' || unit.unitKind !== 'support') return [];
  let rawEntries = [];
  if (unit.isSummoned) {
    if (unit.summonerShares && typeof unit.summonerShares === 'object') {
      rawEntries = Object.entries(unit.summonerShares);
    } else {
      const fallbackHeroId =
        unit.summonerSourceHeroId || getUnitById(battle, unit.summonerId)?.sourceHeroId || null;
      if (fallbackHeroId) rawEntries = [[fallbackHeroId, 1]];
    }
  } else if (unit.ownerShares && typeof unit.ownerShares === 'object') {
    rawEntries = Object.entries(unit.ownerShares);
  }
  return rawEntries
    .map(([hid, w]) => [hid, Number(w || 0)])
    .filter(([hid, w]) => hid && battle.contributions?.[hid] && w > 0);
}

function creditSupportOwnersXp(battle, supportUnit, totalXp, opts = {}) {
  const xp = Math.max(0, Math.round(Number(totalXp || 0)));
  if (!battle || !supportUnit || xp <= 0) return 0;
  const entries = getSupportOwnerShareEntries(supportUnit, battle);
  if (entries.length === 0) return 0;
  const weightSum = entries.reduce((acc, [, w]) => acc + w, 0);
  if (weightSum <= 0) return 0;

  let topHeroId = entries[0][0];
  let topWeight = entries[0][1];
  for (const [hid, w] of entries) {
    if (w > topWeight) {
      topWeight = w;
      topHeroId = hid;
    }
  }

  const isIncoming = Boolean(opts.isIncoming);
  const rawDmg = Math.max(0, Math.round(Number(isIncoming ? opts.absorbed || 0 : opts.damageDealt || 0)));
  let remainingXp = xp;
  let remainingDmg = rawDmg;

  for (let i = 0; i < entries.length; i += 1) {
    const [hid, w] = entries[i];
    const isLast = i === entries.length - 1;
    const ratio = w / weightSum;
    const shareXp = isLast ? remainingXp : Math.min(remainingXp, Math.round(xp * ratio));
    remainingXp = Math.max(0, remainingXp - shareXp);
    const shareDmg = isLast ? remainingDmg : Math.min(remainingDmg, Math.round(rawDmg * ratio));
    remainingDmg = Math.max(0, remainingDmg - shareDmg);

    const rec = battle.contributions[hid];
    if (rec) {
      if (isIncoming) {
        rec.damageAbsorbed += shareDmg;
      } else {
        rec.damageDealt += shareDmg;
        if (opts.isMagic) rec.magicContrib += shareDmg;
        if (opts.isKill && hid === topHeroId) rec.kills += 1;
      }
      rec.totalXp += shareXp;
    }
    if (shareXp > 0) {
      const heroUnit = battle.units.find(
        (u) => u.team === 'ally' && u.unitKind === 'hero' && u.sourceHeroId === hid
      );
      battle.events.push({
        type: 'xp_gain',
        unitId: heroUnit ? heroUnit.id : supportUnit.id,
        to: heroUnit ? { q: heroUnit.q, r: heroUnit.r } : { q: supportUnit.q, r: supportUnit.r },
        text: `+${shareXp} XP`,
        color: '#8ad0ff',
      });
    }
  }
  return xp;
}

function getHeroAtkBuffBreakdown(battle, unit) {
  const byHero = new Map();
  if (!battle || !unit || unit.team !== 'ally') return byHero;

  for (const b of unit.buffs || []) {
    const pct = Number(b?.atkPct || 0);
    const hid = b?.sourceHeroId || null;
    if (pct > 0 && hid && battle.contributions?.[hid]) {
      byHero.set(hid, (byHero.get(hid) || 0) + pct);
    }
  }

  for (const source of battle.units || []) {
    if (!source.alive || source.auraSuspended) continue;
    if (source.team !== unit.team || source.unitKind !== 'hero') continue;
    const hid = source.sourceHeroId || null;
    if (!hid || !battle.contributions?.[hid]) continue;
    const auras = getHeroActiveAuras(source);
    if (!auras.length) continue;
    for (const aura of auras) {
      if (aura.mode !== 'buff') continue;
      if (getUnitHexDistance(source, unit) > getAuraRadius(aura)) continue;
      const eff = getAuraEffectNumbers(aura);
      const pct = Number(eff?.atkPct || 0);
      if (pct > 0) {
        byHero.set(hid, (byHero.get(hid) || 0) + pct);
      }
    }
  }

  return byHero;
}

function getSquadBaseXpEntries(supportUnit, battle) {
  const squadHeroIds = Object.keys(battle?.contributions || {});
  if (squadHeroIds.length === 0) return [];
  if (supportUnit.isSummoned) {
    return getSupportOwnerShareEntries(supportUnit, battle);
  }
  const specRanks = supportUnit.specRanksByHero || {};
  const necroOwners = supportUnit.necroOwners || {};
  const initCount = Math.max(1, Number(supportUnit.initialStackCount || supportUnit.stackCount || 1));
  return squadHeroIds.map((hid) => {
    const specRank = Math.max(0, Number(specRanks[hid] || 0));
    const necroW = Math.max(0, Number(necroOwners[hid] || 0));
    const necroBoost = necroW > 0 ? (2 * necroW) / initCount : 0;
    // Базовый вес 1 для каждого героя отряда, чтобы весь отряд получал долю XP с приоритетом специалистам
    return [hid, 1 + specRank + necroBoost];
  });
}

function creditSupportAttackXp(battle, supportUnit, finalDamage, opts = {}) {
  const rawDmg = Math.max(0, Math.round(Number(finalDamage || 0)));
  const totalXp = xpFromDamageDealt(rawDmg);
  if (!battle || !supportUnit || rawDmg <= 0) return 0;

  const buffByHero = getHeroAtkBuffBreakdown(battle, supportUnit);
  let totalBuffPct = 0;
  for (const pct of buffByHero.values()) totalBuffPct += pct;

  const specHeroId =
    supportUnit.specHeroId && battle.contributions?.[supportUnit.specHeroId]
      ? supportUnit.specHeroId
      : null;
  const specPct = specHeroId ? Math.max(0, Number(supportUnit.specStatPct || 0)) : 0;

  const specMult = 1 + specPct;
  const buffMult = 1 + totalBuffPct;
  const totalMult = specMult * buffMult;
  const bonusRatio = totalMult > 1 ? 1 - 1 / totalMult : 0;
  const bonusSum = specPct + totalBuffPct;

  let remainingXp = totalXp;
  let remainingDmg = rawDmg;
  const xpAwardedByHero = new Map();
  const trackAward = (hid, amt) => {
    if (!hid || amt <= 0) return;
    xpAwardedByHero.set(hid, (xpAwardedByHero.get(hid) || 0) + amt);
  };

  // 1. Часть урона от специализации -> герою, дающему бонус специализации
  if (specHeroId && specPct > 0 && bonusSum > 0 && remainingXp > 0) {
    const shareRatio = bonusRatio * (specPct / bonusSum);
    const specXp = Math.min(remainingXp, Math.round(totalXp * shareRatio));
    const specDmg = Math.min(remainingDmg, Math.round(rawDmg * shareRatio));
    remainingXp -= specXp;
    remainingDmg -= specDmg;
    const rec = battle.contributions[specHeroId];
    if (rec) {
      rec.specXpShare = (rec.specXpShare || 0) + specXp;
      rec.totalXp += specXp;
      rec.damageDealt += specDmg;
      if (opts.isMagic) rec.magicContrib += specDmg;
    }
    trackAward(specHeroId, specXp);
    if (specXp > 0) {
      const specHeroUnit = battle.units.find(
        (u) => u.team === 'ally' && u.unitKind === 'hero' && u.sourceHeroId === specHeroId
      );
      battle.events.push({
        type: 'xp_spark',
        from: { q: supportUnit.q, r: supportUnit.r },
        to: specHeroUnit ? { q: specHeroUnit.q, r: specHeroUnit.r } : { q: supportUnit.q, r: supportUnit.r },
        targetId: specHeroUnit?.id || null,
        text: `+${specXp} XP спец`,
        color: '#e8b84b',
      });
    }
  }

  // 2. Часть урона от бафов и аур атаки -> героям, давшим эти бафы/ауры
  if (totalBuffPct > 0 && bonusSum > 0 && remainingXp > 0) {
    for (const [bufferId, pct] of buffByHero.entries()) {
      if (remainingXp <= 0) break;
      const shareRatio = bonusRatio * (pct / bonusSum);
      const buffXp = Math.min(remainingXp, Math.round(totalXp * shareRatio));
      const buffDmg = Math.min(remainingDmg, Math.round(rawDmg * shareRatio));
      remainingXp -= buffXp;
      remainingDmg -= buffDmg;
      const rec = battle.contributions[bufferId];
      if (rec) {
        rec.buffXpShare += buffXp;
        rec.totalXp += buffXp;
        rec.damageDealt += buffDmg;
        if (opts.isMagic) rec.magicContrib += buffDmg;
      }
      trackAward(bufferId, buffXp);
      if (buffXp > 0) {
        const bufHeroUnit = battle.units.find(
          (u) => u.team === 'ally' && u.unitKind === 'hero' && u.sourceHeroId === bufferId
        );
        battle.events.push({
          type: 'xp_spark',
          from: { q: supportUnit.q, r: supportUnit.r },
          to: bufHeroUnit ? { q: bufHeroUnit.q, r: bufHeroUnit.r } : { q: supportUnit.q, r: supportUnit.r },
          targetId: bufHeroUnit?.id || null,
          text: `+${buffXp} XP баф`,
          color: '#f7cf66',
        });
      }
    }
  }

  // 3. Оставшийся базовый урон -> распределяется по всем героям отряда (с приоритетом специалистам)
  const baseEntries = getSquadBaseXpEntries(supportUnit, battle);
  if (baseEntries.length > 0 && (remainingXp > 0 || remainingDmg > 0)) {
    const weightSum = baseEntries.reduce((acc, [, w]) => acc + w, 0);
    if (weightSum > 0) {
      const basePoolXp = remainingXp;
      const basePoolDmg = remainingDmg;
      for (let i = 0; i < baseEntries.length; i += 1) {
        const [hid, w] = baseEntries[i];
        const isLast = i === baseEntries.length - 1;
        const ratio = w / weightSum;
        const shareXp = isLast ? remainingXp : Math.min(remainingXp, Math.round(basePoolXp * ratio));
        remainingXp = Math.max(0, remainingXp - shareXp);
        const shareDmg = isLast ? remainingDmg : Math.min(remainingDmg, Math.round(basePoolDmg * ratio));
        remainingDmg = Math.max(0, remainingDmg - shareDmg);
        const rec = battle.contributions[hid];
        if (rec) {
          rec.damageDealt += shareDmg;
          if (opts.isMagic) rec.magicContrib += shareDmg;
          rec.totalXp += shareXp;
        }
        trackAward(hid, shareXp);
        if (shareXp > 0) {
          const heroUnit = battle.units.find(
            (u) => u.team === 'ally' && u.unitKind === 'hero' && u.sourceHeroId === hid
          );
          battle.events.push({
            type: 'xp_gain',
            unitId: heroUnit ? heroUnit.id : supportUnit.id,
            to: heroUnit ? { q: heroUnit.q, r: heroUnit.r } : { q: supportUnit.q, r: supportUnit.r },
            text: `+${shareXp} XP`,
            color: '#8ad0ff',
          });
        }
      }
    }
  }

  if (opts.isKill && xpAwardedByHero.size > 0) {
    let topHeroId = null;
    let topXp = -1;
    for (const [hid, amt] of xpAwardedByHero.entries()) {
      if (amt > topXp) {
        topXp = amt;
        topHeroId = hid;
      }
    }
    if (topHeroId && battle.contributions[topHeroId]) {
      battle.contributions[topHeroId].kills += 1;
    }
  }

  return totalXp;
}

export function getUnitAuraUpkeep(unit) {
  if (!unit) return 0;
  return getHeroActiveAuras(unit).reduce((sum, aura) => sum + getAuraUpkeepMp(aura), 0);
}

export function toggleUnitAura(battle, unitId, auraId, force = null) {
  const unit = getUnitById(battle, unitId);
  if (!unit || !unit.alive || unit.unitKind !== 'hero') {
    return { ok: false, reason: 'Ауры доступны только живому герою.' };
  }
  const unlocked = getHeroUnlockedAuras(unit);
  const aura = unlocked.find((a) => a.id === auraId);
  if (!aura) {
    return { ok: false, reason: 'Аура не изучена.' };
  }
  if (!Array.isArray(unit.enabledAuraIds)) unit.enabledAuraIds = [];
  const isOn = unit.enabledAuraIds.includes(auraId);
  const wantOn = force === null ? !isOn : Boolean(force);
  if (wantOn === isOn) {
    return { ok: true, enabled: isOn, aura };
  }
  if (!wantOn) {
    unit.enabledAuraIds = unit.enabledAuraIds.filter((id) => id !== auraId);
    battle.log.unshift(`${unit.name}: аура «${aura.name}» выключена.`);
    return { ok: true, enabled: false, aura };
  }
  const cost = getAuraUpkeepMp(aura);
  const currentUpkeep = getUnitAuraUpkeep(unit);
  if ((unit.mp || 0) < currentUpkeep + cost) {
    return {
      ok: false,
      reason: `Недостаточно MP для «${aura.name}» (нужно ${currentUpkeep + cost} MP/ход, доступно ${unit.mp || 0}).`,
    };
  }
  unit.enabledAuraIds.push(auraId);
  unit.auraSuspended = false;
  battle.log.unshift(`${unit.name}: аура «${aura.name}» включена (${cost} MP/ход).`);
  return { ok: true, enabled: true, aura };
}

export function setAllUnitAuras(battle, unitId, enabled) {
  const unit = getUnitById(battle, unitId);
  if (!unit || !unit.alive || unit.unitKind !== 'hero') {
    return { ok: false, changed: 0, skipped: 0 };
  }
  if (!Array.isArray(unit.enabledAuraIds)) unit.enabledAuraIds = [];
  if (!enabled) {
    const changed = unit.enabledAuraIds.length;
    unit.enabledAuraIds = [];
    if (changed > 0) battle.log.unshift(`${unit.name}: все ауры выключены.`);
    return { ok: true, changed, skipped: 0 };
  }
  const unlocked = getHeroUnlockedAuras(unit);
  let changed = 0;
  let skipped = 0;
  let totalCost = getUnitAuraUpkeep(unit);
  for (const aura of unlocked) {
    if (unit.enabledAuraIds.includes(aura.id)) continue;
    const cost = getAuraUpkeepMp(aura);
    if ((unit.mp || 0) >= totalCost + cost) {
      unit.enabledAuraIds.push(aura.id);
      totalCost += cost;
      changed += 1;
    } else {
      skipped += 1;
    }
  }
  if (changed > 0) {
    unit.auraSuspended = false;
    battle.log.unshift(`${unit.name}: включено аур — ${changed} (${totalCost} MP/ход).`);
  }
  return { ok: skipped === 0 || changed > 0, changed, skipped };
}

/**
 * Применяет тик аур стихийного/физического урона (и учёт ослаблений ауры) в начале хода бойца.
 */
function applyAuraTicksOnTurnStart(battle, unit) {
  // В тактическом бою пассивный реген MP отключён.
  // Бафы/дебафы стоят 1 MP/ход, стихийные ауры урона — 2 MP/ход за уровень.
  if (unit.unitKind === 'hero') {
    unit.auraSuspended = false;
    const activeAuras = getHeroActiveAuras(unit);
    if (activeAuras.length > 0 && Array.isArray(unit.enabledAuraIds)) {
      const nextEnabled = [];
      for (const aura of activeAuras) {
        const cost = getAuraUpkeepMp(aura);
        if ((unit.mp || 0) >= cost) {
          unit.mp = Math.max(0, (unit.mp || 0) - cost);
          nextEnabled.push(aura.id);
        } else {
          battle.log.unshift(
            `${unit.name}: аура «${aura.name}» отключена (недостаточно MP: ${unit.mp || 0}/${cost}).`
          );
        }
      }
      unit.enabledAuraIds = nextEnabled;
    }
  }

  for (const source of battle.units) {
    if (!source.alive || source.auraSuspended) continue;
    const isSelf = source.id === unit.id;
    const isEnemy = source.team !== unit.team;
    if (!isEnemy && !isSelf) continue;
    const auras = getHeroActiveAuras(source);
    if (!auras.length) continue;

    for (const aura of auras) {
      if (isSelf && aura.mode !== 'damage') continue;
      const rad = getAuraRadius(aura);
      if (!isSelf && getUnitHexDistance(source, unit) > rad) continue;

      if (aura.mode === 'debuff' && isEnemy && source.team === 'ally' && source.sourceHeroId) {
        const rec = battle.contributions[source.sourceHeroId];
        if (rec) {
          rec.debuffsApplied += 1;
          rec.totalXp += 5;
        }
      } else if (aura.mode === 'damage') {
        const eff = getAuraEffectNumbers(aura);
        const rawDmg = Math.max(4, Math.round(eff.flatDmg + source.mag * eff.magMult));
        const el = aura.element || 'fire';
        const elMeta = ELEMENTS[el] || null;
        const elColor =
          elMeta?.color || (el === 'ice' ? '#7cd0ff' : el === 'phys' ? '#d8dee3' : '#ff944d');
        const elName =
          aura.name ||
          (elMeta ? `Аура (${elMeta.name})` : el === 'ice' ? 'Ледяная аура' : 'Аура шипов');

        const resistPct = elMeta ? Number(unit.resists?.[el] ?? 0) : 0;
        const outcome = elMeta
          ? applyElementalResist(rawDmg, resistPct)
          : { damage: rawDmg, heal: 0, immune: false, resist: 0 };

        if (outcome.immune) {
          battle.events.push({
            type: 'aura_tick',
            from: { q: source.q, r: source.r },
            to: { q: unit.q, r: unit.r },
            targetId: unit.id,
            text: 'Иммунитет',
            color: elColor,
          });
          battle.log.unshift(`${elName} (${source.name}): ${unit.name} имеет иммунитет (${elMeta.name}).`);
        } else if (outcome.heal > 0) {
          const appliedHeal = Math.min(Math.max(0, unit.maxHp - unit.hp), outcome.heal);
          unit.hp = Math.min(unit.maxHp, unit.hp + outcome.heal);
          battle.events.push({
            type: 'aura_tick',
            from: { q: source.q, r: source.r },
            to: { q: unit.q, r: unit.r },
            targetId: unit.id,
            text: `+${appliedHeal || outcome.heal}`,
            color: '#77f09e',
          });
          battle.log.unshift(`${elName} (${source.name}): лечит ${isSelf ? 'владельца' : unit.name} на ${appliedHeal} HP (сопр. ${resistPct}%).`);
        } else {
          const dmg = outcome.damage;
          unit.hp = Math.max(0, unit.hp - dmg);
          if (unit.hp <= 0) unit.alive = false;

          if (!isSelf && source.team === 'ally' && source.sourceHeroId) {
            const rec = battle.contributions[source.sourceHeroId];
            if (rec) {
              rec.auraDamage += dmg;
              rec.damageDealt += dmg;
              if (!unit.alive) rec.kills += 1;
            }
            const xp = xpFromDamageDealt(dmg);
            if (rec) rec.totalXp += xp;
            battle.events.push({
              type: 'xp_gain',
              unitId: source.id,
              to: { q: source.q, r: source.r },
              text: `+${xp} XP аура`,
              color: elColor,
            });
          }

          battle.events.push({
            type: 'aura_tick',
            from: { q: source.q, r: source.r },
            to: { q: unit.q, r: unit.r },
            targetId: unit.id,
            text: `-${dmg}`,
            color: elColor,
          });
          if (!isSelf && source.team !== unit.team && dmg > 0) {
            if (unit.team === 'ally' && unit.unitKind === 'hero' && unit.sourceHeroId) {
              const takenXp = xpFromDamageAbsorbed(dmg);
              const uRec = battle.contributions[unit.sourceHeroId];
              if (uRec && takenXp > 0) uRec.totalXp += takenXp;
              if (takenXp > 0) {
                battle.events.push({
                  type: 'xp_gain',
                  unitId: unit.id,
                  to: { q: unit.q, r: unit.r },
                  text: `+${takenXp} XP`,
                  color: '#8ad0ff',
                });
              }
            } else if (unit.team === 'ally' && unit.unitKind === 'support') {
              creditSupportOwnersXp(battle, unit, xpFromDamageAbsorbed(dmg), { isIncoming: true, absorbed: 0 });
            }
          }
          battle.log.unshift(
            `${elName} (${source.name}): ${dmg} урона по ${unit.name}${elMeta ? ` (${elMeta.name}${resistPct ? `, сопр. ${resistPct}%` : ''})` : ''}.`
          );
          if (!unit.alive) break;
        }
      }
    }
    if (!unit.alive) break;
  }
}

export function checkBattleEnd(battle) {
  const alliesAlive = battle.units.some((u) => u.alive && u.team === 'ally' && u.unitKind === 'hero');
  const requireEnemyHero =
    battle.mode === 'pvp' || battle.mode === 'pvp_hotseat' || battle.mode === 'raid_duel';
  const enemiesAlive = battle.units.some(
    (u) => u.alive && u.team === 'enemy' && (!requireEnemyHero || u.unitKind === 'hero')
  );

  if (!enemiesAlive) {
    battle.finished = true;
    battle.winner = 'ally';
    return true;
  }
  if (!alliesAlive) {
    battle.finished = true;
    battle.winner = 'enemy';
    return true;
  }
  return false;
}

export function advanceToNextTurn(battle, initial = false, skipMarkActed = false) {
  if (checkBattleEnd(battle)) return;

  if (!initial && !skipMarkActed && battle.activeUnitId) {
    const prev = getUnitById(battle, battle.activeUnitId);
    if (prev) {
      prev.actedThisRound = true;
      prev._waitResumed = false;
    }
  }

  let safety = 0;
  while (safety < 24) {
    safety += 1;
    battle.queue = (battle.queue || []).filter((id) => {
      const u = getUnitById(battle, id);
      return u && u.alive && !u.actedThisRound;
    });
    battle.waitQueue = (battle.waitQueue || []).filter((id) => {
      const u = getUnitById(battle, id);
      return u && u.alive && !u.actedThisRound;
    });

    if (battle.queue.length === 0) {
      if (battle.waitQueue.length > 0) {
        // Отложенные ходы («Подождать»): в конце раунда, от самых медленных к самым быстрым (HoMM3)
        const waited = battle.waitQueue
          .map((id) => getUnitById(battle, id))
          .filter((u) => u && u.alive && !u.actedThisRound);
        waited.sort((a, b) => {
          const sa = getEffectiveStats(a, battle).spd;
          const sb = getEffectiveStats(b, battle).spd;
          if (sa !== sb) return sa - sb;
          if (a.team !== b.team) return a.team === 'ally' ? -1 : 1;
          return a.id.localeCompare(b.id);
        });
        for (const u of waited) u._waitResumed = true;
        battle.queue = waited.map((u) => u.id);
        battle.waitQueue = [];
      } else {
        battle.round += 1;
        battle.waitQueue = [];
        for (const u of battle.units) {
          if (!u.alive) continue;
          u.actedThisRound = false;
          u.hasWaited = false;
          u._waitResumed = false;
          const maxRet = u.unitKind === 'hero'
            ? 1 + getHeroCombatPassiveBonuses(u).retaliationBonus
            : Math.max(1, Number(u.maxRetaliationsPerRound || 1));
          u.maxRetaliationsPerRound = maxRet;
          u.retaliationsLeft = maxRet;
        }
        rebuildTurnQueue(battle);
        battle.log.unshift(`Раунд ${battle.round}.`);
      }
    }

    const nextId = battle.queue.shift();
    const next = getUnitById(battle, nextId);
    if (!next) {
      checkBattleEnd(battle);
      return;
    }

    // Не тикаем статусы/ауры повторно, когда юнит просто возвращается после «Подождать»
    if (!next._waitResumed) {
      tickUnitStatuses(next);
      if (!initial) {
        applyAuraTicksOnTurnStart(battle, next);
        if (checkBattleEnd(battle)) return;
        if (!next.alive) {
          next.actedThisRound = true;
          continue;
        }
      }
    }

    if (!initial && battle.siege?.towers?.length && battle.siege.lastTowerRound < battle.round) {
      fireSiegeTowers(battle);
      battle.siege.lastTowerRound = battle.round;
      if (checkBattleEnd(battle)) return;
      if (!next.alive) {
        next.actedThisRound = true;
        continue;
      }
    }

    battle.activeUnitId = next.id;
    battle.modeAction = 'move_attack';
    battle.attackStance = canUnitUseRanged(next) ? 'ranged' : 'melee';
    battle.hoverApproach = null;
    break;
  }

  if (battle.log.length > 40) battle.log.length = 40;
}

/** Стрельба башен замка по нападающим (один залп за раунд). */
export function fireSiegeTowers(battle) {
  const siege = battle?.siege;
  if (!siege || !Array.isArray(siege.towers) || siege.towers.length === 0) return 0;
  let shots = 0;
  for (const tower of siege.towers) {
    const targets = battle.units.filter((u) => u.alive && u.team !== siege.defenderTeam);
    if (!targets.length) break;
    targets.sort((a, b) => {
      const da = getUnitHexDistance(tower, a);
      const db = getUnitHexDistance(tower, b);
      if (da !== db) return da - db;
      return a.hp - b.hp;
    });
    const target = targets[0];
    const dStats = getEffectiveStats(target, battle);
    const rawDmg = Math.max(5, Math.round(tower.damage || 22));
    const dmg = Math.max(Math.round(rawDmg * 0.45), rawDmg - Math.round((dStats.def || 0) * 0.5));
    target.hp = Math.max(0, target.hp - dmg);
    if (target.hp <= 0) target.alive = false;
    battle.events.push({
      type: 'projectile',
      casterId: null,
      arrow: true,
      isCast: false,
      from: { q: tower.q, r: tower.r },
      to: { q: target.q, r: target.r },
      color: '#f2d9a0',
    });
    battle.events.push({
      type: 'ranged_hit',
      attackerId: null,
      targetId: target.id,
      targetDead: !target.alive,
      from: { q: tower.q, r: tower.r },
      to: { q: target.q, r: target.r },
      text: `-${dmg}`,
      subText: 'вышка',
      color: '#ffd98a',
    });
    battle.log.unshift(`${tower.name} стреляет в ${target.name} (-${dmg} HP).`);
    shots += 1;
    if (checkBattleEnd(battle)) break;
  }
  return shots;
}

/** Наносит урон рвом, когда нападающий наступает на него (летуны получают урон только при посадке на ров). */
export function applySiegeMoatDamageIfNeeded(battle, unit, path, flying = false) {
  const siege = battle?.siege;
  if (!siege || !siege.moat?.length || siege.moatDamage <= 0 || !unit?.alive) return 0;
  if (unit.team === siege.defenderTeam) return 0;
  const moatKeys = new Set(siege.moat.map((m) => hexKey(m.q, m.r)));
  const entered = Array.isArray(path) && path.length > 0
    ? flying
      ? moatKeys.has(hexKey(path[path.length - 1].q, path[path.length - 1].r))
      : path.slice(1).some((h) => moatKeys.has(hexKey(h.q, h.r)))
    : moatKeys.has(hexKey(unit.q, unit.r));
  if (!entered) return 0;
  const dmg = Math.max(5, Math.round(siege.moatDamage));
  unit.hp = Math.max(0, unit.hp - dmg);
  if (unit.hp <= 0) unit.alive = false;
  battle.events.push({
    type: 'aura_tick',
    from: { q: unit.q, r: unit.r },
    to: { q: unit.q, r: unit.r },
    targetId: unit.id,
    text: `-${dmg} (ров)`,
    color: '#5ec7f2',
  });
  battle.log.unshift(`Ров наносит ${dmg} урона: ${unit.name}!`);
  return dmg;
}

/** Список целых сегментов стены/ворот, по которым нападающий может ударить. */
export function getValidSiegeWallTargets(battle, unit, stance = null) {
  const siege = battle?.siege;
  if (!siege || !unit?.alive || unit.team === siege.defenderTeam) return [];
  const activeStance = stance || (unit.id === battle.activeUnitId ? battle.attackStance : null) || (canUnitUseRanged(unit) ? 'ranged' : 'melee');
  const intact = siege.walls.filter((w) => !w.destroyed);
  if (activeStance === 'ranged' && canUnitUseRanged(unit)) {
    const maxR = getUnitRangedMaxRange(unit);
    return intact.filter((w) => getUnitHexDistance(unit, w) <= maxR);
  }
  return intact.filter((w) => getUnitHexDistance(unit, w) <= 1 || getValidMeleeApproachHexes(battle, unit, w).length > 0);
}

/** Атака по сегменту стены или воротам (в ближнем или дальнем бою). */
export function performAttackSiegeWall(battle, wallId, approachHex = null) {
  const siege = battle?.siege;
  const unit = getActiveUnit(battle);
  if (!siege || !unit?.alive || unit.team === siege.defenderTeam) return false;
  const wall = siege.walls.find((w) => w.id === wallId && !w.destroyed);
  if (!wall) return false;
  const isRanged =
    (battle.attackStance === 'ranged' && canUnitUseRanged(unit) && getUnitHexDistance(unit, wall) > 1) ||
    (unit.team === 'enemy' && canUnitUseRanged(unit) && getUnitHexDistance(unit, wall) > 1);
  if (!isRanged) {
    const approaches = getValidMeleeApproachHexes(battle, unit, wall);
    if (!approaches.length) return false;
    let chosen = approachHex ? approaches.find((h) => h.q === approachHex.q && h.r === approachHex.r) : null;
    if (!chosen) chosen = approaches.find((h) => h.isSelf) || approaches[0];
    if (!chosen.isSelf) {
      const from = { q: unit.q, r: unit.r };
      const flying = isUnitFlying(unit);
      const blocked = getBlockedHexSet(battle, unit.id);
      const canEnter = (unit.width || 1) >= 2 ? (cq, cr) => canUnitStandAt(unit, cq, cr, blocked) : null;
      const path = flying
        ? [from, { q: chosen.q, r: chosen.r }]
        : findHexPath(from, { q: chosen.q, r: chosen.r }, blocked, unit.moveRange + 4, canEnter);
      unit.q = chosen.q;
      unit.r = chosen.r;
      battle.events.push({ type: 'move', from, to: { q: chosen.q, r: chosen.r }, path, unitId: unit.id, flying, moveType: flying ? 'fly' : 'walk' });
      applySiegeMoatDamageIfNeeded(battle, unit, path, flying);
      if (!unit.alive) {
        checkBattleEnd(battle);
        advanceToNextTurn(battle);
        return true;
      }
    }
  }
  const aStats = getEffectiveStats(unit, battle);
  const basePower = isRanged ? Math.max(10, aStats.ranged || aStats.atk || 12) : Math.max(12, Math.round((aStats.atk || 12) * 1.45));
  const dmg = Math.max(12, Math.round(basePower * (unit.unitKind === 'hero' ? 1.8 : 1.25)));
  wall.hp = Math.max(0, wall.hp - dmg);
  if (wall.hp <= 0) {
    wall.destroyed = true;
    battle.log.unshift(`${unit.name} пробивает ${wall.name.toLowerCase()}!`);
  } else {
    battle.log.unshift(`${unit.name} бьёт по ${wall.name.toLowerCase()} (-${dmg} HP, ост. ${wall.hp}/${wall.maxHp}).`);
  }
  if (isRanged) {
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      arrow: true,
      from: { q: unit.q, r: unit.r },
      to: { q: wall.q, r: wall.r },
      color: '#f2d9a0',
    });
  }
  battle.events.push({
    type: 'aura_tick',
    from: { q: unit.q, r: unit.r },
    to: { q: wall.q, r: wall.r },
    text: wall.destroyed ? 'ПРОБИТО!' : `-${dmg}`,
    color: wall.destroyed ? '#ff6f5c' : '#ffd594',
  });
  advanceToNextTurn(battle);
  return true;
}

export function getValidMeleeApproachHexes(battle, attacker, target) {
  const targetActive = target && (target.alive !== undefined ? target.alive : !target.destroyed);
  if (!battle || !attacker || !target || !attacker.alive || !targetActive) return [];
  const reachable = getUnitReachableHexes(battle, attacker);
  const tailDx = getUnitTailDx(attacker);
  const seen = new Set();
  const out = [];
  const tryCandidate = (q, r) => {
    const k = hexKey(q, r);
    if (seen.has(k) || !inHexBounds(q, r)) return;
    seen.add(k);
    const isSelf = q === attacker.q && r === attacker.r;
    if (isSelf && getUnitHexDistance(attacker, target) <= 1) {
      out.push({ q, r, isSelf: true });
    } else if (reachable.has(k) && getUnitHexDistance({ ...attacker, q, r }, target) <= 1) {
      out.push({ q, r, isSelf: false });
    }
  };
  if (getUnitHexDistance(attacker, target) <= 1) {
    tryCandidate(attacker.q, attacker.r);
  }
  for (const th of getUnitOccupiedHexes(target)) {
    for (const n of getHexNeighbors(th.q, th.r)) {
      tryCandidate(n.q, n.r);
      if (tailDx !== 0) tryCandidate(n.q - tailDx, n.r);
    }
  }
  return out;
}

export function getValidAttackTargets(battle, unit, stance = null) {
  if (!unit || !unit.alive) return [];
  const activeStance = stance || (unit.id === battle.activeUnitId ? battle.attackStance : null) || (canUnitUseRanged(unit) ? 'ranged' : 'melee');
  if (activeStance === 'ranged' && canUnitUseRanged(unit)) {
    const maxR = getUnitRangedMaxRange(unit);
    const allowAdj = canUnitShootAdjacent(unit);
    return battle.units.filter((u) => {
      if (!u.alive || u.team === unit.team) return false;
      const dist = getUnitHexDistance(unit, u);
      return dist <= maxR && (dist > 1 || allowAdj);
    });
  }
  // Ближняя атака: цели рядом ИЛИ достижимые с подхода за один ход
  return battle.units.filter((u) => {
    if (!u.alive || u.team === unit.team) return false;
    if (getUnitHexDistance(unit, u) <= 1) return true;
    return getValidMeleeApproachHexes(battle, unit, u).length > 0;
  });
}

function resolveRangedSelection(battle, unit, forcedMode = null) {
  if (!unit?.perks) return null;
  const mode = forcedMode || battle?.activeRangedMode || unit.perks.ranged?.mode || 'line';
  if (!RANGED_MODES[mode]) return null;
  const rank = unit.perks.rangedSkills
    ? Number(unit.perks.rangedSkills[mode] || 0)
    : unit.perks.ranged?.mode === mode
      ? Number(unit.perks.ranged.rank || 0)
      : 0;
  if (rank > 0) return { ...RANGED_MODES[mode], mode, rank };
  const legacyMode = unit.perks.ranged?.mode;
  if (unit.perks.ranged?.rank > 0 && legacyMode && RANGED_MODES[legacyMode]) {
    return { ...RANGED_MODES[legacyMode], mode: legacyMode, rank: unit.perks.ranged.rank };
  }
  return null;
}

function resolveSpellSelection(battle, unit, forcedSpellId = null) {
  if (!unit) return null;
  const pickId = forcedSpellId || battle?.activeSpellId || null;
  if (unit.perks) {
    const spellsMap = unit.perks.spells;
    if (pickId && SPELL_CATALOG[pickId]) {
      const rank = spellsMap ? Number(spellsMap[pickId] || 0) : 0;
      if (rank > 0) {
        const name = getSpellTierName(pickId, rank);
        return { id: pickId, ...SPELL_CATALOG[pickId], name, short: name, rank };
      }
    }
    if (!forcedSpellId && !battle?.activeSpellId && unit.perks.magic?.rank > 0) {
      const fallbackId =
        unit.perks.magic.mode === 'heal'
          ? 'healing_light'
          : unit.perks.magic.mode === 'buff'
            ? 'war_cry'
            : unit.perks.magic.mode === 'debuff'
              ? 'weakness_curse'
              : 'ray_fire';
      const meta = SPELL_CATALOG[fallbackId];
      const rank = spellsMap ? Math.max(unit.perks.magic.rank, Number(spellsMap[fallbackId] || 0)) : unit.perks.magic.rank;
      const name = getSpellTierName(fallbackId, rank);
      return { id: fallbackId, ...meta, name, short: name, rank };
    }
  }
  return null;
}

export function getValidRangedTargets(battle, unit, forcedMode = null) {
  if (!unit || !unit.alive || !resolveRangedSelection(battle, unit, forcedMode)) return [];
  const maxR = Math.max(12, unit.rangedRange || 24);
  const allowAdj = canUnitShootAdjacent(unit);
  return battle.units.filter((u) => {
    if (!u.alive || u.team === unit.team) return false;
    const dist = getUnitHexDistance(unit, u);
    return dist <= maxR && (dist > 1 || allowAdj);
  });
}

export function getMagicMpCost(perk) {
  return getSpellMpCost(perk);
}

export function getSpellAffectedHexes(centerHex, areaRadius = 0) {
  if (!centerHex || !inHexBounds(centerHex.q, centerHex.r)) return [];
  const radius = Math.max(0, Math.floor(Number(areaRadius || 0)));
  if (radius <= 0) return [{ q: centerHex.q, r: centerHex.r }];
  const out = [];
  for (let r = 0; r < HEX_ROWS; r++) {
    for (let q = 0; q < HEX_COLS; q++) {
      if (hexDistance(centerHex, { q, r }) <= radius) {
        out.push({ q, r });
      }
    }
  }
  return out;
}

export function getValidMagicHexes(battle, unit, forcedSpellId = null) {
  if (!battle || !unit || !unit.alive) return [];
  const spell = resolveSpellSelection(battle, unit, forcedSpellId);
  if (!spell || spell.rank <= 0) return [];
  const mpCost = getMagicMpCost(spell);
  if ((unit.maxMp || 0) > 0 && (unit.mp || 0) < mpCost) return [];
  if (spell.mode === 'elemental_aoe') {
    const out = [];
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let q = 0; q < HEX_COLS; q++) {
        out.push({ q, r });
      }
    }
    return out;
  }
  if (spell.mode === 'summon') {
    const blocked = getBlockedHexSet(battle);
    const out = [];
    for (let r = 0; r < HEX_ROWS; r++) {
      for (let q = 0; q < HEX_COLS; q++) {
        const occ = getUnitAt(battle, q, r);
        const canMerge =
          occ &&
          occ.alive &&
          occ.isSummoned &&
          occ.team === unit.team &&
          occ.supportTypeId === spell.summonUnitId;
        if (!blocked.has(hexKey(q, r)) || canMerge) out.push({ q, r });
      }
    }
    return out;
  }
  return [];
}

export function getValidMagicTargets(battle, unit, forcedSpellId = null) {
  if (!unit || !unit.alive) return [];
  const spell = resolveSpellSelection(battle, unit, forcedSpellId);
  if (!spell || spell.rank <= 0) return [];
  const mpCost = getMagicMpCost(spell);
  if ((unit.maxMp || 0) > 0 && (unit.mp || 0) < mpCost) return [];
  const sub = spell.mode;
  if (sub === 'elemental_ray' || sub === 'elemental_aoe') {
    return battle.units.filter((u) => u.alive);
  }
  if (sub === 'summon') {
    return [];
  }
  if (sub === 'class_buff') {
    const maxR = Math.max(unit.skillRange || 6, 6);
    return battle.units.filter(
      (u) => u.alive && u.team === unit.team && getUnitHexDistance(unit, u) <= maxR
    );
  }
  if (sub === 'def_flat_buff' || sub === 'def_pct_buff') {
    return battle.units.filter((u) => u.alive && u.team === unit.team);
  }
  if (sub === 'heal' || sub === 'buff') {
    return battle.units.filter(
      (u) => u.alive && u.team === unit.team && (sub === 'heal' || u.unitKind === 'hero')
    );
  }
  return battle.units.filter((u) => u.alive && u.team !== unit.team);
}

export function canCastMagicSpell(battle, unit, forcedSpellId = null) {
  if (!battle || !unit || !unit.alive) return false;
  const spell = resolveSpellSelection(battle, unit, forcedSpellId);
  if (!spell || spell.rank <= 0) return false;
  if (spell.mode === 'summon' || spell.mode === 'elemental_aoe') {
    return getValidMagicHexes(battle, unit, spell.id).length > 0;
  }
  return getValidMagicTargets(battle, unit, spell.id).length > 0;
}

export function estimateElementalSpellOutcome(battle, caster, target, spell) {
  if (!caster || !target || !spell?.element) return null;
  const aStats = getEffectiveStats(caster, battle);
  const dStats = getEffectiveStats(target, battle);
  const rank = Math.max(1, Number(spell.rank || 1));
  const staffMult = isMagicWeapon(caster.mainHand?.weaponType) ? 1.15 : 1.0;
  const elemDmgPct = Number(caster.elemDmg?.[spell.element] || 0);
  const elemDmgMult = 1 + Math.max(0, elemDmgPct) / 100;
  const mult =
    (spell.mode === 'elemental_aoe'
      ? ((spell.areaRadius || 1) >= 2 ? 1.15 + rank * 0.22 : 0.95 + rank * 0.18) * staffMult
      : (1.1 + rank * 0.22) * staffMult) * elemDmgMult;
  let atkPower = Math.max(8, aStats.mag * 1.45);
  if (caster.unitKind === 'hero') {
    const wp = getHeroWeaponDamageProfile(caster, false);
    const baseWeapon = wp.elemFlat[spell.element] || wp.totalFlatElem || 0;
    atkPower = Math.max(12, 14 + baseWeapon * 0.5) * (1 + Math.max(0, aStats.mag) * 0.05);
  }
  const effectiveDef = Math.round(dStats.def * 0.45);
  const baseDmg = calcDamage(atkPower, effectiveDef, mult, 0).final;
  const resistPct = Number(target.resists?.[spell.element] ?? 0);
  return applyElementalResist(baseDmg, resistPct);
}

function resolveCombatSkill(battle, unit, forcedSkillId = null) {
  if (!unit || unit.unitKind !== 'hero') return null;
  const unlocked = getHeroUnlockedCombatSkills(unit);
  if (!unlocked.length) return null;
  const pickId = forcedSkillId || battle?.activeCombatSkillId || null;
  if (pickId) {
    const found = unlocked.find((s) => s.id === pickId);
    if (found) return found;
  }
  return unlocked[0];
}

export function getValidSkillTargets(battle, unit, forcedSkillId = null) {
  if (!unit || !unit.alive || unit.cooldown > 0) return [];
  if (unit.unitKind === 'hero') {
    const skill = resolveCombatSkill(battle, unit, forcedSkillId);
    if (!skill) return [];
    const maxR = skill.id === 'taunt_strike' ? 1 : Math.max(unit.skillRange || 9, skill.range || 9);
    const isRangedSkill = skill.id === 'aimed_shot';
    const allowAdj = !isRangedSkill || canUnitShootAdjacent(unit);
    return battle.units.filter((u) => {
      if (!u.alive || u.team === unit.team) return false;
      const dist = getUnitHexDistance(unit, u);
      return dist <= maxR && (dist > 1 || allowAdj);
    });
  }
  if (unit.unitKind === 'support') {
    if (unit.skillType === 'passive_aura') return [];
    if (unit.skillType === 'ranged_volley') {
      const allowAdj = canUnitShootAdjacent(unit);
      return battle.units.filter((u) => {
        if (!u.alive || u.team === unit.team) return false;
        const dist = getUnitHexDistance(unit, u);
        return dist <= (unit.range || 6) && (dist > 1 || allowAdj);
      });
    }
    if (unit.skillType === 'power_strike') {
      return battle.units.filter(
        (u) => u.alive && u.team !== unit.team && getUnitHexDistance(unit, u) <= 1
      );
    }
    if (unit.skillType === 'debuff_enemy') {
      return battle.units.filter((u) => u.alive && u.team !== unit.team);
    }
    if (unit.skillType === 'heal_ally') {
      return battle.units.filter((u) => u.alive && u.team === unit.team);
    }
    return battle.units.filter((u) => u.alive && u.team === unit.team && u.unitKind === 'hero');
  }
  return [];
}

export function getReachableForActive(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return new Map();
  return getUnitReachableHexes(battle, unit);
}

function shareBuffXpBack(battle, attacker, dmgXp) {
  const heroBuffSources = new Set(
    attacker.buffs
      .filter((b) => b.sourceHeroId && b.sourceHeroId !== attacker.sourceHeroId)
      .map((b) => b.sourceHeroId)
  );
  for (const bufferId of heroBuffSources) {
    const share = xpFromBuffShare(dmgXp);
    if (share > 0) {
      addXpRecord(battle, bufferId, 'buffXpShare', share);
      const bufHero = battle.units.find((u) => u.sourceHeroId === bufferId);
      battle.events.push({
        type: 'xp_spark',
        from: { q: attacker.q, r: attacker.r },
        to: bufHero ? { q: bufHero.q, r: bufHero.r } : { q: attacker.q, r: attacker.r },
        targetId: bufHero?.id || null,
        text: `+${share} XP баф`,
        color: '#f7cf66',
      });
    }
  }
}

function performStrike(battle, attacker, target, mult = 1.0, label = 'Атака', opts = {}) {
  const aStats = getEffectiveStats(attacker, battle);
  const dStats = getEffectiveStats(target, battle);
  const atkPower = opts.useMagic
    ? Math.max(8, aStats.mag * 1.45)
    : opts.isRanged
      ? aStats.ranged
      : aStats.atk;
  const armorPen = opts.armorPen || 0;
  const effectiveDef = opts.useMagic
    ? Math.round(dStats.def * 0.45)
    : Math.max(0, Math.round(dStats.def * (1 - armorPen)));
  const penalty = opts.isRanged && !opts.useMagic ? getRangedPenalty(battle, attacker, target) : null;
  const effectiveMult = mult * (penalty ? penalty.totalMult : 1.0);
  let raw = 0;
  let absorbed = 0;
  let final = 0;
  let elemHealTotal = 0;
  let lifestealHeal = 0;
  let lifestealPct = 0;
  let elemDetails = [];

  let attackElement = null;
  if (attacker.unitKind === 'hero') {
    const heroRes = computeHeroStrikeValues(attacker, target, aStats, dStats, effectiveMult, opts);
    raw = heroRes.raw;
    absorbed = heroRes.absorbed;
    final = heroRes.final;
    elemHealTotal = heroRes.elemHealTotal;
    lifestealHeal = heroRes.lifestealHeal;
    lifestealPct = heroRes.lifestealPct;
    elemDetails = heroRes.elemDetails;
  } else {
    const nonHeroRes = computeNonHeroStrikeValues(attacker, target, atkPower, effectiveDef, effectiveMult);
    raw = nonHeroRes.raw;
    absorbed = nonHeroRes.absorbed;
    final = nonHeroRes.final;
    elemHealTotal = nonHeroRes.elemHealTotal;
    elemDetails = nonHeroRes.elemDetails;
    attackElement = nonHeroRes.attackElement;
  }

  const isTargetStacked = (target.unitKind === 'support' || target.isStack) && target.unitHp > 0;
  const prevAliveCount = isTargetStacked ? getAliveStackCount(target) : target.alive ? 1 : 0;

  if (final > 0) {
    target.hp = Math.max(0, target.hp - final);
  }
  if (elemHealTotal > 0 && target.hp > 0) {
    target.hp = Math.min(target.maxHp, target.hp + elemHealTotal);
  }
  if (target.hp <= 0) target.alive = false;

  const nextAliveCount = isTargetStacked ? getAliveStackCount(target) : target.alive ? 1 : 0;
  const killedUnits = isTargetStacked ? Math.max(0, prevAliveCount - nextAliveCount) : 0;

  const weaponType = attacker.mainHand?.weaponType || null;
  const offHandType = attacker.offHand?.itemType || null;
  const dualWield = !opts.isRanged && !opts.useMagic && hasDualWieldAttack(attacker);
  const dualDagger = dualWield && weaponType === 'dagger' && offHandType === 'dagger';
  const effectiveWeapon = opts.useOffHand && offHandType ? offHandType : weaponType;
  const slashStyle =
    attacker.enemyTypeId === 'wolf'
      ? 'claw'
      : effectiveWeapon === 'axe' || attacker.enemyTypeId === 'dark_knight' || attacker.enemyTypeId === 'captain' || attacker.enemyTypeId === 'orc'
        ? 'heavy'
        : effectiveWeapon === 'dagger'
          ? 'dagger'
          : effectiveWeapon === 'sword'
            ? 'sword'
            : 'blade';

  const subParts = [];
  if (killedUnits > 0) subParts.push(`-${killedUnits} ед.`);
  if (absorbed > 0) subParts.push(`погл. ${absorbed}`);
  if (elemHealTotal > 0) subParts.push(`леч. стих. +${elemHealTotal}`);

  battle.events.push({
    type: opts.eventType || 'attack',
    attackerId: attacker.id,
    targetId: target.id,
    targetDead: !target.alive,
    isRetaliation: Boolean(opts.isRetaliation),
    isSkill: mult > 1.05 || Boolean(opts.useMagic),
    slashStyle,
    weaponType: effectiveWeapon,
    offHandType,
    dualWield: Boolean(dualWield && !opts.useOffHand),
    dualDagger: Boolean(dualDagger && !opts.useOffHand),
    from: { q: attacker.q, r: attacker.r },
    to: { q: target.q, r: target.r },
    text: elemHealTotal > 0 && final <= 0 ? `+${elemHealTotal}` : `-${final}`,
    subText: subParts.length ? subParts.join(' · ') : null,
    color: opts.color || (attackElement && ELEMENTS[attackElement] ? ELEMENTS[attackElement].color : mult > 1.05 ? '#ffe378' : '#fff8ec'),
    subColor: killedUnits > 0 ? '#ffd98a' : elemHealTotal > 0 ? '#7ee39b' : '#b7bcc2',
  });

  // Вампиризм (только в ближнем бою)
  let actualLifesteal = 0;
  if (lifestealHeal > 0 && attacker.alive) {
    const missing = Math.max(0, attacker.maxHp - attacker.hp);
    actualLifesteal = Math.min(missing, lifestealHeal);
    if (actualLifesteal > 0) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + actualLifesteal);
      battle.events.push({
        type: 'heal',
        casterId: attacker.id,
        targetId: attacker.id,
        isPassive: true,
        from: { q: target.q, r: target.r },
        to: { q: attacker.q, r: attacker.r },
        text: `+${actualLifesteal}`,
        subText: `вампиризм ${lifestealPct}%`,
        color: '#e58899',
      });
      if (attacker.team === 'ally' && attacker.unitKind === 'hero' && attacker.sourceHeroId) {
        const rec = battle.contributions[attacker.sourceHeroId];
        if (rec) rec.healingDone += actualLifesteal;
      }
    }
  }

  if (attacker.team === 'ally' && attacker.unitKind === 'hero' && attacker.sourceHeroId) {
    const rec = battle.contributions[attacker.sourceHeroId];
    const dmgXp = xpFromDamageDealt(final);
    if (rec) {
      rec.damageDealt += final;
      if (opts.useMagic) rec.magicContrib += final;
      if (!target.alive) rec.kills += 1;
      rec.totalXp += dmgXp;
    }

    battle.events.push({
      type: 'xp_gain',
      unitId: attacker.id,
      to: { q: attacker.q, r: attacker.r },
      text: `+${dmgXp} XP`,
      color: '#8ad0ff',
    });

    shareBuffXpBack(battle, attacker, dmgXp);
  } else if (attacker.team === 'ally' && attacker.unitKind === 'support' && final > 0 && target.team !== attacker.team) {
    creditSupportAttackXp(battle, attacker, final, {
      isMagic: Boolean(attacker.isSummoned || opts.useMagic),
      isKill: !target.alive,
    });
  }

  const incomingTotal = Math.max(0, absorbed + final);
  if (target.team === 'ally' && target.unitKind === 'hero' && target.sourceHeroId && incomingTotal > 0) {
    const rec = battle.contributions[target.sourceHeroId];
    const takenXp = xpFromDamageAbsorbed(incomingTotal);
    if (rec) {
      rec.damageAbsorbed += absorbed;
      rec.totalXp += takenXp;
    }
    if (takenXp > 0) {
      battle.events.push({
        type: 'xp_gain',
        unitId: target.id,
        to: { q: target.q, r: target.r },
        text: `+${takenXp} XP`,
        color: '#8ad0ff',
      });
    }
  } else if (target.team === 'ally' && target.unitKind === 'support' && incomingTotal > 0 && target.team !== attacker.team) {
    creditSupportOwnersXp(battle, target, xpFromDamageAbsorbed(incomingTotal), {
      isIncoming: true,
      absorbed,
    });
  }

  // Ближние навыки: накладывает ВСЕ открытые дебафы из meleeSkills (или старый meleeDebuff)
  if (!opts.isRanged && !opts.useMagic && target.alive && attacker.perks) {
    const meleeEntries = attacker.perks.meleeSkills
      ? Object.entries(attacker.perks.meleeSkills).filter(([, r]) => Number(r) > 0)
      : attacker.perks.meleeDebuff?.rank > 0
        ? [[attacker.perks.meleeDebuff.mode || 'armor_crack', attacker.perks.meleeDebuff.rank]]
        : [];
    for (const [mKey, rank] of meleeEntries) {
      const spec = getMeleeDebuffSpec({ rank: Number(rank), mode: mKey }, mKey);
      if (!spec) continue;
      target.debuffs = target.debuffs.filter((d) => d.type !== spec.type);
      target.debuffs.push({ id: makeId('d'), ...spec });
      if (attacker.team === 'ally' && attacker.sourceHeroId) {
        const rec = battle.contributions[attacker.sourceHeroId];
        if (rec) {
          rec.debuffsApplied += 1;
          rec.totalXp += 8;
        }
      }
      battle.events.push({
        type: 'debuff',
        isPassive: true,
        from: { q: attacker.q, r: attacker.r },
        to: { q: target.q, r: target.r },
        text: spec.label,
        color: '#e09cf5',
      });
    }
  }

  const penaltyNote = penalty?.label ? ` [${penalty.label}]` : '';
  const elemNote = elemDetails.length
    ? ` [${elemDetails.map((e) => `${ELEMENTS[e.elId]?.short || e.elId}: ${e.heal > 0 ? `+${e.heal}` : e.immune ? '0' : `-${e.damage}`}`).join(', ')}]`
    : '';
  const vampNote = actualLifesteal > 0 ? ` [вампиризм +${actualLifesteal} HP]` : '';
  const killText = !target.alive
    ? ' (отряд повержен)'
    : killedUnits > 0
      ? ` (пало: ${killedUnits} ед.)`
      : '';
  battle.log.unshift(
    `${attacker.name}: ${label} по ${target.name} → ${final} урона (погл. ${absorbed})${elemNote}${vampNote}${penaltyNote}${killText}.`
  );

  // Пассивные ближние удары (дуга / пробивание / вихрь), включая контрудары
  if (!opts.isRanged && !opts.useMagic && !opts.isPassiveSplash && getUnitHexDistance(attacker, target) === 1 && attacker.perks?.combatSkills) {
    triggerMeleePassiveCleaves(battle, attacker, target, mult, opts);
  }

  return { raw, absorbed, final, penalty, killedUnits, lifestealHeal: actualLifesteal, elemHealTotal };
}

function triggerMeleePassiveCleaves(battle, attacker, target, baseMult = 1.0, opts = {}) {
  const passives = getHeroCombatPassiveBonuses(attacker);
  const { horizontalStrikeLevel, piercingTiers, whirlwindTiers } = passives;
  if (horizontalStrikeLevel <= 0 && piercingTiers.length === 0 && whirlwindTiers.length === 0) return;

  const secondary = new Map();
  const addHit = (u, pct, tag, color) => {
    if (!u || !u.alive || u.team === attacker.team || u.id === target.id || pct <= 0) return;
    let rec = secondary.get(u.id);
    if (!rec) {
      rec = { unit: u, pct: 0, tags: [], color };
      secondary.set(u.id, rec);
    }
    rec.pct += pct;
    if (!rec.tags.includes(tag)) rec.tags.push(tag);
  };

  if (horizontalStrikeLevel > 0) {
    const pct = horizontalStrikeLevel * 0.1;
    const seenArc = new Set();
    for (const h of getMeleeArcHexes(attacker, target)) {
      const u = getUnitAt(battle, h.q, h.r);
      if (!u || seenArc.has(u.id)) continue;
      seenArc.add(u.id);
      addHit(u, pct, 'дуга', '#f2b05a');
    }
  }

  if (piercingTiers.length > 0) {
    const maxRange = Math.max(...piercingTiers.map((t) => t.range));
    const bestPierce = new Map();
    for (const h of getMeleePierceHexes(attacker, target, maxRange)) {
      const u = getUnitAt(battle, h.q, h.r);
      if (!u) continue;
      let pct = 0;
      for (const tier of piercingTiers) {
        if (tier.range >= h.step) pct += tier.level * 0.15;
      }
      const prev = bestPierce.get(u.id);
      if (!prev || pct > prev.pct) bestPierce.set(u.id, { unit: u, pct });
    }
    for (const entry of bestPierce.values()) {
      addHit(entry.unit, entry.pct, 'пробивание', '#ff8c66');
    }
  }

  if (whirlwindTiers.length > 0) {
    const maxRadius = Math.max(...whirlwindTiers.map((t) => t.radius));
    const bestWhirlwind = new Map();
    for (const h of getMeleeWhirlwindHexes(attacker, maxRadius)) {
      const u = getUnitAt(battle, h.q, h.r);
      if (!u) continue;
      let pct = 0;
      for (const tier of whirlwindTiers) {
        const tierPct = typeof tier.pct === 'number' ? tier.pct : (tier.level > 0 ? 0.05 + (tier.level - 1) * 0.02 : 0);
        if (tier.radius >= h.dist) pct += tierPct;
      }
      const prev = bestWhirlwind.get(u.id);
      if (!prev || pct > prev.pct) bestWhirlwind.set(u.id, { unit: u, pct });
    }
    for (const entry of bestWhirlwind.values()) {
      addHit(entry.unit, entry.pct, 'вихрь', '#74d0ff');
    }
  }

  for (const rec of secondary.values()) {
    if (!rec.unit.alive) continue;
    const tagPrefix = opts.isRetaliation ? `контрудар: ${rec.tags.join(' + ')}` : rec.tags.join(' + ');
    performStrike(battle, attacker, rec.unit, baseMult * rec.pct, tagPrefix, {
      isPassiveSplash: true,
      isRetaliation: Boolean(opts.isRetaliation),
      color: rec.color || '#ffd285',
      eventType: 'attack',
    });
  }
}

function triggerCounterAttackIfEligible(battle, attacker, defender) {
  if (!attacker || !defender || !attacker.alive || !defender.alive) return 0;
  if (attacker.team === defender.team) return 0;
  if (getUnitHexDistance(attacker, defender) > 1) return 0;
  const noRetLv = attacker.unitKind === 'hero'
    ? getHeroCombatPassiveBonuses(attacker).noRetaliationLevel
    : Math.max(0, Math.floor(Number(attacker.noRetaliationLevel || 0)));
  if (noRetLv > 0) {
    const defCounterLv = defender.unitKind === 'hero'
      ? getHeroCombatPassiveBonuses(defender).retaliationBonus
      : Math.max(0, Math.floor(Number(defender.counterAttackLevel || 0)));
    if (noRetLv >= defCounterLv) {
      return 0;
    }
  }
  const left = Math.max(0, Math.floor(Number(defender.retaliationsLeft ?? 0)));
  if (left <= 0) return 0;
  defender.retaliationsLeft = left - 1;
  const extraCounter = defender.unitKind === 'hero'
    ? getHeroCombatPassiveBonuses(defender).extraCounterHits
    : 0;
  const hasDual = hasDualWieldAttack(defender);
  const hits = 1 + extraCounter;
  let performed = 0;
  for (let i = 0; i < hits; i++) {
    if (!attacker.alive || !defender.alive) break;
    performStrike(
      battle,
      defender,
      attacker,
      1.0,
      i === 0 ? 'контрудар' : `контрудар (${i + 1})`,
      { isRetaliation: true, color: '#f2c27a' }
    );
    performed += 1;
    if (hasDual && attacker.alive && defender.alive) {
      performStrike(
        battle,
        defender,
        attacker,
        1.0,
        i === 0 ? 'контрудар (2-е оруж.)' : `контрудар (${i + 1}, 2-е оруж.)`,
        { isRetaliation: true, useOffHand: true, color: '#ffd996' }
      );
      performed += 1;
    }
  }
  return performed;
}

function executeAttackWithSpeed(battle, attacker, target, mult = 1.0, label = 'атака', opts = {}) {
  const extraHits = attacker.unitKind === 'hero'
    ? getHeroCombatPassiveBonuses(attacker).extraAttackHits
    : 0;
  const hasDual = !opts.isRanged && !opts.useMagic && hasDualWieldAttack(attacker);
  const totalHits = 1 + extraHits;
  for (let i = 0; i < totalHits; i++) {
    if (!target.alive) break;
    const hitLabel = i === 0 ? label : `${label} (уд. ${i + 1})`;
    performStrike(battle, attacker, target, mult, hitLabel, opts);
    if (hasDual && target.alive) {
      performStrike(battle, attacker, target, mult, i === 0 ? 'второе оружие' : `второе оружие (уд. ${i + 1})`, {
        ...opts,
        useOffHand: true,
        color: '#ffd996',
      });
    }
  }
  if (!opts.isRetaliation && getUnitHexDistance(attacker, target) <= 1) {
    triggerCounterAttackIfEligible(battle, attacker, target);
  }
}

export function performMove(battle, q, r) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return false;
  const reachable = getReachableForActive(battle);
  if (!reachable.has(hexKey(q, r))) return false;

  const from = { q: unit.q, r: unit.r };
  const flying = isUnitFlying(unit);
  const blocked = getBlockedHexSet(battle, unit.id);
  const canEnter = (unit.width || 1) >= 2 ? (cq, cr) => canUnitStandAt(unit, cq, cr, blocked) : null;
  const path = flying
    ? [from, { q, r }]
    : findHexPath(from, { q, r }, blocked, unit.moveRange + 4, canEnter);
  unit.q = q;
  unit.r = r;
  battle.events.push({ type: 'move', from, to: { q, r }, path, unitId: unit.id, flying, moveType: flying ? 'fly' : 'walk' });
  battle.log.unshift(`${unit.name} ${flying ? 'перелетает' : 'переместился'}.`);
  applySiegeMoatDamageIfNeeded(battle, unit, path, flying);
  checkBattleEnd(battle);
  advanceToNextTurn(battle);
  return true;
}

export function performMoveAndAttack(battle, targetId, approachHex = null) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || target.team === unit.team) return false;

  const validHexes = getValidMeleeApproachHexes(battle, unit, target);
  if (validHexes.length === 0) return false;

  let chosen = null;
  if (approachHex) {
    chosen = validHexes.find((h) => h.q === approachHex.q && h.r === approachHex.r) || null;
  }
  if (!chosen) {
    chosen = validHexes.find((h) => h.isSelf) || validHexes[0];
  }
  if (!chosen) return false;

  if (!chosen.isSelf) {
    const from = { q: unit.q, r: unit.r };
    const flying = isUnitFlying(unit);
    const blocked = getBlockedHexSet(battle, unit.id);
    const canEnter = (unit.width || 1) >= 2 ? (cq, cr) => canUnitStandAt(unit, cq, cr, blocked) : null;
    const path = flying
      ? [from, { q: chosen.q, r: chosen.r }]
      : findHexPath(from, { q: chosen.q, r: chosen.r }, blocked, unit.moveRange + 4, canEnter);
    unit.q = chosen.q;
    unit.r = chosen.r;
    battle.events.push({ type: 'move', from, to: { q: chosen.q, r: chosen.r }, path, unitId: unit.id, flying, moveType: flying ? 'fly' : 'walk' });
    applySiegeMoatDamageIfNeeded(battle, unit, path, flying);
    if (!unit.alive) {
      checkBattleEnd(battle);
      advanceToNextTurn(battle);
      return true;
    }
    battle.log.unshift(`${unit.name} ${flying ? 'подлетает' : 'подходит'} к ${target.name} и атакует.`);
  }

  executeAttackWithSpeed(battle, unit, target, 1.0, 'ближняя атака');
  advanceToNextTurn(battle);
  return true;
}

function triggerExplosiveMagicBlast(battle, attacker, target, opts = {}) {
  if (!attacker || !target || !opts.isRanged || !opts.useMagic) return;
  if (!isMagicWeapon(attacker.mainHand?.weaponType)) return;
  const expSpec = getHeroExplosiveMagicSpec(attacker);
  if (!expSpec || expSpec.maxRadius <= 0) return;

  battle.events.push({
    type: 'splash',
    casterId: attacker.id,
    from: { q: attacker.q, r: attacker.r },
    to: { q: target.q, r: target.r },
    radius: expSpec.maxRadius,
    color: expSpec.color || '#ff9d5c',
  });

  const baseMult = opts.baseMult ?? 1.15;
  for (const u of battle.units) {
    if (!u.alive || u.team === attacker.team || u.id === target.id) continue;
    const dist = getUnitHexDistance(target, u);
    if (dist <= 0 || dist > expSpec.maxRadius) continue;
    const pct = expSpec.pctAtDist(dist);
    if (pct <= 0) continue;
    performStrike(battle, attacker, u, baseMult * pct, 'разрывная магия', {
      isRanged: true,
      useMagic: true,
      isPassiveSplash: true,
      eventType: 'ranged_hit',
      color: expSpec.color || '#ff9d5c',
    });
  }
}

export function performBasicAttack(battle, targetId, approachHex = null) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || target.team === unit.team) return false;

  const stance =
    (battle.hotseat || unit.team === 'ally') && unit.id === battle.activeUnitId
      ? battle.attackStance
      : null;
  const wantRanged = stance
    ? stance === 'ranged' && canUnitUseRanged(unit)
    : canUnitUseRanged(unit) && getUnitHexDistance(unit, target) > 1;

  if (wantRanged) {
    const maxR = getUnitRangedMaxRange(unit);
    const dist = getUnitHexDistance(unit, target);
    if (dist > maxR) return false;
    if (dist <= 1 && !canUnitShootAdjacent(unit)) return false;
    const wt = unit.mainHand?.weaponType || null;
    const isArrow = unit.attackMode === 'ranged' || wt === 'bow' || unit.supportTypeId === 'archer_servant';
    const isMagic = !isArrow && (unit.attackMode === 'magic' || isMagicWeapon(wt));
    const baseMult = isMagic ? 1.15 : 1.0;
    const projColor = isArrow ? '#f2d9a0' : isMagic ? '#7ec4ff' : '#b77af7';
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      arrow: isArrow,
      isCast: !isArrow,
      weaponType: wt,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      color: projColor,
    });
    executeAttackWithSpeed(battle, unit, target, baseMult, isArrow ? 'выстрел' : 'сгусток магии', {
      isRanged: true,
      useMagic: isMagic,
      eventType: 'ranged_hit',
      color: isArrow ? '#fff3cf' : isMagic ? '#a8d8ff' : '#e2b8ff',
    });
    if (isMagic) {
      triggerExplosiveMagicBlast(battle, unit, target, { isRanged: true, useMagic: true, baseMult });
    }
    advanceToNextTurn(battle);
    return true;
  }

  return performMoveAndAttack(battle, targetId, approachHex);
}

export function performRangedAttack(battle, targetId, forcedMode = null) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || target.team === unit.team) return false;
  const rangedPerk = resolveRangedSelection(battle, unit, forcedMode);
  if (!rangedPerk) return false;
  const maxR = Math.max(12, unit.rangedRange || 24);
  const dist = getUnitHexDistance(unit, target);
  if (dist > maxR) return false;
  if (dist <= 1 && !canUnitShootAdjacent(unit)) return false;

  const baseMode = getRangedModeBase(rangedPerk);
  const mult = getRangedDamageMult(rangedPerk);
  const affectedHexes = getRangedAffectedHexes(unit, target, rangedPerk);

  battle.events.push({
    type: baseMode === 'line' ? 'beam' : 'splash',
    casterId: unit.id,
    arrow: false,
    from: { q: unit.q, r: unit.r },
    to: { q: target.q, r: target.r },
    hexes: affectedHexes,
    color: baseMode === 'line' ? '#ffe078' : '#ff9e5c',
  });

  const hitIds = new Set();
  for (const h of affectedHexes) {
    const u = getUnitAt(battle, h.q, h.r);
    if (!u || u.team === unit.team || hitIds.has(u.id)) continue;
    hitIds.add(u.id);
    performStrike(
      battle,
      unit,
      u,
      mult,
      baseMode === 'line' ? 'пробивающий выстрел' : 'выстрел сплешом',
      { isRanged: true, eventType: 'ranged_hit', color: '#ffe896' }
    );
    if (unit.alive && u.alive && getUnitHexDistance(unit, u) <= 1) {
      triggerCounterAttackIfEligible(battle, unit, u);
    }
  }

  advanceToNextTurn(battle);
  return true;
}

function applyElementalSpellEffect(battle, caster, target, mult, spell, label = 'Заклинание') {
  const aStats = getEffectiveStats(caster, battle);
  const dStats = getEffectiveStats(target, battle);
  const elementId = spell.element || 'fire';
  let atkPower = Math.max(8, aStats.mag * 1.45);
  if (caster.unitKind === 'hero') {
    const wp = getHeroWeaponDamageProfile(caster, false);
    const baseWeapon = wp.elemFlat[elementId] || wp.totalFlatElem || 0;
    atkPower = Math.max(12, 14 + baseWeapon * 0.5) * (1 + Math.max(0, aStats.mag) * 0.05);
  }
  const effectiveDef = Math.round(dStats.def * 0.45);
  const elemDmgPct = Number(caster.elemDmg?.[elementId] || 0);
  const elemDmgMult = 1 + Math.max(0, elemDmgPct) / 100;
  const { final: baseFinal } = calcDamage(atkPower, effectiveDef, mult * elemDmgMult);
  const elMeta = ELEMENTS[elementId] || ELEMENTS.fire;
  const resistPct = Number(target.resists?.[elementId] ?? 0);
  const outcome = applyElementalResist(baseFinal, resistPct);

  if (outcome.immune) {
    battle.events.push({
      type: 'buff',
      casterId: caster.id,
      targetId: target.id,
      isDefend: true,
      from: { q: caster.q, r: caster.r },
      to: { q: target.q, r: target.r },
      text: 'Иммун.',
      color: '#cfd6df',
    });
    battle.log.unshift(`${target.name} неуязвим к стихии «${elMeta.name}» (${resistPct}%).`);
    return outcome;
  }

  if (outcome.heal > 0) {
    const missing = Math.max(0, target.maxHp - target.hp);
    const effective = Math.min(missing, outcome.heal);
    target.hp = Math.min(target.maxHp, target.hp + effective);
    if (caster.team === 'ally' && caster.unitKind === 'hero' && caster.sourceHeroId && target.team === caster.team && effective > 0) {
      const rec = battle.contributions[caster.sourceHeroId];
      const healXp = xpFromHeal(effective);
      if (rec) {
        rec.healingDone += effective;
        rec.magicContrib += effective;
        rec.totalXp += healXp;
      }
      battle.events.push({
        type: 'xp_gain',
        unitId: caster.id,
        to: { q: caster.q, r: caster.r },
        text: `+${healXp} XP`,
        color: '#8ad0ff',
      });
    }
    const bonusNote = outcome.healBonusPct > 0 ? ` (+${outcome.healBonusPct}% бонус леч.)` : '';
    battle.events.push({
      type: 'heal',
      casterId: caster.id,
      targetId: target.id,
      from: { q: caster.q, r: caster.r },
      to: { q: target.q, r: target.r },
      text: `+${effective}`,
      subText: `погл. ${elMeta.short} ${resistPct}%${outcome.healBonusPct > 0 ? ` · +${outcome.healBonusPct}%` : ''}`,
      color: outcome.healBonusPct > 0 ? '#9affb8' : '#77f09e',
    });
    battle.log.unshift(`${label}: ${target.name} восстанавливает +${effective} HP (${elMeta.name}, сопр. ${resistPct}%${bonusNote}).`);
    return outcome;
  }

  // Нанесение стихийного урона
  const final = outcome.damage;
  const isTargetStacked = (target.unitKind === 'support' || target.isStack) && target.unitHp > 0;
  const prevAliveCount = isTargetStacked ? getAliveStackCount(target) : target.alive ? 1 : 0;
  target.hp = Math.max(0, target.hp - final);
  if (target.hp <= 0) target.alive = false;
  const nextAliveCount = isTargetStacked ? getAliveStackCount(target) : target.alive ? 1 : 0;
  const killedUnits = isTargetStacked ? Math.max(0, prevAliveCount - nextAliveCount) : 0;

  const subParts = [];
  if (killedUnits > 0) subParts.push(`-${killedUnits} ед.`);
  if (resistPct !== 0) subParts.push(`сопр. ${resistPct}%`);

  battle.events.push({
    type: 'ranged_hit',
    attackerId: caster.id,
    targetId: target.id,
    targetDead: !target.alive,
    arrow: false,
    isCast: true,
    from: { q: caster.q, r: caster.r },
    to: { q: target.q, r: target.r },
    text: `-${final}`,
    subText: subParts.length ? subParts.join(' · ') : null,
    color: elMeta.color || '#e5bfff',
    subColor: killedUnits > 0 ? '#ffd98a' : '#b7bcc2',
  });

  if (caster.team === 'ally' && caster.unitKind === 'hero' && caster.sourceHeroId && target.team !== caster.team) {
    const rec = battle.contributions[caster.sourceHeroId];
    const dmgXp = xpFromDamageDealt(final);
    if (rec) {
      rec.damageDealt += final;
      rec.magicContrib += final;
      if (!target.alive) rec.kills += 1;
      rec.totalXp += dmgXp;
    }
    battle.events.push({
      type: 'xp_gain',
      unitId: caster.id,
      to: { q: caster.q, r: caster.r },
      text: `+${dmgXp} XP`,
      color: '#8ad0ff',
    });
    shareBuffXpBack(battle, caster, dmgXp);
  }
  if (final > 0 && target.team !== caster.team) {
    if (target.team === 'ally' && target.unitKind === 'hero' && target.sourceHeroId) {
      const takenXp = xpFromDamageAbsorbed(final);
      const tRec = battle.contributions[target.sourceHeroId];
      if (tRec && takenXp > 0) tRec.totalXp += takenXp;
      if (takenXp > 0) {
        battle.events.push({
          type: 'xp_gain',
          unitId: target.id,
          to: { q: target.q, r: target.r },
          text: `+${takenXp} XP`,
          color: '#8ad0ff',
        });
      }
    } else if (target.team === 'ally' && target.unitKind === 'support') {
      creditSupportOwnersXp(battle, target, xpFromDamageAbsorbed(final), { isIncoming: true, absorbed: 0 });
    }
  }
  battle.log.unshift(`${label}: ${target.name} получает ${final} урона (${elMeta.name}${resistPct !== 0 ? `, сопр. ${resistPct}%` : ''}).`);
  return outcome;
}

export function performMagicCastAtHex(battle, q, r, forcedSpellId = null) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive || !inHexBounds(q, r)) return false;
  const spell = resolveSpellSelection(battle, unit, forcedSpellId);
  if (!spell || spell.rank <= 0) return false;
  if (spell.mode !== 'elemental_aoe' && spell.mode !== 'summon') {
    const target = getUnitAt(battle, q, r);
    return target ? performMagicCast(battle, target.id, spell.id) : false;
  }
  const mpCost = getMagicMpCost(spell);
  if ((unit.maxMp || 0) > 0 && (unit.mp || 0) < mpCost) {
    battle.log.unshift(`${unit.name}: недостаточно MP (${unit.mp}/${mpCost}).`);
    return false;
  }

  const rank = spell.rank;
  const perk = { rank, mode: spell.mode };
  const staffMult = isMagicWeapon(unit.mainHand?.weaponType) ? 1.15 : 1.0;

  if (spell.mode === 'summon') {
    const occ = getUnitAt(battle, q, r);
    const canMerge = Boolean(
      occ &&
        occ.alive &&
        occ.isSummoned &&
        occ.team === unit.team &&
        occ.supportTypeId === spell.summonUnitId
    );
    const blocked = getBlockedHexSet(battle);
    if (blocked.has(hexKey(q, r)) && !canMerge) return false;
    const tpl = getCreatureTemplate(spell.summonUnitId);
    if (!tpl) return false;
    if ((unit.maxMp || 0) > 0) unit.mp = Math.max(0, unit.mp - mpCost);
    const aStats = getEffectiveStats(unit, battle);
    const count = calcSummonCount(Math.round(aStats.mag * staffMult), rank, tpl.tier || 1);

    if (canMerge) {
      const unitHp = Math.max(1, occ.unitHp || tpl.hp || 1);
      const addedHp = count * unitHp;
      const prevAlive = getAliveStackCount(occ);
      const nextAlive = prevAlive + count;
      occ.stackCount = (occ.stackCount || prevAlive) + count;
      occ.initialStackCount = Math.max(occ.initialStackCount || 0, occ.stackCount);
      occ.maxHp += addedHp;
      occ.hp += addedHp;

      if (unit.team === 'ally' && unit.sourceHeroId) {
        const shares = {};
        const prevShares = occ.summonerShares && typeof occ.summonerShares === 'object' ? occ.summonerShares : null;
        if (prevShares) {
          const prevSum = Object.values(prevShares).reduce((acc, v) => acc + Math.max(0, Number(v || 0)), 0);
          if (prevSum > 0 && prevAlive > 0) {
            for (const [hid, v] of Object.entries(prevShares)) {
              const nv = (Math.max(0, Number(v || 0)) / prevSum) * prevAlive;
              if (nv > 0) shares[hid] = nv;
            }
          }
        } else {
          const fallbackHeroId =
            occ.summonerSourceHeroId || getUnitById(battle, occ.summonerId)?.sourceHeroId || null;
          if (fallbackHeroId && prevAlive > 0) {
            shares[fallbackHeroId] = prevAlive;
          }
        }
        shares[unit.sourceHeroId] = (shares[unit.sourceHeroId] || 0) + count;
        occ.summonerShares = shares;
        if (!occ.summonerSourceHeroId) occ.summonerSourceHeroId = unit.sourceHeroId;
      }
      battle.events.push({
        type: 'summon',
        casterId: unit.id,
        from: { q: unit.q, r: unit.r },
        to: { q, r },
        text: `+${count} ${tpl.short || tpl.name} (×${nextAlive})`,
        color: tpl.color || '#7ad9ff',
      });
      battle.log.unshift(`${unit.name} усиливает призыв «${spell.name}»: +${count} ${tpl.name} (всего ×${nextAlive}).`);
    } else {
      const teamHeroes = battle.units.filter((u) => u.team === unit.team && u.unitKind === 'hero');
      const summoned = createSupportUnit({ id: null, typeId: tpl.id, count }, q, r, teamHeroes, unit.team);
      if (!summoned) return false;
      summoned.isSummoned = true;
      summoned.summonerId = unit.id;
      if (unit.team === 'ally' && unit.sourceHeroId) {
        summoned.summonerSourceHeroId = unit.sourceHeroId;
        summoned.summonerShares = { [unit.sourceHeroId]: count };
      }
      summoned.actedThisRound = false;
      battle.units.push(summoned);
      rebuildTurnQueue(battle);

      battle.events.push({
        type: 'summon',
        casterId: unit.id,
        from: { q: unit.q, r: unit.r },
        to: { q, r },
        text: `+${count} ${tpl.short || tpl.name}`,
        color: tpl.color || '#7ad9ff',
      });
      battle.log.unshift(`${unit.name} применяет «${spell.name}»: призвано ${tpl.name} ×${count}.`);
    }
    unit.magicCooldown = 0;
    battle.modeAction = 'move_attack';
    battle.activeSpellId = null;
    advanceToNextTurn(battle);
    return true;
  }

  // elemental_aoe: Кольцо (радиус 1) / Шторм (радиус 2)
  if ((unit.maxMp || 0) > 0) unit.mp = Math.max(0, unit.mp - mpCost);
  const areaRadius = Math.max(1, Number(spell.areaRadius || 1));
  const affectedHexes = getSpellAffectedHexes({ q, r }, areaRadius);
  const elColor = ELEMENTS[spell.element]?.color || spell.color || '#ff9e5c';
  battle.events.push({
    type: 'splash',
    casterId: unit.id,
    from: { q: unit.q, r: unit.r },
    to: { q, r },
    radius: areaRadius,
    color: elColor,
  });

  const mult = (areaRadius >= 2 ? 1.15 + rank * 0.22 : 0.95 + rank * 0.18) * staffMult;
  const hitIds = new Set();
  for (const h of affectedHexes) {
    const target = getUnitAt(battle, h.q, h.r);
    if (!target || !target.alive || hitIds.has(target.id)) continue;
    hitIds.add(target.id);
    applyElementalSpellEffect(battle, unit, target, mult, spell, `«${spell.name}»`);
  }
  if (hitIds.size === 0) {
    battle.log.unshift(`${unit.name} применяет «${spell.name}» в пустую область.`);
  }
  unit.magicCooldown = 0;
  battle.modeAction = 'move_attack';
  battle.activeSpellId = null;
  advanceToNextTurn(battle);
  return true;
}

export function performMagicCast(battle, targetId, forcedSpellId = null) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive) return false;
  const spell = resolveSpellSelection(battle, unit, forcedSpellId);
  if (!spell || spell.rank <= 0) return false;
  if (spell.mode === 'elemental_aoe') {
    return performMagicCastAtHex(battle, target.q, target.r, spell.id);
  }
  if (spell.mode === 'summon') return false;
  const mpCost = getMagicMpCost(spell);
  if ((unit.maxMp || 0) > 0 && (unit.mp || 0) < mpCost) {
    battle.log.unshift(`${unit.name}: недостаточно MP (${unit.mp}/${mpCost}).`);
    return false;
  }

  const valid = getValidMagicTargets(battle, unit, spell.id);
  if (!valid.some((v) => v.id === target.id)) return false;

  if ((unit.maxMp || 0) > 0) unit.mp = Math.max(0, unit.mp - mpCost);

  const sub = spell.mode;
  const rank = spell.rank;
  const perk = { rank, mode: sub };
  const staffMult = isMagicWeapon(unit.mainHand?.weaponType) ? 1.15 : 1.0;

  if (sub === 'class_buff' && spell.id === 'banner_power') {
    const atkPct = 0.35 + Math.max(0, rank - 1) * 0.05;
    const defPct = 0.25 + Math.max(0, rank - 1) * 0.04;
    target.buffs = target.buffs.filter((b) => b.type !== 'banner_power');
    target.buffs.push({
      id: makeId('b'),
      type: 'banner_power',
      label: spell.name || 'Знамя силы',
      atkPct,
      defPct,
      turns: 3,
      sourceHeroId: unit.team === 'ally' ? unit.sourceHeroId : null,
    });
    if (unit.team === 'ally' && unit.sourceHeroId) {
      const baseXp = xpFromBuffCast();
      addXpRecord(battle, unit.sourceHeroId, 'buffBaseXp', baseXp);
      battle.events.push({
        type: 'xp_gain',
        unitId: unit.id,
        to: { q: unit.q, r: unit.r },
        text: `+${baseXp} XP`,
        color: '#f7cf66',
      });
    }
    unit.magicCooldown = 0;
    battle.events.push({
      type: 'buff',
      casterId: unit.id,
      targetId: target.id,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      text: `+${Math.round(atkPct * 100)}% АТК`,
      color: '#8ab8f2',
    });
    battle.log.unshift(`${unit.name} накладывает «${spell.name || 'Знамя силы'}» на ${target.name} (+${Math.round(atkPct * 100)}% АТК, +${Math.round(defPct * 100)}% ЗАЩ).`);
    battle.modeAction = 'move_attack';
    battle.activeSpellId = null;
    advanceToNextTurn(battle);
    return true;
  }

  if (sub === 'elemental_ray') {
    const elColor = ELEMENTS[spell.element]?.color || spell.color || '#ffec99';
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      arrow: false,
      isCast: true,
      weaponType: unit.mainHand?.weaponType || null,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      color: elColor,
    });
    applyElementalSpellEffect(battle, unit, target, (1.1 + rank * 0.22) * staffMult, spell, `«${spell.name}»`);
  } else if (sub === 'strike') {
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      arrow: false,
      isCast: true,
      weaponType: unit.mainHand?.weaponType || null,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      color: '#b88cff',
    });
    performStrike(battle, unit, target, (1.0 + rank * 0.2) * staffMult, `«${spell.name}»`, {
      useMagic: true,
      eventType: 'ranged_hit',
      color: '#e5bfff',
    });
  } else if (sub === 'heal') {
    const stats = getEffectiveStats(unit, battle);
    const missing = Math.max(0, target.maxHp - target.hp);
    const bonus = Math.round(rank * 9 * staffMult);
    const { effective } = calcHealAmount(Math.round(stats.mag * staffMult), bonus, missing);
    target.hp = Math.min(target.maxHp, target.hp + effective);
    if (unit.team === 'ally' && unit.sourceHeroId && effective > 0) {
      const rec = battle.contributions[unit.sourceHeroId];
      if (rec) {
        rec.healingDone += effective;
        rec.magicContrib += effective;
        rec.totalXp += xpFromHeal(effective);
      }
      battle.events.push({
        type: 'xp_gain',
        unitId: unit.id,
        to: { q: unit.q, r: unit.r },
        text: `+${xpFromHeal(effective)} XP`,
        color: '#8ad0ff',
      });
    }
    battle.events.push({
      type: 'heal',
      casterId: unit.id,
      targetId: target.id,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      text: `+${effective}`,
      color: '#77f09e',
    });
    battle.log.unshift(`${unit.name} применяет «${spell.name}» на ${target.name} (+${effective} HP).`);
  } else if (sub === 'buff') {
    target.buffs = target.buffs.filter((b) => b.type !== 'magic_buff');
    target.buffs.push({
      id: makeId('b'),
      type: 'magic_buff',
      label: spell.name,
      atkPct: 0.18 + rank * 0.06,
      defPct: 0.14 + rank * 0.05,
      turns: 2 + Math.floor(rank / 3),
      sourceHeroId: unit.team === 'ally' ? unit.sourceHeroId : null,
    });
    if (unit.team === 'ally' && unit.sourceHeroId) {
      const baseXp = xpFromBuffCast() + rank * 2;
      addXpRecord(battle, unit.sourceHeroId, 'buffBaseXp', baseXp);
      const rec = battle.contributions[unit.sourceHeroId];
      if (rec) rec.magicContrib += baseXp;
      battle.events.push({
        type: 'xp_gain',
        unitId: unit.id,
        to: { q: unit.q, r: unit.r },
        text: `+${baseXp} XP`,
        color: '#f7cf66',
      });
    }
    battle.events.push({
      type: 'buff',
      casterId: unit.id,
      targetId: target.id,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      text: spell.name,
      color: '#8ab8f2',
    });
    battle.log.unshift(`${unit.name} накладывает «${spell.name}» на ${target.name}.`);
  } else if (sub === 'def_flat_buff' || sub === 'def_pct_buff') {
    const isFlat = sub === 'def_flat_buff';
    const isGlobal = Boolean(spell.isGlobalAllies || spell.target === 'all_allies');
    const areaRadius = Number(spell.areaRadius || 0);
    const recipients = isGlobal
      ? battle.units.filter((u) => u.alive && u.team === unit.team)
      : areaRadius > 0
        ? battle.units.filter((u) => u.alive && u.team === unit.team && getUnitHexDistance(target, u) <= areaRadius)
        : [target];

    const turns = Number(spell.turns || 3);
    const defFlatVal = isFlat ? Math.round((spell.defFlatPerLevel || 3) * rank) : 0;
    const defPctVal = isFlat ? 0 : (spell.defPctPerLevel || 0.05) * rank;
    const buffType = isFlat ? 'stone_skin' : 'shield_shell';
    const labelText = isFlat ? `+${defFlatVal} ЗАЩ` : `+${Math.round(defPctVal * 100)}% ЗАЩ`;
    const color = spell.color || (isFlat ? '#b8a282' : '#5ec8f2');

    for (const rUnit of recipients) {
      rUnit.buffs = rUnit.buffs.filter((b) => b.type !== buffType);
      rUnit.buffs.push({
        id: makeId('b'),
        type: buffType,
        label: spell.name,
        defFlat: defFlatVal,
        defPct: defPctVal,
        turns,
        sourceHeroId: unit.team === 'ally' ? unit.sourceHeroId : null,
      });
      battle.events.push({
        type: 'buff',
        casterId: unit.id,
        targetId: rUnit.id,
        from: { q: unit.q, r: unit.r },
        to: { q: rUnit.q, r: rUnit.r },
        text: labelText,
        color,
      });
    }

    if (unit.team === 'ally' && unit.sourceHeroId) {
      const baseXp = xpFromBuffCast() + rank * 2;
      addXpRecord(battle, unit.sourceHeroId, 'buffBaseXp', baseXp);
      const rec = battle.contributions[unit.sourceHeroId];
      if (rec) rec.magicContrib += baseXp;
      battle.events.push({
        type: 'xp_gain',
        unitId: unit.id,
        to: { q: unit.q, r: unit.r },
        text: `+${baseXp} XP`,
        color: '#f7cf66',
      });
    }
    const targetSummary = isGlobal
      ? `всех союзников (${recipients.length})`
      : recipients.length > 1
        ? `${target.name} и союзников рядом (${recipients.length})`
        : target.name;
    battle.log.unshift(`${unit.name} применяет «${spell.name}» на ${targetSummary} (${labelText}, ${turns} х.).`);
  } else if (sub === 'debuff') {
    target.debuffs = target.debuffs.filter((d) => d.type !== 'magic_hex');
    target.debuffs.push({
      id: makeId('d'),
      type: 'magic_hex',
      label: spell.name,
      defPct: Math.min(0.55, 0.18 + rank * 0.06),
      atkPct: Math.min(0.35, 0.1 + rank * 0.04),
      spdFlat: 1 + Math.floor(rank / 2),
      turns: 2 + Math.floor(rank / 3),
    });
    if (unit.team === 'ally' && unit.sourceHeroId) {
      const xp = xpFromDebuffCast() + rank * 2;
      const rec = battle.contributions[unit.sourceHeroId];
      if (rec) {
        rec.debuffsApplied += 1;
        rec.magicContrib += xp;
        rec.totalXp += xp;
      }
      battle.events.push({
        type: 'xp_gain',
        unitId: unit.id,
        to: { q: unit.q, r: unit.r },
        text: `+${xp} XP`,
        color: '#d8a0ff',
      });
    }
    battle.events.push({
      type: 'debuff',
      casterId: unit.id,
      targetId: target.id,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      text: spell.name,
      color: '#d295f7',
    });
    battle.log.unshift(`${unit.name} применяет «${spell.name}» на ${target.name}.`);
  }

  unit.magicCooldown = 0;
  battle.modeAction = 'move_attack';
  battle.activeSpellId = null;
  advanceToNextTurn(battle);
  return true;
}

export function performDefend(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return false;
  unit.defending = true;
  battle.log.unshift(`${unit.name} встал в оборону (+35% защиты).`);
  advanceToNextTurn(battle);
  return true;
}

export function performWait(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive || unit.hasWaited || unit.actedThisRound) return false;
  unit.hasWaited = true;
  if (!Array.isArray(battle.waitQueue)) battle.waitQueue = [];
  if (!battle.waitQueue.includes(unit.id)) {
    battle.waitQueue.push(unit.id);
  }
  battle.log.unshift(`${unit.name} откладывает ход до конца раунда.`);
  advanceToNextTurn(battle, false, true);
  return true;
}

export function performFlee(battle) {
  if (!battle || battle.finished) return false;
  if (battle.hotseat || battle.mode === 'pvp_hotseat' || battle.mode === 'pvp') return false;
  battle.winner = 'enemy';
  battle.finished = true;
  battle.fled = true;
  battle.events.push({
    type: 'text',
    text: 'Побег!',
    color: '#ef8a84',
  });
  battle.log.unshift('Отряд сбежал с поля боя. Все существа погибли, живые герои укрылись в лазарете.');
  return true;
}

export function performUseConsumable(battle, beltIndex, targetId = null) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive || unit.team !== 'ally' || !Array.isArray(unit.belt)) {
    return { ok: false, reason: 'Недоступно сейчас.' };
  }
  const item = unit.belt[beltIndex];
  if (!item || item.slot !== 'consumable') {
    return { ok: false, reason: 'Ячейка пояса пуста.' };
  }

  if (item.kind === 'heal_hp') {
    const missing = Math.max(0, unit.maxHp - unit.hp);
    const healed = Math.min(missing, item.power || 55);
    unit.hp = Math.min(unit.maxHp, unit.hp + healed);
    battle.events.push({
      type: 'heal',
      casterId: unit.id,
      targetId: unit.id,
      from: { q: unit.q, r: unit.r },
      to: { q: unit.q, r: unit.r },
      text: `+${healed} HP`,
      color: '#77e29a',
    });
    battle.log.unshift(`${unit.name} пьёт «${item.name}» (+${healed} HP).`);
  } else if (item.kind === 'restore_mp') {
    const gained = Math.min(Math.max(0, (unit.maxMp || 0) - (unit.mp || 0)), item.power || 32);
    unit.mp = Math.min(unit.maxMp || 0, (unit.mp || 0) + gained);
    battle.events.push({
      type: 'buff',
      casterId: unit.id,
      targetId: unit.id,
      from: { q: unit.q, r: unit.r },
      to: { q: unit.q, r: unit.r },
      text: `+${gained} MP`,
      color: '#7bc2ff',
    });
    battle.log.unshift(`${unit.name} пьёт «${item.name}» (+${gained} MP).`);
  } else if (item.kind === 'buff_atk' || item.kind === 'buff_def' || item.kind === 'buff_spd') {
    unit.buffs.push({
      id: makeId('b'),
      type: `csm_${item.kind}`,
      label: item.name,
      atkPct: item.kind === 'buff_atk' ? item.power || 0.28 : 0,
      defPct: item.kind === 'buff_def' ? item.power || 0.35 : 0,
      spdFlat: item.kind === 'buff_spd' ? item.power || 3 : 0,
      turns: item.turns || 3,
      sourceHeroId: null,
    });
    battle.events.push({
      type: 'buff',
      casterId: unit.id,
      targetId: unit.id,
      from: { q: unit.q, r: unit.r },
      to: { q: unit.q, r: unit.r },
      text: item.name,
      color: item.color || '#f2ca6b',
    });
    battle.log.unshift(`${unit.name} использует «${item.name}».`);
  } else if (item.kind === 'damage_enemy') {
    const target =
      (targetId ? getUnitById(battle, targetId) : null) ||
      battle.units.find((u) => u.alive && u.team !== unit.team);
    if (!target || !target.alive || target.team === unit.team) {
      return { ok: false, reason: 'Выберите врага.' };
    }
    const rawDmg = Math.max(12, Math.round((item.power || 34) + (unit.mag || 0) * 1.1));
    target.hp = Math.max(0, target.hp - rawDmg);
    if (target.hp <= 0) target.alive = false;
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      color: '#ff8a4d',
    });
    battle.events.push({
      type: 'ranged_hit',
      targetId: target.id,
      targetDead: !target.alive,
      to: { q: target.q, r: target.r },
      text: `-${rawDmg}`,
      color: '#ffae66',
    });
    if (unit.sourceHeroId && battle.contributions[unit.sourceHeroId]) {
      const rec = battle.contributions[unit.sourceHeroId];
      rec.damageDealt += rawDmg;
      if (!target.alive) rec.kills += 1;
      rec.totalXp += xpFromDamageDealt(rawDmg);
    }
    battle.log.unshift(`${unit.name} использует «${item.name}» по ${target.name} → ${rawDmg} урона!`);
  } else {
    return { ok: false, reason: 'Неизвестный расходник.' };
  }

  unit.belt[beltIndex] = null;
  battle.modeAction = 'move_attack';
  battle.activeConsumableIdx = null;
  checkBattleEnd(battle);
  return { ok: true, item };
}

export function performSkill(battle, targetId, forcedSkillId = null) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || unit.cooldown > 0) return false;

  const valid = getValidSkillTargets(battle, unit, forcedSkillId);
  if (!valid.some((v) => v.id === target.id)) return false;

  if (unit.unitKind === 'hero') {
    const skill = resolveCombatSkill(battle, unit, forcedSkillId);
    if (!skill) return false;
    const mpCost = skill.mpCost || 0;
    if ((unit.maxMp || 0) > 0 && mpCost > 0) {
      if ((unit.mp || 0) < mpCost) {
        battle.log.unshift(`${unit.name}: недостаточно MP (${unit.mp}/${mpCost}).`);
        return false;
      }
      unit.mp = Math.max(0, unit.mp - mpCost);
    }

    if (skill.id === 'taunt_strike') {
      const rank = Math.max(1, skill.rank || 1);
      performStrike(battle, unit, target, 1.4 + (rank - 1) * 0.12, skill.name);
      triggerCounterAttackIfEligible(battle, unit, target);
      unit.buffs = unit.buffs.filter((b) => b.type !== 'taunt');
      unit.buffs.push({
        id: makeId('b'),
        type: 'taunt',
        label: 'Провокация',
        defPct: 0.3,
        taunt: true,
        turns: 2,
        sourceHeroId: null,
      });
      unit.cooldown = COMBAT_SKILL_CATALOG.taunt_strike.cooldown;
      battle.events.push({
        type: 'buff',
        casterId: unit.id,
        isDefend: true,
        from: { q: unit.q, r: unit.r },
        to: { q: unit.q, r: unit.r },
        text: 'Провокация',
        color: '#f7d26a',
      });
      battle.log.unshift(`${unit.name} провоцирует врагов (+30% брони).`);
    } else if (skill.id === 'aimed_shot') {
      if (getUnitHexDistance(unit, target) <= 1 && !canUnitShootAdjacent(unit)) return false;
      const rank = Math.max(1, skill.rank || 1);
      battle.events.push({
        type: 'projectile',
        casterId: unit.id,
        arrow: true,
        isSkill: true,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        color: '#ffe078',
      });
      performStrike(battle, unit, target, 1.55 + (rank - 1) * 0.15, skill.name, {
        isRanged: true,
        eventType: 'ranged_hit',
        color: '#ffe378',
        armorPen: 0.35,
      });
      unit.cooldown = COMBAT_SKILL_CATALOG.aimed_shot.cooldown;
    }
    battle.activeCombatSkillId = null;
  } else if (unit.unitKind === 'support') {
    const tpl = getCreatureTemplate(unit.supportTypeId);
    if (!tpl || !tpl.skillType || tpl.skillType === 'passive_aura') return false;
    if (tpl.skillType === 'ranged_volley') {
      if (getUnitHexDistance(unit, target) <= 1 && !canUnitShootAdjacent(unit)) return false;
      battle.events.push({
        type: 'projectile',
        casterId: unit.id,
        arrow: true,
        isSkill: true,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        color: '#ffe078',
      });
      performStrike(battle, unit, target, 1.35, tpl.skillName || 'Залп стрел', {
        isRanged: true,
        eventType: 'ranged_hit',
        color: '#ffe378',
      });
    } else if (tpl.skillType === 'power_strike') {
      performStrike(battle, unit, target, tpl.skillMult || 1.3, tpl.skillName || 'Мощный удар', {
        isRanged: false,
        eventType: 'attack',
        color: '#f2ca6b',
      });
      triggerCounterAttackIfEligible(battle, unit, target);
    } else if (tpl.skillType === 'heal_ally') {
      const stackScale = Math.max(1, getAliveStackCount(unit));
      const baseHeal = Math.round((tpl.mag || tpl.atk || 10) * (tpl.healMult || 2.0) * Math.sqrt(stackScale));
      const missing = Math.max(0, target.maxHp - target.hp);
      const healed = Math.min(missing, baseHeal);
      target.hp = Math.min(target.maxHp, target.hp + healed);
      if ((tpl.buffAtkPct || 0) > 0 || (tpl.buffDefPct || 0) > 0) {
        target.buffs = target.buffs.filter((b) => b.type !== `sup_${tpl.id}`);
        target.buffs.push({
          id: makeId('b'),
          type: `sup_${tpl.id}`,
          label: tpl.skillName,
          atkPct: tpl.buffAtkPct || 0,
          defPct: tpl.buffDefPct || 0,
          spdFlat: 0,
          turns: tpl.buffTurns || 2,
          sourceHeroId: null,
        });
      }
      battle.events.push({
        type: 'heal',
        casterId: unit.id,
        targetId: target.id,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        text: healed > 0 ? `+${healed} HP` : tpl.skillName,
        color: '#77e29a',
      });
      battle.log.unshift(`${unit.name} применяет «${tpl.skillName}» на ${target.name}${healed > 0 ? ` (+${healed} HP)` : ''}.`);
    } else if (tpl.skillType === 'debuff_enemy') {
      target.debuffs = target.debuffs.filter((d) => d.type !== 'hex_weaken');
      target.debuffs.push({
        id: makeId('d'),
        type: 'hex_weaken',
        label: 'Упадок',
        defPct: tpl.debuffDefPct || 0.25,
        spdFlat: tpl.debuffSpdFlat || 2,
        turns: tpl.debuffTurns || 2,
      });
      battle.events.push({
        type: 'debuff',
        casterId: unit.id,
        targetId: target.id,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        text: '-ЗАЩ / -СКР',
        color: '#d295f7',
      });
      battle.log.unshift(`${unit.name} ослабляет ${target.name}.`);
    } else {
      target.buffs = target.buffs.filter((b) => b.type !== `sup_${tpl.id}`);
      target.buffs.push({
        id: makeId('b'),
        type: `sup_${tpl.id}`,
        label: tpl.skillName,
        atkPct: tpl.buffAtkPct || 0,
        defPct: tpl.buffDefPct || 0,
        spdFlat: tpl.buffSpdFlat || 0,
        turns: tpl.buffTurns || 2,
        sourceHeroId: null,
      });
      battle.events.push({
        type: 'buff',
        casterId: unit.id,
        targetId: target.id,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        text: tpl.skillName,
        color: '#f2ca6b',
      });
      battle.log.unshift(`${unit.name} применяет «${tpl.skillName}» на ${target.name}.`);
    }
    unit.cooldown = unit.skillCooldown;
  }

  advanceToNextTurn(battle);
  return true;
}

export function runEnemyAiTurn(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive || unit.team !== 'enemy') return false;

  const allies = battle.units.filter((u) => u.alive && u.team === 'ally');
  if (allies.length === 0) {
    checkBattleEnd(battle);
    return false;
  }

  if (unit.unitKind === 'hero') {
    const spells = getHeroUnlockedSpells(unit);
    if (spells.some((s) => s.id === 'healing_light')) {
      const targets = getValidMagicTargets(battle, unit, 'healing_light');
      const injured = targets
        .filter((t) => t.team === unit.team && Number(t.resists?.light || 0) > 100 && t.hp < t.maxHp * 0.85)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (injured) return performMagicCast(battle, injured.id, 'healing_light');
      const lightWeakEnemy = targets
        .filter((t) => t.team !== unit.team && Number(t.resists?.light || 0) < 100)
        .sort((a, b) => a.hp - b.hp)[0];
      if (lightWeakEnemy) return performMagicCast(battle, lightWeakEnemy.id, 'healing_light');
    }
    if (spells.some((s) => s.id === 'banner_power')) {
      const unbuffed = getValidMagicTargets(battle, unit, 'banner_power').find(
        (t) => !t.buffs.some((b) => b.type === 'banner_power')
      );
      if (unbuffed) return performMagicCast(battle, unbuffed.id, 'banner_power');
    }
    const skills = getHeroUnlockedCombatSkills(unit);
    if (unit.cooldown === 0 && skills.some((s) => s.id === 'aimed_shot')) {
      const skillTargets = getValidSkillTargets(battle, unit, 'aimed_shot').sort((a, b) => a.hp - b.hp);
      if (skillTargets.length > 0) return performSkill(battle, skillTargets[0].id, 'aimed_shot');
    }
  }

  const taunters = allies.filter((a) => a.buffs.some((b) => b.taunt));
  const pool = taunters.length > 0 ? taunters : allies;

  const canEnter = (unit.width || 1) >= 2 ? (cq, cr) => canUnitStandAt(unit, cq, cr, getBlockedHexSet(battle, unit.id)) : null;
  const attackable = pool.filter((a) =>
    unit.range > 1
      ? getUnitHexDistance(unit, a) <= unit.range
      : getUnitHexDistance(unit, a) <= 1 || getValidMeleeApproachHexes(battle, unit, a).length > 0
  );
  if (attackable.length > 0) {
    const target = attackable.sort((a, b) => a.hp - b.hp)[0];
    if (unit.unitKind === 'hero' && unit.cooldown === 0) {
      const skills = getHeroUnlockedCombatSkills(unit);
      if (skills.some((s) => s.id === 'taunt_strike') && getUnitHexDistance(unit, target) <= 1) {
        if (performSkill(battle, target.id, 'taunt_strike')) return true;
      }
      if (skills.some((s) => s.id === 'aimed_shot')) {
        if (performSkill(battle, target.id, 'aimed_shot')) return true;
      }
    }
    if (performBasicAttack(battle, target.id)) return true;
  }

  const closest = pool.sort((a, b) => getUnitHexDistance(unit, a) - getUnitHexDistance(unit, b))[0];
  const blocked = getBlockedHexSet(battle, unit.id);
  let step = null;
  let stepTarget = closest;
  const flying = isUnitFlying(unit);
  for (const cand of [closest, ...pool.filter((p) => p.id !== closest.id)]) {
    const distFn = (unit.width || 1) >= 2
      ? (q, r) => getUnitHexDistance({ ...unit, q, r }, cand)
      : (q, r) => getUnitHexDistance({ q, r }, cand);
    let s = null;
    if (flying) {
      const reachable = getFlyingReachableHexes(unit, unit.moveRange, blocked, canEnter);
      let bestDist = distFn(unit.q, unit.r);
      for (const [k] of reachable.entries()) {
        const [rq, rr] = k.split(',').map(Number);
        const d = distFn(rq, rr);
        if (d < bestDist) {
          bestDist = d;
          s = { q: rq, r: rr };
        }
      }
    } else {
      s = findHexStepToward(unit, cand, blocked, unit.moveRange, canEnter, distFn);
    }
    if (s) {
      step = s;
      stepTarget = cand;
      break;
    }
  }

  if (step) {
    const from = { q: unit.q, r: unit.r };
    const path = flying
      ? [from, { q: step.q, r: step.r }]
      : findHexPath(from, { q: step.q, r: step.r }, blocked, unit.moveRange + 4, canEnter);
    unit.q = step.q;
    unit.r = step.r;
    battle.events.push({ type: 'move', from, to: { q: step.q, r: step.r }, path, unitId: unit.id, flying, moveType: flying ? 'fly' : 'walk' });
    applySiegeMoatDamageIfNeeded(battle, unit, path, flying);
    if (!unit.alive) {
      checkBattleEnd(battle);
      advanceToNextTurn(battle);
      return true;
    }

    if (getUnitHexDistance(unit, stepTarget) <= unit.range) {
      if (unit.range > 1 && canUnitUseRanged(unit)) {
        const wt = unit.mainHand?.weaponType || null;
        const isArrow = unit.attackMode === 'ranged' || wt === 'bow';
        const isMagic = !isArrow && (unit.attackMode === 'magic' || isMagicWeapon(wt));
        const baseMult = isMagic ? 1.15 : 1.0;
        battle.events.push({
          type: 'projectile',
          casterId: unit.id,
          arrow: isArrow,
          isCast: !isArrow,
          weaponType: wt,
          from: { q: unit.q, r: unit.r },
          to: { q: stepTarget.q, r: stepTarget.r },
          color: isArrow ? '#f2d9a0' : isMagic ? '#7ec4ff' : '#b77af7',
        });
        executeAttackWithSpeed(battle, unit, stepTarget, baseMult, isArrow ? 'выстрел' : 'сгусток магии', {
          isRanged: true,
          useMagic: isMagic,
          eventType: 'ranged_hit',
          color: isArrow ? '#fff3cf' : isMagic ? '#a8d8ff' : '#e2b8ff',
        });
        if (isMagic) {
          triggerExplosiveMagicBlast(battle, unit, stepTarget, { isRanged: true, useMagic: true, baseMult });
        }
      } else {
        executeAttackWithSpeed(battle, unit, stepTarget, 1.0, 'атака');
      }
    } else {
      battle.log.unshift(`${unit.name} сближается.`);
    }
    advanceToNextTurn(battle);
    return true;
  }

  // Если осаждающий ИИ не может пройти из-за целых ворот/стен — бьёт по воротам или ближайшей стене
  if (battle.siege && unit.team !== battle.siege.defenderTeam) {
    const wallTargets = getValidSiegeWallTargets(battle, unit, unit.range > 1 ? 'ranged' : 'melee');
    if (wallTargets.length > 0) {
      wallTargets.sort((a, b) => {
        if (a.isGate !== b.isGate) return a.isGate ? -1 : 1;
        return getUnitHexDistance(unit, a) - getUnitHexDistance(unit, b);
      });
      if (performAttackSiegeWall(battle, wallTargets[0].id)) return true;
    }
  }

  return performDefend(battle);
}

export function buildBattleSummary(battle, targetHeroes, targetSupports = null) {
  const victory = battle.winner === 'ally';
  const fled = Boolean(battle.fled);
  const isHotseat = Boolean(battle.hotseat || battle.mode === 'pvp_hotseat');
  const isPvp = battle.mode === 'pvp' || battle.mode === 'pvp_hotseat';
  const rows = [];
  const supportLosses = [];
  const fallenHeroes = [];
  const fledHeroes = [];

  if (Array.isArray(targetSupports)) {
    if (fled && !isHotseat && !isPvp) {
      // При побеге с поля боя все существа отряда погибают
      for (let i = targetSupports.length - 1; i >= 0; i--) {
        const sup = targetSupports[i];
        if (!sup) continue;
        const bUnit = battle.units.find(
          (u) => u.team === 'ally' && u.unitKind === 'support' && (u.sourceSupportId === sup.id || u.supportTypeId === sup.typeId)
        );
        const before = Math.max(1, Math.floor(Number(sup.count || bUnit?.initialStackCount || 1)));
        supportLosses.push({
          typeId: sup.typeId,
          name: bUnit?.name || sup.name || getCreatureTemplate(sup.typeId)?.name || sup.typeId,
          before,
          after: 0,
          lost: before,
        });
        targetSupports.splice(i, 1);
      }
      supportLosses.reverse();
    } else {
      const allySupportUnits = battle.units.filter((u) => u.team === 'ally' && u.unitKind === 'support');
      const matchedIds = new Set();
      for (let i = targetSupports.length - 1; i >= 0; i--) {
        const sup = targetSupports[i];
        if (!sup) continue;
        const bUnit =
          allySupportUnits.find((u) => u.sourceSupportId && u.sourceSupportId === sup.id && !matchedIds.has(u.id)) ||
          allySupportUnits.find((u) => !u.sourceSupportId && u.supportTypeId === sup.typeId && !matchedIds.has(u.id));
        if (!bUnit) continue;
        matchedIds.add(bUnit.id);
        const before = Math.max(1, Math.floor(Number(sup.count || bUnit.initialStackCount || 1)));
        const after = Math.min(before, getAliveStackCount(bUnit));
        const lost = Math.max(0, before - after);
        if (lost > 0) {
          supportLosses.push({
            typeId: sup.typeId,
            name: bUnit.name || sup.name || sup.typeId,
            before,
            after,
            lost,
          });
        }
        if (after <= 0) {
          targetSupports.splice(i, 1);
        } else {
          sup.count = after;
        }
      }
      supportLosses.reverse();
    }
  }

  for (const h of targetHeroes) {
    const rec = battle.contributions[h.id];
    const unit = battle.units.find((u) => u.sourceHeroId === h.id);
    const heroDied = Boolean(unit && !unit.alive);

    if (unit) {
      if (Array.isArray(unit.belt)) {
        h.belt = clone(unit.belt);
      }
      if (Array.isArray(unit.quickSpells)) {
        h.quickSpells = clone(unit.quickSpells);
      }

      if (heroDied && !isHotseat && !isPvp) {
        // Погибшие герои не воскресают автоматически после боя — отправляются в список павших (лазарет)
        h.currentHp = 0;
        h.currentHpRatio = 0;
        h.currentMp = 0;
        fallenHeroes.push({
          id: h.id,
          name: h.name,
          role: h.role,
          level: h.level,
          status: 'dead',
          hero: h,
        });
      } else if (fled && !isHotseat && !isPvp) {
        const remainHp = Math.max(1, Math.round(unit.hp));
        h.currentHp = Math.min(Math.max(1, unit.maxHp), remainHp);
        h.currentHpRatio = h.currentHp / Math.max(1, unit.maxHp);
        h.currentMp = Math.max(0, Math.min(Math.max(0, unit.maxMp || 0), Math.round(unit.mp || 0)));
        fledHeroes.push({
          id: h.id,
          name: h.name,
          role: h.role,
          level: h.level,
          status: 'fled',
          hero: h,
        });
      } else {
        // ХП и МП героя не восстанавливаются сами по себе после боя (на существ не распространяется)
        const remainHp = unit.alive ? Math.max(1, Math.round(unit.hp)) : 1;
        h.currentHp = Math.min(Math.max(1, unit.maxHp), remainHp);
        h.currentHpRatio = h.currentHp / Math.max(1, unit.maxHp);
        h.currentMp = Math.max(0, Math.min(Math.max(0, unit.maxMp || 0), Math.round(unit.mp || 0)));
      }
    }

    if (!rec) continue;
    const totalXp = fled ? 0 : Math.round(victory ? rec.totalXp + 18 : rec.totalXp * 0.65);
    const { levelsGained, newLevel } = victory && !heroDied
      ? applyHeroXp(h, totalXp)
      : { levelsGained: 0, newLevel: h.level };

    rows.push({
      ...rec,
      totalXp,
      levelsGained,
      levelAfter: newLevel,
      xpPctAfter: calcXpPercent(h.xp, xpToNextLevelBigInt(newLevel)),
    });
  }

  const droppedItems = [];
  // Предметы выпадают ТОЛЬКО в дуэлях с соперниками на карте вылазки (не в турнире PvP, не за бродячих монстров и не за захват замка)
  const canDropItems = battle.mode === 'raid_duel';
  if (victory && !fled && canDropItems) {
    const count = 1 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      droppedItems.push({
        item: generateItem(battle.lootLevel, null),
        decision: null,
      });
    }
  }

  let necromancyRaised = null;
  if (!isHotseat && victory && !fled && Array.isArray(targetSupports) && battle.mode !== 'pvp') {
    const livingHeroes = targetHeroes.filter((h) => !fallenHeroes.some((fh) => fh.id === h.id));
    const necroPlan = resolveSquadNecromancyAllocations(livingHeroes);
    if (necroPlan.totalPct > 0 && necroPlan.allocations.length > 0) {
      let slain = 0;
      for (const u of battle.units) {
        if (u.team !== 'enemy' || u.unitKind === 'hero' || u.isSummoned) continue;
        const ct = u.creatureType || getCreatureTypeMeta(u).id;
        if (ct === 'undead' || ct === 'dark' || u.faction === 'undead') continue;
        const before = Math.max(1, Math.floor(Number(u.initialStackCount || 1)));
        const after = getAliveStackCount(u);
        slain += Math.max(0, before - after);
      }
      if (slain > 0) {
        let remainingSlain = slain;
        const entries = [];
        let totalCount = 0;
        for (const alloc of necroPlan.allocations) {
          if (remainingSlain <= 0) break;
          const want = Math.ceil(slain * (alloc.pct / 100));
          const raisedCount = Math.min(remainingSlain, Math.max(0, want));
          if (raisedCount <= 0) continue;
          remainingSlain -= raisedCount;
          totalCount += raisedCount;
          const tpl = getCreatureTemplate(alloc.unitTypeId);
          const unitName = tpl?.name || alloc.unitTypeId;
          const existing = targetSupports.find((s) => s && s.typeId === alloc.unitTypeId);
          const ownerIds = Array.isArray(alloc.ownerHeroIds) ? alloc.ownerHeroIds.filter(Boolean) : [];
          const perOwnerAdd = ownerIds.length > 0 ? raisedCount / ownerIds.length : 0;
          if (existing) {
            existing.count = Math.max(1, Math.floor(Number(existing.count || 0))) + raisedCount;
            if (ownerIds.length > 0) {
              const mergedOwners = { ...(existing.necroOwners || {}) };
              for (const hid of ownerIds) mergedOwners[hid] = (mergedOwners[hid] || 0) + perOwnerAdd;
              existing.necroOwners = mergedOwners;
            }
          } else {
            const necroOwners = ownerIds.length > 0 ? {} : null;
            if (necroOwners) {
              for (const hid of ownerIds) necroOwners[hid] = perOwnerAdd;
            }
            targetSupports.push({
              id: makeId('sup'),
              typeId: alloc.unitTypeId,
              name: unitName,
              count: raisedCount,
              necroOwners,
            });
          }
          entries.push({
            id: alloc.id,
            rank: alloc.rank,
            unitTypeId: alloc.unitTypeId,
            name: unitName,
            count: raisedCount,
            pct: alloc.pct,
          });
        }
        if (entries.length > 0) {
          const primary = entries[0];
          necromancyRaised = {
            unitTypeId: primary.unitTypeId,
            name: primary.name,
            count: totalCount,
            slain,
            pct: necroPlan.totalPct,
            capped: necroPlan.capped,
            entries,
          };
        }
      }
    }
  }

  const title = isHotseat
    ? `${victory ? 'Победа Игрока 1' : 'Победа Игрока 2'}: ${battle.title}`
    : fled
      ? `Побег с поля боя: ${battle.title}`
      : victory
        ? `Победа: ${battle.title}`
        : `Поражение: ${battle.title}`;

  return {
    type: battle.mode === 'pvp' || battle.mode === 'pvp_hotseat' ? 'pvp' : 'battle',
    hotseat: isHotseat,
    winnerTeam: battle.winner,
    title,
    victory,
    fled,
    mode: battle.mode,
    rounds: battle.round,
    goldReward: isHotseat || fled ? 0 : victory ? battle.goldReward : 0,
    rows: isHotseat ? [] : rows,
    supportLosses: isHotseat ? [] : supportLosses,
    fallenHeroes: isHotseat ? [] : fallenHeroes,
    fledHeroes: isHotseat ? [] : fledHeroes,
    necromancyRaised: isHotseat ? null : necromancyRaised,
    droppedItems: isHotseat ? [] : droppedItems,
    mapTilePos: battle.mapTilePos,
    rival: battle.rival,
  };
}
