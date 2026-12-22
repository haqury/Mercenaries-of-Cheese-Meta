import {
  BASE_MOVE_POINTS,
  CASTLE_NAMES,
  ENEMY_GROUPS,
  MAP_COLS,
  MAP_ROWS,
  MAX_EXPEDITION_UNITS,
  OBJECT_TYPES,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
  TILE_TYPES,
} from './constants.js';
import { calcSquadPower } from './formulas.js';
import { generateItem } from './items.js';
import { clone, makeId, pick, randInt } from './rng.js';

function carveRoad(tiles, from, to) {
  let x = from.x;
  let y = from.y;
  tiles[y][x].type = TILE_TYPES.ROAD;
  while (x !== to.x || y !== to.y) {
    const canX = x !== to.x;
    const canY = y !== to.y;
    if (canX && canY) {
      if (Math.random() < 0.55) x += Math.sign(to.x - x);
      else y += Math.sign(to.y - y);
    } else if (canX) {
      x += Math.sign(to.x - x);
    } else {
      y += Math.sign(to.y - y);
    }
    tiles[y][x].type = TILE_TYPES.ROAD;
  }
}

export function getTileMoveCost(tile) {
  if (!tile) return Infinity;
  if (tile.type === TILE_TYPES.MOUNTAIN || tile.type === TILE_TYPES.WATER) return Infinity;
  if (tile.type === TILE_TYPES.ROAD) return 1;
  if (tile.type === TILE_TYPES.FOREST) return 2;
  return 1.5;
}

export function isPassable(tile) {
  return Boolean(tile && tile.type !== TILE_TYPES.MOUNTAIN && tile.type !== TILE_TYPES.WATER);
}

function buildEnemyGroup(scaleFactor, isCastleGuard = false) {
  const tpl = isCastleGuard
    ? { id: 'garrison', name: 'Гарнизон замка', units: ['captain', 'skeleton', 'cultist'] }
    : pick(ENEMY_GROUPS);

  const unitCount = scaleFactor < 0.72 ? 2 : scaleFactor > 1.35 ? 4 : tpl.units.length;
  const units = [];
  for (let i = 0; i < unitCount; i++) {
    units.push(tpl.units[i % tpl.units.length]);
  }
  return {
    name: tpl.name,
    units,
    scale: Number(scaleFactor.toFixed(2)),
    isCastleGuard,
  };
}

/**
 * Создаёт новое состояние вылазки на тайловой карте 14x10.
 * Сила нейтралов и уровень лута масштабируются от суммарного потенциала вошедших героев.
 */
export function createExpedition(selectedHeroes, startingSpecUnits = []) {
  const clonedHeroes = clone(selectedHeroes)
    .slice(0, MAX_EXPEDITION_UNITS)
    .map((h) => ({
      ...h,
      currentHpRatio: 1,
    }));

  const clonedSupport = clone(startingSpecUnits || [])
    .filter((u) => u && u.typeId)
    .map((u) => ({
      ...u,
      count: Math.max(1, Math.floor(Number(u.count || 1))),
      fromReserve: true,
    }));

  const powerInfo = calcSquadPower(clonedHeroes, clonedSupport);
  const avgLevel = Math.max(
    1,
    Math.round(clonedHeroes.reduce((acc, h) => acc + h.level, 0) / Math.max(1, clonedHeroes.length))
  );

  // Относительный масштаб относительно базовой тройки ~416 рейтинга
  const baseScale = Math.max(0.55, Math.min(3.8, powerInfo.total / 390));
  const lootLevel = Math.max(1, avgLevel + Math.floor(Math.max(0, powerInfo.total - 360) / 180));

  const tiles = [];
  for (let y = 0; y < MAP_ROWS; y++) {
    const row = [];
    for (let x = 0; x < MAP_COLS; x++) {
      let type = TILE_TYPES.GRASS;
      const r = Math.random();
      if (r < 0.16) type = TILE_TYPES.FOREST;
      else if (r < 0.21) type = TILE_TYPES.MOUNTAIN;
      row.push({ x, y, type, object: null, decorSeed: randInt(1, 9999) });
    }
    tiles.push(row);
  }

  // Небольшое живописное озеро на краю карты
  const lakeX = randInt(4, 9);
  const lakeY = Math.random() < 0.5 ? 0 : MAP_ROWS - 1;
  tiles[lakeY][lakeX].type = TILE_TYPES.WATER;
  if (lakeX + 1 < MAP_COLS) tiles[lakeY][lakeX + 1].type = TILE_TYPES.WATER;

  const start = { x: 1, y: randInt(3, 6) };
  const portal = { x: MAP_COLS - 2, y: randInt(2, MAP_ROWS - 3) };
  const altar = { x: randInt(3, 5), y: randInt(1, MAP_ROWS - 2) };
  const castleCount = Math.random() < 0.7 ? 2 : 1;
  const castles = [
    { x: randInt(6, 8), y: randInt(1, 3) },
  ];
  if (castleCount === 2) {
    castles.push({ x: randInt(8, 11), y: randInt(6, MAP_ROWS - 2) });
  }

  // Гарантированные дороги между ключевыми точками
  carveRoad(tiles, start, altar);
  carveRoad(tiles, altar, castles[0]);
  carveRoad(tiles, castles[0], portal);
  if (castles[1]) {
    carveRoad(tiles, altar, castles[1]);
    carveRoad(tiles, castles[1], portal);
  }

  const placeObject = (x, y, obj) => {
    const t = tiles[y][x];
    if (!isPassable(t)) t.type = TILE_TYPES.GRASS;
    t.object = obj;
  };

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
    desc: 'Выносит героев, опыт и предметы из 3 слотов выноса в таверну',
  });

  // Алтарь найма юнитов поддержки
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

  // Замки для захвата и улучшения
  castles.forEach((pos, idx) => {
    const guardScale = baseScale * (1.05 + idx * 0.14);
    placeObject(pos.x, pos.y, {
      id: makeId('castle'),
      type: OBJECT_TYPES.CASTLE,
      label: CASTLE_NAMES[idx % CASTLE_NAMES.length],
      captured: false,
      level: 1,
      income: 35 + idx * 10,
      upgradeCost: 85 + idx * 20,
      garrisonHero: null,
      enemy: buildEnemyGroup(guardScale, true),
      lootLevel: lootLevel + idx,
    });
  });

  // Подбираем свободные проходимые клетки для врагов и сундуков
  const freeTiles = [];
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const t = tiles[y][x];
      if (!isPassable(t) || t.object) continue;
      const distStart = Math.abs(x - start.x) + Math.abs(y - start.y);
      if (distStart < 2) continue;
      freeTiles.push(t);
    }
  }

  // Перемешиваем свободные клетки
  for (let i = freeTiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [freeTiles[i], freeTiles[j]] = [freeTiles[j], freeTiles[i]];
  }

  // Ставим 1 сундук рядом со стартом, чтобы быстро опробовать экономику
  const nearChest = freeTiles.find((t) => Math.abs(t.x - start.x) + Math.abs(t.y - start.y) <= 4);
  if (nearChest) {
    nearChest.object = {
      id: makeId('chest'),
      type: OBJECT_TYPES.CHEST,
      label: 'Походный сундук',
      gold: randInt(40, 65),
      item: generateItem(lootLevel),
      opened: false,
    };
  }

  // Остальные сундуки (3 шт.)
  let chestsPlaced = nearChest ? 1 : 0;
  for (const t of freeTiles) {
    if (chestsPlaced >= 4) break;
    if (t.object) continue;
    t.object = {
      id: makeId('chest'),
      type: OBJECT_TYPES.CHEST,
      label: 'Сундук с добычей',
      gold: randInt(35, 80),
      item: generateItem(lootLevel + (t.x > 8 ? 1 : 0)),
      opened: false,
    };
    chestsPlaced += 1;
  }

  // Нейтральные отряды (5 шт.) — масштабируются от силы вошедшего отряда
  let enemiesPlaced = 0;
  for (const t of freeTiles) {
    if (enemiesPlaced >= 5) break;
    if (t.object) continue;
    const distFactor = 0.85 + (t.x / MAP_COLS) * 0.42;
    const group = buildEnemyGroup(baseScale * distFactor, false);
    t.object = {
      id: makeId('enemy'),
      type: OBJECT_TYPES.ENEMY,
      label: group.name,
      enemy: group,
      lootLevel: lootLevel + (t.x > 8 ? 1 : 0),
      goldReward: Math.round(32 + baseScale * 22 + (t.x > 8 ? 15 : 0)),
      cleared: false,
    };
    enemiesPlaced += 1;
  }

  return {
    id: makeId('exp'),
    turn: 1,
    cols: MAP_COLS,
    rows: MAP_ROWS,
    tiles,
    heroes: clonedHeroes,
    entryPower: powerInfo.total,
    lootLevel,
    heroPos: { x: start.x, y: start.y },
    movePoints: BASE_MOVE_POINTS,
    maxMovePoints: BASE_MOVE_POINTS,
    localGold: 75,
    supportUnits: clonedSupport,
    maxSupportUnits: Math.max(clonedSupport.length, Math.max(0, MAX_EXPEDITION_UNITS - clonedHeroes.length)),
    fieldLoot: [],
    extractSlots: [],
    capturedCastleBonusAtk: 0,
    capturedCastleBonusDef: 0,
    capturedCastleRegenPct: 0,
    battlesWon: 0,
    chestsOpened: 0,
    castlesCaptured: 0,
    selectedTile: { x: start.x, y: start.y },
    log: [
      clonedSupport.length > 0
        ? `Вылазка начата. Взято стеков слуг: ${clonedSupport.length}. Рейтинг: ${powerInfo.total}.`
        : `Вылазка начата. Рейтинг отряда: ${powerInfo.total}, уровень лута: ${lootLevel}.`,
    ],
  };
}
