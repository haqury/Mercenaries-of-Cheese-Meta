import { BASE_HERO_GROWTH, BASE_HERO_STATS, BUFF_XP_TRANSFER_RATIO, CREATURE_TYPES, ELEMENT_IDS, INVESTABLE_STATS, createZeroResists, getCreatureTemplate } from './constants.js';
import { countSpentPerks } from '../perks.js';
import { getHeroVisualStatBonus, getHeroWeaponDamageProfile, hasDualWieldAttack, isMountItem } from '../state.js';

export function xpToNextLevel(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  let xp = 90;
  for (let i = 2; i <= lv; i++) {
    const mult = i <= 20 ? 1.5 : Math.floor((i - 1) / 10);
    xp = Math.round(xp * mult);
    if (!Number.isFinite(xp) || xp >= Number.MAX_SAFE_INTEGER) {
      return Number.MAX_SAFE_INTEGER;
    }
  }
  return xp;
}

export function getHeroBaseStats(hero) {
  const lvBonus = Math.max(0, (hero?.level || 1) - 1);
  return {
    hp: Math.round(BASE_HERO_STATS.hp + BASE_HERO_GROWTH.hp * lvBonus),
    atk: Math.round(BASE_HERO_STATS.atk + BASE_HERO_GROWTH.atk * lvBonus),
    def: Math.round(BASE_HERO_STATS.def + BASE_HERO_GROWTH.def * lvBonus),
    ranged: Math.round(BASE_HERO_STATS.ranged + BASE_HERO_GROWTH.ranged * lvBonus),
    mag: Math.round(BASE_HERO_STATS.mag + BASE_HERO_GROWTH.mag * lvBonus),
    mp: Math.round(BASE_HERO_STATS.mp + BASE_HERO_GROWTH.mp * lvBonus),
    spd: Math.round(BASE_HERO_STATS.spd + BASE_HERO_GROWTH.spd * lvBonus),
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

/**
 * Рейтинг силы одного героя через реальную боевую эффективность:
 * нелинейная связка эффективного HP (с учётом защиты DEF/(DEF+50), лимит 99.9%)
 * и лучшей наступательной силы (атака/стрельба/магия + урон оружия и стихий),
 * умноженная на скорость, вампиризм, сопротивления, мобильность и вложенные перки.
 * Переносимые предметы (пояс/рюкзак) и базовый вклад аур добавляются линейно.
 */
export function calcHeroPower(hero) {
  const s = getHeroTotalStats(hero);
  const spentPerks = countSpentPerks(hero);
  const auraSum = hero?.perks?.auras
    ? Object.values(hero.perks.auras).reduce((a, v) => a + Math.max(0, v || 0), 0)
    : hero?.perks?.aura?.rank || 0;
  const rangedRank = hero?.perks?.ranged?.rank || 0;
  const magicRank = hero?.perks?.magic?.rank || 0;
  const meleeRank = hero?.perks?.meleeDebuff?.rank || 0;

  const mainWep = getHeroWeaponDamageProfile(hero, false);
  const offWep = hasDualWieldAttack(hero) ? getHeroWeaponDamageProfile(hero, true) : null;
  let totalPhysDmg = mainWep.physDmg + (offWep ? offWep.physDmg : 0);
  let totalFlatElem = mainWep.totalFlatElem + (offWep ? offWep.totalFlatElem : 0);
  let lifestealPct = mainWep.lifestealPct || 0;
  const gearBonus = getHeroVisualStatBonus(hero);
  let gearResSum = ELEMENT_IDS.reduce((acc, el) => acc + Math.max(0, Number(gearBonus[`res_${el}`] || 0)), 0);
  let gearMoveRange = Math.max(0, Number(gearBonus.moveRange || 0));

  // Учитываем доп. свойства на legacy hero.equipment (например, у PvP-соперников)
  const legacyEq = hero?.equipment || {};
  for (const key of ['weapon', 'armor']) {
    const it = legacyEq[key];
    if (!it || !it.stats) continue;
    totalPhysDmg += Math.max(0, Number(it.stats.physDmg || 0));
    lifestealPct += Math.max(0, Number(it.stats.lifesteal || 0));
    gearMoveRange += Math.max(0, Number(it.stats.moveRange || 0));
    for (const el of ELEMENT_IDS) {
      totalFlatElem += Math.max(0, Number(it.stats[`flat_${el}`] || 0));
      gearResSum += Math.max(0, Number(it.stats[`res_${el}`] || 0));
    }
  }

  // Все переносимые предметы отряда: пояс расходников и рюкзак героя
  let carriedItemsPower = 0;
  for (const item of hero?.belt || []) {
    if (item) carriedItemsPower += calcItemPower(item);
  }
  for (const item of hero?.backpack || []) {
    if (item) carriedItemsPower += calcItemPower(item);
  }

  // Эффективное HP с учётом процентной защиты (как в calcDamage, лимит 99.9%)
  const safeDef = Math.max(0, Number(s.def || 0));
  const mitigation = Math.min(0.999, safeDef / (safeDef + 50));
  const ehp = Math.max(1, Number(s.hp || 1)) / (1 - mitigation);

  // Основная наступательная сила + частичный вклад вторичных статов и маны
  const mainStat = Math.max(0, Number(s.atk || 0), Number(s.ranged || 0), Number(s.mag || 0));
  const totalTri = Math.max(0, Number(s.atk || 0)) + Math.max(0, Number(s.ranged || 0)) + Math.max(0, Number(s.mag || 0));
  const mainOffense = mainStat + totalPhysDmg + totalFlatElem * 1.15;
  const secOffense = Math.max(0, totalTri - mainStat) * 0.18;
  const offense = Math.max(1, mainOffense + secOffense + Math.max(0, Number(s.mp || 0)) * 0.06);

  // Боевые множители
  const spdMult = 1 + Math.max(0, Number(s.spd || 0) - 8) * 0.015;
  const lifestealMult = 1 + Math.min(0.6, Math.max(0, lifestealPct) * 0.008);
  const resAvg = gearResSum / Math.max(1, ELEMENT_IDS.length);
  const resMult = 1 + Math.min(0.6, Math.max(0, resAvg) * 0.004);
  const moveMult = 1 + Math.min(0.25, gearMoveRange * 0.035);
  const perkMult = 1 + spentPerks * 0.003;

  // Калибровка: герой 1 ур. со стартовым мечом (без доп. экипировки и перков) ≈ 145
  const POWER_EXP = 0.6;
  const BASE_RAW_LV1 = (120 / (1 - 8 / 58)) * (22 + (11 + 11) * 0.18 + 35 * 0.06) * 1.03;
  const POWER_SCALE = 145 / Math.pow(BASE_RAW_LV1, POWER_EXP);

  const combatProduct = Math.max(1, ehp * offense * spdMult * lifestealMult * resMult * moveMult);
  const combatPower = POWER_SCALE * Math.pow(combatProduct, POWER_EXP) * perkMult;

  const extraFlat =
    carriedItemsPower +
    auraSum * 10 +
    (rangedRank > 0 ? 5 : 0) +
    (magicRank > 0 ? 5 : 0) +
    (meleeRank > 0 ? 4 : 0);

  return Math.round(combatPower + extraFlat);
}

/**
 * Вес одного стартового существа поддержки / специализации (намеренно меньше веса героя).
 */
export function calcSupportUnitPower(unit) {
  const tpl = getCreatureTemplate(unit?.typeId);
  if (!tpl) return 18;
  return Math.round(18 + (tpl.hp * 0.08 + tpl.def * 0.4 + (unit.specRank || 0) * 4));
}

/**
 * Рейтинг отряда с учётом героев, перков, аур, стартовых существ специализации
 * и нелинейного штрафа за перекос силы в одного героя.
 */
export function calcSquadPower(heroes, extraUnits = []) {
  const unitsWeight = (extraUnits || []).reduce((acc, u) => acc + calcSupportUnitPower(u), 0);

  if (!heroes || heroes.length === 0) {
    return {
      sum: 0,
      unitsWeight,
      avg: 0,
      maxHeroPower: 0,
      skewPenalty: 0,
      skewRatio: 0,
      total: unitsWeight,
      perHero: [],
    };
  }

  const perHero = heroes.map((h) => ({ id: h.id, name: h.name, power: calcHeroPower(h) }));
  const sum = perHero.reduce((acc, p) => acc + p.power, 0);
  const avg = sum / perHero.length;
  const maxHeroPower = Math.max(...perHero.map((p) => p.power));

  let skewPenalty = 0;
  if (perHero.length >= 2 && avg > 0) {
    for (const p of perHero) {
      const threshold = avg * 1.1;
      if (p.power > threshold) {
        const excessRatio = (p.power - threshold) / avg;
        skewPenalty += Math.pow(excessRatio, 1.85) * avg * 1.15;
      }
    }
  }

  const roundedPenalty = Math.round(skewPenalty);
  return {
    sum,
    unitsWeight,
    avg: Math.round(avg),
    maxHeroPower,
    skewPenalty: roundedPenalty,
    skewRatio: avg > 0 ? Number((maxHeroPower / avg).toFixed(2)) : 1,
    total: sum + roundedPenalty + unitsWeight,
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
 * Применяет полученный опыт герою без ограничения уровня; за каждый уровень +4 единых очка развития (на статы или навыки).
 */
export function applyHeroXp(hero, amount) {
  const gained = Math.max(0, Math.round(amount));
  let levelsGained = 0;
  hero.xp = (hero.xp || 0) + gained;

  while (hero.xp >= xpToNextLevel(hero.level)) {
    hero.xp -= xpToNextLevel(hero.level);
    hero.level += 1;
    hero.perkPoints = (hero.perkPoints || 0) + 4;
    levelsGained += 1;
  }

  return { gained, levelsGained, newLevel: hero.level };
}
