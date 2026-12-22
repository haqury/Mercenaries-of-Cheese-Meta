import {
  HERO_STAT_PRESETS,
  MAX_ACTIVE_SQUAD,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  MAX_TAVERN_SLOTS,
  OBJECT_TYPES,
  ROLES,
  ROLE_IDS,
  SHOP_REFRESH_PRICE,
  STARTING_ABILITY_CHOICES,
  SUPPORT_UNIT_TYPES,
} from './logic/constants.js';
import {
  buildBattleSummary,
  canUnitUseRanged,
  createBattleState,
  getActiveUnit,
  performBasicAttack,
  performDefend,
  performMagicCast,
  performMove,
  performRangedAttack,
  performSkill,
  performUseConsumable,
  runEnemyAiTurn,
} from './logic/battle.js';
import { calcSquadPower } from './logic/formulas.js';
import { createCustomHero, createHeroOfRole, getMissingHireRoles } from './logic/heroes.js';
import { generateShopStock } from './logic/items.js';
import { createExpedition, getTileMoveCost } from './logic/mapGen.js';
import {
  assignHeroToCastle,
  dismissSupportUnit,
  endExpeditionTurn,
  findMapPath,
  getGarrisonedHeroes,
  hireSupportUnit,
  moveItemToExtractSlot,
  moveItemToFieldLoot,
  recalcCastleBonuses,
  retrieveHeroFromCastle,
  sellFieldItem,
  upgradeCastle,
} from './logic/mapLogic.js';
import { generatePvpRivals, matchRivals } from './logic/pvp.js';
import { sfx } from './logic/sound.js';
import { clearSave, loadSave, persistSave } from './logic/storage.js';
import { calcTavernCastlePostYield } from './perks.js';
import { clone } from './logic/rng.js';
import {
  QUICK_SPELL_SLOTS,
  allocateHeroPerk,
  buyReserveCreature,
  clampActiveServants,
  createDefaultTournamentState,
  createEmptyCreatureReserve,
  equipItemOnDoll,
  getActiveSquadSlotCount,
  getHeroSpecSlots,
  investHeroStat,
  placeConsumableInBelt,
  resolveSelectedServantStacks,
  setHeroVisualSlot,
  storeItemInBackpackOrChest,
  unequipDollSlot,
  updateHeroPerkOption,
} from './state.js';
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
    melee: true,
    ranged: true,
    spells: true,
    auras: true,
    specs: true,
  },
  tavernZoneModal: null, // 'table' | 'counter' | 'recruiter' | 'merchant' | 'board' | 'chest' | null
  innkeeperTab: 'heroes', // 'heroes' | 'units'
  inspectedTavernServant: null,
  expandedPerkHeroId: null,
  mapPerkHeroId: null,
  garrisonPickHeroId: null,
  inventoryFilter: 'all',
  expedition: null,
  battle: null,
  battleOptions: { showGrid: true, showMoveOnHover: true },
  spellbookOpen: false,
  inspectedBattleUnitId: null,
  combatAnimator: createCombatAnimator(),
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
  const isPvp = app.battle.mode === 'pvp';
  const targetHeroes = isPvp
    ? app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id))
    : app.expedition.heroes;

  const summary = buildBattleSummary(app.battle, targetHeroes);
  if (summary.victory) {
    sfx.victory();
    if (isPvp) {
      app.save.metaGold += summary.goldReward;
      app.save.pvpWins = (app.save.pvpWins || 0) + 1;
      saveProgress();
    } else if (app.expedition) {
      app.expedition.localGold += summary.goldReward;
      app.expedition.battlesWon += 1;
      if (summary.mapTilePos) {
        const obj = app.expedition.tiles[summary.mapTilePos.y][summary.mapTilePos.x].object;
        if (obj && obj.type === OBJECT_TYPES.ENEMY) {
          obj.cleared = true;
          app.expedition.log.unshift(`Отряд «${obj.label}» побеждён (+${summary.goldReward} зол.).`);
        } else if (obj && obj.type === OBJECT_TYPES.CASTLE) {
          obj.captured = true;
          app.expedition.castlesCaptured += 1;
          recalcCastleBonuses(app.expedition);
          app.expedition.log.unshift(`Захвачен замок «${obj.label}» (+${summary.goldReward} зол.).`);
        }
      }
    }
  } else {
    sfx.defeat();
    if (isPvp) saveProgress();
  }

  app.spellbookOpen = false;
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
  if (app.screen !== 'BATTLE' || !app.battle || app.battle.finished) return;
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

function render() {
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
        app.expandedPerkHeroId = null;
        app.mapPerkHeroId = null;
        app.garrisonPickHeroId = null;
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
}

function resolveTileArrival(exp, step) {
  const tile = exp.tiles[step.y][step.x];
  const obj = tile.object;
  if (!obj) return false;

  if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
    obj.opened = true;
    exp.localGold += obj.gold;
    exp.fieldLoot.push(obj.item);
    exp.chestsOpened += 1;
    exp.log.unshift(`Сундук открыт: +${obj.gold} зол. и «${obj.item.name}».`);
    sfx.coin();
    showToast(`Найдено: ${obj.item.name} (+${obj.gold} зол. карты)`);
    return true;
  }

  if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
    sfx.click();
    app.combatAnimator = createCombatAnimator();
    app.battle = createBattleState({
      mode: 'map_enemy',
      title: obj.label,
      playerHeroes: exp.heroes,
      supportUnits: exp.supportUnits,
      enemyGroup: obj.enemy,
      castleAtkPct: exp.capturedCastleBonusAtk,
      castleDefPct: exp.capturedCastleBonusDef,
      castleRegenPct: exp.capturedCastleRegenPct || 0,
      lootLevel: obj.lootLevel,
      goldReward: obj.goldReward,
      mapTilePos: { x: step.x, y: step.y },
    });
    app.screen = 'BATTLE';
    return 'battle';
  }

  if (obj.type === OBJECT_TYPES.CASTLE && !obj.captured) {
    sfx.click();
    app.combatAnimator = createCombatAnimator();
    app.battle = createBattleState({
      mode: 'map_castle',
      title: `Штурм: ${obj.label}`,
      playerHeroes: exp.heroes,
      supportUnits: exp.supportUnits,
      enemyGroup: obj.enemy,
      castleAtkPct: exp.capturedCastleBonusAtk,
      castleDefPct: exp.capturedCastleBonusDef,
      castleRegenPct: exp.capturedCastleRegenPct || 0,
      lootLevel: obj.lootLevel,
      goldReward: 65 + obj.income,
      mapTilePos: { x: step.x, y: step.y },
    });
    app.screen = 'BATTLE';
    return 'battle';
  }

  if (obj.type === OBJECT_TYPES.ALTAR) {
    showToast('Вы у алтаря союзников — выберите юнита поддержки справа.');
    return true;
  }

  if (obj.type === OBJECT_TYPES.PORTAL) {
    showToast('Вы у портала выхода — нажмите «Выйти через портал» справа.');
    return true;
  }

  return false;
}

function animateMapTravel(exp, steps) {
  if (!steps.length) return;
  let idx = 0;
  let fromX = exp.heroPos.x;
  let fromY = exp.heroPos.y;
  let stepStart = performance.now();
  const stepDur = 145;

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
    app.mapTravel.renderX = fromX + (target.x - fromX) * ease;
    app.mapTravel.renderY = fromY + (target.y - fromY) * ease;
    app.mapTravel.hopLift = -Math.sin(p * Math.PI) * 7;

    if (p >= 1) {
      const tile = exp.tiles[target.y][target.x];
      const cost = getTileMoveCost(tile);
      exp.movePoints = Math.max(0, Number((exp.movePoints - cost).toFixed(2)));
      exp.heroPos = { x: target.x, y: target.y };
      exp.selectedTile = { x: target.x, y: target.y };
      sfx.step();

      const stop = resolveTileArrival(exp, target);
      if (stop === 'battle') {
        app.mapTravel.active = false;
        app.travelRafId = null;
        render();
        scheduleAiIfNeeded();
        return;
      }

      idx += 1;
      if (stop || idx >= steps.length) {
        app.mapTravel.active = false;
        app.mapTravel.hopLift = 0;
        app.travelRafId = null;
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

const actions = {
  // ---------------- TAVERN ----------------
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
        showToast(`В отряде максимум ${MAX_ACTIVE_SQUAD} ячеек (герои и слуги).`);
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
        showToast('Добавьте в отряд героя со специализацией на этот вид слуг.');
      } else if (delta > 0 && cur >= cap) {
        showToast(`Достигнут лимит отряда (${cap}) по специализациям героев.`);
      } else if (delta > 0 && cur >= owned) {
        showToast('В резерве таверны больше нет слуг этого вида.');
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
    if (typeId) app.tavernZoneModal = null;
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
    app.tavernZoneModal = zoneId || null;
    if (zoneId) app.inspectedTavernServant = null;
    render();
  },

  openHeroScreen(heroId) {
    sfx.click();
    app.tavernZoneModal = null;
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
    const heroes = app.save.heroes;
    if (!heroes.length) return;
    const idx = Math.max(0, heroes.findIndex((h) => h.id === app.inspectedHeroId));
    const next = (idx + delta + heroes.length) % heroes.length;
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
    if (app.save.tavernSlots >= MAX_TAVERN_SLOTS) {
      showToast(`Максимум мест в резерве таверны: ${MAX_TAVERN_SLOTS}.`);
      return;
    }
    const price = getSlotPrice(app.save);
    if (app.save.metaGold < price) return;
    app.save.metaGold -= price;
    app.save.tavernSlots += 1;
    sfx.coin();
    showToast(`Куплено +1 место в резерве таверны (${app.save.tavernSlots}/${MAX_TAVERN_SLOTS}).`);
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
    sfx.click();
    app.combatAnimator = createCombatAnimator();
    app.battle = createBattleState({
      mode: 'pvp',
      title: `Турнирный тест-бой: «${rival.name}»`,
      playerHeroes: activeHeroes,
      supportUnits: servantStacks,
      rival,
      lootLevel: Math.max(1, Math.round(rival.power / 140)),
      goldReward: rival.rewardMetaGold,
    });
    app.screen = 'BATTLE';
    render();
    scheduleAiIfNeeded();
  },

  hireHero(config = null) {
    const price = getHirePrice(app.save);
    const activeIds = app.save.activeHeroIds;
    const reserveCount = app.save.heroes.filter((h) => !activeIds.includes(h.id)).length;
    const hasSquadRoom = getActiveSquadSlotCount(app.save) < MAX_ACTIVE_SQUAD;
    const hasReserveRoom = reserveCount < app.save.tavernSlots;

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

    if (!config) {
      sfx.click();
      openHireHeroModal({
        roleIds: orderedRoleIds,
        roles: ROLES,
        presets: HERO_STAT_PRESETS,
        startingAbilities: STARTING_ABILITY_CHOICES,
        usedNames: app.save.heroes.map((h) => h.name),
        price,
        hasAllRoles,
        hasSquadRoom,
        hasReserveRoom,
        drawPortrait: (canvas, heroPreview) => drawHeroPortraitSprite(canvas, heroPreview),
        onSelect: (chosenConfig) => actions.hireHero(chosenConfig),
      });
      return;
    }

    const avgLv =
      app.save.heroes.reduce((a, h) => a + h.level, 0) / Math.max(1, app.save.heroes.length);
    const hero =
      typeof config === 'string'
        ? createHeroOfRole(config, app.save.heroes, Math.max(1, avgLv - 0.3))
        : createCustomHero(config, app.save.heroes, Math.max(1, avgLv - 0.3));
    const roleLabel = ROLES[hero.role]?.name || hero.role;
    app.save.metaGold -= price;
    app.save.heroes.push(hero);

    const wantsSquad = typeof config === 'object' && config !== null ? config.joinSquad !== false : true;
    const placedInSquad = (wantsSquad && hasSquadRoom) || (!hasReserveRoom && hasSquadRoom);
    if (placedInSquad) {
      app.save.activeHeroIds.push(hero.id);
    }

    app.focusedHeroId = hero.id;
    app.tavernZoneModal = null;
    sfx.coin();
    showToast(
      placedInSquad
        ? `Нанят в отряд: ${hero.name} — ${roleLabel} (ур. ${hero.level}).`
        : `Нанят в резерв таверны: ${hero.name} — ${roleLabel} (ур. ${hero.level}).`
    );
    saveProgress();
    render();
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
    app.combatAnimator = createCombatAnimator();
    app.battle = createBattleState({
      mode: 'pvp',
      title: `PvP против «${rival.name}»`,
      playerHeroes: activeHeroes,
      supportUnits: servantStacks,
      rival,
      lootLevel: Math.max(1, Math.round(rival.power / 140)),
      goldReward: rival.rewardMetaGold,
    });
    app.screen = 'BATTLE';
    render();
    scheduleAiIfNeeded();
  },

  // ---------------- EXPEDITION MAP ----------------
  startExpedition() {
    const activeHeroes = app.save.heroes.filter((h) => app.save.activeHeroIds.includes(h.id));
    if (activeHeroes.length === 0) return;
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    clampActiveServants(app.save);
    const servantStacks = resolveSelectedServantStacks(activeHeroes, app.save.creatureReserve, app.save.activeServants);
    if (servantStacks.length > 0) {
      const totalServants = servantStacks.reduce((a, s) => a + s.count, 0);
      showToast(`С отрядом выходят слуги: ${totalServants} (${servantStacks.length} стек.).`);
    }
    sfx.click();
    app.expedition = createExpedition(activeHeroes, servantStacks);
    app.mapPerkHeroId = null;
    app.garrisonPickHeroId = null;
    app.mapTravel = {
      active: false,
      renderX: app.expedition.heroPos.x,
      renderY: app.expedition.heroPos.y,
      hopLift: 0,
      facing: 1,
    };
    app.screen = 'MAP';
    render();
  },

  clickMapTile(x, y) {
    const exp = app.expedition;
    if (!exp || app.mapTravel.active) return;
    const res = findMapPath(exp, x, y);
    if (!res) {
      showToast('Клетка недоступна.');
      return;
    }

    if (res.path.length === 0) {
      exp.selectedTile = { x, y };
      render();
      return;
    }

    const affordableSteps = [];
    let remain = exp.movePoints;
    for (const step of res.path) {
      const tile = exp.tiles[step.y][step.x];
      const cost = getTileMoveCost(tile);
      if (cost > remain + 0.001) break;
      remain -= cost;
      affordableSteps.push(step);
    }

    if (affordableSteps.length === 0) {
      showToast('Недостаточно очков хода. Нажмите «Следующий ход».');
      return;
    }

    animateMapTravel(exp, affordableSteps);
  },

  endMapTurn() {
    if (!app.expedition || app.mapTravel.active) return;
    sfx.click();
    const { income } = endExpeditionTurn(app.expedition);
    if (income > 0) showToast(`Новый ход. Замки и гарнизоны принесли +${income} зол. карты.`);
    render();
  },

  hireSupport(unitTypeId) {
    if (!app.expedition) return;
    const res = hireSupportUnit(app.expedition, unitTypeId);
    if (res.ok) {
      sfx.coin();
      showToast(`Нанят: ${res.unit.name}.`);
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
      const name = SUPPORT_UNIT_TYPES[unitTypeId]?.name || res.unit.name;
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

  upgradeMapCastle(castleId) {
    if (!app.expedition) return;
    const castleObj = findCastleById(app.expedition, castleId);
    if (!castleObj) return;
    const res = upgradeCastle(app.expedition, castleObj);
    if (res.ok) {
      sfx.buff();
      showToast(`Замок улучшен до ур. ${castleObj.level}.`);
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
    const hero = app.expedition.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    const res = allocateHeroPerk(hero, branchId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    sfx.buff();
    render();
  },

  changeMapPerkOption(heroId, branchId, field, value) {
    if (!app.expedition) return;
    const hero = app.expedition.heroes.find((h) => h.id === heroId);
    if (!hero) return;
    if (updateHeroPerkOption(hero, branchId, field, value)) {
      sfx.click();
      render();
    }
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
    const allExpeditionHeroes = [...exp.heroes, ...garrisoned.map((g) => g.hero)];

    for (const expHero of allExpeditionHeroes) {
      const realHero = app.save.heroes.find((h) => h.id === expHero.id);
      if (realHero) {
        realHero.level = expHero.level;
        realHero.xp = expHero.xp;
        realHero.perkPoints = expHero.perkPoints;
        realHero.perks = clone(expHero.perks);
      }
    }

    const extractedItems = [...exp.extractSlots];
    app.save.inventory.push(...extractedItems);

    const castlePostBonus = calcTavernCastlePostYield(app.save.heroes);
    if (!app.save.creatureReserve) app.save.creatureReserve = createEmptyCreatureReserve();
    for (const [typeId, count] of Object.entries(castlePostBonus.creatures)) {
      app.save.creatureReserve[typeId] = (app.save.creatureReserve[typeId] || 0) + count;
    }

    const baseMetaBonus = Math.round(
      exp.localGold * 0.35 + exp.castlesCaptured * 25 + exp.battlesWon * 10
    );
    const metaBonus = baseMetaBonus + castlePostBonus.metaGold;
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
      returnedGarrisonNames,
      rows: [],
      droppedItems: [],
    };
    app.expedition = null;
    app.mapPerkHeroId = null;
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
        app.expedition = null;
        app.battle = null;
        app.mapPerkHeroId = null;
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
    render();
  },

  assignQuickSpell(heroId, slotIdx, spellId) {
    if (slotIdx < 0 || slotIdx >= QUICK_SPELL_SLOTS || !spellId) return;
    const realHero = app.save.heroes.find((h) => h.id === heroId);
    if (realHero) {
      if (!Array.isArray(realHero.quickSpells)) {
        realHero.quickSpells = Array(QUICK_SPELL_SLOTS).fill(null);
      }
      // Убираем дубликат из других слотов, чтобы иконка была в одном месте
      for (let i = 0; i < QUICK_SPELL_SLOTS; i++) {
        if (i !== slotIdx && realHero.quickSpells[i] === spellId) realHero.quickSpells[i] = null;
      }
      realHero.quickSpells[slotIdx] = spellId;
      saveProgress();
    }
    if (app.battle) {
      const unit = app.battle.units.find((u) => u.sourceHeroId === heroId);
      if (unit) {
        if (!Array.isArray(unit.quickSpells)) {
          unit.quickSpells = Array(QUICK_SPELL_SLOTS).fill(null);
        }
        for (let i = 0; i < QUICK_SPELL_SLOTS; i++) {
          if (i !== slotIdx && unit.quickSpells[i] === spellId) unit.quickSpells[i] = null;
        }
        unit.quickSpells[slotIdx] = spellId;
      }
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

  battleUseSkill(targetId) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performSkill(app.battle, targetId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleDefend() {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performDefend(app.battle)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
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
    if (!app.expedition || app.expedition.extractSlots.length >= MAX_EXTRACT_SLOTS) {
      showToast('Все 3 слота выноса заняты.');
      return;
    }
    app.expedition.extractSlots.push(entry.item);
    entry.decision = 'extract';
    sfx.click();
    render();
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

    if (sum.type === 'battle' && sum.victory && app.expedition && sum.droppedItems) {
      for (const d of sum.droppedItems) {
        if (!d.decision) app.expedition.fieldLoot.push(d.item);
      }
    } else if (sum.type === 'pvp' && sum.victory && sum.droppedItems) {
      for (const d of sum.droppedItems) {
        if (!d.decision) app.save.inventory.push(d.item);
      }
      saveProgress();
    }

    if (sum.type === 'battle' && sum.victory && app.expedition) {
      app.battle = null;
      app.summary = null;
      app.screen = 'MAP';
    } else {
      app.expedition = null;
      app.battle = null;
      app.summary = null;
      app.screen = 'TAVERN';
    }
    render();
  },
};

render();
