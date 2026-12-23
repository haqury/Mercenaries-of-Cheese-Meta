import {
  BASE_MOVE_POINTS,
  CASTLE_NAMES,
  DEFAULT_MAP_SIZE_ID,
  DWELLING_DEFS,
  ENEMY_GROUPS,
  ENEMY_TEMPLATES,
  HUMAN_CASTLE_DWELLINGS,
  HUMAN_CASTLE_UNIT_IDS,
  MAP_SIZES,
  MAX_EXPEDITION_UNITS,
  OBJECT_TYPES,
  SHRINE_TYPES,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
  TILE_TYPES,
  getStackSizeLabel,
} from './constants.js';
import { calcSquadPower } from './formulas.js';
import { getSquadGlobalBonuses } from '../perks.js';
import { generateItem } from './items.js';
import { clone, makeId, pick, randInt } from './rng.js';

function markRoadTile(tiles, cols, rows, x, y) {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return;
  tiles[y][x].type = TILE_TYPES.ROAD;
}

function carveRoad(tiles, cols, rows, from, to, meanderScale = 1) {
  const sx = Math.max(0, Math.min(cols - 1, Math.round(from.x)));
  const sy = Math.max(0, Math.min(rows - 1, Math.round(from.y)));
  const tx = Math.max(0, Math.min(cols - 1, Math.round(to.x)));
  const ty = Math.max(0, Math.min(rows - 1, to.y));
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) {
    markRoadTile(tiles, cols, rows, sx, sy);
    return;
  }

  // Перпендикулярный вектор для плавных естественных изгибов дороги в духе HoMM3
  const nx = -dy / dist;
  const ny = dx / dist;
  const amp = Math.min(4.8, Math.max(0.8, dist * 0.14)) * meanderScale;
  const phase1 = Math.random() * Math.PI * 2;
  const phase2 = Math.random() * Math.PI * 2;
  const freq1 = dist > 14 ? 2.0 : 1.0;
  const freq2 = dist > 18 ? 3.5 : 2.0;

  const steps = Math.max(6, Math.ceil(dist * 2.5));
  let prevX = sx;
  let prevY = sy;
  markRoadTile(tiles, cols, rows, prevX, prevY);

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // Плавное затухание отклонения у начала и конца, чтобы дорога точно входила в ворота/портал
    const envelope = Math.sin(t * Math.PI);
    const wave =
      Math.sin(t * Math.PI * freq1 + phase1) * 0.65 +
      Math.sin(t * Math.PI * freq2 + phase2) * 0.35;
    const offset = wave * amp * envelope;

    const fx = sx + dx * t + nx * offset;
    const fy = sy + dy * t + ny * offset;
    const cx = Math.max(1, Math.min(cols - 2, Math.round(fx)));
    const cy = Math.max(1, Math.min(rows - 2, Math.round(fy)));

    // Связываем соседние точки кардинальными шагами, чтобы дорога всегда была цельной лентой
    let stepGuard = cols + rows;
    while ((prevX !== cx || prevY !== cy) && stepGuard-- > 0) {
      if (Math.abs(cx - prevX) >= Math.abs(cy - prevY) && prevX !== cx) {
        prevX += Math.sign(cx - prevX);
      } else if (prevY !== cy) {
        prevY += Math.sign(cy - prevY);
      }
      markRoadTile(tiles, cols, rows, prevX, prevY);
    }
  }
  markRoadTile(tiles, cols, rows, tx, ty);
}

function paintTerrainBlob(tiles, cols, rows, cx, cy, rx, ry, type) {
  const x0 = Math.max(0, Math.floor(cx - rx - 1));
  const x1 = Math.min(cols - 1, Math.ceil(cx + rx + 1));
  const y0 = Math.max(0, Math.floor(cy - ry - 1));
  const y1 = Math.min(rows - 1, Math.ceil(cy + ry + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / Math.max(0.5, rx);
      const ny = (y - cy) / Math.max(0.5, ry);
      const jitter = (Math.random() - 0.5) * 0.42;
      if (nx * nx + ny * ny + jitter <= 1) {
        tiles[y][x].type = type;
      }
    }
  }
}

// HoMM3-шкала проходимости: дорога = 0.75 (20 шагов/день), луг = 1.0 (15 шагов/день), лес = 1.5 (10 шагов/день)
export function getTileMoveCost(tile) {
  if (!tile) return Infinity;
  if (tile.type === TILE_TYPES.MOUNTAIN || tile.type === TILE_TYPES.WATER) return Infinity;
  if (tile.type === TILE_TYPES.ROAD) return 0.75;
  if (tile.type === TILE_TYPES.FOREST) return 1.5;
  return 1.0;
}

export function isPassable(tile) {
  return Boolean(tile && tile.type !== TILE_TYPES.MOUNTAIN && tile.type !== TILE_TYPES.WATER);
}

export function revealTilesAround(expedition, cx, cy, radius = 5) {
  if (!expedition || !Array.isArray(expedition.tiles)) return;
  const cols = expedition.cols;
  const rows = expedition.rows;
  const r2 = (radius + 0.45) * (radius + 0.45);
  for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++) {
    const dy = y - cy;
    const row = expedition.tiles[y];
    for (let x = Math.max(0, cx - radius); x <= Math.min(cols - 1, cx + radius); x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) {
        row[x].explored = true;
      }
    }
  }
}

export function getCalendarDate(turn = 1) {
  const safe = Math.max(1, Math.floor(Number(turn || 1)));
  return {
    week: Math.floor((safe - 1) / 7) + 1,
    day: ((safe - 1) % 7) + 1,
  };
}

export function calcEnemyGroupPower(group) {
  if (!group || !Array.isArray(group.units)) return 0;
  const statScale = Number(group.statScale || 1);
  let total = 0;
  for (const entry of group.units) {
    const typeId = entry && typeof entry === 'object' ? entry.typeId : entry;
    const count = entry && typeof entry === 'object' ? Math.max(1, Number(entry.count || 1)) : 1;
    const tpl = ENEMY_TEMPLATES[typeId] || ENEMY_TEMPLATES.goblin;
    total += (tpl.powerWeight || 18) * count * statScale;
  }
  return Math.round(total);
}

export function formatEnemyGroupComposition(group) {
  if (!group || !Array.isArray(group.units)) return '';
  return group.units
    .map((entry) => {
      const typeId = entry && typeof entry === 'object' ? entry.typeId : entry;
      const count = entry && typeof entry === 'object' ? Math.max(1, Number(entry.count || 1)) : 1;
      const tpl = ENEMY_TEMPLATES[typeId] || ENEMY_TEMPLATES.goblin;
      return `${tpl.name} ×${count}`;
    })
    .join(', ');
}

export function getEnemyThreatInfo(group, squadPower) {
  const ep = calcEnemyGroupPower(group);
  const pp = Math.max(80, Number(squadPower || 140));
  const ratio = ep / pp;
  if (ratio <= 0.55) return { label: 'Легко', color: '#7ee39b', ratio };
  if (ratio <= 0.85) return { label: 'Средне', color: '#f2ca6b', ratio };
  if (ratio <= 1.2) return { label: 'Сложно', color: '#f59553', ratio };
  return { label: 'Опасно', color: '#f0655d', ratio };
}

export function createDefaultHumanCastleDwellings() {
  const dwellings = {};
  for (const unitTypeId of HUMAN_CASTLE_UNIT_IDS) {
    const def = HUMAN_CASTLE_DWELLINGS[unitTypeId];
    const tpl = SUPPORT_UNIT_TYPES[unitTypeId];
    if (!def || !tpl) continue;
    dwellings[unitTypeId] = {
      unitTypeId,
      tier: def.tier,
      name: def.name,
      unitName: tpl.name,
      unitCost: tpl.cost,
      built: false,
      stock: 0,
      weeklyGrowth: def.weeklyGrowth,
      buildCost: {
        gold: def.buildCost.gold,
        wood: def.buildCost.wood,
        metal: def.buildCost.metal,
      },
    };
  }
  return dwellings;
}

function buildEnemyGroup(powerBudget, isCastleGuard = false, castleIndex = 0) {
  const targetBudget = Math.max(32, Math.round(powerBudget));
  let pool = ENEMY_GROUPS;
  if (!isCastleGuard) {
    if (targetBudget < 95) {
      pool = ENEMY_GROUPS.filter((g) => g.id === 'goblins' || g.id === 'wolves' || g.id === 'skeletons');
    } else if (targetBudget < 165) {
      pool = ENEMY_GROUPS.filter((g) => g.id !== 'dark_patrol' && g.id !== 'orcs');
    } else if (targetBudget < 260) {
      pool = ENEMY_GROUPS.filter((g) => g.id !== 'dark_patrol');
    }
  }

  let tpl;
  if (isCastleGuard) {
    if (castleIndex === 0 && targetBudget < 95) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['skeleton', 'goblin'] };
    } else if (targetBudget < 135) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['bandit', 'skeleton'] };
    } else if (targetBudget < 195) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['bandit', 'skeleton', 'cultist'] };
    } else if (targetBudget < 290) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['orc', 'skeleton', 'cultist'] };
    } else if (targetBudget < 460) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['captain', 'skeleton', 'cultist'] };
    } else {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: ['captain', 'dark_knight', 'cultist'] };
    }
  } else {
    tpl = pick(pool.length ? pool : ENEMY_GROUPS);
  }

  const stackIds = isCastleGuard
    ? tpl.stacks
    : targetBudget > 260 && tpl.stacks.length < 3
      ? [...tpl.stacks, tpl.stacks[0]]
      : tpl.stacks;

  const statScale = Number(
    Math.max(0.78, Math.min(1.45, 0.8 + Math.max(0, targetBudget - 90) / 1450)).toFixed(2)
  );
  const perStackBudget = Math.max(16, targetBudget / Math.max(1, stackIds.length));

  const units = stackIds.map((typeId, idx) => {
    const unitTpl = ENEMY_TEMPLATES[typeId] || ENEMY_TEMPLATES.goblin;
    const unitWeight = Math.max(10, (unitTpl.powerWeight || 18) * statScale);
    const weightShare = idx === 0 && isCastleGuard ? 1.0 : 0.88 + Math.random() * 0.24;
    let count = Math.max(1, Math.round((perStackBudget * weightShare) / unitWeight));
    if (isCastleGuard && typeId === 'captain') {
      count = Math.max(1, Math.min(4, count));
    }
    return { typeId, count };
  });

  const makeGroup = () => {
    const totalCount = units.reduce((acc, u) => acc + u.count, 0);
    const g = {
      name: tpl.name,
      units,
      totalCount,
      sizeLabel: getStackSizeLabel(totalCount),
      statScale,
      scale: Number((targetBudget / 120).toFixed(2)),
      isCastleGuard,
    };
    g.power = calcEnemyGroupPower(g);
    return g;
  };

  let group = makeGroup();
  // Подрезаем лишних бойцов, если округление Math.max(1, ...) сильно превысило бюджет отряда
  let guard = 0;
  while (group.power > targetBudget * 1.15 && guard < 18) {
    guard += 1;
    const trimIdx = units
      .map((u, idx) => ({ idx, count: u.count, w: ENEMY_TEMPLATES[u.typeId]?.powerWeight || 18 }))
      .filter((x) => x.count > 1)
      .sort((a, b) => b.w - a.w)[0];
    if (!trimIdx) break;
    units[trimIdx.idx].count -= 1;
    group = makeGroup();
  }
  // Если бюджет высокий, а после округления отряд получился слишком слабым — добираем младшие стеки
  guard = 0;
  while (group.power < targetBudget * 0.8 && guard < 18) {
    guard += 1;
    const addIdx = units
      .map((u, idx) => ({ idx, w: ENEMY_TEMPLATES[u.typeId]?.powerWeight || 18 }))
      .sort((a, b) => a.w - b.w)[0];
    if (!addIdx) break;
    units[addIdx.idx].count += 1;
    group = makeGroup();
  }
  return group;
}

/**
 * Создаёт карту приключений стандартного размера Heroes of Might and Magic III:
 * S (36×36), M (72×72), L (108×108), XL (144×144) с кластерными лесами, горами,
 * озёрами, сетью дорог, замками, шахтами, жилищами, святилищами и бродячими стеками.
 */
export function createExpedition(
  selectedHeroes,
  startingSpecUnits = [],
  mapSizeId = DEFAULT_MAP_SIZE_ID,
  extraConfig = null
) {
  const mode = extraConfig?.mode || 'classic';
  const sizeSpec = MAP_SIZES[mapSizeId] || MAP_SIZES[DEFAULT_MAP_SIZE_ID];
  const cols = sizeSpec.cols;
  const rows = sizeSpec.rows;

  const clonedHeroes = clone(selectedHeroes)
    .slice(0, MAX_EXPEDITION_UNITS)
    .map((h) => ({
      ...h,
      currentHp: null,
      currentMp: null,
      currentHpRatio: 1,
    }));

  const clonedSupport = clone(startingSpecUnits || [])
    .filter((u) => u && u.typeId)
    .map((u) => ({
      ...u,
      id: u.id || makeId('sup'),
      count: Math.max(1, Math.floor(Number(u.count || 1))),
      fromReserve: true,
    }));

  const powerInfo = calcSquadPower(clonedHeroes, clonedSupport);
  const avgLevel = Math.max(
    1,
    Math.round(clonedHeroes.reduce((acc, h) => acc + h.level, 0) / Math.max(1, clonedHeroes.length))
  );

  const basePowerBudget = Math.max(68, Math.round(powerInfo.total * 0.62));
  const lootLevel = Math.max(1, avgLevel + Math.floor(Math.max(0, powerInfo.total - 200) / 180));

  // Базовое полотно лугов (очень быстрое выделение даже для 144×144)
  const tiles = new Array(rows);
  for (let y = 0; y < rows; y++) {
    const row = new Array(cols);
    for (let x = 0; x < cols; x++) {
      row[x] = { x, y, type: TILE_TYPES.GRASS, object: null, decorSeed: randInt(1, 9999), explored: false };
    }
    tiles[y] = row;
  }

  // Кластеры лесов, горных хребтов и озёр в духе генератора случайных карт HoMM3
  const areaScale = (cols * rows) / (36 * 36);
  const forestBlobs = Math.round(14 * areaScale);
  const mountainBlobs = Math.round(8 * areaScale);
  const lakeBlobs = Math.round(3.5 * areaScale);

  for (let i = 0; i < forestBlobs; i++) {
    paintTerrainBlob(tiles, cols, rows, randInt(2, cols - 3), randInt(2, rows - 3), randInt(2, 5), randInt(2, 4), TILE_TYPES.FOREST);
  }
  for (let i = 0; i < mountainBlobs; i++) {
    paintTerrainBlob(tiles, cols, rows, randInt(3, cols - 4), randInt(3, rows - 4), randInt(1, 4), randInt(1, 3), TILE_TYPES.MOUNTAIN);
  }
  for (let i = 0; i < lakeBlobs; i++) {
    paintTerrainBlob(tiles, cols, rows, randInt(4, cols - 5), randInt(4, rows - 5), randInt(2, 4), randInt(2, 3), TILE_TYPES.WATER);
  }

  const start = {
    x: randInt(3, Math.max(4, Math.floor(cols * 0.14))),
    y: randInt(Math.floor(rows * 0.35), Math.floor(rows * 0.65)),
  };
  const portal = {
    x: randInt(Math.floor(cols * 0.82), cols - 4),
    y: randInt(Math.floor(rows * 0.25), Math.floor(rows * 0.75)),
  };
  const altar = {
    x: Math.min(cols - 4, start.x + randInt(5, Math.max(6, Math.floor(cols * 0.1)))),
    y: Math.max(3, Math.min(rows - 4, start.y + randInt(-4, 4))),
  };

  const ensurePassableArea = (cx, cy, r = 1) => {
    for (let y = Math.max(0, cy - r); y <= Math.min(rows - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(cols - 1, cx + r); x++) {
        if (!isPassable(tiles[y][x])) tiles[y][x].type = TILE_TYPES.GRASS;
      }
    }
  };

  const isFreeNear = (x, y, minSpacing = 4) => {
    if (x < 2 || y < 2 || x >= cols - 2 || y >= rows - 2) return false;
    const t = tiles[y][x];
    if (t.object) return false;
    if (Math.hypot(x - start.x, y - start.y) < minSpacing) return false;
    if (Math.hypot(x - portal.x, y - portal.y) < minSpacing) return false;
    return true;
  };

  const pickPoint = (minSpacing = 4, preferMinX = 2, preferMaxX = cols - 3) => {
    for (let tries = 0; tries < 220; tries++) {
      const x = randInt(preferMinX, preferMaxX);
      const y = randInt(2, rows - 3);
      if (isFreeNear(x, y, minSpacing)) return { x, y };
    }
    for (let y = 2; y < rows - 2; y++) {
      for (let x = 2; x < cols - 2; x++) {
        if (!tiles[y][x].object) return { x, y };
      }
    }
    return { x: Math.floor(cols / 2), y: Math.floor(rows / 2) };
  };

  const placeObject = (x, y, obj) => {
    const safeX = Math.max(0, Math.min(cols - 1, x));
    const safeY = Math.max(0, Math.min(rows - 1, y));
    ensurePassableArea(safeX, safeY, 1);
    const t = tiles[safeY][safeX];
    t.object = obj;
    return t;
  };

  // Размещаем ключевые ориентиры
  placeObject(start.x, start.y, {
    id: makeId('obj'),
    type: OBJECT_TYPES.START,
    label: 'Лагерь входа',
    cleared: true,
  });

  placeObject(portal.x, portal.y, {
    id: makeId('obj'),
    type: OBJECT_TYPES.PORTAL,
    label: 'Портал выхода',
    desc: 'Выносит героев, опыт и все предметы, которые они несут при себе',
  });

  const altarOffers = SUPPORT_TYPE_IDS.map((id) => ({
    unitTypeId: id,
    ...SUPPORT_UNIT_TYPES[id],
  }));
  placeObject(altar.x, altar.y, {
    id: makeId('obj'),
    type: OBJECT_TYPES.ALTAR,
    label: 'Алтарь союзников',
    offers: altarOffers,
  });

  // Замки (вход всегда в (pos.x, pos.y), расчищаем площадку 3×2 над воротами для 2.5D-башен)
  const castlePositions = [];
  for (let i = 0; i < sizeSpec.castles; i++) {
    const minX = Math.max(6, Math.floor(cols * (0.18 + (i / Math.max(1, sizeSpec.castles)) * 0.58)));
    const maxX = Math.min(cols - 5, Math.max(minX + 4, Math.floor(cols * (0.3 + (i / Math.max(1, sizeSpec.castles)) * 0.58))));
    const pos = pickPoint(Math.max(5, Math.floor(cols * 0.14)), minX, maxX);
    castlePositions.push(pos);
    // Расчищаем землю под визуальный силуэт замка (2×2–3×2), оставляя проходимую дорогу прямо к воротам
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = pos.x + dx;
        const cy = pos.y + dy;
        if (cx >= 0 && cy >= 0 && cx < cols && cy < rows) {
          if (!isPassable(tiles[cy][cx]) || (dy === -1 && tiles[cy][cx].type === TILE_TYPES.FOREST)) {
            tiles[cy][cx].type = TILE_TYPES.GRASS;
          }
        }
      }
    }
    const castleMult =
      i === 0 ? 0.56 : i === 1 ? 0.78 : Math.min(1.65, 0.96 + (i - 2) * 0.16);
    const guardBudget = Math.max(46, Math.round(powerInfo.total * castleMult));
    placeObject(pos.x, pos.y, {
      id: makeId('castle'),
      type: OBJECT_TYPES.CASTLE,
      faction: 'human',
      factionName: 'Замок людей',
      label: `${CASTLE_NAMES[i % CASTLE_NAMES.length]}${i >= CASTLE_NAMES.length ? ` ${i + 1}` : ''}`,
      captured: false,
      level: 1,
      income: 45 + (i % 3) * 15,
      upgradeCost: 90 + (i % 3) * 25,
      garrisonHero: null,
      dwellings: createDefaultHumanCastleDwellings(),
      enemy: buildEnemyGroup(guardBudget, true, i),
      lootLevel: lootLevel + Math.min(3, i),
    });
  }

  // Единый извилистый тракт: Старт → Алтарь → Замки → Портал выхода (без квадратных петель)
  const orderedCastles = [...castlePositions].sort((a, b) => a.x - b.x || a.y - b.y);
  carveRoad(tiles, cols, rows, start, altar, 0.85);
  let prevNode = altar;
  for (const cp of orderedCastles) {
    carveRoad(tiles, cols, rows, prevNode, cp, 1.05);
    prevNode = cp;
  }
  carveRoad(tiles, cols, rows, prevNode, portal, 1.0);

  // Золотые рудники — один прямо рядом со стартом, остальные по регионам
  for (let i = 0; i < sizeSpec.mines; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 3, start.x + randInt(3, 5)), y: Math.max(2, start.y - randInt(2, 4)) }
        : pickPoint(4);
    placeObject(pos.x, pos.y, {
      id: makeId('mine'),
      type: OBJECT_TYPES.MINE,
      label: i === 0 ? 'Старая шахта' : 'Золотой рудник',
      captured: false,
      income: 45 + (i % 3) * 15,
    });
    if (i === 0) carveRoad(tiles, cols, rows, start, pos, 0.65);
  }

  // Жилища существ (HoMM3 dwellings)
  const dwellingTypes = ['archer_servant', 'banner_guard', 'iron_squire', 'hex_acolyte'];
  for (let i = 0; i < sizeSpec.dwellings; i++) {
    const utId = dwellingTypes[i % dwellingTypes.length];
    const def = DWELLING_DEFS[utId] || { label: 'Застава', weeklyGrowth: 2, startStock: 2 };
    const tpl = SUPPORT_UNIT_TYPES[utId];
    const pos =
      i === 0
        ? { x: Math.min(cols - 3, start.x + randInt(3, 6)), y: Math.min(rows - 3, start.y + randInt(2, 5)) }
        : pickPoint(4);
    placeObject(pos.x, pos.y, {
      id: makeId('dwell'),
      type: OBJECT_TYPES.DWELLING,
      label: def.label,
      unitTypeId: utId,
      unitName: tpl?.name || 'Боец',
      unitCost: tpl?.cost || 65,
      stock: def.startStock,
      weeklyGrowth: def.weeklyGrowth,
    });
    if (i === 0) carveRoad(tiles, cols, rows, start, pos, 0.65);
  }

  // Святилища / Обелиски / Источники
  for (let i = 0; i < sizeSpec.shrines; i++) {
    const def = SHRINE_TYPES[i % SHRINE_TYPES.length];
    const pos = pickPoint(3);
    placeObject(pos.x, pos.y, {
      id: makeId('shrine'),
      type: OBJECT_TYPES.SHRINE,
      shrineId: def.id,
      label: def.label,
      desc: def.desc,
      effect: def.effect,
      value: def.value || 0,
      color: def.color,
      visited: false,
    });
  }

  // Сундуки (один гарантированно близко к старту)
  for (let i = 0; i < sizeSpec.chests; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 2, start.x + 2), y: Math.max(2, start.y - 1) }
        : pickPoint(2);
    if (tiles[pos.y][pos.x].object) continue;
    const distNorm = Math.hypot(pos.x - start.x, pos.y - start.y) / Math.hypot(cols, rows);
    placeObject(pos.x, pos.y, {
      id: makeId('chest'),
      type: OBJECT_TYPES.CHEST,
      label: i === 0 ? 'Походный сундук' : 'Сундук с добычей',
      gold: randInt(40, 95),
      item: generateItem(lootLevel + (distNorm > 0.5 ? 1 : 0)),
      opened: false,
    });
  }

  // Кучки золота
  for (let i = 0; i < sizeSpec.goldPiles; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 2, start.x + 1), y: Math.min(rows - 2, start.y + 2) }
        : pickPoint(2);
    if (tiles[pos.y][pos.x].object) continue;
    placeObject(pos.x, pos.y, {
      id: makeId('gold'),
      type: OBJECT_TYPES.GOLD_PILE,
      label: 'Золотой клад',
      gold: randInt(35, 75),
      collected: false,
    });
  }

  // Бродячие отряды обычных существ-стеков
  for (let i = 0; i < sizeSpec.enemies; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 3, start.x + 4), y: start.y }
        : pickPoint(3);
    if (tiles[pos.y][pos.x].object) continue;
    const distNorm = Math.hypot(pos.x - start.x, pos.y - start.y) / Math.hypot(cols, rows);
    const distFactor = i === 0 ? 0.38 : 0.44 + distNorm * 0.76;
    const group = buildEnemyGroup(Math.max(36, Math.round(powerInfo.total * distFactor)), false);
    placeObject(pos.x, pos.y, {
      id: makeId('enemy'),
      type: OBJECT_TYPES.ENEMY,
      label: group.name,
      enemy: group,
      lootLevel: lootLevel + (distNorm > 0.55 ? 1 : 0),
      goldReward: Math.round(32 + group.power * 0.45),
      cleared: false,
    });
  }

  const primarySquadId = makeId('sq');
  const leadName = clonedHeroes[0]?.name || 'Отряд';
  const primarySquad = {
    id: primarySquadId,
    name: leadName,
    owner: 'p1',
    x: start.x,
    y: start.y,
    movePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(clonedHeroes).mapSpeed,
    maxMovePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(clonedHeroes).mapSpeed,
    heroes: clonedHeroes,
    supportUnits: clonedSupport,
    queuedPath: null,
  };

  const squads = [primarySquad];
  const goalType =
    mode === 'hotseat_raid'
      ? 'hotseat_rival'
      : extraConfig?.goal || (mode === 'raid' ? 'rival' : 'extract');
  let rivalObjectivePos = null;
  let hotseatPlayer2Start = null;
  const revealedGoalPositions = [];

  const findFarSpawnPoint = (slotIdx = 0, totalSlots = 1) => {
    const anchors = [
      { x: Math.max(2, cols - 4), y: Math.max(2, rows - 4) },
      { x: Math.max(2, cols - 4), y: Math.max(2, Math.floor(rows * 0.25)) },
      { x: Math.max(2, Math.floor(cols * 0.3)), y: Math.max(2, rows - 4) },
      { x: Math.max(2, Math.floor(cols * 0.65)), y: Math.max(2, Math.floor(rows * 0.55)) },
    ];
    const base = anchors[slotIdx % anchors.length];
    let targetX = base.x;
    let targetY = base.y;
    if (totalSlots === 1) {
      targetX = Math.max(2, Math.min(cols - 3, cols - 1 - start.x));
      targetY = Math.max(2, Math.min(rows - 3, rows - 1 - start.y));
    }
    let best = { x: targetX, y: targetY };
    let found = false;
    for (let rad = 0; rad <= 12 && !found; rad++) {
      for (let dy = -rad; dy <= rad && !found; dy++) {
        for (let dx = -rad; dx <= rad && !found; dx++) {
          const tx = targetX + dx;
          const ty = targetY + dy;
          if (tx < 1 || ty < 1 || tx >= cols - 1 || ty >= rows - 1) continue;
          const tile = tiles[ty][tx];
          if (!isPassable(tile)) continue;
          if (tile.object) continue;
          if (tx === start.x && ty === start.y) continue;
          if (revealedGoalPositions.some((p) => Math.hypot(p.x - tx, p.y - ty) < 4)) continue;
          best = { x: tx, y: ty };
          found = true;
        }
      }
    }
    if (!found) {
      tiles[best.y][best.x].type = TILE_TYPES.GRASS;
      tiles[best.y][best.x].object = null;
    }
    return best;
  };

  let goalMeta = { type: 'extract', total: 0, defeated: 0, label: 'Выбраться через портал' };

  if (mode === 'hotseat_raid' && Array.isArray(extraConfig?.p2Heroes) && extraConfig.p2Heroes.length > 0) {
    const p2Pos = findFarSpawnPoint(0, 1);
    hotseatPlayer2Start = p2Pos;
    const p2Heroes = clone(extraConfig.p2Heroes)
      .slice(0, MAX_EXPEDITION_UNITS)
      .map((h) => ({ ...h, currentHp: null, currentMp: null, currentHpRatio: 1 }));
    const p2Supports = clone(extraConfig.p2SupportUnits || [])
      .filter((u) => u && u.typeId)
      .map((u) => ({
        ...u,
        id: u.id || makeId('sup2'),
        count: Math.max(1, Math.floor(Number(u.count || 1))),
      }));
    squads.push({
      id: makeId('sq2'),
      name: p2Heroes[0]?.name || 'Игрок 2',
      owner: 'p2',
      x: p2Pos.x,
      y: p2Pos.y,
      movePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(p2Heroes).mapSpeed,
      maxMovePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(p2Heroes).mapSpeed,
      heroes: p2Heroes,
      supportUnits: p2Supports,
      queuedPath: null,
    });
    carveRoad(tiles, cols, rows, start, p2Pos, 0.8);
    goalMeta = { type: 'hotseat_rival', total: 1, defeated: 0, label: 'Победить отряд Игрока 2' };
  } else if (goalType === 'rival') {
    const rivalList = Array.isArray(extraConfig?.rivals) && extraConfig.rivals.length > 0
      ? extraConfig.rivals
      : extraConfig?.rival
        ? [extraConfig.rival]
        : [];
    rivalList.forEach((rival, idx) => {
      if (!rival) return;
      const rPos = findFarSpawnPoint(idx, rivalList.length);
      if (idx === 0) rivalObjectivePos = rPos;
      revealedGoalPositions.push(rPos);
      const rHeroes = Array.isArray(rival.heroes) ? rival.heroes : [];
      const totalCount = Math.max(1, rHeroes.length);
      placeObject(rPos.x, rPos.y, {
        id: makeId('rival'),
        type: OBJECT_TYPES.ENEMY,
        isRivalHeroSquad: true,
        goalTarget: true,
        label: `Соперник: ${rival.name}`,
        rival: clone(rival),
        enemy: {
          name: rival.name,
          units: [{ typeId: 'captain', count: Math.min(4, totalCount) }],
          totalCount,
          sizeLabel: getStackSizeLabel(totalCount),
          power: rival.power || basePowerBudget,
          statScale: 1,
          scale: 1,
        },
        lootLevel: Math.max(lootLevel, Math.round((rival.power || 140) / 140)),
        goldReward: Math.max(80, rival.rewardMetaGold || 100),
        cleared: false,
      });
      if (idx === 0) carveRoad(tiles, cols, rows, start, rPos, 0.8);
    });
    goalMeta = {
      type: 'rival',
      total: rivalList.length,
      defeated: 0,
      label: rivalList.length === 1 ? 'Победить соперника' : `Победить соперников (${rivalList.length})`,
    };
  } else if (goalType === 'monsters') {
    const rawTargets = Array.isArray(extraConfig?.monsterTargets) && extraConfig.monsterTargets.length > 0
      ? extraConfig.monsterTargets
      : ['elder_dragon'];
    const targetsMeta = [];
    rawTargets.forEach((enemyTypeId, idx) => {
      const tpl = ENEMY_TEMPLATES[enemyTypeId] || ENEMY_TEMPLATES.elder_dragon;
      const mPos = findFarSpawnPoint(idx, rawTargets.length);
      revealedGoalPositions.push(mPos);
      const objId = makeId('boss');
      const monsterGroup = {
        name: `${tpl.name} (ур.${tpl.tier})`,
        units: [{ typeId: tpl.id, count: 1 }],
        totalCount: 1,
        sizeLabel: `ур. ${tpl.tier}`,
        statScale: 1,
        scale: 1,
        isBossMonster: true,
      };
      monsterGroup.power = calcEnemyGroupPower(monsterGroup);
      placeObject(mPos.x, mPos.y, {
        id: objId,
        type: OBJECT_TYPES.ENEMY,
        isMonsterTarget: true,
        goalTarget: true,
        monsterTier: tpl.tier,
        monsterTypeId: tpl.id,
        label: `${tpl.name} (ур.${tpl.tier})`,
        enemy: monsterGroup,
        lootLevel: Math.max(lootLevel, tpl.tier),
        goldReward: Math.round(120 + tpl.tier * 35),
        cleared: false,
      });
      if (idx === 0) carveRoad(tiles, cols, rows, start, mPos, 0.8);
      targetsMeta.push({ id: objId, name: tpl.name, tier: tpl.tier, killed: false });
    });
    goalMeta = {
      type: 'monsters',
      total: targetsMeta.length,
      defeated: 0,
      targets: targetsMeta,
      label: 'Убийство чудищ (7+ ур.)',
    };
  }

  const expedition = {
    id: makeId('exp'),
    mode,
    hotseat: mode === 'hotseat_raid',
    hotseatTurn: mode === 'hotseat_raid' ? 'p1' : null,
    goal: goalMeta,
    rivalObjectivePos,
    sizeId: sizeSpec.id,
    sizeLabel: sizeSpec.label,
    turn: 1,
    cols,
    rows,
    tiles,
    squads,
    activeSquadId: primarySquadId,
    // Синхронизируемые зеркала активного отряда для обратной совместимости
    heroes: primarySquad.heroes,
    supportUnits: primarySquad.supportUnits,
    heroPos: { x: start.x, y: start.y },
    movePoints: primarySquad.movePoints,
    maxMovePoints: primarySquad.maxMovePoints,
    entryPower: powerInfo.total,
    lootLevel,
    bonusMovePerm: 0,
    localGold: 150,
    wood: 0,
    metal: 0,
    maxSupportUnits: Math.max(clonedSupport.length, Math.max(0, MAX_EXPEDITION_UNITS - clonedHeroes.length)),
    fieldLoot: [],
    extractSlots: [],
    capturedCastleBonusAtk: 0,
    capturedCastleBonusDef: 0,
    capturedCastleRegenPct: 0,
    shrineBonusAtk: 0,
    shrineBonusDef: 0,
    battlesWon: 0,
    chestsOpened: 0,
    castlesCaptured: 0,
    minesCaptured: 0,
    camera: { x: start.x, y: start.y, tileSize: 48 },
    selectedTile: { x: start.x, y: start.y },
    log: [
      mode === 'hotseat_raid'
        ? `Вылазка «Горячий стул» (${sizeSpec.label}). Ход Игрока 1 — цель: победить отряд Игрока 2.`
        : goalMeta.type === 'rival'
          ? `Вылазка (${sizeSpec.label}). Цель: победить отряды соперников (${goalMeta.total}).`
          : goalMeta.type === 'monsters'
            ? `Вылазка (${sizeSpec.label}). Цель: убить чудищ 7+ ур. (${goalMeta.total}).`
            : `Карта ${sizeSpec.label}. Нед. 1, День 1. Цель: выбраться через портал.`,
    ],
  };

  revealTilesAround(expedition, start.x, start.y, 7);
  if (hotseatPlayer2Start) {
    revealTilesAround(expedition, hotseatPlayer2Start.x, hotseatPlayer2Start.y, 7);
  }
  for (const pos of revealedGoalPositions) {
    revealTilesAround(expedition, pos.x, pos.y, 3);
  }
  return expedition;
}
