export const MAP_COLS = 14;
export const MAP_ROWS = 10;

export const HEX_COLS = 15;
export const HEX_ROWS = 11;

export const INITIAL_TAVERN_SLOTS = 4;
export const MAX_EXPEDITION_UNITS = 7;
export const MAX_ACTIVE_SQUAD = 7;
export const MIN_ACTIVE_SQUAD = 1;
export const MAX_SUPPORT_UNITS = 7;
export const MAX_EXTRACT_SLOTS = 3;
export const BUFF_XP_TRANSFER_RATIO = 0.25;

export const BASE_MOVE_POINTS = 6;
export const BASE_SLOT_PRICE = 120;
export const BASE_HIRE_PRICE = 95;

export const STORAGE_KEY = 'citadel_extraction_tactics_v1';

export const ROLES = {
  warrior: {
    id: 'warrior',
    name: 'Воин',
    short: 'ВОИ',
    color: '#d45a4f',
    skillName: 'Удар и провокация',
    skillDesc: 'Мощный удар (140%) + провокация и +30% брони на 2 хода',
    skillCooldown: 2,
    range: 1,
    moveRange: 5,
    baseStats: { hp: 135, atk: 24, def: 14, mag: 6, spd: 9, healBonus: 0 },
    growth: { hp: 22, atk: 4.5, def: 3.0, mag: 1.0, spd: 0.35, healBonus: 0 },
  },
  healer: {
    id: 'healer',
    name: 'Клирик',
    short: 'КЛР',
    color: '#4ea86d',
    skillName: 'Целительный свет',
    skillDesc: 'Лечит союзника на 18 + 2.4×Магия (+бонус лечения)',
    skillCooldown: 1,
    range: 1,
    skillRange: 6,
    moveRange: 5,
    baseStats: { hp: 96, atk: 12, def: 9, mag: 20, spd: 10, healBonus: 16 },
    growth: { hp: 14, atk: 1.8, def: 2.0, mag: 4.2, spd: 0.4, healBonus: 3.5 },
  },
  archer: {
    id: 'archer',
    name: 'Стрелок',
    short: 'СТР',
    color: '#d99642',
    skillName: 'Прицельный выстрел',
    skillDesc: 'Дальний выстрел (155% урона, игнорирует 35% брони)',
    skillCooldown: 2,
    range: 7,
    skillRange: 9,
    moveRange: 5,
    baseStats: { hp: 100, atk: 22, def: 8, mag: 6, spd: 13, healBonus: 0 },
    growth: { hp: 15, atk: 4.3, def: 1.9, mag: 1.0, spd: 0.45, healBonus: 0 },
  },
  buffer: {
    id: 'buffer',
    name: 'Маг',
    short: 'МАГ',
    color: '#5b93d6',
    skillName: 'Знамя силы',
    skillDesc: 'Даёт союзнику +35% атаки и +25% защиты на 3 хода (25% его XP от урона)',
    skillCooldown: 1,
    range: 1,
    skillRange: 6,
    moveRange: 5,
    baseStats: { hp: 102, atk: 14, def: 10, mag: 18, spd: 12, healBonus: 0 },
    growth: { hp: 15, atk: 2.2, def: 2.2, mag: 3.6, spd: 0.45, healBonus: 0 },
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
  armor: { id: 'armor', name: 'Броня' },
  trinket: { id: 'trinket', name: 'Артефакт' },
};

export const STAT_LABELS = {
  atk: { label: 'АТК', full: 'Атака' },
  def: { label: 'ЗАЩ', full: 'Защита' },
  mag: { label: 'МАГ', full: 'Сила магии' },
  spd: { label: 'СКР', full: 'Скорость' },
  healBonus: { label: 'ЛЕЧ', full: 'Бонус лечения' },
};

export const SUPPORT_UNIT_TYPES = {
  banner_guard: {
    id: 'banner_guard',
    name: 'Знаменосец',
    role: 'Аура атаки и защиты',
    cost: 65,
    color: '#c9a64a',
    hp: 62,
    atk: 6,
    def: 7,
    spd: 11,
    moveRange: 4,
    skillType: 'buff_ally',
    skillName: 'Стяг строя',
    skillDesc: '+20% атаки и +15% защиты союзнику на 2 хода',
    buffAtkPct: 0.2,
    buffDefPct: 0.15,
    buffTurns: 2,
  },
  war_bard: {
    id: 'war_bard',
    name: 'Боевой бард',
    role: 'Ускорение и бодрость',
    cost: 70,
    color: '#6ca8cf',
    hp: 54,
    atk: 5,
    def: 6,
    spd: 13,
    moveRange: 4,
    skillType: 'buff_haste',
    skillName: 'Марш клинков',
    skillDesc: '+2 скорости и +15% атаки союзнику на 2 хода',
    buffAtkPct: 0.15,
    buffSpdFlat: 2,
    buffTurns: 2,
  },
  hex_acolyte: {
    id: 'hex_acolyte',
    name: 'Аколитка теней',
    role: 'Ослабление брони и замедление',
    cost: 75,
    color: '#9e70c4',
    hp: 50,
    atk: 5,
    def: 5,
    spd: 12,
    moveRange: 4,
    skillType: 'debuff_enemy',
    skillName: 'Печать упадка',
    skillDesc: '-30% защиты и -2 скорости врагу на 2 хода',
    debuffDefPct: 0.3,
    debuffSpdFlat: 2,
    debuffTurns: 2,
  },
  iron_squire: {
    id: 'iron_squire',
    name: 'Оруженосец',
    role: 'Щитовая аура строя',
    cost: 60,
    color: '#889990',
    hp: 76,
    atk: 6,
    def: 10,
    spd: 9,
    moveRange: 3,
    skillType: 'buff_shield',
    skillName: 'Стена щитов',
    skillDesc: '+30% защиты союзнику на 2 хода',
    buffDefPct: 0.3,
    buffTurns: 2,
  },
};

export const SUPPORT_TYPE_IDS = Object.keys(SUPPORT_UNIT_TYPES);

export const TILE_TYPES = {
  GRASS: 'grass',
  ROAD: 'road',
  FOREST: 'forest',
  MOUNTAIN: 'mountain',
  WATER: 'water',
};

export const OBJECT_TYPES = {
  START: 'start',
  ENEMY: 'enemy',
  CHEST: 'chest',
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
export const ENEMY_GROUPS = [
  { id: 'goblins', name: 'Гоблинский налёт', units: ['goblin', 'goblin', 'wolf'] },
  { id: 'undead', name: 'Дозор склепа', units: ['skeleton', 'skeleton', 'cultist'] },
  { id: 'raiders', name: 'Лесные разбойники', units: ['bandit', 'wolf', 'bandit'] },
  { id: 'orcs', name: 'Отряд орков', units: ['orc', 'goblin', 'orc'] },
  { id: 'knights', name: 'Чёрная стража', units: ['dark_knight', 'cultist', 'skeleton'] },
];

export const ENEMY_TEMPLATES = {
  goblin: { id: 'goblin', name: 'Гоблин', short: 'ГОБ', color: '#6b9445', hp: 58, atk: 12, def: 5, mag: 0, spd: 11, moveRange: 5, range: 1 },
  wolf: { id: 'wolf', name: 'Лютоволк', short: 'ВЛК', color: '#8f7d6a', hp: 64, atk: 14, def: 6, mag: 0, spd: 13, moveRange: 6, range: 1 },
  skeleton: { id: 'skeleton', name: 'Скелет', short: 'СКЛ', color: '#b8b29f', hp: 62, atk: 13, def: 8, mag: 0, spd: 8, moveRange: 4, range: 1 },
  bandit: { id: 'bandit', name: 'Разбойник', short: 'РЗБ', color: '#9c6244', hp: 74, atk: 15, def: 7, mag: 0, spd: 10, moveRange: 5, range: 1 },
  orc: { id: 'orc', name: 'Орк-боец', short: 'ОРК', color: '#4f7a4b', hp: 96, atk: 18, def: 10, mag: 0, spd: 8, moveRange: 4, range: 1 },
  cultist: { id: 'cultist', name: 'Культист', short: 'КЛТ', color: '#7b529c', hp: 62, atk: 14, def: 6, mag: 12, spd: 10, moveRange: 4, range: 5 },
  dark_knight: { id: 'dark_knight', name: 'Тёмный рыцарь', short: 'ТМР', color: '#4c4654', hp: 118, atk: 21, def: 14, mag: 0, spd: 9, moveRange: 5, range: 1 },
  captain: { id: 'captain', name: 'Комендант', short: 'КМД', color: '#7c3c3c', hp: 128, atk: 22, def: 15, mag: 0, spd: 10, moveRange: 5, range: 1 },
};
