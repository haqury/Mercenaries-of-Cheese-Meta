import { INITIAL_TAVERN_SLOTS, MAX_TAVERN_SLOTS, STARTING_META_GOLD, STORAGE_KEY } from './constants.js';
import { createStarterRoster } from './heroes.js';
import { createConsumable, generateShopStock } from './items.js';
import { generatePvpRivals } from './pvp.js';
import {
  createDefaultTournamentState,
  createEmptyCreatureReserve,
  migrateSaveState,
} from '../state.js';

export function createInitialSave() {
  const starter = createStarterRoster();
  const reserve = createEmptyCreatureReserve();
  reserve.banner_guard = 1;

  // Добавляем по 1 расходнику в пояс стартовых героев и пару зелий в сундук
  if (starter.heroes[0]) starter.heroes[0].belt = [createConsumable('hp_potion'), createConsumable('scroll_power'), null, null, null, null];
  if (starter.heroes[1]) starter.heroes[1].belt = [createConsumable('mp_potion'), createConsumable('hp_potion'), null, null, null, null];
  if (starter.heroes[2]) starter.heroes[2].belt = [createConsumable('mp_potion'), createConsumable('scroll_fire'), null, null, null, null];
  starter.inventory.push(createConsumable('hp_potion'), createConsumable('mp_potion'), createConsumable('scroll_shield'));

  return migrateSaveState({
    version: 3,
    metaGold: STARTING_META_GOLD,
    tavernSlots: INITIAL_TAVERN_SLOTS,
    heroes: starter.heroes,
    activeHeroIds: starter.activeHeroIds,
    inventory: starter.inventory,
    creatureReserve: reserve,
    shopStock: generateShopStock(1),
    tournament: createDefaultTournamentState(),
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
    const merged = migrateSaveState({
      ...createInitialSave(),
      ...parsed,
    });
    merged.tavernSlots = Math.min(MAX_TAVERN_SLOTS, Math.max(INITIAL_TAVERN_SLOTS, Number(merged.tavernSlots || INITIAL_TAVERN_SLOTS)));
    if (!Array.isArray(merged.shopStock) || merged.shopStock.length === 0) {
      const avgLv = merged.heroes.reduce((a, h) => a + (h.level || 1), 0) / Math.max(1, merged.heroes.length);
      merged.shopStock = generateShopStock(avgLv);
    }
    return merged;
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
