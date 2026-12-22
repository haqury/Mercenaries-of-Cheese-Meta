import {
  BACKPACK_SIZE,
  BELT_SIZE,
  HERO_NAMES,
  HERO_STAT_PRESETS,
  ROLES,
  ROLE_IDS,
} from './constants.js';
import { makeId, pick } from './rng.js';
import { createConsumable, generateItem } from './items.js';
import { grantStartingAbility, normalizeHeroPerks } from '../perks.js';
import { createEmptyBonusStats, getDefaultVisualLoadout } from '../state.js';

const PORTRAIT_VARIANTS = [0, 1, 2, 3, 4];

export function createHero(roleId, options = {}) {
  const role = ROLES[roleId] || ROLES.warrior;
  const existingNames = options.avoidNames || [];
  const pool = HERO_NAMES[role.id].filter((n) => !existingNames.includes(n));
  const name = options.name || pick(pool.length ? pool : HERO_NAMES[role.id]);
  const level = options.level || 1;
  const vis = getDefaultVisualLoadout(role.id);

  const hero = {
    id: makeId('hero'),
    name,
    role: role.id,
    level,
    xp: 0,
    perkPoints: options.perkPoints ?? Math.max(0, level - 1),
    statPoints: options.statPoints ?? Math.max(2, (level - 1) * 3),
    bonusStats: options.bonusStats ? { ...createEmptyBonusStats(), ...options.bonusStats } : createEmptyBonusStats(),
    portraitSeed: options.portraitSeed ?? pick(PORTRAIT_VARIANTS),
    mainHand: vis.mainHand,
    offHand: vis.offHand,
    armor: vis.armor,
    helmet: vis.helmet,
    boots: vis.boots,
    mount: vis.mount,
    belt: Array(BELT_SIZE).fill(null),
    backpack: Array(BACKPACK_SIZE).fill(null),
    equipment: {
      weapon: options.equipment?.weapon || null,
      armor: options.equipment?.armor || null,
      trinket: options.equipment?.trinket || null,
    },
  };
  normalizeHeroPerks(hero);
  return hero;
}

export function createStarterRoster() {
  const warrior = createHero('warrior', { name: 'Бран', level: 1, portraitSeed: 0 });
  const healer = createHero('healer', { name: 'Алина', level: 1, portraitSeed: 1 });
  const buffer = createHero('buffer', { name: 'Орин', level: 1, portraitSeed: 2 });

  // Базовые стартовые способности для 3 стартовых героев
  grantStartingAbility(warrior, 'melee:armor_crack');
  grantStartingAbility(healer, 'spell:healing_light');
  grantStartingAbility(buffer, 'spell:fireball');
  grantStartingAbility(buffer, 'aura:valor');

  return {
    heroes: [warrior, healer, buffer],
    activeHeroIds: [warrior.id, healer.id, buffer.id],
    inventory: [
      generateItem(1, 'common', 'weapon'),
      generateItem(1, 'uncommon', 'armor'),
      generateItem(2, 'rare', 'trinket'),
    ],
  };
}

export function getMissingHireRoles(existingHeroes = []) {
  const owned = new Set(existingHeroes.map((h) => h.role));
  const missing = ROLE_IDS.filter((id) => !owned.has(id));
  return missing.length > 0 ? missing : [...ROLE_IDS];
}

export function createHeroOfRole(roleId, existingHeroes = [], avgLevel = 1) {
  const validRoleId = ROLES[roleId] ? roleId : pick(getMissingHireRoles(existingHeroes));
  const avoidNames = existingHeroes.map((h) => h.name);
  const level = Math.max(1, Math.round(avgLevel));
  return createHero(validRoleId, { avoidNames, level });
}

/**
 * Конструктор нового героя из 3 шагов:
 * 1) внешность/класс + портрет + имя,
 * 2) стартовая способность (сразу 1 ранг),
 * 3) набор статов («Ратник», «Следопыт», «Чародей», «Полководец») + стартовый комплект шмота.
 */
export function createCustomHero(config = {}, existingHeroes = [], avgLevel = 1) {
  const roleId = ROLES[config.roleId] ? config.roleId : 'warrior';
  const preset =
    HERO_STAT_PRESETS.find((p) => p.id === config.presetId) || HERO_STAT_PRESETS[0];
  const avoidNames = existingHeroes.map((h) => h.name);
  const level = Math.max(1, Math.round(avgLevel));
  const cleanName = typeof config.name === 'string' && config.name.trim()
    ? config.name.trim().slice(0, 18)
    : undefined;

  const hero = createHero(roleId, {
    name: cleanName,
    avoidNames,
    level,
    portraitSeed: typeof config.portraitSeed === 'number' ? config.portraitSeed : 0,
    bonusStats: preset.bonusStats,
  });

  // Применяем стартовый комплект базового оружия и брони от выбранного пресета
  const lo = preset.loadout || {};
  hero.mainHand = lo.mainHand
    ? { ...generateItem(level, 'common', 'weapon', lo.mainHand), weaponType: lo.mainHand }
    : { id: null, weaponType: null };
  hero.offHand = lo.offHand
    ? { ...generateItem(level, 'common', 'offhand', lo.offHand), itemType: lo.offHand }
    : { id: null, itemType: null };
  hero.armor = lo.armor
    ? { ...generateItem(level, 'common', 'armor', lo.armor), armorType: lo.armor }
    : getDefaultVisualLoadout(roleId).armor;
  hero.helmet = lo.helmet
    ? { id: `starter_${lo.helmet}`, helmetType: lo.helmet }
    : { id: null, helmetType: null };
  hero.boots = lo.boots
    ? { id: `starter_${lo.boots}`, bootsType: lo.boots }
    : { id: null, bootsType: null };

  // Дополнительные предметы пресета (например, кинжал в рюкзаке у Следопыта)
  let bpIdx = 0;
  for (const bp of preset.backpackItems || []) {
    if (bpIdx >= BACKPACK_SIZE) break;
    const item = generateItem(level, 'common', bp.slot, bp.subType);
    if (bp.name) item.name = bp.name;
    hero.backpack[bpIdx++] = item;
  }

  // Стартовое зелье в пояс
  hero.belt[0] = createConsumable(preset.id === 'charodey' ? 'mp_potion' : 'hp_potion');

  // Открытая стартовая способность на 1-м уровне
  if (config.startingAbilityId) {
    grantStartingAbility(hero, config.startingAbilityId);
  }
  // Дополнительная базовая аура у «Полководца»
  if (preset.extraPerk) {
    const id = `${preset.extraPerk.key}:${preset.extraPerk.subKey}`;
    if (id !== config.startingAbilityId) {
      grantStartingAbility(hero, id);
    }
  }

  normalizeHeroPerks(hero);
  return hero;
}

export function createRandomRecruit(existingHeroes, avgLevel = 1) {
  const roleId = pick(getMissingHireRoles(existingHeroes));
  return createHeroOfRole(roleId, existingHeroes, avgLevel);
}
