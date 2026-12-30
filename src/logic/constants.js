export const MAP_SIZES = {
  S: { id: 'S', label: 'S (36×36)', name: 'Малая', cols: 36, rows: 36, castles: 3, mines: 4, dwellings: 4, shrines: 4, chests: 10, goldPiles: 10, enemies: 16 },
  M: { id: 'M', label: 'M (72×72)', name: 'Средняя', cols: 72, rows: 72, castles: 5, mines: 7, dwellings: 6, shrines: 6, chests: 20, goldPiles: 18, enemies: 30 },
  L: { id: 'L', label: 'L (108×108)', name: 'Большая', cols: 108, rows: 108, castles: 7, mines: 10, dwellings: 9, shrines: 9, chests: 32, goldPiles: 28, enemies: 46 },
  XL: { id: 'XL', label: 'XL (144×144)', name: 'Очень большая', cols: 144, rows: 144, castles: 9, mines: 14, dwellings: 12, shrines: 12, chests: 45, goldPiles: 40, enemies: 64 },
  XL2: { id: 'XL2', label: 'XL×2 (204×204)', name: 'Гигантская ×2', cols: 204, rows: 204, castles: 12, mines: 20, dwellings: 16, shrines: 16, chests: 64, goldPiles: 56, enemies: 88 },
  XL3: { id: 'XL3', label: 'XL×3 (250×250)', name: 'Колоссальная ×3', cols: 250, rows: 250, castles: 15, mines: 24, dwellings: 20, shrines: 20, chests: 80, goldPiles: 70, enemies: 112 },
  XL4: { id: 'XL4', label: 'XL×4 (288×288)', name: 'Титан ×4', cols: 288, rows: 288, castles: 18, mines: 28, dwellings: 24, shrines: 24, chests: 96, goldPiles: 84, enemies: 136 },
  XL5: { id: 'XL5', label: 'XL×5 (322×322)', name: 'Мировая ×5', cols: 322, rows: 322, castles: 21, mines: 32, dwellings: 28, shrines: 28, chests: 112, goldPiles: 98, enemies: 160 },
};
export const MAP_SIZE_IDS = Object.keys(MAP_SIZES);
export const DEFAULT_MAP_SIZE_ID = 'M';

export const EXPEDITION_DIFFICULTIES = {
  1: {
    id: 1,
    name: 'Пешка',
    label: 'Легко',
    color: '#7ee39b',
    enemyPowerMult: 0.35,
    enemyCountMult: 1.0,
    castleMult: 0.25,
    goldRewardMult: 0.8,
    lootLevelBonus: 0,
    startGold: 240,
    startWood: 6,
    startMetal: 4,
    startSulfur: 2,
    startCrystals: 2,
    startMercury: 2,
    startGems: 2,
    desc: 'Меньше врагов (35% силы) и запас ресурсов на старте. Для выхода: 1 бой.',
  },
  2: {
    id: 2,
    name: 'Оруженосец',
    label: 'Спокойно',
    color: '#a8e07c',
    enemyPowerMult: 0.5,
    enemyCountMult: 1.25,
    castleMult: 0.35,
    goldRewardMult: 0.9,
    lootLevelBonus: 0,
    startGold: 200,
    startWood: 4,
    startMetal: 2,
    startSulfur: 1,
    startCrystals: 1,
    startMercury: 1,
    startGems: 1,
    desc: 'Щадящая сила врагов (50%), +25% бродячих отрядов. Для выхода: 2 боя.',
  },
  3: {
    id: 3,
    name: 'Рыцарь',
    label: 'Обычная',
    color: '#f2ca6b',
    enemyPowerMult: 0.7,
    enemyCountMult: 1.55,
    castleMult: 0.45,
    goldRewardMult: 1.0,
    lootLevelBonus: 0,
    startGold: 160,
    startWood: 2,
    startMetal: 1,
    startSulfur: 1,
    startCrystals: 1,
    startMercury: 0,
    startGems: 0,
    desc: 'Сбалансированная сложность (70% силы врагов), +55% бродячих отрядов. Для выхода: 3 боя.',
  },
  4: {
    id: 4,
    name: 'Барон',
    label: 'Сложно',
    color: '#f5a653',
    enemyPowerMult: 1.0,
    enemyCountMult: 1.9,
    castleMult: 0.65,
    goldRewardMult: 1.2,
    lootLevelBonus: 1,
    startGold: 130,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Базовая сила врагов (100%, +90% отрядов), выше награда. Для выхода: 4 боя.',
  },
  5: {
    id: 5,
    name: 'Полководец',
    label: 'Тяжело',
    color: '#f0785d',
    enemyPowerMult: 1.5,
    enemyCountMult: 2.25,
    castleMult: 0.9,
    goldRewardMult: 1.45,
    lootLevelBonus: 1,
    startGold: 110,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Опасные гарнизоны (150% силы), +125% бродячих отрядов. Для выхода: 5 боёв.',
  },
  6: {
    id: 6,
    name: 'Безумие',
    label: 'Кошмар',
    color: '#e05272',
    enemyPowerMult: 2.2,
    enemyCountMult: 2.6,
    castleMult: 1.25,
    goldRewardMult: 1.75,
    lootLevelBonus: 2,
    startGold: 90,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: '220% силы врагов, +160% бродячих отрядов, +2 к уровню добычи и +75% золота. Для выхода: 6 боёв.',
  },
  7: {
    id: 7,
    name: 'Тиран',
    label: 'Ад',
    color: '#d94162',
    enemyPowerMult: 3.2,
    enemyCountMult: 2.95,
    castleMult: 1.75,
    goldRewardMult: 2.1,
    lootLevelBonus: 2,
    startGold: 75,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Жестокая проверка армии: 320% силы врагов, +195% отрядов. Для выхода: 7 боёв.',
  },
  8: {
    id: 8,
    name: 'Властелин',
    label: 'Бездна',
    color: '#c044c9',
    enemyPowerMult: 4.5,
    enemyCountMult: 3.3,
    castleMult: 2.35,
    goldRewardMult: 2.55,
    lootLevelBonus: 3,
    startGold: 60,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Тёмные земли: 450% силы врагов, +230% отрядов, добыча +3 ур. Для выхода: 8 боёв.',
  },
  9: {
    id: 9,
    name: 'Архонт',
    label: 'Пекло',
    color: '#9c4ce8',
    enemyPowerMult: 6.3,
    enemyCountMult: 3.65,
    castleMult: 3.2,
    goldRewardMult: 3.1,
    lootLevelBonus: 3,
    startGold: 45,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Полчища чудищ: 630% силы врагов, +265% отрядов, +210% золота. Для выхода: 9 боёв.',
  },
  10: {
    id: 10,
    name: 'Божество',
    label: 'Легенда',
    color: '#ff4d6d',
    enemyPowerMult: 8.8,
    enemyCountMult: 4.0,
    castleMult: 4.3,
    goldRewardMult: 3.8,
    lootLevelBonus: 4,
    startGold: 30,
    startWood: 0,
    startMetal: 0,
    startSulfur: 0,
    startCrystals: 0,
    startMercury: 0,
    startGems: 0,
    desc: 'Предельная сложность: 880% силы врагов, +300% отрядов, добыча +4 ур. Для выхода: 10 боёв.',
  },
};
export const EXPEDITION_DIFFICULTY_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const DEFAULT_EXPEDITION_DIFFICULTY = 3;

export const MAP_COLS = MAP_SIZES.M.cols;
export const MAP_ROWS = MAP_SIZES.M.rows;

export const HEX_COLS = 15;
export const HEX_ROWS = 11;

export const INITIAL_TAVERN_SLOTS = 7;
export const MAX_TAVERN_SLOTS = 8;
export const MAX_TOTAL_HEROES = 8;
export const MAX_EXPEDITION_UNITS = 7;
export const MAX_ACTIVE_SQUAD = 7;
export const MIN_ACTIVE_SQUAD = 1;
export const MAX_SUPPORT_UNITS = 7;
export const MAX_EXTRACT_SLOTS = 3;
export const BELT_SIZE = 6;
export const BACKPACK_SIZE = 10;
export const BUFF_XP_TRANSFER_RATIO = 0.25;

// HoMM3-шкала очков хода: дорога = 0.75 (20 клеток), луг = 1.0 (15 клеток), лес = 1.5 (10 клеток), диагональ ×1.41
export const BASE_MOVE_POINTS = 15;
export const STARTING_META_GOLD = 2500;
export const BASE_SLOT_PRICE = 100;
export const BASE_HIRE_PRICE = 100;
export const SHOP_REFRESH_PRICE = 35;

export const STORAGE_KEY = 'citadel_extraction_tactics_v1';

export const ELEMENTS = {
  water: { id: 'water', name: 'Вода', short: 'Вод', color: '#4ea8f0' },
  earth: { id: 'earth', name: 'Земля', short: 'Зем', color: '#c2a06b' },
  air: { id: 'air', name: 'Воздух', short: 'Воз', color: '#a3ebff' },
  fire: { id: 'fire', name: 'Огонь', short: 'Огн', color: '#ff8a42' },
  light: { id: 'light', name: 'Свет', short: 'Свт', color: '#ffec99' },
  dark: { id: 'dark', name: 'Тьма', short: 'Тьм', color: '#a97be8' },
};
export const ELEMENT_IDS = ['water', 'earth', 'air', 'fire', 'light', 'dark'];

export const CREATURE_TYPES = {
  living: { id: 'living', name: 'Живое', short: 'Живое', color: '#ffec99', baseResistElement: 'light', baseResistPct: 200, desc: 'Базово +200% к сопротивлению свету.' },
  undead: { id: 'undead', name: 'Нежить', short: 'Нежить', color: '#a97be8', baseResistElement: 'dark', baseResistPct: 200, desc: 'Базово +200% к сопротивлению тьме.' },
  water: { id: 'water', name: 'Дитя воды', short: 'Вода', color: '#4ea8f0', baseResistElement: 'water', baseResistPct: 200, desc: 'Базово +200% к сопротивлению воде.' },
  earth: { id: 'earth', name: 'Дитя земли', short: 'Земля', color: '#c2a06b', baseResistElement: 'earth', baseResistPct: 200, desc: 'Базово +200% к сопротивлению земле.' },
  air: { id: 'air', name: 'Дитя воздуха', short: 'Воздух', color: '#a3ebff', baseResistElement: 'air', baseResistPct: 200, desc: 'Базово +200% к сопротивлению воздуху.' },
  fire: { id: 'fire', name: 'Дитя огня', short: 'Огонь', color: '#ff8a42', baseResistElement: 'fire', baseResistPct: 200, desc: 'Базово +200% к сопротивлению огню.' },
  light: { id: 'light', name: 'Дитя света', short: 'Свет', color: '#fff3ad', baseResistElement: 'light', baseResistPct: 200, desc: 'Базово +200% к сопротивлению свету.' },
  dark: { id: 'dark', name: 'Нежить', short: 'Нежить', color: '#c084fc', baseResistElement: 'dark', baseResistPct: 200, desc: 'Базово +200% к сопротивлению тьме.' },
};
export const CREATURE_TYPE_IDS = Object.keys(CREATURE_TYPES);

export function getCreatureTypeMeta(tplOrTypeId) {
  if (!tplOrTypeId) return CREATURE_TYPES.living;
  if (typeof tplOrTypeId === 'string') {
    return CREATURE_TYPES[tplOrTypeId] || CREATURE_TYPES.living;
  }
  const tpl = tplOrTypeId;
  if (tpl.creatureType && CREATURE_TYPES[tpl.creatureType]) {
    return CREATURE_TYPES[tpl.creatureType];
  }
  if (tpl.faction === 'undead' || tpl.id === 'skeleton' || tpl.id === 'lich_archon' || tpl.id === 'dark_knight' || tpl.enemyTypeId === 'skeleton' || tpl.enemyTypeId === 'lich_archon' || tpl.enemyTypeId === 'dark_knight') {
    return CREATURE_TYPES.undead;
  }
  if (tpl.element && CREATURE_TYPES[tpl.element]) {
    return CREATURE_TYPES[tpl.element];
  }
  return CREATURE_TYPES.living;
}

export function createZeroResists() {
  return { water: 0, earth: 0, air: 0, fire: 0, light: 0, dark: 0 };
}

export function getDefaultCreatureResists(tpl) {
  const res = createZeroResists();
  if (!tpl) {
    res.light = 200;
    return res;
  }
  if (tpl.resists && typeof tpl.resists === 'object') {
    for (const id of ELEMENT_IDS) {
      if (typeof tpl.resists[id] === 'number' && Number.isFinite(tpl.resists[id])) {
        res[id] = Math.max(-100, Math.round(tpl.resists[id]));
      }
    }
    return res;
  }
  const typeMeta = getCreatureTypeMeta(tpl);
  res[typeMeta.baseResistElement] = typeMeta.baseResistPct;
  return res;
}

// Единые базовые характеристики для всех образов — выбор внешности и уровень НЕ дают автоматического прироста статов!
export const BASE_HERO_STATS = { hp: 120, atk: 12, def: 8, ranged: 11, mag: 11, mp: 35, spd: 10 };
export const BASE_HERO_GROWTH = { hp: 0, atk: 0, def: 0, ranged: 0, mag: 0, mp: 0, spd: 0 };

// Образы героев — ТОЛЬКО внешность (имя/цвет/силуэт). Никаких встроенных способностей, заклинаний или бонусов статов!
export const ROLES = {
  warrior: {
    id: 'warrior',
    name: 'Воин',
    short: 'ВОИ',
    color: '#d45a4f',
    skillName: null,
    skillDesc: null,
    skillCooldown: 0,
    skillMpCost: 0,
    range: 1,
    skillRange: 1,
    moveRange: 5,
    baseStats: { ...BASE_HERO_STATS },
    growth: { ...BASE_HERO_GROWTH },
  },
  healer: {
    id: 'healer',
    name: 'Клирик',
    short: 'КЛР',
    color: '#4ea86d',
    skillName: null,
    skillDesc: null,
    skillCooldown: 0,
    skillMpCost: 0,
    range: 1,
    skillRange: 1,
    moveRange: 5,
    baseStats: { ...BASE_HERO_STATS },
    growth: { ...BASE_HERO_GROWTH },
  },
  archer: {
    id: 'archer',
    name: 'Стрелок',
    short: 'СТР',
    color: '#d99642',
    skillName: null,
    skillDesc: null,
    skillCooldown: 0,
    skillMpCost: 0,
    range: 1,
    skillRange: 1,
    moveRange: 5,
    baseStats: { ...BASE_HERO_STATS },
    growth: { ...BASE_HERO_GROWTH },
  },
  buffer: {
    id: 'buffer',
    name: 'Маг',
    short: 'МАГ',
    color: '#5b93d6',
    skillName: null,
    skillDesc: null,
    skillCooldown: 0,
    skillMpCost: 0,
    range: 1,
    skillRange: 1,
    moveRange: 5,
    baseStats: { ...BASE_HERO_STATS },
    growth: { ...BASE_HERO_GROWTH },
  },
};

export const ROLE_IDS = Object.keys(ROLES);

export const RARITIES = [
  { id: 'common', name: 'Обычный', mult: 1.0, statsCount: 1, weight: 46, color: '#d8d2c3' },
  { id: 'uncommon', name: 'Необычный', mult: 1.32, statsCount: 2, weight: 28, color: '#7ed194' },
  { id: 'rare', name: 'Редкий', mult: 1.72, statsCount: 3, weight: 16, color: '#75b0f5' },
  { id: 'epic', name: 'Эпический', mult: 2.25, statsCount: 3, weight: 7.5, color: '#c891f5' },
  { id: 'legendary', name: 'Легендарный', mult: 2.9, statsCount: 4, weight: 2.5, color: '#f5b64d' },
];

export const ITEM_SLOTS = {
  weapon: { id: 'weapon', name: 'Оружие' },
  offhand: { id: 'offhand', name: 'Вторая рука' },
  armor: { id: 'armor', name: 'Броня' },
  helmet: { id: 'helmet', name: 'Шлем' },
  boots: { id: 'boots', name: 'Обувь' },
  gloves: { id: 'gloves', name: 'Перчатки' },
  consumable: { id: 'consumable', name: 'Расходник' },
};

export const STAT_LABELS = {
  hp: { label: 'HP', full: 'Здоровье' },
  atk: { label: 'СИЛ', full: 'Сила' },
  def: { label: 'ЗАЩ', full: 'Защита' },
  ranged: { label: 'СТР', full: 'Стрельба' },
  mag: { label: 'МАГ', full: 'Сила магии' },
  mp: { label: 'MP', full: 'Мана' },
  spd: { label: 'СКР', full: 'Скорость' },
  moveRange: { label: 'ХОД', full: 'Дальность хода' },
  physDmg: { label: 'Физ. урон', full: 'Физический урон оружия' },
  lifesteal: { label: 'Вампиризм', full: 'Вампиризм (ближний бой)', suffix: '%' },
  flat_water: { label: 'Вода урон', full: 'Стихийный урон (вода)' },
  flat_earth: { label: 'Земля урон', full: 'Стихийный урон (земля)' },
  flat_air: { label: 'Воздух урон', full: 'Стихийный урон (воздух)' },
  flat_fire: { label: 'Огонь урон', full: 'Стихийный урон (огонь)' },
  flat_light: { label: 'Свет урон', full: 'Стихийный урон (свет)' },
  flat_dark: { label: 'Тьма урон', full: 'Стихийный урон (тьма)' },
  dmg_water: { label: 'Ур. вода', full: 'Урон водой', suffix: '%' },
  dmg_earth: { label: 'Ур. земля', full: 'Урон землёй', suffix: '%' },
  dmg_air: { label: 'Ур. воздух', full: 'Урон воздухом', suffix: '%' },
  dmg_fire: { label: 'Ур. огонь', full: 'Урон огнём', suffix: '%' },
  dmg_light: { label: 'Ур. свет', full: 'Урон светом', suffix: '%' },
  dmg_dark: { label: 'Ур. тьма', full: 'Урон тьмой', suffix: '%' },
  res_water: { label: 'Сопр. вода', full: 'Сопротивление воде', suffix: '%' },
  res_earth: { label: 'Сопр. земля', full: 'Сопротивление земле', suffix: '%' },
  res_air: { label: 'Сопр. воздух', full: 'Сопротивление воздуху', suffix: '%' },
  res_fire: { label: 'Сопр. огонь', full: 'Сопротивление огню', suffix: '%' },
  res_light: { label: 'Сопр. свет', full: 'Сопротивление свету', suffix: '%' },
  res_dark: { label: 'Сопр. тьма', full: 'Сопротивление тьме', suffix: '%' },
};

export const INVESTABLE_STATS = [
  { id: 'hp', name: 'HP', desc: '+25 к здоровью', perPoint: 25 },
  { id: 'atk', name: 'Сила', desc: '+2 к Силе (+10% к физ. урону оружия)', perPoint: 2 },
  { id: 'def', name: 'Защита', desc: '+1 к защите (снижение входящего урона)', perPoint: 1 },
  { id: 'ranged', name: 'Стрельба', desc: '+2 к Стрельбе (+10% к урону лука)', perPoint: 2 },
  { id: 'mag', name: 'Сила магии', desc: '+2 к Силе магии (+10% к маг. урону и заклинаниям)', perPoint: 2 },
  { id: 'mp', name: 'MP', desc: '+12 к запасу маны для магии и аур', perPoint: 12 },
  { id: 'res_water', name: 'Сопр. воде', desc: '+5% к сопр. воде (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'water' },
  { id: 'res_earth', name: 'Сопр. земле', desc: '+5% к сопр. земле (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'earth' },
  { id: 'res_air', name: 'Сопр. воздуху', desc: '+5% к сопр. воздуху (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'air' },
  { id: 'res_fire', name: 'Сопр. огню', desc: '+5% к сопр. огню (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'fire' },
  { id: 'res_light', name: 'Сопр. свету', desc: '+5% к сопр. свету (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'light' },
  { id: 'res_dark', name: 'Сопр. тьме', desc: '+5% к сопр. тьме (>100% лечит, >200% бонус)', perPoint: 5, isResist: true, element: 'dark' },
];

export const CONSUMABLE_TEMPLATES = {
  hp_potion: {
    id: 'hp_potion',
    name: 'Зелье здоровья',
    kind: 'heal_hp',
    target: 'self',
    color: '#e05c55',
    power: 55,
    desc: 'Восстанавливает 55 HP герою в бою',
    price: 28,
  },
  mp_potion: {
    id: 'mp_potion',
    name: 'Зелье маны',
    kind: 'restore_mp',
    target: 'self',
    color: '#5b93d6',
    power: 32,
    desc: 'Восстанавливает 32 MP герою в бою',
    price: 28,
  },
  scroll_power: {
    id: 'scroll_power',
    name: 'Свиток мощи',
    kind: 'buff_atk',
    target: 'self',
    color: '#f2ca6b',
    power: 0.28,
    turns: 3,
    desc: '+28% Силы и Стрельбы на 3 хода',
    price: 42,
  },
  scroll_shield: {
    id: 'scroll_shield',
    name: 'Свиток щита',
    kind: 'buff_def',
    target: 'self',
    color: '#88b8d6',
    power: 0.35,
    turns: 3,
    desc: '+35% Защиты на 3 хода',
    price: 38,
  },
  scroll_haste: {
    id: 'scroll_haste',
    name: 'Свиток ветра',
    kind: 'buff_spd',
    target: 'self',
    color: '#77e29a',
    power: 3,
    turns: 3,
    desc: '+3 Скорости на 3 хода',
    price: 40,
  },
  scroll_fire: {
    id: 'scroll_fire',
    name: 'Свиток огня',
    kind: 'damage_enemy',
    target: 'enemy',
    color: '#ff8a4d',
    power: 34,
    desc: 'Наносит 34 + 1.1×МАГ огненного урона выбранному врагу',
    price: 48,
  },
};

export const CONSUMABLE_IDS = Object.keys(CONSUMABLE_TEMPLATES);

export const SUPPORT_UNIT_TYPES = {
  banner_guard: {
    id: 'banner_guard',
    creatureType: 'living',
    resists: { water: 10, earth: 15, air: 0, fire: 0, light: 200, dark: -10 },
    name: 'Знаменосец',
    role: 'Пассивная аура (1 гекс)',
    tier: 2,
    cost: 80,
    color: '#c9a64a',
    hp: 58,
    atk: 9,
    def: 8,
    spd: 11,
    range: 1,
    moveRange: 4,
    skillType: 'passive_aura',
    skillName: 'Аура знамени',
    skillDesc: 'Пассивно даёт союзникам в радиусе 1 гекса +15% атаки и +12% защиты (не тратит ход).',
    auraRadius: 1,
    auraAtkPct: 0.15,
    auraDefPct: 0.12,
  },
  hex_acolyte: {
    id: 'hex_acolyte',
    creatureType: 'living',
    resists: { water: 15, earth: 0, air: 10, fire: 0, light: 200, dark: 25 },
    name: 'Колдун дебафов',
    role: 'Ослабление брони и замедление',
    tier: 2,
    cost: 75,
    color: '#9e70c4',
    hp: 44,
    atk: 7,
    def: 5,
    spd: 12,
    range: 1,
    moveRange: 4,
    skillType: 'debuff_enemy',
    skillName: 'Печать упадка',
    skillDesc: '-30% защиты и -2 скорости врагу на 2 хода',
    debuffDefPct: 0.3,
    debuffSpdFlat: 2,
    debuffTurns: 2,
  },
  archer_servant: {
    id: 'archer_servant',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 0, earth: 10, air: 15, fire: 0, light: 200, dark: 0 },
    name: 'Стрелок',
    role: 'Дальний обстрел врагов',
    tier: 2,
    cost: 75,
    color: '#d99642',
    hp: 42,
    atk: 12,
    def: 5,
    spd: 12,
    range: 6,
    moveRange: 4,
    skillType: 'ranged_volley',
    skillName: 'Залп стрел',
    skillDesc: 'Прицельный выстрел на 6 гексов (135% урона)',
  },
  iron_squire: {
    id: 'iron_squire',
    creatureType: 'living',
    resists: { water: 10, earth: 25, air: 0, fire: 15, light: 200, dark: -10 },
    name: 'Страж',
    role: 'Щитовая аура строя',
    tier: 2,
    cost: 75,
    color: '#889990',
    hp: 70,
    atk: 8,
    def: 12,
    spd: 9,
    range: 1,
    moveRange: 3,
    skillType: 'buff_shield',
    skillName: 'Стена щитов',
    skillDesc: '+30% защиты союзнику на 2 хода',
    buffDefPct: 0.3,
    buffTurns: 2,
  },
  war_bard: {
    id: 'war_bard',
    creatureType: 'living',
    resists: { water: 10, earth: 0, air: 20, fire: 10, light: 200, dark: 0 },
    name: 'Боевой бард',
    role: 'Ускорение и бодрость',
    tier: 2,
    cost: 70,
    color: '#6ca8cf',
    hp: 46,
    atk: 8,
    def: 6,
    spd: 13,
    range: 1,
    moveRange: 4,
    skillType: 'buff_haste',
    skillName: 'Марш клинков',
    skillDesc: '+2 скорости и +15% атаки союзнику на 2 хода',
    buffAtkPct: 0.15,
    buffSpdFlat: 2,
    buffTurns: 2,
  },
  // === Замок людей (8 рангов существ) ===
  militia: {
    id: 'militia',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 0, earth: 10, air: 0, fire: 0, light: 200, dark: -10 },
    name: 'Ополченец',
    short: 'ОПЛ',
    role: 'Лёгкая пехота замка',
    tier: 1,
    cost: 35,
    color: '#a3a89a',
    hp: 26,
    atk: 6,
    def: 5,
    spd: 9,
    range: 1,
    moveRange: 4,
    skillType: 'power_strike',
    skillName: 'Удар копьём',
    skillDesc: 'Точный выпад в ближнем бою (125% урона).',
    skillMult: 1.25,
  },
  royal_griffin: {
    id: 'royal_griffin',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 0, earth: -10, air: 30, fire: 10, light: 200, dark: 0 },
    name: 'Королевский грифон',
    short: 'ГРФ',
    role: 'Быстрый штурмовик',
    tier: 3,
    cost: 125,
    color: '#c9a25e',
    hp: 78,
    atk: 15,
    def: 13,
    spd: 13,
    range: 1,
    moveRange: 6,
    skillType: 'power_strike',
    skillName: 'Стремительный бросок',
    skillDesc: 'Натиск с разлёта (135% урона).',
    skillMult: 1.35,
  },
  swordsman: {
    id: 'swordsman',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 10, earth: 20, air: 0, fire: 15, light: 200, dark: -10 },
    name: 'Мечник-ветеран',
    short: 'МЧН',
    role: 'Тяжёлый строй пехоты',
    tier: 4,
    cost: 190,
    color: '#8f9eb3',
    hp: 118,
    atk: 20,
    def: 19,
    spd: 10,
    range: 1,
    moveRange: 4,
    skillType: 'buff_shield',
    skillName: 'Стена щитов',
    skillDesc: '+30% защиты союзнику на 2 хода.',
    buffDefPct: 0.3,
    buffTurns: 2,
  },
  chaplain: {
    id: 'chaplain',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 15, earth: 10, air: 10, fire: 10, light: 200, dark: 20 },
    name: 'Капеллан',
    short: 'КПЛ',
    role: 'Дальняя поддержка и свет',
    tier: 5,
    cost: 260,
    color: '#dfd29b',
    hp: 96,
    atk: 18,
    def: 14,
    mag: 16,
    spd: 11,
    range: 5,
    moveRange: 4,
    skillType: 'heal_ally',
    skillName: 'Благословение света',
    skillDesc: 'Исцеляет союзника и даёт +12% АТК/ЗАЩ на 2 хода.',
    healMult: 2.2,
    buffAtkPct: 0.12,
    buffDefPct: 0.12,
    buffTurns: 2,
  },
  paladin: {
    id: 'paladin',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 15, earth: 20, air: 10, fire: 20, light: 200, dark: 15 },
    name: 'Паладин',
    short: 'ПЛД',
    role: 'Ударная кавалерия',
    tier: 6,
    cost: 380,
    color: '#e0b85a',
    hp: 185,
    atk: 28,
    def: 25,
    spd: 13,
    range: 1,
    moveRange: 6,
    skillType: 'power_strike',
    skillName: 'Кавалерийский натиск',
    skillDesc: 'Сокрушительный удар с разгона (145% урона).',
    skillMult: 1.45,
  },
  archangel: {
    id: 'archangel',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 20, earth: 20, air: 35, fire: 30, light: 200, dark: 25 },
    name: 'Архангел',
    short: 'АРХ',
    role: 'Крылатый защитник зари',
    tier: 7,
    cost: 640,
    color: '#f2e09d',
    hp: 290,
    atk: 42,
    def: 36,
    mag: 22,
    spd: 15,
    range: 1,
    moveRange: 7,
    skillType: 'heal_ally',
    skillName: 'Милость небес',
    skillDesc: 'Мощное исцеление союзника и +20% АТК на 2 хода.',
    healMult: 3.1,
    buffAtkPct: 0.2,
    buffDefPct: 0.1,
    buffTurns: 2,
  },
  seraph: {
    id: 'seraph',
    faction: 'human',
    creatureType: 'living',
    resists: { water: 30, earth: 30, air: 40, fire: 45, light: 200, dark: 35 },
    name: 'Серафим',
    short: 'СРФ',
    role: 'Верховный воин света',
    tier: 8,
    cost: 980,
    color: '#ffefc2',
    hp: 420,
    atk: 54,
    def: 46,
    mag: 28,
    spd: 16,
    range: 1,
    moveRange: 7,
    skillType: 'passive_aura',
    skillName: 'Сияние зари',
    skillDesc: 'Пассивная аура (R2): +20% атаки и +18% защиты всем союзникам рядом.',
    auraRadius: 2,
    auraAtkPct: 0.2,
    auraDefPct: 0.18,
  },
  // === Некрополис / Замок нежити (8 рангов существ) ===
  ud_skeleton: {
    id: 'ud_skeleton',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 20, earth: 10, air: 10, fire: -15, light: -25, dark: 200 },
    name: 'Скелет',
    short: 'СКЛ',
    role: 'Костяная пехота',
    tier: 1,
    cost: 32,
    color: '#c9c5b2',
    hp: 24,
    atk: 6,
    def: 5,
    spd: 9,
    range: 1,
    moveRange: 4,
    skillType: 'power_strike',
    skillName: 'Костяной удар',
    skillDesc: 'Резкий выпад ржавым клинком (125% урона).',
    skillMult: 1.25,
  },
  ud_zombie: {
    id: 'ud_zombie',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 25, earth: 20, air: 0, fire: -25, light: -25, dark: 200 },
    name: 'Зомби',
    short: 'ЗМБ',
    role: 'Стойкий мертвец',
    tier: 2,
    cost: 62,
    color: '#7da176',
    hp: 58,
    atk: 9,
    def: 9,
    spd: 7,
    range: 1,
    moveRange: 3,
    skillType: 'debuff_enemy',
    skillName: 'Трупная чума',
    skillDesc: 'Снижает защиту цели на 15% и скорость на 1 на 2 хода.',
    debuffDefPct: 0.15,
    debuffSpdFlat: 1,
    debuffTurns: 2,
  },
  ud_wraith: {
    id: 'ud_wraith',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 30, earth: 20, air: 40, fire: 0, light: -20, dark: 200 },
    name: 'Призрак',
    short: 'ПРЗ',
    role: 'Быстрый дух ночи',
    tier: 3,
    cost: 130,
    color: '#6ad9cf',
    hp: 74,
    atk: 15,
    def: 12,
    spd: 13,
    range: 1,
    moveRange: 6,
    skillType: 'debuff_enemy',
    skillName: 'Касание стужи',
    skillDesc: 'Леденит врага: -18% атаки и -2 скорости на 2 хода.',
    debuffAtkPct: 0.18,
    debuffSpdFlat: 2,
    debuffTurns: 2,
  },
  ud_vampire: {
    id: 'ud_vampire',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 15, earth: 10, air: 25, fire: -10, light: -30, dark: 200 },
    name: 'Вампир-лорд',
    short: 'ВМП',
    role: 'Ночной хищник',
    tier: 4,
    cost: 195,
    color: '#cf5a6a',
    hp: 112,
    atk: 22,
    def: 17,
    spd: 12,
    range: 1,
    moveRange: 6,
    skillType: 'power_strike',
    skillName: 'Багровый бросок',
    skillDesc: 'Хищный удар в ближнем бою (135% урона).',
    skillMult: 1.35,
  },
  ud_lich: {
    id: 'ud_lich',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 35, earth: 15, air: 15, fire: -10, light: -20, dark: 200 },
    name: 'Лич',
    short: 'ЛИЧ',
    role: 'Дальний некромант',
    tier: 5,
    cost: 270,
    color: '#9b7be6',
    hp: 94,
    atk: 20,
    def: 14,
    mag: 18,
    spd: 11,
    range: 5,
    moveRange: 4,
    skillType: 'debuff_enemy',
    skillName: 'Облако тлена',
    skillDesc: 'Ослабляет цель: -20% защиты и -15% атаки на 2 хода.',
    debuffDefPct: 0.2,
    debuffAtkPct: 0.15,
    debuffTurns: 2,
  },
  ud_dread_knight: {
    id: 'ud_dread_knight',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 25, earth: 30, air: 10, fire: 10, light: -20, dark: 200 },
    name: 'Рыцарь смерти',
    short: 'РСМ',
    role: 'Тёмный всадник',
    tier: 6,
    cost: 390,
    color: '#6b7fa3',
    hp: 192,
    atk: 29,
    def: 26,
    spd: 12,
    range: 1,
    moveRange: 6,
    skillType: 'power_strike',
    skillName: 'Удар проклятия',
    skillDesc: 'Сокрушительный натиск (145% урона).',
    skillMult: 1.45,
  },
  ud_bone_dragon: {
    id: 'ud_bone_dragon',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 30, earth: 35, air: 20, fire: -10, light: -15, dark: 200 },
    name: 'Костяной дракон',
    short: 'КДР',
    role: 'Ужас некрополя',
    tier: 7,
    cost: 630,
    color: '#a3d9c9',
    hp: 285,
    atk: 43,
    def: 35,
    spd: 14,
    range: 1,
    moveRange: 7,
    skillType: 'debuff_enemy',
    skillName: 'Дыхание страха',
    skillDesc: 'Сковывает ужасом: -25% атаки и -20% защиты на 2 хода.',
    debuffAtkPct: 0.25,
    debuffDefPct: 0.2,
    debuffTurns: 2,
  },
  ud_reaper: {
    id: 'ud_reaper',
    faction: 'undead',
    creatureType: 'undead',
    resists: { water: 35, earth: 25, air: 30, fire: 20, light: -15, dark: 200 },
    name: 'Архилич-жнец',
    short: 'АРЖ',
    role: 'Верховный жнец смерти',
    tier: 8,
    cost: 990,
    color: '#7bf0d5',
    hp: 410,
    atk: 55,
    def: 45,
    mag: 30,
    spd: 15,
    range: 4,
    moveRange: 7,
    skillType: 'passive_aura',
    skillName: 'Аура вечной ночи',
    skillDesc: 'Пассивная аура (R2): +22% атаки и +16% защиты всем союзникам рядом.',
    auraRadius: 2,
    auraAtkPct: 0.22,
    auraDefPct: 0.16,
  },
  // === Цитадель стихий / Замок элементалей (8 рангов существ) ===
  el_pixie: {
    id: 'el_pixie',
    faction: 'elemental',
    element: 'light',
    creatureType: 'living',
    resists: { water: 15, earth: 0, air: 25, fire: -10, light: 200, dark: -15 },
    name: 'Фея',
    short: 'ФЕЯ',
    role: 'Быстрая крылатая искорка',
    tier: 1,
    cost: 34,
    color: '#95f2c4',
    hp: 22,
    atk: 6,
    def: 4,
    spd: 12,
    range: 1,
    moveRange: 6,
    skillType: 'power_strike',
    skillName: 'Укол пыльцы',
    skillDesc: 'Стремительный укол крылатого духа (125% урона).',
    skillMult: 1.25,
  },
  el_air: {
    id: 'el_air',
    faction: 'elemental',
    element: 'air',
    creatureType: 'air',
    resists: { water: 15, earth: -20, air: 200, fire: 10, light: 20, dark: 0 },
    attackMode: 'ranged',
    name: 'Элементаль воздуха',
    short: 'ЭЛВ',
    role: 'Стрелок вихря',
    tier: 2,
    cost: 70,
    color: '#a3ebff',
    hp: 46,
    atk: 11,
    def: 7,
    spd: 13,
    range: 5,
    moveRange: 6,
    skillType: 'debuff_enemy',
    skillName: 'Шквальный порыв',
    skillDesc: 'Сбивает врага ветром: -2 скорости и -12% атаки на 2 хода.',
    debuffAtkPct: 0.12,
    debuffSpdFlat: 2,
    debuffTurns: 2,
  },
  el_water: {
    id: 'el_water',
    faction: 'elemental',
    element: 'water',
    creatureType: 'water',
    resists: { water: 200, earth: 20, air: -15, fire: 35, light: 10, dark: 0 },
    name: 'Элементаль воды',
    short: 'ЭВО',
    role: 'Водяной стрелок и лекарь',
    tier: 3,
    cost: 128,
    color: '#4ea8f0',
    hp: 76,
    atk: 14,
    def: 12,
    mag: 14,
    spd: 10,
    range: 4,
    moveRange: 4,
    skillType: 'heal_ally',
    skillName: 'Живая волна',
    skillDesc: 'Омывает союзника целебной водой и даёт +12% защиты на 2 хода.',
    healMult: 2.0,
    buffDefPct: 0.12,
    buffTurns: 2,
  },
  el_earth: {
    id: 'el_earth',
    faction: 'elemental',
    element: 'earth',
    creatureType: 'earth',
    resists: { water: 15, earth: 200, air: -15, fire: 25, light: 0, dark: 10 },
    name: 'Элементаль земли',
    short: 'ЭЗМ',
    role: 'Каменный бастион',
    tier: 4,
    cost: 195,
    color: '#c2a06b',
    hp: 138,
    atk: 19,
    def: 22,
    spd: 7,
    range: 1,
    moveRange: 3,
    skillType: 'buff_shield',
    skillName: 'Каменная кожа',
    skillDesc: '+34% защиты союзнику на 2 хода.',
    buffDefPct: 0.34,
    buffTurns: 2,
  },
  el_fire: {
    id: 'el_fire',
    faction: 'elemental',
    element: 'fire',
    creatureType: 'fire',
    resists: { water: -25, earth: 15, air: 20, fire: 200, light: 15, dark: 0 },
    name: 'Элементаль огня',
    short: 'ЭОГ',
    role: 'Пылающий боец стихии',
    tier: 5,
    cost: 275,
    color: '#ff8a42',
    hp: 124,
    atk: 26,
    def: 15,
    mag: 16,
    spd: 12,
    range: 1,
    moveRange: 5,
    skillType: 'power_strike',
    skillName: 'Вспышка пламени',
    skillDesc: 'Обжигающий удар огнём (140% урона).',
    skillMult: 1.4,
  },
  el_energy: {
    id: 'el_energy',
    faction: 'elemental',
    element: 'light',
    creatureType: 'living',
    resists: { water: 20, earth: 10, air: 35, fire: 20, light: 200, dark: -15 },
    name: 'Элементаль энергии',
    short: 'ЭЭН',
    role: 'Дальний разряд арканы',
    tier: 6,
    cost: 395,
    color: '#b48bff',
    hp: 168,
    atk: 30,
    def: 22,
    mag: 26,
    spd: 13,
    range: 5,
    moveRange: 5,
    skillType: 'ranged_volley',
    skillName: 'Цепной разряд',
    skillDesc: 'Мощный дальний залп энергией по врагу.',
    skillMult: 1.35,
  },
  el_storm: {
    id: 'el_storm',
    faction: 'elemental',
    element: 'air',
    creatureType: 'air',
    resists: { water: 35, earth: -15, air: 200, fire: 20, light: 30, dark: 10 },
    name: 'Элементаль бури',
    short: 'ЭБР',
    role: 'Грозовой великан',
    tier: 7,
    cost: 645,
    color: '#63d6ff',
    hp: 295,
    atk: 44,
    def: 34,
    mag: 28,
    spd: 14,
    range: 4,
    moveRange: 6,
    skillType: 'debuff_enemy',
    skillName: 'Грозовой шквал',
    skillDesc: 'Оглушает громом: -22% защиты и -2 скорости на 2 хода.',
    debuffDefPct: 0.22,
    debuffSpdFlat: 2,
    debuffTurns: 2,
  },
  el_phoenix: {
    id: 'el_phoenix',
    faction: 'elemental',
    element: 'fire',
    creatureType: 'fire',
    resists: { water: -20, earth: 15, air: 35, fire: 200, light: 45, dark: 10 },
    name: 'Феникс',
    short: 'ФНК',
    role: 'Бессмертная птица пламени',
    tier: 8,
    cost: 1010,
    color: '#ffbe4a',
    hp: 405,
    atk: 57,
    def: 42,
    mag: 32,
    spd: 17,
    range: 1,
    moveRange: 8,
    skillType: 'passive_aura',
    skillName: 'Жар возрождения',
    skillDesc: 'Пассивная аура (R2): +24% атаки и +14% защиты всем союзникам рядом.',
    auraRadius: 2,
    auraAtkPct: 0.24,
    auraDefPct: 0.14,
  },
};

export const SUPPORT_TYPE_IDS = ['banner_guard', 'hex_acolyte', 'archer_servant', 'iron_squire', 'war_bard'];
export const HUMAN_CASTLE_UNIT_IDS = [
  'militia',
  'archer_servant',
  'royal_griffin',
  'swordsman',
  'chaplain',
  'paladin',
  'archangel',
  'seraph',
];
export const UNDEAD_CASTLE_UNIT_IDS = [
  'ud_skeleton',
  'ud_zombie',
  'ud_wraith',
  'ud_vampire',
  'ud_lich',
  'ud_dread_knight',
  'ud_bone_dragon',
  'ud_reaper',
];
export const ELEMENTAL_CASTLE_UNIT_IDS = [
  'el_pixie',
  'el_air',
  'el_water',
  'el_earth',
  'el_fire',
  'el_energy',
  'el_storm',
  'el_phoenix',
];
export const CASTLE_FACTIONS = {
  human: {
    id: 'human',
    name: 'Замок людей',
    short: 'Люди',
    color: '#e0b85a',
    desc: 'Светлая цитадель, стойкая пехота, целители и ангелы.',
    starterUnitId: 'militia',
  },
  undead: {
    id: 'undead',
    name: 'Некрополис',
    short: 'Нежить',
    color: '#6ad9cf',
    desc: 'Тёмная твердыня нежити: скелеты, вампиры, личи и драконы.',
    starterUnitId: 'ud_skeleton',
  },
  elemental: {
    id: 'elemental',
    name: 'Цитадель стихий',
    short: 'Элементали',
    color: '#57d4ff',
    desc: 'Кристальная твердыня стихий: феи, элементали и фениксы.',
    starterUnitId: 'el_pixie',
  },
};
export const CASTLE_FACTION_IDS = ['human', 'undead', 'elemental'];
export const DEFAULT_CASTLE_FACTION = 'human';
export const EXPEDITION_RESOURCE_KEYS = ['gold', 'wood', 'metal', 'sulfur', 'crystals', 'mercury', 'gems'];

export const RESOURCE_META = {
  gold: { key: 'gold', name: 'Золото', short: 'Зол.', color: '#f2ca6b' },
  wood: { key: 'wood', name: 'Дерево', short: 'Дер.', color: '#c49a6c' },
  metal: { key: 'metal', name: 'Металл', short: 'Мет.', color: '#a5b6c9' },
  sulfur: { key: 'sulfur', name: 'Сера', short: 'Сера', color: '#e6d34d' },
  crystals: { key: 'crystals', name: 'Кристаллы', short: 'Крис.', color: '#e5749c' },
  mercury: { key: 'mercury', name: 'Ртуть', short: 'Ртуть', color: '#9de0f0' },
  gems: { key: 'gems', name: 'Самоцветы', short: 'Сам.', color: '#9b7ef5' },
};

export const TOWN_HALL_LEVELS = [
  { level: 1, name: 'Сельская управа', goldIncome: 45, upgradeCost: null },
  { level: 2, name: 'Ратуша', goldIncome: 100, upgradeCost: { gold: 120, wood: 2, metal: 2 } },
  { level: 3, name: 'Магистрат', goldIncome: 200, upgradeCost: { gold: 240, wood: 4, metal: 4, sulfur: 1, crystals: 1 } },
  { level: 4, name: 'Капитолий', goldIncome: 400, upgradeCost: { gold: 480, wood: 6, metal: 6, sulfur: 2, crystals: 2, mercury: 2, gems: 2 } },
];

export const MAGE_GUILD_LEVELS = [
  { level: 0, name: 'Не построена', mpRegen: 0, upgradeCost: null },
  { level: 1, name: 'Гильдия магов I', mpRegen: 10, upgradeCost: { gold: 120, wood: 2, metal: 2, mercury: 1, crystals: 1 } },
  { level: 2, name: 'Гильдия магов II', mpRegen: 20, upgradeCost: { gold: 220, wood: 3, metal: 3, mercury: 2, crystals: 2, sulfur: 1, gems: 1 } },
  { level: 3, name: 'Гильдия магов III', mpRegen: 30, upgradeCost: { gold: 340, wood: 4, metal: 4, mercury: 3, crystals: 3, sulfur: 2, gems: 2 } },
  { level: 4, name: 'Гильдия магов IV', mpRegen: 40, upgradeCost: { gold: 480, wood: 5, metal: 5, mercury: 4, crystals: 4, sulfur: 3, gems: 3 } },
  { level: 5, name: 'Гильдия магов V', mpRegen: 50, upgradeCost: { gold: 660, wood: 6, metal: 6, mercury: 5, crystals: 5, sulfur: 4, gems: 4 } },
];

export const INFIRMARY_LEVELS = [
  { level: 0, name: 'Не построен', hpRegen: 0, upgradeCost: null },
  { level: 1, name: 'Лазарет I', hpRegen: 10, upgradeCost: { gold: 100, wood: 2, metal: 2 } },
  { level: 2, name: 'Лазарет II', hpRegen: 20, upgradeCost: { gold: 200, wood: 3, metal: 3, mercury: 1 } },
  { level: 3, name: 'Лазарет III', hpRegen: 30, upgradeCost: { gold: 320, wood: 4, metal: 4, mercury: 2, crystals: 1 } },
  { level: 4, name: 'Лазарет IV', hpRegen: 40, upgradeCost: { gold: 460, wood: 5, metal: 5, mercury: 2, crystals: 2, gems: 1 } },
  { level: 5, name: 'Лазарет V', hpRegen: 50, upgradeCost: { gold: 640, wood: 6, metal: 6, mercury: 3, crystals: 3, gems: 2 } },
];

export const MINE_RESOURCE_DEFS = [
  { resource: 'gold', label: 'Золотой рудник', income: 45 },
  { resource: 'wood', label: 'Лесопилка', income: 2 },
  { resource: 'metal', label: 'Рудная шахта', income: 2 },
  { resource: 'sulfur', label: 'Залежи серы', income: 1 },
  { resource: 'crystals', label: 'Хрустальная пещера', income: 1 },
  { resource: 'mercury', label: 'Лаборатория ртути', income: 1 },
  { resource: 'gems', label: 'Копи самоцветов', income: 1 },
];

export const HUMAN_CASTLE_DWELLINGS = {
  militia: {
    tier: 1, name: 'Казармы ополчения', weeklyGrowth: 6, maxLevel: 3,
    buildCost: { gold: 80, wood: 0, metal: 0 },
    upgradeCosts: [
      { gold: 110, wood: 2, metal: 1 },
      { gold: 220, wood: 3, metal: 2, sulfur: 1 },
    ],
  },
  archer_servant: {
    tier: 2, name: 'Стрельбище', weeklyGrowth: 4, maxLevel: 3,
    buildCost: { gold: 140, wood: 3, metal: 0 },
    upgradeCosts: [
      { gold: 180, wood: 4, metal: 1 },
      { gold: 320, wood: 5, metal: 2, crystals: 1 },
    ],
  },
  royal_griffin: {
    tier: 3, name: 'Башня грифонов', weeklyGrowth: 3, maxLevel: 3,
    buildCost: { gold: 220, wood: 4, metal: 2 },
    upgradeCosts: [
      { gold: 260, wood: 4, metal: 3, sulfur: 1 },
      { gold: 420, wood: 6, metal: 4, sulfur: 2, gems: 1 },
    ],
  },
  swordsman: {
    tier: 4, name: 'Орденский зал', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 320, wood: 5, metal: 4 },
    upgradeCosts: [
      { gold: 360, wood: 5, metal: 5, mercury: 1 },
      { gold: 560, wood: 6, metal: 6, mercury: 2, crystals: 1 },
    ],
  },
  chaplain: {
    tier: 5, name: 'Монастырь', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 440, wood: 6, metal: 5, mercury: 1, crystals: 1 },
    upgradeCosts: [
      { gold: 480, wood: 6, metal: 5, mercury: 2, crystals: 2 },
      { gold: 720, wood: 8, metal: 6, mercury: 3, crystals: 3 },
    ],
  },
  paladin: {
    tier: 6, name: 'Конюшни ордена', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 620, wood: 8, metal: 7, sulfur: 2, gems: 1 },
    upgradeCosts: [
      { gold: 680, wood: 8, metal: 7, sulfur: 2, gems: 2 },
      { gold: 980, wood: 10, metal: 9, sulfur: 3, gems: 3 },
    ],
  },
  archangel: {
    tier: 7, name: 'Небесный портал', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 900, wood: 10, metal: 10, crystals: 2, gems: 2, mercury: 2 },
    upgradeCosts: [
      { gold: 1020, wood: 10, metal: 10, crystals: 3, gems: 3, mercury: 2 },
      { gold: 1450, wood: 12, metal: 12, crystals: 4, gems: 4, mercury: 4 },
    ],
  },
  seraph: {
    tier: 8, name: 'Цитадель зари', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 1350, wood: 14, metal: 14, sulfur: 3, crystals: 3, mercury: 3, gems: 3 },
    upgradeCosts: [
      { gold: 1550, wood: 14, metal: 14, sulfur: 4, crystals: 4, mercury: 4, gems: 4 },
      { gold: 2100, wood: 18, metal: 18, sulfur: 6, crystals: 6, mercury: 6, gems: 6 },
    ],
  },
};

export const UNDEAD_CASTLE_DWELLINGS = {
  ud_skeleton: {
    tier: 1, name: 'Склеп костей', weeklyGrowth: 7, maxLevel: 3,
    buildCost: { gold: 75, wood: 0, metal: 0 },
    upgradeCosts: [
      { gold: 105, wood: 2, metal: 1 },
      { gold: 210, wood: 3, metal: 2, sulfur: 1 },
    ],
  },
  ud_zombie: {
    tier: 2, name: 'Чумное кладбище', weeklyGrowth: 4, maxLevel: 3,
    buildCost: { gold: 145, wood: 3, metal: 0 },
    upgradeCosts: [
      { gold: 185, wood: 4, metal: 1 },
      { gold: 320, wood: 5, metal: 2, sulfur: 1 },
    ],
  },
  ud_wraith: {
    tier: 3, name: 'Гробница теней', weeklyGrowth: 3, maxLevel: 3,
    buildCost: { gold: 225, wood: 4, metal: 2 },
    upgradeCosts: [
      { gold: 265, wood: 4, metal: 3, mercury: 1 },
      { gold: 430, wood: 6, metal: 4, mercury: 2, gems: 1 },
    ],
  },
  ud_vampire: {
    tier: 4, name: 'Багровый особняк', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 330, wood: 5, metal: 4 },
    upgradeCosts: [
      { gold: 370, wood: 5, metal: 5, crystals: 1 },
      { gold: 580, wood: 6, metal: 6, crystals: 2, mercury: 1 },
    ],
  },
  ud_lich: {
    tier: 5, name: 'Мавзолей личей', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 450, wood: 6, metal: 5, sulfur: 1, mercury: 1 },
    upgradeCosts: [
      { gold: 490, wood: 6, metal: 5, sulfur: 2, mercury: 2 },
      { gold: 740, wood: 8, metal: 6, sulfur: 3, mercury: 3 },
    ],
  },
  ud_dread_knight: {
    tier: 6, name: 'Зал погибели', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 630, wood: 8, metal: 7, sulfur: 2, crystals: 1 },
    upgradeCosts: [
      { gold: 690, wood: 8, metal: 7, sulfur: 2, crystals: 2 },
      { gold: 990, wood: 10, metal: 9, sulfur: 3, crystals: 3 },
    ],
  },
  ud_bone_dragon: {
    tier: 7, name: 'Кладбище драконов', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 910, wood: 10, metal: 10, mercury: 2, gems: 2, sulfur: 2 },
    upgradeCosts: [
      { gold: 1030, wood: 10, metal: 10, mercury: 3, gems: 3, sulfur: 2 },
      { gold: 1460, wood: 12, metal: 12, mercury: 4, gems: 4, sulfur: 4 },
    ],
  },
  ud_reaper: {
    tier: 8, name: 'Цикл вечной ночи', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 1360, wood: 14, metal: 14, sulfur: 3, crystals: 3, mercury: 3, gems: 3 },
    upgradeCosts: [
      { gold: 1560, wood: 14, metal: 14, sulfur: 4, crystals: 4, mercury: 4, gems: 4 },
      { gold: 2120, wood: 18, metal: 18, sulfur: 6, crystals: 6, mercury: 6, gems: 6 },
    ],
  },
};

export const ELEMENTAL_CASTLE_DWELLINGS = {
  el_pixie: {
    tier: 1, name: 'Роща фей', weeklyGrowth: 7, maxLevel: 3,
    buildCost: { gold: 78, wood: 0, metal: 0 },
    upgradeCosts: [
      { gold: 108, wood: 2, metal: 1 },
      { gold: 215, wood: 3, metal: 2, gems: 1 },
    ],
  },
  el_air: {
    tier: 2, name: 'Алтарь воздуха', weeklyGrowth: 4, maxLevel: 3,
    buildCost: { gold: 145, wood: 3, metal: 0 },
    upgradeCosts: [
      { gold: 185, wood: 4, metal: 1 },
      { gold: 325, wood: 5, metal: 2, mercury: 1 },
    ],
  },
  el_water: {
    tier: 3, name: 'Алтарь воды', weeklyGrowth: 3, maxLevel: 3,
    buildCost: { gold: 225, wood: 4, metal: 2 },
    upgradeCosts: [
      { gold: 265, wood: 4, metal: 3, crystals: 1 },
      { gold: 430, wood: 6, metal: 4, crystals: 2, gems: 1 },
    ],
  },
  el_earth: {
    tier: 4, name: 'Монолит земли', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 330, wood: 5, metal: 4 },
    upgradeCosts: [
      { gold: 375, wood: 5, metal: 5, sulfur: 1 },
      { gold: 575, wood: 6, metal: 6, sulfur: 2, crystals: 1 },
    ],
  },
  el_fire: {
    tier: 5, name: 'Алтарь огня', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 455, wood: 6, metal: 5, sulfur: 1, mercury: 1 },
    upgradeCosts: [
      { gold: 495, wood: 6, metal: 5, sulfur: 2, mercury: 2 },
      { gold: 745, wood: 8, metal: 6, sulfur: 3, mercury: 3 },
    ],
  },
  el_energy: {
    tier: 6, name: 'Алтарь энергии', weeklyGrowth: 2, maxLevel: 3,
    buildCost: { gold: 635, wood: 8, metal: 7, crystals: 2, gems: 1 },
    upgradeCosts: [
      { gold: 695, wood: 8, metal: 7, crystals: 2, gems: 2 },
      { gold: 995, wood: 10, metal: 9, crystals: 3, gems: 3 },
    ],
  },
  el_storm: {
    tier: 7, name: 'Чертог бури', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 920, wood: 10, metal: 10, mercury: 2, gems: 2, crystals: 2 },
    upgradeCosts: [
      { gold: 1040, wood: 10, metal: 10, mercury: 3, gems: 3, crystals: 2 },
      { gold: 1470, wood: 12, metal: 12, mercury: 4, gems: 4, crystals: 4 },
    ],
  },
  el_phoenix: {
    tier: 8, name: 'Погребальный пик', weeklyGrowth: 1, maxLevel: 3,
    buildCost: { gold: 1380, wood: 14, metal: 14, sulfur: 3, crystals: 3, mercury: 3, gems: 3 },
    upgradeCosts: [
      { gold: 1580, wood: 14, metal: 14, sulfur: 4, crystals: 4, mercury: 4, gems: 4 },
      { gold: 2150, wood: 18, metal: 18, sulfur: 6, crystals: 6, mercury: 6, gems: 6 },
    ],
  },
};

export function getCastleFactionMeta(faction = DEFAULT_CASTLE_FACTION) {
  return CASTLE_FACTIONS[faction] || CASTLE_FACTIONS.human;
}

export function getCastleUnitIds(faction = DEFAULT_CASTLE_FACTION) {
  if (faction === 'undead') return UNDEAD_CASTLE_UNIT_IDS;
  if (faction === 'elemental') return ELEMENTAL_CASTLE_UNIT_IDS;
  return HUMAN_CASTLE_UNIT_IDS;
}

export function getCastleDwellingsDef(faction = DEFAULT_CASTLE_FACTION) {
  if (faction === 'undead') return UNDEAD_CASTLE_DWELLINGS;
  if (faction === 'elemental') return ELEMENTAL_CASTLE_DWELLINGS;
  return HUMAN_CASTLE_DWELLINGS;
}

/**
 * Укрепления замка для тактического боя (аналог HoMM3).
 * Улучшение уровня замка НЕ повышает доход золота/ресурсов, а открывает
 * и усиливает оборонительные сооружения:
 * - Ур. 1: без стен
 * - Ур. 2: стена с воротами
 * - Ур. 3–5: 1 / 2 / 3 башни со стрелками
 * - Ур. 6+: ров перед стенами (наносит урон при наступании) + усиление HP/урона
 */
export function getCastleFortificationSpec(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  if (lv <= 1) {
    return {
      level: 1,
      name: 'Без укреплений',
      hasWall: false,
      towerCount: 0,
      hasMoat: false,
      wallHp: 0,
      gateHp: 0,
      towerDamage: 0,
      moatDamage: 0,
      nextUnlock: 'Стена и ворота (ур. 2)',
    };
  }
  if (lv === 2) {
    return {
      level: 2,
      name: 'Стена и ворота',
      hasWall: true,
      towerCount: 0,
      hasMoat: false,
      wallHp: 120,
      gateHp: 100,
      towerDamage: 0,
      moatDamage: 0,
      nextUnlock: '1-я башня со стрелком (ур. 3)',
    };
  }
  if (lv === 3) {
    return {
      level: 3,
      name: 'Цитадель (1 вышка)',
      hasWall: true,
      towerCount: 1,
      hasMoat: false,
      wallHp: 170,
      gateHp: 140,
      towerDamage: 22,
      moatDamage: 0,
      nextUnlock: '2-я башня со стрелком (ур. 4)',
    };
  }
  if (lv === 4) {
    return {
      level: 4,
      name: 'Бастион (2 вышки)',
      hasWall: true,
      towerCount: 2,
      hasMoat: false,
      wallHp: 230,
      gateHp: 190,
      towerDamage: 30,
      moatDamage: 0,
      nextUnlock: '3-я башня со стрелком (ур. 5)',
    };
  }
  if (lv === 5) {
    return {
      level: 5,
      name: 'Крепость (3 вышки)',
      hasWall: true,
      towerCount: 3,
      hasMoat: false,
      wallHp: 300,
      gateHp: 250,
      towerDamage: 40,
      moatDamage: 0,
      nextUnlock: 'Защитный ров перед стенами (ур. 6)',
    };
  }
  const extra = lv - 6;
  return {
    level: lv,
    name: lv === 6 ? 'Твердыня (ров + 3 вышки)' : `Твердыня ур. ${lv}`,
    hasWall: true,
    towerCount: 3,
    hasMoat: true,
    wallHp: 380 + extra * 90,
    gateHp: 320 + extra * 75,
    towerDamage: 52 + extra * 14,
    moatDamage: 30 + extra * 10,
    nextUnlock: 'Повышение HP стен, урона вышек и рва',
  };
}

export const ALL_SUPPORT_TYPE_IDS = Object.keys(SUPPORT_UNIT_TYPES);

export const HERO_STAT_PRESETS = [
  {
    id: 'ratnik',
    name: 'Ратник',
    summary: 'Упор в HP, Силу и Защиту',
    gearLabel: 'Меч, щит и лёгкая броня',
    bonusStats: { hp: 3, atk: 3, def: 3, ranged: 0, mag: 0, mp: 0 },
    loadout: {
      mainHand: 'sword',
      offHand: 'shield',
      armor: 'light',
      helmet: 'knight_helm',
      boots: 'plate_greaves',
    },
    backpackItems: [],
    extraPerk: null,
  },
  {
    id: 'sledopyt',
    name: 'Следопыт',
    summary: 'Упор в Стрельбу и Силу',
    gearLabel: 'Лук, кожаная броня и кинжал в рюкзаке',
    bonusStats: { hp: 1, atk: 3, def: 1, ranged: 4, mag: 0, mp: 0 },
    loadout: {
      mainHand: 'bow',
      offHand: null,
      armor: 'light',
      helmet: 'ranger_hood',
      boots: 'scout_boots',
    },
    backpackItems: [{ slot: 'weapon', subType: 'dagger', name: 'Запасной кинжал' }],
    extraPerk: null,
  },
  {
    id: 'charodey',
    name: 'Чародей',
    summary: 'Упор в Силу магии и MP',
    gearLabel: 'Посох и мантия',
    bonusStats: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 4, mp: 4 },
    loadout: {
      mainHand: 'staff',
      offHand: null,
      armor: 'robe',
      helmet: 'mage_circlet',
      boots: 'wind_boots',
    },
    backpackItems: [],
    extraPerk: null,
  },
  {
    id: 'vsadnik',
    name: 'Всадник',
    summary: 'Начинает верхом: HP, Сила и Защита',
    gearLabel: 'Боевой конь, лёгкая броня и шлем',
    bonusStats: { hp: 3, atk: 4, def: 2, ranged: 0, mag: 0, mp: 0 },
    loadout: {
      mainHand: 'horse',
      offHand: null,
      armor: 'light',
      helmet: 'iron_helm',
      boots: 'leather_boots',
    },
    backpackItems: [],
    extraPerk: null,
  },
];

export const STARTING_ABILITY_CHOICES = [
  { id: 'spell:healing_light', group: 'Заклинание', name: 'Луч света', desc: 'Ранг 1 (Свет, 8 MP). Лечит живых существ (200% сопр. свету) и наносит урон нежити.' },
  { id: 'spell:ray_water', group: 'Заклинание', name: 'Луч воды', desc: 'Ранг 1 (Вода, 8 MP). Урон стихией воды (лечит при сопротивлении >100%).' },
  { id: 'spell:ray_earth', group: 'Заклинание', name: 'Луч земли', desc: 'Ранг 1 (Земля, 8 MP). Урон стихией земли (лечит при сопротивлении >100%).' },
  { id: 'spell:ray_air', group: 'Заклинание', name: 'Луч воздуха', desc: 'Ранг 1 (Воздух, 8 MP). Урон стихией воздуха (лечит при сопротивлении >100%).' },
  { id: 'spell:ray_fire', group: 'Заклинание', name: 'Луч огня', desc: 'Ранг 1 (Огонь, 8 MP). Урон стихией огня (лечит при сопротивлении >100%).' },
  { id: 'spell:ray_dark', group: 'Заклинание', name: 'Луч тьмы', desc: 'Ранг 1 (Тьма, 8 MP). Наносит урон живым и лечит нежить (200% сопр. тьме).' },
  { id: 'spell:war_cry', group: 'Заклинание', name: 'Ободрение', desc: 'Баф +АТК и +ЗАЩ союзнику (12 MP, 25% XP).' },
  { id: 'spell:weakness_curse', group: 'Заклинание', name: 'Сглаз', desc: 'Дебаф врагу: -ЗАЩ, -АТК, -СКР (12 MP).' },
  { id: 'melee:armor_crack', group: 'Ближний бой', name: 'Раскол брони', desc: 'Ближний удар снижает защиту цели.' },
  { id: 'ranged:line', group: 'Дальний бой', name: 'Пробивающий выстрел I', desc: 'Пробивает по прямой: 1 гекс. Уровень увеличивает только урон (II с ур. 10, III с ур. 20).' },
  { id: 'aura:valor', group: 'Аура', name: 'Аура атаки I', desc: 'Пассивный баф союзников в радиусе 1 гекса: +8% + 5%/ур. к АТК (II с ур. 10, III с ур. 20).' },
  { id: 'spec:banner_guard', group: 'Специализация', name: 'Знаменосец', desc: 'Ранг 2 (с 10 ур. героя). Открывает найм знаменосца (пассивная аура в радиусе 1 гекса) и +1 к лимиту в отряде.', requiredLevel: 10 },
  { id: 'spec:archer_servant', group: 'Специализация', name: 'Стрелок', desc: 'Ранг 2 (с 10 ур. героя). Открывает найм стрелка и +1 к лимиту в отряде.', requiredLevel: 10 },
];

export const TILE_TYPES = {
  GRASS: 'grass',
  ROAD: 'road',
  FOREST: 'forest',
  MOUNTAIN: 'mountain',
  WATER: 'water',
};

// Стоимость шага: дорога существенно быстрее обычной местности (~54% быстрее)
export const ROAD_MOVE_COST = 0.65;
export const GRASS_MOVE_COST = 1.0;

export const OBJECT_TYPES = {
  START: 'start',
  ENEMY: 'enemy',
  CHEST: 'chest',
  GOLD_PILE: 'gold_pile',
  MINE: 'mine',
  DWELLING: 'dwelling',
  SHRINE: 'shrine',
  CASTLE: 'castle',
  ALTAR: 'altar',
  PORTAL: 'portal',
};

export const HERO_NAMES = {
  warrior: ['Бран', 'Олег', 'Рагнар', 'Торин', 'Кормак', 'Светозар', 'Гаррик', 'Валдар'],
  healer: ['Алина', 'Мира', 'Селена', 'Злата', 'Лия', 'Эльза', 'Дарина', 'Верона'],
  archer: ['Робин', 'Сокол', 'Эльдар', 'Грей', 'Ловчий', 'Кедр', 'Тарг', 'Вейл'],
  buffer: ['Ян', 'Орин', 'Кайл', 'Лев', 'Сорен', 'Тир', 'Мирослав', 'Кассиан'],
};

export const CASTLE_NAMES = ['Кремень-град', 'Ясеневая башня', 'Воронье гнездо', 'Светлый дозор'];
export const UNDEAD_CASTLE_NAMES = ['Чёрный погост', 'Пепельный шпиль', 'Костяной трон', 'Туманный склеп'];
export const ELEMENTAL_CASTLE_NAMES = ['Лазурный пик', 'Кристалл ветров', 'Сердце стихий', 'Огненный венец'];

export const SHRINE_TYPES = [
  {
    id: 'fountain',
    label: 'Целебный источник',
    desc: 'Полностью восстанавливает здоровье отряда',
    effect: 'heal_full',
    color: '#63e3a4',
  },
  {
    id: 'obelisk',
    label: 'Обелиск отваги',
    desc: 'Даёт +10% к атаке отряда до конца вылазки',
    effect: 'buff_atk',
    value: 0.1,
    color: '#f2c15a',
  },
  {
    id: 'stone',
    label: 'Камень пути',
    desc: 'Даёт +1 макс. ОД до конца вылазки',
    effect: 'buff_move',
    value: 1,
    color: '#75c4ff',
  },
  {
    id: 'ward_stone',
    label: 'Стела стража',
    desc: 'Даёт +12% к защите отряда до конца вылазки',
    effect: 'buff_def',
    value: 0.12,
    color: '#c299f2',
  },
];

export const DWELLING_DEFS = {
  militia: { label: 'Казармы ополчения', weeklyGrowth: 6, startStock: 5 },
  banner_guard: { label: 'Знаменный пост', weeklyGrowth: 2, startStock: 2 },
  archer_servant: { label: 'Стрельбище', weeklyGrowth: 3, startStock: 3 },
  swordsman: { label: 'Орденский зал', weeklyGrowth: 3, startStock: 2 },
  iron_squire: { label: 'Застава стражи', weeklyGrowth: 2, startStock: 2 },
  hex_acolyte: { label: 'Келья волхвов', weeklyGrowth: 2, startStock: 2 },
  royal_griffin: { label: 'Башня грифонов', weeklyGrowth: 3, startStock: 2 },
  ud_skeleton: { label: 'Склеп костей', weeklyGrowth: 7, startStock: 6 },
  ud_zombie: { label: 'Чумное кладбище', weeklyGrowth: 4, startStock: 3 },
  ud_wraith: { label: 'Гробница теней', weeklyGrowth: 3, startStock: 2 },
  ud_vampire: { label: 'Багровый особняк', weeklyGrowth: 2, startStock: 2 },
  el_pixie: { label: 'Роща фей', weeklyGrowth: 7, startStock: 6 },
  el_air: { label: 'Алтарь воздуха', weeklyGrowth: 4, startStock: 3 },
  el_water: { label: 'Алтарь воды', weeklyGrowth: 3, startStock: 2 },
  el_earth: { label: 'Монолит земли', weeklyGrowth: 2, startStock: 2 },
};

export const RIVAL_FACTION_COLORS = [
  '#cf4a44', // алый
  '#9b59d6', // пурпурный
  '#d98c2b', // янтарный
  '#2ea399', // бирюзовый
  '#4fa84b', // изумрудный
  '#d45d9b', // розовый
  '#5d89cf', // стальной синий
  '#c9b13a', // золотистый
  '#e06e3f', // медно-оранжевый
  '#7e6ee0', // индиго
  '#3fa8c9', // небесный
  '#9ab53a', // лаймовый
];

export function getStackSizeLabel(count) {
  const n = Math.max(0, Math.floor(Number(count || 0)));
  if (n <= 4) return 'Немного';
  if (n <= 9) return 'Отряд';
  if (n <= 19) return 'Толпа';
  if (n <= 49) return 'Орда';
  return 'Тьма';
}

export const ENEMY_GROUPS = [
  { id: 'goblins', name: 'Бродячие гоблины', stacks: ['goblin', 'goblin'] },
  { id: 'wolves', name: 'Волчья стая', stacks: ['wolf', 'goblin'] },
  { id: 'skeletons', name: 'Костяной дозор', stacks: ['skeleton', 'skeleton'] },
  { id: 'raiders', name: 'Шайка разбойников', stacks: ['bandit', 'wolf'] },
  { id: 'orcs', name: 'Налёт орков', stacks: ['orc', 'goblin'] },
  { id: 'cult', name: 'Круг культистов', stacks: ['cultist', 'skeleton'] },
  { id: 'dark_patrol', name: 'Патруль склепа', stacks: ['dark_knight', 'skeleton', 'cultist'] },
];

export const ENEMY_TEMPLATES = {
  goblin: { id: 'goblin', creatureType: 'living', resists: { water: 0, earth: 10, air: 5, fire: -10, light: 200, dark: -10 }, name: 'Гоблин', short: 'ГОБ', color: '#6b9445', tier: 1, cost: 30, isCreature: true, hp: 20, atk: 5, def: 3, mag: 0, spd: 11, moveRange: 5, range: 1, powerWeight: 14 },
  wolf: { id: 'wolf', creatureType: 'living', resists: { water: 10, earth: 10, air: 15, fire: -15, light: 200, dark: 0 }, name: 'Лютоволк', short: 'ВЛК', color: '#8f7d6a', tier: 1, cost: 40, isCreature: true, hp: 26, atk: 7, def: 4, mag: 0, spd: 13, moveRange: 6, range: 1, powerWeight: 19 },
  skeleton: { id: 'skeleton', creatureType: 'undead', faction: 'undead', resists: { water: 20, earth: 10, air: 10, fire: -15, light: -25, dark: 200 }, name: 'Скелет', short: 'СКЛ', color: '#b8b29f', tier: 1, cost: 40, isCreature: true, hp: 28, atk: 6, def: 7, mag: 0, spd: 8, moveRange: 4, range: 1, powerWeight: 19 },
  bandit: { id: 'bandit', creatureType: 'living', resists: { water: 5, earth: 10, air: 5, fire: 0, light: 200, dark: -5 }, name: 'Разбойник', short: 'РЗБ', color: '#9c6244', tier: 2, cost: 65, isCreature: true, hp: 48, atk: 10, def: 8, mag: 0, spd: 10, moveRange: 5, range: 1, powerWeight: 34 },
  orc: { id: 'orc', creatureType: 'living', resists: { water: 0, earth: 20, air: 0, fire: 15, light: 200, dark: 0 }, name: 'Орк-боец', short: 'ОРК', color: '#4f7a4b', tier: 2, cost: 85, isCreature: true, hp: 68, atk: 14, def: 12, mag: 0, spd: 8, moveRange: 4, range: 1, powerWeight: 48 },
  cultist: { id: 'cultist', creatureType: 'living', resists: { water: 10, earth: 0, air: 10, fire: 15, light: 200, dark: 40 }, name: 'Культист', short: 'КЛТ', color: '#7b529c', tier: 2, cost: 70, isCreature: true, hp: 40, atk: 11, def: 6, mag: 10, spd: 10, moveRange: 4, range: 6, powerWeight: 36 },
  dark_knight: { id: 'dark_knight', creatureType: 'undead', faction: 'undead', resists: { water: 20, earth: 25, air: 10, fire: 15, light: -20, dark: 200 }, name: 'Тёмный рыцарь', short: 'ТМР', color: '#4c4654', tier: 3, cost: 140, isCreature: true, hp: 88, atk: 16, def: 14, mag: 0, spd: 9, moveRange: 5, range: 1, powerWeight: 62 },
  captain: { id: 'captain', creatureType: 'living', resists: { water: 15, earth: 20, air: 10, fire: 15, light: 200, dark: 10 }, name: 'Комендант', short: 'КМД', color: '#7c3c3c', tier: 3, cost: 155, isCreature: true, hp: 96, atk: 17, def: 15, mag: 0, spd: 10, moveRange: 5, range: 1, powerWeight: 68 },
  elder_dragon: { id: 'elder_dragon', creatureType: 'fire', element: 'fire', resists: { water: -15, earth: 35, air: 25, fire: 200, light: 25, dark: 20 }, name: 'Древний дракон', short: 'ДРК', color: '#c44b3b', tier: 7, cost: 850, isCreature: true, isBossMonster: true, hp: 720, atk: 58, def: 46, mag: 18, spd: 12, moveRange: 6, range: 1, powerWeight: 520 },
  lich_archon: { id: 'lich_archon', creatureType: 'undead', faction: 'undead', resists: { water: 40, earth: 20, air: 25, fire: 0, light: -15, dark: 200 }, name: 'Архонт личей', short: 'ЛЧХ', color: '#4d7a8f', tier: 7, cost: 800, isCreature: true, isBossMonster: true, hp: 580, atk: 48, def: 38, mag: 32, spd: 11, moveRange: 4, range: 6, powerWeight: 500 },
  void_behemoth: { id: 'void_behemoth', creatureType: 'dark', element: 'dark', resists: { water: 25, earth: 40, air: 20, fire: 25, light: -20, dark: 200 }, name: 'Бегемот бездны', short: 'БГМ', color: '#6b4280', tier: 8, cost: 1100, isCreature: true, isBossMonster: true, hp: 960, atk: 68, def: 56, mag: 14, spd: 10, moveRange: 5, range: 1, powerWeight: 680 },
};

export const MONSTER_TARGET_IDS = ['elder_dragon', 'lich_archon', 'void_behemoth'];

// Единый реестр специализаций для всех существ игры
export function getCreatureSpecKeyForEnemy(enemyId) {
  if (enemyId === 'skeleton') return 'ud_skeleton';
  if (SUPPORT_UNIT_TYPES[enemyId]) return enemyId;
  return `enemy_${enemyId}`;
}

/**
 * Мин. уровень героя для специализации: ранг соответствует уровню существа,
 * требование = 10 * (ранг - 1) (для 1-го ранга доступно с 1-го уровня героя).
 */
export function calcSpecRequiredHeroLevel(rank) {
  const r = Math.max(1, Math.floor(Number(rank || 1)));
  return Math.max(1, 10 * (r - 1));
}

export function buildAllCreatureSpecs() {
  const entries = [];
  for (const id of Object.keys(SUPPORT_UNIT_TYPES)) {
    const tpl = SUPPORT_UNIT_TYPES[id];
    const creatureLevel = Math.max(1, Math.floor(Number(tpl.tier || 2)));
    entries.push({
      id,
      kind: 'support',
      name: tpl.name,
      role: tpl.role,
      desc: `${tpl.skillName}: ${tpl.skillDesc}`,
      color: tpl.color,
      cost: tpl.cost,
      skillName: tpl.skillName,
      creatureLevel,
      tierRank: creatureLevel,
      requiredHeroLevel: calcSpecRequiredHeroLevel(creatureLevel),
    });
  }
  for (const id of Object.keys(ENEMY_TEMPLATES)) {
    // Единый скелет 1-го уровня — ud_skeleton («Скелет»); убираем дубль из списка специализаций
    if (id === 'skeleton') continue;
    const tpl = ENEMY_TEMPLATES[id];
    const creatureLevel = Math.max(1, Math.floor(Number(tpl.tier || 1)));
    const specId = getCreatureSpecKeyForEnemy(id);
    entries.push({
      id: specId,
      enemyTypeId: id,
      kind: 'wandering',
      name: tpl.name,
      role: tpl.range > 1 ? 'Бродячий стрелок' : 'Бродячий юнит',
      desc: tpl.isBossMonster ? 'Чудище 7+ уровня' : (tpl.range > 1 ? 'Бродячий стрелок' : 'Бродячий юнит'),
      color: tpl.color,
      creatureLevel,
      tierRank: creatureLevel,
      requiredHeroLevel: calcSpecRequiredHeroLevel(creatureLevel),
    });
  }
  entries.sort((a, b) => a.creatureLevel - b.creatureLevel || (a.kind === b.kind ? 0 : a.kind === 'support' ? -1 : 1) || a.name.localeCompare(b.name, 'ru'));
  const catalog = {};
  for (const item of entries) catalog[item.id] = item;
  return catalog;
}

export const CREATURE_SPEC_CATALOG = buildAllCreatureSpecs();
export const ALL_CREATURE_SPEC_IDS = Object.keys(CREATURE_SPEC_CATALOG);

export function getCreatureSpecMeta(specId) {
  if (!specId) return null;
  if (CREATURE_SPEC_CATALOG[specId]) return CREATURE_SPEC_CATALOG[specId];
  if (SUPPORT_UNIT_TYPES[specId]) {
    const tpl = SUPPORT_UNIT_TYPES[specId];
    const creatureLevel = Math.max(1, Math.floor(Number(tpl.tier || 2)));
    return {
      id: specId,
      kind: 'support',
      name: tpl.name,
      role: tpl.role,
      desc: `${tpl.skillName}: ${tpl.skillDesc}`,
      color: tpl.color,
      cost: tpl.cost,
      skillName: tpl.skillName,
      creatureLevel,
      tierRank: creatureLevel,
      requiredHeroLevel: calcSpecRequiredHeroLevel(creatureLevel),
    };
  }
  if (specId.startsWith('enemy_')) {
    const enemyId = specId.slice(6);
    const tpl = ENEMY_TEMPLATES[enemyId];
    if (tpl) {
      const creatureLevel = Math.max(1, Math.floor(Number(tpl.tier || 1)));
      return {
        id: specId,
        enemyTypeId: enemyId,
        kind: 'wandering',
        name: tpl.name,
        role: tpl.range > 1 ? 'Бродячий стрелок' : 'Бродячий юнит',
        color: tpl.color,
        creatureLevel,
        tierRank: creatureLevel,
        requiredHeroLevel: calcSpecRequiredHeroLevel(creatureLevel),
      };
    }
  }
  return null;
}

export function getCreatureSpecRequiredLevel(specId) {
  return getCreatureSpecMeta(specId)?.requiredHeroLevel || 1;
}

export function getCreatureTemplate(creatureId) {
  if (!creatureId) return null;
  if (SUPPORT_UNIT_TYPES[creatureId]) {
    const tpl = SUPPORT_UNIT_TYPES[creatureId];
    const tier = Math.max(1, Math.floor(Number(tpl.tier || 2)));
    const typeMeta = getCreatureTypeMeta(tpl);
    return {
      ...tpl,
      tier,
      mag: tpl.mag || 0,
      creatureType: typeMeta.id,
      resists: getDefaultCreatureResists(tpl),
      requiredHeroLevel: calcSpecRequiredHeroLevel(tier),
      enemyTypeId: null,
    };
  }
  const enemyId = creatureId.startsWith('enemy_') ? creatureId.slice(6) : creatureId;
  const enemyTpl = ENEMY_TEMPLATES[enemyId];
  if (enemyTpl) {
    const tier = Math.max(1, Math.floor(Number(enemyTpl.tier || 1)));
    const typeMeta = getCreatureTypeMeta(enemyTpl);
    return {
      id: creatureId.startsWith('enemy_') ? creatureId : getCreatureSpecKeyForEnemy(enemyId),
      enemyTypeId: enemyId,
      faction: enemyTpl.faction || null,
      element: enemyTpl.element || null,
      creatureType: typeMeta.id,
      resists: getDefaultCreatureResists(enemyTpl),
      name: enemyTpl.name,
      short: enemyTpl.short,
      role: enemyTpl.isBossMonster ? 'Чудище' : enemyTpl.range > 1 ? 'Стрелок' : 'Боец',
      tier,
      cost: enemyTpl.cost || Math.round(25 + tier * tier * 15),
      color: enemyTpl.color,
      hp: enemyTpl.hp,
      atk: enemyTpl.atk,
      def: enemyTpl.def,
      mag: enemyTpl.mag || 0,
      spd: enemyTpl.spd,
      range: enemyTpl.range || 1,
      moveRange: enemyTpl.moveRange || 4,
      powerWeight: enemyTpl.powerWeight || 0,
      isBossMonster: Boolean(enemyTpl.isBossMonster),
      skillType: null,
      skillName: null,
      skillDesc: null,
      requiredHeroLevel: calcSpecRequiredHeroLevel(tier),
    };
  }
  return null;
}

