import { SUPPORT_TYPE_IDS } from './logic/constants.js';
import {
  investPerkPoint,
  normalizeHeroPerks,
  setPerkOption,
} from './perks.js';

export const WEAPON_TYPES = ['sword', 'axe', 'dagger', 'bow', 'staff'];
export const OFFHAND_TYPES = ['shield', 'sword', 'axe', 'dagger', 'tome'];
export const ARMOR_TYPES = ['plate', 'leather', 'cleric_robe', 'mage_robe'];
export const HELMET_TYPES = ['knight_helm', 'ranger_hood', 'mage_circlet', 'iron_helm'];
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
  plate: 'Латы',
  leather: 'Кожа',
  cleric_robe: 'Ряса',
  mage_robe: 'Мантия',
};

export const HELMET_LABELS = {
  knight_helm: 'Рыцарский',
  ranger_hood: 'Капюшон',
  mage_circlet: 'Диадема',
  iron_helm: 'Рогатый',
};

export const MOUNT_LABELS = {
  horse: 'Конь',
  wolf: 'Волк',
  bear: 'Медведь',
};

export function isTwoHandedWeapon(weaponType) {
  return weaponType === 'bow' || weaponType === 'staff';
}

export function getDefaultVisualLoadout(role) {
  if (role === 'archer') {
    return {
      mainHand: { id: 'default_bow', weaponType: 'bow' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_leather', armorType: 'leather' },
      helmet: { id: 'default_ranger_hood', helmetType: 'ranger_hood' },
      mount: { id: null, mountType: null },
    };
  }
  if (role === 'healer') {
    return {
      mainHand: { id: 'default_staff', weaponType: 'staff' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_cleric_robe', armorType: 'cleric_robe' },
      helmet: { id: 'default_ranger_hood', helmetType: 'ranger_hood' },
      mount: { id: null, mountType: null },
    };
  }
  if (role === 'buffer') {
    return {
      mainHand: { id: 'default_staff', weaponType: 'staff' },
      offHand: { id: null, itemType: null },
      armor: { id: 'default_mage_robe', armorType: 'mage_robe' },
      helmet: { id: 'default_mage_circlet', helmetType: 'mage_circlet' },
      mount: { id: null, mountType: null },
    };
  }
  return {
    mainHand: { id: 'default_sword', weaponType: 'sword' },
    offHand: { id: 'default_shield', itemType: 'shield' },
    armor: { id: 'default_plate', armorType: 'plate' },
    helmet: { id: 'default_knight_helm', helmetType: 'knight_helm' },
    mount: { id: null, mountType: null },
  };
}

/**
 * Безопасно нормализует визуальные слоты экипировки героя (совместимо со старыми сохранениями).
 */
export function normalizeHeroVisualEquipment(hero) {
  if (!hero) return hero;
  const def = getDefaultVisualLoadout(hero.role);

  if (!hero.mainHand || typeof hero.mainHand !== 'object') {
    hero.mainHand = { ...def.mainHand };
  } else {
    const wt = WEAPON_TYPES.includes(hero.mainHand.weaponType) ? hero.mainHand.weaponType : null;
    hero.mainHand = { id: wt ? hero.mainHand.id || `vis_${wt}` : null, weaponType: wt };
  }

  if (!hero.offHand || typeof hero.offHand !== 'object') {
    hero.offHand = { ...def.offHand };
  } else {
    const it = OFFHAND_TYPES.includes(hero.offHand.itemType) ? hero.offHand.itemType : null;
    hero.offHand = { id: it ? hero.offHand.id || `vis_off_${it}` : null, itemType: it };
  }

  // Двуручный лук или посох автоматически освобождают слот offHand
  if (isTwoHandedWeapon(hero.mainHand.weaponType)) {
    hero.offHand = { id: null, itemType: null };
  }

  if (!hero.armor || typeof hero.armor !== 'object') {
    hero.armor = { ...def.armor };
  } else {
    const at = ARMOR_TYPES.includes(hero.armor.armorType) ? hero.armor.armorType : def.armor.armorType;
    hero.armor = { id: `vis_armor_${at}`, armorType: at };
  }

  if (!hero.helmet || typeof hero.helmet !== 'object') {
    hero.helmet = { ...def.helmet };
  } else {
    const ht = HELMET_TYPES.includes(hero.helmet.helmetType) ? hero.helmet.helmetType : null;
    hero.helmet = { id: ht ? hero.helmet.id || `vis_helm_${ht}` : null, helmetType: ht };
  }

  if (!hero.mount || typeof hero.mount !== 'object') {
    hero.mount = { ...def.mount };
  } else {
    const mt = MOUNT_TYPES.includes(hero.mount.mountType) ? hero.mount.mountType : null;
    hero.mount = { id: mt ? hero.mount.id || `vis_mount_${mt}` : null, mountType: mt };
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
    const at = ARMOR_TYPES.includes(value) ? value : getDefaultVisualLoadout(hero.role).armor.armorType;
    hero.armor = { id: `vis_armor_${at}`, armorType: at };
    return true;
  }

  if (slot === 'helmet') {
    const ht = HELMET_TYPES.includes(value) ? value : null;
    hero.helmet = { id: ht ? `vis_helm_${ht}` : null, helmetType: ht };
    return true;
  }

  if (slot === 'mount') {
    const mt = MOUNT_TYPES.includes(value) ? value : null;
    hero.mount = { id: mt ? `vis_mount_${mt}` : null, mountType: mt };
    return true;
  }

  return false;
}

/**
 * Определяет тип базовой атаки героя по экипированному оружию в mainHand.
 */
export function getHeroWeaponAttackMode(hero) {
  const wt = hero?.mainHand?.weaponType;
  if (wt === 'bow') return 'ranged';
  if (wt === 'staff') return 'magic';
  if (wt === 'sword' || wt === 'axe' || wt === 'dagger') return 'melee';
  return hero?.role === 'archer' ? 'ranged' : 'melee';
}

export function createEmptyCreatureReserve() {
  const res = {};
  for (const id of SUPPORT_TYPE_IDS) res[id] = 0;
  return res;
}

/**
 * Миграция старых и новых сохранений localStorage: безопасно дозаполняет
 * перки, очки перков, резерв существ, флаг поста в замке и визуальные слоты экипировки.
 */
export function migrateSaveState(save) {
  if (!save.creatureReserve || typeof save.creatureReserve !== 'object') {
    save.creatureReserve = createEmptyCreatureReserve();
  } else {
    for (const id of SUPPORT_TYPE_IDS) {
      save.creatureReserve[id] = Math.max(0, Math.floor(Number(save.creatureReserve[id] || 0)));
    }
  }

  if (Array.isArray(save.heroes)) {
    for (const h of save.heroes) {
      normalizeHeroPerks(h);
      normalizeHeroVisualEquipment(h);
    }
  }

  // Если герой поставлен в замок, он не должен одновременно быть в активном отряде
  if (Array.isArray(save.activeHeroIds) && Array.isArray(save.heroes)) {
    save.activeHeroIds = save.activeHeroIds.filter((id) => {
      const h = save.heroes.find((x) => x.id === id);
      return h && !h.postedInCastle;
    });
  }

  return save;
}

export function allocateHeroPerk(hero, branchId) {
  return investPerkPoint(hero, branchId);
}

export function updateHeroPerkOption(hero, branchId, field, value) {
  return setPerkOption(hero, branchId, field, value);
}

export function getHeroSpecSlots(heroes) {
  const bonus = {};
  let totalBonusSlots = 0;
  for (const h of heroes || []) {
    normalizeHeroPerks(h);
    const spec = h.perks.creatureSpec;
    if (spec.rank > 0 && spec.unitTypeId) {
      bonus[spec.unitTypeId] = (bonus[spec.unitTypeId] || 0) + spec.rank;
      totalBonusSlots += spec.rank;
    }
  }
  return { byType: bonus, totalBonusSlots };
}

/**
 * Подбирает стартовых профильных существ из резерва таверны согласно
 * рангам специализации выбранного отряда. При consume=true списывает их из резерва.
 */
export function resolveStartingSpecUnits(heroes, reserve, consume = false, maxUnits = Infinity) {
  const slots = getHeroSpecSlots(heroes);
  const units = [];
  const res = reserve || {};
  const rankByType = {};
  const limit = Math.max(0, maxUnits);

  for (const h of heroes || []) {
    const spec = h.perks?.creatureSpec;
    if (spec?.rank > 0 && spec.unitTypeId) {
      rankByType[spec.unitTypeId] = Math.max(rankByType[spec.unitTypeId] || 0, spec.rank);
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
