export const MAP_COLS = 14;
export const MAP_ROWS = 10;

export const HEX_COLS = 15;
export const HEX_ROWS = 11;

export const INITIAL_TAVERN_SLOTS = 4;
export const MAX_TAVERN_SLOTS = 7;
export const MAX_EXPEDITION_UNITS = 7;
export const MAX_ACTIVE_SQUAD = 7;
export const MIN_ACTIVE_SQUAD = 1;
export const MAX_SUPPORT_UNITS = 7;
export const MAX_EXTRACT_SLOTS = 3;
export const BELT_SIZE = 6;
export const BACKPACK_SIZE = 10;
export const BUFF_XP_TRANSFER_RATIO = 0.25;

export const BASE_MOVE_POINTS = 6;
export const STARTING_META_GOLD = 1500;
export const BASE_SLOT_PRICE = 100;
export const BASE_HIRE_PRICE = 100;
export const SHOP_REFRESH_PRICE = 35;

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
    skillMpCost: 0,
    range: 1,
    moveRange: 5,
    baseStats: { hp: 135, atk: 24, def: 14, ranged: 10, mag: 6, mp: 20, spd: 9, healBonus: 0 },
    growth: { hp: 22, atk: 4.5, def: 3.0, ranged: 1.5, mag: 1.0, mp: 4, spd: 0.35, healBonus: 0 },
  },
  healer: {
    id: 'healer',
    name: 'Клирик',
    short: 'КЛР',
    color: '#4ea86d',
    skillName: 'Целительный свет',
    skillDesc: 'Лечит союзника на 18 + 2.4×Магия (+бонус лечения), 6 MP',
    skillCooldown: 1,
    skillMpCost: 6,
    range: 1,
    skillRange: 6,
    moveRange: 5,
    baseStats: { hp: 96, atk: 12, def: 9, ranged: 10, mag: 20, mp: 52, spd: 10, healBonus: 16 },
    growth: { hp: 14, atk: 1.8, def: 2.0, ranged: 1.4, mag: 4.2, mp: 9, spd: 0.4, healBonus: 3.5 },
  },
  archer: {
    id: 'archer',
    name: 'Стрелок',
    short: 'СТР',
    color: '#d99642',
    skillName: 'Прицельный выстрел',
    skillDesc: 'Дальний выстрел (155% от Стрельбы, игнорирует 35% брони)',
    skillCooldown: 2,
    skillMpCost: 0,
    range: 7,
    skillRange: 9,
    moveRange: 5,
    baseStats: { hp: 100, atk: 16, def: 8, ranged: 24, mag: 6, mp: 24, spd: 13, healBonus: 0 },
    growth: { hp: 15, atk: 2.4, def: 1.9, ranged: 4.6, mag: 1.0, mp: 5, spd: 0.45, healBonus: 0 },
  },
  buffer: {
    id: 'buffer',
    name: 'Маг',
    short: 'МАГ',
    color: '#5b93d6',
    skillName: 'Знамя силы',
    skillDesc: 'Даёт союзнику +35% атаки и +25% защиты на 3 хода (6 MP, 25% XP от урона)',
    skillCooldown: 1,
    skillMpCost: 6,
    range: 1,
    skillRange: 6,
    moveRange: 5,
    baseStats: { hp: 102, atk: 12, def: 10, ranged: 10, mag: 20, mp: 60, spd: 12, healBonus: 0 },
    growth: { hp: 15, atk: 1.8, def: 2.2, ranged: 1.4, mag: 4.0, mp: 10, spd: 0.45, healBonus: 0 },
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
  mount: { id: 'mount', name: 'Маунт' },
  consumable: { id: 'consumable', name: 'Расходник' },
  trinket: { id: 'trinket', name: 'Артефакт' },
};

export const STAT_LABELS = {
  hp: { label: 'HP', full: 'Здоровье' },
  atk: { label: 'СИЛ', full: 'Сила' },
  def: { label: 'ЗАЩ', full: 'Защита' },
  ranged: { label: 'СТР', full: 'Стрельба' },
  mag: { label: 'МАГ', full: 'Сила магии' },
  mp: { label: 'MP', full: 'Мана' },
  spd: { label: 'СКР', full: 'Скорость' },
  healBonus: { label: 'ЛЕЧ', full: 'Бонус лечения' },
  moveRange: { label: 'ХОД', full: 'Дальность хода' },
};

export const INVESTABLE_STATS = [
  { id: 'hp', name: 'HP', desc: '+12 к здоровью', perPoint: 12 },
  { id: 'atk', name: 'Сила', desc: '+3 к урону в ближнем бою', perPoint: 3 },
  { id: 'def', name: 'Защита', desc: '+2 к снижению входящего урона', perPoint: 2 },
  { id: 'ranged', name: 'Стрельба', desc: '+3 к урону лука', perPoint: 3 },
  { id: 'mag', name: 'Сила магии', desc: '+3 к заклинаниям и лечению', perPoint: 3 },
  { id: 'mp', name: 'MP', desc: '+10 к запасу маны для магии и аур', perPoint: 10 },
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
    name: 'Знаменосец бафов',
    role: 'Аура атаки и защиты',
    cost: 65,
    color: '#c9a64a',
    hp: 64,
    atk: 6,
    def: 7,
    spd: 11,
    range: 1,
    moveRange: 4,
    skillType: 'buff_ally',
    skillName: 'Стяг строя',
    skillDesc: '+20% атаки и +15% защиты союзнику на 2 хода',
    buffAtkPct: 0.2,
    buffDefPct: 0.15,
    buffTurns: 2,
  },
  hex_acolyte: {
    id: 'hex_acolyte',
    name: 'Колдун дебафов',
    role: 'Ослабление брони и замедление',
    cost: 75,
    color: '#9e70c4',
    hp: 52,
    atk: 5,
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
    name: 'Стрелок',
    role: 'Дальний обстрел врагов',
    cost: 70,
    color: '#d99642',
    hp: 54,
    atk: 13,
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
    name: 'Страж',
    role: 'Щитовая аура строя',
    cost: 60,
    color: '#889990',
    hp: 82,
    atk: 7,
    def: 11,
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
    name: 'Боевой бард',
    role: 'Ускорение и бодрость',
    cost: 70,
    color: '#6ca8cf',
    hp: 54,
    atk: 5,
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
};

export const SUPPORT_TYPE_IDS = ['banner_guard', 'hex_acolyte', 'archer_servant', 'iron_squire'];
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
    id: 'polkovodets',
    name: 'Полководец',
    summary: 'Сбалансированные HP, Защита, Магия и MP',
    gearLabel: 'Меч, фолиант и базовая аура доблести',
    bonusStats: { hp: 2, atk: 1, def: 2, ranged: 0, mag: 2, mp: 2 },
    loadout: {
      mainHand: 'sword',
      offHand: 'tome',
      armor: 'light',
      helmet: 'iron_helm',
      boots: 'leather_boots',
    },
    backpackItems: [],
    extraPerk: { key: 'aura', subKey: 'valor' },
  },
];

export const STARTING_ABILITY_CHOICES = [
  { id: 'spell:fireball', group: 'Заклинание', name: 'Искра огня', desc: 'Ударная магия от Силы магии (12 MP). На новых уровнях открываются более сильные формы.' },
  { id: 'spell:healing_light', group: 'Заклинание', name: 'Касание света', desc: 'Восстановление HP союзнику от Силы магии (12 MP).' },
  { id: 'spell:war_cry', group: 'Заклинание', name: 'Ободрение', desc: 'Баф +АТК и +ЗАЩ союзнику (12 MP, 25% XP).' },
  { id: 'spell:weakness_curse', group: 'Заклинание', name: 'Сглаз', desc: 'Дебаф врагу: -ЗАЩ, -АТК, -СКР (12 MP).' },
  { id: 'melee:armor_crack', group: 'Ближний бой', name: 'Раскол брони', desc: 'Ближний удар снижает защиту цели.' },
  { id: 'ranged:line', group: 'Дальний бой', name: 'Пробивающий выстрел', desc: 'Пробивает линию: N гексов на N-м уровне.' },
  { id: 'aura:valor', group: 'Аура', name: 'Аура доблести', desc: 'Пассивный баф союзников (радиус = уровень).' },
  { id: 'spec:banner_guard', group: 'Специализация', name: 'Знаменосец бафов', desc: 'Открывает найм знаменосца и +1 к лимиту в отряде.' },
  { id: 'spec:archer_servant', group: 'Специализация', name: 'Слуга-стрелок', desc: 'Открывает найм стрелка и +1 к лимиту в отряде.' },
];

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
