import { SUPPORT_TYPE_IDS } from './logic/constants.js';
import {
  investPerkPoint,
  normalizeHeroPerks,
  setPerkOption,
} from './perks.js';

export function createEmptyCreatureReserve() {
  const res = {};
  for (const id of SUPPORT_TYPE_IDS) res[id] = 0;
  return res;
}

/**
 * Миграция старых и новых сохранений localStorage: безопасно дозаполняет
 * перки, очки перков, резерв существ и флаг поста в замке значениями по умолчанию.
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
export function resolveStartingSpecUnits(heroes, reserve, consume = false) {
  const slots = getHeroSpecSlots(heroes);
  const units = [];
  const res = reserve || {};
  const rankByType = {};

  for (const h of heroes || []) {
    const spec = h.perks?.creatureSpec;
    if (spec?.rank > 0 && spec.unitTypeId) {
      rankByType[spec.unitTypeId] = Math.max(rankByType[spec.unitTypeId] || 0, spec.rank);
    }
  }

  for (const [typeId, maxCount] of Object.entries(slots.byType)) {
    const avail = Math.max(0, Math.floor(Number(res[typeId] || 0)));
    const take = Math.min(avail, maxCount);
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

