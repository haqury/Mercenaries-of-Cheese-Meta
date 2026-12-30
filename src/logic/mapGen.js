import {
  BASE_MOVE_POINTS,
  CASTLE_NAMES,
  DEFAULT_CASTLE_FACTION,
  DEFAULT_EXPEDITION_DIFFICULTY,
  DEFAULT_MAP_SIZE_ID,
  DWELLING_DEFS,
  EXPEDITION_DIFFICULTIES,
  EXPEDITION_DIFFICULTY_IDS,
  ENEMY_GROUPS,
  ENEMY_TEMPLATES,
  GRASS_MOVE_COST,
  MAP_SIZES,
  MAX_EXPEDITION_UNITS,
  MINE_RESOURCE_DEFS,
  OBJECT_TYPES,
  RIVAL_FACTION_COLORS,
  ROAD_MOVE_COST,
  SHRINE_TYPES,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
  TILE_TYPES,
  CASTLE_FACTIONS,
  CASTLE_FACTION_IDS,
  UNDEAD_CASTLE_NAMES,
  ELEMENTAL_CASTLE_NAMES,
  getCastleDwellingsDef,
  getCastleFactionMeta,
  getCastleUnitIds,
  getStackSizeLabel,
} from './constants.js';
import { calcSquadPower, xpToNextLevel } from './formulas.js';
import { getSquadGlobalBonuses } from '../perks.js';
import { generateItem } from './items.js';
import { clone, makeId, pick, randInt } from './rng.js';

function markRoadTile(tiles, cols, rows, x, y) {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return;
  tiles[y][x].type = TILE_TYPES.ROAD;
}

/**
 * Прокладывает плавную извилистую дорогу от дочерней точки к уже подключённой
 * точке дерева (MST). Как только тропа касается существующей дороги, она
 * вливается в неё Т-образным перекрёстком — это математически гарантирует
 * отсутствие замкнутых колец и петель даже на тайловой сетке.
 */
function carveRoadToTree(tiles, cols, rows, child, parent, roadSet, meanderScale = 1, noRoadSet = null) {
  const sx = Math.max(0, Math.min(cols - 1, Math.round(child.x)));
  const sy = Math.max(0, Math.min(rows - 1, Math.round(child.y)));
  const tx = Math.max(0, Math.min(cols - 1, Math.round(parent.x)));
  const ty = Math.max(0, Math.min(rows - 1, Math.round(parent.y)));
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  const startKey = `${sx},${sy}`;

  const isNoRoad = (x, y) => Boolean(noRoadSet && noRoadSet.has(`${x},${y}`));
  const canRoad = (x, y) => x >= 1 && y >= 1 && x < cols - 1 && y < rows - 1 && !isNoRoad(x, y);

  if (dist < 0.5) {
    if (!isNoRoad(sx, sy)) {
      markRoadTile(tiles, cols, rows, sx, sy);
      roadSet.add(startKey);
    }
    return [{ x: sx + 0.5, y: sy + 0.5 }];
  }

  const nx = -dy / dist;
  const ny = dx / dist;
  const amp = Math.min(3.2, Math.max(0.5, dist * 0.1)) * meanderScale;
  const phase1 = Math.random() * Math.PI * 2;
  const phase2 = Math.random() * Math.PI * 2;
  const freq1 = dist > 16 ? 2.0 : 1.0;
  const freq2 = dist > 22 ? 3.0 : 1.5;

  const steps = Math.max(8, Math.ceil(dist * 2.8));
  let prevX = sx;
  let prevY = sy;
  const polyPoints = [{ x: sx + 0.5, y: sy + 0.5 }];
  if (!isNoRoad(prevX, prevY)) {
    markRoadTile(tiles, cols, rows, prevX, prevY);
    roadSet.add(startKey);
  }
  const localAdded = new Set([startKey]);

  const tryStepToward = (cx, cy) => {
    const preferX = Math.abs(cx - prevX) >= Math.abs(cy - prevY) && prevX !== cx;
    const candidates = [];
    if (preferX) {
      candidates.push([prevX + Math.sign(cx - prevX), prevY]);
      if (prevY !== cy) candidates.push([prevX, prevY + Math.sign(cy - prevY)]);
    } else if (prevY !== cy) {
      candidates.push([prevX, prevY + Math.sign(cy - prevY)]);
      if (prevX !== cx) candidates.push([prevX + Math.sign(cx - prevX), prevY]);
    }
    // Если мешает корпус замка/шахты — сначала обходим с юга (вниз), затем вбок (строго ортогонально)
    candidates.push([prevX, prevY + 1]);
    candidates.push([prevX + (cx >= prevX ? 1 : -1), prevY]);
    candidates.push([prevX - (cx >= prevX ? 1 : -1), prevY]);
    candidates.push([prevX, prevY - 1]);
    for (const [nxp, nyp] of candidates) {
      if (canRoad(nxp, nyp)) return { x: nxp, y: nyp };
    }
    return null;
  };

  const findDetour = (fx, fy, gx, gy, stopOnExistingRoad = true) => {
    const size = cols * rows;
    const seen = new Uint8Array(size);
    const parent = new Int32Array(size).fill(-1);
    const startIdx = fy * cols + fx;
    const goalIdx = gy * cols + gx;
    const q = [startIdx];
    seen[startIdx] = 1;
    // Prefer stepping south/east/west around castle walls before north
    const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    let head = 0;
    let foundIdx = -1;
    while (head < q.length) {
      const idx = q[head++];
      if (idx === goalIdx) {
        foundIdx = idx;
        break;
      }
      const x = idx % cols;
      const y = (idx - x) / cols;
      if (stopOnExistingRoad && idx !== startIdx) {
        const k = `${x},${y}`;
        if (roadSet.has(k) && !localAdded.has(k)) {
          foundIdx = idx;
          break;
        }
      }
      for (const [ddx, ddy] of dirs) {
        const nx = x + ddx;
        const ny = y + ddy;
        if (!canRoad(nx, ny)) continue;
        const nIdx = ny * cols + nx;
        if (seen[nIdx]) continue;
        seen[nIdx] = 1;
        parent[nIdx] = idx;
        q.push(nIdx);
      }
    }
    if (foundIdx === -1) return null;
    const path = [];
    let p = foundIdx;
    while (p !== -1 && p !== startIdx) {
      const px = p % cols;
      const py = (p - px) / cols;
      path.push({ x: px, y: py });
      p = parent[p];
    }
    path.reverse();
    return path;
  };

  const segmentCrossesNoRoad = (a, b) => {
    if (!noRoadSet || noRoadSet.size === 0) return false;
    const samples = Math.max(4, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
    for (let s = 1; s < samples; s++) {
      const px = Math.floor(a.x + ((b.x - a.x) * s) / samples);
      const py = Math.floor(a.y + ((b.y - a.y) * s) / samples);
      if (isNoRoad(px, py)) return true;
    }
    return false;
  };

  let joinedExisting = false;
  const pushDetour = (gx, gy, stopOnExisting = true) => {
    const detour = findDetour(prevX, prevY, gx, gy, stopOnExisting);
    if (!detour || detour.length === 0) return false;
    for (const step of detour) {
      prevX = step.x;
      prevY = step.y;
      const key = `${prevX},${prevY}`;
      if (roadSet.has(key) && !localAdded.has(key)) {
        polyPoints.push({ x: prevX + 0.5, y: prevY + 0.5 });
        joinedExisting = true;
        return true;
      }
      markRoadTile(tiles, cols, rows, prevX, prevY);
      roadSet.add(key);
      localAdded.add(key);
      polyPoints.push({ x: prevX + 0.5, y: prevY + 0.5 });
      if (prevX === tx && prevY === ty) {
        joinedExisting = true;
        return true;
      }
    }
    return true;
  };

  for (let i = 1; i <= steps && !joinedExisting; i++) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI);
    const wave =
      Math.sin(t * Math.PI * freq1 + phase1) * 0.68 +
      Math.sin(t * Math.PI * freq2 + phase2) * 0.32;
    const offset = wave * amp * envelope;

    const fx = sx + dx * t + nx * offset;
    const fy = sy + dy * t + ny * offset;
    const cx = Math.max(1, Math.min(cols - 2, Math.round(fx)));
    const cy = Math.max(1, Math.min(rows - 2, Math.round(fy)));

    let stepGuard = cols + rows;
    while ((prevX !== cx || prevY !== cy) && stepGuard-- > 0) {
      const next = tryStepToward(cx, cy);
      if (!next || (next.x === prevX && next.y === prevY)) {
        pushDetour(cx, cy, true);
        break;
      }
      prevX = next.x;
      prevY = next.y;
      const key = `${prevX},${prevY}`;
      // Стыкуемся с уже проложенным деревом дорог без создания циклов
      if (roadSet.has(key) && !localAdded.has(key)) {
        polyPoints.push({ x: prevX + 0.5, y: prevY + 0.5 });
        joinedExisting = true;
        break;
      }
      markRoadTile(tiles, cols, rows, prevX, prevY);
      roadSet.add(key);
      localAdded.add(key);
      polyPoints.push({ x: prevX + 0.5, y: prevY + 0.5 });
      if (prevX === tx && prevY === ty) {
        joinedExisting = true;
        break;
      }
    }
  }

  // Гарантируем честный обход до цели или существующей дороги, не прыгая по прямой сквозь замок
  if (!joinedExisting && !isNoRoad(tx, ty)) {
    pushDetour(tx, ty, true);
  }
  const smoothed = [];
  for (let i = 0; i < polyPoints.length; i++) {
    const pt = polyPoints[i];
    if (smoothed.length === 0 || i === polyPoints.length - 1) {
      if (i > 0 && segmentCrossesNoRoad(smoothed[smoothed.length - 1], pt)) {
        smoothed.push(polyPoints[i - 1]);
      }
      smoothed.push(pt);
      continue;
    }
    if (i % 2 === 0) {
      if (segmentCrossesNoRoad(smoothed[smoothed.length - 1], pt)) {
        smoothed.push(polyPoints[i - 1]);
      }
      smoothed.push(pt);
    }
  }
  return smoothed;
}

/**
 * Алгоритм Прима: строит минимальное остовное дерево (MST) между всеми
 * ключевыми узлами карты (вход, алтарь, замки, портал, ключевые объекты).
 * Гарантирует ровно N-1 рёбер и отсутствие замкнутых колец.
 */
export function buildRoadMst(nodes) {
  if (!nodes || nodes.length <= 1) return [];
  const n = nodes.length;
  const inTree = new Array(n).fill(false);
  const minDist = new Array(n).fill(Infinity);
  const parent = new Array(n).fill(-1);
  minDist[0] = 0;
  const edges = [];

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!inTree[i] && minDist[i] < best) {
        best = minDist[i];
        u = i;
      }
    }
    if (u === -1) break;
    inTree[u] = true;
    if (parent[u] !== -1) {
      edges.push({ fromIdx: parent[u], toIdx: u, parent: nodes[parent[u]], child: nodes[u] });
    }
    for (let v = 0; v < n; v++) {
      if (inTree[v]) continue;
      const d = Math.hypot(nodes[u].x - nodes[v].x, nodes[u].y - nodes[v].y);
      if (d < minDist[v]) {
        minDist[v] = d;
        parent[v] = u;
      }
    }
  }
  return edges;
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

// Шкала проходимости: дорога заметно быстрее обычной земли; лес, горы и вода непроходимы
export function getTileMoveCost(tile) {
  if (!tile) return Infinity;
  if (tile.type === TILE_TYPES.MOUNTAIN || tile.type === TILE_TYPES.WATER || tile.type === TILE_TYPES.FOREST) return Infinity;
  if (tile.type === TILE_TYPES.ROAD) return ROAD_MOVE_COST;
  return GRASS_MOVE_COST;
}

export function isPassable(tile) {
  return Boolean(
    tile &&
      tile.type !== TILE_TYPES.MOUNTAIN &&
      tile.type !== TILE_TYPES.WATER &&
      tile.type !== TILE_TYPES.FOREST
  );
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

function getUnitTemplateForGroup(typeId) {
  return ENEMY_TEMPLATES[typeId] || SUPPORT_UNIT_TYPES[typeId] || ENEMY_TEMPLATES.goblin;
}

function getUnitPowerWeight(tpl) {
  return tpl?.powerWeight || Math.max(12, Math.round((tpl?.cost || 35) * 0.55));
}

export function calcEnemyGroupPower(group) {
  if (!group || !Array.isArray(group.units)) return 0;
  const statScale = Number(group.statScale || 1);
  let total = 0;
  for (const entry of group.units) {
    const typeId = entry && typeof entry === 'object' ? entry.typeId : entry;
    const count = entry && typeof entry === 'object' ? Math.max(1, Number(entry.count || 1)) : 1;
    const tpl = getUnitTemplateForGroup(typeId);
    total += getUnitPowerWeight(tpl) * count * statScale;
  }
  return Math.round(total);
}

export function formatEnemyGroupComposition(group) {
  if (!group || !Array.isArray(group.units)) return '';
  return group.units
    .map((entry) => {
      const typeId = entry && typeof entry === 'object' ? entry.typeId : entry;
      const count = entry && typeof entry === 'object' ? Math.max(1, Number(entry.count || 1)) : 1;
      const tpl = getUnitTemplateForGroup(typeId);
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

export function createDefaultCastleDwellings(faction = DEFAULT_CASTLE_FACTION) {
  const unitIds = getCastleUnitIds(faction);
  const defs = getCastleDwellingsDef(faction);
  const dwellings = {};
  for (const unitTypeId of unitIds) {
    const def = defs[unitTypeId];
    const tpl = SUPPORT_UNIT_TYPES[unitTypeId];
    if (!def || !tpl) continue;
    dwellings[unitTypeId] = {
      unitTypeId,
      tier: def.tier,
      name: def.name,
      unitName: tpl.name,
      unitCost: tpl.cost,
      built: false,
      level: 0,
      maxLevel: def.maxLevel || 3,
      stock: 0,
      baseWeeklyGrowth: def.weeklyGrowth,
      weeklyGrowth: def.weeklyGrowth,
      buildCost: {
        gold: def.buildCost.gold || 0,
        wood: def.buildCost.wood || 0,
        metal: def.buildCost.metal || 0,
        sulfur: def.buildCost.sulfur || 0,
        crystals: def.buildCost.crystals || 0,
        mercury: def.buildCost.mercury || 0,
        gems: def.buildCost.gems || 0,
      },
      upgradeCosts: (def.upgradeCosts || []).map((c) => ({ ...c })),
    };
  }
  return dwellings;
}

export function createDefaultHumanCastleDwellings() {
  return createDefaultCastleDwellings('human');
}

function buildEnemyGroup(powerBudget, isCastleGuard = false, castleIndex = 0, castleFaction = null) {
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
    const u = getCastleUnitIds(castleFaction || DEFAULT_CASTLE_FACTION);
    const pickStack = (idx) => u[Math.max(0, Math.min(u.length - 1, idx))];
    if (castleIndex === 0) {
      // Первичный замок охраняют существа его же фракции более доступных рангов
      if (targetBudget < 160) {
        tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(0), pickStack(1)] };
      } else if (targetBudget < 290) {
        tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(1), pickStack(0), pickStack(2)] };
      } else if (targetBudget < 460) {
        tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(2), pickStack(1), pickStack(3)] };
      } else {
        tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(3), pickStack(4), pickStack(2)] };
      }
    } else if (targetBudget < 165) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(0), pickStack(1)] };
    } else if (targetBudget < 225) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(1), pickStack(0), pickStack(2)] };
    } else if (targetBudget < 275) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(2), pickStack(1), pickStack(0)] };
    } else if (targetBudget < 330) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(3), pickStack(2), pickStack(1)] };
    } else if (targetBudget < 500) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(4), pickStack(3), pickStack(2)] };
    } else if (targetBudget < 780) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(5), pickStack(4), pickStack(3)] };
    } else if (targetBudget < 1150) {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(6), pickStack(5), pickStack(4)] };
    } else {
      tpl = { id: 'garrison', name: 'Гарнизон замка', stacks: [pickStack(7), pickStack(6), pickStack(5)] };
    }
  } else {
    tpl = pick(pool.length ? pool : ENEMY_GROUPS);
  }

  const stackIds = isCastleGuard
    ? tpl.stacks
    : targetBudget > 260 && tpl.stacks.length < 3
      ? [...tpl.stacks, tpl.stacks[0]]
      : tpl.stacks;

  // Сложность и бюджет отряда влияют ТОЛЬКО на численность (количество) существ — статы всегда базовые 100%
  const statScale = 1;
  const perStackBudget = Math.max(16, targetBudget / Math.max(1, stackIds.length));

  const units = stackIds.map((typeId, idx) => {
    const unitTpl = getUnitTemplateForGroup(typeId);
    const unitWeight = Math.max(10, getUnitPowerWeight(unitTpl) * statScale);
    const weightShare = idx === 0 && isCastleGuard ? 1.0 : 0.88 + Math.random() * 0.24;
    const count = Math.max(1, Math.round((perStackBudget * weightShare) / unitWeight));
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
      .map((u, idx) => ({ idx, count: u.count, w: getUnitPowerWeight(getUnitTemplateForGroup(u.typeId)) }))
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
      .map((u, idx) => ({ idx, w: getUnitPowerWeight(getUnitTemplateForGroup(u.typeId)) }))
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

  const startingSupportCounts = {};
  for (const sup of clonedSupport) {
    startingSupportCounts[sup.typeId] = (startingSupportCounts[sup.typeId] || 0) + sup.count;
  }

  const powerInfo = calcSquadPower(clonedHeroes, clonedSupport);
  const avgLevel = Math.max(
    1,
    Math.round(clonedHeroes.reduce((acc, h) => acc + h.level, 0) / Math.max(1, clonedHeroes.length))
  );

  const diffId = EXPEDITION_DIFFICULTIES[extraConfig?.difficulty]
    ? Number(extraConfig.difficulty)
    : DEFAULT_EXPEDITION_DIFFICULTY;
  const diffSpec = EXPEDITION_DIFFICULTIES[diffId];
  const ENEMY_RATING_SCALE = 1.05;
  const scaledSquadPower = Math.max(80, Math.round(powerInfo.total * ENEMY_RATING_SCALE));
  const basePowerBudget = Math.max(68, Math.round(scaledSquadPower * 0.62 * diffSpec.enemyPowerMult));
  const lootLevel = Math.max(
    1,
    avgLevel + Math.floor(Math.max(0, powerInfo.total - 250) / 1040) + (diffSpec.lootLevelBonus || 0)
  );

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
    paintTerrainBlob(tiles, cols, rows, randInt(2, cols - 3), randInt(2, rows - 3), randInt(1, 3), randInt(1, 3), TILE_TYPES.FOREST);
  }
  for (let i = 0; i < mountainBlobs; i++) {
    paintTerrainBlob(tiles, cols, rows, randInt(3, cols - 4), randInt(3, rows - 4), randInt(1, 4), randInt(1, 3), TILE_TYPES.MOUNTAIN);
  }
  for (let i = 0; i < lakeBlobs; i++) {
    paintTerrainBlob(tiles, cols, rows, randInt(4, cols - 5), randInt(4, rows - 5), randInt(2, 4), randInt(2, 3), TILE_TYPES.WATER);
  }

  const prelimGoalType =
    mode === 'hotseat_raid'
      ? 'hotseat_rival'
      : extraConfig?.goal || (mode === 'raid' ? 'rival' : 'extract');
  const hasExitPortal = prelimGoalType === 'extract';

  const start = {
    x: randInt(3, Math.max(4, Math.floor(cols * 0.14))),
    y: randInt(Math.floor(rows * 0.35), Math.floor(rows * 0.65)),
  };
  const portal = {
    x: randInt(Math.floor(cols * 0.82), cols - 4),
    y: randInt(Math.floor(rows * 0.25), Math.floor(rows * 0.75)),
  };
  const nearDwellPos = {
    x: Math.min(cols - 4, start.x + randInt(4, Math.max(5, Math.floor(cols * 0.09)))),
    y: Math.max(3, Math.min(rows - 4, start.y + randInt(-4, 4))),
  };

  const ensurePassableArea = (cx, cy, r = 1) => {
    for (let y = Math.max(0, cy - r); y <= Math.min(rows - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(cols - 1, cx + r); x++) {
        if (!isPassable(tiles[y][x])) tiles[y][x].type = TILE_TYPES.GRASS;
      }
    }
  };

  const reservedEntranceSet = new Set();
  const noRoadSet = new Set();

  const isFreeNear = (x, y, minSpacing = 4) => {
    if (x < 2 || y < 2 || x >= cols - 2 || y >= rows - 3) return false;
    const t = tiles[y][x];
    if (t.object) return false;
    if (reservedEntranceSet.has(`${x},${y}`)) return false;
    if (noRoadSet.has(`${x},${y}`)) return false;
    if (Math.hypot(x - start.x, y - start.y) < minSpacing) return false;
    if (hasExitPortal && Math.hypot(x - portal.x, y - portal.y) < minSpacing) return false;
    return true;
  };

  const canPlaceSouthEntranceBuilding = (
    x,
    y,
    {
      minSpacing = 0,
      checkApproach = false,
      checkSouthVisualClear = false,
      maxY = rows - 3,
      isCastle = false,
    } = {}
  ) => {
    if (x < 2 || y < 2 || x > cols - 3 || y > maxY) return false;
    const t = tiles[y]?.[x];
    const south = tiles[y + 1]?.[x];
    if (!t || !south) return false;
    if (t.object || south.object) return false;
    if (reservedEntranceSet.has(`${x},${y}`) || reservedEntranceSet.has(`${x},${y + 1}`)) return false;
    if (noRoadSet.has(`${x},${y}`) || noRoadSet.has(`${x},${y + 1}`)) return false;
    if (checkSouthVisualClear && reservedEntranceSet.has(`${x},${y - 1}`)) return false;
    if (minSpacing > 0) {
      if (Math.hypot(x - start.x, y - start.y) < minSpacing) return false;
      if (Math.hypot(x - portal.x, y - portal.y) < minSpacing) return false;
    }
    if (isCastle) {
      if (y + 2 >= rows) return false;
      const south2 = tiles[y + 2]?.[x];
      if (!south2 || south2.object || noRoadSet.has(`${x},${y + 2}`)) return false;
      const wallCoords = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x - 1, y - 1],
        [x + 1, y - 1],
      ];
      for (const [wx, wy] of wallCoords) {
        const wt = tiles[wy]?.[wx];
        if (!wt || wt.object) return false;
        if (reservedEntranceSet.has(`${wx},${wy}`)) return false;
        if (noRoadSet.has(`${wx},${wy}`)) return false;
      }
    }
    if (checkApproach) {
      const approachCoords = [
        [x - 1, y + 1],
        [x + 1, y + 1],
        [x, y + 2],
      ];
      let hasApproach = false;
      for (const [ax, ay] of approachCoords) {
        if (ax < 1 || ay < 1 || ax >= cols - 1 || ay >= rows - 1) continue;
        const at = tiles[ay]?.[ax];
        if (!at || at.object) continue;
        if (noRoadSet.has(`${ax},${ay}`)) continue;
        hasApproach = true;
        break;
      }
      if (!hasApproach) return false;
    }
    return true;
  };

  const pickBuildingPoint = (minSpacing = 4, preferMinX = 2, preferMaxX = cols - 3) => {
    for (let tries = 0; tries < 280; tries++) {
      const x = randInt(preferMinX, preferMaxX);
      const y = randInt(2, rows - 4);
      if (
        canPlaceSouthEntranceBuilding(x, y, {
          minSpacing,
          checkApproach: true,
          checkSouthVisualClear: true,
          maxY: rows - 4,
        })
      ) {
        return { x, y };
      }
    }
    for (let y = 2; y <= rows - 4; y++) {
      for (let x = 2; x <= cols - 3; x++) {
        if (
          canPlaceSouthEntranceBuilding(x, y, {
            minSpacing: 0,
            checkApproach: true,
            checkSouthVisualClear: true,
            maxY: rows - 4,
          })
        ) {
          return { x, y };
        }
      }
    }
    for (let y = 2; y <= rows - 3; y++) {
      for (let x = 2; x <= cols - 3; x++) {
        if (canPlaceSouthEntranceBuilding(x, y, { minSpacing: 0, checkApproach: true })) {
          return { x, y };
        }
      }
    }
    for (let y = 2; y <= rows - 3; y++) {
      for (let x = 2; x <= cols - 3; x++) {
        if (canPlaceSouthEntranceBuilding(x, y, { minSpacing: 0 })) {
          return { x, y };
        }
      }
    }
    return null;
  };

  const pickPoint = (minSpacing = 4, preferMinX = 2, preferMaxX = cols - 3) => {
    for (let tries = 0; tries < 260; tries++) {
      const x = randInt(preferMinX, preferMaxX);
      const y = randInt(2, rows - 4);
      if (isFreeNear(x, y, minSpacing)) return { x, y };
    }
    for (let y = 2; y < rows - 3; y++) {
      for (let x = 2; x < cols - 2; x++) {
        if (!tiles[y][x].object && !reservedEntranceSet.has(`${x},${y}`) && !noRoadSet.has(`${x},${y}`)) return { x, y };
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

  if (hasExitPortal) {
    placeObject(portal.x, portal.y, {
      id: makeId('obj'),
      type: OBJECT_TYPES.PORTAL,
      label: 'Портал выхода',
      desc: 'Выносит героев, опыт и все предметы, которые они несут при себе',
    });
  }

  // Вместо алтаря поддержки — стартовое жилище существ выбранной фракции (как в HoMM3)
  const playerCastleFaction = CASTLE_FACTIONS[extraConfig?.castleFaction] ? extraConfig.castleFaction : DEFAULT_CASTLE_FACTION;
  const playerFactionMeta = getCastleFactionMeta(playerCastleFaction);
  const nearDwellType = playerFactionMeta.starterUnitId || 'militia';
  const nearDwellDef = DWELLING_DEFS[nearDwellType] || { label: 'Казармы ополчения', weeklyGrowth: 6, startStock: 5 };
  const nearDwellTpl = SUPPORT_UNIT_TYPES[nearDwellType];
  placeObject(nearDwellPos.x, nearDwellPos.y, {
    id: makeId('dwell'),
    type: OBJECT_TYPES.DWELLING,
    label: nearDwellDef.label,
    unitTypeId: nearDwellType,
    unitName: nearDwellTpl?.name || 'Ополченец',
    unitCost: nearDwellTpl?.cost || 45,
    stock: nearDwellDef.startStock,
    weeklyGrowth: nearDwellDef.weeklyGrowth,
  });
  noRoadSet.add(`${nearDwellPos.x},${nearDwellPos.y}`);
  reservedEntranceSet.add(`${nearDwellPos.x},${nearDwellPos.y + 1}`);

  const prelimRivalCount =
    prelimGoalType === 'rival'
      ? Math.max(1, Array.isArray(extraConfig?.rivals) ? extraConfig.rivals.length : extraConfig?.rival ? 1 : 0)
      : 0;
  const totalCastlesToPlace = Math.max(sizeSpec.castles, prelimRivalCount > 0 ? 1 + prelimRivalCount : sizeSpec.castles);

  // Замки (первичный замок всегда в зоне досягаемости героя в первый день!)
  const castlePositions = [];
  const castleMetaList = [];
  let primaryCastleId = null;
  for (let i = 0; i < totalCastlesToPlace; i++) {
    let pos;
    if (i === 0) {
      // BASE_MOVE_POINTS = 15 (дорога 0.75/клетка, луг 1.0/клетка).
      // Держим первичный замок в пределах 6–9 клеток от старта, чтобы гарантированно дойти в День 1.
      const preferredOffsets = [
        [7, 0], [8, 0], [6, 1], [6, -1], [7, 1], [7, -1],
        [8, 1], [8, -1], [6, 2], [6, -2], [7, 2], [7, -2],
        [5, 0], [9, 0], [5, 2], [5, -2],
      ];
      let found = null;
      for (const [dx, dy] of preferredOffsets) {
        const cx = Math.max(2, Math.min(cols - 3, start.x + dx));
        const cy = Math.max(2, Math.min(rows - 3, start.y + dy));
        if (cx === start.x && cy === start.y) continue;
        if (Math.abs(cx - start.x) <= 1 && cy - start.y >= 0 && cy - start.y <= 2) continue;
        if (cx === nearDwellPos.x && cy === nearDwellPos.y) continue;
        if (Math.abs(cx - nearDwellPos.x) <= 1 && cy - nearDwellPos.y >= 0 && cy - nearDwellPos.y <= 2) continue;
        if (cx === portal.x && cy === portal.y) continue;
        if (Math.abs(cx - portal.x) <= 1 && cy - portal.y >= 0 && cy - portal.y <= 2) continue;
        if (!canPlaceSouthEntranceBuilding(cx, cy, { isCastle: true, checkApproach: true, maxY: rows - 4 })) continue;
        if (Math.hypot(cx - start.x, cy - start.y) < 4) continue;
        found = { x: cx, y: cy };
        break;
      }
      pos = found || {
        x: Math.max(2, Math.min(cols - 3, start.x + 7)),
        y: Math.max(2, Math.min(rows - 4, start.y)),
      };
      // Расчищаем коридор от старта к южным воротам первичного замка
      const gateTargetY = Math.min(rows - 2, pos.y + 1);
      const steps = Math.max(Math.abs(pos.x - start.x), Math.abs(gateTargetY - start.y), 1);
      for (let s = 0; s <= steps; s++) {
        const rx = Math.round(start.x + ((pos.x - start.x) * s) / steps);
        const ry = Math.round(start.y + ((gateTargetY - start.y) * s) / steps);
        if (rx >= 0 && ry >= 0 && rx < cols && ry < rows && !isPassable(tiles[ry][rx])) {
          tiles[ry][rx].type = TILE_TYPES.GRASS;
        }
      }
    } else {
      const minX = Math.max(6, Math.floor(cols * (0.18 + (i / Math.max(1, sizeSpec.castles)) * 0.58)));
      const maxX = Math.min(cols - 5, Math.max(minX + 4, Math.floor(cols * (0.3 + (i / Math.max(1, sizeSpec.castles)) * 0.58))));
      const minSpacing = Math.max(5, Math.floor(cols * 0.14));
      const isValidCastleSpot = (cand) => {
        if (!cand) return false;
        if (!canPlaceSouthEntranceBuilding(cand.x, cand.y, { isCastle: true, checkApproach: true, maxY: rows - 4 })) return false;
        if (Math.abs(cand.x - nearDwellPos.x) <= 2 && Math.abs(cand.y - nearDwellPos.y) <= 2) return false;
        if (Math.abs(cand.x - portal.x) <= 2 && Math.abs(cand.y - portal.y) <= 2) return false;
        if (Math.abs(cand.x - start.x) <= 2 && Math.abs(cand.y - start.y) <= 2) return false;
        for (const prev of castlePositions) {
          if (Math.abs(cand.x - prev.x) <= 3 && Math.abs(cand.y - prev.y) <= 4) return false;
        }
        return true;
      };
      let picked = null;
      for (let tries = 0; tries < 220; tries++) {
        const cand = pickPoint(minSpacing, minX, maxX);
        if (isValidCastleSpot(cand)) {
          picked = cand;
          break;
        }
      }
      if (!picked) {
        for (let y = 2; y <= rows - 4 && !picked; y++) {
          for (let x = 2; x <= cols - 3 && !picked; x++) {
            const cand = { x, y };
            if (!noRoadSet.has(`${x},${y}`) && isValidCastleSpot(cand)) picked = cand;
          }
        }
      }
      pos = picked || pickPoint(minSpacing, minX, maxX);
    }
    pos.y = Math.max(2, Math.min(rows - 4, pos.y));
    castlePositions.push(pos);
    // Замок стоит чуть выше дороги: блокируем 5 клеток вокруг входа (N, E, W, NE, NW), вход строго с юга (x, y + 1)
    noRoadSet.add(`${pos.x},${pos.y}`);
    noRoadSet.add(`${pos.x - 1},${pos.y}`);
    noRoadSet.add(`${pos.x + 1},${pos.y}`);
    noRoadSet.add(`${pos.x},${pos.y - 1}`);
    noRoadSet.add(`${pos.x - 1},${pos.y - 1}`);
    noRoadSet.add(`${pos.x + 1},${pos.y - 1}`);
    reservedEntranceSet.add(`${pos.x},${pos.y + 1}`);
    reservedEntranceSet.add(`${pos.x},${pos.y + 2}`);
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = pos.x + dx;
        const cy = pos.y + dy;
        if (cx >= 0 && cy >= 0 && cx < cols && cy < rows) {
          if (!isPassable(tiles[cy][cx])) {
            tiles[cy][cx].type = TILE_TYPES.GRASS;
          }
        }
      }
    }
    const otherFactions = CASTLE_FACTION_IDS.filter((f) => f !== playerCastleFaction);
    const castleFaction =
      i === 0
        ? playerCastleFaction
        : otherFactions[(i - 1) % otherFactions.length] || playerCastleFaction;
    const castleFactionMeta = getCastleFactionMeta(castleFaction);
    const castleNamePool =
      castleFaction === 'undead'
        ? UNDEAD_CASTLE_NAMES
        : castleFaction === 'elemental'
          ? ELEMENTAL_CASTLE_NAMES
          : CASTLE_NAMES;
    const castleId = makeId('castle');
    if (i === 0) primaryCastleId = castleId;
    const isStarterCastleSlot = i === 0 || (prelimRivalCount > 0 && i <= prelimRivalCount);
    const castleMult =
      isStarterCastleSlot
        ? diffSpec.castleMult
        : i === 1
          ? 0.78 * diffSpec.enemyPowerMult
          : Math.min(1.65, 0.96 + (i - 2) * 0.16) * diffSpec.enemyPowerMult;
    const guardBudget = Math.max(40, Math.round(scaledSquadPower * castleMult));
    placeObject(pos.x, pos.y, {
      id: castleId,
      type: OBJECT_TYPES.CASTLE,
      faction: castleFaction,
      factionName: castleFactionMeta.name,
      isPrimaryCastle: i === 0,
      label: `${castleNamePool[i % castleNamePool.length]}${i >= castleNamePool.length ? ` ${i + 1}` : ''}`,
      owner: null,
      captured: false,
      x: pos.x,
      y: pos.y,
      level: 1,
      income: 45,
      upgradeCost: 120,
      townHall: { level: 1, maxLevel: 4 },
      mageGuild: { level: 0, maxLevel: 5 },
      infirmary: { level: 0, maxLevel: 5 },
      garrisonHero: null,
      garrisonSupports: [],
      dwellings: createDefaultCastleDwellings(castleFaction),
      enemy: i === 0 ? null : buildEnemyGroup(guardBudget, true, i, castleFaction),
      lootLevel: lootLevel + Math.min(3, i),
    });
    castleMetaList.push({ x: pos.x, y: pos.y, faction: castleFaction });
  }

  // Узлы для минимального остовного дерева (MST) — дороги идут к ЮЖНЫМ воротам замков, а не сквозь замки
  const roadNodes = [
    { x: start.x, y: start.y, kind: 'start' },
    { x: nearDwellPos.x, y: Math.min(rows - 1, nearDwellPos.y + 1), kind: 'dwelling' },
    ...castlePositions.map((cp) => ({ x: cp.x, y: Math.min(rows - 2, cp.y + 1), kind: 'castle_gate' })),
    ...(hasExitPortal ? [{ x: portal.x, y: portal.y, kind: 'portal' }] : []),
  ];
  const roadSet = new Set();
  const roadPaths = [];

  const findFreeNearTile = (bx, by) => {
    const sx = Math.max(2, Math.min(cols - 3, bx));
    const sy = Math.max(2, Math.min(rows - 4, by));
    if (!tiles[sy][sx].object && !reservedEntranceSet.has(`${sx},${sy}`) && !noRoadSet.has(`${sx},${sy}`)) return { x: sx, y: sy };
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const cx = sx + dx;
          const cy = sy + dy;
          if (
            cx >= 2 && cy >= 2 && cx < cols - 2 && cy < rows - 3 &&
            !tiles[cy][cx].object &&
            !reservedEntranceSet.has(`${cx},${cy}`) &&
            !noRoadSet.has(`${cx},${cy}`)
          ) {
            return { x: cx, y: cy };
          }
        }
      }
    }
    return pickPoint(3);
  };

  // Шахты — вход строго с юга (x, y + 1); запоминаем для расстановки охраны и проверок проходимости
  const minePositions = [];
  const woodMineDef = MINE_RESOURCE_DEFS.find((d) => d.resource === 'wood') || MINE_RESOURCE_DEFS[1];
  const stoneMineDef = MINE_RESOURCE_DEFS.find((d) => d.resource === 'metal') || MINE_RESOURCE_DEFS[2];
  const isNearAnyCastleWall = (tx, ty) => {
    for (const cp of castlePositions) {
      if (Math.abs(tx - cp.x) <= 1 && ty >= cp.y - 1 && ty <= cp.y) return true;
    }
    return false;
  };
  const isNearAnyCastleEntrance = (tx, ty) => {
    for (const cp of castlePositions) {
      if (Math.abs(tx - cp.x) <= 1 && Math.abs(ty - cp.y) <= 2) return true;
    }
    return false;
  };
  const placeMineAt = (pos, mineDef, { isStarter = false, castleIndex = null, label = null } = {}) => {
    const mx = Math.max(2, Math.min(cols - 3, pos.x));
    const my = Math.max(2, Math.min(rows - 3, pos.y));
    noRoadSet.add(`${mx},${my}`);
    reservedEntranceSet.add(`${mx},${my + 1}`);
    if (my + 1 < rows && !isPassable(tiles[my + 1][mx])) {
      tiles[my + 1][mx].type = TILE_TYPES.GRASS;
    }
    placeObject(mx, my, {
      id: makeId('mine'),
      type: OBJECT_TYPES.MINE,
      resource: mineDef.resource,
      label: label || mineDef.label,
      owner: null,
      captured: false,
      income: mineDef.resource === 'gold' ? 45 + (minePositions.length % 2) * 15 : mineDef.income,
    });
    minePositions.push({ x: mx, y: my, resource: mineDef.resource, castleIndex, isStarter });
    return { x: mx, y: my };
  };
  const findMinePosForCastle = (cp, minDist = 15, maxDist = 25) => {
    const tiers = [
      { minMineSpacing: 4, requirePassable: true, minStartPortal: 4, avoidCastleEntrance: true },
      { minMineSpacing: 3, requirePassable: true, minStartPortal: 3, avoidCastleEntrance: true },
      { minMineSpacing: 2, requirePassable: true, minStartPortal: 2, avoidCastleEntrance: true },
      { minMineSpacing: 2, requirePassable: false, minStartPortal: 2, avoidCastleEntrance: true },
      { minMineSpacing: 1, requirePassable: false, minStartPortal: 1, avoidCastleEntrance: false },
    ];
    for (const tier of tiers) {
      const candidates = [];
      for (let cy = 2; cy <= rows - 3; cy++) {
        for (let cx = 2; cx <= cols - 3; cx++) {
          const dist = Math.hypot(cx - cp.x, cy - cp.y);
          if (dist < minDist || dist > maxDist) continue;
          const tile = tiles[cy]?.[cx];
          const southTile = tiles[cy + 1]?.[cx];
          if (!tile || !southTile) continue;
          if (
            !canPlaceSouthEntranceBuilding(cx, cy, {
              minSpacing: tier.minStartPortal,
              checkApproach: tier.avoidCastleEntrance,
              checkSouthVisualClear: tier.avoidCastleEntrance,
            })
          ) {
            continue;
          }
          if (isNearAnyCastleWall(cx, cy) || isNearAnyCastleWall(cx, cy + 1)) continue;
          if (tier.avoidCastleEntrance && (isNearAnyCastleEntrance(cx, cy) || isNearAnyCastleEntrance(cx, cy + 1))) continue;
          if (tier.requirePassable && (!isPassable(tile) || !isPassable(southTile))) continue;
          let tooClose = false;
          for (const mp of minePositions) {
            if (Math.hypot(cx - mp.x, cy - mp.y) < tier.minMineSpacing) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;
          candidates.push({ x: cx, y: cy, dist });
        }
      }
      if (candidates.length > 0) {
        // Предпочитаем середину диапазона 15–25 и более просторные участки рядом с другими шахтами
        const scored = candidates.map((c) => {
          let nearestMine = 30;
          for (const mp of minePositions) {
            nearestMine = Math.min(nearestMine, Math.hypot(c.x - mp.x, c.y - mp.y));
          }
          const score = nearestMine * 1.4 - Math.abs(c.dist - (minDist + maxDist) * 0.5) * 0.35 + Math.random() * 2.5;
          return { x: c.x, y: c.y, score };
        });
        scored.sort((a, b) => b.score - a.score);
        const topPool = scored.slice(0, Math.max(1, Math.min(12, Math.ceil(scored.length * 0.2))));
        const pick = topPool[randInt(0, topPool.length - 1)];
        return { x: pick.x, y: pick.y };
      }
    }
    return null;
  };

  // Стартовый золотой рудник у входа
  if (sizeSpec.mines > 0) {
    const sx = Math.max(2, Math.min(cols - 3, start.x + randInt(3, 5)));
    const sy = Math.max(2, Math.min(rows - 4, start.y - randInt(2, 4)));
    let starterPos = null;
    for (let r = 0; r <= 6 && !starterPos; r++) {
      for (let dy = -r; dy <= r && !starterPos; dy++) {
        for (let dx = -r; dx <= r && !starterPos; dx++) {
          const cx = sx + dx;
          const cy = sy + dy;
          if (canPlaceSouthEntranceBuilding(cx, cy, { checkApproach: true, checkSouthVisualClear: true })) {
            starterPos = { x: cx, y: cy };
          }
        }
      }
    }
    if (!starterPos) starterPos = pickBuildingPoint(2);
    if (starterPos) {
      const placedStarter = placeMineAt(starterPos, MINE_RESOURCE_DEFS[0], {
        isStarter: true,
        label: 'Старая золотая шахта',
      });
      roadNodes.push({ x: placedStarter.x, y: Math.min(rows - 2, placedStarter.y + 1), kind: 'mine_gate' });
    }
  }

  // Рядом с каждым городом гарантируем лесопилку (wood) и рудную/каменную шахту (metal) неподалёку (5–10 клеток) с дорогами от замка
  const castleMineLinks = [];
  for (let ci = 0; ci < castlePositions.length; ci++) {
    const cp = castlePositions[ci];
    const woodPos = findMinePosForCastle(cp, 5, 10) || findMinePosForCastle(cp, 4, 14);
    if (woodPos) {
      const placedWood = placeMineAt(woodPos, woodMineDef, { castleIndex: ci });
      const woodGate = { x: placedWood.x, y: Math.min(rows - 2, placedWood.y + 1), kind: 'mine_gate' };
      roadNodes.push(woodGate);
      castleMineLinks.push({ castleIndex: ci, mine: placedWood, gate: woodGate });
    }
    const stonePos = findMinePosForCastle(cp, 5, 10) || findMinePosForCastle(cp, 4, 14);
    if (stonePos) {
      const placedStone = placeMineAt(stonePos, stoneMineDef, { castleIndex: ci });
      const stoneGate = { x: placedStone.x, y: Math.min(rows - 2, placedStone.y + 1), kind: 'mine_gate' };
      roadNodes.push(stoneGate);
      castleMineLinks.push({ castleIndex: ci, mine: placedStone, gate: stoneGate });
    }
  }

  // Гарантируем хотя бы одну шахту каждого ресурса (gold, wood, metal, sulfur, crystals, mercury, gems)
  let extraPlaced = 0;
  for (const mineDef of MINE_RESOURCE_DEFS) {
    if (minePositions.some((mp) => mp.resource === mineDef.resource)) continue;
    const pos = pickBuildingPoint(4);
    if (!pos) continue;
    placeMineAt(pos, mineDef);
    extraPlaced += 1;
  }

  // Дополнительные шахты (сверх обязательного минимума по одной на ресурс)
  const extraMineCount = Math.max(0, sizeSpec.mines - 1 - extraPlaced);
  for (let i = 0; i < extraMineCount; i++) {
    const pos = pickBuildingPoint(4);
    if (!pos) continue;
    const mineDef = MINE_RESOURCE_DEFS[(i + 3) % MINE_RESOURCE_DEFS.length];
    placeMineAt(pos, mineDef);
  }

  // Рядом с каждой шахтой кладём 2–3 кучки её ресурса (не перекрывая саму шахту и её южный вход с охраной)
  const RESOURCE_PILE_LABELS = {
    gold: 'Золотой клад',
    wood: 'Кучка дерева',
    metal: 'Залежь металла',
    sulfur: 'Кучка серы',
    crystals: 'Самородки хрусталя',
    mercury: 'Флакон ртути',
    gems: 'Россыпь самоцветов',
  };
  const pileOffsetsNearMine = [];
  for (let r = 1; r <= 3; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        // Оставляем южный вход (0, +1) свободным под охрану шахты
        if (dx === 0 && dy === 1) continue;
        pileOffsetsNearMine.push({ dx, dy, dist: Math.hypot(dx, dy) });
      }
    }
  }
  pileOffsetsNearMine.sort((a, b) => a.dist - b.dist || Math.random() - 0.5);

  const placedMinePilePositions = [];
  for (const mp of minePositions) {
    const resKey = mp.resource || 'gold';
    const targetPiles = randInt(2, 3);
    let placedForMine = 0;
    for (let pass = 0; pass < 2 && placedForMine < targetPiles; pass++) {
      const requirePassable = pass === 0;
      const shuffledOffsets = pileOffsetsNearMine
        .slice()
        .sort((a, b) => a.dist - b.dist + (Math.random() - 0.5) * 1.4);
      for (const off of shuffledOffsets) {
        if (placedForMine >= targetPiles) break;
        const px = mp.x + off.dx;
        const py = mp.y + off.dy;
        if (px < 1 || py < 1 || px >= cols - 1 || py >= rows - 1) continue;
        const t = tiles[py]?.[px];
        if (!t || t.object) continue;
        if (reservedEntranceSet.has(`${px},${py}`)) continue;
        if (isNearAnyCastleWall(px, py)) continue;
        if (px === start.x && py === start.y) continue;
        if (px === portal.x && py === portal.y) continue;
        if (requirePassable && !isPassable(t)) continue;
        if (!isPassable(t)) t.type = TILE_TYPES.GRASS;
        const amount =
          resKey === 'gold'
            ? randInt(40, 85)
            : resKey === 'wood' || resKey === 'metal'
              ? randInt(2, 4)
              : randInt(1, 2);
        placeObject(px, py, {
          id: makeId('res'),
          type: OBJECT_TYPES.GOLD_PILE,
          resource: resKey,
          amount,
          gold: resKey === 'gold' ? amount : 0,
          label: RESOURCE_PILE_LABELS[resKey] || 'Ресурсы',
          collected: false,
        });
        placedMinePilePositions.push({ x: px, y: py });
        placedForMine += 1;
      }
    }
  }

  // Жилища существ (HoMM3 dwellings)
  const dwellingTypes =
    playerCastleFaction === 'undead'
      ? ['ud_zombie', 'ud_wraith', 'ud_vampire', 'ud_skeleton', 'hex_acolyte', 'banner_guard', 'archer_servant']
      : playerCastleFaction === 'elemental'
        ? ['el_air', 'el_water', 'el_earth', 'el_pixie', 'archer_servant', 'hex_acolyte', 'banner_guard']
        : ['archer_servant', 'swordsman', 'royal_griffin', 'banner_guard', 'iron_squire', 'hex_acolyte', 'militia'];
  const FACTION_DWELLING_POOLS = {
    human: ['militia', 'archer_servant', 'swordsman', 'royal_griffin', 'banner_guard', 'iron_squire'],
    undead: ['ud_skeleton', 'ud_zombie', 'ud_wraith', 'ud_vampire', 'hex_acolyte'],
    elemental: ['el_pixie', 'el_air', 'el_water', 'el_earth'],
  };
  const nearCastleRadius = Math.max(14, Math.round(Math.max(cols, rows) * 0.25));
  const pickNearestCastleFaction = (x, y) => {
    let best = null;
    let bestDist = Infinity;
    for (const c of castleMetaList) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best && bestDist <= nearCastleRadius ? best.faction : null;
  };
  const poiList = [];
  const dwellingPositions = [nearDwellPos];
  const isNearCastleWall = (tx, ty) => {
    for (const cp of castlePositions) {
      if (Math.abs(tx - cp.x) <= 1 && ty >= cp.y - 1 && ty <= cp.y) return true;
    }
    return false;
  };
  const pickDwellingPos = (preferNear) => {
    if (preferNear) {
      const sx = Math.max(2, Math.min(cols - 3, start.x + randInt(3, 6)));
      const sy = Math.max(2, Math.min(rows - 4, start.y + randInt(2, 5)));
      for (let r = 0; r <= 6; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const cx = sx + dx;
            const cy = sy + dy;
            if (
              canPlaceSouthEntranceBuilding(cx, cy, { checkApproach: true, checkSouthVisualClear: true }) &&
              !isNearCastleWall(cx, cy) &&
              !isNearCastleWall(cx, Math.min(rows - 1, cy + 1))
            ) {
              return { x: cx, y: cy };
            }
          }
        }
      }
    }
    return pickBuildingPoint(4);
  };
  for (let i = 0; i < sizeSpec.dwellings; i++) {
    const pos = pickDwellingPos(i === 0);
    if (!pos) continue;
    const nearbyFaction = pickNearestCastleFaction(pos.x, pos.y);
    const factionPool = nearbyFaction ? FACTION_DWELLING_POOLS[nearbyFaction] : null;
    const utId =
      factionPool && factionPool.length > 0 && Math.random() < 0.8
        ? pick(factionPool)
        : dwellingTypes[i % dwellingTypes.length];
    const def = DWELLING_DEFS[utId] || { label: 'Застава', weeklyGrowth: 2, startStock: 2 };
    const tpl = SUPPORT_UNIT_TYPES[utId];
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
    noRoadSet.add(`${pos.x},${pos.y}`);
    reservedEntranceSet.add(`${pos.x},${pos.y + 1}`);
    dwellingPositions.push(pos);
    const entryY = Math.min(rows - 1, pos.y + 1);
    if (i === 0) roadNodes.push({ x: pos.x, y: entryY, kind: 'dwelling' });
    else poiList.push({ x: pos.x, y: pos.y, kind: 'dwelling', priority: 0.88 });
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
    poiList.push({ x: pos.x, y: pos.y, kind: 'shrine', priority: 0.9 });
  }

  // Сундуки (как в HoMM3: в 80% случаев предлагают 2 награды на выбор: золото, ресурсы, существа или фиксированный опыт 1→2 ур.)
  const fixedChestXp = xpToNextLevel(1);
  const chestCreaturePool =
    playerCastleFaction === 'undead'
      ? [
          { typeId: 'ud_skeleton', min: 4, max: 6 },
          { typeId: 'ud_zombie', min: 2, max: 4 },
          { typeId: 'ud_wraith', min: 1, max: 2 },
          { typeId: 'ud_vampire', min: 1, max: 1 },
          { typeId: 'hex_acolyte', min: 1, max: 2 },
        ]
      : playerCastleFaction === 'elemental'
        ? [
            { typeId: 'el_pixie', min: 4, max: 6 },
            { typeId: 'el_air', min: 2, max: 4 },
            { typeId: 'el_water', min: 1, max: 2 },
            { typeId: 'el_earth', min: 1, max: 1 },
            { typeId: 'hex_acolyte', min: 1, max: 2 },
          ]
        : [
            { typeId: 'militia', min: 3, max: 5 },
            { typeId: 'archer_servant', min: 2, max: 3 },
            { typeId: 'banner_guard', min: 1, max: 2 },
            { typeId: 'iron_squire', min: 1, max: 2 },
            { typeId: 'royal_griffin', min: 1, max: 2 },
          ];
  const rareKeys = ['sulfur', 'crystals', 'mercury', 'gems'];
  const buildChestOption = (kind) => {
    if (kind === 'gold') {
      const amount = randInt(9, 18) * 10;
      return { kind: 'gold', amount, label: `+${amount} золота` };
    }
    if (kind === 'resources') {
      const res = {};
      if (Math.random() < 0.55) {
        res.wood = randInt(2, 4);
        res.metal = randInt(1, 3);
      } else {
        const k1 = pick(rareKeys);
        const k2 = pick(rareKeys.filter((k) => k !== k1));
        res[k1] = randInt(1, 2);
        if (Math.random() < 0.6) res[k2] = 1;
      }
      return { kind: 'resources', resources: res, label: 'Ресурсы' };
    }
    if (kind === 'creatures') {
      const spec = pick(chestCreaturePool);
      const count = randInt(spec.min, spec.max);
      const tpl = SUPPORT_UNIT_TYPES[spec.typeId];
      return {
        kind: 'creatures',
        unitTypeId: spec.typeId,
        unitName: tpl?.name || 'Боец',
        count,
        label: `${tpl?.name || 'Боец'} ×${count}`,
      };
    }
    return { kind: 'xp', amount: fixedChestXp, label: `+${fixedChestXp} опыта (1→2 ур.)` };
  };
  const allChestKinds = ['gold', 'resources', 'creatures', 'xp'];
  for (let i = 0; i < sizeSpec.chests; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 2, start.x + 2), y: Math.max(2, start.y - 1) }
        : pickPoint(3);
    if (tiles[pos.y][pos.x].object || reservedEntranceSet.has(`${pos.x},${pos.y}`)) continue;
    const distNorm = Math.hypot(pos.x - start.x, pos.y - start.y) / Math.max(1, Math.hypot(cols, rows));
    const isChoice = i === 0 ? true : Math.random() < 0.8;
    const k1 = pick(allChestKinds);
    const k2 = pick(allChestKinds.filter((k) => k !== k1));
    const options = isChoice ? [buildChestOption(k1), buildChestOption(k2)] : null;
    const artifact = isChoice ? null : generateItem(lootLevel + (distNorm > 0.5 ? 1 : 0));
    placeObject(pos.x, pos.y, {
      id: makeId('chest'),
      type: OBJECT_TYPES.CHEST,
      label: i === 0 ? 'Походный сундук' : isChoice ? 'Сундук с сокровищами' : 'Сундук с артефактом',
      isChoice,
      options,
      item: artifact,
      instantReward: null,
      gold: 0,
      opened: false,
    });
    if (i > 0) poiList.push({ x: pos.x, y: pos.y, kind: 'chest', priority: 0.95 });
  }

  // Кучки золота / ресурсов
  for (let i = 0; i < sizeSpec.goldPiles; i++) {
    const pos =
      i === 0
        ? { x: Math.min(cols - 2, start.x + 1), y: Math.min(rows - 2, start.y + 2) }
        : pickPoint(3);
    if (tiles[pos.y][pos.x].object || reservedEntranceSet.has(`${pos.x},${pos.y}`)) continue;
    placeObject(pos.x, pos.y, {
      id: makeId('gold'),
      type: OBJECT_TYPES.GOLD_PILE,
      label: 'Золотой клад',
      gold: randInt(35, 75),
      collected: false,
    });
    if (i > 0) poiList.push({ x: pos.x, y: pos.y, kind: 'gold', priority: 0.86 });
  }

  // Целевое количество отрядов охраны (проходы + охрана точек интереса + патрули)
  const wanderingEnemyCount = Math.max(
    diffId,
    Math.round(sizeSpec.enemies * (diffSpec.enemyCountMult || 1))
  );
  const placedGuardPositions = [];
  const castleWallInv = [
    [0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1],
  ];
  const isBlockedByCastleWall = (x, y) => {
    for (let i = 0; i < castleWallInv.length; i++) {
      const [dx, dy] = castleWallInv[i];
      const o = tiles[y + dy]?.[x + dx]?.object;
      if (o && o.type === OBJECT_TYPES.CASTLE) return true;
    }
    return false;
  };
  const rivalSpawnAnchors = [];
  const spawnEnemyAt = (ex, ey, distFactorOverride = null) => {
    if (ex < 1 || ey < 1 || ex >= cols - 1 || ey >= rows - 1) return false;
    const t = tiles[ey][ex];
    if (!t || t.object) return false;
    if (ex === start.x && ey === start.y) return false;
    if (isBlockedByCastleWall(ex, ey)) return false;
    if (!isPassable(t)) t.type = TILE_TYPES.GRASS;
    let anchorX = start.x;
    let anchorY = start.y;
    let anchorRating = scaledSquadPower;
    let bestAnchorDist = Math.hypot(ex - start.x, ey - start.y);
    for (let i = 0; i < rivalSpawnAnchors.length; i++) {
      const ra = rivalSpawnAnchors[i];
      const d = Math.hypot(ex - ra.x, ey - ra.y);
      if (d < bestAnchorDist) {
        bestAnchorDist = d;
        anchorX = ra.x;
        anchorY = ra.y;
        anchorRating = ra.rating;
      }
    }
    const distNorm = Math.hypot(ex - anchorX, ey - anchorY) / Math.max(1, Math.hypot(cols, rows));
    const distFactor = (distFactorOverride ?? (0.42 + distNorm * 0.76)) * diffSpec.enemyPowerMult;
    const group = buildEnemyGroup(Math.max(32, Math.round(anchorRating * distFactor)), false);
    t.object = {
      id: makeId('enemy'),
      type: OBJECT_TYPES.ENEMY,
      label: group.name,
      enemy: group,
      lootLevel: lootLevel + (distNorm > 0.55 ? 1 : 0),
      goldReward: Math.round((32 + group.power * 0.45) * diffSpec.goldRewardMult),
      cleared: false,
    };
    placedGuardPositions.push({ x: ex, y: ey });
    return true;
  };

  const initialSlotOrder = Array(MAX_EXPEDITION_UNITS).fill(null);
  const placedHeroIds = new Set();
  const placedSupIds = new Set();
  if (Array.isArray(extraConfig?.slotOrder)) {
    const heroById = new Map(clonedHeroes.map((h) => [h.id, h]));
    const supByType = new Map();
    for (const s of clonedSupport) {
      if (!supByType.has(s.typeId)) supByType.set(s.typeId, []);
      supByType.get(s.typeId).push(s);
    }
    for (let i = 0; i < MAX_EXPEDITION_UNITS; i++) {
      const tok = extraConfig.slotOrder[i];
      if (typeof tok !== 'string') continue;
      if (tok.startsWith('hero:')) {
        const hid = tok.slice(5);
        if (heroById.has(hid) && !placedHeroIds.has(hid)) {
          initialSlotOrder[i] = `hero:${hid}`;
          placedHeroIds.add(hid);
        }
      } else if (tok.startsWith('support:')) {
        const key = tok.slice(8);
        const byId = clonedSupport.find((s) => s.id === key && !placedSupIds.has(s.id));
        const byType = byId || (supByType.get(key) || []).find((s) => !placedSupIds.has(s.id));
        if (byType) {
          initialSlotOrder[i] = `support:${byType.id}`;
          placedSupIds.add(byType.id);
        }
      }
    }
  }
  const placeInitialFree = (tok) => {
    const idx = initialSlotOrder.findIndex((v) => v === null);
    if (idx !== -1) initialSlotOrder[idx] = tok;
  };
  for (const h of clonedHeroes) {
    if (!placedHeroIds.has(h.id)) {
      placedHeroIds.add(h.id);
      placeInitialFree(`hero:${h.id}`);
    }
  }
  for (const s of clonedSupport) {
    if (!placedSupIds.has(s.id)) {
      placedSupIds.add(s.id);
      placeInitialFree(`support:${s.id}`);
    }
  }
  const heroMapInit = new Map(clonedHeroes.map((h) => [h.id, h]));
  const supMapInit = new Map(clonedSupport.map((s) => [s.id, s]));
  const orderedHeroes = [];
  const orderedSupports = [];
  for (const tok of initialSlotOrder) {
    if (!tok) continue;
    if (tok.startsWith('hero:')) {
      const h = heroMapInit.get(tok.slice(5));
      if (h) orderedHeroes.push(h);
    } else if (tok.startsWith('support:')) {
      const s = supMapInit.get(tok.slice(8));
      if (s) orderedSupports.push(s);
    }
  }
  for (const h of clonedHeroes) if (!orderedHeroes.includes(h)) orderedHeroes.push(h);
  for (const s of clonedSupport) if (!orderedSupports.includes(s)) orderedSupports.push(s);

  const primarySquadId = makeId('sq');
  const leadName = orderedHeroes[0]?.name || 'Отряд';
  const primarySquad = {
    id: primarySquadId,
    name: leadName,
    owner: 'p1',
    x: start.x,
    y: start.y,
    movePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(orderedHeroes).mapSpeed,
    maxMovePoints: BASE_MOVE_POINTS + getSquadGlobalBonuses(orderedHeroes).mapSpeed,
    heroes: orderedHeroes,
    supportUnits: orderedSupports,
    slotOrder: initialSlotOrder,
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
      { x: Math.max(2, cols - 4), y: Math.max(2, Math.floor(rows * 0.22)) },
      { x: Math.max(2, Math.floor(cols * 0.3)), y: Math.max(2, rows - 4) },
      { x: Math.max(2, Math.floor(cols * 0.65)), y: Math.max(2, Math.floor(rows * 0.55)) },
      { x: Math.max(2, Math.floor(cols * 0.55)), y: Math.max(2, Math.floor(rows * 0.14)) },
      { x: Math.max(2, Math.floor(cols * 0.78)), y: Math.max(2, Math.floor(rows * 0.78)) },
      { x: Math.max(2, Math.floor(cols * 0.28)), y: Math.max(2, Math.floor(rows * 0.18)) },
      { x: Math.max(2, Math.floor(cols * 0.85)), y: Math.max(2, Math.floor(rows * 0.45)) },
      { x: Math.max(2, Math.floor(cols * 0.5)), y: Math.max(2, Math.floor(rows * 0.86)) },
      { x: Math.max(2, Math.floor(cols * 0.42)), y: Math.max(2, Math.floor(rows * 0.42)) },
      { x: Math.max(2, Math.floor(cols * 0.68)), y: Math.max(2, Math.floor(rows * 0.28)) },
      { x: Math.max(2, Math.floor(cols * 0.38)), y: Math.max(2, Math.floor(rows * 0.7)) },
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

  let goalMeta = {
    type: 'extract',
    total: diffId,
    defeated: 0,
    label: `Выбраться через портал (боёв: ${diffId})`,
  };
  const rivalFactions = [];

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
    roadNodes.push({ x: p2Pos.x, y: p2Pos.y, kind: 'p2_start' });
    goalMeta = { type: 'hotseat_rival', total: 1, defeated: 0, label: 'Победить отряд Игрока 2' };
  } else if (goalType === 'rival') {
    const rivalList = Array.isArray(extraConfig?.rivals) && extraConfig.rivals.length > 0
      ? extraConfig.rivals
      : extraConfig?.rival
        ? [extraConfig.rival]
        : [];
    // Подбираем каждому сопернику ближайший стартовый нейтральный замок (кроме самого ближнего к игроку!)
    const sortedByPlayerDist = castlePositions
      .map((cp, ci) => ({ cp, obj: tiles[cp.y]?.[cp.x]?.object, dist: Math.hypot(cp.x - start.x, cp.y - start.y) }))
      .filter((e) => e.obj && e.obj.type === OBJECT_TYPES.CASTLE)
      .sort((a, b) => a.dist - b.dist);
    const reservedCastleIds = new Set(sortedByPlayerDist[0]?.obj?.id ? [sortedByPlayerDist[0].obj.id] : []);

    rivalList.forEach((rival, idx) => {
      if (!rival) return;
      const homeEntry =
        sortedByPlayerDist
          .slice()
          .reverse()
          .find((e) => !reservedCastleIds.has(e.obj.id)) || null;
      if (homeEntry) reservedCastleIds.add(homeEntry.obj.id);

      let rPos = null;
      if (homeEntry) {
        // Спавним бота в 2–4 клетках от его стартового НЕЙТРАЛЬНОГО замка (как игрока — первый замок нужно захватить!)
        const candOffsets = [
          [3, 1], [-3, 1], [1, 3], [2, 2], [-2, 2], [3, 0], [-3, 0], [0, 3], [2, -2], [-2, -2], [1, -3], [0, -3],
        ];
        for (const [ox, oy] of candOffsets) {
          const tx = homeEntry.cp.x + ox;
          const ty = homeEntry.cp.y + oy;
          if (tx < 1 || ty < 1 || tx >= cols - 1 || ty >= rows - 1) continue;
          if (!isPassable(tiles[ty][tx]) || tiles[ty][tx].object) continue;
          if (Math.hypot(tx - start.x, ty - start.y) < 5) continue;
          rPos = { x: tx, y: ty };
          break;
        }
      }
      if (!rPos) rPos = findFarSpawnPoint(idx, rivalList.length);
      if (idx === 0) rivalObjectivePos = rPos;
      revealedGoalPositions.push(rPos);

      const factionId = `ai_${idx}`;
      const color = RIVAL_FACTION_COLORS[idx % RIVAL_FACTION_COLORS.length];
      const rivalClone = clone(rival);
      if (!Array.isArray(rivalClone.heroes)) rivalClone.heroes = [];
      if (!Array.isArray(rivalClone.supportUnits)) rivalClone.supportUnits = [];
      const rHeroes = rivalClone.heroes;
      const rivalBasePower = Math.max(120, Math.round(rivalClone.power || calcSquadPower(rHeroes).total || basePowerBudget));
      rivalClone.basePower = rivalBasePower;
      rivalSpawnAnchors.push({
        x: rPos.x,
        y: rPos.y,
        rating: Math.max(80, Math.round(rivalBasePower * ENEMY_RATING_SCALE)),
        factionId,
      });
      if (homeEntry?.obj) {
        const fairGuard = Math.max(45, Math.round(rivalBasePower * ENEMY_RATING_SCALE * diffSpec.castleMult));
        homeEntry.obj.enemy = buildEnemyGroup(fairGuard, true, 0, homeEntry.obj.faction);
      }
      const totalCount = Math.max(1, rHeroes.length + rivalClone.supportUnits.length);
      const maxMove = BASE_MOVE_POINTS + getSquadGlobalBonuses(rHeroes).mapSpeed;
      const objId = makeId('rival');

      placeObject(rPos.x, rPos.y, {
        id: objId,
        type: OBJECT_TYPES.ENEMY,
        isRivalHeroSquad: true,
        rivalFactionId: factionId,
        factionColor: color,
        goalTarget: true,
        label: `Соперник: ${rival.name}`,
        rival: rivalClone,
        enemy: {
          name: rival.name,
          units: [{ typeId: 'captain', count: Math.min(4, Math.max(1, rHeroes.length)) }],
          totalCount,
          sizeLabel: getStackSizeLabel(totalCount),
          power: rival.power || basePowerBudget,
          statScale: 1,
          scale: 1,
        },
        lootLevel: Math.max(lootLevel, Math.round((rival.power || 200) / 800)),
        goldReward: Math.max(80, rival.rewardMetaGold || 100),
        cleared: false,
      });

      rivalFactions.push({
        id: factionId,
        name: rival.name,
        faction: rivalClone.faction || homeEntry?.obj?.faction || 'human',
        color,
        alive: true,
        defeated: false,
        objId,
        x: rPos.x,
        y: rPos.y,
        homeCastleId: homeEntry?.obj?.id || null,
        movePoints: maxMove,
        maxMovePoints: maxMove,
        localGold: diffSpec.startGold,
        wood: diffSpec.startWood,
        metal: diffSpec.startMetal,
        sulfur: diffSpec.startSulfur || 0,
        crystals: diffSpec.startCrystals || 0,
        mercury: diffSpec.startMercury || 0,
        gems: diffSpec.startGems || 0,
        heroes: rivalClone.heroes,
        supportUnits: rivalClone.supportUnits,
        rival: rivalClone,
        castlesCaptured: 0,
        minesCaptured: 0,
        chestsOpened: 0,
        lastAction: 'Готовится к захвату первого замка',
      });

      if (idx === 0) roadNodes.push({ x: rPos.x, y: rPos.y, kind: 'rival' });
    });
    goalMeta = {
      type: 'rival',
      total: rivalList.length,
      defeated: 0,
      label: rivalList.length === 1 ? 'Победить соперника' : `Победить соперников (${rivalList.length})`,
    };
  } else if (goalType === 'monsters') {
    const countsMap = new Map();
    if (extraConfig?.monsterCounts && typeof extraConfig.monsterCounts === 'object') {
      for (const [mid, rawCnt] of Object.entries(extraConfig.monsterCounts)) {
        const cnt = Math.max(0, Math.floor(Number(rawCnt || 0)));
        if (cnt > 0 && ENEMY_TEMPLATES[mid]) countsMap.set(mid, cnt);
      }
    } else if (Array.isArray(extraConfig?.monsterTargets) && extraConfig.monsterTargets.length > 0) {
      for (const mid of extraConfig.monsterTargets) {
        if (ENEMY_TEMPLATES[mid]) countsMap.set(mid, (countsMap.get(mid) || 0) + 1);
      }
    }
    if (countsMap.size === 0) countsMap.set('elder_dragon', 1);

    const units = Array.from(countsMap.entries()).map(([typeId, count]) => ({ typeId, count }));
    const totalCount = units.reduce((acc, u) => acc + u.count, 0);
    let maxTier = 7;
    let goldReward = 0;
    for (const u of units) {
      const tpl = ENEMY_TEMPLATES[u.typeId] || ENEMY_TEMPLATES.elder_dragon;
      if ((tpl.tier || 7) > maxTier) maxTier = tpl.tier;
      goldReward += (120 + (tpl.tier || 7) * 35) * u.count;
    }
    const singleTpl = units.length === 1 ? ENEMY_TEMPLATES[units[0].typeId] || ENEMY_TEMPLATES.elder_dragon : null;
    const squadLabel = singleTpl
      ? `${singleTpl.name} ×${units[0].count} (ур.${singleTpl.tier})`
      : `Отряд чудищ ×${totalCount} (ур.${maxTier})`;

    const mPos = findFarSpawnPoint(0, 1);
    revealedGoalPositions.push(mPos);
    const objId = makeId('boss');
    const monsterGroup = {
      name: squadLabel,
      units,
      totalCount,
      sizeLabel: `×${totalCount} · ур. ${maxTier}`,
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
      monsterTier: maxTier,
      monsterTypeId: units[0].typeId,
      label: squadLabel,
      enemy: monsterGroup,
      lootLevel: Math.max(lootLevel, maxTier),
      goldReward: Math.round(goldReward),
      cleared: false,
    });
    roadNodes.push({ x: mPos.x, y: mPos.y, kind: 'boss' });
    goalMeta = {
      type: 'monsters',
      total: 1,
      defeated: 0,
      totalCreatures: totalCount,
      targets: [{ id: objId, name: squadLabel, tier: maxTier, count: totalCount, killed: false }],
      label: 'Убийство чудищ (1 отряд 7+ ур.)',
    };
  }

  // Строим минимальное остовное дерево (Prim MST) и прокладываем тракт, огибая корпуса замков и шахт
  const mstEdges = buildRoadMst(roadNodes);
  for (const edge of mstEdges) {
    const poly = carveRoadToTree(tiles, cols, rows, edge.child, edge.parent, roadSet, 0.9, noRoadSet);
    if (poly.length >= 2) {
      roadPaths.push({
        from: { x: edge.parent.x, y: edge.parent.y, kind: edge.parent.kind },
        to: { x: edge.child.x, y: edge.child.y, kind: edge.child.kind },
        points: poly,
      });
    }
  }

  // Короткий прямой подъезд с юга к воротам каждого замка, чтобы замок стоял чуть выше дороги
  for (const cp of castlePositions) {
    const gateY = Math.min(rows - 2, cp.y + 1);
    const approachY = Math.min(rows - 1, cp.y + 2);
    markRoadTile(tiles, cols, rows, cp.x, gateY);
    roadSet.add(`${cp.x},${gateY}`);
    if (approachY !== gateY) {
      markRoadTile(tiles, cols, rows, cp.x, approachY);
      roadSet.add(`${cp.x},${approachY}`);
      roadPaths.push({
        from: { x: cp.x, y: approachY, kind: 'castle_approach' },
        to: { x: cp.x, y: gateY, kind: 'castle_gate' },
        points: [{ x: cp.x + 0.5, y: approachY + 0.5 }, { x: cp.x + 0.5, y: gateY + 0.5 }],
      });
    }
    // Сам тайл замка не является дорогой — визуально замок стоит чуть выше тракта
    if (tiles[cp.y]?.[cp.x]?.type === TILE_TYPES.ROAD) {
      tiles[cp.y][cp.x].type = TILE_TYPES.GRASS;
    }
  }

  // Гарантированные дороги от ворот каждого замка к входам его лесопилки и рудной шахты
  for (const link of castleMineLinks) {
    const cp = castlePositions[link.castleIndex];
    if (!cp) continue;
    const castleGate = { x: cp.x, y: Math.min(rows - 2, cp.y + 1), kind: 'castle_gate' };
    markRoadTile(tiles, cols, rows, link.gate.x, link.gate.y);
    roadSet.add(`${link.gate.x},${link.gate.y}`);
    const poly = carveRoadToTree(tiles, cols, rows, link.gate, castleGate, roadSet, 0.55, noRoadSet);
    if (poly.length >= 2) {
      roadPaths.push({
        from: { x: castleGate.x, y: castleGate.y, kind: 'castle_gate' },
        to: { x: link.gate.x, y: link.gate.y, kind: 'mine_gate' },
        points: poly,
      });
    }
    if (tiles[link.mine.y]?.[link.mine.x]?.type === TILE_TYPES.ROAD) {
      tiles[link.mine.y][link.mine.x].type = TILE_TYPES.GRASS;
    }
  }

  // 1) Природные барьеры между зонами (горные/лесные гряды) с узкими проходами по дорогам
  //    Изредка (1–2 прохода на всю карту) оставляем узкий боковой обход.
  const canPlaceBarrierTile = (bx, by) => {
    if (bx < 1 || by < 0 || bx >= cols - 1 || by >= rows) return false;
    const t = tiles[by][bx];
    if (!t || t.object) return false;
    const key = `${bx},${by}`;
    if (roadSet.has(key) || reservedEntranceSet.has(key) || noRoadSet.has(key)) return false;
    if (Math.hypot(bx - start.x, by - start.y) < 4) return false;
    if (Math.hypot(bx - portal.x, by - portal.y) < 3) return false;
    for (const cp of castlePositions) {
      if (Math.abs(bx - cp.x) <= 1 && Math.abs(by - cp.y) <= 1) return false;
    }
    for (const mp of minePositions) {
      if (Math.abs(bx - mp.x) <= 1 && Math.abs(by - mp.y) <= 1) return false;
    }
    return true;
  };

  const barrierCount = sizeSpec.id === 'S' ? 1 : sizeSpec.id === 'M' ? 2 : sizeSpec.id === 'L' ? 3 : 4;
  const minBarrierX = Math.min(cols - 10, start.x + 11);
  const maxBarrierX = Math.max(minBarrierX + 2, portal.x - 5);
  const maxBypasses = barrierCount <= 2 ? 1 : 2;
  const bypassesLeft = { count: maxBypasses };
  const chokepointRoadTiles = [];
  let totalBypassesCreated = 0;
  const barrierLineTiles = new Set();

  for (let b = 0; b < barrierCount && maxBarrierX > minBarrierX; b++) {
    const baseX = Math.round(minBarrierX + ((maxBarrierX - minBarrierX) * (b + 0.5)) / barrierCount);
    const biome = b % 2 === 0 ? TILE_TYPES.MOUNTAIN : TILE_TYPES.FOREST;
    const phase = Math.random() * Math.PI * 2;
    const allowBypass = bypassesLeft.count > 0 && Math.random() < 0.25;
    const bypassY = allowBypass ? randInt(4, rows - 5) : -99;
    if (allowBypass) {
      bypassesLeft.count -= 1;
      totalBypassesCreated += 1;
    }

    let prevBx = null;
    for (let y = 0; y < rows; y++) {
      const wave = Math.round(Math.sin(y * 0.17 + phase) * 2.1);
      const bx = Math.max(2, Math.min(cols - 3, baseX + wave));
      if (allowBypass && y === bypassY && !roadSet.has(`${bx},${y}`)) {
        // Редкий узкий обход в стороне от дороги
        prevBx = bx;
        continue;
      }
      const xStart = prevBx === null ? bx : Math.min(prevBx, bx);
      const xEnd = (prevBx === null ? bx : Math.max(prevBx, bx)) + 1;
      prevBx = bx;
      let hitRoadOnRow = false;
      for (let tx = xStart; tx <= xEnd; tx++) {
        if (roadSet.has(`${tx},${y}`)) {
          chokepointRoadTiles.push({ x: tx, y, dir: 'v', barrierIdx: b });
          hitRoadOnRow = true;
          continue;
        }
        barrierLineTiles.add(`${tx},${y}`);
        if (canPlaceBarrierTile(tx, y)) {
          tiles[y][tx].type = (y + tx) % 5 === 0 ? TILE_TYPES.FOREST : biome;
        }
      }
      if (!hitRoadOnRow && roadSet.has(`${bx},${y}`)) {
        chokepointRoadTiles.push({ x: bx, y, dir: 'v', barrierIdx: b });
      }
    }
  }

  // 2) Расстановка охраны на узких проходах дорог (с укреплением флангов, чтобы нельзя было обойти)
  const reinforceFlanks = (gx, gy, horiz) => {
    const flanks = horiz ? [[0, -1], [0, 1], [0, -2], [0, 2]] : [[-1, 0], [1, 0], [-2, 0], [2, 0]];
    for (const [fx, fy] of flanks) {
      const tx = gx + fx;
      const ty = gy + fy;
      if (canPlaceBarrierTile(tx, ty)) {
        tiles[ty][tx].type = Math.random() < 0.55 ? TILE_TYPES.MOUNTAIN : TILE_TYPES.FOREST;
      }
    }
  };

  const isFarFromGuards = (x, y, minDist = 5) =>
    placedGuardPositions.every((g) => Math.hypot(g.x - x, g.y - y) >= minDist);

  // Ограничение плотности врагов на дороге: гарантированно не больше 3 мобов на дороге
  // (и не больше 4 мобов в коридоре шириной ±2 клетки от дороги) в радиусе 15 клеток.
  const ROAD_GUARD_CHECK_RADIUS = 15;
  const MAX_ROAD_GUARDS_IN_RADIUS = 3;
  const MAX_CORRIDOR_GUARDS_IN_RADIUS = 4;
  const isOnRoadTile = (x, y) => roadSet.has(`${x},${y}`) || tiles[y]?.[x]?.type === TILE_TYPES.ROAD;
  const isNearRoadTile = (x, y, pad = 2) => {
    for (let dy = -pad; dy <= pad; dy++) {
      for (let dx = -pad; dx <= pad; dx++) {
        if (isOnRoadTile(x + dx, y + dy)) return true;
      }
    }
    return false;
  };
  const countRoadGuardsNear = (x, y, radius = ROAD_GUARD_CHECK_RADIUS, includeCorridor = false) => {
    let cnt = 0;
    for (let i = 0; i < placedGuardPositions.length; i++) {
      const g = placedGuardPositions[i];
      if (includeCorridor ? !isNearRoadTile(g.x, g.y, 2) : !isOnRoadTile(g.x, g.y)) continue;
      if (Math.hypot(g.x - x, g.y - y) <= radius) cnt += 1;
    }
    return cnt;
  };
  const canPlaceRoadGuardAt = (x, y, minDist = 7) => {
    const onRoad = isOnRoadTile(x, y);
    const inCorridor = onRoad || isNearRoadTile(x, y, 2);
    if (!inCorridor) return true;
    const cap = onRoad ? MAX_ROAD_GUARDS_IN_RADIUS : MAX_CORRIDOR_GUARDS_IN_RADIUS;
    // 1) Минимальный шаг от ближайших дорожных стражей
    if (onRoad) {
      for (let i = 0; i < placedGuardPositions.length; i++) {
        const g = placedGuardPositions[i];
        if (isOnRoadTile(g.x, g.y) && Math.hypot(g.x - x, g.y - y) < minDist) return false;
      }
    }
    // 2) Проверка лимита вокруг самой новой точки
    if (onRoad && countRoadGuardsNear(x, y, ROAD_GUARD_CHECK_RADIUS, false) >= MAX_ROAD_GUARDS_IN_RADIUS) {
      return false;
    }
    if (countRoadGuardsNear(x, y, ROAD_GUARD_CHECK_RADIUS, true) >= cap) {
      return false;
    }
    // 3) Гарантируем, что добавление точки не переполнит радиус 15 ни у одного уже стоящего соседа
    for (let i = 0; i < placedGuardPositions.length; i++) {
      const g = placedGuardPositions[i];
      const d = Math.hypot(g.x - x, g.y - y);
      if (d > ROAD_GUARD_CHECK_RADIUS) continue;
      const gOnRoad = isOnRoadTile(g.x, g.y);
      if (onRoad && gOnRoad && countRoadGuardsNear(g.x, g.y, ROAD_GUARD_CHECK_RADIUS, false) >= MAX_ROAD_GUARDS_IN_RADIUS - 1) {
        return false;
      }
      if ((gOnRoad || isNearRoadTile(g.x, g.y, 2)) && countRoadGuardsNear(g.x, g.y, ROAD_GUARD_CHECK_RADIUS, true) >= MAX_CORRIDOR_GUARDS_IN_RADIUS - 1) {
        return false;
      }
    }
    return true;
  };

  const starterGateKey = castlePositions[0]
    ? `${castlePositions[0].x},${Math.min(rows - 2, castlePositions[0].y + 1)}`
    : '';

  // Каждый проход через природный барьер охраняем не чаще 1 раза на участок дороги
  for (const cp of chokepointRoadTiles) {
    if (`${cp.x},${cp.y}` === starterGateKey) continue;
    if (Math.hypot(cp.x - start.x, cp.y - start.y) < 3) continue;
    if (tiles[cp.y]?.[cp.x]?.object) continue;
    if (!isFarFromGuards(cp.x, cp.y, 7) || !canPlaceRoadGuardAt(cp.x, cp.y, 7)) continue;
    const roadN = roadSet.has(`${cp.x},${cp.y - 1}`) || roadSet.has(`${cp.x},${cp.y + 1}`);
    const horiz = !roadN;
    if (spawnEnemyAt(cp.x, cp.y)) {
      reinforceFlanks(cp.x, cp.y, horiz);
    }
  }

  // Дополнительно перекрываем ключевые перегоны тракта к порталу и замкам
  const roadList = Array.from(roadSet)
    .map((k) => {
      const [rx, ry] = k.split(',').map(Number);
      return { x: rx, y: ry };
    })
    .filter((p) => {
      if (`${p.x},${p.y}` === starterGateKey) return false;
      if (tiles[p.y]?.[p.x]?.object) return false;
      if (Math.hypot(p.x - start.x, p.y - start.y) < 5) return false;
      if (Math.hypot(p.x - portal.x, p.y - portal.y) < 2) return false;
      return true;
    })
    .sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y));

  const targetRoadGuards = Math.max(2, Math.min(Math.floor(wanderingEnemyCount * 0.4), Math.ceil(roadList.length / 10)));
  let roadGuardsPlaced = placedGuardPositions.length;
  for (let i = 0; i < roadList.length && roadGuardsPlaced < targetRoadGuards; i++) {
    const p = roadList[i];
    if (!isFarFromGuards(p.x, p.y, 8) || !canPlaceRoadGuardAt(p.x, p.y, 8)) continue;
    const isVert = roadSet.has(`${p.x},${p.y - 1}`) || roadSet.has(`${p.x},${p.y + 1}`);
    if (spawnEnemyAt(p.x, p.y)) {
      reinforceFlanks(p.x, p.y, !isVert);
      roadGuardsPlaced += 1;
    }
  }

  // 3) Охрана шахт — моб встаёт строго на южный вход (x, y + 1), обойти невозможно!
  for (const mp of minePositions) {
    if (mp.isStarter && diffId === 1) continue;
    const gx = mp.x;
    const gy = Math.min(rows - 1, mp.y + 1);
    if (
      !tiles[gy]?.[gx]?.object &&
      Math.hypot(gx - start.x, gy - start.y) >= 3 &&
      canPlaceRoadGuardAt(gx, gy, 5)
    ) {
      spawnEnemyAt(gx, gy, mp.isStarter ? 0.42 : null);
    }
  }

  // 4) Охрана большинства точек интереса (сундуки, ресурсы/золото, святилища, не-стартовые жилища):
  //    окружаем нишей из леса/гор и ставим стража на единственный вход.
  const canWrapPoiTile = (wx, wy) => {
    if (wx < 0 || wy < 0 || wx >= cols || wy >= rows) return false;
    const key = `${wx},${wy}`;
    if (roadSet.has(key) || reservedEntranceSet.has(key) || noRoadSet.has(key)) return false;
    const t = tiles[wy][wx];
    if (!t || t.object) return false;
    if (Math.hypot(wx - start.x, wy - start.y) <= 2) return false;
    if (Math.hypot(wx - portal.x, wy - portal.y) <= 2) return false;
    for (const cp of castlePositions) {
      if (Math.abs(wx - cp.x) <= 1 && Math.abs(wy - cp.y) <= 2) return false;
    }
    for (const mp of minePositions) {
      if (Math.abs(wx - mp.x) <= 1 && Math.abs(wy - mp.y) <= 1) return false;
    }
    return true;
  };

  for (const poi of poiList) {
    if (Math.random() > poi.priority) continue;
    if (Math.hypot(poi.x - start.x, poi.y - start.y) < 3) continue;
    const approaches =
      poi.kind === 'dwelling'
        ? [{ dx: 0, dy: 1 }]
        : [
            { dx: 0, dy: 1 },
            { dx: 1, dy: 0 },
            { dx: -1, dy: 0 },
            { dx: 0, dy: -1 },
          ];
    // Предпочитаем ставить стража вне дороги, чтобы не перегружать тракт
    const candidates = [];
    for (const d of approaches) {
      const ax = poi.x + d.dx;
      const ay = poi.y + d.dy;
      if (ax < 1 || ay < 1 || ax >= cols - 1 || ay >= rows - 1) continue;
      if (tiles[ay][ax].object) continue;
      if (reservedEntranceSet.has(`${ax},${ay}`)) continue;
      if (!canPlaceRoadGuardAt(ax, ay, 6)) continue;
      const score = (roadSet.has(`${ax},${ay}`) ? -4 : 2) + (!canWrapPoiTile(ax, ay) ? 2 : 0) + (d.dx === 0 && d.dy === 1 ? 1 : 0);
      candidates.push({ x: ax, y: ay, score });
    }
    if (!candidates.length) continue;
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0];

    // Окружаем 7 остальных соседей (где безопасно), формируя нишу под охраной
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const wx = poi.x + dx;
        const wy = poi.y + dy;
        if (wx === chosen.x && wy === chosen.y) continue;
        if (canWrapPoiTile(wx, wy)) {
          tiles[wy][wx].type = (dx === 0 || dy === 0) && Math.random() < 0.55
            ? TILE_TYPES.MOUNTAIN
            : TILE_TYPES.FOREST;
        }
      }
    }
    if (!isPassable(tiles[chosen.y][chosen.x])) tiles[chosen.y][chosen.x].type = TILE_TYPES.GRASS;
    spawnEnemyAt(chosen.x, chosen.y);

    // Если какой-то другой проход к точке остался открытым, прикрываем его (макс. 1 доп. страж и не перегружая дорогу).
    // Для жилищ вход строго с юга, поэтому боковые и задние стражи не нужны.
    let extraGuards = 0;
    if (poi.kind === 'dwelling') continue;
    for (let dy = -1; dy <= 1 && extraGuards < 1; dy++) {
      for (let dx = -1; dx <= 1 && extraGuards < 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const wx = poi.x + dx;
        const wy = poi.y + dy;
        if (wx === chosen.x && wy === chosen.y) continue;
        if (wx < 1 || wy < 1 || wx >= cols - 1 || wy >= rows - 1) continue;
        const nt = tiles[wy][wx];
        if (!isPassable(nt) || nt.object) continue;
        if (`${wx},${wy}` === starterGateKey) continue;
        if (!canPlaceRoadGuardAt(wx, wy, 6)) continue;
        // Для диагонали проверяем, не закрыта ли она двумя ортогональными стенами/врагами
        if (dx !== 0 && dy !== 0) {
          const s1 = tiles[poi.y][wx];
          const s2 = tiles[wy][poi.x];
          const b1 = !isPassable(s1) || (s1.object?.type === OBJECT_TYPES.ENEMY && !s1.object.cleared);
          const b2 = !isPassable(s2) || (s2.object?.type === OBJECT_TYPES.ENEMY && !s2.object.cleared);
          if (b1 && b2) continue;
        }
        if (spawnEnemyAt(wx, wy)) extraGuards += 1;
      }
    }
  }

  // 5) Добираем оставшиеся патрули на карте до целевой численности
  let fillTries = 0;
  while (placedGuardPositions.length < wanderingEnemyCount && fillTries++ < 280) {
    const pos = pickPoint(3);
    if (tiles[pos.y][pos.x].object) continue;
    if (!isFarFromGuards(pos.x, pos.y, 5)) continue;
    if (!canPlaceRoadGuardAt(pos.x, pos.y, 7)) continue;
    spawnEnemyAt(pos.x, pos.y);
  }

  // 6) Гарантия связности (игнорируя врагов, но соблюдая южный вход в замки, шахты и жилища + 5 заблокированных клеток замка!)
  const isSouthOnlyObj = (obj) =>
    Boolean(
      obj &&
        (obj.type === OBJECT_TYPES.CASTLE ||
          obj.type === OBJECT_TYPES.MINE ||
          obj.type === OBJECT_TYPES.DWELLING)
    );
  const computeReachable = (blockEnemies = false) => {
    const vis = new Uint8Array(cols * rows);
    const q = [{ x: start.x, y: start.y }];
    vis[start.y * cols + start.x] = 1;
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [-1, 1], [1, -1], [-1, -1],
    ];
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      const curTile = tiles[cur.y][cur.x];
      const curIsSouthOnly = isSouthOnlyObj(curTile.object);
      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const idx = ny * cols + nx;
        if (vis[idx]) continue;
        const nextTile = tiles[ny][nx];
        if (!isPassable(nextTile)) continue;
        if (blockEnemies && nextTile.object?.type === OBJECT_TYPES.ENEMY && !nextTile.object.cleared) continue;
        if (curIsSouthOnly && (dx !== 0 || dy !== 1)) continue;
        if (isSouthOnlyObj(nextTile.object)) {
          if (dx !== 0 || dy !== -1) continue;
        } else if (isBlockedByCastleWall(nx, ny)) {
          continue;
        }
        if (dx !== 0 && dy !== 0) {
          if (!isPassable(tiles[cur.y][nx]) && !isPassable(tiles[ny][cur.x])) continue;
        }
        vis[idx] = 1;
        // Через замки, шахты и жилища транзитом не идём, но помечаем их достижимыми
        if (!isSouthOnlyObj(nextTile.object)) q.push({ x: nx, y: ny });
      }
    }
    return vis;
  };

  let reachable = computeReachable(false);
  const mustReach = [
    ...(hasExitPortal ? [portal] : []),
    ...castlePositions.map((cp) => ({ x: cp.x, y: Math.min(rows - 2, cp.y + 1), forceOpen: true })),
    ...minePositions.map((mp) => ({ x: mp.x, y: Math.min(rows - 1, mp.y + 1), forceOpen: true })),
    ...dwellingPositions.map((dp) => ({ x: dp.x, y: Math.min(rows - 1, dp.y + 1), forceOpen: true })),
    ...poiList.filter((p) => p.kind !== 'dwelling').map((p) => ({ x: p.x, y: p.y })),
  ];
  for (const target of mustReach) {
    const tIdx = target.y * cols + target.x;
    if (reachable[tIdx]) continue;
    // Прорубаем чистый проход к ближайшей достижимой клетке
    let best = start;
    let bestD = Infinity;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!reachable[y * cols + x]) continue;
        if (isSouthOnlyObj(tiles[y][x].object)) continue;
        const d = Math.abs(x - target.x) + Math.abs(y - target.y);
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
    let cx = target.x;
    let cy = target.y;
    let guard = (cols + rows) * 2;
    let guardedCarve = false;
    while ((cx !== best.x || cy !== best.y) && guard-- > 0) {
      if (!isPassable(tiles[cy][cx])) {
        tiles[cy][cx].type = TILE_TYPES.GRASS;
        if (!guardedCarve && barrierLineTiles.has(`${cx},${cy}`) && !tiles[cy][cx].object) {
          guardedCarve = spawnEnemyAt(cx, cy);
        }
      }
      // If carving from a dwelling/castle/mine south entrance, step sideways around the building instead of straight up through it
      if (isSouthOnlyObj(tiles[cy]?.[cx]?.object) || isBlockedByCastleWall(cx, cy)) {
        const altY = Math.min(rows - 1, cy + 1);
        const altX = cx + (best.x >= cx ? 1 : -1);
        if (altX >= 0 && altX < cols && !isSouthOnlyObj(tiles[cy]?.[altX]?.object) && !isBlockedByCastleWall(altX, cy)) {
          cx = altX;
          if (!isPassable(tiles[cy][cx])) tiles[cy][cx].type = TILE_TYPES.GRASS;
        } else if (altY !== cy && !isBlockedByCastleWall(cx, altY)) {
          cy = altY;
          if (!isPassable(tiles[cy][cx])) tiles[cy][cx].type = TILE_TYPES.GRASS;
        }
      }
      const nextStepX = Math.abs(best.x - cx) >= Math.abs(best.y - cy) && cx !== best.x ? cx + Math.sign(best.x - cx) : cx;
      const nextStepY = nextStepX === cx && cy !== best.y ? cy + Math.sign(best.y - cy) : cy;
      if (
        (nextStepX !== target.x || nextStepY !== target.y) &&
        (isSouthOnlyObj(tiles[nextStepY]?.[nextStepX]?.object) || isBlockedByCastleWall(nextStepX, nextStepY))
      ) {
        if (nextStepX === cx) {
          const sx = cx + (best.x >= cx ? 1 : -1);
          cx = Math.max(0, Math.min(cols - 1, sx));
        } else {
          const sy = Math.min(rows - 1, cy + 1);
          cy = sy;
        }
        if (!isPassable(tiles[cy][cx])) tiles[cy][cx].type = TILE_TYPES.GRASS;
      } else {
        cx = nextStepX;
        cy = nextStepY;
      }
    }
    reachable = computeReachable(false);
  }

  // 7) Финальная проверка герметичности прохода к порталу: если обходов не задумано,
  //    закрываем случайные узкие дыры в барьерах (например, возле границ замков) стражами.
  if (hasExitPortal && totalBypassesCreated === 0) {
    let sealAttempts = 0;
    while (sealAttempts++ < 8) {
      const visE = computeReachable(true);
      if (!visE[portal.y * cols + portal.x]) break;
      // Находим кратчайший путь от старта до портала в обход живых врагов и перекрываем его на линии барьера
      const parent = new Int32Array(cols * rows).fill(-1);
      const seen = new Uint8Array(cols * rows);
      const q = [start.y * cols + start.x];
      seen[start.y * cols + start.x] = 1;
      const targetIdx = portal.y * cols + portal.x;
      let found = false;
      let head = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
      while (head < q.length) {
        const idx = q[head++];
        if (idx === targetIdx) { found = true; break; }
        const cx = idx % cols;
        const cy = (idx - cx) / cols;
        const curIsSO = isSouthOnlyObj(tiles[cy][cx].object);
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const nIdx = ny * cols + nx;
          if (seen[nIdx]) continue;
          const nt = tiles[ny][nx];
          if (!isPassable(nt)) continue;
          if (nt.object?.type === OBJECT_TYPES.ENEMY && !nt.object.cleared) continue;
          if (curIsSO && (dx !== 0 || dy !== 1)) continue;
          if (isSouthOnlyObj(nt.object)) {
            if (dx !== 0 || dy !== -1) continue;
          } else if (isBlockedByCastleWall(nx, ny)) {
            continue;
          }
          if (dx !== 0 && dy !== 0) {
            if (!isPassable(tiles[cy][nx]) && !isPassable(tiles[ny][cx])) continue;
          }
          seen[nIdx] = 1;
          parent[nIdx] = idx;
          if (!isSouthOnlyObj(nt.object)) q.push(nIdx);
        }
      }
      if (!found) break;
      let placedSeal = false;
      let p = targetIdx;
      while (p !== -1 && p !== start.y * cols + start.x) {
        const px = p % cols;
        const py = (p - px) / cols;
        if (
          barrierLineTiles.has(`${px},${py}`) &&
          !tiles[py][px].object &&
          Math.hypot(px - start.x, py - start.y) >= 3 &&
          (!roadSet.has(`${px},${py}`) || canPlaceRoadGuardAt(px, py, 6))
        ) {
          placedSeal = spawnEnemyAt(px, py);
          if (placedSeal) break;
        }
        p = parent[p];
      }
      if (!placedSeal) break;
    }
  }

  const expedition = {
    id: makeId('exp'),
    mode,
    hotseat: mode === 'hotseat_raid',
    hotseatTurn: mode === 'hotseat_raid' ? 'p1' : null,
    goal: goalMeta,
    rivalFactions,
    rivalObjectivePos,
    sizeId: sizeSpec.id,
    sizeLabel: sizeSpec.label,
    turn: 1,
    cols,
    rows,
    tiles,
    roadPaths,
    squads,
    activeSquadId: primarySquadId,
    startingSupportCounts,
    // Синхронизируемые зеркала активного отряда для обратной совместимости
    heroes: primarySquad.heroes,
    supportUnits: primarySquad.supportUnits,
    heroPos: { x: start.x, y: start.y },
    movePoints: primarySquad.movePoints,
    maxMovePoints: primarySquad.maxMovePoints,
    entryPower: powerInfo.total,
    lootLevel,
    bonusMovePerm: 0,
    difficulty: diffId,
    difficultyName: diffSpec.name,
    difficultyLabel: diffSpec.label,
    difficultyColor: diffSpec.color,
    requiredBattlesToExtract: diffId,
    goldRewardMult: diffSpec.goldRewardMult,
    enemyPowerMult: diffSpec.enemyPowerMult,
    playerCastleFaction,
    primaryCastleId,
    localGold: diffSpec.startGold,
    wood: diffSpec.startWood,
    metal: diffSpec.startMetal,
    sulfur: diffSpec.startSulfur || 0,
    crystals: diffSpec.startCrystals || 0,
    mercury: diffSpec.startMercury || 0,
    gems: diffSpec.startGems || 0,
    maxSupportUnits: Math.max(clonedSupport.length, Math.max(0, MAX_EXPEDITION_UNITS - clonedHeroes.length)),
    fieldLoot: [],
    extractSlots: [],
    fallenHeroes: [],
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
            ? `Вылазка (${sizeSpec.label}). Цель: победить 1 отряд чудищ 7+ ур. (существ: ${goalMeta.totalCreatures || 1}).`
            : `Карта ${sizeSpec.label} · Сложность ${diffId}/${EXPEDITION_DIFFICULTY_IDS.length} (${diffSpec.name}). Нед. 1, День 1. Цель: добраться до портала выхода.`,
    ],
  };

  revealTilesAround(expedition, start.x, start.y, 7);
  if (castlePositions[0]) {
    // Первичный замок сразу виден на карте с первого хода
    revealTilesAround(expedition, castlePositions[0].x, castlePositions[0].y, 4);
  }
  if (hotseatPlayer2Start) {
    revealTilesAround(expedition, hotseatPlayer2Start.x, hotseatPlayer2Start.y, 7);
  }
  for (const pos of revealedGoalPositions) {
    revealTilesAround(expedition, pos.x, pos.y, 3);
  }
  return expedition;
}
