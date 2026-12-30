import {
  ALL_CREATURE_SPEC_IDS,
  BACKPACK_SIZE,
  BELT_SIZE,
  CREATURE_SPEC_CATALOG,
  INVESTABLE_STATS,
  MAX_ACTIVE_SQUAD,
  OBJECT_TYPES,
  getCreatureTemplate,
} from './logic/constants.js';
import {
  getHeroUnlockedSpells,
  investPerkPoint,
  normalizeHeroPerks,
  setPerkOption,
} from './perks.js';

export const QUICK_SPELL_SLOTS = 6;

export const MOUNT_TYPES = ['horse', 'wolf', 'bear'];
export const WEAPON_TYPES = ['sword', 'axe', 'dagger', 'bow', 'staff', 'wand', 'horse', 'wolf', 'bear'];
export const OFFHAND_TYPES = ['shield', 'sword', 'axe', 'dagger', 'tome'];
export const ARMOR_TYPES = ['heavy', 'light', 'robe'];
export const HELMET_TYPES = ['knight_helm', 'ranger_hood', 'mage_circlet', 'iron_helm'];
export const BOOTS_TYPES = ['leather_boots', 'scout_boots', 'plate_greaves', 'wind_boots'];
export const GLOVES_TYPES = ['leather_gloves', 'iron_gauntlets', 'ranger_gloves', 'mage_gloves'];

export const WEAPON_LABELS = {
  sword: 'Меч',
  axe: 'Топор',
  dagger: 'Кинжал',
  bow: 'Лук',
  staff: 'Посох',
  wand: 'Жезл',
  horse: 'Конь',
  wolf: 'Лютоволк',
  bear: 'Медведь',
};

export const OFFHAND_LABELS = {
  shield: 'Щит',
  sword: 'Меч',
  axe: 'Топор',
  dagger: 'Кинжал',
  tome: 'Фолиант',
};

export const ARMOR_LABELS = {
  heavy: 'Тяжёлая',
  light: 'Лёгкая',
  robe: 'Мантия',
};

export const HELMET_LABELS = {
  knight_helm: 'Рыцарский',
  ranger_hood: 'Капюшон',
  mage_circlet: 'Диадема',
  iron_helm: 'Рогатый',
};

export const BOOTS_LABELS = {
  leather_boots: 'Кожаные',
  scout_boots: 'Следопыта',
  plate_greaves: 'Латные',
  wind_boots: 'Ветра',
};

export const GLOVES_LABELS = {
  leather_gloves: 'Кожаные',
  iron_gauntlets: 'Латные',
  ranger_gloves: 'Следопыта',
  mage_gloves: 'Чародейские',
};

export const MOUNT_LABELS = {
  horse: 'Конь',
  wolf: 'Волк',
  bear: 'Медведь',
};

export const ARMOR_STAT_BONUSES = {
  heavy: { hp: 24, atk: 0, def: 6, ranged: 0, mag: 0, mp: 0, spd: 0 },
  light: { hp: 10, atk: 2, def: 3, ranged: 2, mag: 0, mp: 0, spd: 0 },
  robe: { hp: 4, atk: 0, def: 1, ranged: 0, mag: 5, mp: 14, spd: 0 },
};

export const HELMET_STAT_BONUSES = {
  knight_helm: { hp: 10, atk: 0, def: 4, ranged: 0, mag: 0, mp: 0, spd: 0 },
  ranger_hood: { hp: 4, atk: 1, def: 1, ranged: 3, mag: 0, mp: 0, spd: 0 },
  mage_circlet: { hp: 2, atk: 0, def: 1, ranged: 0, mag: 4, mp: 12, spd: 0 },
  iron_helm: { hp: 8, atk: 2, def: 3, ranged: 0, mag: 0, mp: 0, spd: 0 },
};

export const BOOTS_STAT_BONUSES = {
  leather_boots: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 0, mp: 0, spd: 0, moveRange: 0 },
  scout_boots: { hp: 0, atk: 0, def: 1, ranged: 1, mag: 0, mp: 0, spd: 0, moveRange: 1 },
  plate_greaves: { hp: 8, atk: 0, def: 3, ranged: 0, mag: 0, mp: 0, spd: 0, moveRange: 0 },
  wind_boots: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 1, mp: 6, spd: 0, moveRange: 1 },
};

export const GLOVES_STAT_BONUSES = {
  leather_gloves: { hp: 0, atk: 1, def: 1, ranged: 0, mag: 0, mp: 0, spd: 0 },
  iron_gauntlets: { hp: 6, atk: 2, def: 2, ranged: 0, mag: 0, mp: 0, spd: 0 },
  ranger_gloves: { hp: 0, atk: 1, def: 1, ranged: 2, mag: 0, mp: 0, spd: 0 },
  mage_gloves: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 2, mp: 8, spd: 0 },
};

export const MOUNT_STAT_BONUSES = {
  horse: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 0, mp: 0, spd: 3, moveRange: 2 },
  wolf: { hp: 0, atk: 2, def: 0, ranged: 0, mag: 0, mp: 0, spd: 4, moveRange: 2 },
  bear: { hp: 22, atk: 1, def: 3, ranged: 0, mag: 0, mp: 0, spd: 1, moveRange: 1 },
};

export function createEmptyBonusStats() {
  return {
    hp: 0,
    atk: 0,
    def: 0,
    ranged: 0,
    mag: 0,
    mp: 0,
    res_water: 0,
    res_earth: 0,
    res_air: 0,
    res_fire: 0,
    res_light: 0,
    res_dark: 0,
  };
}

export function isMagicWeapon(weaponType) {
  return weaponType === 'staff' || weaponType === 'wand';
}

export function isTwoHandedWeapon(weaponType) {
  return weaponType === 'bow' || weaponType === 'staff' || MOUNT_TYPES.includes(weaponType);
}

export function isOneHandedWeapon(itemType) {
  return itemType === 'sword' || itemType === 'axe' || itemType === 'dagger' || itemType === 'wand';
}

export function canEquipInOffHand(item) {
  if (!item) return false;
  if (item.slot === 'offhand') return true;
  if (item.slot === 'weapon' && (item.weaponType === 'sword' || item.weaponType === 'dagger')) {
    return true;
  }
  return false;
}

export function isMountWeaponType(weaponType) {
  return MOUNT_TYPES.includes(weaponType);
}

export function isMountItem(item) {
  if (!item) return false;
  return Boolean(item.isMount || item.slot === 'mount' || isMountWeaponType(item.weaponType) || MOUNT_TYPES.includes(item.mountType));
}

export function normalizeArmorType(raw, fallback = 'heavy') {
  if (ARMOR_TYPES.includes(raw)) return raw;
  if (raw === 'plate') return 'heavy';
  if (raw === 'leather') return 'light';
  if (raw === 'cleric_robe' || raw === 'mage_robe') return 'robe';
  return fallback;
}

// Единый нейтральный стартовый комплект: внешность/тип героя НЕ влияет на оружие, броню или статы!
export function getDefaultVisualLoadout(_role = null) {
  return {
    mainHand: { id: 'default_sword', weaponType: 'sword' },
    offHand: { id: 'default_shield', itemType: 'shield' },
    armor: { id: 'default_light', armorType: 'light' },
    helmet: { id: 'default_iron_helm', helmetType: 'iron_helm' },
    boots: { id: 'default_leather_boots', bootsType: 'leather_boots' },
    gloves: { id: null, glovesType: null },
  };
}

export function normalizeHeroVisualEquipment(hero) {
  if (!hero) return hero;
  const def = getDefaultVisualLoadout(hero.role);

  if (!hero.mainHand || typeof hero.mainHand !== 'object') {
    hero.mainHand = { ...def.mainHand };
  } else {
    const wt = WEAPON_TYPES.includes(hero.mainHand.weaponType) ? hero.mainHand.weaponType : null;
    hero.mainHand = {
      ...hero.mainHand,
      id: wt ? hero.mainHand.id || `vis_${wt}` : null,
      weaponType: wt,
    };
  }

  if (!hero.offHand || typeof hero.offHand !== 'object') {
    hero.offHand = { ...def.offHand };
  } else {
    const rawIt = hero.offHand.itemType || hero.offHand.weaponType;
    const it = OFFHAND_TYPES.includes(rawIt) ? rawIt : null;
    hero.offHand = {
      ...hero.offHand,
      id: it ? hero.offHand.id || `vis_off_${it}` : null,
      itemType: it,
    };
  }

  if (isTwoHandedWeapon(hero.mainHand.weaponType)) {
    hero.offHand = { id: null, itemType: null };
  }

  if (!hero.armor || typeof hero.armor !== 'object') {
    hero.armor = { ...def.armor };
  } else {
    const at = normalizeArmorType(hero.armor.armorType, def.armor.armorType);
    hero.armor = {
      ...hero.armor,
      id: hero.armor.id || `vis_armor_${at}`,
      armorType: at,
    };
  }

  if (!hero.helmet || typeof hero.helmet !== 'object') {
    hero.helmet = { ...def.helmet };
  } else {
    const ht = HELMET_TYPES.includes(hero.helmet.helmetType) ? hero.helmet.helmetType : null;
    hero.helmet = {
      ...hero.helmet,
      id: ht ? hero.helmet.id || `vis_helm_${ht}` : null,
      helmetType: ht,
    };
  }

  if (!hero.boots || typeof hero.boots !== 'object') {
    hero.boots = { ...def.boots };
  } else {
    const bt = BOOTS_TYPES.includes(hero.boots.bootsType) ? hero.boots.bootsType : null;
    hero.boots = {
      ...hero.boots,
      id: bt ? hero.boots.id || `vis_boots_${bt}` : null,
      bootsType: bt,
    };
  }

  // Миграция старого слота mount: маунты теперь являются оружием (mainHand)
  if (hero.mount && typeof hero.mount === 'object' && hero.mount.mountType) {
    const legacyMount = hero.mount;
    const mt = MOUNT_TYPES.includes(legacyMount.mountType) ? legacyMount.mountType : 'horse';
    if (legacyMount.name && legacyMount.stats) {
      const migrated = {
        ...legacyMount,
        slot: 'weapon',
        weaponType: mt,
        isMount: true,
      };
      if (!isEquippedRealItem(hero.mainHand)) {
        hero.mainHand = migrated;
      } else if (Array.isArray(hero.backpack)) {
        const emptyIdx = hero.backpack.findIndex((x) => !x);
        if (emptyIdx !== -1) hero.backpack[emptyIdx] = migrated;
      }
    }
    delete hero.mount;
  } else if ('mount' in hero) {
    delete hero.mount;
  }

  if (!hero.gloves || typeof hero.gloves !== 'object') {
    hero.gloves = { ...def.gloves };
  } else {
    const gt = GLOVES_TYPES.includes(hero.gloves.glovesType) ? hero.gloves.glovesType : null;
    hero.gloves = {
      ...hero.gloves,
      id: gt ? hero.gloves.id || `vis_gloves_${gt}` : null,
      glovesType: gt,
    };
  }

  return hero;
}

export function normalizeHeroProgressionAndStorage(hero) {
  if (!hero) return hero;
  if (!hero.bonusStats || typeof hero.bonusStats !== 'object') {
    hero.bonusStats = createEmptyBonusStats();
  } else {
    const empty = createEmptyBonusStats();
    for (const k of Object.keys(empty)) {
      hero.bonusStats[k] = Math.max(0, Math.floor(Number(hero.bonusStats[k] || 0)));
    }
  }
  // Единый пул очков развития: переносим старые statPoints из прошлых сохранений в perkPoints
  const legacyStatPts = Math.max(0, Math.floor(Number(hero.statPoints || 0)));
  const curPerkPts = Math.max(0, Math.floor(Number(hero.perkPoints || 0)));
  hero.perkPoints = curPerkPts + legacyStatPts;
  delete hero.statPoints;

  if (!Array.isArray(hero.belt)) {
    hero.belt = Array(BELT_SIZE).fill(null);
  } else {
    const next = Array(BELT_SIZE).fill(null);
    for (let i = 0; i < BELT_SIZE; i++) next[i] = hero.belt[i] || null;
    hero.belt = next;
  }

  if (!Array.isArray(hero.backpack)) {
    hero.backpack = Array(BACKPACK_SIZE).fill(null);
  } else {
    const next = Array(BACKPACK_SIZE).fill(null);
    for (let i = 0; i < BACKPACK_SIZE; i++) next[i] = hero.backpack[i] || null;
    hero.backpack = next;
  }

  if (!Array.isArray(hero.quickSpells)) {
    const unlocked = getHeroUnlockedSpells(hero).map((s) => s.id);
    const next = Array(QUICK_SPELL_SLOTS).fill(null);
    for (let i = 0; i < Math.min(QUICK_SPELL_SLOTS, unlocked.length); i++) next[i] = unlocked[i];
    hero.quickSpells = next;
  } else {
    const next = Array(QUICK_SPELL_SLOTS).fill(null);
    for (let i = 0; i < QUICK_SPELL_SLOTS; i++) {
      next[i] = typeof hero.quickSpells[i] === 'string' ? hero.quickSpells[i] : null;
    }
    hero.quickSpells = next;
  }

  // Гибридный 3D-режим отображения героя (по умолчанию выключен — 2D-спрайты)
  hero.use3DModel = Boolean(hero.use3DModel);

  return hero;
}

export function setHeroUse3DModel(hero, enabled) {
  if (!hero) return false;
  hero.use3DModel = Boolean(enabled);
  return hero.use3DModel;
}

export function setHeroVisualSlot(hero, slot, rawValue) {
  if (!hero) return false;
  normalizeHeroVisualEquipment(hero);
  const value = rawValue || null;

  if (slot === 'mainHand') {
    const wt = WEAPON_TYPES.includes(value) ? value : null;
    hero.mainHand = { id: wt ? `vis_${wt}` : null, weaponType: wt };
    if (isTwoHandedWeapon(wt)) {
      hero.offHand = { id: null, itemType: null };
    }
    return true;
  }

  if (slot === 'offHand') {
    if (isTwoHandedWeapon(hero.mainHand?.weaponType)) {
      hero.offHand = { id: null, itemType: null };
      return false;
    }
    const it = OFFHAND_TYPES.includes(value) ? value : null;
    hero.offHand = { id: it ? `vis_off_${it}` : null, itemType: it };
    return true;
  }

  if (slot === 'armor') {
    const at = normalizeArmorType(value, getDefaultVisualLoadout(hero.role).armor.armorType);
    hero.armor = { id: `vis_armor_${at}`, armorType: at };
    return true;
  }

  if (slot === 'helmet') {
    const ht = HELMET_TYPES.includes(value) ? value : null;
    hero.helmet = { id: ht ? `vis_helm_${ht}` : null, helmetType: ht };
    return true;
  }

  if (slot === 'boots') {
    const bt = BOOTS_TYPES.includes(value) ? value : null;
    hero.boots = { id: bt ? `vis_boots_${bt}` : null, bootsType: bt };
    return true;
  }

  if (slot === 'gloves') {
    const gt = GLOVES_TYPES.includes(value) ? value : null;
    hero.gloves = { id: gt ? `vis_gloves_${gt}` : null, glovesType: gt };
    return true;
  }

  return false;
}

export function getHeroVisualStatBonus(hero) {
  const bonus = {
    hp: 0, atk: 0, def: 0, ranged: 0, mag: 0, mp: 0, spd: 0, moveRange: 0,
    physDmg: 0, lifesteal: 0,
    flat_water: 0, flat_earth: 0, flat_air: 0, flat_fire: 0, flat_light: 0, flat_dark: 0,
    dmg_water: 0, dmg_earth: 0, dmg_air: 0, dmg_fire: 0, dmg_light: 0, dmg_dark: 0,
    res_water: 0, res_earth: 0, res_air: 0, res_fire: 0, res_light: 0, res_dark: 0,
  };
  if (!hero) return bonus;

  const applyBonus = (src, allowSpd) => {
    if (!src) return;
    for (const k of Object.keys(bonus)) {
      if (k === 'spd' && !allowSpd) continue;
      bonus[k] += Number(src[k] || 0);
    }
  };

  // Внешка персонажа чисто визуальна — статы дают ТОЛЬКО реальные предметы со свойствами stats.
  // Скорость в тактическом бою (spd) могут повышать ТОЛЬКО маунты (оружие-маунт).
  for (const slotKey of ['mainHand', 'offHand', 'armor', 'helmet', 'boots', 'gloves']) {
    const slotObj = hero[slotKey];
    if (slotObj && slotObj.name && slotObj.stats) applyBonus(slotObj.stats, isMountItem(slotObj));
  }

  return bonus;
}

const FLAT_ELEM_KEYS = ['water', 'earth', 'air', 'fire', 'light', 'dark'];

export function getHeroWeaponDamageProfile(heroOrUnit, useOffHand = false) {
  const fallbackDmg = 10;
  const item = useOffHand ? heroOrUnit?.offHand : heroOrUnit?.mainHand;
  const wt = useOffHand
    ? (item?.itemType || item?.weaponType || null)
    : (item?.weaponType || null);

  let physDmg = 0;
  const elemFlat = { water: 0, earth: 0, air: 0, fire: 0, light: 0, dark: 0 };
  let totalFlatElem = 0;
  let hasWeaponDamageStat = false;

  if (item?.stats) {
    if (Number(item.stats.physDmg || 0) > 0) {
      physDmg += Number(item.stats.physDmg);
      hasWeaponDamageStat = true;
    }
    for (const el of FLAT_ELEM_KEYS) {
      const val = Number(item.stats[`flat_${el}`] || 0);
      if (val > 0) {
        elemFlat[el] += val;
        totalFlatElem += val;
        hasWeaponDamageStat = true;
      }
    }
  }

  // Совместимость со стартовыми/старыми предметами без явного physDmg / flat_<el>
  if (!hasWeaponDamageStat) {
    if (isMagicWeapon(wt)) {
      const el = item?.weaponElement && FLAT_ELEM_KEYS.includes(item.weaponElement) ? item.weaponElement : 'light';
      elemFlat[el] = Math.round(fallbackDmg * (wt === 'staff' ? 1.55 : 1.0));
      totalFlatElem = elemFlat[el];
    } else if (isMountItem(item)) {
      const mt = MOUNT_TYPES.includes(wt) ? wt : item?.mountType || 'horse';
      const mult = mt === 'bear' ? 1.55 : mt === 'wolf' ? 1.45 : 1.4;
      physDmg = Math.round(fallbackDmg * mult);
    } else if (wt) {
      const mult = wt === 'bow' ? 1.5 : wt === 'axe' ? 1.08 : wt === 'dagger' ? 0.88 : 1.0;
      physDmg = Math.round(fallbackDmg * mult);
    } else {
      physDmg = 8;
    }
  }

  // Доп. стихийный плоский урон со второй руки (щит/фолиант) если не бьём именно второй рукой
  if (!useOffHand && heroOrUnit?.offHand?.stats && !hasDualWieldAttack(heroOrUnit)) {
    for (const el of FLAT_ELEM_KEYS) {
      const val = Number(heroOrUnit.offHand.stats[`flat_${el}`] || 0);
      if (val > 0) {
        elemFlat[el] += val;
        totalFlatElem += val;
      }
    }
  }

  let lifestealPct = Math.max(0, Math.floor(Number(heroOrUnit?.perks?.combatSkills?.vampirism || 0)));
  for (const slotKey of ['mainHand', 'offHand', 'armor', 'helmet', 'boots', 'gloves']) {
    const slotObj = heroOrUnit?.[slotKey];
    if (slotObj?.stats?.lifesteal) {
      lifestealPct += Number(slotObj.stats.lifesteal || 0);
    }
  }
  lifestealPct = Math.max(0, Math.min(80, Math.round(lifestealPct)));

  return {
    physDmg,
    elemFlat,
    totalFlatElem,
    lifestealPct,
    weaponElement: item?.weaponElement || FLAT_ELEM_KEYS.find((el) => elemFlat[el] > 0) || null,
    isMagicWeaponEquipped: isMagicWeapon(wt),
  };
}

export function hasDualWieldAttack(heroOrUnit) {
  const main = heroOrUnit?.mainHand?.weaponType;
  const off = heroOrUnit?.offHand?.itemType || heroOrUnit?.offHand?.weaponType;
  if (isTwoHandedWeapon(main)) return false;
  return isOneHandedWeapon(main) && isOneHandedWeapon(off);
}

export function getHeroWeaponAttackMode(hero) {
  const wt = hero?.mainHand?.weaponType;
  if (wt === 'bow') return 'ranged';
  return 'melee';
}

export function createEmptyCreatureReserve() {
  const res = {};
  for (const id of ALL_CREATURE_SPEC_IDS) res[id] = 0;
  return res;
}

export function createDefaultTournamentState() {
  return {
    registered: false,
    heroIds: [],
    power: 0,
    registeredAt: null,
  };
}

export function createDefaultRaidRegistrationState() {
  return {
    registered: false,
    heroIds: [],
    power: 0,
    registeredAt: null,
  };
}

export function migrateSaveState(save) {
  if (!save.creatureReserve || typeof save.creatureReserve !== 'object') {
    save.creatureReserve = createEmptyCreatureReserve();
  } else {
    for (const id of ALL_CREATURE_SPEC_IDS) {
      save.creatureReserve[id] = Math.max(0, Math.floor(Number(save.creatureReserve[id] || 0)));
    }
  }

  if (!save.tournament || typeof save.tournament !== 'object') {
    save.tournament = createDefaultTournamentState();
  } else {
    save.tournament = {
      registered: Boolean(save.tournament.registered),
      heroIds: Array.isArray(save.tournament.heroIds) ? save.tournament.heroIds : [],
      power: Math.max(0, Math.round(Number(save.tournament.power || 0))),
      registeredAt: save.tournament.registeredAt || null,
    };
  }

  if (!save.raidRegistration || typeof save.raidRegistration !== 'object') {
    save.raidRegistration = createDefaultRaidRegistrationState();
  } else {
    save.raidRegistration = {
      registered: Boolean(save.raidRegistration.registered),
      heroIds: Array.isArray(save.raidRegistration.heroIds) ? save.raidRegistration.heroIds : [],
      power: Math.max(0, Math.round(Number(save.raidRegistration.power || 0))),
      registeredAt: save.raidRegistration.registeredAt || null,
    };
  }

  if (!Array.isArray(save.shopStock)) {
    save.shopStock = [];
  }

  const convertLegacyItem = (item) => {
    if (!item || typeof item !== 'object') return item;
    let next = item;
    if (next.slot === 'mount') {
      const mt = MOUNT_TYPES.includes(next.mountType) ? next.mountType : 'horse';
      next = { ...next, slot: 'weapon', weaponType: mt, isMount: true };
    }
    if (next.stats && typeof next.stats === 'object') {
      const cleanedStats = { ...next.stats };
      let changed = false;
      const isMt = isMountItem(next);
      const wt = next.slot === 'weapon' ? next.weaponType : (next.slot === 'offhand' ? (next.itemType || next.weaponType) : null);
      if (!isMt && cleanedStats.spd) {
        delete cleanedStats.spd;
        changed = true;
      }
      if (isMt || wt === 'sword' || wt === 'axe' || wt === 'dagger') {
        if ('ranged' in cleanedStats) {
          delete cleanedStats.ranged;
          changed = true;
        }
      } else if (wt === 'bow') {
        if ('atk' in cleanedStats) {
          delete cleanedStats.atk;
          changed = true;
        }
      } else if (wt === 'staff' || wt === 'wand') {
        if ('ranged' in cleanedStats) {
          delete cleanedStats.ranged;
          changed = true;
        }
        if ('atk' in cleanedStats) {
          delete cleanedStats.atk;
          changed = true;
        }
      }
      if (changed) {
        next = { ...next, stats: cleanedStats };
      }
    }
    return next;
  };

  if (Array.isArray(save.inventory)) {
    save.inventory = save.inventory.map(convertLegacyItem);
  }
  if (Array.isArray(save.shopStock)) {
    save.shopStock = save.shopStock.map(convertLegacyItem);
  }

  if (Array.isArray(save.heroes)) {
    for (const h of save.heroes) {
      normalizeHeroPerks(h);
      normalizeHeroVisualEquipment(h);
      normalizeHeroProgressionAndStorage(h);
      if (Array.isArray(h.backpack)) {
        h.backpack = h.backpack.map(convertLegacyItem);
      }
      for (const slotKey of ['mainHand', 'offHand', 'armor', 'helmet', 'boots', 'gloves']) {
        if (h[slotKey] && h[slotKey].name && h[slotKey].stats) {
          h[slotKey] = convertLegacyItem(h[slotKey]);
        }
      }
    }
  }

  if (Array.isArray(save.activeHeroIds) && Array.isArray(save.heroes)) {
    save.activeHeroIds = save.activeHeroIds.filter((id) => {
      const h = save.heroes.find((x) => x.id === id);
      return h && !h.postedInCastle;
    });
  }

  if (!save.activeServants || typeof save.activeServants !== 'object') {
    save.activeServants = {};
  }
  clampActiveServants(save);
  syncTavernSquadSlotOrder(save);

  return save;
}

export function investHeroStat(hero, statKey) {
  if (!hero) return { ok: false, reason: 'Герой не найден.' };
  normalizeHeroProgressionAndStorage(hero);
  const spec = INVESTABLE_STATS.find((s) => s.id === statKey);
  if (!spec) return { ok: false, reason: 'Неизвестная характеристика.' };
  if ((hero.perkPoints || 0) <= 0) return { ok: false, reason: 'Нет свободных очков развития.' };

  hero.perkPoints -= 1;
  hero.bonusStats[statKey] = (hero.bonusStats[statKey] || 0) + 1;
  return { ok: true, stat: spec };
}

export function allocateHeroPerk(hero, branchId) {
  return investPerkPoint(hero, branchId);
}

export function updateHeroPerkOption(hero, branchId, field, value) {
  return setPerkOption(hero, branchId, field, value);
}

/**
 * Определяет, в какой из 6 слотов куклы героя попадает предмет.
 */
export function resolveDollSlotForItem(item, preferredSlotKey = null) {
  if (!item) return null;
  if (preferredSlotKey === 'offHand' && canEquipInOffHand(item)) return 'offHand';
  if (item.slot === 'weapon' || item.slot === 'mount') return 'mainHand';
  if (item.slot === 'offhand') return 'offHand';
  if (item.slot === 'armor') return 'armor';
  if (item.slot === 'helmet') return 'helmet';
  if (item.slot === 'boots') return 'boots';
  if (item.slot === 'gloves') return 'gloves';
  return null;
}

export function isEquippedRealItem(slotObj) {
  return Boolean(slotObj && slotObj.name && slotObj.stats);
}

export function storeItemInBackpackOrChest(save, hero, item) {
  if (!item) return 'none';
  normalizeHeroProgressionAndStorage(hero);
  const emptyIdx = hero.backpack.findIndex((x) => !x);
  if (emptyIdx !== -1) {
    hero.backpack[emptyIdx] = item;
    return 'backpack';
  }
  save.inventory.push(item);
  return 'chest';
}

export function equipItemOnDoll(save, hero, item, preferredSlotKey = null) {
  if (!hero || !item) return { ok: false, reason: 'Предмет не найден.' };
  normalizeHeroVisualEquipment(hero);
  normalizeHeroProgressionAndStorage(hero);

  if (item.slot === 'trinket') {
    return { ok: false, reason: 'Брелки и артефакты удалены из игры — этот предмет можно продать в сундуке.' };
  }

  let slotKey = resolveDollSlotForItem(item, preferredSlotKey);
  if (!slotKey) return { ok: false, reason: 'Этот предмет нельзя надеть в слот экипировки.' };

  // Удобство двойного хвата: клик по мечу/кинжалу кладёт его во вторую руку,
  // если в правой руке уже есть одноручное оружие, а левая свободна.
  if (
    !preferredSlotKey &&
    slotKey === 'mainHand' &&
    canEquipInOffHand(item) &&
    isEquippedRealItem(hero.mainHand) &&
    !isTwoHandedWeapon(hero.mainHand?.weaponType) &&
    isOneHandedWeapon(hero.mainHand?.weaponType) &&
    !isEquippedRealItem(hero.offHand)
  ) {
    slotKey = 'offHand';
  }

  if (slotKey === 'offHand' && isTwoHandedWeapon(hero.mainHand?.weaponType)) {
    return { ok: false, reason: 'Вторая рука занята двуручным оружием.' };
  }

  const prev = hero[slotKey];
  if (isEquippedRealItem(prev)) {
    storeItemInBackpackOrChest(save, hero, prev);
  }

  if (slotKey === 'mainHand') {
    const isMt = isMountItem(item);
    const wt = isMt ? (MOUNT_TYPES.includes(item.weaponType) ? item.weaponType : item.mountType || 'horse') : (item.weaponType || 'sword');
    hero.mainHand = { ...item, slot: 'weapon', weaponType: wt, ...(isMt ? { isMount: true } : {}) };
    if (isTwoHandedWeapon(wt) && isEquippedRealItem(hero.offHand)) {
      storeItemInBackpackOrChest(save, hero, hero.offHand);
      hero.offHand = { id: null, itemType: null };
    } else if (isTwoHandedWeapon(wt)) {
      hero.offHand = { id: null, itemType: null };
    }
  } else if (slotKey === 'offHand') {
    const it = item.itemType || item.weaponType || 'shield';
    hero.offHand = { ...item, itemType: it };
  } else if (slotKey === 'armor') {
    const at = normalizeArmorType(item.armorType, 'heavy');
    hero.armor = { ...item, armorType: at };
  } else if (slotKey === 'helmet') {
    hero.helmet = { ...item, helmetType: item.helmetType || 'knight_helm' };
  } else if (slotKey === 'boots') {
    hero.boots = { ...item, bootsType: item.bootsType || 'leather_boots' };
  } else if (slotKey === 'gloves') {
    hero.gloves = { ...item, glovesType: item.glovesType || 'leather_gloves' };
  }

  return { ok: true, slotKey };
}

export function unequipDollSlot(save, hero, slotKey) {
  if (!hero) return { ok: false, reason: 'Герой не найден.' };
  normalizeHeroVisualEquipment(hero);
  normalizeHeroProgressionAndStorage(hero);

  const emptyResult = {
    mainHand: { id: null, weaponType: null },
    offHand: { id: null, itemType: null },
    armor: { id: null, armorType: getDefaultVisualLoadout().armor.armorType },
    helmet: { id: null, helmetType: null },
    boots: { id: null, bootsType: null },
    gloves: { id: null, glovesType: null },
  };
  if (!(slotKey in emptyResult)) return { ok: false, reason: 'Неизвестный слот.' };

  const current = hero[slotKey];
  const hasAny =
    isEquippedRealItem(current) ||
    current?.weaponType ||
    current?.itemType ||
    current?.helmetType ||
    current?.bootsType ||
    current?.glovesType;
  if (!hasAny) return { ok: false, reason: 'Слот уже пуст.' };

  let placed = null;
  if (isEquippedRealItem(current)) {
    placed = storeItemInBackpackOrChest(save, hero, current);
  }
  hero[slotKey] = emptyResult[slotKey];
  return { ok: true, placed, hadRealItem: isEquippedRealItem(current) };
}

export function placeConsumableInBelt(hero, item) {
  if (!hero || !item || item.slot !== 'consumable') {
    return { ok: false, reason: 'На пояс можно помещать только расходники.' };
  }
  normalizeHeroProgressionAndStorage(hero);
  const idx = hero.belt.findIndex((x) => !x);
  if (idx === -1) return { ok: false, reason: 'Пояс расходников (6/6) заполнен.' };
  hero.belt[idx] = item;
  return { ok: true, beltIndex: idx };
}

export function getHeroSpecSlots(heroes) {
  const bonus = {};
  const unlockedBy = {};
  let totalBonusSlots = 0;
  for (const h of heroes || []) {
    normalizeHeroPerks(h);
    const specs = h.perks.creatureSpecs || {};
    let hadAny = false;
    for (const [unitTypeId, rawRank] of Object.entries(specs)) {
      const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
      if (rank > 0 && CREATURE_SPEC_CATALOG[unitTypeId]) {
        hadAny = true;
        bonus[unitTypeId] = (bonus[unitTypeId] || 0) + rank;
        totalBonusSlots += rank;
        if (!unlockedBy[unitTypeId]) unlockedBy[unitTypeId] = [];
        unlockedBy[unitTypeId].push({ heroId: h.id, name: h.name, rank });
      }
    }
    if (!hadAny && h.perks.creatureSpec?.rank > 0 && h.perks.creatureSpec.unitTypeId) {
      const uid = h.perks.creatureSpec.unitTypeId;
      if (CREATURE_SPEC_CATALOG[uid]) {
        const rank = h.perks.creatureSpec.rank;
        bonus[uid] = (bonus[uid] || 0) + rank;
        totalBonusSlots += rank;
        if (!unlockedBy[uid]) unlockedBy[uid] = [];
        unlockedBy[uid].push({ heroId: h.id, name: h.name, rank });
      }
    }
  }
  return { byType: bonus, unlockedBy, totalBonusSlots };
}

export function buyReserveCreature(save, unitTypeId, count = 1) {
  const tpl = getCreatureTemplate(unitTypeId);
  if (!tpl) return { ok: false, reason: 'Неизвестный вид существа.' };
  const specs = getHeroSpecSlots(save.heroes);
  if (!specs.byType[unitTypeId] || specs.byType[unitTypeId] <= 0) {
    return { ok: false, reason: 'Нужен герой с перком «Специализация по существам» для этого вида.' };
  }
  const unitPrice = Math.round(tpl.cost * 1.15);
  const reqCount = Math.max(1, Math.floor(Number(count || 1)));
  const maxAffordable = Math.floor((save.metaGold || 0) / unitPrice);
  if (maxAffordable <= 0) {
    return { ok: false, reason: `Недостаточно золота (нужно ${unitPrice}).` };
  }
  const qty = Math.min(reqCount, maxAffordable);
  const totalPrice = qty * unitPrice;
  save.metaGold -= totalPrice;
  if (!save.creatureReserve) save.creatureReserve = createEmptyCreatureReserve();
  save.creatureReserve[unitTypeId] = (save.creatureReserve[unitTypeId] || 0) + qty;
  return { ok: true, unitTypeId, price: totalPrice, unitPrice, count: qty, name: tpl.name };
}

export function resolveStartingSpecUnits(heroes, reserve, consume = false, maxUnits = Infinity) {
  const slots = getHeroSpecSlots(heroes);
  const units = [];
  const res = reserve || {};
  const rankByType = {};
  const limit = Math.max(0, maxUnits);

  for (const h of heroes || []) {
    normalizeHeroPerks(h);
    for (const [uid, rawRank] of Object.entries(h.perks?.creatureSpecs || {})) {
      const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
      if (rank > 0 && CREATURE_SPEC_CATALOG[uid]) {
        rankByType[uid] = Math.max(rankByType[uid] || 0, rank);
      }
    }
  }

  for (const [typeId, maxCount] of Object.entries(slots.byType)) {
    const remaining = limit - units.length;
    if (remaining <= 0) break;
    const avail = Math.max(0, Math.floor(Number(res[typeId] || 0)));
    const take = Math.min(avail, maxCount, remaining);
    for (let i = 0; i < take; i++) {
      units.push({
        typeId,
        specRank: rankByType[typeId] || 1,
        fromReserve: true,
      });
    }
    if (consume && take > 0) {
      res[typeId] = avail - take;
    }
  }

  return units;
}

/**
 * Возвращает суммарное число занятых ячеек активного отряда (герои + стеки существ).
 */
export function getActiveSquadSlotCount(save) {
  if (!save) return 0;
  const heroCount = (save.activeHeroIds || []).length;
  const servantStacks = Object.values(save.activeServants || {}).filter((n) => Number(n || 0) > 0).length;
  return heroCount + servantStacks;
}

/**
 * Приводит выбранных в отряд существ к доступному резерву, сумме специализаций героев отряда
 * и общему лимиту 7 ячеек отряда (герои + стеки существ).
 */
export function clampActiveServants(save) {
  if (!save) return {};
  if (!save.activeServants || typeof save.activeServants !== 'object') {
    save.activeServants = {};
  }
  const activeHeroes = (save.heroes || []).filter((h) => (save.activeHeroIds || []).includes(h.id));
  const specCap = getHeroSpecSlots(activeHeroes).byType;
  const reserve = save.creatureReserve || {};
  const maxServantStacks = Math.max(0, MAX_ACTIVE_SQUAD - activeHeroes.length);
  const cleaned = {};
  let stackCount = 0;
  for (const id of ALL_CREATURE_SPEC_IDS) {
    if (stackCount >= maxServantStacks) break;
    const want = Math.max(0, Math.floor(Number(save.activeServants[id] || 0)));
    const owned = Math.max(0, Math.floor(Number(reserve[id] || 0)));
    const cap = Math.max(0, Math.floor(Number(specCap[id] || 0)));
    const finalCount = Math.min(want, owned, cap);
    if (finalCount > 0) {
      cleaned[id] = finalCount;
      stackCount += 1;
    }
  }
  save.activeServants = cleaned;
  syncTavernSquadSlotOrder(save);
  return cleaned;
}

/**
 * Синхронизирует save.squadSlotOrder (до MAX_ACTIVE_SQUAD ячеек) с текущими activeHeroIds и activeServants.
 * Формат токенов: 'hero:<heroId>' и 'support:<typeId>'.
 */
export function syncTavernSquadSlotOrder(save) {
  if (!save) return Array(MAX_ACTIVE_SQUAD).fill(null);
  const heroIds = (save.activeHeroIds || []).filter((id) => (save.heroes || []).some((h) => h.id === id));
  const servantTypeIds = Object.entries(save.activeServants || {})
    .filter(([, cnt]) => Number(cnt || 0) > 0)
    .map(([typeId]) => typeId);

  const validKeys = new Set();
  for (const id of heroIds) validKeys.add(`hero:${id}`);
  for (const tid of servantTypeIds) validKeys.add(`support:${tid}`);

  const next = Array(MAX_ACTIVE_SQUAD).fill(null);
  const placed = new Set();

  if (Array.isArray(save.squadSlotOrder)) {
    for (let i = 0; i < MAX_ACTIVE_SQUAD; i++) {
      const k = save.squadSlotOrder[i];
      if (typeof k === 'string' && validKeys.has(k) && !placed.has(k)) {
        next[i] = k;
        placed.add(k);
      }
    }
  }

  const placeInFirstFree = (k) => {
    if (placed.has(k)) return;
    const freeIdx = next.findIndex((v) => v === null);
    if (freeIdx !== -1) {
      next[freeIdx] = k;
      placed.add(k);
    }
  };

  for (const id of heroIds) placeInFirstFree(`hero:${id}`);
  for (const tid of servantTypeIds) placeInFirstFree(`support:${tid}`);

  save.squadSlotOrder = next;
  return next;
}

/**
 * Меняет местами две ячейки в отряде таверны (поддерживает перестановку с пустой ячейкой).
 */
export function moveTavernSquadSlot(save, fromIdx, toIdx) {
  if (!save) return { ok: false, reason: 'Сохранение не найдено.' };
  const f = Number(fromIdx);
  const t = Number(toIdx);
  if (!Number.isInteger(f) || !Number.isInteger(t) || f < 0 || t < 0 || f >= MAX_ACTIVE_SQUAD || t >= MAX_ACTIVE_SQUAD) {
    return { ok: false, reason: 'Неверный номер ячейки.' };
  }
  if (f === t) return { ok: true, swapped: false };
  const order = syncTavernSquadSlotOrder(save);
  if (!order[f]) return { ok: false, reason: 'Ячейка пуста.' };

  const tmp = order[t];
  order[t] = order[f];
  order[f] = tmp;

  // Синхронизируем порядок activeHeroIds с новым порядком слотов
  const nextHeroIds = [];
  for (const k of order) {
    if (typeof k === 'string' && k.startsWith('hero:')) {
      const hid = k.slice(5);
      if (!nextHeroIds.includes(hid)) nextHeroIds.push(hid);
    }
  }
  for (const hid of save.activeHeroIds || []) {
    if (!nextHeroIds.includes(hid)) nextHeroIds.push(hid);
  }
  save.activeHeroIds = nextHeroIds;
  save.squadSlotOrder = order;
  return { ok: true, swapped: true };
}

/**
 * Формирует отряд существ в формате стеков HoMM3 (по 1 стеку на каждый выбранный вид)
 * на основе суммы специализаций героев активного отряда.
 */
export function resolveSelectedServantStacks(activeHeroes, reserve, activeServants) {
  const slots = getHeroSpecSlots(activeHeroes);
  const rankByType = {};
  for (const h of activeHeroes || []) {
    normalizeHeroPerks(h);
    for (const [uid, rawRank] of Object.entries(h.perks?.creatureSpecs || {})) {
      const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
      if (rank > 0 && CREATURE_SPEC_CATALOG[uid]) {
        rankByType[uid] = Math.max(rankByType[uid] || 0, rank);
      }
    }
  }
  const maxServantStacks = Math.max(0, MAX_ACTIVE_SQUAD - (activeHeroes || []).length);
  const stacks = [];
  for (const typeId of ALL_CREATURE_SPEC_IDS) {
    if (stacks.length >= maxServantStacks) break;
    const cap = Math.max(0, Math.floor(Number(slots.byType[typeId] || 0)));
    const owned = Math.max(0, Math.floor(Number(reserve?.[typeId] || 0)));
    const chosen = Math.max(0, Math.floor(Number(activeServants?.[typeId] || 0)));
    const count = Math.min(chosen, owned, cap);
    if (count > 0) {
      stacks.push({
        typeId,
        count,
        specRank: rankByType[typeId] || 1,
        fromReserve: true,
      });
    }
  }
  return stacks;
}

/**
 * Синхронизирует итоги по существам вылазки с резервом таверны:
 * - Погибшие стартовые существа специализации не возрождаются в таверне (вычитаются из резерва).
 * - Существа, которых не было при старте (или нанятые/возрождённые в вылазке) и которые
 *   остались в отряде любого героя (или в гарнизоне захваченного замка), попадают в таверну.
 * При opts.lossesOnly = true (отступление) фиксируются только потери стартовых существ.
 */
export function syncExpeditionCreaturesToReserve(save, expedition, opts = {}) {
  const empty = { changed: false, deltas: {}, lost: {}, gained: {} };
  if (!save || !expedition) return empty;
  if (expedition.hotseat || expedition.mode === 'hotseat_raid') return empty;
  if (expedition._creaturesSyncedToReserve) return empty;

  if (!save.creatureReserve || typeof save.creatureReserve !== 'object') {
    save.creatureReserve = createEmptyCreatureReserve();
  }

  const takenAtStart =
    expedition.startingSupportCounts && typeof expedition.startingSupportCounts === 'object'
      ? expedition.startingSupportCounts
      : {};

  const endCounts = {};
  const addSupportList = (list) => {
    if (!Array.isArray(list)) return;
    for (const sup of list) {
      if (!sup || !sup.typeId || !CREATURE_SPEC_CATALOG[sup.typeId]) continue;
      const cnt = Math.max(0, Math.floor(Number(sup.count || 0)));
      if (cnt > 0) {
        endCounts[sup.typeId] = (endCounts[sup.typeId] || 0) + cnt;
      }
    }
  };

  if (Array.isArray(expedition.squads) && expedition.squads.length > 0) {
    for (const sq of expedition.squads) {
      if (!sq || (sq.owner || 'p1') !== 'p1') continue;
      addSupportList(sq.supportUnits);
    }
  } else {
    addSupportList(expedition.supportUnits);
  }

  if (Array.isArray(expedition.tiles)) {
    for (const row of expedition.tiles) {
      if (!Array.isArray(row)) continue;
      for (const t of row) {
        const obj = t?.object;
        if (obj && obj.type === OBJECT_TYPES.CASTLE && obj.captured) {
          addSupportList(obj.garrisonSupports);
        }
      }
    }
  }

  const typeIds = new Set([...Object.keys(takenAtStart), ...Object.keys(endCounts)]);
  const deltas = {};
  const lost = {};
  const gained = {};
  let changed = false;
  const lossesOnly = Boolean(opts.lossesOnly);

  for (const typeId of typeIds) {
    if (!CREATURE_SPEC_CATALOG[typeId]) continue;
    const startTaken = Math.max(0, Math.floor(Number(takenAtStart[typeId] || 0)));
    const endCount = Math.max(0, Math.floor(Number(endCounts[typeId] || 0)));
    const delta = endCount - startTaken;
    if (delta === 0) continue;
    if (lossesOnly && delta > 0) continue;

    const prevOwned = Math.max(0, Math.floor(Number(save.creatureReserve[typeId] || 0)));
    const nextOwned = Math.max(0, prevOwned + delta);
    const applied = nextOwned - prevOwned;
    if (applied === 0) continue;

    save.creatureReserve[typeId] = nextOwned;
    deltas[typeId] = applied;
    if (applied < 0) lost[typeId] = -applied;
    else gained[typeId] = applied;
    changed = true;
  }

  expedition._creaturesSyncedToReserve = true;
  clampActiveServants(save);
  return { changed, deltas, lost, gained };
}

/**
 * Возвращает список ролей (внешних образов), которые реально доступны
 * для текущего оружия героя (соответствует resolveHeroWeaponSpriteKey в sprites.js).
 */
export function getAvailableAppearanceRolesForHero(hero) {
  const wt = hero?.mainHand?.weaponType || '';
  const curRole =
    hero?.role === 'healer' || hero?.role === 'archer' || hero?.role === 'buffer'
      ? hero.role
      : 'warrior';
  if (wt === 'staff' || wt === 'wand') return ['healer', 'buffer'];
  if (wt === 'sword') return ['warrior'];
  if (wt === 'bow') return ['archer'];
  if (wt === 'axe' || wt === 'dagger' || wt === 'horse' || wt === 'wolf' || wt === 'bear') {
    return [curRole];
  }
  return ['warrior', 'healer', 'archer', 'buffer'];
}

