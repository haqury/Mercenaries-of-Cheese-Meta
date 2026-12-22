import {
  ALL_SUPPORT_TYPE_IDS,
  BACKPACK_SIZE,
  BELT_SIZE,
  INVESTABLE_STATS,
  MAX_ACTIVE_SQUAD,
  SUPPORT_UNIT_TYPES,
} from './logic/constants.js';
import {
  getHeroUnlockedSpells,
  investPerkPoint,
  normalizeHeroPerks,
  setPerkOption,
} from './perks.js';

export const QUICK_SPELL_SLOTS = 6;

export const WEAPON_TYPES = ['sword', 'axe', 'dagger', 'bow', 'staff'];
export const OFFHAND_TYPES = ['shield', 'sword', 'axe', 'dagger', 'tome'];
export const ARMOR_TYPES = ['heavy', 'light', 'robe'];
export const HELMET_TYPES = ['knight_helm', 'ranger_hood', 'mage_circlet', 'iron_helm'];
export const BOOTS_TYPES = ['leather_boots', 'scout_boots', 'plate_greaves', 'wind_boots'];
export const MOUNT_TYPES = ['horse', 'wolf', 'bear'];

export const WEAPON_LABELS = {
  sword: 'Меч',
  axe: 'Топор',
  dagger: 'Кинжал',
  bow: 'Лук',
  staff: 'Посох',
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

export const MOUNT_LABELS = {
  horse: 'Конь',
  wolf: 'Волк',
  bear: 'Медведь',
};

export const ARMOR_STAT_BONUSES = {
  heavy: { hp: 24, atk: 0, def: 6, ranged: 0, mag: 0, mp: 0, spd: 0 },
  light: { hp: 10, atk: 2, def: 3, ranged: 2, mag: 0, mp: 0, spd: 1 },
  robe: { hp: 4, atk: 0, def: 1, ranged: 0, mag: 5, mp: 14, spd: 0 },
};

export const HELMET_STAT_BONUSES = {
  knight_helm: { hp: 10, atk: 0, def: 4, ranged: 0, mag: 0, mp: 0, spd: 0 },
  ranger_hood: { hp: 4, atk: 1, def: 1, ranged: 3, mag: 0, mp: 0, spd: 1 },
  mage_circlet: { hp: 2, atk: 0, def: 1, ranged: 0, mag: 4, mp: 12, spd: 0 },
  iron_helm: { hp: 8, atk: 2, def: 3, ranged: 0, mag: 0, mp: 0, spd: 0 },
};

export const BOOTS_STAT_BONUSES = {
  leather_boots: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 0, mp: 0, spd: 1, moveRange: 0 },
  scout_boots: { hp: 0, atk: 0, def: 1, ranged: 1, mag: 0, mp: 0, spd: 2, moveRange: 1 },
  plate_greaves: { hp: 8, atk: 0, def: 3, ranged: 0, mag: 0, mp: 0, spd: 0, moveRange: 0 },
  wind_boots: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 1, mp: 6, spd: 3, moveRange: 1 },
};

export const MOUNT_STAT_BONUSES = {
  horse: { hp: 0, atk: 0, def: 1, ranged: 0, mag: 0, mp: 0, spd: 3, moveRange: 2 },
  wolf: { hp: 0, atk: 2, def: 0, ranged: 0, mag: 0, mp: 0, spd: 4, moveRange: 2 },
  bear: { hp: 22, atk: 1, def: 3, ranged: 0, mag: 0, mp: 0, spd: 1, moveRange: 1 },
};

export function createEmptyBonusStats() {
  return { hp: 0, atk: 0, def: 0, ranged: 0, mag: 0, mp: 0 };
}

export function isTwoHandedWeapon(weaponType) {
  return weaponType === 'bow' || weaponType === 'staff';
}

export function isOneHandedWeapon(itemType) {
  return itemType === 'sword' || itemType === 'axe' || itemType === 'dagger';
}

export function normalizeArmorType(raw, fallback = 'heavy') {
  if (ARMOR_TYPES.includes(raw)) return raw;
  if (raw === 'plate') return 'heavy';
  if (raw === 'leather') return 'light';
  if (raw === 'cleric_robe' || raw === 'mage_robe') return 'robe';
  return fallback;
}

export function getDefaultVisualLoadout(role) {
  if (role === 'archer') {
    return {
      mainHand: { id: 'default_bow', weaponType: 'bow' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_light', armorType: 'light' },
      helmet: { id: 'default_ranger_hood', helmetType: 'ranger_hood' },
      boots: { id: 'default_scout_boots', bootsType: 'scout_boots' },
      mount: { id: null, mountType: null },
    };
  }
  if (role === 'healer') {
    return {
      mainHand: { id: 'default_staff', weaponType: 'staff' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_robe', armorType: 'robe' },
      helmet: { id: 'default_ranger_hood', helmetType: 'ranger_hood' },
      boots: { id: 'default_leather_boots', bootsType: 'leather_boots' },
      mount: { id: null, mountType: null },
    };
  }
  if (role === 'buffer') {
    return {
      mainHand: { id: 'default_staff', weaponType: 'staff' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_robe', armorType: 'robe' },
      helmet: { id: 'default_mage_circlet', helmetType: 'mage_circlet' },
      boots: { id: 'default_leather_boots', bootsType: 'leather_boots' },
      mount: { id: null, mountType: null },
    };
  }
  return {
    mainHand: { id: 'default_sword', weaponType: 'sword' },
    offHand: { id: 'default_shield', itemType: 'shield' },
    armor: { id: 'default_heavy', armorType: 'heavy' },
    helmet: { id: 'default_knight_helm', helmetType: 'knight_helm' },
    boots: { id: 'default_plate_greaves', bootsType: 'plate_greaves' },
    mount: { id: null, mountType: null },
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
    const it = OFFHAND_TYPES.includes(hero.offHand.itemType) ? hero.offHand.itemType : null;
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

  if (!hero.mount || typeof hero.mount !== 'object') {
    hero.mount = { ...def.mount };
  } else {
    const mt = MOUNT_TYPES.includes(hero.mount.mountType) ? hero.mount.mountType : null;
    hero.mount = {
      ...hero.mount,
      id: mt ? hero.mount.id || `vis_mount_${mt}` : null,
      mountType: mt,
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
  hero.statPoints = Math.max(0, Math.floor(Number(hero.statPoints || 0)));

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

  return hero;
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

  if (slot === 'mount') {
    const mt = MOUNT_TYPES.includes(value) ? value : null;
    hero.mount = { id: mt ? `vis_mount_${mt}` : null, mountType: mt };
    return true;
  }

  return false;
}

export function getHeroVisualStatBonus(hero) {
  const bonus = { hp: 0, atk: 0, def: 0, ranged: 0, mag: 0, mp: 0, spd: 0, healBonus: 0, moveRange: 0 };
  if (!hero) return bonus;

  const applyBonus = (src) => {
    if (!src) return;
    for (const k of Object.keys(bonus)) bonus[k] += Number(src[k] || 0);
  };

  const armorType = normalizeArmorType(
    hero.armor?.armorType,
    getDefaultVisualLoadout(hero.role).armor.armorType
  );
  applyBonus(ARMOR_STAT_BONUSES[armorType]);
  if (hero.helmet?.helmetType) applyBonus(HELMET_STAT_BONUSES[hero.helmet.helmetType]);
  if (hero.boots?.bootsType) applyBonus(BOOTS_STAT_BONUSES[hero.boots.bootsType]);
  if (hero.mount?.mountType) applyBonus(MOUNT_STAT_BONUSES[hero.mount.mountType]);

  // Также суммируем статы реальных предметов, надетых в 6 слотов куклы героя
  for (const slotKey of ['mainHand', 'offHand', 'armor', 'helmet', 'boots', 'mount']) {
    const slotObj = hero[slotKey];
    if (slotObj && slotObj.stats) applyBonus(slotObj.stats);
  }

  return bonus;
}

export function hasDualWieldAttack(heroOrUnit) {
  const main = heroOrUnit?.mainHand?.weaponType;
  const off = heroOrUnit?.offHand?.itemType;
  if (main === 'bow' || main === 'staff') return false;
  return (isOneHandedWeapon(main) || !main) && isOneHandedWeapon(off);
}

export function getHeroWeaponAttackMode(hero) {
  const wt = hero?.mainHand?.weaponType;
  if (wt === 'bow') return 'ranged';
  if (wt === 'staff') return 'magic';
  return 'melee';
}

export function createEmptyCreatureReserve() {
  const res = {};
  for (const id of ALL_SUPPORT_TYPE_IDS) res[id] = 0;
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

export function migrateSaveState(save) {
  if (!save.creatureReserve || typeof save.creatureReserve !== 'object') {
    save.creatureReserve = createEmptyCreatureReserve();
  } else {
    for (const id of ALL_SUPPORT_TYPE_IDS) {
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

  if (!Array.isArray(save.shopStock)) {
    save.shopStock = [];
  }

  if (Array.isArray(save.heroes)) {
    for (const h of save.heroes) {
      normalizeHeroPerks(h);
      normalizeHeroVisualEquipment(h);
      normalizeHeroProgressionAndStorage(h);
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

  return save;
}

export function investHeroStat(hero, statKey) {
  if (!hero) return { ok: false, reason: 'Герой не найден.' };
  normalizeHeroProgressionAndStorage(hero);
  const spec = INVESTABLE_STATS.find((s) => s.id === statKey);
  if (!spec) return { ok: false, reason: 'Неизвестная характеристика.' };
  if ((hero.statPoints || 0) <= 0) return { ok: false, reason: 'Нет свободных очков характеристик.' };

  hero.statPoints -= 1;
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
export function resolveDollSlotForItem(item) {
  if (!item) return null;
  if (item.slot === 'weapon') return 'mainHand';
  if (item.slot === 'offhand') return 'offHand';
  if (item.slot === 'armor') return 'armor';
  if (item.slot === 'helmet') return 'helmet';
  if (item.slot === 'boots') return 'boots';
  if (item.slot === 'mount') return 'mount';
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

export function equipItemOnDoll(save, hero, item) {
  if (!hero || !item) return { ok: false, reason: 'Предмет не найден.' };
  normalizeHeroVisualEquipment(hero);
  normalizeHeroProgressionAndStorage(hero);

  // Legacy trinket support
  if (item.slot === 'trinket') {
    const prev = hero.equipment?.trinket || null;
    if (!hero.equipment) hero.equipment = { weapon: null, armor: null, trinket: null };
    hero.equipment.trinket = item;
    if (prev) storeItemInBackpackOrChest(save, hero, prev);
    return { ok: true, slotKey: 'trinket' };
  }

  const slotKey = resolveDollSlotForItem(item);
  if (!slotKey) return { ok: false, reason: 'Этот предмет нельзя надеть в слот экипировки.' };

  if (slotKey === 'offHand' && isTwoHandedWeapon(hero.mainHand?.weaponType)) {
    return { ok: false, reason: 'Вторая рука занята двуручным оружием.' };
  }

  const prev = hero[slotKey];
  if (isEquippedRealItem(prev)) {
    storeItemInBackpackOrChest(save, hero, prev);
  }

  if (slotKey === 'mainHand') {
    const wt = item.weaponType || 'sword';
    hero.mainHand = { ...item, weaponType: wt };
    if (isTwoHandedWeapon(wt) && isEquippedRealItem(hero.offHand)) {
      storeItemInBackpackOrChest(save, hero, hero.offHand);
      hero.offHand = { id: null, itemType: null };
    } else if (isTwoHandedWeapon(wt)) {
      hero.offHand = { id: null, itemType: null };
    }
  } else if (slotKey === 'offHand') {
    const it = item.itemType || 'shield';
    hero.offHand = { ...item, itemType: it };
  } else if (slotKey === 'armor') {
    const at = normalizeArmorType(item.armorType, 'heavy');
    hero.armor = { ...item, armorType: at };
  } else if (slotKey === 'helmet') {
    hero.helmet = { ...item, helmetType: item.helmetType || 'knight_helm' };
  } else if (slotKey === 'boots') {
    hero.boots = { ...item, bootsType: item.bootsType || 'leather_boots' };
  } else if (slotKey === 'mount') {
    hero.mount = { ...item, mountType: item.mountType || 'horse' };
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
    armor: { id: null, armorType: getDefaultVisualLoadout(hero.role).armor.armorType },
    helmet: { id: null, helmetType: null },
    boots: { id: null, bootsType: null },
    mount: { id: null, mountType: null },
  };
  if (!(slotKey in emptyResult)) return { ok: false, reason: 'Неизвестный слот.' };

  const current = hero[slotKey];
  const hasAny =
    isEquippedRealItem(current) ||
    current?.weaponType ||
    current?.itemType ||
    current?.helmetType ||
    current?.bootsType ||
    current?.mountType;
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
      if (rank > 0 && SUPPORT_UNIT_TYPES[unitTypeId]) {
        hadAny = true;
        bonus[unitTypeId] = (bonus[unitTypeId] || 0) + rank;
        totalBonusSlots += rank;
        if (!unlockedBy[unitTypeId]) unlockedBy[unitTypeId] = [];
        unlockedBy[unitTypeId].push({ heroId: h.id, name: h.name, rank });
      }
    }
    if (!hadAny && h.perks.creatureSpec?.rank > 0 && h.perks.creatureSpec.unitTypeId) {
      const uid = h.perks.creatureSpec.unitTypeId;
      const rank = h.perks.creatureSpec.rank;
      bonus[uid] = (bonus[uid] || 0) + rank;
      totalBonusSlots += rank;
      if (!unlockedBy[uid]) unlockedBy[uid] = [];
      unlockedBy[uid].push({ heroId: h.id, name: h.name, rank });
    }
  }
  return { byType: bonus, unlockedBy, totalBonusSlots };
}

export function buyReserveCreature(save, unitTypeId) {
  const tpl = SUPPORT_UNIT_TYPES[unitTypeId];
  if (!tpl) return { ok: false, reason: 'Неизвестный тип существа.' };
  const specs = getHeroSpecSlots(save.heroes);
  if (!specs.byType[unitTypeId] || specs.byType[unitTypeId] <= 0) {
    return { ok: false, reason: 'Нужен герой с перком «Специализация по существам» для этого вида.' };
  }
  const price = Math.round(tpl.cost * 1.15);
  if (save.metaGold < price) {
    return { ok: false, reason: `Недостаточно золота (нужно ${price}).` };
  }
  save.metaGold -= price;
  if (!save.creatureReserve) save.creatureReserve = createEmptyCreatureReserve();
  save.creatureReserve[unitTypeId] = (save.creatureReserve[unitTypeId] || 0) + 1;
  return { ok: true, unitTypeId, price, name: tpl.name };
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
      if (rank > 0 && SUPPORT_UNIT_TYPES[uid]) {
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
 * Возвращает суммарное число занятых ячеек активного отряда (герои + стеки слуг).
 */
export function getActiveSquadSlotCount(save) {
  if (!save) return 0;
  const heroCount = (save.activeHeroIds || []).length;
  const servantStacks = Object.values(save.activeServants || {}).filter((n) => Number(n || 0) > 0).length;
  return heroCount + servantStacks;
}

/**
 * Приводит выбранных в отряд слуг к доступному резерву, сумме специализаций героев отряда
 * и общему лимиту 7 ячеек отряда (герои + стеки слуг).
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
  for (const id of ALL_SUPPORT_TYPE_IDS) {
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
  return cleaned;
}

/**
 * Формирует отряд слуг в формате стеков HoMM3 (по 1 стеку на каждый выбранный вид)
 * на основе суммы специализаций героев активного отряда.
 */
export function resolveSelectedServantStacks(activeHeroes, reserve, activeServants) {
  const slots = getHeroSpecSlots(activeHeroes);
  const rankByType = {};
  for (const h of activeHeroes || []) {
    normalizeHeroPerks(h);
    for (const [uid, rawRank] of Object.entries(h.perks?.creatureSpecs || {})) {
      const rank = Math.max(0, Math.floor(Number(rawRank || 0)));
      if (rank > 0 && SUPPORT_UNIT_TYPES[uid]) {
        rankByType[uid] = Math.max(rankByType[uid] || 0, rank);
      }
    }
  }
  const maxServantStacks = Math.max(0, MAX_ACTIVE_SQUAD - (activeHeroes || []).length);
  const stacks = [];
  for (const typeId of ALL_SUPPORT_TYPE_IDS) {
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
