import {
  MAX_ACTIVE_SQUAD,
  MAX_EXPEDITION_UNITS,
  MAX_EXTRACT_SLOTS,
  OBJECT_TYPES,
  ROLES,
  ROLE_IDS,
  SUPPORT_UNIT_TYPES,
} from './logic/constants.js';
import {
  buildBattleSummary,
  createBattleState,
  getActiveUnit,
  performBasicAttack,
  performDefend,
  performMagicCast,
  performMove,
  performRangedAttack,
  performSkill,
  runEnemyAiTurn,
} from './logic/battle.js';
import { calcSquadPower } from './logic/formulas.js';
import { createHeroOfRole, getMissingHireRoles } from './logic/heroes.js';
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
import { generatePvpRivals } from './logic/pvp.js';
import { sfx } from './logic/sound.js';
import { clearSave, loadSave, persistSave } from './logic/storage.js';
import { calcTavernCastlePostYield } from './perks.js';
import { clone } from './logic/rng.js';
import {
  allocateHeroPerk,
  createEmptyCreatureReserve,
  resolveStartingSpecUnits,
  setHeroVisualSlot,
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
import { renderMapView } from './ui/mapView.js';
import { renderSummaryView } from './ui/summaryView.js';
import { getHirePrice, getSlotPrice, renderTavernView } from './ui/tavernView.js';

// Однократный предпрогрев оффскрин-спрайтов при старте приложения
prebakeSprites();

const app = {
  screen: 'TAVERN', // 'TAVERN' | 'MAP' | 'BATTLE' | 'SUMMARY'
  save: loadSave(),
  focusedHeroId: null,
  expandedPerkHeroId: null,
  mapPerkHeroId: null,
  garrisonPickHeroId: null,
  inventoryFilter: 'all',
  expedition: null,
  battle: null,
  combatAnimator: createCombatAnimator(),
  mapTravel: { active: false, renderX: 0, renderY: 0, hopLift: 0, facing: 1 },
  travelRafId: null,
  summary: null,
  aiTimer: null,
  endTimer: null,
  unlockTimer: null,
  cleanupView: null,
};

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
      ids.splice(idx, 1);
    } else {
      if (ids.length >= MAX_ACTIVE_SQUAD) {
        showToast(`В отряде максимум ${MAX_ACTIVE_SQUAD} юнитов.`);
        return;
      }
      ids.push(heroId);
    }
    saveProgress();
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

  buyTavernSlot() {
    const price = getSlotPrice(app.save);
    if (app.save.metaGold < price) return;
    app.save.metaGold -= price;
    app.save.tavernSlots += 1;
    sfx.coin();
    showToast(`Куплен слот таверны (${app.save.tavernSlots}).`);
    saveProgress();
    render();
  },

  hireHero(roleId = null) {
    const price = getHirePrice(app.save);
    if (app.save.heroes.length >= app.save.tavernSlots || app.save.metaGold < price) return;

    const availableRoles = getMissingHireRoles(app.save.heroes);
    const hasAllRoles = availableRoles.length === ROLE_IDS.length && ROLE_IDS.every((id) => app.save.heroes.some((h) => h.role === id));

    if (!roleId) {
      sfx.click();
      openHireHeroModal({
        roleIds: availableRoles,
        roles: ROLES,
        price,
        hasAllRoles,
        drawPortrait: (canvas, heroPreview) => drawHeroPortraitSprite(canvas, heroPreview),
        onSelect: (chosenRoleId) => actions.hireHero(chosenRoleId),
      });
      return;
    }

    const avgLv =
      app.save.heroes.reduce((a, h) => a + h.level, 0) / Math.max(1, app.save.heroes.length);
    const hero = createHeroOfRole(roleId, app.save.heroes, Math.max(1, avgLv - 0.3));
    const roleLabel = ROLES[hero.role]?.name || hero.role;
    app.save.metaGold -= price;
    app.save.heroes.push(hero);
    app.focusedHeroId = hero.id;
    sfx.coin();
    showToast(`Нанят герой: ${hero.name} — ${roleLabel} (ур. ${hero.level}).`);
    saveProgress();
    render();
  },

  equipItem(itemId) {
    const hero = app.save.heroes.find((h) => h.id === app.focusedHeroId);
    if (!hero) return;
    const idx = app.save.inventory.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const [item] = app.save.inventory.splice(idx, 1);
    const prev = hero.equipment[item.slot];
    if (prev) app.save.inventory.push(prev);
    hero.equipment[item.slot] = item;
    sfx.click();
    showToast(`${hero.name} надевает: ${item.name}.`);
    saveProgress();
    render();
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
    app.save.metaGold += item.metaValue;
    sfx.coin();
    showToast(`Продано: ${item.name} (+${item.metaValue} зол.).`);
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
    sfx.click();
    app.combatAnimator = createCombatAnimator();
    app.battle = createBattleState({
      mode: 'pvp',
      title: `PvP против «${rival.name}»`,
      playerHeroes: activeHeroes,
      supportUnits: [],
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
    const specCap = Math.max(0, MAX_EXPEDITION_UNITS - activeHeroes.length);
    const startingSpecUnits = resolveStartingSpecUnits(activeHeroes, app.save.creatureReserve, true, specCap);
    if (startingSpecUnits.length > 0) {
      saveProgress();
      showToast(`Из резерва в отряд переведено существ: ${startingSpecUnits.length}.`);
    }
    sfx.click();
    app.expedition = createExpedition(activeHeroes, startingSpecUnits);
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
  setBattleMode(mode) {
    if (!app.battle || isCombatAnimating(app.combatAnimator)) return;
    sfx.click();
    app.battle.modeAction = mode;
    render();
  },

  battleMove(q, r) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performMove(app.battle, q, r)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleAttack(targetId) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performBasicAttack(app.battle, targetId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleRanged(targetId) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performRangedAttack(app.battle, targetId)) return;
    flushBattleEvents();
    if (!checkAndHandleBattleEnd()) {
      render();
      scheduleUnlockRefresh();
    } else {
      render();
    }
  },

  battleMagic(targetId) {
    if (!app.battle || isCombatAnimating(app.combatAnimator) || !performMagicCast(app.battle, targetId)) return;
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
