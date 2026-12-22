import {
  ENEMY_TEMPLATES,
  HEX_COLS,
  HEX_ROWS,
  MAX_EXPEDITION_UNITS,
  ROLES,
  SUPPORT_UNIT_TYPES,
} from './constants.js';
import {
  applyHeroXp,
  calcDamage,
  calcHealAmount,
  getHeroTotalStats,
  xpFromBuffCast,
  xpFromBuffShare,
  xpFromDamageAbsorbed,
  xpFromDamageDealt,
  xpFromDebuffCast,
  xpFromHeal,
} from './formulas.js';
import { findHexStepToward, getReachableHexes, hexDistance, hexKey } from './hex.js';
import { generateItem } from './items.js';
import {
  getAuraRadius,
  getMagicCooldown,
  getMeleeDebuffSpec,
  getRangedAffectedHexes,
  getRangedDamageMult,
  normalizeHeroPerks,
} from '../perks.js';
import {
  getHeroVisualStatBonus,
  getHeroWeaponAttackMode,
  hasDualWieldAttack,
  normalizeHeroVisualEquipment,
} from '../state.js';
import { clone, makeId } from './rng.js';

function createHeroUnit(hero, team, q, r, castleAtkPct = 0, castleDefPct = 0) {
  normalizeHeroPerks(hero);
  normalizeHeroVisualEquipment(hero);
  const role = ROLES[hero.role] || ROLES.warrior;
  const stats = getHeroTotalStats(hero);
  const maxHp = stats.hp;
  const startHp = Math.max(1, Math.round(maxHp * (hero.currentHpRatio ?? 1)));
  const attackMode = getHeroWeaponAttackMode(hero);
  const visBonus = getHeroVisualStatBonus(hero);
  const weaponRange =
    attackMode === 'ranged'
      ? Math.max(role.range || 1, 7)
      : attackMode === 'magic'
        ? Math.max(role.range || 1, 5)
        : 1;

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
    level: hero.level,
    perks: clone(hero.perks),
    mainHand: clone(hero.mainHand),
    offHand: clone(hero.offHand),
    armor: clone(hero.armor),
    helmet: clone(hero.helmet),
    mount: clone(hero.mount),
    attackMode,
    q,
    r,
    hp: startHp,
    maxHp,
    atk: Math.round(stats.atk * (1 + castleAtkPct)),
    def: Math.round(stats.def * (1 + castleDefPct)),
    mag: stats.mag,
    spd: stats.spd,
    healBonus: stats.healBonus,
    range: weaponRange,
    skillRange: role.skillRange || weaponRange || 1,
    rangedRange: 8,
    moveRange: (role.moveRange || 5) + (visBonus.moveRange || 0),
    skillName: role.skillName,
    skillDesc: role.skillDesc,
    skillCooldown: role.skillCooldown || 1,
    cooldown: 0,
    magicCooldown: 0,
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
  };
}

function createSupportUnit(sup, q, r) {
  const tpl = SUPPORT_UNIT_TYPES[sup.typeId];
  const specMult = 1 + (sup.specRank || 0) * 0.1;
  return {
    id: makeId('u'),
    sourceHeroId: null,
    supportTypeId: tpl.id,
    specRank: sup.specRank || 0,
    name: tpl.name,
    short: tpl.name.slice(0, 3).toUpperCase(),
    role: 'support',
    roleName: 'Поддержка',
    unitKind: 'support',
    team: 'ally',
    color: tpl.color,
    level: 1 + (sup.specRank || 0),
    perks: null,
    q,
    r,
    hp: Math.round(tpl.hp * specMult),
    maxHp: Math.round(tpl.hp * specMult),
    atk: Math.round(tpl.atk * specMult),
    def: Math.round(tpl.def * specMult),
    mag: 8,
    spd: tpl.spd,
    healBonus: 0,
    range: 1,
    skillRange: 7,
    moveRange: tpl.moveRange,
    skillType: tpl.skillType,
    skillName: tpl.skillName,
    skillDesc: tpl.skillDesc,
    skillCooldown: 1,
    cooldown: 0,
    magicCooldown: 0,
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
  };
}

function createEnemyUnit(tplId, scale, q, r, index = 0) {
  const tpl = ENEMY_TEMPLATES[tplId] || ENEMY_TEMPLATES.goblin;
  const maxHp = Math.round(tpl.hp * scale);
  return {
    id: makeId('e'),
    sourceHeroId: null,
    enemyTypeId: tpl.id,
    name: tpl.name,
    short: tpl.short,
    role: 'enemy',
    roleName: 'Враг',
    unitKind: 'enemy',
    team: 'enemy',
    color: tpl.color,
    level: Math.max(1, Math.round(scale * 1.4)),
    perks: null,
    q,
    r,
    hp: maxHp,
    maxHp,
    atk: Math.round(tpl.atk * scale),
    def: Math.round(tpl.def * scale),
    mag: Math.round((tpl.mag || 0) * scale),
    spd: tpl.spd,
    healBonus: 0,
    range: tpl.range || 1,
    skillRange: tpl.range || 1,
    moveRange: tpl.moveRange || 3,
    skillName: null,
    skillDesc: null,
    cooldown: 0,
    magicCooldown: 0,
    buffs: [],
    debuffs: [],
    defending: false,
    alive: true,
    actedThisRound: false,
  };
}

/**
 * Рассчитывает итоговые боевые характеристики бойца с учётом бафов, дебафов,
 * обороны и пассивных аур (радиус 1–2 гекса) от героев на поле боя.
 */
export function getEffectiveStats(unit, battle = null) {
  let atkMult = 1;
  let defMult = 1;
  let spdDelta = 0;

  for (const b of unit.buffs) {
    atkMult += b.atkPct || 0;
    defMult += b.defPct || 0;
    spdDelta += b.spdFlat || 0;
  }
  for (const d of unit.debuffs) {
    atkMult -= d.atkPct || 0;
    defMult -= d.defPct || 0;
    spdDelta -= d.spdFlat || 0;
  }

  // Пассивные ауры от героев на арене
  if (battle) {
    for (const source of battle.units) {
      if (!source.alive || !source.perks?.aura || source.perks.aura.rank <= 0) continue;
      const aura = source.perks.aura;
      const rad = getAuraRadius(aura);
      if (hexDistance(source, unit) > rad) continue;
      if (aura.mode === 'buff' && source.team === unit.team) {
        atkMult += 0.08 + aura.rank * 0.05;
        defMult += 0.08 + aura.rank * 0.04;
      } else if (aura.mode === 'debuff' && source.team !== unit.team) {
        defMult -= Math.min(0.45, 0.1 + aura.rank * 0.05);
        atkMult -= Math.min(0.35, 0.06 + aura.rank * 0.04);
      }
    }
  }

  if (unit.defending) defMult += 0.35;

  return {
    atk: Math.max(2, Math.round(unit.atk * Math.max(0.35, atkMult))),
    def: Math.max(0, Math.round(unit.def * Math.max(0.2, defMult))),
    mag: unit.mag,
    spd: Math.max(2, unit.spd + spdDelta),
    healBonus: unit.healBonus || 0,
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

export function createBattleState(config) {
  const units = [];
  const occupied = new Set();

  const pickSpawnHex = (prefCols, prefRows, fallbackCols) => {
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
        const k = hexKey(q, r);
        if (!occupied.has(k)) {
          occupied.add(k);
          return { q, r };
        }
      }
    }
    for (const q of fallbackCols) {
      for (const r of allRows) {
        const k = hexKey(q, r);
        if (!occupied.has(k)) {
          occupied.add(k);
          return { q, r };
        }
      }
    }
    return { q: fallbackCols[0] ?? 0, r: 0 };
  };

  const allyHeroRows = [5, 3, 7, 1, 9, 2, 8, 4, 6, 0, 10];
  const heroUnits = config.playerHeroes.slice(0, MAX_EXPEDITION_UNITS).map((h, i) => {
    const preferredCols = h.role === 'warrior' ? [1, 2, 0] : [0, 1, 2];
    const rowOrder = [allyHeroRows[i % allyHeroRows.length], ...allyHeroRows];
    const pos = pickSpawnHex(preferredCols, rowOrder, [0, 1, 2]);
    return createHeroUnit(h, 'ally', pos.q, pos.r, config.castleAtkPct || 0, config.castleDefPct || 0);
  });
  units.push(...heroUnits);

  const supportRows = [0, 10, 2, 8, 4, 6, 5, 3, 7, 1, 9];
  const maxSup = Math.max(0, MAX_EXPEDITION_UNITS - heroUnits.length);
  (config.supportUnits || []).slice(0, maxSup).forEach((s, i) => {
    const rowOrder = [supportRows[i % supportRows.length], ...supportRows];
    const pos = pickSpawnHex([0, 1, 2], rowOrder, [0, 1, 2]);
    units.push(createSupportUnit(s, pos.q, pos.r));
  });

  if (config.mode === 'pvp' && config.rival) {
    const enemyRows = [5, 3, 7, 1, 9, 2, 8, 4, 6, 0, 10];
    config.rival.heroes.slice(0, MAX_EXPEDITION_UNITS).forEach((h, i) => {
      const preferredCols =
        h.role === 'warrior'
          ? [HEX_COLS - 2, HEX_COLS - 3, HEX_COLS - 1]
          : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3];
      const rowOrder = [enemyRows[i % enemyRows.length], ...enemyRows];
      const pos = pickSpawnHex(preferredCols, rowOrder, [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3]);
      units.push(createHeroUnit(h, 'enemy', pos.q, pos.r, 0, 0));
    });
  } else if (config.enemyGroup) {
    const rows = [5, 3, 7, 1, 9, 2, 8, 4, 6, 0, 10];
    config.enemyGroup.units.forEach((tplId, i) => {
      const isRanged = tplId === 'cultist';
      const preferredCols = isRanged
        ? [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3]
        : i % 2 === 0
          ? [HEX_COLS - 2, HEX_COLS - 1, HEX_COLS - 3]
          : [HEX_COLS - 1, HEX_COLS - 2, HEX_COLS - 3];
      const rowOrder = [rows[i % rows.length], ...rows];
      const pos = pickSpawnHex(preferredCols, rowOrder, [HEX_COLS - 2, HEX_COLS - 1, HEX_COLS - 3]);
      units.push(createEnemyUnit(tplId, config.enemyGroup.scale || 1, pos.q, pos.r, i));
    });
  }

  const battle = {
    id: makeId('btl'),
    mode: config.mode,
    title: config.title || 'Тактический бой',
    round: 1,
    units,
    queue: [],
    activeUnitId: null,
    modeAction: 'move_attack', // 'move_attack' | 'skill' | 'ranged' | 'magic'
    selectedHex: null,
    hoverHex: null,
    finished: false,
    winner: null,
    contributions: initContribution(heroUnits),
    sourceHeroesSnapshot: clone(config.playerHeroes),
    castleRegenPct: config.castleRegenPct || 0,
    lootLevel: config.lootLevel || 1,
    goldReward: config.goldReward || 0,
    rival: config.rival || null,
    mapTilePos: config.mapTilePos || null,
    log: [`Начался бой: ${config.title || 'Сражение'}.`],
    events: [],
  };

  rebuildTurnQueue(battle);
  advanceToNextTurn(battle, true);
  return battle;
}

export function getUnitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function getUnitAt(battle, q, r) {
  return battle.units.find((u) => u.alive && u.q === q && u.r === r) || null;
}

export function getActiveUnit(battle) {
  return getUnitById(battle, battle.activeUnitId);
}

export function getBlockedHexSet(battle, excludeUnitId = null) {
  const set = new Set();
  for (const u of battle.units) {
    if (!u.alive || u.id === excludeUnitId) continue;
    set.add(hexKey(u.q, u.r));
  }
  return set;
}

export function rebuildTurnQueue(battle) {
  const alive = battle.units.filter((u) => u.alive && !u.actedThisRound);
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

/**
 * Применяет тик аур стихийного/физического урона (и учёт ослаблений ауры) в начале хода бойца.
 */
function applyAuraTicksOnTurnStart(battle, unit) {
  for (const source of battle.units) {
    if (!source.alive || source.team === unit.team) continue;
    const aura = source.perks?.aura;
    if (!aura || aura.rank <= 0) continue;
    const rad = getAuraRadius(aura);
    if (hexDistance(source, unit) > rad) continue;

    if (aura.mode === 'debuff' && source.team === 'ally' && source.sourceHeroId) {
      const rec = battle.contributions[source.sourceHeroId];
      if (rec) {
        rec.debuffsApplied += 1;
        rec.totalXp += 5;
      }
    } else if (aura.mode === 'damage') {
      const baseDmg = Math.max(4, Math.round(6 + aura.rank * 4 + source.mag * 0.25));
      const el = aura.element || 'fire';
      const elColor = el === 'fire' ? '#ff944d' : el === 'ice' ? '#7cd0ff' : '#d8dee3';
      const elName = el === 'fire' ? 'Огненная аура' : el === 'ice' ? 'Ледяная аура' : 'Аура шипов';

      unit.hp = Math.max(0, unit.hp - baseDmg);
      if (unit.hp <= 0) unit.alive = false;

      if (source.team === 'ally' && source.sourceHeroId) {
        const rec = battle.contributions[source.sourceHeroId];
        if (rec) {
          rec.auraDamage += baseDmg;
          rec.damageDealt += baseDmg;
          if (!unit.alive) rec.kills += 1;
        }
        const xp = xpFromDamageDealt(baseDmg);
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
        text: `-${baseDmg}`,
        color: elColor,
      });
      battle.log.unshift(`${elName} (${source.name}): ${baseDmg} урона по ${unit.name}.`);
      if (!unit.alive) break;
    }
  }
}

export function checkBattleEnd(battle) {
  const alliesAlive = battle.units.some((u) => u.alive && u.team === 'ally' && u.unitKind === 'hero');
  const enemiesAlive = battle.units.some((u) => u.alive && u.team === 'enemy');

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

export function advanceToNextTurn(battle, initial = false) {
  if (checkBattleEnd(battle)) return;

  if (!initial && battle.activeUnitId) {
    const prev = getUnitById(battle, battle.activeUnitId);
    if (prev) prev.actedThisRound = true;
  }

  let safety = 0;
  while (safety < 12) {
    safety += 1;
    battle.queue = battle.queue.filter((id) => {
      const u = getUnitById(battle, id);
      return u && u.alive && !u.actedThisRound;
    });

    if (battle.queue.length === 0) {
      battle.round += 1;
      for (const u of battle.units) {
        if (!u.alive) continue;
        u.actedThisRound = false;
      }
      rebuildTurnQueue(battle);
      battle.log.unshift(`Раунд ${battle.round}.`);
    }

    const nextId = battle.queue.shift();
    const next = getUnitById(battle, nextId);
    if (!next) {
      checkBattleEnd(battle);
      return;
    }

    tickUnitStatuses(next);
    if (!initial) {
      applyAuraTicksOnTurnStart(battle, next);
      if (checkBattleEnd(battle)) return;
      if (!next.alive) {
        next.actedThisRound = true;
        continue;
      }
    }

    battle.activeUnitId = next.id;
    battle.modeAction = 'move_attack';
    break;
  }

  if (battle.log.length > 40) battle.log.length = 40;
}

export function getValidAttackTargets(battle, unit) {
  if (!unit || !unit.alive) return [];
  return battle.units.filter(
    (u) => u.alive && u.team !== unit.team && hexDistance(unit, u) <= unit.range
  );
}

export function getValidRangedTargets(battle, unit) {
  if (!unit || !unit.alive || !unit.perks?.ranged || unit.perks.ranged.rank <= 0) return [];
  return battle.units.filter(
    (u) => u.alive && u.team !== unit.team && hexDistance(unit, u) <= (unit.rangedRange || 5)
  );
}

export function getValidMagicTargets(battle, unit) {
  if (!unit || !unit.alive || !unit.perks?.magic || unit.perks.magic.rank <= 0 || unit.magicCooldown > 0) {
    return [];
  }
  const sub = unit.perks.magic.mode;
  if (sub === 'heal' || sub === 'buff') {
    return battle.units.filter(
      (u) => u.alive && u.team === unit.team && (sub === 'heal' || u.unitKind === 'hero')
    );
  }
  return battle.units.filter((u) => u.alive && u.team !== unit.team);
}

export function getValidSkillTargets(battle, unit) {
  if (!unit || !unit.alive || unit.cooldown > 0) return [];
  if (unit.unitKind === 'hero') {
    if (unit.role === 'warrior') {
      return battle.units.filter(
        (u) => u.alive && u.team !== unit.team && hexDistance(unit, u) <= unit.range
      );
    }
    if (unit.role === 'healer') {
      return battle.units.filter(
        (u) => u.alive && u.team === unit.team && hexDistance(unit, u) <= (unit.skillRange || 4)
      );
    }
    if (unit.role === 'archer') {
      return battle.units.filter(
        (u) => u.alive && u.team !== unit.team && hexDistance(unit, u) <= (unit.skillRange || 9)
      );
    }
    if (unit.role === 'buffer') {
      return battle.units.filter(
        (u) =>
          u.alive &&
          u.team === unit.team &&
          u.unitKind === 'hero' &&
          hexDistance(unit, u) <= (unit.skillRange || 4)
      );
    }
  }
  if (unit.unitKind === 'support') {
    if (unit.skillType === 'debuff_enemy') {
      return battle.units.filter((u) => u.alive && u.team !== unit.team);
    }
    return battle.units.filter((u) => u.alive && u.team === unit.team && u.unitKind === 'hero');
  }
  return [];
}

export function getReachableForActive(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return new Map();
  const blocked = getBlockedHexSet(battle, unit.id);
  return getReachableHexes(unit, unit.moveRange, blocked);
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
  const atkPower = opts.useMagic ? Math.max(8, aStats.mag * 1.45) : aStats.atk;
  const armorPen = opts.armorPen || 0;
  const effectiveDef = opts.useMagic
    ? Math.round(dStats.def * 0.45)
    : Math.max(0, Math.round(dStats.def * (1 - armorPen)));
  const { raw, absorbed, final } = calcDamage(atkPower, effectiveDef, mult);

  target.hp = Math.max(0, target.hp - final);
  if (target.hp <= 0) target.alive = false;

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
          : attacker.role === 'warrior' || effectiveWeapon === 'sword'
            ? 'sword'
            : 'blade';

  battle.events.push({
    type: opts.eventType || 'attack',
    attackerId: attacker.id,
    targetId: target.id,
    targetDead: !target.alive,
    isSkill: mult > 1.05 || Boolean(opts.useMagic),
    slashStyle,
    weaponType: effectiveWeapon,
    offHandType,
    dualWield: Boolean(dualWield && !opts.useOffHand),
    dualDagger: Boolean(dualDagger && !opts.useOffHand),
    from: { q: attacker.q, r: attacker.r },
    to: { q: target.q, r: target.r },
    text: `-${final}`,
    subText: absorbed > 0 ? `погл. ${absorbed}` : null,
    color: opts.color || (mult > 1.05 ? '#ffe378' : '#fff8ec'),
    subColor: '#b7bcc2',
  });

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
  }

  if (target.team === 'ally' && target.unitKind === 'hero' && target.sourceHeroId && absorbed > 0) {
    const rec = battle.contributions[target.sourceHeroId];
    if (rec) {
      rec.damageAbsorbed += absorbed;
      rec.totalXp += xpFromDamageAbsorbed(absorbed);
    }
  }

  // Перк «Улучшенные ближние атаки» — накладывает выбранный дебаф при ближней атаке
  if (!opts.isRanged && !opts.useMagic && target.alive && attacker.perks?.meleeDebuff?.rank > 0) {
    const spec = getMeleeDebuffSpec(attacker.perks.meleeDebuff);
    if (spec) {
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
        from: { q: attacker.q, r: attacker.r },
        to: { q: target.q, r: target.r },
        text: spec.label,
        color: '#e09cf5',
      });
    }
  }

  const killText = target.alive ? '' : ' (повержен)';
  battle.log.unshift(
    `${attacker.name}: ${label} по ${target.name} → ${final} урона (погл. ${absorbed})${killText}.`
  );
  return { raw, absorbed, final };
}

export function performMove(battle, q, r) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return false;
  const reachable = getReachableForActive(battle);
  if (!reachable.has(hexKey(q, r))) return false;

  const from = { q: unit.q, r: unit.r };
  unit.q = q;
  unit.r = r;
  battle.events.push({ type: 'move', from, to: { q, r }, unitId: unit.id });
  battle.log.unshift(`${unit.name} переместился.`);
  advanceToNextTurn(battle);
  return true;
}

export function performBasicAttack(battle, targetId) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || target.team === unit.team) return false;
  if (hexDistance(unit, target) > unit.range) return false;

  if (unit.range > 1) {
    const wt = unit.mainHand?.weaponType || null;
    const isArrow = unit.attackMode === 'ranged' || wt === 'bow';
    const isMagic = unit.attackMode === 'magic' || wt === 'staff';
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
    performStrike(battle, unit, target, isMagic ? 1.15 : 1.0, isArrow ? 'выстрел' : 'сгусток магии', {
      isRanged: true,
      useMagic: isMagic,
      eventType: 'ranged_hit',
      color: isArrow ? '#fff3cf' : isMagic ? '#a8d8ff' : '#e2b8ff',
    });
  } else {
    performStrike(battle, unit, target, 1.0, 'ближняя атака');
    if (target.alive && hasDualWieldAttack(unit)) {
      performStrike(battle, unit, target, 0.45, 'второй удар', {
        useOffHand: true,
        color: '#ffd996',
      });
    }
  }
  advanceToNextTurn(battle);
  return true;
}

export function performRangedAttack(battle, targetId) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || target.team === unit.team) return false;
  if (!unit.perks?.ranged || unit.perks.ranged.rank <= 0) return false;
  if (hexDistance(unit, target) > (unit.rangedRange || 5)) return false;

  const mode = unit.perks.ranged.mode || 'single';
  const mult = getRangedDamageMult(unit.perks.ranged);
  const affectedHexes = getRangedAffectedHexes(unit, target, unit.perks.ranged);

  battle.events.push({
    type: mode === 'line' ? 'beam' : mode === 'splash' ? 'splash' : 'projectile',
    casterId: unit.id,
    arrow: unit.role === 'archer' && mode === 'single',
    from: { q: unit.q, r: unit.r },
    to: { q: target.q, r: target.r },
    hexes: affectedHexes,
    color: mode === 'line' ? '#ffe078' : mode === 'splash' ? '#ff9e5c' : '#e6eef5',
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
      mode === 'line' ? 'пробивающий выстрел' : mode === 'splash' ? 'выстрел сплешом' : 'выстрел',
      { isRanged: true, eventType: 'ranged_hit', color: '#ffe896' }
    );
  }

  advanceToNextTurn(battle);
  return true;
}

export function performMagicCast(battle, targetId) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || unit.magicCooldown > 0) return false;
  const perk = unit.perks?.magic;
  if (!perk || perk.rank <= 0) return false;

  const valid = getValidMagicTargets(battle, unit);
  if (!valid.some((v) => v.id === target.id)) return false;

  const sub = perk.mode;
  const rank = perk.rank;
  const staffMult = unit.mainHand?.weaponType === 'staff' ? 1.15 : 1.0;

  if (sub === 'strike') {
    battle.events.push({
      type: 'projectile',
      casterId: unit.id,
      weaponType: unit.mainHand?.weaponType || null,
      from: { q: unit.q, r: unit.r },
      to: { q: target.q, r: target.r },
      color: '#b88cff',
    });
    performStrike(battle, unit, target, (1.0 + rank * 0.2) * staffMult, 'ударное заклинание', {
      useMagic: true,
      eventType: 'ranged_hit',
      color: '#e5bfff',
    });
  } else if (sub === 'heal') {
    const stats = getEffectiveStats(unit, battle);
    const missing = Math.max(0, target.maxHp - target.hp);
    const bonus = Math.round((rank * 9 + stats.healBonus * 0.8) * staffMult);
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
    battle.log.unshift(`${unit.name} применяет магию лечения на ${target.name} (+${effective} HP).`);
  } else if (sub === 'buff') {
    target.buffs = target.buffs.filter((b) => b.type !== 'magic_buff');
    target.buffs.push({
      id: makeId('b'),
      type: 'magic_buff',
      label: 'Чары мощи',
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
      text: 'Чары мощи',
      color: '#8ab8f2',
    });
    battle.log.unshift(`${unit.name} накладывает «Чары мощи» на ${target.name}.`);
  } else if (sub === 'debuff') {
    target.debuffs = target.debuffs.filter((d) => d.type !== 'magic_hex');
    target.debuffs.push({
      id: makeId('d'),
      type: 'magic_hex',
      label: 'Проклятие',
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
      text: 'Проклятие',
      color: '#d295f7',
    });
    battle.log.unshift(`${unit.name} проклинает ${target.name}.`);
  }

  unit.magicCooldown = getMagicCooldown(perk);
  advanceToNextTurn(battle);
  return true;
}

export function performDefend(battle) {
  const unit = getActiveUnit(battle);
  if (!unit || !unit.alive) return false;
  unit.defending = true;
  battle.events.push({
    type: 'buff',
    casterId: unit.id,
    isDefend: true,
    from: { q: unit.q, r: unit.r },
    to: { q: unit.q, r: unit.r },
    text: 'Оборона',
    color: '#e5d8a8',
  });
  battle.log.unshift(`${unit.name} встал в оборону (+35% защиты).`);
  advanceToNextTurn(battle);
  return true;
}

export function performSkill(battle, targetId) {
  const unit = getActiveUnit(battle);
  const target = getUnitById(battle, targetId);
  if (!unit || !target || !target.alive || unit.cooldown > 0) return false;

  const valid = getValidSkillTargets(battle, unit);
  if (!valid.some((v) => v.id === target.id)) return false;

  if (unit.unitKind === 'hero') {
    if (unit.role === 'warrior') {
      performStrike(battle, unit, target, 1.4, 'Удар и провокация');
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
      unit.cooldown = unit.skillCooldown;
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
    } else if (unit.role === 'healer') {
      const stats = getEffectiveStats(unit, battle);
      const missing = Math.max(0, target.maxHp - target.hp);
      const { effective, potential } = calcHealAmount(stats.mag, stats.healBonus, missing);
      target.hp = Math.min(target.maxHp, target.hp + effective);

      if (unit.team === 'ally' && unit.sourceHeroId && effective > 0) {
        const rec = battle.contributions[unit.sourceHeroId];
        if (rec) {
          rec.healingDone += effective;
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
      unit.cooldown = unit.skillCooldown;
      battle.events.push({
        type: 'heal',
        casterId: unit.id,
        targetId: target.id,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        text: effective > 0 ? `+${effective}` : '+0',
        color: '#77e29a',
      });
      battle.log.unshift(
        `${unit.name} лечит ${target.name} на ${effective} HP (потенциал ${potential}).`
      );
    } else if (unit.role === 'archer') {
      battle.events.push({
        type: 'projectile',
        casterId: unit.id,
        arrow: true,
        isSkill: true,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        color: '#ffe078',
      });
      performStrike(battle, unit, target, 1.55, 'Прицельный выстрел', {
        isRanged: true,
        eventType: 'ranged_hit',
        color: '#ffe378',
        armorPen: 0.35,
      });
      unit.cooldown = unit.skillCooldown;
    } else if (unit.role === 'buffer') {
      target.buffs = target.buffs.filter((b) => b.type !== 'banner_power');
      target.buffs.push({
        id: makeId('b'),
        type: 'banner_power',
        label: 'Знамя силы',
        atkPct: 0.35,
        defPct: 0.25,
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

      unit.cooldown = unit.skillCooldown;
      battle.events.push({
        type: 'buff',
        casterId: unit.id,
        targetId: target.id,
        from: { q: unit.q, r: unit.r },
        to: { q: target.q, r: target.r },
        text: '+35% АТК',
        color: '#8ab8f2',
      });
      battle.log.unshift(
        `${unit.name} накладывает «Знамя силы» на ${target.name} (+35% АТК, +25% ЗАЩ).`
      );
    }
  } else if (unit.unitKind === 'support') {
    const tpl = SUPPORT_UNIT_TYPES[unit.supportTypeId];
    const specBonus = (unit.specRank || 0) * 0.04;
    if (tpl.skillType === 'debuff_enemy') {
      target.debuffs = target.debuffs.filter((d) => d.type !== 'hex_weaken');
      target.debuffs.push({
        id: makeId('d'),
        type: 'hex_weaken',
        label: 'Упадок',
        defPct: (tpl.debuffDefPct || 0.25) + specBonus,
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
        atkPct: (tpl.buffAtkPct || 0) + specBonus,
        defPct: (tpl.buffDefPct || 0) + specBonus,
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

  if (unit.unitKind === 'hero' && unit.cooldown === 0) {
    if (unit.role === 'healer') {
      const injured = getValidSkillTargets(battle, unit)
        .filter((t) => t.hp < t.maxHp * 0.85)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (injured) return performSkill(battle, injured.id);
    }
    if (unit.role === 'archer') {
      const skillTargets = getValidSkillTargets(battle, unit).sort((a, b) => a.hp - b.hp);
      if (skillTargets.length > 0) return performSkill(battle, skillTargets[0].id);
    }
    if (unit.role === 'buffer') {
      const unbuffed = getValidSkillTargets(battle, unit).find(
        (t) => !t.buffs.some((b) => b.type === 'banner_power')
      );
      if (unbuffed) return performSkill(battle, unbuffed.id);
    }
  }

  const taunters = allies.filter((a) => a.buffs.some((b) => b.taunt));
  const pool = taunters.length > 0 ? taunters : allies;

  const attackable = pool.filter((a) => hexDistance(unit, a) <= unit.range);
  if (attackable.length > 0) {
    const target = attackable.sort((a, b) => a.hp - b.hp)[0];
    if (unit.unitKind === 'hero' && (unit.role === 'warrior' || unit.role === 'archer') && unit.cooldown === 0) {
      return performSkill(battle, target.id);
    }
    return performBasicAttack(battle, target.id);
  }

  const closest = pool.sort((a, b) => hexDistance(unit, a) - hexDistance(unit, b))[0];
  const blocked = getBlockedHexSet(battle, unit.id);
  const step = findHexStepToward(unit, closest, blocked, unit.moveRange);

  if (step) {
    const from = { q: unit.q, r: unit.r };
    unit.q = step.q;
    unit.r = step.r;
    battle.events.push({ type: 'move', from, to: { q: step.q, r: step.r }, unitId: unit.id });

    if (hexDistance(unit, closest) <= unit.range) {
      if (unit.range > 1) {
        const wt = unit.mainHand?.weaponType || null;
        const isArrow = unit.attackMode === 'ranged' || wt === 'bow';
        const isMagic = unit.attackMode === 'magic' || wt === 'staff';
        battle.events.push({
          type: 'projectile',
          casterId: unit.id,
          arrow: isArrow,
          isCast: !isArrow,
          weaponType: wt,
          from: { q: unit.q, r: unit.r },
          to: { q: closest.q, r: closest.r },
          color: isArrow ? '#f2d9a0' : isMagic ? '#7ec4ff' : '#b77af7',
        });
        performStrike(battle, unit, closest, isMagic ? 1.15 : 1.0, isArrow ? 'выстрел' : 'сгусток магии', {
          isRanged: true,
          useMagic: isMagic,
          eventType: 'ranged_hit',
          color: isArrow ? '#fff3cf' : isMagic ? '#a8d8ff' : '#e2b8ff',
        });
      } else {
        performStrike(battle, unit, closest, 1.0, 'атака');
        if (closest.alive && hasDualWieldAttack(unit)) {
          performStrike(battle, unit, closest, 0.45, 'второй удар', {
            useOffHand: true,
            color: '#ffd996',
          });
        }
      }
    } else {
      battle.log.unshift(`${unit.name} сближается.`);
    }
    advanceToNextTurn(battle);
    return true;
  }

  return performDefend(battle);
}

export function buildBattleSummary(battle, targetHeroes) {
  const victory = battle.winner === 'ally';
  const rows = [];

  for (const h of targetHeroes) {
    const rec = battle.contributions[h.id];
    const unit = battle.units.find((u) => u.sourceHeroId === h.id);
    if (unit) {
      const baseRatio = unit.alive ? Math.max(0.25, unit.hp / unit.maxHp) : 0.25;
      h.currentHpRatio = victory
        ? Math.min(1, baseRatio + (battle.castleRegenPct || 0))
        : baseRatio;
    }

    if (!rec) continue;
    const totalXp = Math.round(victory ? rec.totalXp + 18 : rec.totalXp * 0.65);
    const { levelsGained, newLevel } = victory
      ? applyHeroXp(h, totalXp)
      : { levelsGained: 0, newLevel: h.level };

    rows.push({
      ...rec,
      totalXp,
      levelsGained,
      levelAfter: newLevel,
    });
  }

  const droppedItems = [];
  if (victory) {
    const count = battle.mode === 'map_castle' ? 2 : 1 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const bonusLv = battle.mode === 'map_castle' ? 1 : 0;
      const forced = battle.mode === 'map_castle' && i === 0 ? 'rare' : null;
      droppedItems.push({
        item: generateItem(battle.lootLevel + bonusLv, forced),
        decision: null,
      });
    }
  }

  return {
    type: battle.mode === 'pvp' ? 'pvp' : 'battle',
    title: victory ? `Победа: ${battle.title}` : `Поражение: ${battle.title}`,
    victory,
    mode: battle.mode,
    rounds: battle.round,
    goldReward: victory ? battle.goldReward : 0,
    rows,
    droppedItems,
    mapTilePos: battle.mapTilePos,
    rival: battle.rival,
  };
}
