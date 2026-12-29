import { INITIAL_TAVERN_SLOTS, STARTING_META_GOLD, STORAGE_KEY } from './constants.js';
import { createStarterRoster } from './heroes.js';
import { createConsumable, generateShopStock } from './items.js';
import { generatePvpRivals } from './pvp.js';
import { calcSquadPower } from './formulas.js';
import {
  createDefaultTournamentState,
  createEmptyCreatureReserve,
  migrateSaveState,
} from '../state.js';

export function createInitialSave() {
  const starter = createStarterRoster();
  const reserve = createEmptyCreatureReserve();
  reserve.banner_guard = 1;

  // Добавляем стартовые расходники в пояс героя и пару зелий в сундук
  if (starter.heroes[0]) starter.heroes[0].belt = [createConsumable('hp_potion'), createConsumable('scroll_power'), createConsumable('mp_potion'), null, null, null];
  starter.inventory.push(createConsumable('hp_potion'), createConsumable('mp_potion'), createConsumable('scroll_shield'));

  return migrateSaveState({
    version: 7,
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
    const prevVersion = Number(parsed.version || 0);
    if (!Array.isArray(parsed.pvpRivals) || parsed.pvpRivals.length === 0) {
      parsed.pvpRivals = generatePvpRivals(parsed.pvpSeed || 108);
    }
    const merged = migrateSaveState({
      ...createInitialSave(),
      ...parsed,
    });
    if (prevVersion < 5) {
      // Однократная миграция к v5: по умолчанию оставляем 2D-модели
      for (const h of merged.heroes || []) {
        if (h) h.use3DModel = false;
      }
    }
    if (prevVersion < 7) {
      // Пересчитываем кэшированные рейтинги соперников и заявок под обновлённую формулу v7
      if (Array.isArray(merged.pvpRivals)) {
        merged.pvpRivals = merged.pvpRivals
          .map((r) => {
            const powerInfo = calcSquadPower(r.heroes || []);
            return {
              ...r,
              powerInfo,
              power: powerInfo.total,
              rewardMetaGold: Math.round(35 + powerInfo.total * 0.25),
            };
          })
          .sort((a, b) => a.power - b.power);
      }
      if (merged.tournament?.registered && Array.isArray(merged.tournament.heroIds)) {
        const th = merged.heroes.filter((h) => merged.tournament.heroIds.includes(h.id));
        merged.tournament.power = calcSquadPower(th).total;
      }
      if (merged.raidRegistration?.registered && Array.isArray(merged.raidRegistration.heroIds)) {
        const rh = merged.heroes.filter((h) => merged.raidRegistration.heroIds.includes(h.id));
        merged.raidRegistration.power = calcSquadPower(rh).total;
      }
      merged.version = 7;
    }
    merged.tavernSlots = Math.max(INITIAL_TAVERN_SLOTS, Math.floor(Number(merged.tavernSlots || INITIAL_TAVERN_SLOTS)));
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
