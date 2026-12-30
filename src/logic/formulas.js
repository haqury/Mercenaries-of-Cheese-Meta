import { BASE_HERO_STATS, BUFF_XP_TRANSFER_RATIO, CREATURE_TYPES, ELEMENT_IDS, INVESTABLE_STATS, createZeroResists, getCreatureSpecMeta, getCreatureTemplate } from './constants.js';
import { SPELL_CATALOG, countSpentPerks, getCreatureSpecBonusPct } from '../perks.js';
import { getHeroVisualStatBonus, getHeroWeaponDamageProfile, hasDualWieldAttack, isMountItem } from '../state.js';

const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);

function stepXpRequirement(prevXp, level) {
  if (level <= 30) return (prevXp * 11n + 5n) / 10n;
  if (level <= 50) return (prevXp * 13n + 5n) / 10n;
  if (level <= 80) return (prevXp * 3n + 1n) / 2n;
  return prevXp * 2n;
}

/**
 * Точный перевод значения опыта (number, bigint или десятичная строка) в неотрицательный BigInt.
 */
export function toXpBigInt(value) {
  if (typeof value === 'bigint') return value > 0n ? value : 0n;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) return BigInt(trimmed);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0n;
  if (num <= Number.MAX_SAFE_INTEGER) return BigInt(Math.round(num));
  // Fallback для очень больших float-значений без потери порядка
  const [mantissa, expPart] = num.toExponential().split('e');
  const exp = Number(expPart || 0);
  const digits = mantissa.replace('.', '');
  const fracLen = mantissa.includes('.') ? mantissa.split('.')[1].length : 0;
  const zeros = exp - fracLen;
  if (zeros >= 0) return BigInt(digits + '0'.repeat(zeros));
  return BigInt(digits.slice(0, Math.max(0, digits.length + zeros)) || '0');
}

/**
 * JSON-совместимое хранение BigInt опыта: безопасное число до MAX_SAFE_INTEGER,
 * выше — точная десятичная строка без потери единиц.
 */
export function serializeXp(value) {
  const big = toXpBigInt(value);
  return big <= MAX_SAFE_BIG ? Number(big) : big.toString();
}

/**
 * Бесконечная кривая требуемого опыта на следующий уровень (точный BigInt без потолка).
 */
export function xpToNextLevelBigInt(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  let xp = 90n;
  for (let i = 2; i <= lv; i++) {
    xp = stepXpRequirement(xp, i);
  }
  return xp;
}

/**
 * Совместимая числовая обёртка для мест, где ожидается Number (например, награда сундука за 1 ур.).
 */
export function xpToNextLevel(level) {
  const big = xpToNextLevelBigInt(level);
  return big <= MAX_SAFE_BIG ? Number(big) : Number.MAX_SAFE_INTEGER;
}

/**
 * Точный процент заполнения шкалы опыта (0..100) для сколь угодно больших BigInt.
 */
export function calcXpPercent(currentXp, requiredXp) {
  const cur = toXpBigInt(currentXp);
  const need = toXpBigInt(requiredXp);
  if (need <= 0n) return 100;
  if (cur >= need) return 100;
  const bp = Number((cur * 10000n) / need);
  return Math.max(0, Math.min(100, bp / 100));
}

/**
 * Компактное отображение сколь угодно большого значения опыта (1 431, 15.68M, 52.14B, 1.37e16).
 */
export function formatXp(value) {
  const big = toXpBigInt(value);
  if (big < 1000000n) {
    return big.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }
  const s = big.toString();
  const len = s.length;
  if (len <= 15) {
    const units = [
      { exp: 12, suffix: 'T' },
      { exp: 9, suffix: 'B' },
      { exp: 6, suffix: 'M' },
    ];
    for (const u of units) {
      if (len > u.exp) {
        const intPart = s.slice(0, len - u.exp);
        const fracPart = s.slice(len - u.exp, len - u.exp + 2).replace(/0+$/, '');
        return fracPart ? `${intPart}.${fracPart}${u.suffix}` : `${intPart}${u.suffix}`;
      }
    }
  }
  const exp = len - 1;
  const frac = s.slice(1, 3).replace(/0+$/, '');
  return frac ? `${s[0]}.${frac}e${exp}` : `${s[0]}e${exp}`;
}

export function getHeroBaseStats() {
  return {
    hp: BASE_HERO_STATS.hp,
    atk: BASE_HERO_STATS.atk,
    def: BASE_HERO_STATS.def,
    ranged: BASE_HERO_STATS.ranged,
    mag: BASE_HERO_STATS.mag,
    mp: BASE_HERO_STATS.mp,
    spd: BASE_HERO_STATS.spd,
  };
}

const INVEST_PER_POINT = Object.fromEntries(INVESTABLE_STATS.map((s) => [s.id, s.perPoint]));

export function getHeroCreatureType(hero) {
  const raceId = hero?.perks?.raceId;
  if (raceId && CREATURE_TYPES[raceId]) return CREATURE_TYPES[raceId];
  return CREATURE_TYPES.living;
}

export function getHeroInvestedBonusStats(hero) {
  const b = hero?.bonusStats || {};
  return {
    hp: Math.max(0, Math.floor(Number(b.hp || 0))) * (INVEST_PER_POINT.hp || 25),
    atk: Math.max(0, Math.floor(Number(b.atk || 0))) * (INVEST_PER_POINT.atk || 2),
    def: Math.max(0, Math.floor(Number(b.def || 0))) * (INVEST_PER_POINT.def || 1),
    ranged: Math.max(0, Math.floor(Number(b.ranged || 0))) * (INVEST_PER_POINT.ranged || 2),
    mag: Math.max(0, Math.floor(Number(b.mag || 0))) * (INVEST_PER_POINT.mag || 2),
    mp: Math.max(0, Math.floor(Number(b.mp || 0))) * (INVEST_PER_POINT.mp || 12),
    res_water: Math.max(0, Math.floor(Number(b.res_water || 0))) * (INVEST_PER_POINT.res_water || 5),
    res_earth: Math.max(0, Math.floor(Number(b.res_earth || 0))) * (INVEST_PER_POINT.res_earth || 5),
    res_air: Math.max(0, Math.floor(Number(b.res_air || 0))) * (INVEST_PER_POINT.res_air || 5),
    res_fire: Math.max(0, Math.floor(Number(b.res_fire || 0))) * (INVEST_PER_POINT.res_fire || 5),
    res_light: Math.max(0, Math.floor(Number(b.res_light || 0))) * (INVEST_PER_POINT.res_light || 5),
    res_dark: Math.max(0, Math.floor(Number(b.res_dark || 0))) * (INVEST_PER_POINT.res_dark || 5),
  };
}

export function getHeroResists(hero) {
  const res = createZeroResists();
  const typeMeta = getHeroCreatureType(hero);
  res[typeMeta.baseResistElement] = typeMeta.baseResistPct;
  const invested = getHeroInvestedBonusStats(hero);
  const gearVis = getHeroVisualStatBonus(hero);
  for (const elId of ELEMENT_IDS) {
    res[elId] = Math.max(-100, res[elId] + (invested[`res_${elId}`] || 0) + (gearVis[`res_${elId}`] || 0));
  }
  return res;
}

export function getHeroGearStats(hero) {
  const bonus = { hp: 0, atk: 0, def: 0, ranged: 0, mag: 0, mp: 0, spd: 0 };
  const eq = hero.equipment || {};
  for (const key of ['weapon', 'armor']) {
    const item = eq[key];
    if (!item || !item.stats) continue;
    const allowSpd = isMountItem(item);
    for (const stat of Object.keys(bonus)) {
      if (stat === 'spd' && !allowSpd) continue;
      bonus[stat] += Number(item.stats[stat] || 0);
    }
  }
  return bonus;
}

export function getHeroPerkStatBonus() {
  return { atk: 0, def: 0 };
}

export function getHeroCurrentHp(hero, maxHp = null) {
  const cap = Math.max(1, maxHp ?? getHeroTotalStats(hero).hp);
  if (typeof hero?.currentHp === 'number' && Number.isFinite(hero.currentHp)) {
    return Math.max(1, Math.min(cap, Math.round(hero.currentHp)));
  }
  return Math.max(1, Math.min(cap, Math.round(cap * Math.max(0, Math.min(1, hero?.currentHpRatio ?? 1)))));
}

export function getHeroCurrentMp(hero, maxMp = null) {
  const cap = Math.max(0, maxMp ?? getHeroTotalStats(hero).mp);
  if (typeof hero?.currentMp === 'number' && Number.isFinite(hero.currentMp)) {
    return Math.max(0, Math.min(cap, Math.round(hero.currentMp)));
  }
  return cap;
}

export function getHeroTotalStats(hero) {
  const base = getHeroBaseStats(hero);
  const invested = getHeroInvestedBonusStats(hero);
  const gear = getHeroGearStats(hero);
  const perkBonus = getHeroPerkStatBonus(hero);
  const visBonus = getHeroVisualStatBonus(hero);
  const resists = getHeroResists(hero);
  return {
    hp: base.hp + invested.hp + gear.hp + (visBonus.hp || 0),
    atk: base.atk + invested.atk + gear.atk + perkBonus.atk + (visBonus.atk || 0),
    def: base.def + invested.def + gear.def + perkBonus.def + (visBonus.def || 0),
    ranged: base.ranged + invested.ranged + gear.ranged + (visBonus.ranged || 0),
    mag: base.mag + invested.mag + gear.mag + (visBonus.mag || 0),
    mp: base.mp + invested.mp + gear.mp + (visBonus.mp || 0),
    spd: Math.max(1, base.spd + gear.spd + (visBonus.spd || 0)),
    moveRange: visBonus.moveRange || 0,
    res_water: resists.water,
    res_earth: resists.earth,
    res_air: resists.air,
    res_fire: resists.fire,
    res_light: resists.light,
    res_dark: resists.dark,
    resists,
    elemDmg: {
      water: visBonus.dmg_water || 0,
      earth: visBonus.dmg_earth || 0,
      air: visBonus.dmg_air || 0,
      fire: visBonus.dmg_fire || 0,
      light: visBonus.dmg_light || 0,
      dark: visBonus.dmg_dark || 0,
    },
  };
}

/**
 * Вклад одного предмета (экипировки или расходника) в рейтинг героя/отряда.
 */
export function calcItemPower(item) {
  if (!item || typeof item !== 'object') return 0;
  if (item.slot === 'consumable' || item.category === 'consumable') {
    const count = Math.max(1, Number(item.count || 1));
    const price = Math.max(10, Number(item.buyPrice || item.mapValue || 20));
    return Math.round(count * Math.max(3, price * 0.2));
  }
  const s = item.stats || {};
  let flatElem = 0;
  let resSum = 0;
  for (const el of ELEMENT_IDS) {
    flatElem += Math.max(0, Number(s[`flat_${el}`] || 0));
    resSum += Math.max(0, Number(s[`res_${el}`] || 0));
  }
  const allowSpd = isMountItem(item);
  return Math.round(
    Number(s.hp || 0) * 0.24 +
      Number(s.atk || 0) * 1.9 +
      Number(s.def || 0) * 1.85 +
      Number(s.ranged || 0) * 1.2 +
      Number(s.mag || 0) * 1.75 +
      Number(s.mp || 0) * 0.25 +
      (allowSpd ? Number(s.spd || 0) * 1.9 : 0) +
      Number(s.physDmg || 0) * 1.25 +
      flatElem * 1.45 +
      Number(s.lifesteal || 0) * 0.9 +
      resSum * 0.35 +
      Number(s.moveRange || 0) * 6
  );
}

// Калибровка: герой 1 ур. со стартовым мечом (physDmg 10, HP 120, DEF 8, ATK 12, SPD 10) = 145
const BASE_LV1_EHP = 120 / (1 - 8 / 58);
const BASE_LV1_DPS = 10 * (1 + 12 * 0.05) * (1 + (10 - 8) * 0.015);
const HERO_POWER_SCALE = 145 / Math.sqrt(BASE_LV1_EHP * BASE_LV1_DPS);

function getHeroSpecRankSum(hero) {
  const perks = hero?.perks;
  if (!perks) return 0;
  if (perks.creatureSpecs && typeof perks.creatureSpecs === 'object') {
    const sum = Object.values(perks.creatureSpecs).reduce(
      (acc, v) => acc + Math.max(0, Math.floor(Number(v || 0))),
      0
    );
    if (sum > 0) return sum;
  }
  return Math.max(0, Math.floor(Number(perks.creatureSpec?.rank || 0)));
}

function getHeroSummonRankSum(hero) {
  const spells = hero?.perks?.spells;
  if (!spells || typeof spells !== 'object') return 0;
  let sum = 0;
  for (const [id, rawRank] of Object.entries(spells)) {
    if (SPELL_CATALOG[id]?.summonUnitId) {
      sum += Math.max(0, Math.floor(Number(rawRank || 0)));
    }
  }
  return sum;
}

function getHeroAuraBuckets(hero) {
  const auras = hero?.perks?.auras || {};
  let buffRankSum = 0;
  let debuffRankSum = 0;
  let elemRankSum = 0;
  let bestValorRank = 0;
  let bestBulwarkRank = 0;
  let bestWeaknessRank = 0;
  let bestFearRank = 0;

  for (const [id, rawRank] of Object.entries(auras)) {
    const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
    if (rank <= 0) continue;
    if (id.startsWith('valor')) {
      buffRankSum += rank;
      bestValorRank = Math.max(bestValorRank, rank);
    } else if (id.startsWith('bulwark')) {
      buffRankSum += rank;
      bestBulwarkRank = Math.max(bestBulwarkRank, rank);
    } else if (id.startsWith('weakness')) {
      debuffRankSum += rank;
      bestWeaknessRank = Math.max(bestWeaknessRank, rank);
    } else if (id.startsWith('fear')) {
      debuffRankSum += rank;
      bestFearRank = Math.max(bestFearRank, rank);
    } else if (id.startsWith('aura_light')) {
      // Против живых (200% сопр. свету) аура света не даёт боевого плюса
      continue;
    } else {
      elemRankSum += rank;
    }
  }
  if (!Object.keys(auras).length && hero?.perks?.aura?.rank > 0) {
    buffRankSum += Math.max(0, Math.floor(Number(hero.perks.aura.rank || 0)));
  }
  return { buffRankSum, debuffRankSum, elemRankSum, bestValorRank, bestBulwarkRank, bestWeaknessRank, bestFearRank };
}

/**
 * Вычисляет реальные боевые показатели героя для рейтинга:
 * - ehp: эффективное HP с учётом защиты DEF/(DEF+50), сопротивлений стихиям и половинного эффекта вампиризма;
 * - dps: реальный урон удара по боевой формуле (урон оружия × (1 + стат * 0.05) + стихийный урон × (1 + маг * 0.05))
 *   с учётом скорости, доп. ударов (attack_speed), контрударов, отсутствия ответки, AoE-пассивок,
 *   мобильности, маны и прочих перков (специализации и призывы считаются отдельными виртуальными стеками);
 * - extraFlat: переносимые предметы (пояс/рюкзак) и базовый вклад аур/навыков.
 */
function calcHeroCombatMetrics(hero) {
  const s = getHeroTotalStats(hero);
  const cs = hero?.perks?.combatSkills || {};
  const rs = hero?.perks?.rangedSkills || {};
  const mp = hero?.perks?.magicPassives || {};

  const attackSpeedRank = Math.max(0, Math.floor(Number(cs.attack_speed || 0)));
  const retalRank = Math.max(0, Math.floor(Number(cs.retaliation || 0)));
  const cfRank = Math.max(0, Math.floor(Number(cs.counter_frequency || 0)));
  const noRetalRank = Math.max(0, Math.floor(Number(cs.no_retaliation || 0)));
  const horizRank = Math.max(0, Math.floor(Number(cs.horizontal_strike || 0)));
  const whirlRank = Math.max(
    Number(cs.whirlwind_strike || 0),
    Number(cs.whirlwind_strike_2 || 0),
    Number(cs.whirlwind_strike_3 || 0)
  );
  const pierceRank = Math.max(
    Number(cs.piercing_strike || 0),
    Number(cs.piercing_strike_2 || 0),
    Number(cs.piercing_strike_3 || 0)
  );
  const splashRank = Math.max(
    Number(rs.splash || 0),
    Number(rs.splash_2 || 0),
    Number(rs.splash_3 || 0)
  );
  const lineRank = Math.max(
    Number(rs.line || 0),
    Number(rs.line_2 || 0),
    Number(rs.line_3 || 0)
  );
  const explRank = Math.max(
    Number(mp.explosive_magic_2 || 0),
    Number(mp.explosive_magic_3 || 0),
    Number(mp.explosive_magic_4 || 0)
  );

  const explicitlyModeled =
    getHeroSpecRankSum(hero) +
    getHeroSummonRankSum(hero) +
    attackSpeedRank +
    retalRank +
    cfRank +
    noRetalRank +
    horizRank +
    Math.max(0, Math.floor(whirlRank)) +
    Math.max(0, Math.floor(pierceRank)) +
    Math.max(0, Math.floor(splashRank)) +
    Math.max(0, Math.floor(lineRank)) +
    Math.max(0, Math.floor(explRank));
  const spentPerks = Math.max(0, countSpentPerks(hero) - explicitlyModeled);

  const auraBuckets = getHeroAuraBuckets(hero);
  const rangedRank = hero?.perks?.ranged?.rank || 0;
  const magicRank = hero?.perks?.magic?.rank || 0;
  const meleeRank = hero?.perks?.meleeDebuff?.rank || 0;

  const mainWep = getHeroWeaponDamageProfile(hero, false);
  const offWep = hasDualWieldAttack(hero) ? getHeroWeaponDamageProfile(hero, true) : null;
  const isMagicWep = Boolean(mainWep.isMagicWeaponEquipped);
  const mainWt = hero?.mainHand?.weaponType || '';
  const isRangedWep = mainWt === 'bow' || mainWt === 'crossbow' || (isMagicWep && (mp.magic_attack || 0) > 0);

  const physStat = (mainWt === 'bow' || mainWt === 'crossbow')
    ? Math.max(0, Number(s.ranged || 0))
    : Math.max(0, Number(s.atk || 0));
  const magStat = Math.max(0, Number(s.mag || 0));
  const physScale = 1 + (isMagicWep ? magStat : physStat) * 0.05;
  const magScale = 1 + magStat * 0.05;

  const elemPctBonus = (el) => 1 + Math.max(0, Number(s.elemDmg?.[el] || 0)) / 100;
  const sumElemDmg = (elemFlat) => {
    if (!elemFlat) return 0;
    let total = 0;
    for (const el of ELEMENT_IDS) {
      const v = Math.max(0, Number(elemFlat[el] || 0));
      if (v > 0) total += v * magScale * elemPctBonus(el);
    }
    return total;
  };

  let strikeDmg = mainWep.physDmg * physScale + sumElemDmg(mainWep.elemFlat);
  if (offWep) {
    strikeDmg += offWep.physDmg * physScale + sumElemDmg(offWep.elemFlat);
  }
  let lifestealPct = mainWep.lifestealPct || 0;

  const gearBonus = getHeroVisualStatBonus(hero);
  let gearResSum = ELEMENT_IDS.reduce((acc, el) => acc + Math.max(0, Number(gearBonus[`res_${el}`] || 0)), 0);
  let gearMoveRange = Math.max(0, Number(gearBonus.moveRange || 0));

  // Учитываем доп. свойства на legacy hero.equipment (например, у PvP-соперников)
  const legacyEq = hero?.equipment || {};
  for (const key of ['weapon', 'armor']) {
    const it = legacyEq[key];
    if (!it || !it.stats) continue;
    strikeDmg += Math.max(0, Number(it.stats.physDmg || 0)) * physScale;
    lifestealPct += Math.max(0, Number(it.stats.lifesteal || 0));
    gearMoveRange += Math.max(0, Number(it.stats.moveRange || 0));
    for (const el of ELEMENT_IDS) {
      const fv = Math.max(0, Number(it.stats[`flat_${el}`] || 0));
      if (fv > 0) strikeDmg += fv * magScale * elemPctBonus(el);
      gearResSum += Math.max(0, Number(it.stats[`res_${el}`] || 0));
    }
  }

  // Запасной расчёт урона, если у героя нет ни физ., ни стихийного урона оружия
  if (strikeDmg <= 0) {
    strikeDmg = Math.max(8, isMagicWep ? magStat * 1.45 : physStat);
  }

  // Небольшой вклад запаса маны (для магов/хилеров/бафферов)
  const mpMult = 1 + Math.min(0.25, Math.max(0, Number(s.mp || 0) - 35) * 0.0025);

  // Все переносимые предметы отряда: пояс расходников и рюкзак героя
  let carriedItemsPower = 0;
  for (const item of hero?.belt || []) {
    if (item) carriedItemsPower += calcItemPower(item);
  }
  for (const item of hero?.backpack || []) {
    if (item) carriedItemsPower += calcItemPower(item);
  }

  // Эффективное HP с учётом процентной защиты DEF / (DEF + 50), лимит 99.9%
  const safeDef = Math.max(0, Number(s.def || 0));
  const mitigation = Math.min(0.999, safeDef / (safeDef + 50));
  const baseEhp = Math.max(1, Number(s.hp || 1)) / (1 - mitigation);

  const spdMult = 1 + Math.max(0, Number(s.spd || 0) - 8) * 0.015;
  const lifestealSqrt = Math.sqrt(1 + Math.min(0.6, Math.max(0, lifestealPct) * 0.008));
  const resAvg = gearResSum / Math.max(1, ELEMENT_IDS.length);
  const resMult = 1 + Math.min(0.6, Math.max(0, resAvg) * 0.004);
  const moveMult = 1 + Math.min(0.25, gearMoveRange * 0.035);
  const perkMult = 1 + spentPerks * 0.005;

  // Реальный вклад боевых пассивок, доп. ударов, контрударов и дальнего боя без ответки
  const atkSpeedMult = 1 + attackSpeedRank * 0.58;
  const retalMult = isRangedWep ? 1 : 1 + Math.min(0.55, retalRank * 0.02 + cfRank * 0.08);
  const noRetalMult = isRangedWep
    ? 1.18
    : (noRetalRank > 0 ? 1 + Math.min(0.14, 0.06 + noRetalRank * 0.02) : 1);
  const aoeMult =
    1 +
    Math.min(0.32, splashRank > 0 ? 0.08 + splashRank * 0.018 : 0) +
    Math.min(0.24, horizRank * 0.014) +
    Math.min(0.22, whirlRank > 0 ? 0.03 + whirlRank * 0.011 : 0) +
    Math.min(0.2, pierceRank * 0.012) +
    Math.min(0.2, lineRank * 0.013) +
    Math.min(0.2, explRank * 0.012);

  const ehp = baseEhp * resMult * lifestealSqrt * (isRangedWep ? 1.08 : 1);
  const dps = Math.max(1, strikeDmg) * atkSpeedMult * retalMult * noRetalMult * aoeMult * spdMult * moveMult * mpMult * lifestealSqrt * perkMult;

  const baseAuraFlat = (auraBuckets.buffRankSum + auraBuckets.debuffRankSum + auraBuckets.elemRankSum) * 10;
  const extraFlat =
    carriedItemsPower +
    baseAuraFlat +
    (rangedRank > 0 ? 5 : 0) +
    (magicRank > 0 ? 5 : 0) +
    (meleeRank > 0 ? 4 : 0);

  const power = Math.round(HERO_POWER_SCALE * Math.sqrt(ehp * dps) + extraFlat);
  return { ehp, dps, extraFlat, power, auraBuckets };
}

/**
 * Собирает виртуальные стеки существ, доступные отряду по специализациям героев:
 * - количество существ каждого вида = сумма рангов специализации в отряде;
 * - бонус к HP, атаке и защите зависит от тира существа (+0.5%/ур. для T1 до +6.0%/ур. для T8 с потолком).
 * Фактическое количество существ в отряде в рейтинге НЕ учитывается.
 */
function collectSpecVirtualStacks(heroes) {
  const countByType = new Map();
  const maxRankByType = new Map();

  for (const h of heroes || []) {
    const perks = h?.perks;
    if (!perks) continue;
    let hadAny = false;
    const specs = perks.creatureSpecs;
    if (specs && typeof specs === 'object') {
      for (const [uid, rawRank] of Object.entries(specs)) {
        const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
        if (rank <= 0 || !getCreatureTemplate(uid)) continue;
        hadAny = true;
        countByType.set(uid, (countByType.get(uid) || 0) + rank);
        maxRankByType.set(uid, Math.max(maxRankByType.get(uid) || 0, rank));
      }
    }
    if (!hadAny && perks.creatureSpec?.rank > 0 && perks.creatureSpec.unitTypeId) {
      const uid = perks.creatureSpec.unitTypeId;
      const rank = Math.max(0, Math.floor(Number(perks.creatureSpec.rank || 0)));
      if (rank > 0 && getCreatureTemplate(uid)) {
        countByType.set(uid, (countByType.get(uid) || 0) + rank);
        maxRankByType.set(uid, Math.max(maxRankByType.get(uid) || 0, rank));
      }
    }
  }

  const stacks = [];
  for (const [uid, count] of countByType.entries()) {
    const tpl = getCreatureTemplate(uid);
    if (!tpl || count <= 0) continue;
    const bestRank = maxRankByType.get(uid) || 1;
    const meta = getCreatureSpecMeta(uid);
    const tier = Math.max(1, Math.floor(Number(meta?.tierRank || meta?.creatureLevel || tpl.tier || 1)));
    const specMult = 1 + getCreatureSpecBonusPct(tier, bestRank);
    const unitHp = Math.max(1, Math.round(Number(tpl.hp || 1) * specMult));
    const unitDef = Math.max(0, Math.round(Number(tpl.def || 0) * specMult));
    const baseAtk = Math.max(Number(tpl.atk || 0), Number(tpl.ranged || 0));
    const unitAtk = Math.max(1, Math.round(baseAtk * specMult));
    const mit = Math.min(0.999, unitDef / (unitDef + 50));
    const ehp = (unitHp * count) / (1 - mit);
    const spdMult = 1 + Math.max(0, Number(tpl.spd || 10) - 8) * 0.015;
    const dps = unitAtk * count * spdMult;
    stacks.push({ typeId: uid, count, specRank: bestRank, ehp, dps });
  }
  return stacks;
}

/**
 * Собирает виртуальные стеки существ от заклинаний призыва (summon_*).
 * Берётся один сильнейший призыв героя (по весу стека), с поправкой 0.78 на потерю первого хода и MP.
 */
function collectSummonVirtualStacks(heroes) {
  const stacks = [];
  for (const h of heroes || []) {
    const spells = h?.perks?.spells;
    if (!spells || typeof spells !== 'object') continue;
    const s = getHeroTotalStats(h);
    let best = null;
    for (const [id, rawRank] of Object.entries(spells)) {
      const meta = SPELL_CATALOG[id];
      const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
      if (!meta?.summonUnitId || rank <= 0) continue;
      const tpl = getCreatureTemplate(meta.summonUnitId);
      if (!tpl) continue;
      const mpCost = Number(meta.mpCost || 16);
      if (s.mp < mpCost) continue;
      const count = calcSummonCount(s.mag, rank, meta.tierRank || 1);
      const effCount = count * 0.5;
      const mit = Math.min(0.999, Math.max(0, Number(tpl.def || 0)) / (Math.max(0, Number(tpl.def || 0)) + 50));
      const ehp = (Math.max(1, Number(tpl.hp || 1)) * effCount) / (1 - mit);
      const baseAtk = Math.max(1, Number(tpl.atk || 0), Number(tpl.ranged || 0));
      const spdMult = 1 + Math.max(0, Number(tpl.spd || 10) - 8) * 0.015;
      const dps = baseAtk * effCount * spdMult;
      const score = ehp * dps;
      if (!best || score > best.score) {
        best = { typeId: meta.summonUnitId, count: Math.max(1, Math.round(effCount)), ehp, dps, score };
      }
    }
    if (best) stacks.push(best);
  }
  return stacks;
}

/**
 * Рейтинг силы одного героя вместе с виртуальными стеками от специализаций и призывов.
 */
export function calcHeroPower(hero) {
  if (!hero) return 0;
  return calcSquadPower([hero]).total;
}

/**
 * Фактическое количество существ в отряде не влияет на рейтинг:
 * предполагается, что игрок берёт лимит существ, открытый его специализациями.
 */
export function calcSupportUnitPower() {
  return 0;
}

/**
 * Рейтинг отряда через дискретный интеграл Ланчестера (сортировка целей по угрозе dps/ehp):
 * включает всех героев, виртуальные стеки от специализаций и сильнейший призыв каждого героя
 * (фактическое количество существ в отряде игнорируется).
 * На малых отрядах (1–2 героя) ауры оцениваются мягко (плоско), а при 3–7 героях —
 * дополнительно учитывается их командный множитель на весь отряд.
 */
export function calcSquadPower(heroes) {
  if (!heroes || heroes.length === 0) {
    return {
      sum: 0,
      unitsWeight: 0,
      avg: 0,
      maxHeroPower: 0,
      skewPenalty: 0,
      skewRatio: 0,
      total: 0,
      perHero: [],
    };
  }

  const metrics = heroes.map((h) => {
    const m = calcHeroCombatMetrics(h);
    const heroSoloPower = heroes.length === 1
      ? null
      : calcSquadPower([h]).total;
    return {
      id: h.id,
      name: h.name,
      personalPower: m.power,
      soloPower: heroSoloPower,
      ehp: m.ehp,
      dps: m.dps,
      extraFlat: m.extraFlat,
      auraBuckets: m.auraBuckets,
    };
  });
  const totalExtraFlat = metrics.reduce((acc, p) => acc + p.extraFlat, 0);
  const specStacks = collectSpecVirtualStacks(heroes);
  const summonStacks = collectSummonVirtualStacks(heroes);

  // Для малых отрядов (1–2 героя) ауры уже учтены плоско; на 3–7 героях добавляем командный множитель
  let teamAuraMult = 1;
  if (heroes.length >= 3) {
    let bestBuff = 0;
    let bestDebuff = 0;
    for (const m of metrics) {
      bestBuff = Math.max(bestBuff, m.auraBuckets.bestValorRank + m.auraBuckets.bestBulwarkRank);
      bestDebuff = Math.max(bestDebuff, m.auraBuckets.bestWeaknessRank + m.auraBuckets.bestFearRank);
    }
    const extraAllies = heroes.length - 2;
    teamAuraMult = 1 + Math.min(0.35, (bestBuff * 0.008 + bestDebuff * 0.006) * extraAllies);
  }

  const fighters = [
    ...metrics.map((p) => ({ ehp: p.ehp, dps: p.dps, count: 1 })),
    ...specStacks.map((st) => ({ ehp: st.ehp, dps: st.dps, count: st.count })),
    ...summonStacks.map((st) => ({ ehp: st.ehp, dps: st.dps, count: st.count })),
  ].sort((a, b) => (b.dps / Math.max(1, b.ehp)) - (a.dps / Math.max(1, a.ehp)));

  let remDps = fighters.reduce((acc, f) => acc + f.dps, 0);
  let area = 0;
  for (const f of fighters) {
    const attrition = (2 * f.count - 1) / (4 * f.count);
    area += f.ehp * Math.max(0, remDps - f.dps * attrition);
    remDps -= f.dps;
  }
  const combatTotal = Math.round(HERO_POWER_SCALE * Math.sqrt(Math.max(0, area) / 0.75) * teamAuraMult);
  const total = combatTotal + totalExtraFlat;

  const perHero = metrics.map((p) => ({
    id: p.id,
    name: p.name,
    power: heroes.length === 1 ? total : p.soloPower,
  }));
  const sum = perHero.reduce((acc, p) => acc + p.power, 0);
  const avg = sum / perHero.length;
  const maxHeroPower = Math.max(...perHero.map((p) => p.power));

  return {
    sum,
    unitsWeight: 0,
    avg: Math.round(avg),
    maxHeroPower,
    skewPenalty: 0,
    skewRatio: avg > 0 ? Number((maxHeroPower / avg).toFixed(2)) : 1,
    total,
    perHero,
  };
}

/**
 * Расчёт урона и поглощённого урона: процентная защита DEF / (DEF + 50) с лимитом 99.9%.
 */
export function calcDamage(attackerAtk, defenderDef, skillMultiplier = 1.0, variance = 0.08) {
  const rawBase = Math.max(4, attackerAtk * skillMultiplier);
  const jitter = 1 + (Math.random() * 2 - 1) * variance;
  const raw = Math.max(4, Math.round(rawBase * jitter));

  const safeDef = Math.max(0, Number(defenderDef || 0));
  const mitigationRatio = Math.min(0.999, Math.max(0, safeDef / (safeDef + 50)));
  const absorbed = Math.round(raw * mitigationRatio);
  const final = Math.max(1, raw - absorbed);

  return { raw, absorbed, final };
}

export function calcHealAmount(healerMag, healerHealBonus = 0, targetMissingHp = 9999) {
  const potential = Math.round(18 + healerMag * 2.4 + healerHealBonus * 1.15);
  const effective = Math.max(0, Math.min(potential, targetMissingHp));
  return { potential, effective };
}

/**
 * Система сопротивлений стихиям (без верхнего предела 200%):
 * - <0%: уязвимость (повышенный урон)
 * - 0%: 100% урона
 * - 50%: 50% урона
 * - 100%: иммунитет (0 урона)
 * - 150%: лечит на 50% от урона
 * - 200%: лечит на 100% от урона
 * - >200%: лечит с бонусом (+1% к лечению за каждый % сверх 200%, напр. 250% = 150% от базового урона)
 */
export function applyElementalResist(baseDamage, resistPct = 0) {
  const r = Math.max(-100, Math.round(Number(resistPct || 0)));
  const mult = 1 - r / 100;
  const signed = Math.round(Math.max(0, baseDamage) * mult);
  const healBonusPct = r > 200 ? r - 200 : 0;
  if (signed > 0) {
    return { resist: r, mult, signed, damage: signed, heal: 0, immune: false, healBonusPct: 0 };
  }
  if (signed < 0) {
    return { resist: r, mult, signed, damage: 0, heal: -signed, immune: false, healBonusPct };
  }
  return { resist: r, mult, signed: 0, damage: 0, heal: 0, immune: true, healBonusPct: 0 };
}

export function calcSummonCount(mag, rank = 1, tier = 1) {
  const safeTier = Math.max(1, Math.floor(Number(tier || 1)));
  const safeRank = Math.max(1, Math.floor(Number(rank || 1)));
  const power = Math.max(10, Math.max(6, Number(mag || 10)) * 2.2 * (1 + (safeRank - 1) * 0.3));
  const tierWeight = Math.max(18, Math.pow(safeTier, 1.55) * 22);
  return Math.max(1, Math.round(power / tierWeight));
}

export function xpFromDamageDealt(damage) {
  return Math.max(0, Math.round(damage * 0.95));
}

export function xpFromDamageAbsorbed(absorbed) {
  return Math.max(0, Math.round(absorbed * 0.85));
}

export function xpFromHeal(effectiveHeal) {
  return Math.max(0, Math.round(effectiveHeal * 0.9));
}

export function xpFromBuffCast() {
  return 10;
}

export function xpFromDebuffCast() {
  return 12;
}

export function xpFromBuffShare(allyDamageXp) {
  return Math.round(allyDamageXp * BUFF_XP_TRANSFER_RATIO);
}

/**
 * Применяет полученный опыт герою без ограничения уровня и без потери точности (BigInt);
 * за каждый уровень +2 единых очка развития (на статы или навыки).
 */
export function applyHeroXp(hero, amount) {
  const gained = toXpBigInt(amount);
  let curXp = toXpBigInt(hero.xp);
  let levelsGained = 0;
  curXp += gained;

  let need = xpToNextLevelBigInt(hero.level);
  while (curXp >= need) {
    curXp -= need;
    hero.level += 1;
    hero.perkPoints = (hero.perkPoints || 0) + 2;
    levelsGained += 1;
    need = stepXpRequirement(need, hero.level);
  }

  hero.xp = serializeXp(curXp);
  return {
    gained: serializeXp(gained),
    levelsGained,
    newLevel: hero.level,
  };
}
