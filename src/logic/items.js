import { CONSUMABLE_IDS, CONSUMABLE_TEMPLATES, ELEMENT_IDS, ITEM_SLOTS, RARITIES, STAT_LABELS } from './constants.js';
import { makeId, pick, randInt, weightedPick } from './rng.js';

const ITEM_NAMES = {
  weapon: {
    base: ['Меч', 'Клинок', 'Секира', 'Посох', 'Жезл', 'Лук', 'Кинжал'],
    prefix: ['Закалённый', 'Светлый', 'Полевой', 'Боевой', 'Рунический', 'Стальной', 'Искусный'],
    suffix: ['стража', 'рассвета', 'упорства', 'ветра', 'клятвы', 'похода', 'цитадели'],
  },
  offhand: {
    base: ['Щит', 'Фолиант', 'Кинжал'],
    prefix: ['Башенный', 'Кованый', 'Древний', 'Походный', 'Лёгкий', 'Тайный'],
    suffix: ['оплота', 'дозора', 'мудрости', 'защиты', 'клятвы'],
  },
  armor: {
    base: ['Кираса', 'Кольчуга', 'Мантия', 'Латы', 'Доспех', 'Жилет'],
    prefix: ['Укреплённый', 'Клёпаный', 'Походный', 'Освящённый', 'Кованый', 'Дублёный'],
    suffix: ['бастиона', 'дуба', 'защиты', 'дозора', 'стойкости', 'покровителя'],
  },
  helmet: {
    base: ['Шлем', 'Капюшон', 'Диадема', 'Бацинет'],
    prefix: ['Рыцарский', 'Стальной', 'Следопытский', 'Рунический', 'Серебряный'],
    suffix: ['стража', 'ясности', 'дозора', 'мудрости', 'славы'],
  },
  boots: {
    base: ['Сапоги', 'Поножи', 'Ботинки', 'Сапожки'],
    prefix: ['Лёгкие', 'Кожаные', 'Стальные', 'Походные', 'Крылатые'],
    suffix: ['ветра', 'скорости', 'дороги', 'похода', 'тишины'],
  },
  gloves: {
    base: ['Перчатки', 'Рукавицы', 'Наручи', 'Краги'],
    prefix: ['Кожаные', 'Латные', 'Следопытские', 'Рунические', 'Укреплённые'],
    suffix: ['хватки', 'точности', 'оплота', 'мудрости', 'дозора'],
  },
  mount: {
    base: ['Конь', 'Лютоволк', 'Медведь'],
    prefix: ['Боевой', 'Степной', 'Северный', 'Благородный', 'Бывалый'],
    suffix: ['цитадели', 'дозора', 'похода', 'ветра'],
  },
};

const SLOT_PRIMARY_POOL = {
  weapon: ['atk', 'ranged', 'mag'],
  offhand: ['def', 'mag', 'atk'],
  armor: ['def', 'hp', 'mag'],
  helmet: ['def', 'hp', 'mag'],
  boots: ['def', 'hp', 'atk'],
  gloves: ['atk', 'def', 'ranged', 'mag'],
  mount: ['spd'],
};

// Скорость на тактическом поле боя (spd) могут повышать ТОЛЬКО маунты (оружие-маунт).
const ALL_STATS = ['hp', 'atk', 'def', 'ranged', 'mag', 'mp'];
const MOUNT_SUBTYPES = ['horse', 'wolf', 'bear'];

function getAllowedStatsForGear(slotId, subMeta, isMountWeapon = false) {
  const wt = isMountWeapon ? subMeta?.weaponType : (slotId === 'weapon' ? subMeta?.weaponType : subMeta?.itemType);
  const isMagic = wt === 'staff' || wt === 'wand';
  const isRanged = wt === 'bow';
  const isMelee = !isMountWeapon && !isMagic && !isRanged && (wt === 'sword' || wt === 'axe' || wt === 'dagger');

  if (isMountWeapon || isMelee) {
    return ALL_STATS.filter((s) => s !== 'ranged');
  }
  if (isRanged) {
    return ALL_STATS.filter((s) => s !== 'atk');
  }
  if (isMagic) {
    return ALL_STATS.filter((s) => s !== 'ranged' && s !== 'atk');
  }
  return ALL_STATS;
}

function inferGearSubType(slotId, baseName) {
  const lower = baseName.toLowerCase();
  if (slotId === 'weapon') {
    if (lower.includes('секир')) return { weaponType: 'axe' };
    if (lower.includes('кинжал')) return { weaponType: 'dagger' };
    if (lower.includes('лук')) return { weaponType: 'bow' };
    if (lower.includes('посох')) return { weaponType: 'staff' };
    if (lower.includes('жезл')) return { weaponType: 'wand' };
    return { weaponType: 'sword' };
  }
  if (slotId === 'offhand') {
    if (lower.includes('фолиант')) return { itemType: 'tome' };
    if (lower.includes('кинжал')) return { itemType: 'dagger' };
    return { itemType: 'shield' };
  }
  if (slotId === 'armor') {
    if (lower.includes('манти')) return { armorType: 'robe' };
    if (lower.includes('жилет') || lower.includes('кольчуг')) return { armorType: 'light' };
    return { armorType: 'heavy' };
  }
  if (slotId === 'helmet') {
    if (lower.includes('капюшон')) return { helmetType: 'ranger_hood' };
    if (lower.includes('диадем')) return { helmetType: 'mage_circlet' };
    if (lower.includes('бацинет')) return { helmetType: 'iron_helm' };
    return { helmetType: 'knight_helm' };
  }
  if (slotId === 'boots') {
    if (lower.includes('понож')) return { bootsType: 'plate_greaves' };
    if (lower.includes('крылат')) return { bootsType: 'wind_boots' };
    if (lower.includes('сапожки')) return { bootsType: 'scout_boots' };
    return { bootsType: 'leather_boots' };
  }
  if (slotId === 'gloves') {
    if (lower.includes('краг') || lower.includes('лат') || lower.includes('рукавиц')) return { glovesType: 'iron_gauntlets' };
    if (lower.includes('наруч')) return { glovesType: 'ranger_gloves' };
    return { glovesType: 'leather_gloves' };
  }
  if (slotId === 'mount') {
    if (lower.includes('волк')) return { weaponType: 'wolf', isMount: true };
    if (lower.includes('медвед')) return { weaponType: 'bear', isMount: true };
    return { weaponType: 'horse', isMount: true };
  }
  return {};
}

export function createConsumable(templateId = null, count = 1) {
  const tid = templateId && CONSUMABLE_TEMPLATES[templateId] ? templateId : pick(CONSUMABLE_IDS);
  const tpl = CONSUMABLE_TEMPLATES[tid];
  return {
    id: makeId('csm'),
    templateId: tpl.id,
    name: tpl.name,
    slot: 'consumable',
    category: 'consumable',
    rarity: tpl.target === 'enemy' ? 'uncommon' : 'common',
    rarityName: 'Расходник',
    color: tpl.color,
    kind: tpl.kind,
    target: tpl.target,
    power: tpl.power,
    turns: tpl.turns || 0,
    desc: tpl.desc,
    count: Math.max(1, count),
    stats: {},
    metaValue: Math.round(tpl.price * 0.55),
    mapValue: Math.round(tpl.price * 0.75),
    buyPrice: tpl.price,
  };
}

export function generateItem(level = 1, forcedRarityId = null, forcedSlot = null, subTypeOverride = null) {
  const safeLevel = Math.max(1, Math.round(level));
  const dropSlots = ['weapon', 'offhand', 'armor', 'helmet', 'boots', 'gloves'];
  const rawSlotId = forcedSlot || pick(dropSlots);
  if (rawSlotId === 'consumable') return createConsumable(subTypeOverride);

  const isMountWeapon = rawSlotId === 'mount' || (rawSlotId === 'weapon' && MOUNT_SUBTYPES.includes(subTypeOverride));
  const slotId = isMountWeapon ? 'weapon' : rawSlotId;

  const rarity = forcedRarityId
    ? RARITIES.find((r) => r.id === forcedRarityId) || RARITIES[0]
    : weightedPick(RARITIES);
  const names = isMountWeapon ? ITEM_NAMES.mount : (ITEM_NAMES[slotId] || ITEM_NAMES.weapon);

  let baseName = pick(names.base);
  if (subTypeOverride) {
    const map = {
      sword: 'Меч', axe: 'Секира', dagger: 'Кинжал', bow: 'Лук', staff: 'Посох', wand: 'Жезл',
      shield: 'Щит', tome: 'Фолиант',
      heavy: 'Кираса', light: 'Жилет', robe: 'Мантия',
      knight_helm: 'Шлем', ranger_hood: 'Капюшон', mage_circlet: 'Диадема', iron_helm: 'Бацинет',
      leather_boots: 'Сапоги', scout_boots: 'Сапожки', plate_greaves: 'Поножи', wind_boots: 'Крылатые сапоги',
      leather_gloves: 'Перчатки', iron_gauntlets: 'Латные рукавицы', ranger_gloves: 'Наручи следопыта', mage_gloves: 'Перчатки мага',
      horse: 'Конь', wolf: 'Лютоволк', bear: 'Медведь',
    };
    if (map[subTypeOverride]) baseName = map[subTypeOverride];
  }

  const prefix = pick(names.prefix);
  const suffix = rarity.mult >= 1.7 ? ` ${pick(names.suffix)}` : '';
  const name = isMountWeapon ? `${prefix} ${baseName.toLowerCase()}` : `${prefix} ${baseName.toLowerCase()}${suffix}`;

  const subMeta = isMountWeapon
    ? { weaponType: MOUNT_SUBTYPES.includes(subTypeOverride) ? subTypeOverride : pick(MOUNT_SUBTYPES), isMount: true }
    : subTypeOverride
      ? slotId === 'weapon' ? { weaponType: subTypeOverride }
        : slotId === 'offhand' ? { itemType: subTypeOverride }
        : slotId === 'armor' ? { armorType: subTypeOverride }
        : slotId === 'helmet' ? { helmetType: subTypeOverride }
        : slotId === 'boots' ? { bootsType: subTypeOverride }
        : slotId === 'gloves' ? { glovesType: subTypeOverride }
        : {}
      : inferGearSubType(slotId, baseName);

  // Подбираем базовый урон (для оружия и маунтов, заменяющих 2 слота рук) и уникальные статы без повторов
  const isWeaponLike = slotId === 'weapon';
  const isMagicWep = isWeaponLike && !isMountWeapon && (subMeta.weaponType === 'staff' || subMeta.weaponType === 'wand');
  const isRangedWep = isWeaponLike && !isMountWeapon && subMeta.weaponType === 'bow';
  const isMeleeWep = isWeaponLike && !isRangedWep;
  const tierScale =
    rarity.id === 'legendary' ? 2.1 : rarity.id === 'epic' ? 1.65 : rarity.id === 'rare' ? 1.3 : 1.0;

  const WEAPON_TYPE_DMG_MULT = {
    staff: 1.55,
    bow: 1.5,
    bear: 1.55,
    wolf: 1.45,
    horse: 1.4,
    axe: 1.08,
    sword: 1.0,
    wand: 1.0,
    dagger: 0.88,
  };

  const allowedStats = getAllowedStatsForGear(slotId, subMeta, isMountWeapon);
  const stats = {};
  if (isWeaponLike) {
    const wt = subMeta.weaponType;
    const typeMult = WEAPON_TYPE_DMG_MULT[wt] ?? 1.0;
    // Редкость НЕ влияет на урон оружия — только уровень (lootLevel) и тип оружия.
    const baseDmg = Math.max(10, Math.round((12 + safeLevel * 4.5) * typeMult));
    if (isMagicWep) {
      const elemId = pick(ELEMENT_IDS);
      subMeta.weaponElement = elemId;
      stats[`flat_${elemId}`] = baseDmg;
    } else {
      stats.physDmg = baseDmg;
    }

    if (isMountWeapon) {
      stats.spd = Math.max(1, Math.round((0.8 + safeLevel * 0.28) * rarity.mult));
      stats.moveRange = wt === 'bear' ? 1 : 2;
    }

    // Обычное оружие и маунты дают базовый урон (маунт — ещё скорость и дальность хода).
    // С ростом редкости оружие получает больше доп. аффиксов; маунт может получать бонусы и двуручного оружия, и щита.
    const extraCount =
      rarity.id === 'common' ? 0 : rarity.id === 'uncommon' ? 1 : rarity.id === 'rare' ? 2 : rarity.id === 'epic' ? 3 : 4;
    if (extraCount > 0) {
      const affixPool = isMountWeapon
        ? ['flat_elem', 'lifesteal', 'res_elem', 'stat']
        : isMeleeWep
          ? ['flat_elem', 'stat', 'lifesteal']
          : ['flat_elem', 'stat'];
      const usedStats = new Set();
      const usedResists = new Set();
      let hasLifesteal = false;

      for (let i = 0; i < extraCount; i++) {
        const candidates = affixPool.filter((a) => {
          if (a === 'lifesteal' && hasLifesteal) return false;
          if (a === 'res_elem' && usedResists.size >= ELEMENT_IDS.length) return false;
          if (a === 'stat' && usedStats.size >= allowedStats.length) return false;
          return true;
        });
        if (!candidates.length) break;
        const kind = pick(candidates);
        if (kind === 'flat_elem') {
          const elemId = pick(ELEMENT_IDS);
          // Редкость не усиливает величину плоского стихийного урона — только увеличивает число слотов под аффиксы.
          const bonusVal = Math.max(4, Math.round((5 + safeLevel * 2.2) * 0.65));
          stats[`flat_${elemId}`] = (stats[`flat_${elemId}`] || 0) + bonusVal;
        } else if (kind === 'lifesteal') {
          hasLifesteal = true;
          stats.lifesteal = Math.max(5, Math.min(40, Math.round((6 + safeLevel * 0.4) * tierScale)));
        } else if (kind === 'res_elem') {
          const availRes = ELEMENT_IDS.filter((el) => !usedResists.has(el));
          const elemId = pick(availRes);
          usedResists.add(elemId);
          stats[`res_${elemId}`] = Math.round((15 + Math.min(20, safeLevel * 0.8)) * tierScale);
        } else {
          const avail = allowedStats.filter((s) => !usedStats.has(s));
          if (avail.length > 0) {
            const st = pick(avail);
            usedStats.add(st);
            const scale = 0.72 * rarity.mult;
            if (st === 'hp') {
              stats[st] = Math.max(8, Math.round((10 + safeLevel * 5.2) * scale));
            } else if (st === 'mp') {
              stats[st] = Math.max(6, Math.round((7 + safeLevel * 3.5) * scale));
            } else {
              stats[st] = Math.max(2, Math.round((2.6 + safeLevel * 1.45) * scale));
            }
          }
        }
      }
    }
  } else {
    const rawPrimaryPool = [...(SLOT_PRIMARY_POOL[slotId] || ['atk', 'def'])];
    const primaryPool = rawPrimaryPool.filter((s) => allowedStats.includes(s));
    let firstStat = pick(primaryPool.length ? primaryPool : allowedStats);
    if (subMeta.itemType === 'shield') firstStat = 'def';
    else if (subMeta.itemType === 'tome') firstStat = 'mp';

    const chosenStats = [firstStat];
    const remaining = allowedStats.filter((s) => s !== firstStat);
    while (chosenStats.length < rarity.statsCount && remaining.length > 0) {
      const idx = randInt(0, remaining.length - 1);
      chosenStats.push(remaining.splice(idx, 1)[0]);
    }

    for (let i = 0; i < chosenStats.length; i++) {
      const st = chosenStats[i];
      const scale = (i === 0 ? 1 : 0.72) * rarity.mult;
      if (st === 'hp') {
        stats[st] = Math.max(8, Math.round((10 + safeLevel * 5.2) * scale));
      } else if (st === 'mp') {
        stats[st] = Math.max(6, Math.round((7 + safeLevel * 3.5) * scale));
      } else {
        stats[st] = Math.max(2, Math.round((2.6 + safeLevel * 1.45) * scale));
      }
    }
    if (slotId === 'boots') {
      stats.moveRange = rarity.mult >= 1.7 ? 2 : 1;
    }

    // Сопротивления стихиям на Необычных и более редких броне и щитах
    const isElemTier = rarity.id === 'uncommon' || rarity.id === 'rare' || rarity.id === 'epic' || rarity.id === 'legendary';
    if (isElemTier && (slotId === 'armor' || (slotId === 'offhand' && subMeta.itemType === 'shield'))) {
      const elemId = pick(ELEMENT_IDS);
      stats[`res_${elemId}`] = Math.round((15 + Math.min(20, safeLevel * 0.8)) * tierScale);
    }
  }

  const baseMult = isMountWeapon ? 1.65 : 1.0;
  const mapGoldValue = Math.round((24 + safeLevel * 12) * Math.pow(rarity.mult, 1.3) * baseMult);
  const metaGoldValue = Math.round((16 + safeLevel * 8) * Math.pow(rarity.mult, 1.25) * baseMult);
  const buyPrice = Math.round((38 + safeLevel * 16) * Math.pow(rarity.mult, 1.32) * baseMult);

  return {
    id: makeId('itm'),
    name,
    slot: slotId,
    level: safeLevel,
    rarity: rarity.id,
    rarityName: rarity.name,
    color: rarity.color,
    stats,
    ...subMeta,
    mapValue: mapGoldValue,
    metaValue: metaGoldValue,
    buyPrice,
  };
}

export function generateShopStock(avgLevel = 1) {
  const lv = Math.max(1, Math.round(avgLevel));
  return [
    generateItem(lv, Math.random() < 0.3 ? 'rare' : 'uncommon', 'weapon', pick(['sword', 'axe', 'dagger'])),
    generateItem(lv, Math.random() < 0.35 ? 'rare' : 'uncommon', 'weapon', 'bow'),
    generateItem(lv, Math.random() < 0.35 ? 'rare' : 'uncommon', 'weapon', 'staff'),
    generateItem(lv, Math.random() < 0.35 ? 'rare' : 'uncommon', 'weapon', 'wand'),
    generateItem(lv, 'uncommon', 'offhand', pick(['shield', 'tome', 'dagger'])),
    generateItem(lv, Math.random() < 0.3 ? 'rare' : 'uncommon', 'armor', pick(['heavy', 'light', 'robe'])),
    generateItem(lv, 'common', 'helmet', pick(['knight_helm', 'ranger_hood', 'mage_circlet', 'iron_helm'])),
    generateItem(lv, Math.random() < 0.35 ? 'uncommon' : 'common', 'boots', pick(['leather_boots', 'scout_boots', 'plate_greaves', 'wind_boots'])),
    generateItem(lv, Math.random() < 0.35 ? 'uncommon' : 'common', 'gloves', pick(['leather_gloves', 'iron_gauntlets', 'ranger_gloves', 'mage_gloves'])),
    generateItem(lv, Math.random() < 0.4 ? 'rare' : 'uncommon', 'weapon', pick(['horse', 'wolf', 'bear'])),
    createConsumable('hp_potion'),
    createConsumable('mp_potion'),
    createConsumable(pick(['scroll_power', 'scroll_shield', 'scroll_haste', 'scroll_fire'])),
  ];
}

export function getItemFilterCategory(item) {
  if (!item) return 'all';
  if (item.slot === 'consumable') return 'consumable';
  if (item.slot === 'weapon' || item.slot === 'offhand' || item.slot === 'mount') return 'weapon';
  if (item.slot === 'armor' || item.slot === 'helmet' || item.slot === 'boots' || item.slot === 'gloves') return 'armor';
  return 'all';
}

export function formatItemStats(item) {
  if (!item) return '';
  if (item.slot === 'consumable') return item.desc || 'Расходник';
  if (!item.stats) return '';
  return Object.entries(item.stats)
    .filter(([key, val]) => val && key !== 'healBonus')
    .map(([key, val]) => `${STAT_LABELS[key]?.label || key} +${val}${STAT_LABELS[key]?.suffix || ''}`)
    .join(' · ');
}

export function getRarityOrder(rarityId) {
  return RARITIES.findIndex((r) => r.id === rarityId);
}
