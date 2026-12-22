import { HERO_NAMES, ROLES, ROLE_IDS } from './constants.js';
import { makeId, pick } from './rng.js';
import { generateItem } from './items.js';

const PORTRAIT_VARIANTS = [0, 1, 2, 3, 4];

export function createHero(roleId, options = {}) {
  const role = ROLES[roleId] || ROLES.warrior;
  const existingNames = options.avoidNames || [];
  const pool = HERO_NAMES[role.id].filter((n) => !existingNames.includes(n));
  const name = options.name || pick(pool.length ? pool : HERO_NAMES[role.id]);

  return {
    id: makeId('hero'),
    name,
    role: role.id,
    level: options.level || 1,
    xp: 0,
    portraitSeed: options.portraitSeed ?? pick(PORTRAIT_VARIANTS),
    equipment: {
      weapon: options.equipment?.weapon || null,
      armor: options.equipment?.armor || null,
      trinket: options.equipment?.trinket || null,
    },
  };
}

export function createStarterRoster() {
  const warrior = createHero('warrior', { name: 'Бран', level: 1, portraitSeed: 0 });
  const healer = createHero('healer', { name: 'Алина', level: 1, portraitSeed: 1 });
  const buffer = createHero('buffer', { name: 'Орин', level: 1, portraitSeed: 2 });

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

export function createRandomRecruit(existingHeroes, avgLevel = 1) {
  const roleId = pick(getMissingHireRoles(existingHeroes));
  return createHeroOfRole(roleId, existingHeroes, avgLevel);
}
