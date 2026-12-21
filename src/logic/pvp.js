import { calcSquadPower } from './formulas.js';
import { createHero } from './heroes.js';
import { generateItem } from './items.js';
import { createSeededRng } from './rng.js';

const RIVAL_TITLES = [
  'Братство зари',
  'Железный клин',
  'Совет мудрецов',
  'Тени перевала',
  'Стражи брода',
  'Янтарный авангард',
  'Кольцо ворона',
  'Караван клинков',
  'Башня ветров',
  'Северный дозор',
];

const RIVAL_SPECS = [
  // Соло-отряды (легко находятся, если оставить 1 героя ~135–180)
  { title: 'Дуэлянт перевала', members: [{ role: 'warrior', level: 1 }] },
  { title: 'Травница рощи', members: [{ role: 'healer', level: 1 }] },
  { title: 'Вестник знамени', members: [{ role: 'buffer', level: 1, rare: 'common' }] },
  { title: 'Клинок-одиночка', members: [{ role: 'warrior', level: 2, rare: 'uncommon' }] },

  // Малые пары (находятся, если оставить 2 героев ~270–325)
  {
    title: 'Стражи брода',
    members: [
      { role: 'warrior', level: 1 },
      { role: 'healer', level: 1 },
    ],
  },
  {
    title: 'Янтарная двойка',
    members: [
      { role: 'warrior', level: 1 },
      { role: 'buffer', level: 1 },
    ],
  },
  {
    title: 'Светлый дозор',
    members: [
      { role: 'healer', level: 1, rare: 'common' },
      { role: 'buffer', level: 1, rare: 'common' },
    ],
  },
  {
    title: 'Стальной кулак',
    members: [
      { role: 'warrior', level: 2, rare: 'common' },
      { role: 'healer', level: 1, rare: 'common' },
    ],
  },
];

/**
 * Генерирует стабильный список виртуальных соперников для прототипа подбора PvP.
 * Намеренно включает соло/дуо и умеренные отряды, чтобы при слишком высоком рейтинге игрока
 * (или перекосе силы в одного героя) соперники не находились до снятия 1–2 героев.
 */
export function generatePvpRivals(seed = 42) {
  const rng = createSeededRng(seed);
  return RIVAL_SPECS.map((spec, idx) => {
    const heroes = spec.members.map((m, mIdx) => {
      const h = createHero(m.role, {
        name: `${RIVAL_TITLES[idx % RIVAL_TITLES.length].split(' ')[0]} ${mIdx + 1}`,
        level: m.level,
        portraitSeed: Math.floor(rng() * 5),
      });
      if (m.rare) {
        h.equipment.weapon = generateItem(m.level, m.rare, 'weapon');
      }
      if (m.level >= 3) {
        h.equipment.armor = generateItem(m.level - 1, 'common', 'armor');
      }
      return h;
    });

    const powerInfo = calcSquadPower(heroes);
    return {
      id: `rival_${seed}_${idx}`,
      name: spec.title,
      heroes,
      powerInfo,
      power: powerInfo.total,
      rewardMetaGold: Math.round(35 + powerInfo.total * 0.25),
    };
  }).sort((a, b) => a.power - b.power);
}

export function matchRivals(rivals, playerPower, tolerance) {
  if (playerPower <= 0) return [];
  return rivals
    .map((rival) => ({
      ...rival,
      diff: Math.abs(rival.power - playerPower),
      signedDiff: rival.power - playerPower,
    }))
    .filter((r) => r.diff <= tolerance)
    .sort((a, b) => a.diff - b.diff);
}
