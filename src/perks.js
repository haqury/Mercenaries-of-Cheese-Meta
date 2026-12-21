import { SUPPORT_UNIT_TYPES } from './logic/constants.js';
import { getHexNeighbors, inHexBounds, offsetToCube } from './logic/hex.js';

export const MELEE_DEBUFF_MODES = {
  armor_crack: { id: 'armor_crack', name: 'Раскол брони', short: 'Броня', color: '#e69d45' },
  weakness: { id: 'weakness', name: 'Слабость', short: 'Урон', color: '#cf74b8' },
  slow: { id: 'slow', name: 'Замедление', short: 'Скор.', color: '#74b8e6' },
};

export const RANGED_MODES = {
  single: { id: 'single', name: 'Одиночный', desc: '100% урона по цели' },
  line: { id: 'line', name: 'Линия', desc: 'Пробивает 2–3 гекса по прямой' },
  splash: { id: 'splash', name: 'Всплеск', desc: 'Цель и соседние гексы' },
};

export const MAGIC_SUBTYPES = {
  strike: { id: 'strike', name: 'Удар', desc: 'Прямой магический урон' },
  heal: { id: 'heal', name: 'Лечение', desc: 'Восстановление HP союзнику' },
  buff: { id: 'buff', name: 'Баф', desc: '+АТК/+ЗАЩ союзнику (25% XP от урона)' },
  debuff: { id: 'debuff', name: 'Дебаф', desc: 'Снижение брони и скорости врагу' },
};

export const AURA_MODES = {
  buff: { id: 'buff', name: 'Баф союзников', color: '#69d992' },
  debuff: { id: 'debuff', name: 'Дебаф врагов', color: '#c480f0' },
  damage: { id: 'damage', name: 'Урон по врагам', color: '#f0894a' },
};

export const AURA_ELEMENTS = {
  fire: { id: 'fire', name: 'Огонь', color: '#f58842' },
  ice: { id: 'ice', name: 'Лёд', color: '#73c6f5' },
  phys: { id: 'phys', name: 'Физ. тик', color: '#cfd4d8' },
};

export const PERK_BRANCHES = [
  { id: 'standard', name: 'Стандартный бой', desc: 'Каждый ранг: +2 АТК и +2 ЗАЩ (без потолка)' },
  { id: 'meleeDebuff', name: 'Ближние атаки+', desc: 'Дебаф при ближнем ударе (раскол/слабость/замедл.)' },
  { id: 'ranged', name: 'Дальние атаки', desc: 'Выстрел на 5 гексов: одиночный, линия или всплеск' },
  { id: 'magic', name: 'Магия', desc: 'Заклинание: удар, лечение, баф или дебаф' },
  { id: 'aura', name: 'Ауры', desc: 'Пассивный радиус 1–2 гекса вокруг героя' },
  { id: 'creatureSpec', name: 'Специализация', desc: '+1 стартовый слот резервных существ выбранного вида' },
];

export function createDefaultPerks() {
  return {
    standard: 0,
    meleeDebuff: { rank: 0, mode: 'armor_crack' },
    ranged: { rank: 0, mode: 'single' },
    magic: { rank: 0, mode: 'strike' },
    aura: { rank: 0, mode: 'buff', element: 'fire' },
    creatureSpec: { rank: 0, unitTypeId: 'banner_guard' },
  };
}

export function normalizeHeroPerks(hero) {
  const def = createDefaultPerks();
  const cur = hero.perks || {};
  hero.perks = {
    standard: Math.max(0, Number(cur.standard || 0)),
    meleeDebuff: {
      rank: Math.max(0, Number(cur.meleeDebuff?.rank || 0)),
      mode: MELEE_DEBUFF_MODES[cur.meleeDebuff?.mode] ? cur.meleeDebuff.mode : def.meleeDebuff.mode,
    },
    ranged: {
      rank: Math.max(0, Number(cur.ranged?.rank || 0)),
      mode: RANGED_MODES[cur.ranged?.mode] ? cur.ranged.mode : def.ranged.mode,
    },
    magic: {
      rank: Math.max(0, Number(cur.magic?.rank || 0)),
      mode: MAGIC_SUBTYPES[cur.magic?.mode] ? cur.magic.mode : def.magic.mode,
    },
    aura: {
      rank: Math.max(0, Number(cur.aura?.rank || 0)),
      mode: AURA_MODES[cur.aura?.mode] ? cur.aura.mode : def.aura.mode,
      element: AURA_ELEMENTS[cur.aura?.element] ? cur.aura.element : def.aura.element,
    },
    creatureSpec: {
      rank: Math.max(0, Number(cur.creatureSpec?.rank || 0)),
      unitTypeId: SUPPORT_UNIT_TYPES[cur.creatureSpec?.unitTypeId]
        ? cur.creatureSpec.unitTypeId
        : def.creatureSpec.unitTypeId,
    },
  };

  const spent = countSpentPerks(hero);
  const earnedByLevel = Math.max(0, (hero.level || 1) - 1);
  if (typeof hero.perkPoints !== 'number' || Number.isNaN(hero.perkPoints)) {
    hero.perkPoints = Math.max(0, earnedByLevel - spent);
  }
  hero.perkPoints = Math.max(0, Math.floor(hero.perkPoints));
  if (typeof hero.postedInCastle !== 'boolean') {
    hero.postedInCastle = false;
  }
  return hero;
}

export function countSpentPerks(hero) {
  const p = hero?.perks;
  if (!p) return 0;
  return (
    (p.standard || 0) +
    (p.meleeDebuff?.rank || 0) +
    (p.ranged?.rank || 0) +
    (p.magic?.rank || 0) +
    (p.aura?.rank || 0) +
    (p.creatureSpec?.rank || 0)
  );
}

export function investPerkPoint(hero, branchId) {
  normalizeHeroPerks(hero);
  if (hero.perkPoints <= 0) return { ok: false, reason: 'Нет свободных очков перков.' };

  if (branchId === 'standard') {
    hero.perks.standard += 1;
  } else if (hero.perks[branchId] && typeof hero.perks[branchId] === 'object') {
    hero.perks[branchId].rank += 1;
  } else {
    return { ok: false, reason: 'Неизвестная ветка перков.' };
  }
  hero.perkPoints -= 1;
  return { ok: true };
}

export function setPerkOption(hero, branchId, field, value) {
  normalizeHeroPerks(hero);
  if (branchId === 'meleeDebuff' && field === 'mode' && MELEE_DEBUFF_MODES[value]) {
    hero.perks.meleeDebuff.mode = value;
    return true;
  }
  if (branchId === 'ranged' && field === 'mode' && RANGED_MODES[value]) {
    hero.perks.ranged.mode = value;
    return true;
  }
  if (branchId === 'magic' && field === 'mode' && MAGIC_SUBTYPES[value]) {
    hero.perks.magic.mode = value;
    return true;
  }
  if (branchId === 'aura' && field === 'mode' && AURA_MODES[value]) {
    hero.perks.aura.mode = value;
    return true;
  }
  if (branchId === 'aura' && field === 'element' && AURA_ELEMENTS[value]) {
    hero.perks.aura.element = value;
    return true;
  }
  if (branchId === 'creatureSpec' && field === 'unitTypeId' && SUPPORT_UNIT_TYPES[value]) {
    hero.perks.creatureSpec.unitTypeId = value;
    return true;
  }
  return false;
}

export function getAuraRadius(auraPerk) {
  if (!auraPerk || auraPerk.rank <= 0) return 0;
  return auraPerk.rank >= 3 ? 2 : 1;
}

export function getAuraColor(auraPerk) {
  if (!auraPerk || auraPerk.rank <= 0) return 'rgba(242,202,107,0.2)';
  if (auraPerk.mode === 'buff') return 'rgba(104, 219, 145, 0.85)';
  if (auraPerk.mode === 'debuff') return 'rgba(196, 128, 240, 0.88)';
  const el = AURA_ELEMENTS[auraPerk.element] || AURA_ELEMENTS.fire;
  return el.color;
}

export function getMeleeDebuffSpec(meleePerk) {
  if (!meleePerk || meleePerk.rank <= 0) return null;
  const r = meleePerk.rank;
  const turns = 1 + Math.floor(r / 2);
  if (meleePerk.mode === 'armor_crack') {
    return {
      type: 'perk_armor_crack',
      label: 'Раскол брони',
      defPct: Math.min(0.55, 0.12 + r * 0.06),
      atkPct: 0,
      spdFlat: 0,
      turns,
    };
  }
  if (meleePerk.mode === 'weakness') {
    return {
      type: 'perk_weakness',
      label: 'Слабость',
      defPct: 0,
      atkPct: Math.min(0.45, 0.1 + r * 0.05),
      spdFlat: 0,
      turns,
    };
  }
  return {
    type: 'perk_slow',
    label: 'Замедление',
    defPct: 0,
    atkPct: 0,
    spdFlat: Math.min(5, 1 + Math.floor((r + 1) / 2)),
    turns,
  };
}

export function getRangedDamageMult(rangedPerk) {
  const r = Math.max(1, rangedPerk?.rank || 1);
  if (rangedPerk?.mode === 'line') return 0.62 + r * 0.09;
  if (rangedPerk?.mode === 'splash') return 0.54 + r * 0.08;
  return 0.88 + r * 0.12;
}

export function getMagicCooldown(magicPerk) {
  return (magicPerk?.rank || 0) >= 4 ? 1 : 2;
}

function cubeToOffset(x, z) {
  const r = z;
  const q = x + (z - (z & 1)) / 2;
  return { q, r };
}

function cubeRound(fx, fy, fz) {
  let rx = Math.round(fx);
  let ry = Math.round(fy);
  let rz = Math.round(fz);
  const dx = Math.abs(rx - fx);
  const dy = Math.abs(ry - fy);
  const dz = Math.abs(rz - fz);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { x: rx, y: ry, z: rz };
}

/**
 * Возвращает список всех гексов, которые задевает дальняя атака по выбранному режиму.
 */
export function getRangedAffectedHexes(attacker, target, rangedPerk) {
  const mode = rangedPerk?.mode || 'single';
  if (mode === 'single') return [{ q: target.q, r: target.r }];

  if (mode === 'splash') {
    return [{ q: target.q, r: target.r }, ...getHexNeighbors(target.q, target.r)];
  }

  // mode === 'line': пробитие 2–3 гексов по прямой от стрелка через цель
  const maxLen = (rangedPerk?.rank || 1) >= 3 ? 3 : 2;
  const ac = offsetToCube(attacker.q, attacker.r);
  const tc = offsetToCube(target.q, target.r);
  const vx = tc.x - ac.x;
  const vy = tc.y - ac.y;
  const vz = tc.z - ac.z;
  const dist = Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz), 1);
  const dx = vx / dist;
  const dy = vy / dist;
  const dz = vz / dist;

  const out = [];
  const seen = new Set();
  for (let step = 0; step < maxLen; step++) {
    const c = cubeRound(tc.x + dx * step, tc.y + dy * step, tc.z + dz * step);
    const off = cubeToOffset(c.x, c.z);
    if (!inHexBounds(off.q, off.r)) break;
    const key = `${off.q},${off.r}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(off);
    }
  }
  return out;
}

/**
 * Вычисляет бонус от героев, назначенных на «Пост в замке» в Таверне.
 */
export function calcTavernCastlePostYield(heroes) {
  const posted = (heroes || []).filter((h) => h.postedInCastle);
  let metaGold = 0;
  const creatures = {};

  for (const h of posted) {
    normalizeHeroPerks(h);
    metaGold += 28 + h.level * 9 + countSpentPerks(h) * 3;
    const spec = h.perks.creatureSpec;
    if (spec?.unitTypeId) {
      creatures[spec.unitTypeId] = (creatures[spec.unitTypeId] || 0) + (spec.rank >= 2 ? 2 : 1);
    }
  }

  return { postedCount: posted.length, metaGold, creatures };
}
