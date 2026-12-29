import {
  CASTLE_FACTIONS,
  DEFAULT_CASTLE_FACTION,
  DEFAULT_EXPEDITION_DIFFICULTY,
  DEFAULT_MAP_SIZE_ID,
  EXPEDITION_DIFFICULTIES,
  HERO_STAT_PRESETS,
  MAP_SIZES,
  MAX_ACTIVE_SQUAD,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  OBJECT_TYPES,
  RESOURCE_META,
  ROLES,
  ROLE_IDS,
  SHOP_REFRESH_PRICE,
  STARTING_ABILITY_CHOICES,
  getCreatureTemplate,
} from './logic/constants.js';
import {
  buildBattleSummary,
  canUnitUseRanged,
  createBattleState,
  getActiveUnit,
  performAttackSiegeWall,
  performBasicAttack,
  performDefend,
  performFlee,
  performMagicCast,
  performMagicCastAtHex,
  performMove,
  performRangedAttack,
  performSkill,
  performUseConsumable,
  performWait,
  runEnemyAiTurn,
  setAllUnitAuras,
  toggleUnitAura,
} from './logic/battle.js';
import { applyHeroXp, calcSquadPower, xpToNextLevel } from './logic/formulas.js';
import { createCustomHero, createHeroOfRole, getMissingHireRoles } from './logic/heroes.js';
import { generateShopStock } from './logic/items.js';
import { triggerBuildingRevealFlash } from './castleScene.js';
import { createExpedition, revealTilesAround } from './logic/mapGen.js';
import {
  applyChestReward,
  assignHeroToCastle,
  buildCastleDwelling,
  dismissSupportUnit,
  endExpeditionTurn,
  ensureCastleState,
  findMapPath,
  getActiveSquad,
  getAggroEnemyAt,
  getAllExpeditionHeroes,
  getCapturedCastles,
  getGarrisonedHeroes,
  getSquadAt,
  getStepCost,
  healHeroInCastle,
  restoreHeroMpInCastle,
  hireCastleCreature,
  hireFromDwelling,
  hireSupportUnit,
  isExpeditionFailed,
  mergeSquads,
  moveAllCreaturesBetweenSquads,
  moveItemToExtractSlot,
  moveItemToFieldLoot,
  moveSquadSlot,
  pruneEmptySquads,
  recalcCastleBonuses,
  resurrectHeroInCastle,
  retrieveHeroFromCastle,
  selectSquad,
  sellFieldItem,
  splitHeroToNewSquad,
  swapAllSquadCreatures,
  syncActiveSquadMirror,
  storeAllCreaturesInCastle,
  swapCastleHeroes,
  syncSquadSlotOrder,
  takeAllCreaturesFromCastle,
  transferCastleSlot,
  transferSquadExchangeSlot,
  transferUnitBetweenSquads,
  upgradeCastle,
  upgradeCastleDwelling,
  upgradeInfirmary,
  upgradeMageGuild,
  upgradeTownHall,
} from './logic/mapLogic.js';
import { generatePvpRivals, matchRivals } from './logic/pvp.js';
import { markRivalDefeated, runAllRivalTurns } from './logic/rivalAi.js';
import { sfx } from './logic/sound.js';
import { clearSave, loadSave, persistSave } from './logic/storage.js';
import { calcTavernCastlePostYield } from './perks.js';
import { setCombatAnimatorSpeed } from './combat.js';
import { clone } from './logic/rng.js';
import {
  QUICK_SPELL_SLOTS,
  allocateHeroPerk,
  buyReserveCreature,
  clampActiveServants,
  createDefaultRaidRegistrationState,
  createDefaultTournamentState,
  createEmptyCreatureReserve,
  equipItemOnDoll,
  getActiveSquadSlotCount,
  getAvailableAppearanceRolesForHero,
  getHeroSpecSlots,
  investHeroStat,
  isEquippedRealItem,
  isTwoHandedWeapon,
  moveTavernSquadSlot,
  normalizeHeroProgressionAndStorage,
  normalizeHeroVisualEquipment,
  placeConsumableInBelt,
  resolveDollSlotForItem,
  resolveSelectedServantStacks,
  setHeroUse3DModel,
  setHeroVisualSlot,
  storeItemInBackpackOrChest,
  syncExpeditionCreaturesToReserve,
  syncTavernSquadSlotOrder,
  unequipDollSlot,
  updateHeroPerkOption,
} from './state.js';
import { hasHero3DModel, setTestHero3DModel } from './hero3dRegistry.js';
import {
  createCombatAnimator,
  enqueueBattleEvents,
  isCombatAnimating,
  prebakeSprites,
} from './render.js';
import { drawHeroPortraitSprite } from './sprites.js';
import { renderBattleView } from './ui/battleView.js';
import { openConfirmModal, openHireHeroModal, showToast } from './ui/dom.js';
import { renderHeroView } from './ui/heroView.js';
import { renderMapView } from './ui/mapView.js';
import { renderSummaryView } from './ui/summaryView.js';
import { getHirePrice, getSlotPrice, renderTavernView } from './ui/tavernView.js';

// Однократный предпрогрев оффскрин-спрайтов при старте приложения
prebakeSprites();

const app = {
  screen: 'TAVERN', // 'TAVERN' | 'HERO' | 'MAP' | 'BATTLE' | 'SUMMARY'
  save: loadSave(),
  focusedHeroId: null,
  inspectedHeroId: null,
  heroTab: 'progression', // 'progression' | 'chest'
  showUnavailableSkills: true,
  chestFilter: 'all',
  openProgSections: {
    stats: true,
    races: true,
    melee: true,
    ranged: true,
    spells: true,
    auras: true,
    specs: true,
    global: true,
  },
  openMapProgSections: {
    races: true,
    melee: true,
    ranged: true,
    spells: true,
    auras: true,
    specs: true,
    global: true,
  },
  tavernZoneModal: null, // 'table' | 'counter' | 'recruiter' | 'merchant' | 'board' | 'chest' | null
  tavernZoneHistory: [],
  hotseatDraft: null, // { kind: 'tournament' | 'raid', p1HeroIds: [], p2HeroIds: [] } | null
  innkeeperTab: 'heroes', // 'heroes' | 'units'
  inspectedTavernServant: null,
  expandedPerkHeroId: null,
  mapPerkHeroId: null,
  garrisonPickHeroId: null,
  selectedMapSizeId: DEFAULT_MAP_SIZE_ID,
  selectedDifficulty: DEFAULT_EXPEDITION_DIFFICULTY,
  selectedCastleFaction: DEFAULT_CASTLE_FACTION,
  expeditionGoal: {
    type: 'extract', // 'extract' | 'rival' | 'monsters'
    rivalCount: 1,
    monsterCounts: { elder_dragon: 1, lich_archon: 0, void_behemoth: 0 },
  },
  squadModalSquadId: null,
  castleModalId: null,
  castleSelectedBuilding: 'town_hall',
  castleViewTab: 'town',
  castleSelectedSlot: null,
  exchangeModal: null, // { leftSquadId, rightSquadId, selectedSlot: { side, idx } | null } | null
  lootModal: null, // { title, items: [], selected: { kind, id } } | null
  chestModal: null, // { chestId, label, options: [], pos } | null
  inventoryFilter: 'all',
  expedition: null,
  battle: null,
  battleOptions: { showGrid: true, showMoveOnHover: true, speed: 1 },
  spellbookOpen: false,
  auraPanelOpen: false,
  inspectedBattleUnitId: null,
  combatAnimator: createCombatAnimator(1),
  mapTravel: { active: false, renderX: 0, renderY: 0, hopLift: 0, facing: 1 },
  travelRafId: null,
  summary: null,
  aiTimer: null,
  endTimer: null,
  unlockTimer: null,
  cleanupView: null,
};

// Отключаем стандартное контекстное меню браузера во всей игре
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

const rootEl = document.getElementById('app');

function saveProgress() {
  persistSave(app.save);
}

function findCastleById(exp, castleId) {
  for (const row of exp.tiles) {
    for (const t of row) {
      if (t.object && t.object.id === castleId) return t.object;
    }
  }
  return null;
}

function clearTimers() {
  if (app.aiTimer) {
    clearTimeout(app.aiTimer);
    app.aiTimer = null;
  }
  if (app.endTimer) {
    clearTimeout(app.endTimer);
    app.endTimer = null;
  }
  if (app.unlockTimer) {
    clearTimeout(app.unlockTimer);
    app.unlockTimer = null;
  }
  if (app.travelRafId) {
    cancelAnimationFrame(app.travelRafId);
    app.travelRafId = null;
  }
  app.mapTravel.active = false;
}

function playEventSound(kind) {
  if (kind === 'attack' || kind === 'ranged_hit') sfx.hit();
  else if (kind === 'heal') sfx.heal();
  else if (kind === 'buff') sfx.buff();
  else if (kind === 'debuff' || kind === 'aura_tick') sfx.debuff();
  else if (kind === 'move') sfx.step();
}

function flushBattleEvents() {
  if (!app.battle || !app.battle.events.length) return;
  const evs = app.battle.events;
  app.battle.events = [];
  enqueueBattleEvents(app.combatAnimator, evs, app.battle, playEventSound);
}

function finalizeBattleNow() {
  if (!app.battle || !app.battle.finished) return;
  const isHotseat = Boolean(app.battle.hotseat || app.battle.mode === 'pvp_hotseat');
  const isRaidDuel = app.battle.mode === 'raid_duel';
  const isPvp = app.battle.mode === 'pvp' || app.battle.mode === 'pvp_hotseat';
  const targetHeroes = isHotseat
    ? []
    : isPvp
      ? app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id))
      : app.expedition?.heroes || [];

  const activeSqForLosses = !isHotseat && !isPvp && app.expedition ? getActiveSquad(app.expedition) : null;
  const targetSupports = activeSqForLosses ? activeSqForLosses.supportUnits : null;
  const summary = buildBattleSummary(app.battle, targetHeroes, targetSupports);
  if (app.battle.mode === 'map_enemy' || app.battle.mode === 'map_castle') {
    summary.droppedItems = [];
  }
  if (activeSqForLosses && app.expedition) {
    if (!Array.isArray(app.expedition.fallenHeroes)) app.expedition.fallenHeroes = [];
    const removeFromSquadIds = new Set();
    const recordFallen = (entry, status) => {
      const hId = entry.id || entry.hero?.id;
      if (!hId) return;
      removeFromSquadIds.add(hId);
      if (!app.expedition.fallenHeroes.some((f) => (f.id || f.hero?.id) === hId)) {
        app.expedition.fallenHeroes.push({
          id: hId,
          name: entry.name || entry.hero?.name || 'Герой',
          role: entry.role || entry.hero?.role,
          level: entry.level || entry.hero?.level || 1,
          status,
          hero: entry.hero,
        });
      }
    };
    for (const fh of summary.fallenHeroes || []) recordFallen(fh, 'dead');
    for (const fh of summary.fledHeroes || []) recordFallen(fh, 'fled');
    if (removeFromSquadIds.size > 0) {
      activeSqForLosses.heroes = (activeSqForLosses.heroes || []).filter((h) => !removeFromSquadIds.has(h.id));
    }
    if ((summary.fallenHeroes || []).length > 0) {
      app.expedition.log.unshift(
        `Погибли в бою: ${(summary.fallenHeroes || []).map((h) => h.name).join(', ')}. Их можно воскресить в лазарете замка.`
      );
    }
    if (summary.fled) {
      app.expedition.log.unshift('Отряд сбежал с поля боя. Все существа погибли, живых героев можно вернуть в лазарете замка.');
    }
    syncSquadSlotOrder(activeSqForLosses);
    pruneEmptySquads(app.expedition);
    if (summary.necromancyRaised?.count > 0) {
      const raisedList =
        Array.isArray(summary.necromancyRaised.entries) && summary.necromancyRaised.entries.length > 0
          ? summary.necromancyRaised.entries.map((e) => `+${e.count} ${e.name} (${e.pct}%)`).join(', ')
          : `+${summary.necromancyRaised.count} ${summary.necromancyRaised.name}`;
      app.expedition.log.unshift(
        `Некромантия: возрождено ${raisedList} (${summary.necromancyRaised.pct}% от ${summary.necromancyRaised.slain} павших не-нежити).`
      );
    }
    const remainingHeroes = getAllExpeditionHeroes(app.expedition);
    const ownedCastles = getCapturedCastles(app.expedition);
    summary.stayOnMap = Boolean(remainingHeroes.length > 0 || ownedCastles.length > 0);
  }
  if (isHotseat) {
    sfx.victory();
    if (app.expedition?.hotseat) {
      const attackerIsP1 = (app.expedition.hotseatTurn || 'p1') === 'p1';
      const p1Won = summary.winnerTeam === 'ally' ? attackerIsP1 : !attackerIsP1;
      summary.winnerTeam = p1Won ? 'ally' : 'enemy';
      summary.title = `${p1Won ? 'Победа Игрока 1' : 'Победа Игрока 2'} в вылазке!`;
    }
  } else if (summary.victory) {
    sfx.victory();
    if (isPvp) {
      app.save.metaGold += summary.goldReward;
      app.save.pvpWins = (app.save.pvpWins || 0) + 1;
      saveProgress();
    } else if (isRaidDuel && app.expedition) {
      app.save.metaGold += summary.goldReward;
      app.save.pvpWins = (app.save.pvpWins || 0) + 1;
      app.expedition.battlesWon += 1;
      if (app.expedition.goal?.type === 'extract') {
        app.expedition.goal.defeated = Math.min(app.expedition.goal.total || 1, app.expedition.battlesWon);
      }
      if (summary.mapTilePos) {
        const obj = app.expedition.tiles[summary.mapTilePos.y][summary.mapTilePos.x].object;
        if (obj && !obj.cleared) {
          const rfId = obj.rivalFactionId || null;
          obj.cleared = true;
          if (rfId) {
            markRivalDefeated(app.expedition, rfId, summary.mapTilePos);
          }
          if (app.expedition.goal?.type === 'rival') {
            app.expedition.goal.defeated = (app.expedition.goal.defeated || 0) + 1;
          }
        }
      }
      const g = app.expedition.goal;
      const allCleared = !g || g.type !== 'rival' || g.defeated >= g.total;
      summary.expeditionComplete = allCleared;
      if (allCleared) {
        summary.title = `Все соперники повержены: ${app.battle.title}`;
      } else {
        summary.title = `Соперник повержен (${g.defeated}/${g.total}): ${app.battle.title}`;
        app.expedition.log.unshift(`Соперник побеждён! Осталось: ${g.total - g.defeated}.`);
      }
      saveProgress();
    } else if (app.expedition) {
      app.expedition.localGold += summary.goldReward;
      app.expedition.battlesWon += 1;
      if (app.expedition.goal?.type === 'extract') {
        app.expedition.goal.defeated = Math.min(app.expedition.goal.total || 1, app.expedition.battlesWon);
      }
      if (summary.mapTilePos) {
        const obj = app.expedition.tiles[summary.mapTilePos.y][summary.mapTilePos.x].object;
        if (obj && obj.type === OBJECT_TYPES.ENEMY) {
          obj.cleared = true;
          if (obj.isMonsterTarget && app.expedition.goal?.type === 'monsters') {
            app.expedition.goal.defeated = (app.expedition.goal.defeated || 0) + 1;
            const tMeta = app.expedition.goal.targets?.find((t) => t.id === obj.id);
            if (tMeta) tMeta.killed = true;
            const g = app.expedition.goal;
            if (g.defeated >= g.total) {
              const creatureCount = Math.max(1, Number(g.totalCreatures || g.total || 1));
              const metaBonus = Math.round(creatureCount * 90 + app.expedition.localGold * 0.25);
              app.save.metaGold += metaBonus;
              app.save.expeditionsWon = (app.save.expeditionsWon || 0) + 1;
              summary.expeditionComplete = true;
              summary.title = `Охота завершена! Отряд чудищ 7+ ур. повержен`;
              summary.goldReward += metaBonus;
              saveProgress();
            } else {
              app.expedition.log.unshift(`Чудище «${obj.label}» повержено! Осталось: ${g.total - g.defeated}.`);
            }
          } else {
            app.expedition.log.unshift(`Отряд «${obj.label}» побеждён (+${summary.goldReward} зол.).`);
          }
        } else if (obj && obj.type === OBJECT_TYPES.CASTLE) {
          const wasRivalOwned = obj.owner && obj.owner !== 'p1';
          obj.owner = 'p1';
          obj.captured = true;
          ensureCastleState(obj, app.expedition);
          if (wasRivalOwned) app.expedition.log.unshift(`Вы отбили замок «${obj.label}» у соперника!`);
          app.expedition.castlesCaptured += 1;
          app.expedition.wood = (app.expedition.wood || 0) + 4;
          app.expedition.metal = (app.expedition.metal || 0) + 2;
          app.expedition.sulfur = (app.expedition.sulfur || 0) + 1;
          app.expedition.crystals = (app.expedition.crystals || 0) + 1;
          app.expedition.mercury = (app.expedition.mercury || 0) + 1;
          app.expedition.gems = (app.expedition.gems || 0) + 1;
          recalcCastleBonuses(app.expedition);
          app.expedition.log.unshift(`Захвачен замок «${obj.label}» (+${summary.goldReward} зол., +4 дер., +2 мет., +1 к редким ресурсам).`);
        }
      }
    }
  } else {
    sfx.defeat();
    if (isPvp || isRaidDuel) saveProgress();
  }

  if (activeSqForLosses && app.expedition) {
    const failed = !summary.expeditionComplete && isExpeditionFailed(app.expedition);
    summary.expeditionFailed = failed;
    summary.stayOnMap = !failed;
    if (failed) {
      summary.title = 'Вылазка провалена: не осталось героев и замков';
      sfx.defeat();
    }
  }

  app.spellbookOpen = false;
  app.auraPanelOpen = false;
  app.inspectedBattleUnitId = null;
  app.summary = summary;
  app.screen = 'SUMMARY';
  render();
}

function checkAndHandleBattleEnd() {
  if (!app.battle || !app.battle.finished) return false;
  if (app.endTimer) return true;
  const waitMs = Math.max(420, app.combatAnimator.lockUntil - performance.now() + 260);
  app.endTimer = setTimeout(() => {
    app.endTimer = null;
    finalizeBattleNow();
  }, waitMs);
  return true;
}

function scheduleUnlockRefresh() {
  if (app.unlockTimer) clearTimeout(app.unlockTimer);
  const waitMs = Math.max(40, app.combatAnimator.lockUntil - performance.now() + 25);
  app.unlockTimer = setTimeout(() => {
    app.unlockTimer = null;
    if (app.screen === 'BATTLE' && app.battle && !app.battle.finished) {
      render();
      scheduleAiIfNeeded();
    }
  }, waitMs);
}

function scheduleAiIfNeeded() {
  if (app.aiTimer) {
    clearTimeout(app.aiTimer);
    app.aiTimer = null;
  }
  if (app.screen !== 'BATTLE' || !app.battle || app.battle.finished || app.battle.hotseat) return;
  const active = getActiveUnit(app.battle);
  if (active && active.team === 'enemy') {
    const animRemain = Math.max(0, app.combatAnimator.lockUntil - performance.now());
    app.aiTimer = setTimeout(() => {
      app.aiTimer = null;
      if (app.screen !== 'BATTLE' || !app.battle || app.battle.finished) return;
      runEnemyAiTurn(app.battle);
      flushBattleEvents();
      if (!checkAndHandleBattleEnd()) {
        render();
        scheduleUnlockRefresh();
      } else {
        render();
      }
    }, Math.max(440, animRemain + 220));
  }
}

function renderTopBar() {
  const screenName =
    app.screen === 'TAVERN'
      ? 'Таверна'
      : app.screen === 'HERO'
        ? 'Экран героя'
        : app.screen === 'MAP'
          ? 'Карта вылазки'
          : app.screen === 'BATTLE'
            ? 'Тактическая арена'
            : 'Итоги';

  const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
  const power = calcSquadPower(activeHeroes).total;

  return `
    <header class="topbar">
      <div class="topbar-brand">Цитадель Вылазок</div>
      <div class="topbar-meta tabular">
        <span class="soft">${screenName}</span>
        <span class="topbar-sep">·</span>
        <span class="stat-inline">Золото <strong class="gold">${app.save.metaGold}</strong></span>
        <span class="topbar-sep">·</span>
        <span class="stat-inline">Рейтинг <strong class="soft">${power}</strong></span>
        ${
          app.screen === 'MAP' && app.expedition
            ? `<span class="topbar-sep">·</span>
               <span class="stat-inline">Карта <strong class="gold">${app.expedition.localGold}</strong></span>`
            : ''
        }
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn-sm btn-ghost" data-top="mute">
          ${sfx.isMuted() ? 'Звук: выкл' : 'Звук: вкл'}
        </button>
        <button type="button" class="btn-sm btn-danger" data-top="reset">
          Сброс
        </button>
      </div>
    </header>
  `;
}

let lastRenderedScreen = null;
const SCROLL_PRESERVE_SELECTORS = [
  '.hero-doll-panel',
  '.hero-right-panel .panel-body',
  '.homm-skills-list',
  '.homm-squad-left',
  '.homm-squad-right',
  '.map-sidebar .sidebar-section.scroll-y',
  '.battle-log-list',
  '.spellbook-grid',
  '.tavern-zone-body',
  '.prog-accordion-list',
  '.scroll-y',
];

function captureScrollSnapshot() {
  const snap = [];
  if (lastRenderedScreen !== app.screen) return snap;
  for (const sel of SCROLL_PRESERVE_SELECTORS) {
    const els = rootEl.querySelectorAll(sel);
    els.forEach((el, idx) => {
      if (el.scrollTop > 0 || el.scrollLeft > 0) {
        snap.push({ sel, idx, top: el.scrollTop, left: el.scrollLeft });
      }
    });
  }
  return snap;
}

function restoreScrollSnapshot(snap) {
  if (!snap || !snap.length) return;
  for (const entry of snap) {
    const el = rootEl.querySelectorAll(entry.sel)[entry.idx];
    if (el) {
      el.scrollTop = entry.top;
      el.scrollLeft = entry.left;
    }
  }
}

function render() {
  const scrollSnap = captureScrollSnapshot();
  lastRenderedScreen = app.screen;

  if (app.cleanupView) {
    app.cleanupView();
    app.cleanupView = null;
  }

  rootEl.innerHTML = `${renderTopBar()}<main id="view-root" style="flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;"></main>`;
  const viewRoot = document.getElementById('view-root');

  rootEl.querySelector('[data-top="mute"]').addEventListener('click', () => {
    sfx.toggleMute();
    render();
  });
  rootEl.querySelector('[data-top="reset"]').addEventListener('click', () => {
    openConfirmModal({
      title: 'Сбросить сохранение?',
      body: 'Все герои, уровни, перки, предметы, золото и купленные слоты таверны вернутся к начальному состоянию.',
      confirmText: 'Сбросить',
      danger: true,
      onConfirm: () => {
        clearTimers();
        app.save = clearSave();
        app.expedition = null;
        app.battle = null;
        app.summary = null;
        app.focusedHeroId = null;
        app.inspectedHeroId = null;
        app.tavernZoneModal = null;
        app.tavernZoneHistory = [];
        app.expandedPerkHeroId = null;
        app.mapPerkHeroId = null;
        app.garrisonPickHeroId = null;
        app.squadModalSquadId = null;
        app.castleModalId = null;
        app.selectedMapSizeId = DEFAULT_MAP_SIZE_ID;
        app.selectedDifficulty = DEFAULT_EXPEDITION_DIFFICULTY;
        app.screen = 'TAVERN';
        showToast('Сохранение сброшено.');
        render();
      },
    });
  });

  if (app.screen === 'TAVERN') {
    app.cleanupView = renderTavernView(viewRoot, app, actions) || null;
  } else if (app.screen === 'HERO') {
    app.cleanupView = renderHeroView(viewRoot, app, actions) || null;
  } else if (app.screen === 'MAP') {
    app.cleanupView = renderMapView(viewRoot, app, actions) || null;
  } else if (app.screen === 'BATTLE') {
    app.cleanupView = renderBattleView(viewRoot, app, actions) || null;
  } else if (app.screen === 'SUMMARY') {
    app.cleanupView = renderSummaryView(viewRoot, app, actions) || null;
  }

  restoreScrollSnapshot(scrollSnap);
}

function resolveTileArrival(exp, step) {
  const tile = exp.tiles[step.y][step.x];
  const obj = tile.object;

  // HoMM3-агр: сначала проверяем саму клетку и 8 соседних на наличие бродячего врага (не соперника)
  const isDirectRival = Boolean(obj && obj.type === OBJECT_TYPES.ENEMY && !obj.cleared && obj.isRivalHeroSquad);
  const aggro = isDirectRival ? null : getAggroEnemyAt(exp, step.x, step.y);
  if (aggro) {
    const enemyObj = aggro.obj;
    sfx.click();
    const battleSq = getActiveSquad(exp);
    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    app.battle = createBattleState({
      mode: 'map_enemy',
      title: aggro.direct ? enemyObj.label : `Нападение: ${enemyObj.label}`,
      playerHeroes: battleSq.heroes,
      supportUnits: battleSq.supportUnits,
      slotOrder: battleSq.slotOrder,
      enemyGroup: enemyObj.enemy,
      castleAtkPct: exp.capturedCastleBonusAtk,
      castleDefPct: exp.capturedCastleBonusDef,
      castleRegenPct: exp.capturedCastleRegenPct || 0,
      lootLevel: enemyObj.lootLevel,
      goldReward: enemyObj.goldReward,
      mapTilePos: { x: aggro.x, y: aggro.y },
    });
    if (!aggro.direct) {
      exp.log.unshift(`Отряд «${enemyObj.label}» перехватил вас с соседней клетки!`);
      showToast(`⚔ Перехват: ${enemyObj.label}!`);
    }
    app.screen = 'BATTLE';
    return 'battle';
  }

  if (!obj) return false;

  if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
    obj.opened = true;
    exp.chestsOpened = (exp.chestsOpened || 0) + 1;
    sfx.coin();
    if (obj.isChoice && Array.isArray(obj.options) && obj.options.length >= 2) {
      app.chestModal = {
        chestId: obj.id,
        label: obj.label || 'Сундук с сокровищами',
        options: obj.options.slice(0, 2),
        pos: { x: step.x, y: step.y },
      };
      showToast('Сундук найден! Выберите одну из двух наград.');
      return true;
    }
    if (obj.item) {
      const activeSq = getActiveSquad(exp);
      const firstHero = activeSq?.heroes?.[0] || null;
      const firstSup = activeSq?.supportUnits?.[0] || null;
      exp.log.unshift(`Сундук с артефактом: найден «${obj.item.name}».`);
      if (app.lootModal && Array.isArray(app.lootModal.items)) {
        app.lootModal.items.push(obj.item);
      } else {
        app.lootModal = {
          title: 'Артефакт из сундука',
          items: [obj.item],
          selected: firstHero
            ? { kind: 'hero', id: firstHero.id }
            : firstSup
              ? { kind: 'support', id: firstSup.id }
              : null,
        };
      }
      showToast(`В сундуке найден артефакт: ${obj.item.name}!`);
      return true;
    }
    const instant = obj.instantReward || (obj.options && obj.options[0]) || { kind: 'gold', amount: obj.gold || 100 };
    const res = applyChestReward(exp, instant);
    showToast(`Сундук: ${res.message}`);
    return true;
  }

  if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
    sfx.click();
    const battleSq = getActiveSquad(exp);
    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    if (obj.isRivalHeroSquad && obj.rival) {
      app.battle = createBattleState({
        mode: 'raid_duel',
        title: obj.label,
        playerHeroes: battleSq.heroes,
        supportUnits: battleSq.supportUnits,
        slotOrder: battleSq.slotOrder,
        rival: obj.rival,
        castleAtkPct: exp.capturedCastleBonusAtk,
        castleDefPct: exp.capturedCastleBonusDef,
        castleRegenPct: exp.capturedCastleRegenPct || 0,
        lootLevel: obj.lootLevel,
        goldReward: obj.goldReward,
        mapTilePos: { x: step.x, y: step.y },
      });
    } else {
      app.battle = createBattleState({
        mode: 'map_enemy',
        title: obj.label,
        playerHeroes: battleSq.heroes,
        supportUnits: battleSq.supportUnits,
        slotOrder: battleSq.slotOrder,
        enemyGroup: obj.enemy,
        castleAtkPct: exp.capturedCastleBonusAtk,
        castleDefPct: exp.capturedCastleBonusDef,
        castleRegenPct: exp.capturedCastleRegenPct || 0,
        lootLevel: obj.lootLevel,
        goldReward: obj.goldReward,
        mapTilePos: { x: step.x, y: step.y },
      });
    }
    app.screen = 'BATTLE';
    return 'battle';
  }

  if (obj.type === OBJECT_TYPES.CASTLE && !obj.captured) {
    const hasGuard = Boolean(obj.enemy && Array.isArray(obj.enemy.units) && obj.enemy.units.length > 0);
    if (!hasGuard) {
      obj.owner = 'p1';
      obj.captured = true;
      ensureCastleState(obj, exp);
      exp.castlesCaptured = (exp.castlesCaptured || 0) + 1;
      recalcCastleBonuses(exp);
      exp.log.unshift(`Замок «${obj.label}» перешёл под ваш контроль (без охраны).`);
      sfx.buff();
      showToast(`Замок «${obj.label}» теперь ваш!`);
      return true;
    }
    sfx.click();
    const battleSq = getActiveSquad(exp);
    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    app.battle = createBattleState({
      mode: 'map_castle',
      title: `Штурм: ${obj.label}`,
      playerHeroes: battleSq.heroes,
      supportUnits: battleSq.supportUnits,
      slotOrder: battleSq.slotOrder,
      enemyGroup: obj.enemy,
      castleAtkPct: exp.capturedCastleBonusAtk,
      castleDefPct: exp.capturedCastleBonusDef,
      castleRegenPct: exp.capturedCastleRegenPct || 0,
      siegeLevel: Math.max(1, Number(obj.level || 1)),
      siegeDefenderTeam: 'enemy',
      siegeCastleName: obj.label,
      lootLevel: obj.lootLevel,
      goldReward: Math.round((65 + obj.income) * (exp.goldRewardMult || 1)),
      mapTilePos: { x: step.x, y: step.y },
    });
    app.screen = 'BATTLE';
    return 'battle';
  }

  if (obj.type === OBJECT_TYPES.GOLD_PILE && !obj.collected) {
    obj.collected = true;
    const resKey = obj.resource || 'gold';
    const amount = Math.max(1, Number(obj.amount ?? obj.gold ?? 1));
    const resMeta = RESOURCE_META[resKey] || RESOURCE_META.gold;
    if (resKey === 'gold') {
      exp.localGold += amount;
      exp.log.unshift(`Подобран золотой клад: +${amount} зол. карты.`);
      showToast(`Золотой клад: +${amount} зол. карты`);
    } else {
      exp[resKey] = (exp[resKey] || 0) + amount;
      exp.log.unshift(`Подобран ресурс «${obj.label}»: +${amount} ${resMeta.short.toLowerCase()}.`);
      showToast(`${obj.label}: +${amount} ${resMeta.name.toLowerCase()}`);
    }
    sfx.coin();
    return true;
  }

  if (obj.type === OBJECT_TYPES.MINE && obj.owner !== 'p1') {
    const recaptured = Boolean(obj.owner);
    obj.owner = 'p1';
    obj.captured = true;
    if (!recaptured) exp.minesCaptured = (exp.minesCaptured || 0) + 1;
    const resKey = obj.resource || 'gold';
    const resMeta = RESOURCE_META[resKey] || RESOURCE_META.gold;
    const resTxt = `+${obj.income} ${resMeta.short.toLowerCase()}/ход`;
    exp.log.unshift(`Захвачена шахта «${obj.label}» (${resTxt}).`);
    sfx.buff();
    showToast(`Шахта «${obj.label}» захвачена! ${resTxt}.`);
    return true;
  }

  if (obj.type === OBJECT_TYPES.SHRINE && !obj.visited) {
    obj.visited = true;
    if (obj.effect === 'heal_full') {
      for (const h of exp.heroes) {
        h.currentHp = null;
        h.currentHpRatio = 1;
      }
      exp.log.unshift(`${obj.label}: здоровье всего отряда восстановлено!`);
      showToast(`${obj.label}: отряд полностью исцелён!`);
    } else if (obj.effect === 'buff_atk') {
      exp.shrineBonusAtk = (exp.shrineBonusAtk || 0) + (obj.value || 0.1);
      recalcCastleBonuses(exp);
      exp.log.unshift(`${obj.label}: отряд получил +${Math.round((obj.value || 0.1) * 100)}% к атаке.`);
      showToast(`${obj.label}: +${Math.round((obj.value || 0.1) * 100)}% АТК!`);
    } else if (obj.effect === 'buff_def') {
      exp.shrineBonusDef = (exp.shrineBonusDef || 0) + (obj.value || 0.12);
      recalcCastleBonuses(exp);
      exp.log.unshift(`${obj.label}: отряд получил +${Math.round((obj.value || 0.12) * 100)}% к защите.`);
      showToast(`${obj.label}: +${Math.round((obj.value || 0.12) * 100)}% ЗАЩ!`);
    } else if (obj.effect === 'buff_move') {
      const sq = getActiveSquad(exp);
      const inc = obj.value || 1;
      exp.bonusMovePerm = (exp.bonusMovePerm || 0) + inc;
      for (const s of exp.squads || []) {
        s.maxMovePoints += inc;
      }
      if (sq) sq.movePoints += inc;
      syncActiveSquadMirror(exp);
      exp.log.unshift(`${obj.label}: +${inc} к запасу очков движения.`);
      showToast(`${obj.label}: +${inc} макс. ОД!`);
    }
    sfx.buff();
    return true;
  }

  if (obj.type === OBJECT_TYPES.DWELLING) {
    showToast(`Вы у «${obj.label}» — наймите бойцов справа.`);
    return true;
  }

  if (obj.type === OBJECT_TYPES.PORTAL) {
    showToast('Вы у портала выхода — нажмите «Выйти через портал» справа.');
    return true;
  }

  return false;
}

function animateMapTravel(exp, steps, remainingSteps = [], afterArrival = null) {
  const squad = getActiveSquad(exp);
  if (!squad || !steps.length) return;
  let idx = 0;
  let fromX = squad.x;
  let fromY = squad.y;
  let stepStart = performance.now();
  const stepDur = 115;

  app.mapTravel.active = true;
  app.mapTravel.renderX = fromX;
  app.mapTravel.renderY = fromY;

  const tick = (now) => {
    if (app.screen !== 'MAP' || !app.expedition) {
      app.mapTravel.active = false;
      app.travelRafId = null;
      return;
    }

    const target = steps[idx];
    const dx = target.x - fromX;
    if (dx !== 0) app.mapTravel.facing = dx > 0 ? 1 : -1;

    const p = Math.min(1, (now - stepStart) / stepDur);
    const ease = 1 - Math.pow(1 - p, 2);
    const rx = fromX + (target.x - fromX) * ease;
    const ry = fromY + (target.y - fromY) * ease;
    app.mapTravel.renderX = rx;
    app.mapTravel.renderY = ry;
    app.mapTravel.hopLift = -Math.sin(p * Math.PI) * 6;

    // Плавное следование камеры за идущим отрядом
    if (exp.camera) {
      exp.camera.x += (rx - exp.camera.x) * 0.28;
      exp.camera.y += (ry - exp.camera.y) * 0.28;
    }

    if (p >= 1) {
      const cost = getStepCost(exp, fromX, fromY, target.x, target.y);
      squad.movePoints = Math.max(0, Number((squad.movePoints - cost).toFixed(2)));
      squad.x = target.x;
      squad.y = target.y;
      exp.selectedTile = { x: target.x, y: target.y };
      syncActiveSquadMirror(exp);
      revealTilesAround(exp, target.x, target.y, 5);
      sfx.step();

      // Если вошли на клетку с другим дружественным отрядом — объединяемся
      const otherSquad = getSquadAt(exp, target.x, target.y, squad.id);
      if (otherSquad) {
        const res = mergeSquads(exp, squad.id, otherSquad.id);
        if (res.ok) {
          sfx.buff();
          showToast(`Отряды объединены под началом «${res.squad.name}».`);
        } else {
          showToast(res.reason);
        }
        app.mapTravel.active = false;
        app.mapTravel.hopLift = 0;
        app.travelRafId = null;
        render();
        return;
      }

      const stop = resolveTileArrival(exp, target);
      if (stop === 'battle') {
        squad.queuedPath = null;
        app.mapTravel.active = false;
        app.travelRafId = null;
        render();
        scheduleAiIfNeeded();
        return;
      }

      idx += 1;
      if (stop || idx >= steps.length) {
        squad.queuedPath = !stop && remainingSteps.length > 0 ? remainingSteps : null;
        app.mapTravel.active = false;
        app.mapTravel.hopLift = 0;
        app.travelRafId = null;
        if (!stop && remainingSteps.length > 0) {
          showToast(`ОД закончились. Осталось ${remainingSteps.length} кл. пути — нажмите «Конец хода».`);
        } else if (!stop && typeof afterArrival === 'function') {
          afterArrival();
        }
        render();
        return;
      }

      fromX = target.x;
      fromY = target.y;
      stepStart = now;
    }

    app.travelRafId = requestAnimationFrame(tick);
  };

  app.travelRafId = requestAnimationFrame(tick);
}

function saveSquadPositionsFromExpedition(exp) {
  if (!exp || exp.hotseat || !app.save) return;
  const activeSq = getActiveSquad(exp);
  const candidateSq =
    activeSq && (activeSq.owner || 'p1') === 'p1' && ((activeSq.heroes?.length || 0) > 0 || (activeSq.supportUnits?.length || 0) > 0)
      ? activeSq
      : (exp.squads || []).find(
          (s) => (s.owner || 'p1') === 'p1' && ((s.heroes?.length || 0) > 0 || (s.supportUnits?.length || 0) > 0)
        ) || activeSq;
  if (!candidateSq) return;

  const supById = new Map((candidateSq.supportUnits || []).map((s) => [s.id, s]));
  const rawOrder = Array.isArray(candidateSq.slotOrder) ? candidateSq.slotOrder : [];
  const nextOrder = Array(MAX_ACTIVE_SQUAD).fill(null);
  const placed = new Set();

  for (let i = 0; i < MAX_ACTIVE_SQUAD; i++) {
    const tok = rawOrder[i];
    if (typeof tok !== 'string') continue;
    if (tok.startsWith('hero:')) {
      const hid = tok.slice(5);
      if (app.save.activeHeroIds.includes(hid) && !placed.has(`hero:${hid}`)) {
        nextOrder[i] = `hero:${hid}`;
        placed.add(`hero:${hid}`);
      }
    } else if (tok.startsWith('support:')) {
      const sup = supById.get(tok.slice(8));
      const key = sup?.typeId ? `support:${sup.typeId}` : null;
      if (key && Number(app.save.activeServants?.[sup.typeId] || 0) > 0 && !placed.has(key)) {
        nextOrder[i] = key;
        placed.add(key);
      }
    }
  }

  // Сохраняем также оставшихся активных героев/существ (например, из гарнизона или другого отряда)
  const placeFree = (key) => {
    if (placed.has(key)) return;
    const freeIdx = nextOrder.findIndex((v) => v === null);
    if (freeIdx !== -1) {
      nextOrder[freeIdx] = key;
      placed.add(key);
    }
  };
  for (const h of candidateSq.heroes || []) {
    if (h?.id && app.save.activeHeroIds.includes(h.id)) placeFree(`hero:${h.id}`);
  }
  for (const hid of app.save.activeHeroIds) placeFree(`hero:${hid}`);
  for (const [typeId, cnt] of Object.entries(app.save.activeServants || {})) {
    if (Number(cnt || 0) > 0) placeFree(`support:${typeId}`);
  }

  const nextHeroIds = [];
  for (const tok of nextOrder) {
    if (typeof tok === 'string' && tok.startsWith('hero:')) {
      const hid = tok.slice(5);
      if (!nextHeroIds.includes(hid)) nextHeroIds.push(hid);
    }
  }
  for (const hid of app.save.activeHeroIds) {
    if (!nextHeroIds.includes(hid)) nextHeroIds.push(hid);
  }
  app.save.squadSlotOrder = nextOrder;
  app.save.activeHeroIds = nextHeroIds;
  syncTavernSquadSlotOrder(app.save);
}

const actions = {
  // ---------------- TAVERN ----------------
  moveTavernSquadSlot(fromIdx, toIdx) {
    const res = moveTavernSquadSlot(app.save, fromIdx, toIdx);
    if (!res.ok) return;
    if (res.swapped) {
      sfx.click();
      saveProgress();
      render();
    }
  },

  toggleActiveHero(heroId) {
    sfx.click();
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    if (hero.postedInCastle) {
      showToast('Снимите героя с поста в замке, чтобы взять в отряд.');
      return;
    }
    const ids = app.save.activeHeroIds;
    const idx = ids.indexOf(heroId);
    if (idx !== -1) {
      const reserveCount = app.save.heroes.filter((h) => !ids.includes(h.id)).length;
      if (reserveCount >= app.save.tavernSlots) {
        showToast('Нет свободных мест в резерве таверны. Купите дополнительное место у стойки трактирщика.');
        return;
      }
      ids.splice(idx, 1);
    } else {
      if (getActiveSquadSlotCount(app.save) >= MAX_ACTIVE_SQUAD) {
        showToast(`В отряде максимум ${MAX_ACTIVE_SQUAD} ячеек (герои и существа).`);
        return;
      }
      ids.push(heroId);
    }
    clampActiveServants(app.save);
    saveProgress();
    render();
  },

  adjustActiveServant(typeId, delta) {
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    if (!app.save.activeServants) app.save.activeServants = {};
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    const cap = getHeroSpecSlots(activeHeroes).byType[typeId] || 0;
    const owned = Math.max(0, Math.floor(Number(app.save.creatureReserve[typeId] || 0)));
    const maxTake = Math.min(cap, owned);
    const cur = Math.max(0, Math.floor(Number(app.save.activeServants[typeId] || 0)));
    if (cur === 0 && delta > 0 && getActiveSquadSlotCount(app.save) >= MAX_ACTIVE_SQUAD) {
      showToast(`В отряде заняты все ${MAX_ACTIVE_SQUAD} ячеек.`);
      return;
    }
    const next = Math.max(0, Math.min(maxTake, cur + Number(delta || 0)));
    if (next === cur) {
      if (delta > 0 && cap <= 0) {
        showToast('Добавьте в отряд героя со специализацией на этот вид существ.');
      } else if (delta > 0 && cur >= cap) {
        showToast(`Достигнут лимит отряда (${cap}) по специализациям героев.`);
      } else if (delta > 0 && cur >= owned) {
        showToast('В резерве таверны больше нет существ этого вида.');
      }
      return;
    }
    if (next > 0) app.save.activeServants[typeId] = next;
    else {
      delete app.save.activeServants[typeId];
      if (app.inspectedTavernServant === typeId) app.inspectedTavernServant = null;
    }
    sfx.click();
    saveProgress();
    render();
  },

  setInnkeeperTab(tab) {
    sfx.click();
    app.innkeeperTab = tab === 'units' ? 'units' : 'heroes';
    render();
  },

  inspectTavernServant(typeId) {
    sfx.click();
    app.inspectedTavernServant = typeId || null;
    if (typeId && app.tavernZoneModal !== 'recruiter' && app.tavernZoneModal !== 'counter') {
      app.tavernZoneModal = null;
      app.tavernZoneHistory = [];
    }
    render();
  },

  toggleShowUnavailableSkills() {
    sfx.click();
    app.showUnavailableSkills = app.showUnavailableSkills === false;
    render();
  },

  focusHero(heroId) {
    sfx.click();
    app.focusedHeroId = heroId;
    render();
  },

  togglePerkPanel(heroId) {
    sfx.click();
    app.expandedPerkHeroId = app.expandedPerkHeroId === heroId ? null : heroId;
    render();
  },

  investTavernPerk(heroId, branchId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const res = allocateHeroPerk(hero, branchId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    saveProgress();
    render();
  },

  changeTavernPerkOption(heroId, branchId, field, value) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    if (updateHeroPerkOption(hero, branchId, field, value)) {
      sfx.click();
      saveProgress();
      render();
    }
  },

  toggleCastlePost(heroId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    if (!hero.postedInCastle && app.save.activeHeroIds.includes(heroId)) {
      showToast('Сначала уберите героя из активного отряда.');
      return;
    }
    hero.postedInCastle = !hero.postedInCastle;
    sfx.click();
    showToast(
      hero.postedInCastle
        ? `${hero.name} назначен на пост в замке.`
        : `${hero.name} снят с поста в замке.`
    );
    saveProgress();
    render();
  },

  setInventoryFilter(filter) {
    sfx.click();
    app.inventoryFilter = filter;
    render();
  },

  openTavernZone(zoneId) {
    sfx.click();
    if (!zoneId) {
      if (Array.isArray(app.tavernZoneHistory) && app.tavernZoneHistory.length > 0) {
        const prev = app.tavernZoneHistory.pop();
        app.tavernZoneModal = prev || null;
      } else {
        app.tavernZoneModal = null;
      }
      if (app.tavernZoneModal !== 'board') app.hotseatDraft = null;
      render();
      return;
    }
    if (app.tavernZoneModal && app.tavernZoneModal !== zoneId) {
      if (!Array.isArray(app.tavernZoneHistory)) app.tavernZoneHistory = [];
      app.tavernZoneHistory.push(app.tavernZoneModal);
    }
    app.tavernZoneModal = zoneId;
    if (zoneId !== 'board') app.hotseatDraft = null;
    app.inspectedTavernServant = null;
    render();
  },

  openHeroScreen(heroId) {
    sfx.click();
    app.tavernZoneModal = null;
    app.tavernZoneHistory = [];
    app.inspectedTavernServant = null;
    app.inspectedHeroId = heroId;
    app.focusedHeroId = heroId;
    app.screen = 'HERO';
    render();
  },

  returnToTavern() {
    sfx.click();
    app.screen = 'TAVERN';
    render();
  },

  cycleInspectedHero(delta) {
    const heroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (heroes.length <= 1) return;
    const curIdx = heroes.findIndex((h) => h.id === app.inspectedHeroId);
    if (curIdx === -1) return;
    const next = (curIdx + delta + heroes.length) % heroes.length;
    sfx.click();
    app.inspectedHeroId = heroes[next].id;
    app.focusedHeroId = heroes[next].id;
    render();
  },

  setHeroTab(tab) {
    sfx.click();
    app.heroTab = tab === 'chest' ? 'chest' : 'progression';
    render();
  },

  setChestFilter(filter) {
    sfx.click();
    app.chestFilter = filter || 'all';
    render();
  },

  toggleProgSection(sectionId) {
    if (!sectionId) return;
    sfx.click();
    const cur = app.openProgSections[sectionId] !== false;
    app.openProgSections = { ...app.openProgSections, [sectionId]: !cur };
    render();
  },

  investStatPoint(heroId, statKey) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const res = investHeroStat(hero, statKey);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    saveProgress();
    render();
  },

  instantLevelUp(heroId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const needed = Math.max(1, xpToNextLevel(hero.level) - (hero.xp || 0));
    const res = applyHeroXp(hero, needed);
    sfx.buff();
    saveProgress();
    render();
    if (res.levelsGained > 0) {
      showToast(`${hero.name}: уровень повышен до ${res.newLevel} (+${res.levelsGained * 4} оч. развития).`);
    }
  },

  heroUnequipDollSlot(heroId, slotKey) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const res = unequipDollSlot(app.save, hero, slotKey);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.click();
    if (res.hadRealItem) {
      showToast(res.placed === 'backpack' ? 'Предмет убран в рюкзак.' : 'Предмет убран в сундук таверны.');
    }
    saveProgress();
    render();
  },

  heroRemoveFromBelt(heroId, beltIdx) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero || !hero.belt?.[beltIdx]) return;
    const item = hero.belt[beltIdx];
    hero.belt[beltIdx] = null;
    const where = storeItemInBackpackOrChest(app.save, hero, item);
    sfx.click();
    showToast(where === 'backpack' ? 'Перенесено в рюкзак.' : 'Перенесено в сундук таверны.');
    saveProgress();
    render();
  },

  heroEquipFromBackpack(heroId, bpIdx) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero || !hero.backpack?.[bpIdx]) return;
    const item = hero.backpack[bpIdx];
    hero.backpack[bpIdx] = null;
    const res = equipItemOnDoll(app.save, hero, item);
    if (!res.ok) {
      hero.backpack[bpIdx] = item;
      showToast(res.reason);
      return;
    }
    sfx.click();
    showToast(`${hero.name} надевает: ${item.name}.`);
    saveProgress();
    render();
  },

  heroBackpackToBelt(heroId, bpIdx) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero || !hero.backpack?.[bpIdx]) return;
    const item = hero.backpack[bpIdx];
    const res = placeConsumableInBelt(hero, item);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    hero.backpack[bpIdx] = null;
    sfx.click();
    showToast(`Добавлено на пояс: ${item.name}.`);
    saveProgress();
    render();
  },

  heroBackpackToChest(heroId, bpIdx) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero || !hero.backpack?.[bpIdx]) return;
    const item = hero.backpack[bpIdx];
    hero.backpack[bpIdx] = null;
    app.save.inventory.push(item);
    sfx.click();
    showToast(`Убрано в сундук: ${item.name}.`);
    saveProgress();
    render();
  },

  heroEquipFromChest(heroId, itemId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    const idx = app.save.inventory.findIndex((it) => it.id === itemId);
    if (!hero || idx === -1) return;
    const item = app.save.inventory[idx];
    const res = equipItemOnDoll(app.save, hero, item);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    app.save.inventory.splice(idx, 1);
    sfx.click();
    showToast(`${hero.name} надевает: ${item.name}.`);
    saveProgress();
    render();
  },

  heroChestToBelt(heroId, itemId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    const idx = app.save.inventory.findIndex((it) => it.id === itemId);
    if (!hero || idx === -1) return;
    const item = app.save.inventory[idx];
    const res = placeConsumableInBelt(hero, item);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    app.save.inventory.splice(idx, 1);
    sfx.click();
    showToast(`Добавлено на пояс: ${item.name}.`);
    saveProgress();
    render();
  },

  heroChestToBackpack(heroId, itemId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    const idx = app.save.inventory.findIndex((it) => it.id === itemId);
    if (!hero || idx === -1) return;
    const emptyIdx = hero.backpack.findIndex((x) => !x);
    if (emptyIdx === -1) {
      showToast('Личный рюкзак (10/10) заполнен.');
      return;
    }
    const [item] = app.save.inventory.splice(idx, 1);
    hero.backpack[emptyIdx] = item;
    sfx.click();
    showToast(`В рюкзак: ${item.name}.`);
    saveProgress();
    render();
  },

  buyTavernSlot() {
    const price = getSlotPrice(app.save);
    if (app.save.metaGold < price) return;
    app.save.metaGold -= price;
    app.save.tavernSlots += 1;
    sfx.coin();
    showToast(`Куплено +1 место в резерве таверны (всего: ${app.save.tavernSlots}).`);
    saveProgress();
    render();
  },

  buyCreatureToReserve(unitTypeId) {
    const res = buyReserveCreature(app.save, unitTypeId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.coin();
    showToast(`Нанят в резерв: ${res.name} (-${res.price} зол.).`);
    if (Array.isArray(app.tavernZoneHistory) && app.tavernZoneHistory.length > 0) {
      app.tavernZoneModal = app.tavernZoneHistory.pop() || null;
    }
    saveProgress();
    render();
  },

  buyShopItem(itemId) {
    const idx = (app.save.shopStock || []).findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const item = app.save.shopStock[idx];
    const price = item.buyPrice || 40;
    if (app.save.metaGold < price) {
      showToast(`Недостаточно золота (нужно ${price}).`);
      return;
    }
    app.save.metaGold -= price;
    app.save.shopStock.splice(idx, 1);
    app.save.inventory.push(item);
    sfx.coin();
    showToast(`Куплено в сундук: ${item.name}.`);
    saveProgress();
    render();
  },

  refreshShopStock() {
    if (app.save.metaGold < SHOP_REFRESH_PRICE) {
      showToast(`Недостаточно золота (нужно ${SHOP_REFRESH_PRICE}).`);
      return;
    }
    app.save.metaGold -= SHOP_REFRESH_PRICE;
    const avgLv =
      app.save.heroes.reduce((a, h) => a + h.level, 0) / Math.max(1, app.save.heroes.length);
    app.save.shopStock = generateShopStock(avgLv);
    sfx.click();
    showToast('Ассортимент лавки обновлён.');
    saveProgress();
    render();
  },

  registerTournament() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (!activeHeroes.length) {
      showToast('Выберите хотя бы одного героя в отряд.');
      return;
    }
    const power = calcSquadPower(activeHeroes).total;
    app.save.tournament = {
      registered: true,
      heroIds: activeHeroes.map((h) => h.id),
      power,
      registeredAt: Date.now(),
    };
    sfx.buff();
    showToast(`Отряд зарегистрирован в турнире (рейтинг ${power}).`);
    saveProgress();
    render();
  },

  unregisterTournament() {
    app.save.tournament = createDefaultTournamentState();
    sfx.click();
    showToast('Заявка на турнир снята.');
    saveProgress();
    render();
  },

  startTournamentTestBattle() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (!activeHeroes.length) {
      showToast('Выберите хотя бы одного героя.');
      return;
    }
    const power = calcSquadPower(activeHeroes).total;
    const pool = matchRivals(app.save.pvpRivals, power, 65);
    const rival =
      pool[0] ||
      generatePvpRivals(Math.floor(Math.random() * 10000))[0];
    if (!rival) return;
    const servantStacks = resolveSelectedServantStacks(activeHeroes, app.save.creatureReserve, app.save.activeServants);
    app.tavernZoneModal = null;
    app.tavernZoneHistory = [];
    sfx.click();
    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    app.battle = createBattleState({
      mode: 'pvp',
      title: `Турнирный тест-бой: «${rival.name}»`,
      playerHeroes: activeHeroes,
      supportUnits: servantStacks,
      rival,
      lootLevel: Math.max(1, Math.round(rival.power / 200)),
      goldReward: rival.rewardMetaGold,
    });
    app.screen = 'BATTLE';
    render();
    scheduleAiIfNeeded();
  },

  registerRaid() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (!activeHeroes.length) {
      showToast('Выберите хотя бы одного героя в отряд.');
      return;
    }
    const power = calcSquadPower(activeHeroes).total;
    app.save.raidRegistration = {
      registered: true,
      heroIds: activeHeroes.map((h) => h.id),
      power,
      registeredAt: Date.now(),
    };
    sfx.buff();
    showToast(`Отряд зарегистрирован на вылазку-матч (рейтинг ${power}).`);
    saveProgress();
    render();
  },

  unregisterRaid() {
    app.save.raidRegistration = createDefaultRaidRegistrationState();
    sfx.click();
    showToast('Заявка на вылазку-матч снята.');
    saveProgress();
    render();
  },

  startRaidTestMatch() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (!activeHeroes.length) {
      showToast('Выберите хотя бы одного героя.');
      return;
    }
    const power = calcSquadPower(activeHeroes).total;
    const count = Math.max(1, Math.min(4, Number(app.expeditionGoal?.rivalCount || 1)));
    const pool = matchRivals(app.save.pvpRivals, power, 65);
    const freshPool = generatePvpRivals(Math.floor(Math.random() * 10000));
    const combined = [...pool, ...freshPool];
    const rivals = [];
    for (let i = 0; i < count; i++) {
      const r = combined[i % combined.length];
      if (r) rivals.push(r);
    }
    if (!rivals.length) return;
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    clampActiveServants(app.save);
    const servantStacks = resolveSelectedServantStacks(activeHeroes, app.save.creatureReserve, app.save.activeServants);
    const sizeId = MAP_SIZES[app.selectedMapSizeId] ? app.selectedMapSizeId : DEFAULT_MAP_SIZE_ID;
    app.tavernZoneModal = null;
    app.tavernZoneHistory = [];
    app.hotseatDraft = null;
    sfx.click();
    app.expedition = createExpedition(activeHeroes, servantStacks, sizeId, {
      mode: 'raid',
      goal: 'rival',
      rivals,
    });
    app.mapPerkHeroId = null;
    app.garrisonPickHeroId = null;
    app.squadModalSquadId = null;
    app.castleModalId = null;
    const sq = getActiveSquad(app.expedition);
    app.mapTravel = {
      active: false,
      renderX: sq.x,
      renderY: sq.y,
      hopLift: 0,
      facing: 1,
    };
    showToast(`Вылазка-матч началась! Победите соперников (${rivals.length}).`);
    app.screen = 'MAP';
    render();
  },

  setExpeditionGoalType(goalType) {
    const valid = ['extract', 'rival', 'monsters'].includes(goalType) ? goalType : 'extract';
    app.expeditionGoal = {
      ...(app.expeditionGoal || { rivalCount: 1, monsterCounts: { elder_dragon: 1, lich_archon: 0, void_behemoth: 0 } }),
      type: valid,
    };
    sfx.click();
    render();
  },

  setExpeditionRivalCount(n) {
    const clamped = Math.max(1, Math.min(4, Math.floor(Number(n || 1))));
    app.expeditionGoal = {
      ...(app.expeditionGoal || { type: 'rival', monsterCounts: { elder_dragon: 1, lich_archon: 0, void_behemoth: 0 } }),
      type: 'rival',
      rivalCount: clamped,
    };
    sfx.click();
    render();
  },

  adjustExpeditionMonsterCount(enemyId, delta) {
    const prev = app.expeditionGoal || {
      type: 'monsters',
      rivalCount: 1,
      monsterCounts: { elder_dragon: 1, lich_archon: 0, void_behemoth: 0 },
    };
    const counts = { ...(prev.monsterCounts || {}) };
    const cur = Math.max(0, Math.floor(Number(counts[enemyId] || 0)));
    const next = Math.max(0, cur + Number(delta || 0));
    counts[enemyId] = next;
    app.expeditionGoal = { ...prev, type: 'monsters', monsterCounts: counts };
    sfx.click();
    render();
  },

  openHotseatDraft(kind = 'tournament') {
    if ((app.save.heroes?.length || 0) < 2) {
      showToast('Для режима «Горячий стул» нужно минимум 2 героя на аккаунте.');
      return;
    }
    const allIds = app.save.heroes.map((h) => h.id);
    const activeIds = app.save.activeHeroIds.filter((id) => allIds.includes(id));
    const p1HeroIds = [];
    const p2HeroIds = [];
    // Автоматически раскладываем стартовый выбор поровну между Игроком 1 и Игроком 2
    if (activeIds.length >= 2) {
      const half = Math.ceil(activeIds.length / 2);
      p1HeroIds.push(...activeIds.slice(0, half));
      p2HeroIds.push(...activeIds.slice(half));
    } else {
      p1HeroIds.push(allIds[0]);
      p2HeroIds.push(allIds[1]);
    }
    app.hotseatDraft = {
      kind: kind === 'raid' ? 'raid' : 'tournament',
      p1HeroIds,
      p2HeroIds,
    };
    sfx.click();
    render();
  },

  closeHotseatDraft() {
    app.hotseatDraft = null;
    sfx.click();
    render();
  },

  toggleHotseatHero(playerKey, heroId) {
    const draft = app.hotseatDraft;
    if (!draft) return;
    const key = playerKey === 'p2' ? 'p2HeroIds' : 'p1HeroIds';
    const otherKey = playerKey === 'p2' ? 'p1HeroIds' : 'p2HeroIds';
    if (draft[otherKey].includes(heroId)) return;
    const idx = draft[key].indexOf(heroId);
    if (idx !== -1) {
      draft[key].splice(idx, 1);
    } else if (draft[key].length < MAX_ACTIVE_SQUAD) {
      draft[key].push(heroId);
    }
    sfx.click();
    render();
  },

  launchHotseatMatch() {
    const draft = app.hotseatDraft;
    if (!draft) return;
    const p1Heroes = draft.p1HeroIds
      .map((id) => app.save.heroes.find((h) => h.id === id))
      .filter(Boolean)
      .map((h) => clone(h));
    const p2Heroes = draft.p2HeroIds
      .map((id) => app.save.heroes.find((h) => h.id === id))
      .filter(Boolean)
      .map((h) => clone(h));
    if (!p1Heroes.length || !p2Heroes.length) {
      showToast('Оба игрока должны выбрать хотя бы по одному герою.');
      return;
    }

    app.hotseatDraft = null;
    app.tavernZoneModal = null;
    app.tavernZoneHistory = [];
    sfx.click();

    if (draft.kind === 'raid') {
      const sizeId = MAP_SIZES[app.selectedMapSizeId] ? app.selectedMapSizeId : DEFAULT_MAP_SIZE_ID;
      app.expedition = createExpedition(p1Heroes, [], sizeId, {
        mode: 'hotseat_raid',
        p2Heroes,
        p2SupportUnits: [],
      });
      app.mapPerkHeroId = null;
      app.garrisonPickHeroId = null;
      app.squadModalSquadId = null;
      app.castleModalId = null;
      const sq = getActiveSquad(app.expedition);
      app.mapTravel = {
        active: false,
        renderX: sq.x,
        renderY: sq.y,
        hopLift: 0,
        facing: 1,
      };
      showToast('Вылазка «Горячий стул» началась! Ход Игрока 1.');
      app.screen = 'MAP';
      render();
      return;
    }

    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    app.battle = createBattleState({
      mode: 'pvp_hotseat',
      hotseat: true,
      title: 'Турнир «Горячий стул»',
      playerHeroes: p1Heroes,
      supportUnits: [],
      rival: {
        name: 'Игрок 2',
        heroes: p2Heroes,
        supportUnits: [],
      },
      lootLevel: 1,
      goldReward: 0,
    });
    app.screen = 'BATTLE';
    render();
  },

  hireHero(config = null) {
    const price = getHirePrice(app.save);
    const activeIds = app.save.activeHeroIds;
    const reserveCount = app.save.heroes.filter((h) => !activeIds.includes(h.id)).length;
    const hasSquadRoom = getActiveSquadSlotCount(app.save) < MAX_ACTIVE_SQUAD;
    const hasReserveRoom = reserveCount < app.save.tavernSlots;
    const maxTotalHeroes = MAX_ACTIVE_SQUAD + (app.save.tavernSlots || 0);

    if ((app.save.heroes?.length || 0) >= maxTotalHeroes) {
      showToast(`Достигнут лимит героев (${maxTotalHeroes}: отряд ${MAX_ACTIVE_SQUAD} + резерв ${app.save.tavernSlots || 0}).`);
      return;
    }
    if (!hasSquadRoom && !hasReserveRoom) {
      showToast('Отряд и резерв таверны заполнены. Расширьте резерв у стойки трактирщика.');
      return;
    }
    if (app.save.metaGold < price) {
      showToast(`Недостаточно золота (нужно ${price}).`);
      return;
    }

    const missingRoles = getMissingHireRoles(app.save.heroes);
    const orderedRoleIds = [...new Set([...missingRoles, ...ROLE_IDS])];
    const hasAllRoles = ROLE_IDS.every((id) => app.save.heroes.some((h) => h.role === id));

    const hireHeroLevel = 1;

    if (!config) {
      sfx.click();
      openHireHeroModal({
        roleIds: orderedRoleIds,
        roles: ROLES,
        presets: HERO_STAT_PRESETS,
        startingAbilities: STARTING_ABILITY_CHOICES,
        usedNames: app.save.heroes.map((h) => h.name),
        price,
        heroLevel: hireHeroLevel,
        hasAllRoles,
        hasSquadRoom,
        hasReserveRoom,
        drawPortrait: (canvas, heroPreview) => drawHeroPortraitSprite(canvas, heroPreview),
        onSelect: (chosenConfig) => actions.hireHero(chosenConfig),
      });
      return;
    }
    const hero =
      typeof config === 'string'
        ? createHeroOfRole(config, app.save.heroes, hireHeroLevel)
        : createCustomHero(config, app.save.heroes, hireHeroLevel);
    if (typeof config === 'object' && config?.testModelFile) {
      setTestHero3DModel(hero.id, config.testModelFile);
      if (config.use3DModel) hero.use3DModel = true;
    }
    const roleLabel = ROLES[hero.role]?.name || hero.role;
    app.save.metaGold -= price;
    app.save.heroes.push(hero);

    const wantsSquad = typeof config === 'object' && config !== null ? config.joinSquad !== false : true;
    const placedInSquad = (wantsSquad && hasSquadRoom) || (!hasReserveRoom && hasSquadRoom);
    if (placedInSquad) {
      app.save.activeHeroIds.push(hero.id);
    }

    app.focusedHeroId = hero.id;
    sfx.coin();
    showToast(
      placedInSquad
        ? `Нанят в отряд: ${hero.name} — ${roleLabel} (ур. ${hero.level}).`
        : `Нанят в резерв таверны: ${hero.name} — ${roleLabel} (ур. ${hero.level}).`
    );
    saveProgress();
    render();
  },

  dismissHero(heroId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    if (app.save.heroes.length <= 1) {
      showToast('Нельзя уволить последнего героя.');
      return;
    }
    if (hero.postedInCastle) {
      showToast('Сначала снимите героя с поста в замке.');
      return;
    }
    openConfirmModal({
      title: `Уволить наёмника «${hero.name}»?`,
      body: 'Герой будет удалён навсегда. Все надетые предметы, а также содержимое пояса и рюкзака вернутся в общий сундук таверны.',
      confirmText: 'Уволить',
      cancelText: 'Отмена',
      danger: true,
      onConfirm: () => {
        const idx = app.save.heroes.findIndex((h) => h.id === heroId);
        if (idx === -1 || app.save.heroes.length <= 1) return;
        const target = app.save.heroes[idx];
        const returned = [];
        for (const slotKey of ['helmet', 'armor', 'boots', 'gloves', 'mainHand', 'offHand']) {
          if (isEquippedRealItem(target[slotKey])) {
            returned.push(target[slotKey]);
            target[slotKey] = null;
          }
        }
        if (target.equipment && typeof target.equipment === 'object') {
          for (const k of Object.keys(target.equipment)) {
            if (target.equipment[k]) {
              returned.push(target.equipment[k]);
              target.equipment[k] = null;
            }
          }
        }
        for (const it of target.belt || []) {
          if (it) returned.push(it);
        }
        for (const it of target.backpack || []) {
          if (it) returned.push(it);
        }
        if (returned.length > 0) {
          if (!Array.isArray(app.save.inventory)) app.save.inventory = [];
          app.save.inventory.push(...returned);
        }
        app.save.heroes.splice(idx, 1);
        app.save.activeHeroIds = app.save.activeHeroIds.filter((id) => id !== heroId);
        clampActiveServants(app.save);

        const fallback = app.save.heroes.find((h) => app.save.activeHeroIds.includes(h.id)) || app.save.heroes[0] || null;
        if (app.focusedHeroId === heroId) app.focusedHeroId = fallback?.id || null;
        if (app.inspectedHeroId === heroId) {
          app.inspectedHeroId = fallback?.id || null;
          if (app.screen === 'HERO' && !app.inspectedHeroId) {
            app.screen = 'TAVERN';
          }
        }
        sfx.click();
        showToast(
          returned.length > 0
            ? `Уволен: ${target.name}. В сундук возвращено предметов: ${returned.length}.`
            : `Уволен: ${target.name}.`
        );
        saveProgress();
        render();
      },
    });
  },

  equipItem(itemId) {
    const hero = app.save.heroes.find((h) => h.id === app.focusedHeroId);
    if (!hero) return;
    actions.heroEquipFromChest(hero.id, itemId);
  },

  unequipItem(heroId, slotKey) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero || !hero.equipment[slotKey]) return;
    const item = hero.equipment[slotKey];
    hero.equipment[slotKey] = null;
    app.save.inventory.push(item);
    sfx.click();
    saveProgress();
    render();
  },

  setHeroVisualEquipment(heroId, slot, value) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    setHeroVisualSlot(hero, slot, value || null);
    sfx.click();
    saveProgress();
    render();
  },

  setHeroUse3DModel(heroId, enabled) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const allow = Boolean(enabled) && hasHero3DModel(hero);
    setHeroUse3DModel(hero, allow);
    sfx.click();
    saveProgress();
    render();
  },

  cycleHeroAppearance(heroId) {
    const hero = app.save.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const allowedRoles = getAvailableAppearanceRolesForHero(hero);
    if (allowedRoles.length <= 1) {
      showToast('Для текущего оружия доступна только одна внешность.');
      return;
    }
    const curIdx = allowedRoles.indexOf(hero.role);
    const nextRole = allowedRoles[(curIdx + 1) % allowedRoles.length];
    hero.role = nextRole;
    hero.portraitSeed = ((hero.portraitSeed || 0) + 1) % 5;
    sfx.click();
    showToast(`Внешность героя: ${ROLES[nextRole]?.name || nextRole}.`);
    saveProgress();
    render();
  },

  sellInventoryItem(itemId) {
    const idx = app.save.inventory.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const [item] = app.save.inventory.splice(idx, 1);
    app.save.metaGold += item.metaValue || 10;
    sfx.coin();
    showToast(`Продано: ${item.name} (+${item.metaValue || 10} зол.).`);
    saveProgress();
    render();
  },

  setPvpTolerance(value) {
    app.save.pvpTolerance = value;
    saveProgress();
    render();
  },

  rerollPvpRivals() {
    sfx.click();
    app.save.pvpSeed = Math.floor(Math.random() * 100000);
    app.save.pvpRivals = generatePvpRivals(app.save.pvpSeed);
    saveProgress();
    render();
  },

  startPvpBattle(rivalId) {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    const rival = app.save.pvpRivals.find((r) => r.id === rivalId);
    if (!activeHeroes.length || !rival) return;
    const servantStacks = resolveSelectedServantStacks(activeHeroes, app.save.creatureReserve, app.save.activeServants);
    sfx.click();
    app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
    app.battle = createBattleState({
      mode: 'pvp',
      title: `PvP против «${rival.name}»`,
      playerHeroes: activeHeroes,
      supportUnits: servantStacks,
      rival,
      lootLevel: Math.max(1, Math.round(rival.power / 200)),
      goldReward: rival.rewardMetaGold,
    });
    app.screen = 'BATTLE';
    render();
    scheduleAiIfNeeded();
  },

  // ---------------- EXPEDITION MAP ----------------
  setMapSize(sizeId) {
    if (!MAP_SIZES[sizeId]) return;
    sfx.click();
    app.selectedMapSizeId = sizeId;
    render();
  },

  setExpeditionDifficulty(diffId) {
    const id = Number(diffId);
    if (!EXPEDITION_DIFFICULTIES[id]) return;
    sfx.click();
    app.selectedDifficulty = id;
    render();
  },

  setCastleFaction(factionId) {
    if (!CASTLE_FACTIONS[factionId]) return;
    sfx.click();
    app.selectedCastleFaction = factionId;
    render();
  },

  openSquadMenu(squadId, selectUnit = null) {
    if (!app.expedition) return;
    sfx.click();
    const targetId = squadId || getActiveSquad(app.expedition)?.id || null;
    app.squadModalSquadId = targetId;
    const sq = (app.expedition.squads || []).find((s) => s.id === targetId);
    if (selectUnit && selectUnit.id) {
      app.squadModalSelected = { kind: selectUnit.kind, id: selectUnit.id };
    } else if (sq?.heroes?.[0]) {
      app.squadModalSelected = { kind: 'hero', id: sq.heroes[0].id };
    } else if (sq?.supportUnits?.[0]) {
      app.squadModalSelected = { kind: 'support', id: sq.supportUnits[0].id };
    } else {
      app.squadModalSelected = null;
    }
    render();
  },

  selectSquadModalUnit(kind, id) {
    sfx.click();
    app.squadModalSelected = { kind, id };
    render();
  },

  toggleUnavailableMapSkills() {
    sfx.click();
    app.showUnavailableMapSkills = app.showUnavailableMapSkills === false ? true : false;
    render();
  },
  toggleMapHeroStats() {
    sfx.click();
    app.mapHeroStatsOpen = app.mapHeroStatsOpen === false ? true : false;
    render();
  },
  toggleMapProgSection(sectionId) {
    if (!sectionId) return;
    sfx.click();
    if (!app.openMapProgSections) app.openMapProgSections = {};
    const cur = app.openMapProgSections[sectionId] !== false;
    app.openMapProgSections = { ...app.openMapProgSections, [sectionId]: !cur };
    render();
  },

  closeSquadMenu() {
    if (!app.squadModalSquadId) return;
    sfx.click();
    app.squadModalSquadId = null;
    app.castleModalId = null;
    app.squadModalSelected = null;
    render();
  },

  reorderSquadSlot(squadId, fromIdx, toIdx) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const sq = (exp.squads || []).find((s) => s.id === squadId) || getActiveSquad(exp);
    if (!sq) return;
    const res = moveSquadSlot(sq, fromIdx, toIdx);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    if (res.swapped) {
      syncActiveSquadMirror(exp);
      sfx.click();
      render();
    }
  },

  transferOrSplitUnitToTile(sourceSquadId, kind, unitId, targetX, targetY) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const source = (exp.squads || []).find((s) => s.id === sourceSquadId) || getActiveSquad(exp);
    if (!source) return;
    if (source.x === targetX && source.y === targetY) return;

    const friend = getSquadAt(exp, targetX, targetY, source.id);
    if (friend) {
      const tr = transferUnitBetweenSquads(exp, source.id, friend.id, kind, unitId);
      if (!tr.ok) showToast(tr.reason);
      else {
        sfx.buff();
        showToast(kind === 'hero' ? `${tr.unit.name} перешёл в отряд «${friend.name}».` : `Стек передан в отряд «${friend.name}».`);
      }
      render();
      return;
    }

    if (kind === 'hero') {
      const res = splitHeroToNewSquad(exp, source.id, unitId, null, { x: targetX, y: targetY });
      if (!res.ok) {
        showToast(res.reason);
        return;
      }
      sfx.buff();
      showToast(`${res.hero.name} отделён на клетку (${targetX + 1}, ${targetY + 1}).`);
      render();
      return;
    }

    showToast('Чтобы отделить существ, перетащите их на соседний дружественный отряд.');
  },

  selectMapSquad(squadId) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const sq = selectSquad(exp, squadId);
    if (!sq) return;
    sfx.click();
    if (exp.camera) {
      exp.camera.x = sq.x;
      exp.camera.y = sq.y;
    }
    showToast(`Выбран отряд «${sq.name}».`);
    render();
  },

  splitSquadHero(sourceSquadId, heroId, moveSupportTypeId = null, targetPos = null) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const res = splitHeroToNewSquad(exp, sourceSquadId, heroId, moveSupportTypeId || null, targetPos);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    showToast(`${res.hero.name} вынесен в отдельный отряд.`);
    if (app.squadModalSquadId === sourceSquadId && app.squadModalSelected?.id === heroId) {
      const sq = (exp.squads || []).find((s) => s.id === sourceSquadId);
      app.squadModalSelected = sq?.heroes?.[0] ? { kind: 'hero', id: sq.heroes[0].id } : null;
    }
    render();
  },

  mergeAdjacentSquad(fromId, intoId) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const res = mergeSquads(exp, fromId, intoId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    app.squadModalSquadId = res.squad.id;
    showToast(`Отряды объединены под началом «${res.squad.name}».`);
    render();
  },

  centerCameraOnSquad() {
    const exp = app.expedition;
    if (!exp) return;
    const sq = getActiveSquad(exp);
    if (!sq) return;
    if (!exp.camera) exp.camera = { x: sq.x, y: sq.y, tileSize: 48 };
    exp.camera.x = sq.x;
    exp.camera.y = sq.y;
  },

  continueQueuedPath() {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const squad = getActiveSquad(exp);
    if (!squad?.queuedPath?.length) return;
    const path = squad.queuedPath;
    const affordableSteps = [];
    const remainingSteps = [];
    let remain = squad.movePoints;
    let prevX = squad.x;
    let prevY = squad.y;
    let outOfMp = false;

    for (const step of path) {
      const cost = getStepCost(exp, prevX, prevY, step.x, step.y);
      if (!outOfMp && cost <= remain + 0.001) {
        remain -= cost;
        affordableSteps.push(step);
        prevX = step.x;
        prevY = step.y;
      } else {
        outOfMp = true;
        remainingSteps.push(step);
      }
    }

    if (affordableSteps.length === 0) {
      showToast('Недостаточно очков хода. Нажмите «Конец хода».');
      return;
    }
    animateMapTravel(exp, affordableSteps, remainingSteps);
  },

  startExpedition() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (activeHeroes.length === 0) return;
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    clampActiveServants(app.save);
    const servantStacks = resolveSelectedServantStacks(activeHeroes, app.save.creatureReserve, app.save.activeServants);
    const sizeId = MAP_SIZES[app.selectedMapSizeId] ? app.selectedMapSizeId : DEFAULT_MAP_SIZE_ID;
    const goalCfg = app.expeditionGoal || { type: 'extract', rivalCount: 1, monsterCounts: { elder_dragon: 1 } };
    const diffId = EXPEDITION_DIFFICULTIES[app.selectedDifficulty] ? Number(app.selectedDifficulty) : DEFAULT_EXPEDITION_DIFFICULTY;
    const castleFaction = CASTLE_FACTIONS[app.selectedCastleFaction] ? app.selectedCastleFaction : DEFAULT_CASTLE_FACTION;
    const tavernSlotOrder = syncTavernSquadSlotOrder(app.save);
    const extraConfig = {
      goal: goalCfg.type || 'extract',
      difficulty: diffId,
      castleFaction,
      slotOrder: [...tavernSlotOrder],
    };

    if (extraConfig.goal === 'rival') {
      const power = calcSquadPower(activeHeroes).total;
      const count = Math.max(1, Math.min(4, Number(goalCfg.rivalCount || 1)));
      const pool = matchRivals(app.save.pvpRivals, power, 65);
      const freshPool = generatePvpRivals(Math.floor(Math.random() * 10000));
      const combined = [...pool, ...freshPool];
      extraConfig.mode = 'raid';
      extraConfig.rivals = Array.from({ length: count }, (_, i) => combined[i % combined.length]).filter(Boolean);
      showToast(`Вылазка (${MAP_SIZES[sizeId].label}): победите соперников (${extraConfig.rivals.length}).`);
    } else if (extraConfig.goal === 'monsters') {
      const counts = {};
      let totalMonsters = 0;
      for (const [mid, cnt] of Object.entries(goalCfg.monsterCounts || {})) {
        const n = Math.max(0, Math.floor(Number(cnt || 0)));
        if (n > 0) {
          counts[mid] = n;
          totalMonsters += n;
        }
      }
      if (totalMonsters === 0) {
        showToast('Выберите хотя бы одно чудище 7+ уровня.');
        return;
      }
      extraConfig.monsterCounts = counts;
      showToast(`Вылазка (${MAP_SIZES[sizeId].label}): 1 отряд чудищ 7+ ур. (существ: ${totalMonsters}).`);
    } else if (servantStacks.length > 0) {
      const totalServants = servantStacks.reduce((a, s) => a + s.count, 0);
      showToast(`Карта ${MAP_SIZES[sizeId].label}. С отрядом выходят существа: ${totalServants} (${servantStacks.length} стек.).`);
    } else {
      showToast(`Начата вылазка на карте ${MAP_SIZES[sizeId].label}.`);
    }

    sfx.click();
    app.expedition = createExpedition(activeHeroes, servantStacks, sizeId, extraConfig);
    app.mapPerkHeroId = null;
    app.garrisonPickHeroId = null;
    app.squadModalSquadId = null;
    app.castleModalId = null;
    const sq = getActiveSquad(app.expedition);
    app.mapTravel = {
      active: false,
      renderX: sq?.x ?? 0,
      renderY: sq?.y ?? 0,
      hopLift: 0,
      facing: 1,
    };
    app.screen = 'MAP';
    render();
  },

  clickMapTile(x, y) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const activeSquad = getActiveSquad(exp);
    if (!activeSquad) return;

    // Клик по другому отряду: дружественный выбираем, вражеский (в горячем стуле) атакуем!
    const clickedSquad = getSquadAt(exp, x, y);
    if (clickedSquad && clickedSquad.id !== activeSquad.id) {
      if (exp.hotseat && (clickedSquad.owner || 'p1') !== (activeSquad.owner || 'p1')) {
        const dist = Math.max(Math.abs(clickedSquad.x - activeSquad.x), Math.abs(clickedSquad.y - activeSquad.y));
        if (dist <= 1) {
          sfx.click();
          app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
          app.battle = createBattleState({
            mode: 'pvp_hotseat',
            hotseat: true,
            title: `Схватка в вылазке: ${activeSquad.name} vs ${clickedSquad.name}`,
            playerHeroes: activeSquad.heroes,
            supportUnits: activeSquad.supportUnits,
            slotOrder: activeSquad.slotOrder,
            rival: {
              name: clickedSquad.name,
              heroes: clickedSquad.heroes,
              supportUnits: clickedSquad.supportUnits,
            },
            castleAtkPct: exp.capturedCastleBonusAtk,
            castleDefPct: exp.capturedCastleBonusDef,
            castleRegenPct: exp.capturedCastleRegenPct || 0,
            lootLevel: exp.lootLevel || 1,
            goldReward: 0,
          });
          app.screen = 'BATTLE';
          render();
          return;
        }
        // Идём к ближайшей соседней свободной клетке возле отряда соперника
        let bestPath = null;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = clickedSquad.x + dx;
            const ny = clickedSquad.y + dy;
            const cand = findMapPath(exp, nx, ny, activeSquad);
            if (cand && (!bestPath || cand.cost < bestPath.cost)) bestPath = cand;
          }
        }
        if (!bestPath) {
          showToast('Невозможно подойти к отряду соперника.');
          return;
        }
        const affordableSteps = [];
        const remainingSteps = [];
        let remain = activeSquad.movePoints;
        let prevX = activeSquad.x;
        let prevY = activeSquad.y;
        let outOfMp = false;
        for (const step of bestPath.path) {
          const cost = getStepCost(exp, prevX, prevY, step.x, step.y);
          if (!outOfMp && cost <= remain + 0.001) {
            remain -= cost;
            affordableSteps.push(step);
            prevX = step.x;
            prevY = step.y;
          } else {
            outOfMp = true;
            remainingSteps.push(step);
          }
        }
        if (affordableSteps.length === 0) {
          activeSquad.queuedPath = bestPath.path;
          showToast('Недостаточно ОД — подойдите ближе на следующем ходу.');
          render();
          return;
        }
        animateMapTravel(exp, affordableSteps, remainingSteps);
        return;
      }
      // Союзный отряд: открываем меню обмена как в HoMM3 (если рядом — сразу, иначе подходим)
      const dist = Math.max(Math.abs(clickedSquad.x - activeSquad.x), Math.abs(clickedSquad.y - activeSquad.y));
      if (dist <= 1) {
        actions.openSquadExchange(activeSquad.id, clickedSquad.id);
        return;
      }
      let bestPath = null;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = clickedSquad.x + dx;
          const ny = clickedSquad.y + dy;
          const cand = findMapPath(exp, nx, ny, activeSquad);
          if (cand && (!bestPath || cand.cost < bestPath.cost)) bestPath = cand;
        }
      }
      if (!bestPath) {
        showToast('Невозможно подойти к союзному отряду для обмена.');
        return;
      }
      const affordableSteps = [];
      const remainingSteps = [];
      let remain = activeSquad.movePoints;
      let prevX = activeSquad.x;
      let prevY = activeSquad.y;
      let outOfMp = false;
      for (const step of bestPath.path) {
        const cost = getStepCost(exp, prevX, prevY, step.x, step.y);
        if (!outOfMp && cost <= remain + 0.001) {
          remain -= cost;
          affordableSteps.push(step);
          prevX = step.x;
          prevY = step.y;
        } else {
          outOfMp = true;
          remainingSteps.push(step);
        }
      }
      if (affordableSteps.length === 0) {
        activeSquad.queuedPath = bestPath.path;
        showToast('Недостаточно ОД — подойдите ближе к союзному отряду для обмена.');
        render();
        return;
      }
      animateMapTravel(exp, affordableSteps, remainingSteps, () => {
        const distNow = Math.max(Math.abs(clickedSquad.x - activeSquad.x), Math.abs(clickedSquad.y - activeSquad.y));
        if (distNow <= 1) {
          app.castleModalId = null;
          app.squadModalSquadId = null;
          app.exchangeModal = { leftSquadId: activeSquad.id, rightSquadId: clickedSquad.id, selectedSlot: null };
          sfx.click();
        }
      });
      return;
    }

    const res = findMapPath(exp, x, y, activeSquad);
    if (!res) {
      showToast('Клетка недоступна.');
      return;
    }

    if (res.path.length === 0) {
      exp.selectedTile = { x, y };
      activeSquad.queuedPath = null;
      render();
      return;
    }

    const affordableSteps = [];
    const remainingSteps = [];
    let remain = activeSquad.movePoints;
    let prevX = activeSquad.x;
    let prevY = activeSquad.y;
    let outOfMp = false;

    for (const step of res.path) {
      const cost = getStepCost(exp, prevX, prevY, step.x, step.y);
      if (!outOfMp && cost <= remain + 0.001) {
        remain -= cost;
        affordableSteps.push(step);
        prevX = step.x;
        prevY = step.y;
      } else {
        outOfMp = true;
        remainingSteps.push(step);
      }
    }

    if (affordableSteps.length === 0) {
      activeSquad.queuedPath = res.path;
      showToast(`Путь проложен (${res.path.length} кл.). Недостаточно ОД — нажмите «Конец хода».`);
      render();
      return;
    }

    animateMapTravel(exp, affordableSteps, remainingSteps);
  },

  endMapTurn() {
    if (!app.expedition || app.mapTravel.active) return;
    sfx.click();
    const {
      income,
      woodIncome,
      metalIncome,
      sulfurIncome,
      crystalsIncome,
      mercuryIncome,
      gemsIncome,
      newWeek,
      date,
      hotseatNextPlayer,
    } = endExpeditionTurn(app.expedition);
    const incParts = [];
    if (income > 0) incParts.push(`+${income} зол.`);
    if (woodIncome > 0) incParts.push(`+${woodIncome} дер.`);
    if (metalIncome > 0) incParts.push(`+${metalIncome} мет.`);
    if (sulfurIncome > 0) incParts.push(`+${sulfurIncome} серы`);
    if (crystalsIncome > 0) incParts.push(`+${crystalsIncome} крис.`);
    if (mercuryIncome > 0) incParts.push(`+${mercuryIncome} ртути`);
    if (gemsIncome > 0) incParts.push(`+${gemsIncome} сам.`);
    const incText = incParts.join(', ');
    if (!hotseatNextPlayer && app.expedition.goal?.type === 'rival' && (app.expedition.rivalFactions || []).some((f) => f && f.alive && !f.defeated)) {
      const aiRes = runAllRivalTurns(app.expedition, newWeek);
      if (aiRes.pendingAttack) {
        const { faction, squad, pos } = aiRes.pendingAttack;
        app.chestModal = null;
        app.castleModalId = null;
        app.squadModalSquadId = null;
        app.combatAnimator = createCombatAnimator(app.battleOptions.speed || 1);
        const defendingTileObj = app.expedition.tiles?.[pos?.y]?.[pos?.x]?.object;
        const defendingCastle =
          defendingTileObj && defendingTileObj.type === OBJECT_TYPES.CASTLE && defendingTileObj.owner === 'p1'
            ? defendingTileObj
            : null;
        app.battle = createBattleState({
          mode: 'raid_duel',
          title: defendingCastle ? `Оборона замка: ${defendingCastle.label}` : `Атака соперника: ${faction.name}`,
          playerHeroes: squad.heroes,
          supportUnits: squad.supportUnits,
          slotOrder: squad.slotOrder,
          rival: faction.rival,
          castleAtkPct: app.expedition.capturedCastleBonusAtk,
          castleDefPct: app.expedition.capturedCastleBonusDef,
          castleRegenPct: app.expedition.capturedCastleRegenPct || 0,
          siegeLevel: defendingCastle ? Math.max(1, Number(defendingCastle.level || 1)) : 0,
          siegeDefenderTeam: defendingCastle ? 'ally' : null,
          siegeCastleName: defendingCastle ? defendingCastle.label : null,
          lootLevel: Math.max(app.expedition.lootLevel || 1, 2),
          goldReward: Math.max(80, faction.rival?.rewardMetaGold || 100),
          mapTilePos: pos,
        });
        showToast(`Соперник «${faction.name}» атакует ваш отряд!`);
        app.screen = 'BATTLE';
        render();
        return;
      }
      if (isExpeditionFailed(app.expedition)) {
        const exp = app.expedition;
        syncExpeditionCreaturesToReserve(app.save, exp);
        saveSquadPositionsFromExpedition(exp);
        saveProgress();
        sfx.defeat();
        app.summary = {
          type: 'battle',
          mode: 'map_enemy',
          victory: false,
          expeditionFailed: true,
          stayOnMap: false,
          title: 'Вылазка провалена: не осталось героев и замков',
          rounds: exp.turn,
          goldReward: 0,
          rows: [],
          droppedItems: [],
        };
        app.expedition = null;
        app.battle = null;
        app.lootModal = null;
        app.castleModalId = null;
        app.squadModalSquadId = null;
        app.screen = 'SUMMARY';
        render();
        return;
      }
      const rivalNote = aiRes.events.length > 0 ? ` Соперники: ${aiRes.events[0]}` : '';
      if (newWeek) {
        showToast(`Неделя ${date.week}, День ${date.day}: прирост в жилищах!${incText ? ` (${incText})` : ''}${rivalNote}`);
      } else {
        showToast(`День ${date.day}.${incText ? ` Доход: ${incText}.` : ''}${rivalNote}`);
      }
      render();
      return;
    }
    if (hotseatNextPlayer) {
      showToast(`Неделя ${date.week}, День ${date.day} — Ход ${hotseatNextPlayer === 'p2' ? 'Игрока 2' : 'Игрока 1'}.`);
    } else if (newWeek) {
      showToast(`Неделя ${date.week}, День ${date.day}: прирост существ в жилищах!${incText ? ` (${incText})` : ''}`);
    } else if (incText) {
      showToast(`День ${date.day}. Доход: ${incText}.`);
    }
    render();
  },

  chooseChestReward(optionIdx) {
    if (!app.expedition || !app.chestModal) return;
    const opt = app.chestModal.options?.[Number(optionIdx)];
    app.chestModal = null;
    if (!opt) {
      render();
      return;
    }
    const res = applyChestReward(app.expedition, opt);
    sfx.buff();
    showToast(`Получено: ${res.message}`);
    render();
  },

  hireDwellingUnit(dwellingId) {
    if (!app.expedition) return;
    const obj = findCastleById(app.expedition, dwellingId);
    if (!obj) return;
    const res = hireFromDwelling(app.expedition, obj);
    if (res.ok) {
      sfx.coin();
      showToast(
        res.merged
          ? `Пополнен стек: ${res.unit.name} ×${res.unit.count}.`
          : `Нанят в отряд: ${res.unit.name}.`
      );
    } else {
      showToast(res.reason);
    }
    render();
  },

  hireSupport(unitTypeId) {
    if (!app.expedition) return;
    const res = hireSupportUnit(app.expedition, unitTypeId);
    if (res.ok) {
      sfx.coin();
      showToast(
        res.merged
          ? `Пополнен стек: ${res.unit.name} ×${res.unit.count}.`
          : `Нанят: ${res.unit.name}.`
      );
    } else {
      showToast(res.reason);
    }
    render();
  },

  hireCastleSpecUnit(unitTypeId, discountPct, specRank) {
    if (!app.expedition) return;
    const res = hireSupportUnit(app.expedition, unitTypeId, discountPct, specRank);
    if (res.ok) {
      sfx.coin();
      const name = getCreatureTemplate(unitTypeId)?.name || res.unit.name;
      showToast(`Нанят со скидкой: ${name}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  dismissSupport(unitId) {
    if (!app.expedition) return;
    sfx.click();
    dismissSupportUnit(app.expedition, unitId);
    render();
  },

  openCastleMenu(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj || castleObj.type !== OBJECT_TYPES.CASTLE || !castleObj.captured) {
      showToast('Сначала захватите замок на карте.');
      return;
    }
    sfx.click();
    ensureCastleState(castleObj, app.expedition);
    app.squadModalSquadId = null;
    app.chestModal = null;
    app.castleModalId = castleObj.id;
    app.castleSelectedSlot = null;
    if (!app.castleSelectedBuilding) app.castleSelectedBuilding = 'town_hall';
    if (!app.castleViewTab) app.castleViewTab = 'town';
    render();
  },

  closeCastleMenu() {
    if (!app.castleModalId) return;
    sfx.click();
    app.castleModalId = null;
    app.castleSelectedSlot = null;
    render();
  },

  setCastleTab(tab) {
    sfx.click();
    app.castleViewTab = tab === 'list' ? 'list' : 'town';
    render();
  },

  selectCastleBuilding(key) {
    sfx.click();
    app.castleSelectedBuilding = key || 'town_hall';
    render();
  },

  upgradeCastleTownHall(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeTownHall(app.expedition, castleObj);
    if (res.ok) {
      triggerBuildingRevealFlash('town_hall');
      sfx.buff();
      showToast(`Построено: ${res.townHall.name} (+${res.townHall.goldIncome} зол./день).`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  upgradeCastleMageGuild(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeMageGuild(app.expedition, castleObj);
    if (res.ok) {
      triggerBuildingRevealFlash('mage_guild');
      sfx.buff();
      showToast(`${res.mageGuild.name}: +${res.mageGuild.mpRegen} MP/ход героям в замке.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  upgradeCastleInfirmary(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeInfirmary(app.expedition, castleObj);
    if (res.ok) {
      triggerBuildingRevealFlash('infirmary');
      sfx.buff();
      showToast(`${res.infirmary.name}: +${res.infirmary.hpRegen} HP/ход героям в замке.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  healCastleHero(castleId, heroId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = healHeroInCastle(app.expedition, castleObj, heroId);
    if (res.ok) {
      sfx.heal();
      showToast(`${res.hero.name}: +${res.healed} HP за ${res.cost} зол.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  restoreCastleHeroMp(castleId, heroId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = restoreHeroMpInCastle(app.expedition, castleObj, heroId);
    if (res.ok) {
      sfx.buff();
      showToast(`${res.hero.name}: +${res.restored} MP за ${res.cost} зол.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  resurrectCastleHero(castleId, heroId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = resurrectHeroInCastle(app.expedition, castleObj, heroId);
    if (res.ok) {
      sfx.buff();
      if (castleObj.x != null && castleObj.y != null) {
        app.mapTravel = {
          active: false,
          renderX: castleObj.x,
          renderY: castleObj.y,
          hopLift: 0,
          facing: 1,
        };
      }
      const verb = res.status === 'fled' ? 'возвращён в строй' : 'воскрешён';
      showToast(`${res.hero.name} ${verb} в замке «${castleObj.label}» за ${res.cost} зол.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  upgradeCastleDwellingBuilding(castleId, unitTypeId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeCastleDwelling(app.expedition, castleObj, unitTypeId);
    if (res.ok) {
      triggerBuildingRevealFlash(unitTypeId);
      sfx.buff();
      showToast(`${res.dwelling.name} ур. ${res.dwelling.level}: прирост ${res.dwelling.weeklyGrowth}/нед. (+${res.addedStock} в наличии).`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  clickCastleSlot(castleId, row, idx) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const sel = app.castleSelectedSlot;
    if (!sel) {
      app.castleSelectedSlot = { row, idx };
      sfx.click();
      render();
      return;
    }
    if (sel.row === row && sel.idx === idx) {
      app.castleSelectedSlot = null;
      sfx.click();
      render();
      return;
    }
    const res = transferCastleSlot(app.expedition, castleObj, sel.row, sel.idx, row, idx);
    app.castleSelectedSlot = null;
    if (!res.ok) {
      showToast(res.reason || 'Невозможно переместить отряд.');
    } else if (!res.noop) {
      sfx.click();
    }
    render();
  },

  dropCastleSlot(castleId, fromRow, fromIdx, toRow, toIdx) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    app.castleSelectedSlot = null;
    const res = transferCastleSlot(app.expedition, castleObj, fromRow, fromIdx, toRow, toIdx);
    if (!res.ok) {
      showToast(res.reason || 'Невозможно переместить отряд.');
    } else if (!res.noop) {
      sfx.click();
    }
    render();
  },

  openSquadExchange(leftSquadId, rightSquadId) {
    if (!app.expedition) return;
    if (!leftSquadId || !rightSquadId || leftSquadId === rightSquadId) return;
    app.castleModalId = null;
    app.squadModalSquadId = null;
    app.exchangeModal = { leftSquadId, rightSquadId, selectedSlot: null };
    sfx.click();
    render();
  },

  closeSquadExchange() {
    if (!app.exchangeModal) return;
    app.exchangeModal = null;
    sfx.click();
    render();
  },

  clickExchangeSlot(side, idx) {
    const ex = app.exchangeModal;
    if (!ex || !app.expedition) return;
    const sel = ex.selectedSlot;
    if (!sel) {
      ex.selectedSlot = { side, idx };
      sfx.click();
      render();
      return;
    }
    if (sel.side === side && sel.idx === idx) {
      ex.selectedSlot = null;
      sfx.click();
      render();
      return;
    }
    const res = transferSquadExchangeSlot(
      app.expedition,
      ex.leftSquadId,
      ex.rightSquadId,
      sel.side,
      sel.idx,
      side,
      idx
    );
    ex.selectedSlot = null;
    if (!res.ok) {
      showToast(res.reason || 'Невозможно выполнить обмен.');
    } else if (!res.noop) {
      sfx.click();
    }
    render();
  },

  swapExchangeCreatures() {
    const ex = app.exchangeModal;
    if (!ex || !app.expedition) return;
    const res = swapAllSquadCreatures(app.expedition, ex.leftSquadId, ex.rightSquadId);
    ex.selectedSlot = null;
    if (res.ok) {
      sfx.buff();
      showToast('Стеки существ поменялись местами.');
    } else {
      showToast(res.reason);
    }
    render();
  },

  moveAllExchangeCreatures(direction) {
    const ex = app.exchangeModal;
    if (!ex || !app.expedition) return;
    const fromId = direction === 'right_to_left' ? ex.rightSquadId : ex.leftSquadId;
    const intoId = direction === 'right_to_left' ? ex.leftSquadId : ex.rightSquadId;
    const res = moveAllCreaturesBetweenSquads(app.expedition, fromId, intoId);
    ex.selectedSlot = null;
    if (res.ok) {
      sfx.click();
      showToast(`Передано стеков существ: ${res.moved}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  mergeExchangeSquads() {
    const ex = app.exchangeModal;
    if (!ex || !app.expedition) return;
    const res = mergeSquads(app.expedition, ex.rightSquadId, ex.leftSquadId);
    if (res.ok) {
      app.exchangeModal = null;
      sfx.buff();
      showToast(`Отряды объединены под началом «${res.squad.name}».`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  switchActiveFromExchange(squadId) {
    if (!app.expedition || !squadId) return;
    selectSquad(app.expedition, squadId);
    sfx.click();
    render();
  },

  swapCastleHeroesAction(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = swapCastleHeroes(app.expedition, castleObj);
    app.castleSelectedSlot = null;
    if (res.ok) {
      sfx.buff();
      showToast('Герои поменялись местами.');
    } else {
      showToast(res.reason);
    }
    render();
  },

  storeAllCastleCreatures(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = storeAllCreaturesInCastle(app.expedition, castleObj);
    app.castleSelectedSlot = null;
    if (res.ok) {
      sfx.click();
      showToast(`Оставлено в гарнизоне отрядов: ${res.moved}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  takeAllCastleCreatures(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = takeAllCreaturesFromCastle(app.expedition, castleObj);
    app.castleSelectedSlot = null;
    if (res.ok) {
      sfx.click();
      showToast(`Забрано из гарнизона отрядов: ${res.moved}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  upgradeMapCastle(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeCastle(app.expedition, castleObj);
    if (res.ok) {
      sfx.buff();
      const fortName = res.fortification?.name || `ур. ${castleObj.level}`;
      showToast(`Укрепления замка ур. ${castleObj.level}: ${fortName}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  buildCastleBuilding(castleId, unitTypeId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = buildCastleDwelling(app.expedition, castleObj, unitTypeId);
    if (res.ok) {
      triggerBuildingRevealFlash(unitTypeId);
      sfx.buff();
      showToast(`Построено: ${res.dwelling.name} (доступно ${res.dwelling.stock} ${res.dwelling.unitName}).`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  hireCastleUnit(castleId, unitTypeId, qty = 1) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = hireCastleCreature(app.expedition, castleObj, unitTypeId, qty);
    if (res.ok) {
      sfx.coin();
      showToast(`Нанято: ${res.unit?.name || unitTypeId} ×${res.count}.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  assignGarrison(castleId, heroId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = assignHeroToCastle(app.expedition, castleObj, heroId);
    if (res.ok) {
      sfx.buff();
      if (app.mapPerkHeroId === heroId) app.mapPerkHeroId = null;
      showToast(`${res.hero.name} оставлен в гарнизоне.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  retrieveGarrison(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = retrieveHeroFromCastle(app.expedition, castleObj);
    if (res.ok) {
      sfx.click();
      showToast(`${res.hero.name} возвращён в отряд.`);
    } else {
      showToast(res.reason);
    }
    render();
  },

  toggleMapPerkPanel(heroId) {
    sfx.click();
    app.mapPerkHeroId = app.mapPerkHeroId === heroId ? null : heroId;
    render();
  },

  investMapPerk(heroId, branchId) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero) return;
    const res = allocateHeroPerk(hero, branchId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    if (branchId === 'global:map_speed') {
      for (const sq of app.expedition.squads || []) {
        if ((sq.heroes || []).some((h) => h.id === heroId)) {
          sq.maxMovePoints += 2;
          sq.movePoints += 2;
        }
      }
      syncActiveSquadMirror(app.expedition);
    }
    sfx.buff();
    render();
  },

  changeMapPerkOption(heroId, branchId, field, value) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero) return;
    if (updateHeroPerkOption(hero, branchId, field, value)) {
      sfx.click();
      render();
    }
  },

  investMapHeroStat(heroId, statKey) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero) return;
    const res = investHeroStat(hero, statKey);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    render();
  },

  mapUnequipDoll(heroId, slotKey) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero) return;
    const res = unequipDollSlot(app.save, hero, slotKey);
    if (!res.ok) showToast(res.reason);
    else sfx.click();
    render();
  },

  mapEquipBackpackItem(heroId, bpIdx) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero || !Array.isArray(hero.backpack)) return;
    const item = hero.backpack[bpIdx];
    if (!item) return;
    hero.backpack[bpIdx] = null;
    const res = equipItemOnDoll(app.save, hero, item);
    if (!res.ok) {
      hero.backpack[bpIdx] = item;
      showToast(res.reason);
      return;
    }
    sfx.click();
    render();
  },

  mapMoveBackpackToBelt(heroId, bpIdx) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero || !Array.isArray(hero.backpack)) return;
    const item = hero.backpack[bpIdx];
    if (!item) return;
    const res = placeConsumableInBelt(hero, item);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    hero.backpack[bpIdx] = null;
    sfx.click();
    render();
  },

  mapUnequipBelt(heroId, beltIdx) {
    if (!app.expedition) return;
    const hero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
    if (!hero || !Array.isArray(hero.belt)) return;
    const item = hero.belt[beltIdx];
    if (!item) return;
    const emptyIdx = hero.backpack.findIndex((x) => !x);
    if (emptyIdx === -1) {
      showToast('Личный рюкзак героя полон.');
      return;
    }
    hero.belt[beltIdx] = null;
    hero.backpack[emptyIdx] = item;
    sfx.click();
    render();
  },

  selectLootModalUnit(kind, id) {
    if (!app.lootModal) return;
    app.lootModal.selected = { kind, id };
    sfx.click();
    render();
  },

  closeLootModal() {
    app.lootModal = null;
    sfx.click();
    render();
  },

  takeAllLootItems() {
    if (!app.expedition || !app.lootModal) return;
    const activeSquad = getActiveSquad(app.expedition);
    const items = Array.isArray(app.lootModal.items) ? app.lootModal.items : [];
    if (items.length === 0) {
      app.lootModal = null;
      sfx.click();
      render();
      return;
    }
    const squadHeroes = activeSquad?.heroes || [];
    if (squadHeroes.length === 0) {
      showToast('В отряде нет героев, чтобы забрать предметы.', true);
      return;
    }

    const selHeroId = app.lootModal.selected?.kind === 'hero' ? app.lootModal.selected.id : null;
    const orderedHeroes = [
      ...squadHeroes.filter((h) => h.id === selHeroId),
      ...squadHeroes.filter((h) => h.id !== selHeroId),
    ];
    for (const h of orderedHeroes) {
      normalizeHeroVisualEquipment(h);
      normalizeHeroProgressionAndStorage(h);
    }

    const remaining = [];
    let takenCount = 0;
    for (const item of items) {
      if (!item) continue;
      let placed = false;
      for (const h of orderedHeroes) {
        const freeIdx = h.backpack.findIndex((slot) => !slot);
        if (freeIdx !== -1) {
          h.backpack[freeIdx] = item;
          takenCount += 1;
          placed = true;
          break;
        }
      }
      if (!placed) remaining.push(item);
    }

    app.lootModal.items = remaining;
    if (takenCount > 0) sfx.loot();
    else sfx.click();

    if (remaining.length === 0) {
      app.lootModal = null;
      if (takenCount > 0) {
        showToast(`Все предметы (${takenCount}) перенесены в рюкзаки.`);
      }
    } else if (takenCount === 0) {
      showToast('В рюкзаках отряда нет свободного места.', true);
    } else {
      showToast(`Забрано предметов: ${takenCount}. Не хватило места для ${remaining.length}.`, true);
    }
    render();
  },

  dropItemToHeroSlot({ sourceKind, sourceHeroId, sourceSlot, targetHeroId, targetType, targetSlot }) {
    if (!app.expedition) return;
    const allHeroes = getAllExpeditionHeroes(app.expedition);
    const lootItems = app.lootModal?.items || null;

    const getHero = (id) => {
      const h = allHeroes.find((x) => x.id === id);
      if (!h) return null;
      normalizeHeroVisualEquipment(h);
      normalizeHeroProgressionAndStorage(h);
      return h;
    };

    const putBackFallback = (hero, leftover) => {
      if (!leftover) return;
      const freeBp = hero?.backpack?.findIndex((x) => !x) ?? -1;
      if (freeBp !== -1) {
        hero.backpack[freeBp] = leftover;
        return;
      }
      if (lootItems) {
        lootItems.push(leftover);
        return;
      }
      showToast('Рюкзак героя заполнен — освободите место для предмета.');
    };

    // Извлекаем исходный предмет (с возможностью вернуть обратно при отказе)
    let item = null;
    let restoreSource = null;

    if (sourceKind === 'loot') {
      if (!lootItems) return;
      const idx = lootItems.findIndex((it) => it && it.id === sourceSlot);
      if (idx === -1) return;
      item = lootItems[idx];
      restoreSource = () => {
        if (!lootItems.includes(item)) lootItems.splice(Math.min(idx, lootItems.length), 0, item);
      };
      lootItems.splice(idx, 1);
    } else if (sourceKind === 'backpack') {
      const srcHero = getHero(sourceHeroId);
      const idx = Number(sourceSlot);
      if (!srcHero || !Number.isInteger(idx) || !srcHero.backpack[idx]) return;
      item = srcHero.backpack[idx];
      restoreSource = () => {
        srcHero.backpack[idx] = item;
      };
      srcHero.backpack[idx] = null;
    } else if (sourceKind === 'belt') {
      const srcHero = getHero(sourceHeroId);
      const idx = Number(sourceSlot);
      if (!srcHero || !Number.isInteger(idx) || !srcHero.belt[idx]) return;
      item = srcHero.belt[idx];
      restoreSource = () => {
        srcHero.belt[idx] = item;
      };
      srcHero.belt[idx] = null;
    } else if (sourceKind === 'doll') {
      const srcHero = getHero(sourceHeroId);
      const key = String(sourceSlot);
      if (!srcHero || !isEquippedRealItem(srcHero[key])) return;
      item = srcHero[key];
      restoreSource = () => {
        srcHero[key] = item;
      };
      const empties = {
        mainHand: { id: null, weaponType: null },
        offHand: { id: null, itemType: null },
        armor: { id: null, armorType: 'heavy' },
        helmet: { id: null, helmetType: null },
        boots: { id: null, bootsType: null },
        gloves: { id: null, glovesType: null },
      };
      srcHero[key] = empties[key] || null;
    } else {
      return;
    }

    // Куда переносим
    if (targetType === 'loot') {
      if (!lootItems) {
        restoreSource();
        return;
      }
      lootItems.push(item);
      sfx.click();
      render();
      return;
    }

    const dstHero = getHero(targetHeroId);
    if (!dstHero) {
      restoreSource();
      showToast('Выберите героя, чтобы положить предмет.');
      return;
    }

    if (targetType === 'heroCard') {
      const freeIdx = dstHero.backpack.findIndex((x) => !x);
      if (freeIdx === -1) {
        restoreSource();
        showToast(`Рюкзак героя ${dstHero.name} полон.`);
        return;
      }
      dstHero.backpack[freeIdx] = item;
      sfx.click();
      showToast(`«${item.name}» → рюкзак ${dstHero.name}`);
      render();
      return;
    }

    if (targetType === 'backpack') {
      const idx = Number(targetSlot);
      if (!Number.isInteger(idx) || idx < 0 || idx >= dstHero.backpack.length) {
        restoreSource();
        return;
      }
      const prev = dstHero.backpack[idx];
      dstHero.backpack[idx] = item;
      if (prev) {
        // Меняем местами при перетаскивании внутри/между ячейками
        if (sourceKind === 'backpack' && sourceHeroId === dstHero.id) {
          dstHero.backpack[Number(sourceSlot)] = prev;
        } else if (sourceKind === 'belt' && sourceHeroId === dstHero.id && prev.slot === 'consumable') {
          dstHero.belt[Number(sourceSlot)] = prev;
        } else if (sourceKind === 'loot' && lootItems) {
          lootItems.push(prev);
        } else {
          putBackFallback(dstHero, prev);
        }
      }
      sfx.click();
      render();
      return;
    }

    if (targetType === 'belt') {
      if (item.slot !== 'consumable') {
        restoreSource();
        showToast('На пояс можно помещать только расходники.');
        return;
      }
      const idx = Number(targetSlot);
      if (!Number.isInteger(idx) || idx < 0 || idx >= dstHero.belt.length) {
        restoreSource();
        return;
      }
      const prev = dstHero.belt[idx];
      dstHero.belt[idx] = item;
      if (prev) {
        if (sourceKind === 'belt' && sourceHeroId === dstHero.id) {
          dstHero.belt[Number(sourceSlot)] = prev;
        } else if (sourceKind === 'backpack' && sourceHeroId === dstHero.id) {
          dstHero.backpack[Number(sourceSlot)] = prev;
        } else if (sourceKind === 'loot' && lootItems) {
          lootItems.push(prev);
        } else {
          putBackFallback(dstHero, prev);
        }
      }
      sfx.click();
      render();
      return;
    }

    if (targetType === 'doll') {
      const targetKey = String(targetSlot);
      const validSlot = resolveDollSlotForItem(item, targetKey);
      if (!validSlot || validSlot !== targetKey) {
        restoreSource();
        showToast('Этот предмет не подходит для данного слота.');
        return;
      }
      if (targetKey === 'offHand' && isTwoHandedWeapon(dstHero.mainHand?.weaponType)) {
        restoreSource();
        showToast('Вторая рука занята двуручным оружием.');
        return;
      }
      const prevReal = isEquippedRealItem(dstHero[targetKey]) ? dstHero[targetKey] : null;
      const offHandReal =
        targetKey === 'mainHand' && isTwoHandedWeapon(item.weaponType) && isEquippedRealItem(dstHero.offHand)
          ? dstHero.offHand
          : null;

      // Ставим предмет напрямую, сохранив визуальные типы по умолчанию
      if (targetKey === 'mainHand') {
        const isMt = Boolean(item.isMount || item.slot === 'mount' || ['horse', 'wolf', 'bear'].includes(item.weaponType));
        const wt = isMt ? (item.weaponType || item.mountType || 'horse') : (item.weaponType || 'sword');
        dstHero.mainHand = { ...item, slot: 'weapon', weaponType: wt, ...(isMt ? { isMount: true } : {}) };
        if (isTwoHandedWeapon(wt)) dstHero.offHand = { id: null, itemType: null };
      } else if (targetKey === 'offHand') {
        dstHero.offHand = { ...item, itemType: item.itemType || item.weaponType || 'shield' };
      } else if (targetKey === 'armor') {
        dstHero.armor = { ...item, armorType: item.armorType || 'heavy' };
      } else if (targetKey === 'helmet') {
        dstHero.helmet = { ...item, helmetType: item.helmetType || 'knight_helm' };
      } else if (targetKey === 'boots') {
        dstHero.boots = { ...item, bootsType: item.bootsType || 'leather_boots' };
      } else if (targetKey === 'gloves') {
        dstHero.gloves = { ...item, glovesType: item.glovesType || 'leather_gloves' };
      }

      if (prevReal) {
        if (sourceKind === 'backpack' && sourceHeroId === dstHero.id) {
          dstHero.backpack[Number(sourceSlot)] = prevReal;
        } else if (sourceKind === 'loot' && lootItems) {
          lootItems.push(prevReal);
        } else {
          putBackFallback(dstHero, prevReal);
        }
      }
      if (offHandReal) {
        putBackFallback(dstHero, offHandReal);
      }
      sfx.buff();
      render();
      return;
    }

    restoreSource();
  },

  sellMapFieldItem(itemId) {
    if (!app.expedition) return;
    const item = sellFieldItem(app.expedition, itemId);
    if (item) {
      sfx.coin();
      showToast(`Продано: +${item.mapValue} золота карты.`);
    }
    render();
  },

  moveMapItemToExtract(itemId) {
    if (!app.expedition) return;
    const res = moveItemToExtractSlot(app.expedition, itemId);
    if (!res.ok) showToast(res.reason);
    else sfx.click();
    render();
  },

  moveMapItemToField(itemId) {
    if (!app.expedition) return;
    moveItemToFieldLoot(app.expedition, itemId);
    sfx.click();
    render();
  },

  extractViaPortal() {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;

    const garrisoned = getGarrisonedHeroes(exp);
    const returnedGarrisonNames = garrisoned.map((g) => g.hero.name);
    const allExpeditionHeroes = getAllExpeditionHeroes(exp);

    for (const expHero of allExpeditionHeroes) {
      const realHero = app.save.heroes.find((h) => h.id === expHero.id);
      if (realHero) {
        realHero.level = expHero.level;
        realHero.xp = expHero.xp;
        realHero.perkPoints = expHero.perkPoints;
        delete realHero.statPoints;
        realHero.bonusStats = clone(expHero.bonusStats || {});
        realHero.perks = clone(expHero.perks);
        realHero.mainHand = clone(expHero.mainHand);
        realHero.offHand = clone(expHero.offHand);
        realHero.armor = clone(expHero.armor);
        realHero.helmet = clone(expHero.helmet);
        realHero.boots = clone(expHero.boots);
        realHero.gloves = clone(expHero.gloves);
        realHero.belt = clone(expHero.belt);
        realHero.backpack = clone(expHero.backpack);
        if (Array.isArray(expHero.quickSpells)) {
          realHero.quickSpells = clone(expHero.quickSpells);
        }
      }
    }

    const carriedItems = [];
    for (const h of allExpeditionHeroes) {
      for (const slot of ['mainHand', 'offHand', 'armor', 'helmet', 'boots', 'gloves']) {
        if (h[slot]) carriedItems.push({ ...clone(h[slot]), ownerName: h.name });
      }
      for (const it of h.belt || []) {
        if (it) carriedItems.push({ ...clone(it), ownerName: `${h.name} (пояс)` });
      }
      for (const it of h.backpack || []) {
        if (it) carriedItems.push({ ...clone(it), ownerName: `${h.name} (рюкзак)` });
      }
    }
    const extractedItems = carriedItems;

    const castlePostBonus = calcTavernCastlePostYield(app.save.heroes);
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    const creatureSync = syncExpeditionCreaturesToReserve(app.save, exp);
    for (const [typeId, count] of Object.entries(castlePostBonus.creatures)) {
      app.save.creatureReserve[typeId] = (app.save.creatureReserve[typeId] || 0) + count;
    }

    const baseMetaBonus = Math.round(
      exp.localGold * 0.35 + exp.castlesCaptured * 25 + exp.battlesWon * 10
    );
    const metaBonus = baseMetaBonus + castlePostBonus.metaGold;
    saveSquadPositionsFromExpedition(exp);
    app.save.metaGold += metaBonus;
    app.save.expeditionsWon = (app.save.expeditionsWon || 0) + 1;
    saveProgress();
    sfx.victory();

    app.summary = {
      type: 'extraction',
      title: 'Успешная эвакуация через портал',
      victory: true,
      mode: 'extraction',
      rounds: exp.turn,
      goldReward: metaBonus,
      extractedItems,
      battlesWon: exp.battlesWon,
      castlesCaptured: exp.castlesCaptured,
      castlePostBonus,
      creatureSync,
      returnedGarrisonNames,
      rows: [],
      droppedItems: [],
    };
    app.expedition = null;
    app.lootModal = null;
    app.mapPerkHeroId = null;
    app.squadModalSquadId = null;
    app.castleModalId = null;
    app.screen = 'SUMMARY';
    render();
  },

  abortExpedition() {
    openConfirmModal({
      title: 'Прервать вылазку?',
      body: 'Вы вернётесь в таверну немедленно. Незастрахованная добыча, золото карты и опыт текущей вылазки будут потеряны.',
      confirmText: 'В таверну',
      danger: true,
      onConfirm: () => {
        clearTimers();
        if (app.expedition) {
          syncExpeditionCreaturesToReserve(app.save, app.expedition, { lossesOnly: true });
          saveSquadPositionsFromExpedition(app.expedition);
          saveProgress();
        }
        app.expedition = null;
        app.battle = null;
        app.mapPerkHeroId = null;
        app.squadModalSquadId = null;
        app.castleModalId = null;
        app.screen = 'TAVERN';
        showToast('Отряд отступил в таверну.');
        render();
      },
    });
  },

  // ---------------- BATTLE ----------------
  setBattleMode(mode, extra = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator)) return;
    sfx.click();
    app.battle.modeAction = mode;
    app.battle.hoverApproach = null;
    if (extra?.rangedMode) app.battle.activeRangedMode = extra.rangedMode;
    if (extra?.spellId) app.battle.activeSpellId = extra.spellId;
    if (extra?.skillId) app.battle.activeCombatSkillId = extra.skillId;
    render();
  },

  setBattleStance(stance) {
    if (!app.battle || isCombatAnimating(app.combatAnimator)) return;
    const active = getActiveUnit(app.battle);
    if (stance === 'ranged' && !canUnitUseRanged(active)) {
      showToast('Текущее оружие не позволяет вести дальнюю атаку.');
      return;
    }
    sfx.click();
    app.battle.attackStance = stance === 'ranged' ? 'ranged' : 'melee';
    app.battle.modeAction = 'move_attack';
    app.battle.hoverApproach = null;
    render();
  },

  setBattleSpeed(speed) {
    const valid = [1, 2, 4].includes(Number(speed)) ? Number(speed) : 1;
    sfx.click();
    app.battleOptions = {
      ...app.battleOptions,
      speed: valid,
    };
    setCombatAnimatorSpeed(app.combatAnimator, valid);
    render();
  },

  toggleBattleOption(key) {
    if (key !== 'showGrid' && key !== 'showMoveOnHover') return;
    sfx.click();
    app.battleOptions = {
      ...app.battleOptions,
      [key]: !app.battleOptions[key],
    };
    render();
  },

  toggleSpellbook(force = null) {
    sfx.click();
    app.spellbookOpen = force === null ? !app.spellbookOpen : Boolean(force);
    if (app.spellbookOpen) app.auraPanelOpen = false;
    render();
  },

  toggleAuraPanel(force = null) {
    sfx.click();
    app.auraPanelOpen = force === null ? !app.auraPanelOpen : Boolean(force);
    if (app.auraPanelOpen) app.spellbookOpen = false;
    render();
  },

  toggleBattleAura(auraId) {
    if (!app.battle || !auraId) return;
    const active = getActiveUnit(app.battle);
    if (!active || active.unitKind !== 'hero') return;
    const res = toggleUnitAura(app.battle, active.id, auraId);
    if (!res.ok) {
      if (res.reason) showToast(res.reason, true);
      return;
    }
    sfx.click();
    render();
  },

  setAllBattleAuras(enabled) {
    if (!app.battle) return;
    const active = getActiveUnit(app.battle);
    if (!active || active.unitKind !== 'hero') return;
    const res = setAllUnitAuras(app.battle, active.id, Boolean(enabled));
    if (enabled && res.skipped > 0) {
      showToast(
        res.changed > 0
          ? `Включено аур: ${res.changed}. Не хватило MP для ${res.skipped}.`
          : 'Недостаточно MP для включения аур.',
        res.changed === 0
      );
    }
    sfx.click();
    render();
  },

  assignQuickSpell(heroId, slotIdx, spellId) {
    if (slotIdx < 0 || slotIdx >= QUICK_SPELL_SLOTS || !spellId) return;
    const applyPin = (arrOwner) => {
      if (!arrOwner) return;
      if (!Array.isArray(arrOwner.quickSpells)) {
        arrOwner.quickSpells = Array(QUICK_SPELL_SLOTS).fill(null);
      }
      for (let i = 0; i < QUICK_SPELL_SLOTS; i++) {
        if (i !== slotIdx && arrOwner.quickSpells[i] === spellId) arrOwner.quickSpells[i] = null;
      }
      arrOwner.quickSpells[slotIdx] = spellId;
    };
    const realHero = app.save.heroes.find((h) => h.id === heroId);
    if (realHero) {
      applyPin(realHero);
      saveProgress();
    }
    if (app.expedition) {
      const expHero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
      applyPin(expHero);
    }
    if (app.battle) {
      const unit = app.battle.units.find((u) => u.sourceHeroId === heroId);
      applyPin(unit);
    }
    sfx.click();
    render();
  },

  clearQuickSpell(heroId, slotIdx) {
    if (slotIdx < 0 || slotIdx >= QUICK_SPELL_SLOTS) return;
    const realHero = app.save.heroes.find((h) => h.id === heroId);
    if (realHero && Array.isArray(realHero.quickSpells)) {
      realHero.quickSpells[slotIdx] = null;
      saveProgress();
    }
    if (app.expedition) {
      const expHero = getAllExpeditionHeroes(app.expedition).find((h) => h.id === heroId);
      if (expHero && Array.isArray(expHero.quickSpells)) {
        expHero.quickSpells[slotIdx] = null;
      }
    }
    if (app.battle) {
      const unit = app.battle.units.find((u) => u.sourceHeroId === heroId);
      if (unit && Array.isArray(unit.quickSpells)) {
        unit.quickSpells[slotIdx] = null;
      }
    }
    sfx.click();
    render();
  },

  inspectBattleUnit(unitId) {
    app.inspectedBattleUnitId = unitId || null;
    render();
  },

  battleMove(q, r) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performMove(app.battle, q, r)) return;
    app.battle.hoverApproach = null;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleAttack(targetId, approachHex = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performBasicAttack(app.battle, targetId, approachHex)) return;
    app.battle.hoverApproach = null;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleAttackWall(wallId, approachHex = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performAttackSiegeWall(app.battle, wallId, approachHex)) return;
    app.battle.hoverApproach = null;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleRanged(targetId, mode = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performRangedAttack(app.battle, targetId, mode)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleMagic(targetId, spellId = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performMagicCast(app.battle, targetId, spellId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleMagicHex(q, r, spellId = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performMagicCastAtHex(app.battle, q, r, spellId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleUseSkill(targetId, skillId = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performSkill(app.battle, targetId, skillId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleWait() {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performWait(app.battle)) return;
    sfx.click();
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleAiIfNeeded();
    } else {
      render();
    }
  },

  battleDefend() {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performDefend(app.battle)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleAiIfNeeded();
    } else {
      render();
    }
  },

  battleFlee() {
    if (!app.battle || isCombatAnimating(app.combatAnimator)) return;
    if (app.battle.hotseat || app.battle.mode === 'pvp_hotseat' || app.battle.mode === 'pvp') return;
    openConfirmModal({
      title: 'Сбежать с поля боя?',
      body: 'Все существа в отряде погибнут. Живые герои укроются и смогут вернуться в строй за золото в лазарете замка.',
      confirmText: 'Сбежать',
      cancelText: 'Остаться',
      danger: true,
      onConfirm: () => {
        if (!app.battle || !performFlee(app.battle)) return;
        flushBattleEvents();
        checkAndHandleBattleEnd();
        render();
      },
    });
  },

  battleUseConsumable(beltIndex, targetId = null) {
    if (!app.battle || isCombatAnimating(app.combatAnimator)) return;
    const active = getActiveUnit(app.battle);
    if (!active || active.team !== 'ally') return;
    const item = active.belt?.[beltIndex];
    if (!item) return;

    if (item.target === 'enemy' && !targetId) {
      app.battle.modeAction = 'consumable';
      app.battle.activeConsumableIdx = beltIndex;
      sfx.click();
      render();
      return;
    }

    const res = performUseConsumable(app.battle, beltIndex, targetId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    const realHero = app.save.heroes.find((h) => h.id === active.sourceHeroId);
    if (realHero && Array.isArray(active.belt)) {
      realHero.belt = clone(active.belt);
      saveProgress();
    }
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  // ---------------- SUMMARY ----------------
  summaryTakeLoot(idx) {
    const entry = app.summary?.droppedItems?.[idx];
    if (!entry || entry.decision) return;
    if (app.summary.type === 'pvp') {
      app.save.inventory.push(entry.item);
      entry.decision = 'extract';
      saveProgress();
      sfx.click();
      render();
      return;
    }
    if (app.expedition) {
      const sq = getActiveSquad(app.expedition);
      const hero = (sq?.heroes || []).find((h) => Array.isArray(h.backpack) && h.backpack.some((x) => !x));
      if (hero) {
        const freeIdx = hero.backpack.findIndex((x) => !x);
        hero.backpack[freeIdx] = entry.item;
        entry.decision = 'extract';
        sfx.click();
        render();
        return;
      }
      showToast('Рюкзаки героев заполнены.');
    }
  },

  summarySellLoot(idx) {
    const entry = app.summary?.droppedItems?.[idx];
    if (!entry || entry.decision) return;
    if (app.summary.type === 'pvp') {
      app.save.metaGold += entry.item.metaValue;
      saveProgress();
    } else if (app.expedition) {
      app.expedition.localGold += entry.item.mapValue;
    }
    entry.decision = 'sell';
    sfx.coin();
    render();
  },

  summaryContinue() {
    sfx.click();
    const sum = app.summary;
    if (!sum) {
      app.screen = 'TAVERN';
      render();
      return;
    }

    if (sum.type === 'pvp' && sum.victory && sum.droppedItems) {
      for (const d of sum.droppedItems) {
        if (!d.decision) app.save.inventory.push(d.item);
      }
      saveProgress();
    }

    const canStayExpedition = Boolean(
      (sum.type === 'battle' || sum.mode === 'raid_duel') &&
        !sum.expeditionComplete &&
        !sum.expeditionFailed &&
        !sum.hotseat &&
        app.expedition &&
        sum.stayOnMap
    );

    if (canStayExpedition) {
      const pendingItems =
        sum.mode === 'map_enemy' || sum.mode === 'map_castle' || !sum.victory
          ? []
          : (sum.droppedItems || []).filter((d) => !d.decision).map((d) => d.item);
      app.battle = null;
      app.summary = null;
      app.screen = 'MAP';

      pruneEmptySquads(app.expedition);
      const curSq = getActiveSquad(app.expedition);
      if (curSq) {
        app.expedition.selectedTile = { x: curSq.x, y: curSq.y };
        if (app.expedition.camera) {
          app.expedition.camera.x = curSq.x;
          app.expedition.camera.y = curSq.y;
        }
        syncActiveSquadMirror(app.expedition);
      } else {
        const ownedCastles = getCapturedCastles(app.expedition);
        if (ownedCastles[0]) {
          app.expedition.selectedTile = { x: ownedCastles[0].x, y: ownedCastles[0].y };
          if (app.expedition.camera) {
            app.expedition.camera.x = ownedCastles[0].x;
            app.expedition.camera.y = ownedCastles[0].y;
          }
          app.castleModalId = ownedCastles[0].id;
          app.castleViewTab = 'town';
          app.castleSelectedBuilding = 'infirmary';
        }
      }

      if (pendingItems.length > 0) {
        const activeSq = getActiveSquad(app.expedition);
        const firstHero = activeSq?.heroes?.[0] || null;
        const firstSup = activeSq?.supportUnits?.[0] || null;
        app.lootModal = {
          title: sum.title ? `Добыча: ${sum.title.replace(/^Победа:\s*/i, '')}` : 'Добыча с поля боя',
          items: pendingItems,
          selected: firstHero
            ? { kind: 'hero', id: firstHero.id }
            : firstSup
              ? { kind: 'support', id: firstSup.id }
              : null,
        };
      }
    } else {
      if (app.expedition) {
        syncExpeditionCreaturesToReserve(app.save, app.expedition);
        saveSquadPositionsFromExpedition(app.expedition);
        saveProgress();
      }
      app.expedition = null;
      app.lootModal = null;
      app.battle = null;
      app.summary = null;
      app.screen = 'TAVERN';
    }
    render();
  },
};

render();
