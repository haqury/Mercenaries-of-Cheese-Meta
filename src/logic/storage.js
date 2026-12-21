import { INITIAL_TAVERN_SLOTS, STORAGE_KEY } from './constants.js';
import { createStarterRoster } from './heroes.js';
import { generatePvpRivals } from './pvp.js';
import { createEmptyCreatureReserve, migrateSaveState } from '../state.js';

export function createInitialSave() {
  const starter = createStarterRoster();
  const reserve = createEmptyCreatureReserve();
  reserve.banner_guard = 1; // 1 стартовое существо в резерве для теста специализации

  return migrateSaveState({
    version: 2,
    metaGold: 180,
    tavernSlots: INITIAL_TAVERN_SLOTS,
    heroes: starter.heroes,
    activeHeroIds: starter.activeHeroIds,
    inventory: starter.inventory,
    creatureReserve: reserve,
    pvpTolerance: 45,
    pvpSeed: 108,
    pvpRivals: generatePvpRivals(108),
    expeditionsWon: 0,
    pvpWins: 0,
  });
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSave();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.heroes) || parsed.heroes.length === 0) {
      return createInitialSave();
    }
    if (!Array.isArray(parsed.pvpRivals) || parsed.pvpRivals.length === 0) {
      parsed.pvpRivals = generatePvpRivals(parsed.pvpSeed || 108);
    }
    return migrateSaveState({
      ...createInitialSave(),
      ...parsed,
    });
  } catch {
    return createInitialSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch (err) {
    console.warn('Не удалось сохранить прогресс в localStorage:', err);
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return createInitialSave();
}
