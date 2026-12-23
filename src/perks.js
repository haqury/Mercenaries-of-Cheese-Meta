import {
  ALL_CREATURE_SPEC_IDS,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
  getCreatureSpecMeta,
} from './logic/constants.js';
import { getHexNeighbors, inHexBounds, offsetToCube } from './logic/hex.js';

export const MELEE_DEBUFF_MODES = {
  armor_crack: { id: 'armor_crack', name: 'Улучшенный удар: Раскол брони', short: 'Раскол брони', desc: 'Ближний удар снижает защиту цели', color: '#e69d45', tierRank: 1, requiredLevel: 1 },
};

export const RANGED_MODES = {
  line: {
    id: 'line',
    baseMode: 'line',
    name: 'Пробивающий выстрел I',
    short: 'Линия (1 г.)',
    desc: 'Пробивает по прямой: 1 гекс. Уровень увеличивает только урон.',
    areaSize: 1,
    tierRank: 1,
    requiredLevel: 1,
  },
  line_2: {
    id: 'line_2',
    baseMode: 'line',
    name: 'Пробивающий выстрел II',
    short: 'Линия (2 г.)',
    desc: 'Пробивает по прямой: 2 гекса. Уровень увеличивает только урон.',
    areaSize: 2,
    tierRank: 2,
    requiredLevel: 10,
  },
  line_3: {
    id: 'line_3',
    baseMode: 'line',
    name: 'Пробивающий выстрел III',
    short: 'Линия (3 г.)',
    desc: 'Пробивает по прямой: 3 гекса. Уровень увеличивает только урон.',
    areaSize: 3,
    tierRank: 3,
    requiredLevel: 20,
  },
  splash: {
    id: 'splash',
    baseMode: 'splash',
    name: 'Всплеск I (область 1)',
    short: 'Всплеск (R1)',
    desc: 'Область поражения: радиус 1 гекс. Уровень увеличивает только урон.',
    areaSize: 1,
    tierRank: 1,
    requiredLevel: 1,
  },
  splash_2: {
    id: 'splash_2',
    baseMode: 'splash',
    name: 'Всплеск II (область 2)',
    short: 'Всплеск (R2)',
    desc: 'Область поражения: радиус 2 гекса. Уровень увеличивает только урон.',
    areaSize: 2,
    tierRank: 2,
    requiredLevel: 10,
  },
  splash_3: {
    id: 'splash_3',
    baseMode: 'splash',
    name: 'Всплеск III (область 3)',
    short: 'Всплеск (R3)',
    desc: 'Область поражения: радиус 3 гекса. Уровень увеличивает только урон.',
    areaSize: 3,
    tierRank: 3,
    requiredLevel: 20,
  },
};

// Общие активные боевые способности (доступны для изучения и прокачки всем героям!)
export const COMBAT_SKILL_CATALOG = {
  taunt_strike: {
    id: 'taunt_strike',
    group: 'melee',
    name: 'Удар и провокация',
    short: 'Провокация',
    desc: 'Мощный удар (140% + 12% за ур.) + провокация и +30% брони на 2 хода',
    cooldown: 2,
    mpCost: 0,
    range: 1,
    color: '#e08b4f',
    tierRank: 1,
    requiredLevel: 1,
  },
  aimed_shot: {
    id: 'aimed_shot',
    group: 'ranged',
    name: 'Прицельный выстрел',
    short: 'Приц. выстрел',
    desc: 'Дальний выстрел (155% + 15% за ур. от Стрельбы, игнор 35% брони)',
    cooldown: 2,
    mpCost: 0,
    range: 9,
    color: '#f2b955',
    tierRank: 1,
    requiredLevel: 1,
  },
  retaliation: {
    id: 'retaliation',
    group: 'melee',
    name: 'Контрудар',
    short: 'Контрудар',
    desc: '+1 ответный контрудар в ближнем бою за раунд (прибавляет число ответов, не число ударов за один ответ).',
    passive: true,
    color: '#e5b869',
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
  },
  attack_speed: {
    id: 'attack_speed',
    group: 'melee',
    name: 'Скорость атаки',
    short: 'Скор. атаки',
    desc: 'Навык 4 ранга: +1 удар за каждую атаку героя (стоимость: 4 очка).',
    passive: true,
    color: '#f08a4b',
    tierRank: 4,
    requiredLevel: 30,
    cost: 4,
  },
  counter_frequency: {
    id: 'counter_frequency',
    group: 'melee',
    name: 'Частота атак',
    short: 'Частота атак',
    desc: 'Навык 4 ранга: +1 удар в каждом контрударе героя (стоимость: 4 очка).',
    passive: true,
    color: '#d96be0',
    tierRank: 4,
    requiredLevel: 30,
    cost: 4,
  },
  horizontal_strike: {
    id: 'horizontal_strike',
    group: 'melee',
    name: 'Горизонтальный удар',
    short: 'Гориз. удар',
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит удар по дуге — +10% урона за уровень врагам в соседних клетках.',
    passive: true,
    color: '#f2b05a',
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
  },
  piercing_strike: {
    id: 'piercing_strike',
    group: 'melee',
    name: 'Пробивающий удар I',
    short: 'Пробив. удар I',
    desc: 'Пассивный: ближняя атака (включая контрудар) пробивает на 1 гекс за целью, нанося +15% урона за уровень.',
    passive: true,
    color: '#e87654',
    pierceRange: 1,
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
  },
  piercing_strike_2: {
    id: 'piercing_strike_2',
    group: 'melee',
    name: 'Пробивающий удар II',
    short: 'Пробив. удар II',
    desc: 'Пассивный: ближняя атака (включая контрудар) пробивает на 2 гекса за целью, нанося +15% урона за уровень.',
    passive: true,
    color: '#e8614a',
    pierceRange: 2,
    tierRank: 2,
    requiredLevel: 10,
    cost: 2,
  },
  piercing_strike_3: {
    id: 'piercing_strike_3',
    group: 'melee',
    name: 'Пробивающий удар III',
    short: 'Пробив. удар III',
    desc: 'Пассивный: ближняя атака (включая контрудар) пробивает на 3 гекса за целью, нанося +15% урона за уровень.',
    passive: true,
    color: '#e8483c',
    pierceRange: 3,
    tierRank: 3,
    requiredLevel: 20,
    cost: 3,
  },
  whirlwind_strike: {
    id: 'whirlwind_strike',
    group: 'melee',
    name: 'Вихревая атака I',
    short: 'Вихрь I',
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит +5% урона за уровень всем врагам вокруг героя в радиусе 1 гекс.',
    passive: true,
    color: '#6ec8e8',
    whirlwindRadius: 1,
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
  },
  whirlwind_strike_2: {
    id: 'whirlwind_strike_2',
    group: 'melee',
    name: 'Вихревая атака II',
    short: 'Вихрь II',
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит +5% урона за уровень всем врагам вокруг героя в радиусе 2 гекса.',
    passive: true,
    color: '#52b5f0',
    whirlwindRadius: 2,
    tierRank: 2,
    requiredLevel: 10,
    cost: 2,
  },
  whirlwind_strike_3: {
    id: 'whirlwind_strike_3',
    group: 'melee',
    name: 'Вихревая атака III',
    short: 'Вихрь III',
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит +5% урона за уровень всем врагам вокруг героя в радиусе 3 гекса.',
    passive: true,
    color: '#3a9ef5',
    whirlwindRadius: 3,
    tierRank: 3,
    requiredLevel: 20,
    cost: 3,
  },
};
export const COMBAT_SKILL_IDS = Object.keys(COMBAT_SKILL_CATALOG);

export const MAGIC_SUBTYPES = {
  strike: { id: 'strike', name: 'Удар', desc: 'Прямой магический урон' },
  heal: { id: 'heal', name: 'Лечение', desc: 'Восстановление HP союзнику' },
  buff: { id: 'buff', name: 'Баф', desc: '+АТК/+ЗАЩ союзнику (25% XP от урона)' },
  debuff: { id: 'debuff', name: 'Дебаф', desc: 'Снижение брони и скорости врагу' },
};

export const SPELL_CATALOG = {
  fireball: { id: 'fireball', mode: 'strike', name: 'Огненный шар', short: 'Огн. шар', desc: 'Ударная магия: прямой огненный урон от МАГ', target: 'enemy', color: '#ff8a4d', tierRank: 1, requiredLevel: 1 },
  healing_light: { id: 'healing_light', mode: 'heal', name: 'Целительный свет', short: 'Исцеление', desc: 'Заклинание: восстановление HP союзнику от МАГ (+бонус лечения)', target: 'ally', color: '#77e29a', mpCost: 6, cooldown: 1, tierRank: 1, requiredLevel: 1 },
  war_cry: { id: 'war_cry', mode: 'buff', name: 'Боевой клич', short: 'Боевой клич', desc: 'Баф атаки и защиты союзника (25% XP от урона)', target: 'ally', color: '#8ab8f2', tierRank: 1, requiredLevel: 1 },
  weakness_curse: { id: 'weakness_curse', mode: 'debuff', name: 'Проклятие слабости', short: 'Проклятие', desc: 'Дебаф врага: -ЗАЩ, -АТК и -СКР', target: 'enemy', color: '#d295f7', tierRank: 1, requiredLevel: 1 },
  banner_power: { id: 'banner_power', mode: 'class_buff', name: 'Знамя силы', short: 'Знамя силы', desc: 'Заклинание: +35% АТК и +25% ЗАЩ союзнику на 3 хода (+5% за ур., 25% XP от урона)', target: 'ally', color: '#8ab8f2', mpCost: 6, cooldown: 1, tierRank: 1, requiredLevel: 1 },
};
export const SPELL_IDS = Object.keys(SPELL_CATALOG);

export const CLASS_SPELL_CATALOG = {
  banner_power: {
    id: 'banner_power',
    mode: 'class_buff',
    name: 'Знамя силы',
    short: 'Знамя силы',
    desc: 'Даёт союзнику +35% атаки и +25% защиты на 3 хода (6 MP, 25% XP от урона)',
    target: 'ally',
    color: '#8ab8f2',
    mpCost: 6,
    cooldown: 1,
    isClassSpell: true,
    tierRank: 1,
    requiredLevel: 1,
  },
  healing_light: {
    id: 'healing_light',
    mode: 'heal',
    name: 'Целительный свет',
    short: 'Исцеление',
    desc: 'Заклинание: восстанавливает HP союзнику от Силы магии (6 MP)',
    target: 'ally',
    color: '#77e29a',
    mpCost: 6,
    cooldown: 1,
    isClassSpell: true,
    tierRank: 1,
    requiredLevel: 1,
  },
};

export const SPELL_TIER_NAMES = {
  fireball: ['Искра огня', 'Огненная стрела', 'Огненный шар', 'Пылающий метеор', 'Огненная буря', 'Инферно'],
  healing_light: ['Касание света', 'Целительный свет', 'Луч исцеления', 'Благодать небес', 'Сияние жизни', 'Воскрешающий свет'],
  war_cry: ['Ободрение', 'Боевой клич', 'Песнь доблести', 'Гимн героев', 'Ярость титанов', 'Знамя победы'],
  weakness_curse: ['Сглаз', 'Проклятие слабости', 'Порча немощи', 'Печать упадка', 'Чума отчаяния', 'Рок забвения'],
  banner_power: ['Знамя силы', 'Знамя мощи', 'Знамя отваги', 'Стяг победы', 'Стяг титанов', 'Вечное знамя'],
};

export function getSpellTierName(spellId, level = 1) {
  const tiers = SPELL_TIER_NAMES[spellId];
  const base = SPELL_CATALOG[spellId]?.name || spellId;
  if (!tiers || !tiers.length) return base;
  const lv = Math.max(1, Math.floor(Number(level || 1)));
  if (lv <= tiers.length) return tiers[lv - 1];
  return `${tiers[tiers.length - 1]} +${lv - tiers.length}`;
}

export const AURA_MODES = {
  buff: { id: 'buff', name: 'Аура доблести', color: '#69d992' },
  debuff: { id: 'debuff', name: 'Аура страха', color: '#c480f0' },
  damage: { id: 'damage', name: 'Аура пламени', color: '#f0894a' },
};

export const AURA_CATALOG = {
  valor: { id: 'valor', family: 'valor', mode: 'buff', element: 'fire', name: 'Аура доблести I', desc: 'Баф атаки и защиты союзников. Радиус: 1 гекс (уровень усиливает эффект).', color: '#69d992', radius: 1, tierRank: 1, requiredLevel: 1 },
  valor_2: { id: 'valor_2', family: 'valor', mode: 'buff', element: 'fire', name: 'Аура доблести II', desc: 'Баф атаки и защиты союзников. Радиус: 2 гекса (уровень усиливает эффект).', color: '#69d992', radius: 2, tierRank: 2, requiredLevel: 10 },
  valor_3: { id: 'valor_3', family: 'valor', mode: 'buff', element: 'fire', name: 'Аура доблести III', desc: 'Баф атаки и защиты союзников. Радиус: 3 гекса (уровень усиливает эффект).', color: '#69d992', radius: 3, tierRank: 3, requiredLevel: 20 },
  fear: { id: 'fear', family: 'fear', mode: 'debuff', element: 'ice', name: 'Аура страха I', desc: 'Дебаф атаки и защиты врагов. Радиус: 1 гекс (уровень усиливает эффект).', color: '#c480f0', radius: 1, tierRank: 1, requiredLevel: 1 },
  fear_2: { id: 'fear_2', family: 'fear', mode: 'debuff', element: 'ice', name: 'Аура страха II', desc: 'Дебаф атаки и защиты врагов. Радиус: 2 гекса (уровень усиливает эффект).', color: '#c480f0', radius: 2, tierRank: 2, requiredLevel: 10 },
  fear_3: { id: 'fear_3', family: 'fear', mode: 'debuff', element: 'ice', name: 'Аура страха III', desc: 'Дебаф атаки и защиты врагов. Радиус: 3 гекса (уровень усиливает эффект).', color: '#c480f0', radius: 3, tierRank: 3, requiredLevel: 20 },
  flame: { id: 'flame', family: 'flame', mode: 'damage', element: 'fire', name: 'Аура пламени I', desc: 'Огненный урон по врагам. Радиус: 1 гекс (уровень усиливает урон).', color: '#f0894a', radius: 1, tierRank: 1, requiredLevel: 1 },
  flame_2: { id: 'flame_2', family: 'flame', mode: 'damage', element: 'fire', name: 'Аура пламени II', desc: 'Огненный урон по врагам. Радиус: 2 гекса (уровень усиливает урон).', color: '#f0894a', radius: 2, tierRank: 2, requiredLevel: 10 },
  flame_3: { id: 'flame_3', family: 'flame', mode: 'damage', element: 'fire', name: 'Аура пламени III', desc: 'Огненный урон по врагам. Радиус: 3 гекса (уровень усиливает урон).', color: '#f0894a', radius: 3, tierRank: 3, requiredLevel: 20 },
};
export const AURA_IDS = Object.keys(AURA_CATALOG);

export const AURA_ELEMENTS = {
  fire: { id: 'fire', name: 'Огонь', color: '#f58842' },
  ice: { id: 'ice', name: 'Лёд', color: '#73c6f5' },
  phys: { id: 'phys', name: 'Физ. тик', color: '#cfd4d8' },
};

export const GLOBAL_SKILL_CATALOG = {
  gold_income: {
    id: 'gold_income',
    name: 'Добыча золота',
    short: 'Золото/ход',
    desc: '+25 золота карты за ход на глобальной карте за уровень навыка.',
    color: '#f2ca6b',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 25,
    resource: 'gold',
  },
  wood_income: {
    id: 'wood_income',
    name: 'Заготовка дерева',
    short: 'Дерево/ход',
    desc: '+1 дерева за ход на глобальной карте за уровень навыка.',
    color: '#c49a6c',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'wood',
  },
  metal_income: {
    id: 'metal_income',
    name: 'Добыча металла',
    short: 'Металл/ход',
    desc: '+1 металла за ход на глобальной карте за уровень навыка.',
    color: '#a5b6c9',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'metal',
  },
  map_speed: {
    id: 'map_speed',
    name: 'Походный шаг',
    short: 'Скорость карты',
    desc: '+2 к дальности перемещения за ход на глобальной карте за уровень навыка.',
    color: '#6ec495',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 2,
  },
  hp_regen: {
    id: 'hp_regen',
    name: 'Регенерация ХП',
    short: 'Реген ХП/ход',
    desc: '+1 к восстановлению HP героя за ход на глобальной карте за уровень навыка.',
    color: '#ef8a84',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
  },
  mp_regen: {
    id: 'mp_regen',
    name: 'Регенерация маны',
    short: 'Реген MP/ход',
    desc: '+1 к восстановлению MP героя за ход на глобальной карте за уровень навыка.',
    color: '#7ab4f5',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
  },
  necromancy: {
    id: 'necromancy',
    name: 'Некромантия',
    short: 'Некромантия',
    desc: 'После победы 1% убитых существ за уровень (округляется в большую сторону) возрождаются в виде скелетов.',
    color: '#6ad9cf',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    unit: '%',
  },
};
export const GLOBAL_SKILL_IDS = Object.keys(GLOBAL_SKILL_CATALOG);

export const PERK_BRANCHES = [
  { id: 'meleeDebuff', name: 'Ближние атаки+', desc: 'Дебаф при ближнем ударе (раскол брони)' },
  { id: 'ranged', name: 'Дальние атаки', desc: 'Линия или всплеск по площади (размер зависит от ранга: I — 1 г., II с ур. 10 — 2 г., III с ур. 20 — 3 г.)' },
  { id: 'magic', name: 'Магия', desc: 'Заклинание: каждое повышение уровня даёт новое название' },
  { id: 'aura', name: 'Ауры', desc: 'Пассивная аура: уровень усиливает эффект; радиус зависит от ранга (I — 1 г., II с ур. 10 — 2 г., III с ур. 20 — 3 г.)' },
  { id: 'creatureSpec', name: 'Специализация', desc: '+1 к лимиту вида (ранг = ур. существа, мин. ур. героя = 10 × (ранг − 1))' },
];

export function createDefaultPerks() {
  const creatureSpecs = {};
  for (const id of ALL_CREATURE_SPEC_IDS) creatureSpecs[id] = 0;
  const rangedSkills = {};
  for (const id of Object.keys(RANGED_MODES)) rangedSkills[id] = 0;
  const auras = {};
  for (const id of AURA_IDS) auras[id] = 0;
  const globalSkills = {};
  for (const id of GLOBAL_SKILL_IDS) globalSkills[id] = 0;
  const combatSkills = {};
  for (const id of COMBAT_SKILL_IDS) combatSkills[id] = 0;

  return {
    standard: 0,
    meleeSkills: { armor_crack: 0 },
    rangedSkills,
    combatSkills,
    spells: { fireball: 0, healing_light: 0, war_cry: 0, weakness_curse: 0, banner_power: 0 },
    auras,
    creatureSpecs,
    globalSkills,
    // Синхронизируемые поля совместимости со старым боевым и рендер-кодом
    meleeDebuff: { rank: 0, mode: 'armor_crack' },
    ranged: { rank: 0, mode: 'line' },
    magic: { rank: 0, mode: 'strike' },
    aura: { rank: 0, mode: 'buff', element: 'fire', radius: 1, id: 'valor' },
    creatureSpec: { rank: 0, unitTypeId: 'banner_guard' },
  };
}

function spellIdFromMode(mode) {
  if (mode === 'heal') return 'healing_light';
  if (mode === 'buff') return 'war_cry';
  if (mode === 'debuff') return 'weakness_curse';
  return 'fireball';
}

function auraIdFromMode(mode) {
  if (mode === 'debuff') return 'fear';
  if (mode === 'damage') return 'flame';
  return 'valor';
}

export function syncLegacyPerkFields(perks) {
  // meleeDebuff <- лучший ранг из meleeSkills
  let bestMeleeMode = perks.meleeDebuff?.mode || 'armor_crack';
  let bestMeleeRank = 0;
  for (const [k, r] of Object.entries(perks.meleeSkills || {})) {
    if (!MELEE_DEBUFF_MODES[k]) continue;
    if (r > bestMeleeRank || (r === bestMeleeRank && k === bestMeleeMode)) {
      bestMeleeRank = r;
      bestMeleeMode = k;
    }
  }
  perks.meleeDebuff = { rank: bestMeleeRank, mode: MELEE_DEBUFF_MODES[bestMeleeMode] ? bestMeleeMode : 'armor_crack' };

  // ranged <- лучший уровень из rangedSkills
  let bestRangedMode = perks.ranged?.mode || 'line';
  let bestRangedRank = 0;
  for (const [k, r] of Object.entries(perks.rangedSkills || {})) {
    if (!RANGED_MODES[k]) continue;
    if (r > bestRangedRank || (r === bestRangedRank && k === bestRangedMode)) {
      bestRangedRank = r;
      bestRangedMode = k;
    }
  }
  perks.ranged = { rank: bestRangedRank, mode: RANGED_MODES[bestRangedMode] ? bestRangedMode : 'line' };

  // magic <- лучшее заклинание из spells
  let bestSpellId = spellIdFromMode(perks.magic?.mode);
  let bestSpellRank = 0;
  for (const [id, r] of Object.entries(perks.spells || {})) {
    if (r > bestSpellRank || (r === bestSpellRank && id === bestSpellId)) {
      bestSpellRank = r;
      bestSpellId = id;
    }
  }
  perks.magic = { rank: bestSpellRank, mode: SPELL_CATALOG[bestSpellId]?.mode || 'strike' };

  // aura <- лучшая аура из auras
  let bestAuraId = auraIdFromMode(perks.aura?.mode);
  let bestAuraRank = 0;
  for (const [id, r] of Object.entries(perks.auras || {})) {
    if (r > bestAuraRank || (r === bestAuraRank && id === bestAuraId)) {
      bestAuraRank = r;
      bestAuraId = id;
    }
  }
  const auraMeta = AURA_CATALOG[bestAuraId] || AURA_CATALOG.valor;
  perks.aura = {
    rank: bestAuraRank,
    mode: auraMeta.mode,
    element: auraMeta.element,
    radius: auraMeta.radius || auraMeta.tierRank || 1,
    id: auraMeta.id,
  };

  // creatureSpec <- лучший ранг из creatureSpecs
  let bestSpecId = perks.creatureSpec?.unitTypeId || 'banner_guard';
  let bestSpecRank = 0;
  for (const [id, r] of Object.entries(perks.creatureSpecs || {})) {
    if (r > bestSpecRank || (r === bestSpecRank && id === bestSpecId)) {
      bestSpecRank = r;
      bestSpecId = id;
    }
  }
  perks.creatureSpec = {
    rank: bestSpecRank,
    unitTypeId: getCreatureSpecMeta(bestSpecId) ? bestSpecId : 'banner_guard',
  };
}

export function normalizeHeroPerks(hero) {
  const def = createDefaultPerks();
  const cur = hero.perks || {};

  const meleeSkills = {
    armor_crack: Math.max(0, Number(cur.meleeSkills?.armor_crack || 0)),
  };
  const legacyMeleeRefund =
    Math.max(0, Math.floor(Number(cur.meleeSkills?.weakness || 0))) +
    Math.max(0, Math.floor(Number(cur.meleeSkills?.slow || 0)));
  if (!cur.meleeSkills && (cur.meleeDebuff?.rank || 0) > 0) {
    const m = MELEE_DEBUFF_MODES[cur.meleeDebuff.mode] ? cur.meleeDebuff.mode : 'armor_crack';
    meleeSkills[m] = Math.max(meleeSkills[m], Math.floor(Number(cur.meleeDebuff.rank || 0)));
  }

  const legacyStandardRefund = Math.max(0, Math.floor(Number(cur.standard || 0)));
  const legacySingleRefund = Math.max(0, Math.floor(Number(cur.rangedSkills?.single || 0)));
  const rangedSkills = {};
  for (const id of Object.keys(RANGED_MODES)) {
    rangedSkills[id] = Math.max(0, Number(cur.rangedSkills?.[id] || 0));
  }
  let legacyRangedRefund = legacySingleRefund + legacyStandardRefund + legacyMeleeRefund;
  if (!cur.rangedSkills && (cur.ranged?.rank || 0) > 0) {
    if (RANGED_MODES[cur.ranged.mode]) {
      rangedSkills[cur.ranged.mode] = Math.max(rangedSkills[cur.ranged.mode], Math.floor(Number(cur.ranged.rank || 0)));
    } else {
      legacyRangedRefund += Math.floor(Number(cur.ranged.rank || 0));
    }
  }

  const combatSkills = {};
  for (const id of COMBAT_SKILL_IDS) {
    combatSkills[id] = Math.max(0, Math.floor(Number(cur.combatSkills?.[id] || 0)));
  }

  const spells = {
    fireball: Math.max(0, Number(cur.spells?.fireball || 0)),
    healing_light: Math.max(0, Number(cur.spells?.healing_light || 0)),
    war_cry: Math.max(0, Number(cur.spells?.war_cry || 0)),
    weakness_curse: Math.max(0, Number(cur.spells?.weakness_curse || 0)),
    banner_power: Math.max(0, Number(cur.spells?.banner_power || 0)),
  };
  if (!cur.spells && (cur.magic?.rank || 0) > 0) {
    const sid = spellIdFromMode(cur.magic.mode);
    spells[sid] = Math.max(spells[sid], Math.floor(Number(cur.magic.rank || 0)));
  }

  const auras = {};
  for (const id of AURA_IDS) {
    auras[id] = Math.max(0, Number(cur.auras?.[id] || 0));
  }
  if (!cur.auras && (cur.aura?.rank || 0) > 0) {
    const aid = auraIdFromMode(cur.aura.mode);
    auras[aid] = Math.max(auras[aid], Math.floor(Number(cur.aura.rank || 0)));
  }

  const creatureSpecs = {};
  for (const id of ALL_CREATURE_SPEC_IDS) {
    creatureSpecs[id] = Math.max(0, Number(cur.creatureSpecs?.[id] || 0));
  }
  // Сохраняем ключи любых будущих специализаций из старых/новых сейвов
  if (cur.creatureSpecs && typeof cur.creatureSpecs === 'object') {
    for (const [id, val] of Object.entries(cur.creatureSpecs)) {
      if (!(id in creatureSpecs)) {
        creatureSpecs[id] = Math.max(0, Number(val || 0));
      }
    }
  }
  if (!cur.creatureSpecs && (cur.creatureSpec?.rank || 0) > 0) {
    const uid = getCreatureSpecMeta(cur.creatureSpec.unitTypeId) ? cur.creatureSpec.unitTypeId : 'banner_guard';
    creatureSpecs[uid] = Math.max(creatureSpecs[uid] || 0, Math.floor(Number(cur.creatureSpec.rank || 0)));
  }

  const globalSkills = {};
  for (const id of GLOBAL_SKILL_IDS) {
    globalSkills[id] = Math.max(0, Math.floor(Number(cur.globalSkills?.[id] || 0)));
  }

  hero.perks = {
    standard: 0,
    meleeSkills,
    rangedSkills,
    combatSkills,
    spells,
    auras,
    creatureSpecs,
    globalSkills,
    meleeDebuff: {
      rank: 0,
      mode: MELEE_DEBUFF_MODES[cur.meleeDebuff?.mode] ? cur.meleeDebuff.mode : def.meleeDebuff.mode,
    },
    ranged: {
      rank: 0,
      mode: RANGED_MODES[cur.ranged?.mode] ? cur.ranged.mode : def.ranged.mode,
    },
    magic: {
      rank: 0,
      mode: MAGIC_SUBTYPES[cur.magic?.mode] ? cur.magic.mode : def.magic.mode,
    },
    aura: {
      rank: 0,
      mode: AURA_MODES[cur.aura?.mode] ? cur.aura.mode : def.aura.mode,
      element: AURA_ELEMENTS[cur.aura?.element] ? cur.aura.element : def.aura.element,
    },
    creatureSpec: {
      rank: 0,
      unitTypeId: getCreatureSpecMeta(cur.creatureSpec?.unitTypeId)
        ? cur.creatureSpec.unitTypeId
        : def.creatureSpec.unitTypeId,
    },
  };

  syncLegacyPerkFields(hero.perks);

  const spent = countSpentPerks(hero);
  const earnedByLevel = Math.max(0, (hero.level || 1) - 1);
  if (typeof hero.perkPoints !== 'number' || Number.isNaN(hero.perkPoints)) {
    hero.perkPoints = Math.max(0, earnedByLevel - spent);
  }
  if (legacyRangedRefund > 0) {
    hero.perkPoints += legacyRangedRefund;
  }
  hero.perkPoints = Math.max(0, Math.floor(hero.perkPoints));
  if (typeof hero.postedInCastle !== 'boolean') {
    hero.postedInCastle = false;
  }
  return hero;
}

export function countSpentPerks(hero) {
  const p = hero?.perks;
  if (!p) return 0;
  if (p.meleeSkills || p.rangedSkills || p.spells || p.auras || p.creatureSpecs || p.globalSkills) {
    const sumObj = (o) => Object.values(o || {}).reduce((a, v) => a + Math.max(0, Number(v || 0)), 0);
    const combatSpent = Object.entries(p.combatSkills || {}).reduce((a, [id, v]) => {
      const rank = Math.max(0, Number(v || 0));
      const cost = Math.max(1, Math.floor(Number(COMBAT_SKILL_CATALOG[id]?.cost || 1)));
      return a + rank * cost;
    }, 0);
    return (
      sumObj(p.meleeSkills) +
      sumObj(p.rangedSkills) +
      combatSpent +
      sumObj(p.spells) +
      sumObj(p.auras) +
      sumObj(p.creatureSpecs) +
      sumObj(p.globalSkills)
    );
  }
  return (
    (p.meleeDebuff?.rank || 0) +
    (p.ranged?.rank || 0) +
    (p.magic?.rank || 0) +
    (p.aura?.rank || 0) +
    (p.creatureSpec?.rank || 0)
  );
}

/**
 * Проверяет, доступен ли герою выбранный навык/заклинание/специализация по уровню.
 * Для всех специализаций: ранг = уровень существа, необходимый уровень героя = 10 × (ранг − 1).
 */
export function getAbilityRequirement(hero, branchId) {
  const heroLv = Math.max(1, Number(hero?.level || 1));
  if (branchId.startsWith('combat:')) {
    const meta = COMBAT_SKILL_CATALOG[branchId.slice(7)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('melee:')) {
    const meta = MELEE_DEBUFF_MODES[branchId.slice(6)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('ranged:')) {
    const meta = RANGED_MODES[branchId.slice(7)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('spell:')) {
    const meta = SPELL_CATALOG[branchId.slice(6)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('global:')) {
    const meta = GLOBAL_SKILL_CATALOG[branchId.slice(7)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('aura:')) {
    const meta = AURA_CATALOG[branchId.slice(5)];
    const req = meta?.requiredLevel || 1;
    return { allowed: heroLv >= req, requiredLevel: req, tierRank: meta?.tierRank || 1 };
  }
  if (branchId.startsWith('spec:')) {
    const meta = getCreatureSpecMeta(branchId.slice(5));
    const tierRank = Math.max(1, Math.floor(Number(meta?.tierRank || meta?.creatureLevel || 1)));
    const req = meta?.requiredHeroLevel || Math.max(1, 10 * (tierRank - 1));
    return {
      allowed: heroLv >= req,
      requiredLevel: req,
      tierRank,
      creatureLevel: tierRank,
      kind: meta?.kind || 'support',
    };
  }
  return { allowed: true, requiredLevel: 1, tierRank: 1 };
}

export function getPerkUpgradeCost(hero, branchId) {
  if (!branchId) return 1;
  if (branchId.startsWith('combat:')) {
    const key = branchId.slice(7);
    const meta = COMBAT_SKILL_CATALOG[key];
    return Math.max(1, Math.floor(Number(meta?.cost || 1)));
  }
  if (branchId.startsWith('spec:')) {
    const key = branchId.slice(5);
    const meta = getCreatureSpecMeta(key);
    return Math.max(1, Math.floor(Number(meta?.tierRank || meta?.creatureLevel || 1)));
  }
  if (branchId === 'creatureSpec') {
    const uid = hero?.perks?.creatureSpec?.unitTypeId || 'banner_guard';
    return getPerkUpgradeCost(hero, `spec:${uid}`);
  }
  return 1;
}

/**
 * Прокачивает конкретный пункт развития (как старые ветки, так и отдельные
 * заклинания, ауры, удары, выстрелы и специализации через 'category:subId').
 */
export function investPerkPoint(hero, branchId) {
  normalizeHeroPerks(hero);
  const cost = getPerkUpgradeCost(hero, branchId);
  if (hero.perkPoints < cost) {
    return { ok: false, reason: `Недостаточно очков развития (нужно ${cost}, есть ${hero.perkPoints || 0}).` };
  }

  const req = getAbilityRequirement(hero, branchId);
  if (!req.allowed) {
    return {
      ok: false,
      reason: `Требуется уровень героя ≥ ${req.requiredLevel}${req.tierRank ? ` (ранг ${req.tierRank}, 10×(${req.tierRank}−1))` : ''}.`,
    };
  }

  if (branchId === 'standard') {
    return { ok: false, reason: 'Способность «Стандартный бой» удалена.' };
  } else if (branchId.startsWith('combat:')) {
    const key = branchId.slice(7);
    if (!COMBAT_SKILL_CATALOG[key]) return { ok: false, reason: 'Неизвестная способность.' };
    hero.perks.combatSkills[key] = (hero.perks.combatSkills[key] || 0) + 1;
  } else if (branchId.startsWith('melee:')) {
    const key = branchId.slice(6);
    if (!MELEE_DEBUFF_MODES[key]) return { ok: false, reason: 'Неизвестный удар.' };
    hero.perks.meleeSkills[key] = (hero.perks.meleeSkills[key] || 0) + 1;
    hero.perks.meleeDebuff.mode = key;
  } else if (branchId.startsWith('ranged:')) {
    const key = branchId.slice(7);
    if (!RANGED_MODES[key]) return { ok: false, reason: 'Неизвестный выстрел.' };
    hero.perks.rangedSkills[key] = (hero.perks.rangedSkills[key] || 0) + 1;
    hero.perks.ranged.mode = key;
  } else if (branchId.startsWith('spell:')) {
    const key = branchId.slice(6);
    if (!SPELL_CATALOG[key]) return { ok: false, reason: 'Неизвестное заклинание.' };
    hero.perks.spells[key] = (hero.perks.spells[key] || 0) + 1;
    if (SPELL_CATALOG[key].mode !== 'class_buff') {
      hero.perks.magic.mode = SPELL_CATALOG[key].mode;
    }
  } else if (branchId.startsWith('aura:')) {
    const key = branchId.slice(5);
    if (!AURA_CATALOG[key]) return { ok: false, reason: 'Неизвестная аура.' };
    hero.perks.auras[key] = (hero.perks.auras[key] || 0) + 1;
    hero.perks.aura.mode = AURA_CATALOG[key].mode;
    hero.perks.aura.element = AURA_CATALOG[key].element;
  } else if (branchId.startsWith('global:')) {
    const key = branchId.slice(7);
    if (!GLOBAL_SKILL_CATALOG[key]) return { ok: false, reason: 'Неизвестный навык глобальной карты.' };
    if (!hero.perks.globalSkills) hero.perks.globalSkills = {};
    hero.perks.globalSkills[key] = (hero.perks.globalSkills[key] || 0) + 1;
  } else if (branchId.startsWith('spec:')) {
    const key = branchId.slice(5);
    const meta = getCreatureSpecMeta(key);
    if (!meta) return { ok: false, reason: 'Неизвестный вид существа.' };
    hero.perks.creatureSpecs[key] = (hero.perks.creatureSpecs[key] || 0) + 1;
    hero.perks.creatureSpec.unitTypeId = key;
  } else if (branchId === 'meleeDebuff') {
    const m = hero.perks.meleeDebuff.mode || 'armor_crack';
    hero.perks.meleeSkills[m] = (hero.perks.meleeSkills[m] || 0) + 1;
  } else if (branchId === 'ranged') {
    const m = RANGED_MODES[hero.perks.ranged.mode] ? hero.perks.ranged.mode : 'line';
    hero.perks.rangedSkills[m] = (hero.perks.rangedSkills[m] || 0) + 1;
  } else if (branchId === 'magic') {
    const sid = spellIdFromMode(hero.perks.magic.mode);
    hero.perks.spells[sid] = (hero.perks.spells[sid] || 0) + 1;
  } else if (branchId === 'aura') {
    const aid = auraIdFromMode(hero.perks.aura.mode);
    hero.perks.auras[aid] = (hero.perks.auras[aid] || 0) + 1;
  } else if (branchId === 'creatureSpec') {
    const uid = hero.perks.creatureSpec.unitTypeId || 'banner_guard';
    const specReq = getAbilityRequirement(hero, `spec:${uid}`);
    if (!specReq.allowed) {
      return { ok: false, reason: `Требуется уровень героя ≥ ${specReq.requiredLevel} (ранг ${specReq.tierRank}, 10×(${specReq.tierRank}−1)).` };
    }
    hero.perks.creatureSpecs[uid] = (hero.perks.creatureSpecs[uid] || 0) + 1;
  } else {
    return { ok: false, reason: 'Неизвестная ветка перков.' };
  }

  syncLegacyPerkFields(hero.perks);
  hero.perkPoints -= cost;
  return { ok: true, cost };
}

/**
 * Бесплатно открывает 1 ранг стартовой способности при найме героя в конструкторе.
 */
export function grantStartingAbility(hero, abilityId) {
  normalizeHeroPerks(hero);
  if (!abilityId) return false;
  const saved = hero.perkPoints;
  hero.perkPoints = Math.max(1, getPerkUpgradeCost(hero, abilityId));
  const res = investPerkPoint(hero, abilityId);
  hero.perkPoints = saved;
  return res.ok;
}

export function setPerkOption(hero, branchId, field, value) {
  normalizeHeroPerks(hero);
  if (branchId === 'meleeDebuff' && field === 'mode' && MELEE_DEBUFF_MODES[value]) {
    hero.perks.meleeDebuff.mode = value;
    syncLegacyPerkFields(hero.perks);
    return true;
  }
  if (branchId === 'ranged' && field === 'mode' && RANGED_MODES[value]) {
    hero.perks.ranged.mode = value;
    syncLegacyPerkFields(hero.perks);
    return true;
  }
  if (branchId === 'magic' && field === 'mode' && MAGIC_SUBTYPES[value]) {
    hero.perks.magic.mode = value;
    syncLegacyPerkFields(hero.perks);
    return true;
  }
  if (branchId === 'aura' && field === 'mode' && AURA_MODES[value]) {
    hero.perks.aura.mode = value;
    syncLegacyPerkFields(hero.perks);
    return true;
  }
  if (branchId === 'aura' && field === 'element' && AURA_ELEMENTS[value]) {
    hero.perks.aura.element = value;
    return true;
  }
  if (branchId === 'creatureSpec' && field === 'unitTypeId' && getCreatureSpecMeta(value)) {
    hero.perks.creatureSpec.unitTypeId = value;
    syncLegacyPerkFields(hero.perks);
    return true;
  }
  return false;
}

export function getHeroActiveAuras(heroOrUnit) {
  const p = heroOrUnit?.perks;
  if (!p) return [];
  if (p.auras) {
    return AURA_IDS.filter((id) => (p.auras[id] || 0) > 0).map((id) => ({
      ...AURA_CATALOG[id],
      rank: p.auras[id],
    }));
  }
  if (p.aura?.rank > 0) {
    const id = auraIdFromMode(p.aura.mode);
    return [{ ...AURA_CATALOG[id], mode: p.aura.mode, element: p.aura.element || 'fire', rank: p.aura.rank }];
  }
  return [];
}

export function getHeroUnlockedSpells(heroOrUnit) {
  const out = [];
  const added = new Set();
  const p = heroOrUnit?.perks;

  if (p?.spells) {
    for (const id of SPELL_IDS) {
      const rank = Math.max(0, Number(p.spells[id] || 0));
      if (rank > 0) {
        added.add(id);
        out.push({
          ...SPELL_CATALOG[id],
          name: getSpellTierName(id, rank),
          short: getSpellTierName(id, rank),
          rank,
        });
      }
    }
  } else if (p?.magic?.rank > 0) {
    const id = spellIdFromMode(p.magic.mode);
    const rank = p.magic.rank;
    added.add(id);
    out.push({
      ...SPELL_CATALOG[id],
      name: getSpellTierName(id, rank),
      short: getSpellTierName(id, rank),
      rank,
    });
  }

  return out;
}

export function getHeroCombatPassiveBonuses(heroOrUnit) {
  const cs = heroOrUnit?.perks?.combatSkills || {};
  const toLv = (v) => Math.max(0, Math.floor(Number(v || 0)));
  const piercingTiers = ['piercing_strike', 'piercing_strike_2', 'piercing_strike_3']
    .map((id) => ({
      id,
      range: COMBAT_SKILL_CATALOG[id].pierceRange || 1,
      level: toLv(cs[id]),
    }))
    .filter((t) => t.level > 0);
  const whirlwindTiers = ['whirlwind_strike', 'whirlwind_strike_2', 'whirlwind_strike_3']
    .map((id) => ({
      id,
      radius: COMBAT_SKILL_CATALOG[id].whirlwindRadius || 1,
      level: toLv(cs[id]),
    }))
    .filter((t) => t.level > 0);
  return {
    retaliationBonus: toLv(cs.retaliation),
    extraAttackHits: toLv(cs.attack_speed),
    extraCounterHits: toLv(cs.counter_frequency),
    horizontalStrikeLevel: toLv(cs.horizontal_strike),
    piercingTiers,
    whirlwindTiers,
  };
}

export function getHeroUnlockedCombatSkills(heroOrUnit) {
  const out = [];
  const p = heroOrUnit?.perks;
  if (p?.combatSkills) {
    for (const id of COMBAT_SKILL_IDS) {
      const meta = COMBAT_SKILL_CATALOG[id];
      if (!meta || meta.passive) continue;
      const rank = Math.max(0, Number(p.combatSkills[id] || 0));
      if (rank > 0) {
        out.push({ ...meta, rank });
      }
    }
  }
  return out;
}

export function getHeroUnlockedRanged(heroOrUnit) {
  const p = heroOrUnit?.perks;
  if (!p) return [];
  if (p.rangedSkills) {
    return Object.keys(RANGED_MODES)
      .filter((id) => (p.rangedSkills[id] || 0) > 0)
      .map((id) => ({ ...RANGED_MODES[id], rank: p.rangedSkills[id] }));
  }
  if (p.ranged?.rank > 0 && RANGED_MODES[p.ranged.mode]) {
    const id = p.ranged.mode;
    return [{ ...RANGED_MODES[id], rank: p.ranged.rank }];
  }
  return [];
}

export function getAuraRadius(auraPerk) {
  if (!auraPerk || auraPerk.rank <= 0) return 0;
  if (typeof auraPerk.radius === 'number' && auraPerk.radius > 0) {
    return Math.min(6, Math.max(1, Math.floor(auraPerk.radius)));
  }
  if (auraPerk.id && AURA_CATALOG[auraPerk.id]?.radius) {
    return AURA_CATALOG[auraPerk.id].radius;
  }
  if (typeof auraPerk.tierRank === 'number' && auraPerk.tierRank > 0) {
    return Math.min(6, Math.max(1, Math.floor(auraPerk.tierRank)));
  }
  return 1;
}

export function getAuraColor(auraPerk) {
  if (!auraPerk || auraPerk.rank <= 0) return 'rgba(242,202,107,0.2)';
  if (auraPerk.mode === 'buff') return 'rgba(104, 219, 145, 0.85)';
  if (auraPerk.mode === 'debuff') return 'rgba(196, 128, 240, 0.88)';
  const el = AURA_ELEMENTS[auraPerk.element] || AURA_ELEMENTS.fire;
  return el.color;
}

export function getMeleeDebuffSpec(meleePerk, forcedMode = null) {
  const mode = forcedMode || meleePerk?.mode || 'armor_crack';
  const r = meleePerk?.rank || 0;
  if (r <= 0 || mode !== 'armor_crack') return null;
  const turns = 1 + Math.floor(r / 2);
  return {
    type: 'perk_armor_crack',
    label: 'Раскол брони',
    defPct: Math.min(0.55, 0.12 + r * 0.06),
    atkPct: 0,
    spdFlat: 0,
    turns,
  };
}

export function getRangedModeBase(rangedPerkOrId) {
  const id = typeof rangedPerkOrId === 'string' ? rangedPerkOrId : rangedPerkOrId?.id || rangedPerkOrId?.mode;
  if (typeof rangedPerkOrId === 'object' && (rangedPerkOrId?.baseMode === 'line' || rangedPerkOrId?.baseMode === 'splash')) {
    return rangedPerkOrId.baseMode;
  }
  if (id && RANGED_MODES[id]?.baseMode) return RANGED_MODES[id].baseMode;
  if (id && String(id).startsWith('splash')) return 'splash';
  return 'line';
}

export function getRangedAreaSize(rangedPerkOrId) {
  const id = typeof rangedPerkOrId === 'string' ? rangedPerkOrId : rangedPerkOrId?.id || rangedPerkOrId?.mode;
  if (typeof rangedPerkOrId === 'object' && typeof rangedPerkOrId?.areaSize === 'number' && rangedPerkOrId.areaSize > 0) {
    return Math.min(6, Math.max(1, Math.floor(rangedPerkOrId.areaSize)));
  }
  if (id && RANGED_MODES[id]?.areaSize) return RANGED_MODES[id].areaSize;
  if (typeof rangedPerkOrId === 'object' && typeof rangedPerkOrId?.tierRank === 'number' && rangedPerkOrId.tierRank > 0) {
    return Math.min(6, Math.max(1, Math.floor(rangedPerkOrId.tierRank)));
  }
  return 1;
}

export function getRangedDamageMult(rangedPerk) {
  const r = Math.max(1, rangedPerk?.rank || 1);
  const baseMode = getRangedModeBase(rangedPerk);
  if (baseMode === 'line') return 0.62 + r * 0.09;
  if (baseMode === 'splash') return 0.54 + r * 0.08;
  return 0.88 + r * 0.12;
}

export function getMagicCooldown(magicPerk) {
  return (magicPerk?.rank || 0) >= 4 ? 1 : 2;
}

function cubeToOffset(x, z) {
  const r = z;
  const q = x + (z - (z & 1)) / 2;
  return { q, r };
}

function cubeRound(fx, fy, fz) {
  let rx = Math.round(fx);
  let ry = Math.round(fy);
  let rz = Math.round(fz);
  const dx = Math.abs(rx - fx);
  const dy = Math.abs(ry - fy);
  const dz = Math.abs(rz - fz);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

export function getRangedAffectedHexes(attacker, target, rangedPerk) {
  const baseMode = getRangedModeBase(rangedPerk);
  const fixedSize = getRangedAreaSize(rangedPerk);

  if (baseMode === 'splash') {
    // Фиксированный радиус по рангу способности (I = 1, II = 2, III = 3); уровень увеличивает только урон.
    const radius = fixedSize;
    const out = [{ q: target.q, r: target.r }];
    const visited = new Set([`${target.q},${target.r}`]);
    let frontier = [{ q: target.q, r: target.r }];
    for (let step = 0; step < radius; step++) {
      const next = [];
      for (const cur of frontier) {
        for (const n of getHexNeighbors(cur.q, cur.r)) {
          if (!inHexBounds(n.q, n.r)) continue;
          const k = `${n.q},${n.r}`;
          if (!visited.has(k)) {
            visited.add(k);
            out.push(n);
            next.push(n);
          }
        }
      }
      frontier = next;
    }
    return out;
  }

  // Пробивающий выстрел (линия): фиксированная длина по рангу (I = 1, II = 2, III = 3); уровень увеличивает только урон.
  const maxLen = fixedSize;
  const ac = offsetToCube(attacker.q, attacker.r);
  const tc = offsetToCube(target.q, target.r);
  const vx = tc.x - ac.x;
  const vy = tc.y - ac.y;
  const vz = tc.z - ac.z;
  const dist = Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz), 1);
  const dx = vx / dist;
  const dy = vy / dist;
  const dz = vz / dist;

  const out = [];
  const seen = new Set();
  for (let step = 0; step < maxLen; step++) {
    const c = cubeRound(tc.x + dx * step, tc.y + dy * step, tc.z + dz * step);
    const off = cubeToOffset(c.x, c.z);
    if (!inHexBounds(off.q, off.r)) break;
    const key = `${off.q},${off.r}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(off);
    }
  }
  return out;
}

/**
 * Гексы дуги «Горизонтального удара»: соседние одновременно с атакующим и целью.
 */
export function getMeleeArcHexes(attacker, target) {
  const aNeighbors = new Set(getHexNeighbors(attacker.q, attacker.r).map((n) => `${n.q},${n.r}`));
  return getHexNeighbors(target.q, target.r).filter(
    (n) => aNeighbors.has(`${n.q},${n.r}`) && !(n.q === attacker.q && n.r === attacker.r)
  );
}

/**
 * Гексы позади цели для «Пробивающего удара» (от 1 до range гексов строго за целью).
 */
export function getMeleePierceHexes(attacker, target, range = 1) {
  const maxLen = Math.max(0, Math.floor(Number(range || 0)));
  if (maxLen <= 0) return [];
  const ac = offsetToCube(attacker.q, attacker.r);
  const tc = offsetToCube(target.q, target.r);
  const dx = tc.x - ac.x;
  const dy = tc.y - ac.y;
  const dz = tc.z - ac.z;
  const dist = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  if (dist !== 1) return [];
  const out = [];
  for (let step = 1; step <= maxLen; step++) {
    const off = cubeToOffset(tc.x + dx * step, tc.z + dz * step);
    if (!inHexBounds(off.q, off.r)) break;
    out.push({ q: off.q, r: off.r, step });
  }
  return out;
}

/**
 * Гексы вокруг атакующего для «Вихревой атаки» в радиусе 1..radius.
 */
export function getMeleeWhirlwindHexes(attacker, radius = 1) {
  const maxR = Math.max(0, Math.floor(Number(radius || 0)));
  if (maxR <= 0) return [];
  const out = [];
  const visited = new Set([`${attacker.q},${attacker.r}`]);
  let frontier = [{ q: attacker.q, r: attacker.r, dist: 0 }];
  while (frontier.length > 0) {
    const next = [];
    for (const cur of frontier) {
      if (cur.dist >= maxR) continue;
      for (const n of getHexNeighbors(cur.q, cur.r)) {
        const k = `${n.q},${n.r}`;
        if (visited.has(k)) continue;
        visited.add(k);
        const entry = { q: n.q, r: n.r, dist: cur.dist + 1 };
        out.push(entry);
        next.push(entry);
      }
    }
    frontier = next;
  }
  return out;
}

export function calcTavernCastlePostYield(heroes) {
  const posted = (heroes || []).filter((h) => h.postedInCastle);
  let metaGold = 0;
  const creatures = {};

  for (const h of posted) {
    normalizeHeroPerks(h);
    metaGold += 28 + h.level * 9 + countSpentPerks(h) * 3;
    const specs = h.perks.creatureSpecs || {};
    let added = false;
    for (const [uid, rank] of Object.entries(specs)) {
      if (rank > 0 && SUPPORT_UNIT_TYPES[uid]) {
        creatures[uid] = (creatures[uid] || 0) + (rank >= 2 ? 2 : 1);
        added = true;
      }
    }
    if (!added && h.perks.creatureSpec?.unitTypeId && SUPPORT_TYPE_IDS.includes(h.perks.creatureSpec.unitTypeId)) {
      const uid = h.perks.creatureSpec.unitTypeId;
      creatures[uid] = (creatures[uid] || 0) + 1;
    }
  }

  return { postedCount: posted.length, metaGold, creatures };
}

/**
 * Бонус специализации по существу от ОДНОГО героя, растущий с уровнем героя.
 * - Ранг существа (tierRank) умножает бонус к урону и бонус к HP.
 * - Бонус к урону уменьшен в 4 раза: (1.5% + 0.25%×ур.героя) × ур.спец. × ранг существа.
 * - Бонус к уменьшению получаемого урона убран (0).
 * - Добавлен плоский бонус HP: +2 HP × ур.спец. × ранг существа.
 */
export function getHeroSpecBonus(hero, unitTypeId) {
  const meta = unitTypeId ? getCreatureSpecMeta(unitTypeId) : null;
  const creatureTier = Math.max(1, Math.floor(Number(meta?.tierRank || meta?.creatureLevel || 1)));
  if (!hero || !unitTypeId) {
    return { rank: 0, heroLevel: 0, creatureTier, heroId: null, heroName: '', statPct: 0, skillPct: 0, dmgOutPct: 0, dmgInReducePct: 0, hpFlat: 0 };
  }
  const specs = hero.perks?.creatureSpecs || {};
  let rank = Math.max(0, Math.floor(Number(specs[unitTypeId] || 0)));
  if (rank === 0 && hero.perks?.creatureSpec?.unitTypeId === unitTypeId && hero.perks?.creatureSpec?.rank > 0) {
    rank = Math.max(0, Math.floor(Number(hero.perks.creatureSpec.rank || 0)));
  }
  const heroLevel = Math.max(1, Math.floor(Number(hero.level || 1)));
  if (rank <= 0) {
    return { rank: 0, heroLevel, creatureTier, heroId: hero.id || hero.sourceHeroId || null, heroName: hero.name || '', statPct: 0, skillPct: 0, dmgOutPct: 0, dmgInReducePct: 0, hpFlat: 0 };
  }
  return {
    rank,
    heroLevel,
    creatureTier,
    heroId: hero.id || hero.sourceHeroId || null,
    heroName: hero.name || '',
    statPct: Math.round(rank * (0.06 + heroLevel * 0.02) * 1000) / 1000,
    skillPct: Math.round(rank * (0.02 + heroLevel * 0.005) * 1000) / 1000,
    dmgOutPct: Math.round(rank * (0.015 + heroLevel * 0.0025) * creatureTier * 10000) / 10000,
    dmgInReducePct: 0,
    hpFlat: rank * 2 * creatureTier,
  };
}

/**
 * Не стакается между героями в одном отряде: берётся максимальный бонус.
 */
export function getSquadBestCreatureSpec(heroes, unitTypeId) {
  let best = { rank: 0, heroLevel: 0, creatureTier: 1, heroId: null, heroName: '', statPct: 0, skillPct: 0, dmgOutPct: 0, dmgInReducePct: 0, hpFlat: 0 };
  for (const h of heroes || []) {
    const b = getHeroSpecBonus(h, unitTypeId);
    if (b.rank <= 0) continue;
    if (
      b.statPct > best.statPct ||
      (b.statPct === best.statPct && b.dmgOutPct > best.dmgOutPct) ||
      (b.statPct === best.statPct && b.dmgOutPct === best.dmgOutPct && b.hpFlat > best.hpFlat) ||
      (b.statPct === best.statPct && b.dmgOutPct === best.dmgOutPct && b.hpFlat === best.hpFlat && b.rank > best.rank) ||
      (b.statPct === best.statPct && b.dmgOutPct === best.dmgOutPct && b.hpFlat === best.hpFlat && b.rank === best.rank && b.heroLevel > best.heroLevel)
    ) {
      best = b;
    }
  }
  return best;
}

export function getHeroGlobalSkillBonuses(hero) {
  const gs = hero?.perks?.globalSkills || {};
  return {
    gold: Math.max(0, Math.floor(Number(gs.gold_income || 0))) * GLOBAL_SKILL_CATALOG.gold_income.perRank,
    wood: Math.max(0, Math.floor(Number(gs.wood_income || 0))) * GLOBAL_SKILL_CATALOG.wood_income.perRank,
    metal: Math.max(0, Math.floor(Number(gs.metal_income || 0))) * GLOBAL_SKILL_CATALOG.metal_income.perRank,
    mapSpeed: Math.max(0, Math.floor(Number(gs.map_speed || 0))) * GLOBAL_SKILL_CATALOG.map_speed.perRank,
    hpRegen: Math.max(0, Math.floor(Number(gs.hp_regen || 0))) * GLOBAL_SKILL_CATALOG.hp_regen.perRank,
    mpRegen: Math.max(0, Math.floor(Number(gs.mp_regen || 0))) * GLOBAL_SKILL_CATALOG.mp_regen.perRank,
    necromancyPct: Math.max(0, Math.floor(Number(gs.necromancy || 0))) * GLOBAL_SKILL_CATALOG.necromancy.perRank,
  };
}

export function getSquadGlobalBonuses(heroes) {
  const sum = { gold: 0, wood: 0, metal: 0, mapSpeed: 0, hpRegen: 0, mpRegen: 0, necromancyPct: 0 };
  for (const h of heroes || []) {
    const b = getHeroGlobalSkillBonuses(h);
    sum.gold += b.gold;
    sum.wood += b.wood;
    sum.metal += b.metal;
    sum.mapSpeed += b.mapSpeed;
    sum.hpRegen += b.hpRegen;
    sum.mpRegen += b.mpRegen;
    sum.necromancyPct += b.necromancyPct;
  }
  return sum;
}
