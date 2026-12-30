import {
  CASTLE_FACTIONS,
  CREATURE_SPEC_CATALOG,
  INVESTABLE_STATS,
  MAX_EXPEDITION_UNITS,
  getCastleUnitIds,
} from './constants.js';
import { applyHeroXp, calcSquadPower, xpToNextLevelBigInt } from './formulas.js';
import { createHero } from './heroes.js';
import { generateItem } from './items.js';
import { createSeededRng } from './rng.js';
import { investHeroStat, isTwoHandedWeapon } from '../state.js';
import {
  AURA_CATALOG,
  COMBAT_SKILL_CATALOG,
  MAGIC_PASSIVE_CATALOG,
  RANGED_MODES,
  SPELL_CATALOG,
  getAbilityRequirement,
  getPerkUpgradeCost,
  investPerkPoint,
  normalizeHeroPerks,
} from '../perks.js';

const RIVAL_TITLES = [
  'Братство зари',
  'Железный клин',
  'Совет мудрецов',
  'Тени перевала',
  'Стражи брода',
  'Янтарный авангард',
  'Кольцо ворона',
  'Караван клинков',
  'Башня ветров',
  'Северный дозор',
];

const RIVAL_SPECS = [
  // Соло-отряды (легко находятся, если оставить 1 героя ~135–180)
  { title: 'Дуэлянт перевала', members: [{ role: 'warrior', level: 1 }] },
  { title: 'Травница рощи', members: [{ role: 'healer', level: 1 }] },
  { title: 'Вестник знамени', members: [{ role: 'buffer', level: 1, rare: 'common' }] },
  { title: 'Клинок-одиночка', members: [{ role: 'warrior', level: 2, rare: 'uncommon' }] },

  // Малые пары (находятся, если оставить 2 героев ~270–325)
  {
    title: 'Стражи брода',
    members: [
      { role: 'warrior', level: 1 },
      { role: 'healer', level: 1 },
    ],
  },
  {
    title: 'Янтарная двойка',
    members: [
      { role: 'warrior', level: 1 },
      { role: 'buffer', level: 1 },
    ],
  },
  {
    title: 'Светлый дозор',
    members: [
      { role: 'healer', level: 1, rare: 'common' },
      { role: 'buffer', level: 1, rare: 'common' },
    ],
  },
  {
    title: 'Стальной кулак',
    members: [
      { role: 'warrior', level: 2, rare: 'common' },
      { role: 'healer', level: 1, rare: 'common' },
    ],
  },
];

const RAID_ARCHETYPES = [
  {
    id: 'knight_order',
    title: 'Орден Светлого Щита',
    faction: 'human',
    racePool: ['living'],
    roleSequence: ['warrior', 'healer', 'buffer', 'warrior', 'archer'],
    weapons: {
      warrior: ['sword', 'axe'],
      healer: ['staff'],
      buffer: ['staff', 'sword'],
      archer: ['bow'],
    },
    namePrefix: ['Сир', 'Рыцарь', 'Паладин', 'Капитан', 'Страж'],
  },
  {
    id: 'ranger_pack',
    title: 'Стрелки Дикого Бора',
    faction: 'human',
    racePool: ['living'],
    roleSequence: ['archer', 'warrior', 'archer', 'buffer', 'healer'],
    weapons: {
      archer: ['bow'],
      warrior: ['axe', 'dagger', 'sword'],
      buffer: ['bow', 'staff'],
      healer: ['staff'],
    },
    namePrefix: ['Ловчий', 'Следопыт', 'Стрелок', 'Егерь', 'Дозорный'],
  },
  {
    id: 'arcane_circle',
    title: 'Круг Четырёх Ветров',
    faction: 'elemental',
    racePool: ['living', 'elemental'],
    roleSequence: ['buffer', 'healer', 'warrior', 'archer', 'buffer'],
    weapons: {
      buffer: ['staff'],
      healer: ['staff'],
      warrior: ['sword', 'staff'],
      archer: ['bow', 'staff'],
    },
    namePrefix: ['Маг', 'Волхв', 'Чародей', 'Адепт', 'Архимаг'],
  },
  {
    id: 'balanced_company',
    title: 'Вольная Дружина',
    faction: 'human',
    racePool: ['living'],
    roleSequence: ['warrior', 'archer', 'healer', 'buffer', 'warrior'],
    weapons: {
      warrior: ['sword', 'axe', 'dagger'],
      archer: ['bow'],
      healer: ['staff'],
      buffer: ['staff', 'sword'],
    },
    namePrefix: ['Ветеран', 'Вождь', 'Сотник', 'Наёмник', 'Сотрудник'],
  },
  {
    id: 'necromancer_host',
    title: 'Ковен Пепельного Склепа',
    faction: 'undead',
    racePool: ['undead'],
    roleSequence: ['buffer', 'warrior', 'healer', 'archer', 'buffer'],
    weapons: {
      warrior: ['axe', 'sword', 'dagger'],
      buffer: ['staff'],
      healer: ['staff'],
      archer: ['bow', 'staff'],
    },
    namePrefix: ['Некромант', 'Жнец', 'Тень', 'Князь', 'Ловец'],
  },
  {
    id: 'elemental_conclave',
    title: 'Конклав Стихий',
    faction: 'elemental',
    racePool: ['elemental'],
    roleSequence: ['healer', 'buffer', 'archer', 'warrior', 'buffer'],
    weapons: {
      healer: ['staff'],
      buffer: ['staff'],
      archer: ['bow', 'staff'],
      warrior: ['axe', 'sword'],
    },
    namePrefix: ['Элементалист', 'Шторм', 'Пиромант', 'Кристалл', 'Дух'],
  },
  {
    id: 'vanguard_riders',
    title: 'Стальной Авангард',
    faction: 'human',
    racePool: ['living'],
    roleSequence: ['warrior', 'warrior', 'buffer', 'archer', 'healer'],
    weapons: {
      warrior: ['horse', 'wolf', 'bear', 'axe', 'sword'],
      buffer: ['staff', 'sword'],
      archer: ['bow'],
      healer: ['staff'],
    },
    namePrefix: ['Всадник', 'Воевода', 'Витязь', 'Берсерк', 'Клинок'],
  },
];

const HERO_FIRST_NAMES = [
  'Альрик', 'Берта', 'Вольф', 'Грегор', 'Дана', 'Ивар', 'Касса', 'Леон',
  'Мира', 'Норд', 'Орин', 'Ролан', 'Сера', 'Торн', 'Финн', 'Эльза',
  'Ярос', 'Кевин', 'Влада', 'Свен', 'Морган', 'Зара', 'Лира', 'Рейн',
];

const ROLE_STAT_PRIORITIES = {
  warrior: ['atk', 'hp', 'def', 'hp', 'atk', 'def'],
  archer: ['ranged', 'hp', 'ranged', 'def', 'mp'],
  healer: ['mag', 'mp', 'hp', 'def', 'mag'],
  buffer: ['mag', 'mp', 'hp', 'def', 'mag'],
};

const VALID_STAT_KEYS = new Set(INVESTABLE_STATS.map((s) => s.id));

function pickFrom(list, rng) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(rng() * list.length)];
}

function buildRoleAbilityCandidates(hero, faction = 'human') {
  const candidates = [];
  const role = hero?.role || 'warrior';
  const wt = hero?.mainHand?.weaponType || '';
  const isRanged = wt === 'bow';
  const isMagic = wt === 'staff' || role === 'healer' || role === 'buffer';

  if (role === 'warrior') {
    for (const id of Object.keys(COMBAT_SKILL_CATALOG)) {
      candidates.push(`combat:${id}`);
    }
    if (isRanged) {
      for (const id of Object.keys(RANGED_MODES)) candidates.push(`ranged:${id}`);
    }
  } else if (role === 'archer') {
    for (const id of Object.keys(RANGED_MODES)) candidates.push(`ranged:${id}`);
    candidates.push('combat:piercing_strike', 'combat:no_retaliation');
  } else if (role === 'healer' || role === 'buffer') {
    for (const id of Object.keys(MAGIC_PASSIVE_CATALOG)) candidates.push(`magicPassive:${id}`);
    for (const id of Object.keys(SPELL_CATALOG)) candidates.push(`spell:${id}`);
    for (const id of Object.keys(AURA_CATALOG)) candidates.push(`aura:${id}`);
  }

  // Также добавляем фракционные специализации существ (чтобы ИИ строил синергию со своим замком)
  const factionUnits = CASTLE_FACTIONS[faction] ? getCastleUnitIds(faction) : [];
  for (const uid of factionUnits.slice(0, 4)) {
    if (CREATURE_SPEC_CATALOG[uid]) candidates.push(`spec:${uid}`);
  }

  if (isMagic) {
    candidates.push('aura:valor', 'aura:bulwark', 'spell:stone_skin', 'spell:shield_shell');
  }

  // Дедупликация
  return Array.from(new Set(candidates));
}

/**
 * Автоматически распределяет свободные очки развития героя соперника (в статы и легальные навыки по уровню).
 * Используется и при генерации разнообразных соперников, и во время ходов ИИ на карте.
 */
export function autoInvestHeroPoints(hero, roleBias = null, faction = 'human', rng = Math.random) {
  if (!hero) return 0;
  normalizeHeroPerks(hero);
  const role = roleBias || hero.role || 'warrior';
  const statPool = ROLE_STAT_PRIORITIES[role] || ROLE_STAT_PRIORITIES.warrior;
  const abilityPool = buildRoleAbilityCandidates(hero, faction);

  let spentCount = 0;
  let safety = 120;
  while ((hero.perkPoints || 0) >= 1 && safety-- > 0) {
    // 55% шанс вложить в навык, если есть доступный по уровню и цене; иначе — в профильный стат
    const tryPerk = rng() < 0.55;
    let didSpend = false;

    if (tryPerk && abilityPool.length > 0) {
      const affordable = [];
      for (const bid of abilityPool) {
        const req = getAbilityRequirement(hero, bid);
        if (!req.allowed) continue;
        const cost = getPerkUpgradeCost(hero, bid);
        if (cost <= hero.perkPoints) affordable.push(bid);
      }
      if (affordable.length > 0) {
        const chosen = pickFrom(affordable, rng);
        const res = investPerkPoint(hero, chosen);
        if (res?.ok) {
          spentCount += 1;
          didSpend = true;
        }
      }
    }

    if (!didSpend) {
      const statKey = pickFrom(statPool, rng);
      if (statKey && VALID_STAT_KEYS.has(statKey)) {
        const res = investHeroStat(hero, statKey);
        if (res?.ok) {
          spentCount += 1;
          didSpend = true;
        }
      }
    }

    if (!didSpend) break;
  }
  return spentCount;
}

function pickRarityForPower(level, rng) {
  const roll = rng();
  if (level >= 16 && roll < 0.25) return 'epic';
  if (level >= 9 && roll < 0.45) return 'rare';
  if (level >= 4 && roll < 0.65) return 'uncommon';
  return 'common';
}

function equipHeroForArchetype(hero, weaponSubType, level, rng) {
  const rarity = pickRarityForPower(level, rng);
  const wep = generateItem(level, rarity, 'weapon', weaponSubType || undefined);
  if (wep) {
    hero.mainHand = { ...wep, weaponType: wep.weaponType || weaponSubType || 'sword' };
    if (isTwoHandedWeapon(hero.mainHand.weaponType)) {
      hero.offHand = { id: null, itemType: null };
    } else if (rng() < 0.72) {
      const offSub = hero.role === 'warrior' ? (rng() < 0.65 ? 'shield' : 'dagger') : 'tome';
      const off = generateItem(Math.max(1, level - 1), pickRarityForPower(Math.max(1, level - 1), rng), 'offhand', offSub);
      if (off) hero.offHand = off;
    }
  }
  if (level >= 2 || rng() < 0.5) {
    const armorSub = hero.role === 'warrior' ? 'plate' : hero.role === 'archer' ? 'leather' : 'robe';
    const armor = generateItem(level, pickRarityForPower(level, rng), 'armor', armorSub);
    if (armor) hero.armor = armor;
  }
  if (level >= 3 && rng() < 0.65) {
    const helm = generateItem(Math.max(1, level - 1), pickRarityForPower(Math.max(1, level - 1), rng), 'helmet');
    if (helm) hero.helmet = helm;
  }
  if (level >= 4 && rng() < 0.6) {
    const boots = generateItem(Math.max(1, level - 1), pickRarityForPower(Math.max(1, level - 1), rng), 'boots');
    if (boots) hero.boots = boots;
  }
}

/**
 * Генерирует разнообразный отряд соперника для вылазки «Победить соперника»,
 * откалиброванный под рейтинг игрока и выбранную сложность.
 */
export function generateRaidRival(playerPower, diffSpec = null, seed = null, usedArchetypes = []) {
  const realSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createSeededRng(realSeed);
  const diffId = Math.max(1, Math.min(10, Number(diffSpec?.id || 3)));
  const diffMult =
    diffId <= 3
      ? 0.52 + diffId * 0.14
      : Math.min(2.4, 0.94 + (diffId - 3) * 0.16);
  const jitter = 0.94 + rng() * 0.12;
  const targetPower = Math.max(120, Math.round(Math.max(110, Number(playerPower || 150)) * diffMult * jitter));

  const unusedPool = RAID_ARCHETYPES.filter((a) => !usedArchetypes.includes(a.id));
  const archetype = pickFrom(unusedPool.length > 0 ? unusedPool : RAID_ARCHETYPES, rng) || RAID_ARCHETYPES[0];

  // Подбираем число героев в отряде под бюджет рейтинга (от 1 на низком до 5 на высоком)
  let heroCount = 1;
  if (targetPower >= 1400) heroCount = Math.min(MAX_EXPEDITION_UNITS, 3 + Math.floor(rng() * 3));
  else if (targetPower >= 750) heroCount = 2 + Math.floor(rng() * 3);
  else if (targetPower >= 360) heroCount = 2 + Math.floor(rng() * 2);
  else if (targetPower >= 230) heroCount = rng() < 0.72 ? 2 : 1;
  heroCount = Math.max(1, Math.min(MAX_EXPEDITION_UNITS, heroCount));

  // Приблизительная стартовая оценка уровня под долю рейтинга на одного героя
  const perHeroTarget = Math.max(115, targetPower / heroCount);
  const startLevel =
    perHeroTarget < 190
      ? 1
      : Math.max(1, Math.min(35, Math.floor(Math.pow(Math.max(0, perHeroTarget - 125) / 42, 0.78) + 1)));

  const usedNames = new Set();
  const heroes = [];
  for (let i = 0; i < heroCount; i++) {
    const role = archetype.roleSequence[i % archetype.roleSequence.length] || 'warrior';
    const prefix = archetype.namePrefix[i % archetype.namePrefix.length] || 'Боец';
    let firstName = pickFrom(HERO_FIRST_NAMES, rng) || `Герой ${i + 1}`;
    let guard = 0;
    while (usedNames.has(firstName) && guard++ < 15) {
      firstName = pickFrom(HERO_FIRST_NAMES, rng) || `${firstName}${i}`;
    }
    usedNames.add(firstName);

    const h = createHero(role, {
      name: `${prefix} ${firstName}`,
      level: 1,
      portraitSeed: Math.floor(rng() * 5),
    });

    // Подбираем расу под архетип (например, нежить или элементали)
    const raceId = pickFrom(archetype.racePool, rng);
    if (raceId && raceId !== 'living') {
      const raceRes = investPerkPoint(h, `race:${raceId}`);
      if (!raceRes?.ok && h.perks) h.perks.raceId = raceId;
    }

    const wepChoices = archetype.weapons[role] || ['sword'];
    const wepType = pickFrom(wepChoices, rng);
    if (perHeroTarget >= 175 || startLevel >= 2) {
      equipHeroForArchetype(h, wepType, startLevel, rng);
    } else if (wepType) {
      h.mainHand = { id: `rival_def_${wepType}`, weaponType: wepType };
      if (isTwoHandedWeapon(wepType)) h.offHand = { id: null, itemType: null };
    }

    // Повышаем уровень по-настоящему через BigInt XP и вкладываем очки развития
    for (let lv = 1; lv < startLevel; lv++) {
      applyHeroXp(h, xpToNextLevelBigInt(lv));
    }
    if (perHeroTarget >= 155 || startLevel >= 2) {
      autoInvestHeroPoints(h, role, archetype.faction, rng);
    }
    heroes.push(h);
  }

  // Тонкая калибровка отряда под целевой рейтинг [0.88x .. 1.15x]
  let curPower = calcSquadPower(heroes).total;
  let calibLoops = 0;
  while (curPower < targetPower * 0.88 && calibLoops++ < 28) {
    const h = heroes[calibLoops % heroes.length];
    applyHeroXp(h, xpToNextLevelBigInt(h.level));
    autoInvestHeroPoints(h, h.role, archetype.faction, rng);
    if (calibLoops % 3 === 0) {
      const wepType = h.mainHand?.weaponType || 'sword';
      const upgraded = generateItem(h.level, pickRarityForPower(h.level, rng), 'weapon', wepType);
      if (upgraded) h.mainHand = { ...upgraded, weaponType: wepType };
    }
    curPower = calcSquadPower(heroes).total;
  }

  // Если заметно перелетели бюджет — аккуратно понижаем редкость/уровень экипировки
  let trimLoops = 0;
  while (curPower > targetPower * 1.16 && trimLoops++ < 12) {
    const h = heroes[trimLoops % heroes.length];
    const wepType = h.mainHand?.weaponType || 'sword';
    const nextLv = Math.max(1, Math.floor((h.mainHand?.level || 1) * 0.72));
    if (nextLv < (h.mainHand?.level || 1)) {
      const downgraded = generateItem(nextLv, 'common', 'weapon', wepType);
      if (downgraded) h.mainHand = { ...downgraded, weaponType: wepType };
    } else {
      h.offHand = { id: null, itemType: null };
    }
    const nextPower = calcSquadPower(heroes).total;
    if (nextPower >= curPower) break;
    curPower = nextPower;
  }

  const powerInfo = calcSquadPower(heroes);
  return {
    id: `raid_rival_${realSeed}_${archetype.id}`,
    name: archetype.title,
    faction: archetype.faction,
    archetype: archetype.id,
    heroes,
    supportUnits: [],
    powerInfo,
    power: powerInfo.total,
    rewardMetaGold: Math.round((45 + powerInfo.total * 0.28) * Math.max(0.8, Number(diffSpec?.goldRewardMult || 1))),
  };
}

/**
 * Генерирует стабильный список виртуальных соперников для прототипа подбора PvP.
 * Намеренно включает соло/дуо и умеренные отряды для подбора соперников близкого рейтинга.
 */
export function generatePvpRivals(seed = 42) {
  const rng = createSeededRng(seed);
  return RIVAL_SPECS.map((spec, idx) => {
    const heroes = spec.members.map((m, mIdx) => {
      const h = createHero(m.role, {
        name: `${RIVAL_TITLES[idx % RIVAL_TITLES.length].split(' ')[0]} ${mIdx + 1}`,
        level: m.level,
        portraitSeed: Math.floor(rng() * 5),
      });
      if (m.rare) {
        h.equipment.weapon = generateItem(m.level, m.rare, 'weapon');
      }
      if (m.level >= 3) {
        h.equipment.armor = generateItem(m.level - 1, 'common', 'armor');
      }
      return h;
    });

    const powerInfo = calcSquadPower(heroes);
    return {
      id: `rival_${seed}_${idx}`,
      name: spec.title,
      heroes,
      powerInfo,
      power: powerInfo.total,
      rewardMetaGold: Math.round(35 + powerInfo.total * 0.25),
    };
  }).sort((a, b) => a.power - b.power);
}

export function matchRivals(rivals, playerPower, tolerance) {
  if (playerPower <= 0) return [];
  return rivals
    .map((rival) => ({
      ...rival,
      diff: Math.abs(rival.power - playerPower),
      signedDiff: rival.power - playerPower,
    }))
    .filter((r) => r.diff <= tolerance)
    .sort((a, b) => a.diff - b.diff);
}
