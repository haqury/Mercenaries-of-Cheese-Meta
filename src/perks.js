import {
  ALL_CREATURE_SPEC_IDS,
  CREATURE_TYPES,
  ELEMENTAL_CASTLE_UNIT_IDS,
  ELEMENTS,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
  calcSpecRequiredHeroLevel,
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
  no_retaliation: {
    id: 'no_retaliation',
    group: 'melee',
    name: 'Удар без ответа',
    short: 'Без ответа',
    desc: 'Пассивная: цель не может ответить контрударом, если её уровень «Контрудара» не выше уровня этой способности.',
    passive: true,
    color: '#d8b36a',
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
  },
  attack_speed: {
    id: 'attack_speed',
    group: 'melee',
    name: 'Скорость атаки',
    short: 'Скор. атаки',
    desc: 'Навык 4 ранга: +1 удар за каждую атаку героя (стоимость: 10 оч., +10 за каждый новый уровень).',
    passive: true,
    color: '#f08a4b',
    tierRank: 4,
    requiredLevel: 30,
    costType: 'linear10',
  },
  counter_frequency: {
    id: 'counter_frequency',
    group: 'melee',
    name: 'Быстрые контрудары',
    short: 'Быстр. контрудары',
    desc: 'Навык 4 ранга: +1 удар в каждом контрударе героя (стоимость: 10 оч., +10 за каждый новый уровень).',
    passive: true,
    color: '#d96be0',
    tierRank: 4,
    requiredLevel: 30,
    costType: 'linear10',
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
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит 5% урона на 1 ур. и +2% за каждый следующий уровень всем врагам вокруг героя в радиусе 1 гекс.',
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
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит 5% урона на 1 ур. и +2% за каждый следующий уровень всем врагам вокруг героя в радиусе 2 гекса.',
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
    desc: 'Пассивный: ближняя атака (включая контрудар) наносит 5% урона на 1 ур. и +2% за каждый следующий уровень всем врагам вокруг героя в радиусе 3 гекса.',
    passive: true,
    color: '#3a9ef5',
    whirlwindRadius: 3,
    tierRank: 3,
    requiredLevel: 20,
    cost: 3,
  },
  vampirism: {
    id: 'vampirism',
    group: 'melee',
    name: 'Вампиризм',
    short: 'Вампиризм',
    desc: 'Пассивный: +1% вампиризма в ближнем бою за уровень (складывается с оружием). Стоимость растёт на +1 оч. за каждые 10 уровней.',
    passive: true,
    color: '#e56b7d',
    tierRank: 1,
    requiredLevel: 1,
    costType: 'step10',
    perRank: 1,
    unit: '%',
  },
};
export const COMBAT_SKILL_IDS = Object.keys(COMBAT_SKILL_CATALOG);

export const MAGIC_SUBTYPES = {
  strike: { id: 'strike', name: 'Удар', desc: 'Прямой магический урон' },
  elemental_ray: { id: 'elemental_ray', name: 'Луч стихии', desc: 'Направленный луч (лечит при сопротивлении >100%)' },
  elemental_aoe: { id: 'elemental_aoe', name: 'Область стихии', desc: 'Удар по площади (лечит при сопротивлении >100%)' },
  summon: { id: 'summon', name: 'Призыв', desc: 'Призывает отряд существ на свободный гекс' },
  heal: { id: 'heal', name: 'Лечение', desc: 'Восстановление HP союзнику' },
  buff: { id: 'buff', name: 'Баф', desc: '+АТК/+ЗАЩ союзнику (25% XP от урона)' },
  def_flat_buff: { id: 'def_flat_buff', name: 'Каменная кожа', desc: 'Плоская +ЗАЩ за уровень союзнику/области' },
  def_pct_buff: { id: 'def_pct_buff', name: 'Защитная оболочка', desc: 'Процентная +ЗАЩ за уровень союзнику/области' },
  debuff: { id: 'debuff', name: 'Дебаф', desc: 'Снижение брони и скорости врагу' },
};

const ELEMENT_GENITIVE = {
  water: 'воды',
  earth: 'земли',
  air: 'воздуха',
  fire: 'огня',
  light: 'света',
  dark: 'тьмы',
};

const SUMMON_PLURAL_GENITIVE = {
  el_pixie: 'фей',
  el_air: 'элементаля воздуха',
  el_water: 'элементаля воды',
  el_earth: 'элементаля земли',
  el_fire: 'элементаля огня',
  el_energy: 'элементаля энергии',
  el_storm: 'элементаля бури',
  el_phoenix: 'феникса',
  ud_wraith: 'призраков',
};

function buildSummonSpells() {
  const ids = [...ELEMENTAL_CASTLE_UNIT_IDS, 'ud_wraith'];
  const out = {};
  for (const unitId of ids) {
    const tpl = SUPPORT_UNIT_TYPES[unitId];
    if (!tpl) continue;
    const tier = Math.max(1, Math.floor(Number(tpl.tier || 1)));
    const reqLv = calcSpecRequiredHeroLevel(tier);
    const mpCost = 8 + tier * 4 + (tier >= 7 ? (tier - 6) * 4 : 0);
    const name = `Призыв ${SUMMON_PLURAL_GENITIVE[unitId] || tpl.name.toLowerCase()}`;
    out[`summon_${unitId}`] = {
      id: `summon_${unitId}`,
      mode: 'summon',
      summonUnitId: unitId,
      element: tpl.element || (tpl.faction === 'undead' ? 'dark' : 'light'),
      name,
      short: name,
      desc: `Ранг ${tier} (с ${reqLv} ур. героя, база ${mpCost} MP, ${getMpTierGrowthHint(tier)}). Призывает на свободный гекс или в призванный отряд того же вида (увеличивая численность): «${tpl.name}».`,
      target: 'empty_hex',
      color: tpl.color || '#7ad9ff',
      mpCost,
      cooldown: 0,
      tierRank: tier,
      requiredLevel: reqLv,
    };
  }
  return out;
}

function makeElementalRaySpell(id, element) {
  const el = ELEMENTS[element];
  const gen = ELEMENT_GENITIVE[element];
  const healHint =
    element === 'light'
      ? 'Лечит живых (200% сопр. свету) и бьёт нежить.'
      : element === 'dark'
        ? 'Лечит нежить (200% сопр. тьме) и бьёт живых.'
        : `Лечит цели с сопротивлением «${el.name}» >100%.`;
  return {
    id,
    mode: 'elemental_ray',
    element,
    name: `Луч ${gen}`,
    short: `Луч ${gen}`,
    desc: `Ранг 1 (${el.name}, база 8 MP, +1 MP/2 ур.). Направленный луч по любой цели от МАГ. ${healHint}`,
    target: 'any',
    color: el.color,
    mpCost: 8,
    cooldown: 0,
    areaRadius: 0,
    tierRank: 1,
    requiredLevel: 1,
  };
}

function makeElementalAoeSpell(id, element, kind) {
  const el = ELEMENTS[element];
  const gen = ELEMENT_GENITIVE[element];
  const isStorm = kind === 'storm';
  const tierRank = isStorm ? 3 : 2;
  const requiredLevel = isStorm ? 20 : 10;
  const areaRadius = isStorm ? 2 : 1;
  const mpCost = isStorm ? 22 : 14;
  const name = isStorm ? `Шторм ${gen}` : `Кольцо ${gen}`;
  return {
    id,
    mode: 'elemental_aoe',
    element,
    name,
    short: name,
    desc: `Ранг ${tierRank} (${el.name}, с ${requiredLevel} ур., база ${mpCost} MP, ${getMpTierGrowthHint(tierRank)}). Область: ${areaRadius} гекс. от точки. Наносит урон или лечит при сопротивлении >100%.`,
    target: 'hex',
    color: el.color,
    mpCost,
    cooldown: 0,
    areaRadius,
    tierRank,
    requiredLevel,
  };
}

export const STONE_SKIN_FLAT_PER_LEVEL = 3;
export const SHIELD_SHELL_PCT_PER_LEVEL = 0.05;

function makeDefenseBuffSpell(id, kind, tierRank) {
  const isFlat = kind === 'flat';
  const roman = ['', 'I', 'II', 'III', 'IV'][tierRank] || String(tierRank);
  const requiredLevel = tierRank === 1 ? 1 : (tierRank - 1) * 10;
  const mpCost = tierRank === 1 ? 8 : tierRank === 2 ? 14 : tierRank === 3 ? 20 : 28;
  const cooldown = 0;
  const isGlobalAllies = tierRank >= 4;
  const areaRadius = isGlobalAllies ? null : tierRank === 1 ? 0 : tierRank === 2 ? 1 : 2;
  const baseName = isFlat ? 'Каменная кожа' : 'Защитная оболочка';
  const name = `${baseName} ${roman}`;
  const effectText = isFlat
    ? `+${STONE_SKIN_FLAT_PER_LEVEL} плоской ЗАЩ за ур. на 3 хода`
    : `+${Math.round(SHIELD_SHELL_PCT_PER_LEVEL * 100)}% ЗАЩ за ур. на 3 хода`;
  const scopeText = isGlobalAllies
    ? 'всем союзникам на поле боя (и себе)'
    : areaRadius === 0
      ? 'союзнику или себе'
      : `союзнику (или себе) и союзникам в радиусе ${areaRadius} гекс.`;
  return {
    id,
    mode: isFlat ? 'def_flat_buff' : 'def_pct_buff',
    defFlatPerLevel: isFlat ? STONE_SKIN_FLAT_PER_LEVEL : 0,
    defPctPerLevel: isFlat ? 0 : SHIELD_SHELL_PCT_PER_LEVEL,
    turns: 3,
    name,
    short: name,
    desc: `Ранг ${tierRank} (с ${requiredLevel} ур., ${mpCost} MP). Даёт ${effectText} ${scopeText}.`,
    target: isGlobalAllies ? 'all_allies' : 'ally',
    isGlobalAllies,
    color: isFlat ? '#b8a282' : '#5ec8f2',
    mpCost,
    cooldown,
    areaRadius,
    tierRank,
    requiredLevel,
  };
}

export const SPELL_CATALOG = {
  // === Ранг 1: Лучи стихий (healing_light сохранён как ID «Луча света» для совместимости сохранений) ===
  ray_water: makeElementalRaySpell('ray_water', 'water'),
  ray_earth: makeElementalRaySpell('ray_earth', 'earth'),
  ray_air: makeElementalRaySpell('ray_air', 'air'),
  ray_fire: makeElementalRaySpell('ray_fire', 'fire'),
  healing_light: makeElementalRaySpell('healing_light', 'light'),
  ray_dark: makeElementalRaySpell('ray_dark', 'dark'),

  // === Ранг 2: Кольца стихий (область: 1 гекс от точки) ===
  ring_water: makeElementalAoeSpell('ring_water', 'water', 'ring'),
  ring_earth: makeElementalAoeSpell('ring_earth', 'earth', 'ring'),
  ring_air: makeElementalAoeSpell('ring_air', 'air', 'ring'),
  ring_fire: makeElementalAoeSpell('ring_fire', 'fire', 'ring'),
  ring_light: makeElementalAoeSpell('ring_light', 'light', 'ring'),
  ring_dark: makeElementalAoeSpell('ring_dark', 'dark', 'ring'),

  // === Ранг 3: Штормы стихий (область: 2 гекса от точки) ===
  storm_water: makeElementalAoeSpell('storm_water', 'water', 'storm'),
  storm_earth: makeElementalAoeSpell('storm_earth', 'earth', 'storm'),
  storm_air: makeElementalAoeSpell('storm_air', 'air', 'storm'),
  storm_fire: makeElementalAoeSpell('storm_fire', 'fire', 'storm'),
  storm_light: makeElementalAoeSpell('storm_light', 'light', 'storm'),
  storm_dark: makeElementalAoeSpell('storm_dark', 'dark', 'storm'),

  // === Поддержка / контроль ===
  war_cry: { id: 'war_cry', mode: 'buff', name: 'Боевой клич', short: 'Боевой клич', desc: 'Баф атаки и защиты союзника (25% XP от урона)', target: 'ally', color: '#8ab8f2', tierRank: 1, requiredLevel: 1 },
  weakness_curse: { id: 'weakness_curse', mode: 'debuff', name: 'Проклятие слабости', short: 'Проклятие', desc: 'Дебаф врага: -ЗАЩ, -АТК и -СКР', target: 'enemy', color: '#d295f7', tierRank: 1, requiredLevel: 1 },
  banner_power: { id: 'banner_power', mode: 'class_buff', name: 'Знамя силы', short: 'Знамя силы', desc: 'Заклинание: +35% АТК и +25% ЗАЩ союзнику на 3 хода (+5% за ур., 25% XP от урона)', target: 'ally', color: '#8ab8f2', mpCost: 6, cooldown: 0, tierRank: 1, requiredLevel: 1 },

  // === Защитные заклинания: Каменная кожа (плоская ЗАЩ) и Защитная оболочка (% ЗАЩ) ===
  stone_skin: makeDefenseBuffSpell('stone_skin', 'flat', 1),
  shield_shell: makeDefenseBuffSpell('shield_shell', 'pct', 1),
  stone_skin_2: makeDefenseBuffSpell('stone_skin_2', 'flat', 2),
  shield_shell_2: makeDefenseBuffSpell('shield_shell_2', 'pct', 2),
  stone_skin_3: makeDefenseBuffSpell('stone_skin_3', 'flat', 3),
  shield_shell_3: makeDefenseBuffSpell('shield_shell_3', 'pct', 3),
  stone_skin_4: makeDefenseBuffSpell('stone_skin_4', 'flat', 4),
  shield_shell_4: makeDefenseBuffSpell('shield_shell_4', 'pct', 4),

  // === Призыв существ замка элементалей и призраков (ранг = рангу существа) ===
  ...buildSummonSpells(),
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
    cooldown: 0,
    isClassSpell: true,
    tierRank: 1,
    requiredLevel: 1,
  },
  healing_light: {
    id: 'healing_light',
    mode: 'elemental_ray',
    element: 'light',
    name: 'Луч света',
    short: 'Луч света',
    desc: 'Заклинание света (база 8 MP, +1 MP/2 ур.): лечит живых существ (200% сопр. свету) и наносит урон нежити',
    target: 'any',
    color: '#ffec99',
    mpCost: 8,
    cooldown: 0,
    isClassSpell: true,
    tierRank: 1,
    requiredLevel: 1,
  },
};

export const SPELL_TIER_NAMES = {
  ray_water: ['Луч воды', 'Ледяной луч', 'Поток прилива', 'Луч бездны', 'Копьё океана', 'Неистовый ливень'],
  ray_earth: ['Луч земли', 'Каменный шип', 'Луч гранита', 'Гнев скал', 'Копьё монолита', 'Катаклизм недр'],
  ray_air: ['Луч воздуха', 'Порыв ветра', 'Луч бури', 'Молния небес', 'Гнев циклона', 'Громовой луч'],
  ray_fire: ['Луч огня', 'Пламенный луч', 'Жало солнца', 'Луч магмы', 'Пылающее копьё', 'Инферно-луч'],
  healing_light: ['Луч света', 'Сияющий луч', 'Луч зари', 'Благодать небес', 'Луч вознесения', 'Солнечный суд'],
  ray_dark: ['Луч тьмы', 'Теневой луч', 'Луч ночи', 'Луч забвения', 'Копьё бездны', 'Проклятый луч'],
  war_cry: ['Ободрение', 'Боевой клич', 'Песнь доблести', 'Гимн героев', 'Ярость титанов', 'Знамя победы'],
  weakness_curse: ['Сглаз', 'Проклятие слабости', 'Порча немощи', 'Печать упадка', 'Чума отчаяния', 'Рок забвения'],
  banner_power: ['Знамя силы', 'Знамя мощи', 'Знамя отваги', 'Стяг победы', 'Стяг титанов', 'Вечное знамя'],
};

export function getSpellTierName(spellId, level = 1) {
  const tiers = SPELL_TIER_NAMES[spellId];
  const base = SPELL_CATALOG[spellId]?.name || spellId;
  const lv = Math.max(1, Math.floor(Number(level || 1)));
  if (!tiers || !tiers.length) {
    return lv <= 1 ? base : `${base} +${lv - 1}`;
  }
  if (lv <= tiers.length) return tiers[lv - 1];
  return `${tiers[tiers.length - 1]} +${lv - tiers.length}`;
}

export const AURA_MODES = {
  buff: { id: 'buff', name: 'Аура атаки', color: '#f0b35a' },
  debuff: { id: 'debuff', name: 'Аура страха', color: '#c480f0' },
  damage: { id: 'damage', name: 'Стихийная аура', color: '#f0894a' },
};

export const AURA_UPKEEP_FLAT_MP = 1;
export const AURA_UPKEEP_MP_PER_LEVEL = 1;
export const AURA_UPKEEP_MP = AURA_UPKEEP_FLAT_MP;

export function calcMpTierGrowth(tierRank, level) {
  const extra = Math.max(0, Math.floor(Number(level || 1)) - 1);
  if (extra <= 0) return 0;
  const tier = Math.max(1, Math.floor(Number(tierRank || 1)));
  if (tier === 1) return Math.floor(extra / 2);
  if (tier === 2) return extra;
  return extra * 2;
}

export function getMpTierGrowthHint(tierRank) {
  const tier = Math.max(1, Math.floor(Number(tierRank || 1)));
  if (tier === 1) return '+1 MP/2 ур.';
  if (tier === 2) return '+1 MP/ур.';
  return '+2 MP/ур.';
}

export function isScalingMpSpell(spell) {
  const mode = spell?.mode || (spell?.id ? SPELL_CATALOG[spell.id]?.mode : null);
  return mode === 'elemental_ray' || mode === 'elemental_aoe' || mode === 'summon';
}

export function getSpellMpCost(spell, forcedRank = null) {
  if (!spell) return 0;
  const rank = Math.max(0, Math.floor(Number(forcedRank ?? spell.rank ?? 0)));
  const base =
    typeof spell.mpCost === 'number'
      ? spell.mpCost
      : rank <= 0
        ? 0
        : Math.max(8, 10 + rank * 2);
  if (rank <= 0) return base;
  if (isScalingMpSpell(spell)) {
    const tier = Math.max(1, Math.floor(Number(spell.tierRank || SPELL_CATALOG[spell.id]?.tierRank || 1)));
    return base + calcMpTierGrowth(tier, rank);
  }
  return base;
}

export function getAuraUpkeepMp(auraPerk, forcedRank = null) {
  const tier = Math.max(
    1,
    Math.floor(Number(auraPerk?.tierRank || (auraPerk?.id ? AURA_CATALOG[auraPerk.id]?.tierRank : 1) || 1))
  );
  const rank = Math.max(1, Math.floor(Number(forcedRank ?? auraPerk?.rank ?? 1)));
  return AURA_UPKEEP_FLAT_MP + calcMpTierGrowth(tier, rank);
}

const AURA_TIER_ROMAN = ['', 'I', 'II', 'III'];

function calcDebuffAuraPct(rank) {
  const r = Math.max(0, Number(rank || 0));
  if (r <= 0) return 0;
  const low = Math.min(r, 40) * 0.01;
  const high = Math.max(0, r - 40) * 0.005;
  return Math.min(0.95, 0.1 + low + high);
}

function formatSignedPct(val) {
  const num = Math.round(val * 1000) / 10;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

function makeStatBuffAura(id, family, buffStat, tierRank, color) {
  const reqLv = tierRank === 1 ? 1 : (tierRank - 1) * 10;
  const radius = tierRank;
  const isAtk = buffStat === 'atk';
  const basePct = isAtk ? 8 : 10;
  const perLvPct = isAtk ? 5 : 2;
  const label = isAtk ? 'Аура атаки' : 'Аура защиты';
  const statShort = isAtk ? 'АТК' : 'ЗАЩ';
  const lv1Pct = basePct + perLvPct;
  return {
    id,
    family,
    mode: 'buff',
    buffStat,
    element: isAtk ? 'fire' : 'water',
    name: `${label} ${AURA_TIER_ROMAN[tierRank]}`,
    desc: `Союзникам в радиусе ${radius} гекс.: +${basePct}% + ${perLvPct}%/ур. к ${statShort} (ур. 1: +${lv1Pct}%). Поддержка: ${AURA_UPKEEP_FLAT_MP} MP/ход (${getMpTierGrowthHint(tierRank)}).`,
    color,
    radius,
    tierRank,
    requiredLevel: reqLv,
  };
}

function makeStatDebuffAura(id, family, debuffStat, tierRank, color) {
  const reqLv = tierRank === 1 ? 1 : (tierRank - 1) * 10;
  const radius = tierRank;
  const isAtk = debuffStat === 'atk';
  const label = isAtk ? 'Аура слабости' : 'Аура страха';
  const statShort = isAtk ? 'АТК' : 'ЗАЩ';
  return {
    id,
    family,
    mode: 'debuff',
    debuffStat,
    element: isAtk ? 'dark' : 'ice',
    name: `${label} ${AURA_TIER_ROMAN[tierRank]}`,
    desc: `Врагам в радиусе ${radius} гекс.: -(10% + 1%/ур., после 40 ур. +0.5%/ур., макс. -95%) к ${statShort} (ур. 1: -11%). Поддержка: ${AURA_UPKEEP_FLAT_MP} MP/ход (${getMpTierGrowthHint(tierRank)}).`,
    color,
    radius,
    tierRank,
    requiredLevel: reqLv,
  };
}

function makeElementalDamageAura(id, element, tierRank, customLabel = null) {
  const el = ELEMENTS[element] || ELEMENTS.fire;
  const reqLv = tierRank === 1 ? 1 : (tierRank - 1) * 10;
  const radius = tierRank;
  const gen = ELEMENT_GENITIVE[element] || el.name.toLowerCase();
  const baseName = customLabel || `Аура ${gen}`;
  return {
    id,
    family: `elem_aura_${element}`,
    mode: 'damage',
    element,
    name: `${baseName} ${AURA_TIER_ROMAN[tierRank]}`,
    desc: `Врагам в радиусе ${radius} гекс. и владельцу ауры в начале их хода: 6 + 4×ур. + 0.25×МАГ урона (${el.name}, с учётом сопр.; >100% лечит; ур. 1: 10 + 0.25×МАГ). Поддержка: ${AURA_UPKEEP_FLAT_MP} MP/ход (${getMpTierGrowthHint(tierRank)}).`,
    color: el.color,
    radius,
    tierRank,
    requiredLevel: reqLv,
  };
}

export const AURA_CATALOG = {
  // === Аура атаки (бывшая «Аура доблести» — ID сохранены для совместимости) ===
  valor: makeStatBuffAura('valor', 'valor', 'atk', 1, '#f0b35a'),
  valor_2: makeStatBuffAura('valor_2', 'valor', 'atk', 2, '#f0b35a'),
  valor_3: makeStatBuffAura('valor_3', 'valor', 'atk', 3, '#f0b35a'),

  // === Аура защиты ===
  bulwark: makeStatBuffAura('bulwark', 'bulwark', 'def', 1, '#5eb8e8'),
  bulwark_2: makeStatBuffAura('bulwark_2', 'bulwark', 'def', 2, '#5eb8e8'),
  bulwark_3: makeStatBuffAura('bulwark_3', 'bulwark', 'def', 3, '#5eb8e8'),

  // === Аура страха (только снижение защиты) ===
  fear: makeStatDebuffAura('fear', 'fear', 'def', 1, '#c480f0'),
  fear_2: makeStatDebuffAura('fear_2', 'fear', 'def', 2, '#c480f0'),
  fear_3: makeStatDebuffAura('fear_3', 'fear', 'def', 3, '#c480f0'),

  // === Аура слабости (только снижение атаки) ===
  weakness: makeStatDebuffAura('weakness', 'weakness', 'atk', 1, '#e06c75'),
  weakness_2: makeStatDebuffAura('weakness_2', 'weakness', 'atk', 2, '#e06c75'),
  weakness_3: makeStatDebuffAura('weakness_3', 'weakness', 'atk', 3, '#e06c75'),

  // === Стихийные ауры урона (все 6 стихий; ID flame* сохранены для огня) ===
  aura_water: makeElementalDamageAura('aura_water', 'water', 1),
  aura_water_2: makeElementalDamageAura('aura_water_2', 'water', 2),
  aura_water_3: makeElementalDamageAura('aura_water_3', 'water', 3),
  aura_earth: makeElementalDamageAura('aura_earth', 'earth', 1),
  aura_earth_2: makeElementalDamageAura('aura_earth_2', 'earth', 2),
  aura_earth_3: makeElementalDamageAura('aura_earth_3', 'earth', 3),
  aura_air: makeElementalDamageAura('aura_air', 'air', 1),
  aura_air_2: makeElementalDamageAura('aura_air_2', 'air', 2),
  aura_air_3: makeElementalDamageAura('aura_air_3', 'air', 3),
  flame: makeElementalDamageAura('flame', 'fire', 1, 'Аура пламени'),
  flame_2: makeElementalDamageAura('flame_2', 'fire', 2, 'Аура пламени'),
  flame_3: makeElementalDamageAura('flame_3', 'fire', 3, 'Аура пламени'),
  aura_light: makeElementalDamageAura('aura_light', 'light', 1),
  aura_light_2: makeElementalDamageAura('aura_light_2', 'light', 2),
  aura_light_3: makeElementalDamageAura('aura_light_3', 'light', 3),
  aura_dark: makeElementalDamageAura('aura_dark', 'dark', 1),
  aura_dark_2: makeElementalDamageAura('aura_dark_2', 'dark', 2),
  aura_dark_3: makeElementalDamageAura('aura_dark_3', 'dark', 3),
};
export const AURA_IDS = Object.keys(AURA_CATALOG);

export const AURA_ELEMENTS = {
  water: { id: 'water', name: 'Вода', color: ELEMENTS.water.color },
  earth: { id: 'earth', name: 'Земля', color: ELEMENTS.earth.color },
  air: { id: 'air', name: 'Воздух', color: ELEMENTS.air.color },
  fire: { id: 'fire', name: 'Огонь', color: ELEMENTS.fire.color },
  light: { id: 'light', name: 'Свет', color: ELEMENTS.light.color },
  dark: { id: 'dark', name: 'Тьма', color: ELEMENTS.dark.color },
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
  sulfur_income: {
    id: 'sulfur_income',
    name: 'Добыча серы',
    short: 'Сера/ход',
    desc: '+1 серы за ход на глобальной карте за уровень навыка.',
    color: '#e6d34d',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'sulfur',
  },
  crystals_income: {
    id: 'crystals_income',
    name: 'Добыча кристаллов',
    short: 'Кристаллы/ход',
    desc: '+1 кристалла за ход на глобальной карте за уровень навыка.',
    color: '#e5749c',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'crystals',
  },
  mercury_income: {
    id: 'mercury_income',
    name: 'Добыча ртути',
    short: 'Ртуть/ход',
    desc: '+1 ртути за ход на глобальной карте за уровень навыка.',
    color: '#9de0f0',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'mercury',
  },
  gems_income: {
    id: 'gems_income',
    name: 'Добыча самоцветов',
    short: 'Самоцветы/ход',
    desc: '+1 самоцвета за ход на глобальной карте за уровень навыка.',
    color: '#9b7ef5',
    tierRank: 1,
    requiredLevel: 1,
    perRank: 1,
    resource: 'gems',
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
    name: 'Некромантия I',
    short: 'Некромантия I',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде скелетов. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#6ad9cf',
    tierRank: 1,
    requiredLevel: 1,
    cost: 1,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_skeleton',
  },
  necromancy_2: {
    id: 'necromancy_2',
    name: 'Некромантия II',
    short: 'Некромантия II',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде зомби. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#7da176',
    tierRank: 2,
    requiredLevel: 10,
    cost: 2,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_zombie',
  },
  necromancy_3: {
    id: 'necromancy_3',
    name: 'Некромантия III',
    short: 'Некромантия III',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде призраков. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#6ad9cf',
    tierRank: 3,
    requiredLevel: 20,
    cost: 3,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_wraith',
  },
  necromancy_4: {
    id: 'necromancy_4',
    name: 'Некромантия IV',
    short: 'Некромантия IV',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде вампиров-лордов. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#cf5a6a',
    tierRank: 4,
    requiredLevel: 30,
    cost: 4,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_vampire',
  },
  necromancy_5: {
    id: 'necromancy_5',
    name: 'Некромантия V',
    short: 'Некромантия V',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде личей. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#9b7be6',
    tierRank: 5,
    requiredLevel: 40,
    cost: 5,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_lich',
  },
  necromancy_6: {
    id: 'necromancy_6',
    name: 'Некромантия VI',
    short: 'Некромантия VI',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде рыцарей смерти. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#6b7fa3',
    tierRank: 6,
    requiredLevel: 50,
    cost: 6,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_dread_knight',
  },
  necromancy_7: {
    id: 'necromancy_7',
    name: 'Некромантия VII',
    short: 'Некромантия VII',
    desc: 'После победы 1% убитых существ (не нежити) за уровень возрождаются в виде костяных драконов. Внутри одного ранга не стакается (берётся сильнейший уровень в отряде), сумма рангов макс. 100% (приоритет у высоких рангов).',
    color: '#a3d9c9',
    tierRank: 7,
    requiredLevel: 60,
    cost: 7,
    perRank: 1,
    unit: '%',
    isNecromancy: true,
    raiseUnitId: 'ud_bone_dragon',
  },
};
export const GLOBAL_SKILL_IDS = Object.keys(GLOBAL_SKILL_CATALOG);
export const NECROMANCY_SKILL_IDS = GLOBAL_SKILL_IDS.filter((id) => GLOBAL_SKILL_CATALOG[id]?.isNecromancy);

export const RACE_CATALOG = {
  undead: {
    id: 'undead',
    name: 'Нежить',
    element: 'dark',
    color: CREATURE_TYPES.undead.color,
    desc: 'Переключает тип героя с «Живое» на «Нежить»: забирает 200% сопр. свету и даёт 200% сопр. тьме. Можно выбрать только 1 расу.',
    tierRank: 1,
    requiredLevel: 1,
    maxRank: 1,
  },
  water: {
    id: 'water',
    name: 'Дитя воды',
    element: 'water',
    color: CREATURE_TYPES.water.color,
    desc: 'Переключает тип героя с «Живое» на «Дитя воды»: забирает 200% сопр. свету и даёт 200% сопр. воде. Можно выбрать только 1 расу.',
    tierRank: 1,
    requiredLevel: 1,
    maxRank: 1,
  },
  earth: {
    id: 'earth',
    name: 'Дитя земли',
    element: 'earth',
    color: CREATURE_TYPES.earth.color,
    desc: 'Переключает тип героя с «Живое» на «Дитя земли»: забирает 200% сопр. свету и даёт 200% сопр. земле. Можно выбрать только 1 расу.',
    tierRank: 1,
    requiredLevel: 1,
    maxRank: 1,
  },
  air: {
    id: 'air',
    name: 'Дитя воздуха',
    element: 'air',
    color: CREATURE_TYPES.air.color,
    desc: 'Переключает тип героя с «Живое» на «Дитя воздуха»: забирает 200% сопр. свету и даёт 200% сопр. воздуху. Можно выбрать только 1 расу.',
    tierRank: 1,
    requiredLevel: 1,
    maxRank: 1,
  },
  fire: {
    id: 'fire',
    name: 'Дитя огня',
    element: 'fire',
    color: CREATURE_TYPES.fire.color,
    desc: 'Переключает тип героя с «Живое» на «Дитя огня»: забирает 200% сопр. свету и даёт 200% сопр. огню. Можно выбрать только 1 расу.',
    tierRank: 1,
    requiredLevel: 1,
    maxRank: 1,
  },
};
export const RACE_IDS = Object.keys(RACE_CATALOG);

export const PERK_BRANCHES = [
  { id: 'meleeDebuff', name: 'Ближние атаки+', desc: 'Дебаф при ближнем ударе (раскол брони)' },
  { id: 'ranged', name: 'Дальние атаки', desc: 'Линия или всплеск по площади (размер зависит от ранга: I — 1 г., II с ур. 10 — 2 г., III с ур. 20 — 3 г.)' },
  { id: 'magic', name: 'Магия', desc: 'Заклинание: каждое повышение уровня даёт новое название' },
  { id: 'aura', name: 'Ауры', desc: 'Пассивная аура: уровень усиливает эффект; радиус зависит от ранга (I — 1 г., II с ур. 10 — 2 г., III с ур. 20 — 3 г.)' },
  { id: 'creatureSpec', name: 'Специализация', desc: '+1 к лимиту вида (ранг = ур. существа, мин. ур. героя = 10 × (ранг − 1))' },
];

export const MAGIC_PASSIVE_CATALOG = {
  magic_attack: {
    id: 'magic_attack',
    name: 'Магическая атака',
    desc: 'Пассивная (только с посохом или жезлом). Даёт дальнюю магическую атаку: 5 гексов на 1 уровне и +1 гекс за каждый следующий уровень. Стоимость не возрастает (1 очко за уровень).',
    tierRank: 1,
    requiredLevel: 1,
    passive: true,
    color: '#7ec4ff',
  },
  explosive_magic_2: {
    id: 'explosive_magic_2',
    name: 'Разрывная магия II',
    desc: 'Пассивная (только с посохом или жезлом). Добавляет к дальней магической атаке взрыв в радиусе 1 гекс (5% от силы атаки за уровень).',
    tierRank: 2,
    requiredLevel: 10,
    blastRadius: 1,
    pctPerLevel: 0.05,
    passive: true,
    color: '#ff9d5c',
  },
  explosive_magic_3: {
    id: 'explosive_magic_3',
    name: 'Разрывная магия III',
    desc: 'Пассивная (только с посохом или жезлом). Добавляет к дальней магической атаке взрыв в радиусе 2 гекса (5% от силы атаки за уровень).',
    tierRank: 3,
    requiredLevel: 20,
    blastRadius: 2,
    pctPerLevel: 0.05,
    passive: true,
    color: '#ff7b47',
  },
  explosive_magic_4: {
    id: 'explosive_magic_4',
    name: 'Разрывная магия IV',
    desc: 'Пассивная (только с посохом или жезлом). Добавляет к дальней магической атаке взрыв в радиусе 3 гекса (5% от силы атаки за уровень).',
    tierRank: 4,
    requiredLevel: 30,
    blastRadius: 3,
    pctPerLevel: 0.05,
    passive: true,
    color: '#ff5252',
  },
};
export const MAGIC_PASSIVE_IDS = Object.keys(MAGIC_PASSIVE_CATALOG);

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
  const magicPassives = {};
  for (const id of MAGIC_PASSIVE_IDS) magicPassives[id] = 0;

  const spells = {};
  for (const id of SPELL_IDS) spells[id] = 0;

  return {
    standard: 0,
    raceId: null,
    meleeSkills: { armor_crack: 0 },
    rangedSkills,
    combatSkills,
    magicPassives,
    spells,
    auras,
    creatureSpecs,
    globalSkills,
    // Синхронизируемые поля совместимости со старым боевым и рендер-кодом
    meleeDebuff: { rank: 0, mode: 'armor_crack' },
    ranged: { rank: 0, mode: 'line' },
    magic: { rank: 0, mode: 'elemental_ray' },
    aura: { rank: 0, mode: 'buff', element: 'fire', radius: 1, id: 'valor' },
    creatureSpec: { rank: 0, unitTypeId: 'banner_guard' },
  };
}

function spellIdFromMode(mode) {
  if (mode === 'heal') return 'healing_light';
  if (mode === 'buff') return 'war_cry';
  if (mode === 'debuff') return 'weakness_curse';
  return 'ray_fire';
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
    buffStat: auraMeta.buffStat || null,
    debuffStat: auraMeta.debuffStat || null,
    family: auraMeta.family || null,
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

  const magicPassives = {};
  for (const id of MAGIC_PASSIVE_IDS) {
    magicPassives[id] = Math.max(0, Math.floor(Number(cur.magicPassives?.[id] || 0)));
  }

  const legacyFireballRefund = Math.max(0, Math.floor(Number(cur.spells?.fireball || 0)));
  const spells = {};
  for (const id of SPELL_IDS) {
    spells[id] = Math.max(0, Number(cur.spells?.[id] || 0));
  }
  if (!cur.spells && (cur.magic?.rank || 0) > 0) {
    const sid = spellIdFromMode(cur.magic.mode);
    spells[sid] = Math.max(spells[sid] || 0, Math.floor(Number(cur.magic.rank || 0)));
  }
  legacyRangedRefund += legacyFireballRefund;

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

  const migratedRaceId = cur.raceId === 'dark' ? 'undead' : cur.raceId === 'light' ? null : cur.raceId;
  const raceId = migratedRaceId && RACE_CATALOG[migratedRaceId] ? migratedRaceId : null;

  hero.perks = {
    standard: 0,
    raceId,
    meleeSkills,
    rangedSkills,
    combatSkills,
    magicPassives,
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

function calcStep10TotalCost(rank) {
  let total = 0;
  const r = Math.max(0, Math.floor(Number(rank || 0)));
  for (let i = 0; i < r; i++) total += 1 + Math.floor(i / 10);
  return total;
}

function calcLinear10TotalCost(rank) {
  const r = Math.max(0, Math.floor(Number(rank || 0)));
  return (10 * r * (r + 1)) / 2;
}

export function countSpentPerks(hero) {
  const p = hero?.perks;
  if (!p) return 0;
  if (p.meleeSkills || p.rangedSkills || p.spells || p.auras || p.creatureSpecs || p.globalSkills) {
    const sumObj = (o) => Object.values(o || {}).reduce((a, v) => a + Math.max(0, Number(v || 0)), 0);
    const combatSpent = Object.entries(p.combatSkills || {}).reduce((a, [id, v]) => {
      const rank = Math.max(0, Math.floor(Number(v || 0)));
      const meta = COMBAT_SKILL_CATALOG[id];
      if (meta?.costType === 'step10') {
        return a + calcStep10TotalCost(rank);
      }
      if (meta?.costType === 'linear10') {
        return a + calcLinear10TotalCost(rank);
      }
      const cost = Math.max(1, Math.floor(Number(meta?.cost || 1)));
      return a + rank * cost;
    }, 0);
    const magicPassiveSpent = Object.entries(p.magicPassives || {}).reduce((a, [id, v]) => {
      const rank = Math.max(0, Math.floor(Number(v || 0)));
      if (MAGIC_PASSIVE_CATALOG[id]?.costType === 'exp2') {
        return a + (rank > 0 ? Math.pow(2, rank) - 1 : 0);
      }
      return a + rank;
    }, 0);
    const globalSpent = Object.entries(p.globalSkills || {}).reduce((a, [id, v]) => {
      const rank = Math.max(0, Math.floor(Number(v || 0)));
      const cost = Math.max(1, Math.floor(Number(GLOBAL_SKILL_CATALOG[id]?.cost || 1)));
      return a + rank * cost;
    }, 0);
    return (
      (p.raceId && RACE_CATALOG[p.raceId] ? 1 : 0) +
      sumObj(p.meleeSkills) +
      sumObj(p.rangedSkills) +
      combatSpent +
      magicPassiveSpent +
      sumObj(p.spells) +
      sumObj(p.auras) +
      sumObj(p.creatureSpecs) +
      globalSpent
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
  if (branchId.startsWith('magicPassive:')) {
    const meta = MAGIC_PASSIVE_CATALOG[branchId.slice(13)];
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
  if (branchId.startsWith('race:')) {
    const key = branchId.slice(5);
    const meta = RACE_CATALOG[key];
    if (!meta) return { allowed: false, requiredLevel: 1, tierRank: 1, reason: 'Неизвестная раса.' };
    const chosenRace = hero?.perks?.raceId && RACE_CATALOG[hero.perks.raceId] ? hero.perks.raceId : null;
    if (chosenRace === key) {
      return { allowed: false, requiredLevel: 1, tierRank: 1, alreadyTaken: true, reason: 'Раса уже выбрана.' };
    }
    if (chosenRace && chosenRace !== key) {
      return {
        allowed: false,
        requiredLevel: 1,
        tierRank: 1,
        blockedByRace: chosenRace,
        reason: `Уже выбрана раса «${RACE_CATALOG[chosenRace].name}» (доступна только одна).`,
      };
    }
    return { allowed: true, requiredLevel: 1, tierRank: 1 };
  }
  return { allowed: true, requiredLevel: 1, tierRank: 1 };
}

export function getPerkUpgradeCost(hero, branchId) {
  if (!branchId) return 1;
  if (branchId.startsWith('magicPassive:')) {
    const key = branchId.slice(13);
    const meta = MAGIC_PASSIVE_CATALOG[key];
    if (meta?.costType === 'exp2') {
      const curLv = Math.max(0, Math.floor(Number(hero?.perks?.magicPassives?.[key] || 0)));
      return Math.pow(2, curLv);
    }
    return 1;
  }
  if (branchId.startsWith('combat:')) {
    const key = branchId.slice(7);
    const meta = COMBAT_SKILL_CATALOG[key];
    if (meta?.costType === 'step10') {
      const curLv = Math.max(0, Math.floor(Number(hero?.perks?.combatSkills?.[key] || 0)));
      return 1 + Math.floor(curLv / 10);
    }
    if (meta?.costType === 'linear10') {
      const curLv = Math.max(0, Math.floor(Number(hero?.perks?.combatSkills?.[key] || 0)));
      return 10 + curLv * 10;
    }
    return Math.max(1, Math.floor(Number(meta?.cost || 1)));
  }
  if (branchId.startsWith('global:')) {
    const key = branchId.slice(7);
    const meta = GLOBAL_SKILL_CATALOG[key];
    return Math.max(1, Math.floor(Number(meta?.cost || 1)));
  }
  if (branchId.startsWith('aura:')) {
    const key = branchId.slice(5);
    const meta = AURA_CATALOG[key];
    return Math.max(1, Math.floor(Number(meta?.tierRank || 1)));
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
      reason:
        req.reason ||
        `Требуется уровень героя ≥ ${req.requiredLevel}${req.tierRank ? ` (ранг ${req.tierRank}, 10×(${req.tierRank}−1))` : ''}.`,
    };
  }

  if (branchId === 'standard') {
    return { ok: false, reason: 'Способность «Стандартный бой» удалена.' };
  } else if (branchId.startsWith('race:')) {
    const key = branchId.slice(5);
    if (!RACE_CATALOG[key]) return { ok: false, reason: 'Неизвестная способность расы.' };
    if (hero.perks.raceId) {
      return { ok: false, reason: `Способность расы уже выбрана («${RACE_CATALOG[hero.perks.raceId]?.name || hero.perks.raceId}»).` };
    }
    hero.perks.raceId = key;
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
  } else if (branchId.startsWith('magicPassive:')) {
    const key = branchId.slice(13);
    if (!MAGIC_PASSIVE_CATALOG[key]) return { ok: false, reason: 'Неизвестная пассивная способность магии.' };
    if (!hero.perks.magicPassives) hero.perks.magicPassives = {};
    hero.perks.magicPassives[key] = (hero.perks.magicPassives[key] || 0) + 1;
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

export function getHeroUnlockedAuras(heroOrUnit) {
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

export function getHeroActiveAuras(heroOrUnit) {
  const unlocked = getHeroUnlockedAuras(heroOrUnit);
  if (Array.isArray(heroOrUnit?.enabledAuraIds)) {
    const enabled = new Set(heroOrUnit.enabledAuraIds);
    return unlocked.filter((a) => enabled.has(a.id));
  }
  return unlocked;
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

export function getHeroMagicAttackRange(heroOrUnit) {
  const lv = Math.max(0, Math.floor(Number(heroOrUnit?.perks?.magicPassives?.magic_attack || 0)));
  return lv > 0 ? 4 + lv : 0;
}

export function getHeroExplosiveMagicSpec(heroOrUnit) {
  const mp = heroOrUnit?.perks?.magicPassives;
  if (!mp) return null;
  const tiers = ['explosive_magic_2', 'explosive_magic_3', 'explosive_magic_4']
    .map((id) => {
      const meta = MAGIC_PASSIVE_CATALOG[id];
      const level = Math.max(0, Math.floor(Number(mp[id] || 0)));
      return {
        id,
        name: meta.name,
        tierRank: meta.tierRank,
        radius: meta.blastRadius,
        pctPerLevel: meta.pctPerLevel,
        level,
        color: meta.color,
      };
    })
    .filter((t) => t.level > 0);
  if (!tiers.length) return null;
  const maxRadius = Math.max(...tiers.map((t) => t.radius));
  const highest = tiers[tiers.length - 1];
  const pctAtDist = (dist) =>
    tiers.reduce((sum, t) => (t.radius >= dist ? sum + t.level * t.pctPerLevel : sum), 0);
  return {
    tiers,
    maxRadius,
    color: highest.color,
    pctAtDist,
    blastPctNear: pctAtDist(1),
  };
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
    .map((id) => {
      const level = toLv(cs[id]);
      return {
        id,
        radius: COMBAT_SKILL_CATALOG[id].whirlwindRadius || 1,
        level,
        pct: level > 0 ? 0.05 + (level - 1) * 0.02 : 0,
      };
    })
    .filter((t) => t.level > 0);
  return {
    retaliationBonus: toLv(cs.retaliation),
    noRetaliationLevel: toLv(cs.no_retaliation),
    extraAttackHits: toLv(cs.attack_speed),
    extraCounterHits: toLv(cs.counter_frequency),
    horizontalStrikeLevel: toLv(cs.horizontal_strike),
    piercingTiers,
    whirlwindTiers,
    vampirismPct: toLv(cs.vampirism) * (COMBAT_SKILL_CATALOG.vampirism?.perRank || 1),
  };
}

export function getHeroVampirismPct(heroOrUnit) {
  const lv = Math.max(0, Math.floor(Number(heroOrUnit?.perks?.combatSkills?.vampirism || 0)));
  return lv * (COMBAT_SKILL_CATALOG.vampirism?.perRank || 1);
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

export function getAuraEffectNumbers(auraPerk, forcedRank = null) {
  const rank = Math.max(0, Math.floor(Number(forcedRank ?? auraPerk?.rank ?? 0)));
  if (!auraPerk || rank <= 0) return { atkPct: 0, defPct: 0, flatDmg: 0, magMult: 0 };
  if (auraPerk.mode === 'buff') {
    const stat = auraPerk.buffStat || (auraPerk.family === 'bulwark' || String(auraPerk.id || '').startsWith('bulwark') ? 'def' : 'atk');
    if (stat === 'def') return { atkPct: 0, defPct: 0.1 + rank * 0.02, flatDmg: 0, magMult: 0 };
    return { atkPct: 0.08 + rank * 0.05, defPct: 0, flatDmg: 0, magMult: 0 };
  }
  if (auraPerk.mode === 'debuff') {
    const pct = calcDebuffAuraPct(rank);
    const stat = auraPerk.debuffStat || (auraPerk.family === 'weakness' || String(auraPerk.id || '').startsWith('weakness') ? 'atk' : 'def');
    if (stat === 'atk') return { atkPct: -pct, defPct: 0, flatDmg: 0, magMult: 0 };
    return { atkPct: 0, defPct: -pct, flatDmg: 0, magMult: 0 };
  }
  return { atkPct: 0, defPct: 0, flatDmg: 6 + rank * 4, magMult: 0.25 };
}

export function formatAuraEffectText(auraPerk, level = 1) {
  if (!auraPerk) return '';
  const lv = Math.max(1, Math.floor(Number(level || 1)));
  const eff = getAuraEffectNumbers(auraPerk, lv);
  const rad = getAuraRadius({ ...auraPerk, rank: lv });
  if (auraPerk.mode === 'buff') {
    const stat = auraPerk.buffStat || (auraPerk.family === 'bulwark' || String(auraPerk.id || '').startsWith('bulwark') ? 'def' : 'atk');
    if (stat === 'def') return `+${formatSignedPct(eff.defPct)}% ЗАЩ, R${rad}`;
    return `+${formatSignedPct(eff.atkPct)}% АТК, R${rad}`;
  }
  if (auraPerk.mode === 'debuff') {
    const stat = auraPerk.debuffStat || (auraPerk.family === 'weakness' || String(auraPerk.id || '').startsWith('weakness') ? 'atk' : 'def');
    if (stat === 'atk') return `${formatSignedPct(eff.atkPct)}% АТК, R${rad}`;
    return `${formatSignedPct(eff.defPct)}% ЗАЩ, R${rad}`;
  }
  const elName = ELEMENTS[auraPerk.element]?.name || AURA_ELEMENTS[auraPerk.element]?.name || 'Стихия';
  return `${eff.flatDmg} + 0.25×МАГ (${elName}), R${rad}`;
}

export function getAuraColor(auraPerk) {
  if (!auraPerk || auraPerk.rank <= 0) return 'rgba(242,202,107,0.2)';
  if (auraPerk.mode === 'buff') {
    const stat = auraPerk.buffStat || (auraPerk.family === 'bulwark' || String(auraPerk.id || '').startsWith('bulwark') ? 'def' : 'atk');
    return stat === 'def' ? 'rgba(94, 184, 232, 0.88)' : 'rgba(240, 179, 90, 0.88)';
  }
  if (auraPerk.mode === 'debuff') {
    const stat = auraPerk.debuffStat || (auraPerk.family === 'weakness' || String(auraPerk.id || '').startsWith('weakness') ? 'atk' : 'def');
    return stat === 'atk' ? 'rgba(224, 108, 117, 0.88)' : 'rgba(196, 128, 240, 0.88)';
  }
  const el = ELEMENTS[auraPerk.element] || AURA_ELEMENTS[auraPerk.element] || AURA_ELEMENTS.fire;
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

export function getMagicCooldown() {
  return 0;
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

function getUnitOccupiedHexesInline(unit) {
  if (!unit) return [];
  if ((unit.width || 1) >= 2 && unit.team !== undefined) {
    const dx = unit.team === 'enemy' ? 1 : -1;
    return [
      { q: unit.q, r: unit.r },
      { q: unit.q + dx, r: unit.r },
    ];
  }
  return [{ q: unit.q, r: unit.r }];
}

function getAdjacentHexPair(attacker, target) {
  const aHexes = getUnitOccupiedHexesInline(attacker);
  const tHexes = getUnitOccupiedHexesInline(target);
  for (const ah of aHexes) {
    const ac = offsetToCube(ah.q, ah.r);
    for (const th of tHexes) {
      const tc = offsetToCube(th.q, th.r);
      const d = Math.max(Math.abs(tc.x - ac.x), Math.abs(tc.y - ac.y), Math.abs(tc.z - ac.z));
      if (d === 1) return { ah, th };
    }
  }
  return { ah: aHexes[0] || attacker, th: tHexes[0] || target };
}

/**
 * Гексы дуги «Горизонтального удара»: соседние одновременно с атакующим и целью.
 */
export function getMeleeArcHexes(attacker, target) {
  const { ah, th } = getAdjacentHexPair(attacker, target);
  const aOccupied = new Set(getUnitOccupiedHexesInline(attacker).map((h) => `${h.q},${h.r}`));
  const aNeighbors = new Set(getHexNeighbors(ah.q, ah.r).map((n) => `${n.q},${n.r}`));
  return getHexNeighbors(th.q, th.r).filter(
    (n) => aNeighbors.has(`${n.q},${n.r}`) && !aOccupied.has(`${n.q},${n.r}`)
  );
}

/**
 * Гексы позади цели для «Пробивающего удара» (от 1 до range гексов строго за целью).
 */
export function getMeleePierceHexes(attacker, target, range = 1) {
  const maxLen = Math.max(0, Math.floor(Number(range || 0)));
  if (maxLen <= 0) return [];
  const { ah, th } = getAdjacentHexPair(attacker, target);
  const ac = offsetToCube(ah.q, ah.r);
  const tc = offsetToCube(th.q, th.r);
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
  const seeds = getUnitOccupiedHexesInline(attacker);
  const out = [];
  const visited = new Set(seeds.map((s) => `${s.q},${s.r}`));
  let frontier = seeds.map((s) => ({ q: s.q, r: s.r, dist: 0 }));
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

export const CREATURE_SPEC_BONUS_PER_RANK_BY_TIER = {
  1: 0.005,
  2: 0.01,
  3: 0.015,
  4: 0.022,
  5: 0.03,
  6: 0.04,
  7: 0.05,
  8: 0.06,
};

export const CREATURE_SPEC_BONUS_CAP_BY_TIER = {
  1: 0.6,
  2: 0.75,
  3: 0.9,
  4: 1.1,
  5: 1.3,
  6: 1.5,
  7: 1.75,
  8: 2.0,
};

export function getCreatureSpecPerRankPct(tierRank) {
  const t = Math.max(1, Math.min(8, Math.floor(Number(tierRank || 1))));
  return CREATURE_SPEC_BONUS_PER_RANK_BY_TIER[t] ?? 0.03;
}

export function getCreatureSpecBonusPct(tierRank, rank) {
  const t = Math.max(1, Math.min(8, Math.floor(Number(tierRank || 1))));
  const r = Math.max(0, Math.floor(Number(rank || 0)));
  if (r <= 0) return 0;
  const perRank = getCreatureSpecPerRankPct(t);
  const cap = CREATURE_SPEC_BONUS_CAP_BY_TIER[t] ?? 1.5;
  return Math.round(Math.min(cap, r * perRank) * 1000) / 1000;
}

/**
 * Бонус специализации по существу от ОДНОГО героя:
 * - Статы союзного существа (HP, атака/урон, защита) масштабируются от ранга существа (T1: +0.5%/ур. .. T8: +6%/ур.) с потолком.
 */
export function getHeroSpecBonus(hero, unitTypeId) {
  const meta = unitTypeId ? getCreatureSpecMeta(unitTypeId) : null;
  const creatureTier = Math.max(1, Math.floor(Number(meta?.tierRank || meta?.creatureLevel || 1)));
  if (!hero || !unitTypeId) {
    return { rank: 0, heroLevel: 0, creatureTier, heroId: null, heroName: '', statPct: 0 };
  }
  const specs = hero.perks?.creatureSpecs || {};
  let rank = Math.max(0, Math.floor(Number(specs[unitTypeId] || 0)));
  if (rank === 0 && hero.perks?.creatureSpec?.unitTypeId === unitTypeId && hero.perks?.creatureSpec?.rank > 0) {
    rank = Math.max(0, Math.floor(Number(hero.perks.creatureSpec.rank || 0)));
  }
  const heroLevel = Math.max(1, Math.floor(Number(hero.level || 1)));
  if (rank <= 0) {
    return { rank: 0, heroLevel, creatureTier, heroId: hero.id || hero.sourceHeroId || null, heroName: hero.name || '', statPct: 0 };
  }
  return {
    rank,
    heroLevel,
    creatureTier,
    heroId: hero.id || hero.sourceHeroId || null,
    heroName: hero.name || '',
    statPct: getCreatureSpecBonusPct(creatureTier, rank),
  };
}

/**
 * Не стакается между героями в одном отряде: берётся максимальный бонус.
 */
export function getSquadBestCreatureSpec(heroes, unitTypeId) {
  let best = { rank: 0, heroLevel: 0, creatureTier: 1, heroId: null, heroName: '', statPct: 0 };
  for (const h of heroes || []) {
    const b = getHeroSpecBonus(h, unitTypeId);
    if (b.rank <= 0) continue;
    if (
      b.statPct > best.statPct ||
      (b.statPct === best.statPct && b.rank > best.rank) ||
      (b.statPct === best.statPct && b.rank === best.rank && b.heroLevel > best.heroLevel)
    ) {
      best = b;
    }
  }
  return best;
}

export function resolveSquadNecromancyAllocations(heroes) {
  // Внутри одного ранга некромантия не стакается: берётся максимальный уровень среди героев отряда.
  const maxById = new Map();
  const ownersById = new Map();
  for (const h of heroes || []) {
    const gs = h?.perks?.globalSkills || {};
    const hid = h?.id || h?.sourceHeroId || null;
    for (const id of NECROMANCY_SKILL_IDS) {
      const lv = Math.max(0, Math.floor(Number(gs[id] || 0)));
      if (lv > 0) {
        const per = GLOBAL_SKILL_CATALOG[id]?.perRank || 1;
        const pct = lv * per;
        const curMax = maxById.get(id) || 0;
        if (pct > curMax) {
          maxById.set(id, pct);
          ownersById.set(id, hid ? [hid] : []);
        } else if (pct === curMax && hid) {
          const list = ownersById.get(id) || [];
          if (!list.includes(hid)) list.push(hid);
          ownersById.set(id, list);
        }
      }
    }
  }
  const sortedIds = [...maxById.keys()].sort(
    (a, b) => (GLOBAL_SKILL_CATALOG[b]?.tierRank || 1) - (GLOBAL_SKILL_CATALOG[a]?.tierRank || 1)
  );
  let rawTotalPct = 0;
  let remainingPct = 100;
  let totalPct = 0;
  const allocations = [];
  for (const id of sortedIds) {
    const meta = GLOBAL_SKILL_CATALOG[id];
    const rawPct = maxById.get(id) || 0;
    rawTotalPct += rawPct;
    if (remainingPct <= 0 || rawPct <= 0) continue;
    const pct = Math.min(rawPct, remainingPct);
    remainingPct -= pct;
    totalPct += pct;
    allocations.push({
      id,
      rank: meta?.tierRank || 1,
      unitTypeId: meta?.raiseUnitId || 'ud_skeleton',
      pct,
      rawPct,
      ownerHeroIds: ownersById.get(id) || [],
    });
  }
  return { totalPct, rawTotalPct, capped: rawTotalPct > 100, allocations };
}

export function getHeroGlobalSkillBonuses(hero) {
  const gs = hero?.perks?.globalSkills || {};
  const necroPctRaw = NECROMANCY_SKILL_IDS.reduce((sum, id) => {
    const lv = Math.max(0, Math.floor(Number(gs[id] || 0)));
    return sum + lv * (GLOBAL_SKILL_CATALOG[id]?.perRank || 1);
  }, 0);
  return {
    gold: Math.max(0, Math.floor(Number(gs.gold_income || 0))) * GLOBAL_SKILL_CATALOG.gold_income.perRank,
    wood: Math.max(0, Math.floor(Number(gs.wood_income || 0))) * GLOBAL_SKILL_CATALOG.wood_income.perRank,
    metal: Math.max(0, Math.floor(Number(gs.metal_income || 0))) * GLOBAL_SKILL_CATALOG.metal_income.perRank,
    sulfur: Math.max(0, Math.floor(Number(gs.sulfur_income || 0))) * GLOBAL_SKILL_CATALOG.sulfur_income.perRank,
    crystals: Math.max(0, Math.floor(Number(gs.crystals_income || 0))) * GLOBAL_SKILL_CATALOG.crystals_income.perRank,
    mercury: Math.max(0, Math.floor(Number(gs.mercury_income || 0))) * GLOBAL_SKILL_CATALOG.mercury_income.perRank,
    gems: Math.max(0, Math.floor(Number(gs.gems_income || 0))) * GLOBAL_SKILL_CATALOG.gems_income.perRank,
    mapSpeed: Math.max(0, Math.floor(Number(gs.map_speed || 0))) * GLOBAL_SKILL_CATALOG.map_speed.perRank,
    hpRegen: Math.max(0, Math.floor(Number(gs.hp_regen || 0))) * GLOBAL_SKILL_CATALOG.hp_regen.perRank,
    mpRegen: Math.max(0, Math.floor(Number(gs.mp_regen || 0))) * GLOBAL_SKILL_CATALOG.mp_regen.perRank,
    necromancyPct: Math.min(100, necroPctRaw),
  };
}

export function getSquadGlobalBonuses(heroes) {
  const sum = {
    gold: 0,
    wood: 0,
    metal: 0,
    sulfur: 0,
    crystals: 0,
    mercury: 0,
    gems: 0,
    mapSpeed: 0,
    hpRegen: 0,
    mpRegen: 0,
    necromancyPct: 0,
  };
  for (const h of heroes || []) {
    const b = getHeroGlobalSkillBonuses(h);
    sum.gold += b.gold;
    sum.wood += b.wood;
    sum.metal += b.metal;
    sum.sulfur += b.sulfur;
    sum.crystals += b.crystals;
    sum.mercury += b.mercury;
    sum.gems += b.gems;
    sum.mapSpeed += b.mapSpeed;
    sum.hpRegen += b.hpRegen;
    sum.mpRegen += b.mpRegen;
  }
  sum.necromancyPct = resolveSquadNecromancyAllocations(heroes).totalPct;
  return sum;
}
