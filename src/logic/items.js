import { ITEM_SLOTS, RARITIES, STAT_LABELS } from './constants.js';
import { makeId, pick, randInt, weightedPick } from './rng.js';

const ITEM_NAMES = {
  weapon: {
    base: ['Меч', 'Клинок', 'Секира', 'Посох', 'Булава', 'Копьё', 'Жезл', 'Шпага'],
    prefix: ['Закалённый', 'Светлый', 'Полевой', 'Боевой', 'Рунический', 'Стальной', 'Искусный'],
    suffix: ['стража', 'рассвета', 'упорства', 'ветра', 'клятвы', 'похода', 'цитадели'],
  },
  armor: {
    base: ['Кираса', 'Кольчуга', 'Плащ', 'Мантия', 'Латы', 'Доспех', 'Жилет'],
    prefix: ['Укреплённый', 'Клёпаный', 'Походный', 'Освятлённый', 'Кованый', 'Дублёный'],
    suffix: ['бастиона', 'дуба', 'защиты', 'дозора', 'стойкости', 'покровителя'],
  },
  trinket: {
    base: ['Амулет', 'Перстень', 'Медальон', 'Печать', 'Брелок', 'Талисман', 'Значок'],
    prefix: ['Древний', 'Янтарный', 'Солнечный', 'Серебряный', 'Тайный', 'Изящный'],
    suffix: ['мудрости', 'ускорения', 'исцеления', 'знамени', 'воли', 'порядка'],
  },
};

const SLOT_PRIMARY_POOL = {
  weapon: ['atk', 'mag', 'spd'],
  armor: ['def', 'spd', 'healBonus'],
  trinket: ['mag', 'healBonus', 'atk', 'def', 'spd'],
};

const ALL_STATS = ['atk', 'def', 'mag', 'spd', 'healBonus'];

export function generateItem(level = 1, forcedRarityId = null, forcedSlot = null) {
  const safeLevel = Math.max(1, Math.round(level));
  const rarity = forcedRarityId
    ? RARITIES.find((r) => r.id === forcedRarityId) || RARITIES[0]
    : weightedPick(RARITIES);
  const slotId = forcedSlot || pick(Object.keys(ITEM_SLOTS));
  const names = ITEM_NAMES[slotId];

  const baseName = pick(names.base);
  const prefix = rarity.id === 'common' ? pick(names.prefix) : `${pick(names.prefix)}`;
  const suffix = rarity.mult >= 1.7 ? ` ${pick(names.suffix)}` : '';
  const name = `${prefix} ${baseName.toLowerCase()}${suffix}`;

  // Подбираем уникальные статы без повторов
  const primaryPool = [...SLOT_PRIMARY_POOL[slotId]];
  const chosenStats = [];
  const firstStat = pick(primaryPool);
  chosenStats.push(firstStat);

  const remaining = ALL_STATS.filter((s) => s !== firstStat);
  while (chosenStats.length < rarity.statsCount && remaining.length > 0) {
    const idx = randInt(0, remaining.length - 1);
    chosenStats.push(remaining.splice(idx, 1)[0]);
  }

  const stats = {};
  for (let i = 0; i < chosenStats.length; i++) {
    const st = chosenStats[i];
    const scale = (i === 0 ? 1 : 0.72) * rarity.mult;
    if (st === 'spd') {
      stats[st] = Math.max(1, Math.round((0.8 + safeLevel * 0.28) * scale));
    } else if (st === 'healBonus') {
      stats[st] = Math.max(3, Math.round((4.5 + safeLevel * 2.1) * scale));
    } else {
      stats[st] = Math.max(2, Math.round((2.6 + safeLevel * 1.45) * scale));
    }
  }

  const mapGoldValue = Math.round((24 + safeLevel * 12) * Math.pow(rarity.mult, 1.3));
  const metaGoldValue = Math.round((16 + safeLevel * 8) * Math.pow(rarity.mult, 1.25));

  return {
    id: makeId('itm'),
    name,
    slot: slotId,
    level: safeLevel,
    rarity: rarity.id,
    rarityName: rarity.name,
    color: rarity.color,
    stats,
    mapValue: mapGoldValue,
    metaValue: metaGoldValue,
  };
}

export function formatItemStats(item) {
  if (!item || !item.stats) return '';
  return Object.entries(item.stats)
    .filter(([, val]) => val)
    .map(([key, val]) => `${STAT_LABELS[key]?.label || key} +${val}`)
    .join(' · ');
}

export function getRarityOrder(rarityId) {
  return RARITIES.findIndex((r) => r.id === rarityId);
}
