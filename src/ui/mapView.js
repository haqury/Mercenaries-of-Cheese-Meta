import {
  ALL_CREATURE_SPEC_IDS,
  BACKPACK_SIZE,
  BELT_SIZE,
  EXPEDITION_DIFFICULTY_IDS,
  EXPEDITION_RESOURCE_KEYS,
  INVESTABLE_STATS,
  ITEM_SLOTS,
  MAX_EXPEDITION_UNITS,
  OBJECT_TYPES,
  RESOURCE_META,
  ROLES,
  SUPPORT_UNIT_TYPES,
  getCastleUnitIds,
  getCastleFortificationSpec,
  getCreatureSpecMeta,
  getCreatureTemplate,
  getCreatureTypeMeta,
  getStackSizeLabel,
} from '../logic/constants.js';
import { calcHeroPower, calcSquadPower, calcXpPercent, formatXp, getHeroCreatureType, getHeroCurrentHp, getHeroCurrentMp, getHeroTotalStats, xpToNextLevelBigInt } from '../logic/formulas.js';
import { formatItemStats } from '../logic/items.js';
import { formatEnemyGroupComposition, getCalendarDate, getEnemyThreatInfo } from '../logic/mapGen.js';
import {
  CASTLE_HEAL_STEP_COST,
  CASTLE_HEAL_STEP_HP,
  CASTLE_MP_STEP_AMOUNT,
  CASTLE_MP_STEP_COST,
  checkResourceCost,
  ensureCastleState,
  getActiveSquad,
  getAggroEnemyAt,
  getCapturedCastles,
  getCapturedMines,
  getCastleGarrisonSlots,
  getCastleHealableHeroes,
  getDwellingUpgradeInfo,
  getExpeditionResourceValue,
  getGarrisonedHeroes,
  getInfirmaryInfo,
  getMageGuildInfo,
  getResurrectCost,
  getSquadAt,
  getSquadSlots,
  getTownHallInfo,
} from '../logic/mapLogic.js';
import {
  CASTLE_SCENE_H,
  CASTLE_SCENE_W,
  getCastleBuildingSpots,
  preloadTownPanoramas,
  renderCastleSceneCanvas,
} from '../castleScene.js';
import {
  AURA_CATALOG,
  AURA_IDS,
  COMBAT_SKILL_CATALOG,
  GLOBAL_SKILL_CATALOG,
  GLOBAL_SKILL_IDS,
  MAGIC_PASSIVE_CATALOG,
  MAGIC_PASSIVE_IDS,
  MELEE_DEBUFF_MODES,
  RACE_CATALOG,
  RACE_IDS,
  RANGED_MODES,
  SPELL_CATALOG,
  SPELL_IDS,
  getAbilityRequirement,
  formatAuraEffectText,
  getAuraRadius,
  getAuraUpkeepMp,
  getCreatureSpecBonusPct,
  getCreatureSpecPerRankPct,
  getPerkUpgradeCost,
  getRangedAreaSize,
  getRangedModeBase,
  getSpellMpCost,
  getSpellTierName,
  getSquadBestCreatureSpec,
  isScalingMpSpell,
  normalizeHeroPerks,
} from '../perks.js';
import { clampCamera, pixelToMapTile, renderMapCanvas, renderMapMinimap } from '../render/mapRenderer.js';
import { drawHeroPortraitSprite, drawSupportPortraitSprite, drawUnitSprite } from '../sprites.js';
import {
  isEquippedRealItem,
  isTwoHandedWeapon,
  normalizeHeroProgressionAndStorage,
  normalizeHeroVisualEquipment,
  resolveDollSlotForItem,
} from '../state.js';
import { esc, renderResistsRowHtml, renderTypeBadgeHtml } from './dom.js';
import { renderConsumableIconSvg, renderItemIconSvg } from './gearIcons.js';
import { DOLL_SLOTS, describeSlotValue } from './heroView.js';
import { bindPerkDrawerEvents, renderPerkDrawerHtml } from './perkPanel.js';

function describeTile(tile, exp) {
  if (!tile) return '';
  const sq = getSquadAt(exp, tile.x, tile.y);
  if (sq) {
    const activeSq = getActiveSquad(exp);
    const isAct = activeSq && sq.id === activeSq.id;
    const isOpponent = Boolean(exp?.hotseat && activeSq && (sq.owner || 'p1') !== (activeSq.owner || 'p1'));
    const hCount = sq.heroes?.length || 0;
    const sCount = sq.supportUnits?.length || 0;
    if (isOpponent) {
      return `Отряд ${sq.owner === 'p2' ? 'Игрока 2' : 'Игрока 1'} «${sq.name}» (${hCount} гер.${sCount ? ` + ${sCount} стек.` : ''}) · ЛКМ — атаковать!`;
    }
    return `${isAct ? 'Ваш активный отряд' : 'Дружественный отряд'} «${sq.name}» (${hCount} гер.${sCount ? ` + ${sCount} стек.` : ''}) · ${isAct ? 'ПКМ — меню отряда' : 'ЛКМ — выбрать · ПКМ — меню отряда'}`;
  }
  if (tile.explored === false) {
    if (tile.object?.type === OBJECT_TYPES.PORTAL) return 'Неизведанные земли · здесь виднеется сияние портала выхода';
    return 'Неизведанные земли (туман войны)';
  }
  const names = {
    grass: 'Луг (1.0 ОД)',
    road: 'Дорога (0.75 ОД)',
    forest: 'Лес (непроходимо)',
    mountain: 'Горы (непроходимо)',
    water: 'Вода (непроходимо)',
  };
  let text = names[tile.type] || '';
  const obj = tile.object;
  if (obj) {
    if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
      if (obj.isMonsterTarget) {
        text += ` · ЦЕЛЬ ОХОТЫ: ${obj.label} (бродячее чудище ${obj.monsterTier || 7} ур.)`;
      } else if (obj.isRivalHeroSquad) {
        text += ` · ЦЕЛЬ: ${obj.label} (отряд героев соперника)`;
      } else {
        const comp = formatEnemyGroupComposition(obj.enemy);
        const total = obj.enemy?.totalCount || 1;
        const tier = obj.enemy?.sizeLabel || getStackSizeLabel(total);
        const threat = getEnemyThreatInfo(obj.enemy, exp?.entryPower);
        text += ` · ${obj.label}: ${comp} (${tier}, ${threat.label})`;
      }
    } else if (obj.type === OBJECT_TYPES.CASTLE) {
      const comp = obj.enemy ? formatEnemyGroupComposition(obj.enemy) : '';
      const rOwner = obj.owner && obj.owner !== 'p1' ? (exp?.rivalFactions || []).find((f) => f.id === obj.owner) : null;
      text += obj.captured
        ? ` · Ваш замок «${obj.label}» ур.${obj.level}${obj.garrisonHero ? ` (гарнизон: ${obj.garrisonHero.name})` : ''} (вход с юга)`
        : rOwner
          ? ` · Замок соперника «${rOwner.name}»: ${obj.label}${comp ? ` (${comp}, вход с юга)` : ' (вход с юга)'}`
          : comp
            ? ` · Нейтральный замок «${obj.label}» (${comp}, вход с юга)`
            : ` · Свободный замок «${obj.label}» (без охраны, вход с юга)`;
    } else if (obj.type === OBJECT_TYPES.MINE) {
      const rMeta = RESOURCE_META[obj.resource || 'gold'] || RESOURCE_META.gold;
      const rOwner = obj.owner && obj.owner !== 'p1' ? (exp?.rivalFactions || []).find((f) => f.id === obj.owner) : null;
      const incTxt = `+${obj.income} ${rMeta.short.toLowerCase()}/ход`;
      text += obj.captured
        ? ` · Ваша шахта «${obj.label}» (${incTxt}, вход с юга)`
        : rOwner
          ? ` · Шахта соперника «${rOwner.name}»: ${obj.label} (${incTxt}, вход с юга)`
          : ` · ${obj.label} (захватить: ${incTxt}, вход с юга)`;
    } else if (obj.type === OBJECT_TYPES.DWELLING) {
      text += ` · ${obj.label} (${obj.unitName}: ${obj.stock || 0} ед., +${obj.weeklyGrowth || 2}/нед., вход с юга)`;
    } else if (obj.type === OBJECT_TYPES.SHRINE) {
      text += obj.visited
        ? ` · ${obj.label} (посещено)`
        : ` · ${obj.label}: ${obj.desc}`;
    } else if (obj.type === OBJECT_TYPES.GOLD_PILE && !obj.collected) {
      const resKey = obj.resource || 'gold';
      const rMeta = RESOURCE_META[resKey] || RESOURCE_META.gold;
      const amt = Math.max(1, Number(obj.amount ?? obj.gold ?? 1));
      text += ` · ${obj.label} (+${amt} ${rMeta.short.toLowerCase()})`;
    } else if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
      text += ` · ${obj.label}`;
    } else if (obj.type === OBJECT_TYPES.PORTAL) {
      text += ` · Портал выхода в таверну`;
    }
  }
  const aggro = getAggroEnemyAt(exp, tile.x, tile.y);
  if (aggro && !aggro.direct && !(obj?.type === OBJECT_TYPES.ENEMY && !obj.cleared && obj.isRivalHeroSquad)) {
    const comp = formatEnemyGroupComposition(aggro.obj.enemy);
    const threat = getEnemyThreatInfo(aggro.obj.enemy, exp?.entryPower);
    text += ` · ⚔ Бой: ${aggro.obj.label} (${comp}, ${threat.label})`;
  }
  return text;
}

function getAdjacentSquads(exp, squad) {
  if (!exp || !squad) return [];
  return (exp.squads || []).filter((other) => {
    if (other.id === squad.id) return false;
    return Math.abs(other.x - squad.x) <= 2 && Math.abs(other.y - squad.y) <= 2;
  });
}

function renderSquadSlotStripHtml(squad, scope = 'bar', selected = null) {
  const slots = getSquadSlots(squad);
  const canSplit = (squad?.heroes?.length || 0) > 1;
  const isModal = scope === 'modal';
  const isLoot = scope === 'loot';

  return slots
    .map((slot, i) => {
      if (!slot) {
        return `
          <div
            class="map-army-slot empty"
            ${isLoot ? '' : `data-slot-drop="${esc(scope)}:${i}" data-slot-squad="${esc(squad.id)}"`}
            title="Пустая ячейка #${i + 1}${isLoot ? '' : ' (перетащите сюда юнита)'}"
          >
            <span class="map-army-slot-num mono">${i + 1}</span>
          </div>
        `;
      }
      const isSelected = Boolean((isModal || isLoot) && selected && selected.kind === slot.kind && selected.id === slot.id);
      if (slot.kind === 'hero') {
        const h = slot.data;
        const role = ROLES[h.role] || ROLES.warrior;
        const hpPct = Math.round(Math.max(0, Math.min(1, h.currentHpRatio ?? 1)) * 100);
        const freePts = h.perkPoints || 0;
        const freeBp = Array.isArray(h.backpack) ? h.backpack.filter((x) => !x).length : 0;
        return `
          <div
            class="map-army-slot hero ${isSelected ? 'selected' : ''}"
            ${isLoot ? '' : `draggable="true" data-slot-drop="${esc(scope)}:${i}" data-slot-drag="${esc(scope)}:${i}:hero:${esc(h.id)}" data-slot-squad="${esc(squad.id)}"`}
            ${isLoot ? `data-loot-pick-unit="hero:${esc(h.id)}" data-item-drop="heroCard" data-drop-hero="${esc(h.id)}" data-drop-slot="bp" data-drop-accept="any"` : isModal ? `data-modal-pick-unit="hero:${esc(h.id)}"` : `data-open-squad-menu="${esc(squad.id)}" data-open-squad-unit="hero:${esc(h.id)}"`}
            title="${esc(h.name)} — ур.${h.level} · ОЗ ${hpPct}% · ${isLoot ? `Свободно в рюкзаке: ${freeBp} (перетащите предмет сюда)` : isModal ? 'Клик — выбрать · Перетащите для смены ячейки' : 'Перетащите на ячейку или соседнюю клетку карты'}"
          >
            <canvas class="map-army-canvas" width="48" height="54" data-army-hero-canvas="${esc(h.id)}"></canvas>
            <span class="map-army-badge hero-lv mono">ур.${h.level}</span>
            ${freePts > 0 && !isLoot ? `<span class="map-army-badge perk-dot mono">+${freePts}</span>` : ''}
            ${isLoot ? `<span class="map-army-badge count mono">${BACKPACK_SIZE - freeBp}/${BACKPACK_SIZE}</span>` : ''}
            <div class="map-army-name">${esc(h.name)}</div>
            <div class="map-army-hp"><span style="width:${hpPct}%;background:${hpPct > 45 ? '#5fd483' : '#e06758'};"></span></div>
            ${
              !isModal && !isLoot && canSplit
                ? `<button type="button" class="map-army-split-btn" data-quick-split="${esc(h.id)}" title="Вынести героя в отдельный отряд на соседнюю клетку">Отделить</button>`
                : `<span class="map-army-sub" style="color:${esc(role.color)};">${esc(role.short)}</span>`
            }
          </div>
        `;
      }
      const su = slot.data;
      const tpl = getCreatureTemplate(su.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
      const count = Math.max(1, Number(su.count || 1));
      return `
        <div
          class="map-army-slot support ${isSelected ? 'selected' : ''}"
          ${isLoot ? '' : `draggable="true" data-slot-drop="${esc(scope)}:${i}" data-slot-drag="${esc(scope)}:${i}:support:${esc(su.id)}" data-slot-squad="${esc(squad.id)}"`}
          ${isLoot ? `data-loot-pick-unit="support:${esc(su.id)}"` : isModal ? `data-modal-pick-unit="support:${esc(su.id)}"` : `data-open-squad-menu="${esc(squad.id)}" data-open-squad-unit="support:${esc(su.id)}"`}
          title="${esc(tpl.name)} ×${count}${tpl.skillName ? ` — ${esc(tpl.skillName)}` : ''}"
        >
          <canvas class="map-army-canvas" width="48" height="54" data-army-support-canvas="${esc(su.typeId)}"></canvas>
          <span class="map-army-badge count mono">×${count}</span>
          <div class="map-army-name">${esc(tpl.name)}</div>
          <div class="map-army-sub muted">${esc(tpl.role || 'существо')}</div>
        </div>
      `;
    })
    .join('');
}

function renderBottomArmyStripHtml(activeSquad) {
  return renderSquadSlotStripHtml(activeSquad, 'bar', null);
}

function describeLootTargetHint(item) {
  if (!item) return '';
  if (item.slot === 'consumable') return 'Можно: Пояс или Рюкзак';
  const slotKey = resolveDollSlotForItem(item);
  const dollMeta = slotKey ? DOLL_SLOTS.find((s) => s.key === slotKey) : null;
  if (dollMeta) return `Можно: ${dollMeta.label} или Рюкзак`;
  return 'Можно: Рюкзак героя';
}

function renderHeroEquipmentPaneHtml(selHero, { showActions = true } = {}) {
  normalizeHeroPerks(selHero);
  normalizeHeroVisualEquipment(selHero);
  normalizeHeroProgressionAndStorage(selHero);
  const role = ROLES[selHero.role] || ROLES.warrior;
  const stats = getHeroTotalStats(selHero);
  const hPower = calcHeroPower(selHero);
  const needXp = xpToNextLevelBigInt(selHero.level);
  const xpPct = calcXpPercent(selHero.xp, needXp);
  const xpLabel = `${formatXp(selHero.xp)} / ${formatXp(needXp)} XP`;
  const hpPct = Math.round(Math.max(0, Math.min(1, selHero.currentHpRatio ?? 1)) * 100);
  const hpNow = getHeroCurrentHp(selHero, stats.hp);
  const mpNow = getHeroCurrentMp(selHero, stats.mp);
  const offHandBlocked = isTwoHandedWeapon(selHero.mainHand?.weaponType);

  const renderDollBtn = (slotMeta) => {
    const info = describeSlotValue(selHero, slotMeta.key);
    const hasReal = isEquippedRealItem(selHero[slotMeta.key]);
    const acceptKey = slotMeta.key === 'offHand' && offHandBlocked ? 'blocked' : `doll:${slotMeta.key}`;
    return `
      <button
        type="button"
        class="doll-slot homm-doll-slot ${info.filled ? 'filled' : ''} ${info.locked ? 'locked' : ''}"
        ${hasReal ? `draggable="true" data-item-drag="doll" data-drag-hero="${esc(selHero.id)}" data-drag-slot="${esc(slotMeta.key)}" data-drag-item-slot="${esc(selHero[slotMeta.key].slot || '')}" data-drag-weapon-type="${esc(selHero[slotMeta.key].weaponType || selHero[slotMeta.key].itemType || '')}"` : ''}
        data-item-drop="doll"
        data-drop-hero="${esc(selHero.id)}"
        data-drop-slot="${esc(slotMeta.key)}"
        data-drop-accept="${esc(acceptKey)}"
        ${showActions && !info.locked && info.filled ? `data-modal-unequip="${esc(selHero.id)}:${esc(slotMeta.key)}"` : ''}
        title="${esc(info.title)}${acceptKey !== 'blocked' ? ' · Можно перетащить предмет сюда' : ''}"
        aria-disabled="${info.locked || !info.filled ? 'true' : 'false'}"
      >
        <span class="doll-slot-icon">${info.icon}</span>
        <span class="doll-slot-text">
          <span class="doll-slot-label">${esc(slotMeta.label)}</span>
          <span class="doll-slot-val ${info.rarity ? `rarity-${esc(info.rarity)}` : ''}">${esc(info.name)}</span>
        </span>
      </button>
    `;
  };

  const heroTypeMeta = getHeroCreatureType(selHero);
  return `
    <div class="homm-pane-head">
      <div>
        <strong class="gold" style="font-size:15px;">${esc(selHero.name)}</strong>
        <span class="muted tabular" style="font-size:11.5px;margin-left:6px;">ур. ${selHero.level} · <span style="color:${esc(role.color)};">${esc(role.name)}</span> · ${renderTypeBadgeHtml(heroTypeMeta)} · Сила ${hPower}</span>
      </div>
      <span class="tabular soft" style="font-size:11.5px;">ОЗ ${hpNow}/${stats.hp} · MP ${mpNow}/${stats.mp}</span>
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-shrink:0;">
      <div class="xp-bar" style="flex:1;margin-top:0;" title="${esc(xpLabel)}"><div style="width:${xpPct}%;"></div></div>
      <span class="muted tabular" style="font-size:10.5px;white-space:nowrap;">${xpPct.toFixed(1).replace(/\.0$/, '')}% · ${esc(xpLabel)}</span>
    </div>
    <div style="margin-bottom:5px;padding:3px 7px;border-radius:4px;background:rgba(16,18,16,0.5);border:1px solid rgba(212,184,122,0.16);flex-shrink:0;">
      ${renderResistsRowHtml(stats.resists, { showLabel: false, compact: true })}
    </div>

    <div class="homm-doll-stage">
      <div class="doll-col">
        ${DOLL_SLOTS.filter((s) => s.side === 'left').map(renderDollBtn).join('')}
      </div>
      <div class="homm-doll-portrait">
        <canvas id="squad-modal-doll-canvas" width="132" height="156" data-modal-doll-hero="${esc(selHero.id)}"></canvas>
      </div>
      <div class="doll-col">
        ${DOLL_SLOTS.filter((s) => s.side === 'right').map(renderDollBtn).join('')}
      </div>
    </div>

    <div class="homm-inv-block">
      <div class="homm-inv-head">
        <span>Пояс (${selHero.belt.filter(Boolean).length}/${BELT_SIZE})</span>
        <span class="muted">расходники · drag &amp; drop</span>
      </div>
      <div class="homm-belt-grid">
        ${selHero.belt
          .map((item, idx) =>
            item
              ? `<button
                   type="button"
                   class="cell-slot filled"
                   draggable="true"
                   data-item-drag="belt"
                   data-drag-hero="${esc(selHero.id)}"
                   data-drag-slot="${idx}"
                   data-drag-item-slot="${esc(item.slot || 'consumable')}"
                   data-item-drop="belt"
                   data-drop-hero="${esc(selHero.id)}"
                   data-drop-slot="${idx}"
                   data-drop-accept="belt"
                   ${showActions ? `data-modal-belt-unequip="${esc(selHero.id)}:${idx}"` : ''}
                   title="${esc(item.name + (item.desc ? ' — ' + item.desc : ''))}"
                 >
                   <span class="cell-icon">${renderConsumableIconSvg(item)}</span>
                   <span class="cell-name">${esc(item.name.replace('Зелье ', 'З. ').replace('Свиток ', 'Св. '))}</span>
                 </button>`
              : `<div
                   class="cell-slot empty"
                   data-item-drop="belt"
                   data-drop-hero="${esc(selHero.id)}"
                   data-drop-slot="${idx}"
                   data-drop-accept="belt"
                   title="Свободная ячейка пояса #${idx + 1} (только расходники)"
                 ><span>${idx + 1}</span></div>`
          )
          .join('')}
      </div>
    </div>

    <div class="homm-inv-block">
      <div class="homm-inv-head">
        <span>Рюкзак героя (${selHero.backpack.filter(Boolean).length}/${BACKPACK_SIZE})</span>
        <span class="muted">перетащите любой предмет</span>
      </div>
      <div class="homm-bp-grid">
        ${selHero.backpack
          .map((item, idx) =>
            item
              ? `<div
                   class="bp-cell filled homm-bp-cell"
                   draggable="true"
                   data-item-drag="backpack"
                   data-drag-hero="${esc(selHero.id)}"
                   data-drag-slot="${idx}"
                   data-drag-item-slot="${esc(item.slot || '')}"
                   data-drag-weapon-type="${esc(item.weaponType || item.itemType || '')}"
                   data-item-drop="backpack"
                   data-drop-hero="${esc(selHero.id)}"
                   data-drop-slot="${idx}"
                   data-drop-accept="any"
                   title="${esc(item.name + ' · ' + formatItemStats(item))}"
                 >
                   <div class="bp-cell-top">
                     <span class="cell-icon">${renderItemIconSvg(item)}</span>
                     <span class="bp-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                   </div>
                   ${
                     showActions
                       ? `<div class="bp-actions">
                            ${
                              item.slot === 'consumable'
                                ? `<button type="button" class="btn-xs" data-modal-bp-belt="${esc(selHero.id)}:${idx}">В пояс</button>`
                                : `<button type="button" class="btn-xs" data-modal-bp-equip="${esc(selHero.id)}:${idx}">Надеть</button>`
                            }
                          </div>`
                       : ''
                   }
                 </div>`
              : `<div
                   class="bp-cell empty"
                   data-item-drop="backpack"
                   data-drop-hero="${esc(selHero.id)}"
                   data-drop-slot="${idx}"
                   data-drop-accept="any"
                   title="Свободная ячейка рюкзака #${idx + 1}"
                 ><span>${idx + 1}</span></div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderSupportArtPaneHtml(selSupport, squadHeroes = []) {
  const tpl = getCreatureTemplate(selSupport.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
  const count = Math.max(1, Number(selSupport.count || 1));
  const bestSpec = getSquadBestCreatureSpec(squadHeroes, selSupport.typeId);
  const specRank = bestSpec.rank || 0;
  const specPct = Math.round((bestSpec.statPct || 0) * 100);
  return `
    <div class="homm-support-backdrop" style="--sup-accent:${esc(tpl.color || '#6ec495')};">
      <div class="homm-support-card-head">
        <strong class="gold" style="font-size:16px;">${esc(tpl.name)}</strong>
        <span class="mono gold homm-support-count">×${count}</span>
      </div>
      <div class="homm-support-art-wrap">
        <canvas id="squad-modal-support-art" width="190" height="210" data-modal-support-art="${esc(selSupport.typeId)}"></canvas>
      </div>
      <div class="homm-support-tags">
        ${renderTypeBadgeHtml(getCreatureTypeMeta(tpl))}
        <span class="homm-tag">${esc(tpl.role || 'существо')}</span>
        ${specRank > 0 ? `<span class="homm-tag gold">Спец. ур. ${specRank} (+${specPct}%)</span>` : ''}
        ${selSupport.fromReserve ? `<span class="homm-tag emerald">Из резерва</span>` : ''}
      </div>
    </div>
  `;
}

function renderLootModalHtml(exp, activeSquad, app) {
  const modal = app.lootModal;
  if (!modal || !activeSquad) return '';
  const heroes = activeSquad.heroes || [];
  const supports = activeSquad.supportUnits || [];
  const items = modal.items || [];

  let selected = modal.selected;
  let selHero = null;
  let selSupport = null;
  if (selected?.kind === 'hero') selHero = heroes.find((h) => h.id === selected.id) || null;
  else if (selected?.kind === 'support') selSupport = supports.find((s) => s.id === selected.id) || null;
  if (!selHero && !selSupport) {
    if (heroes[0]) {
      selHero = heroes[0];
      selected = { kind: 'hero', id: selHero.id };
    } else if (supports[0]) {
      selSupport = supports[0];
      selected = { kind: 'support', id: selSupport.id };
    }
  }

  const leftPaneHtml = selHero
    ? renderHeroEquipmentPaneHtml(selHero, { showActions: true })
    : selSupport
      ? renderSupportArtPaneHtml(selSupport, heroes) +
        `<div class="muted" style="font-size:11.5px;text-align:center;">Существа не носят предметы — выберите героя снизу.</div>`
      : '';

  const rightPaneHtml = `
    <div class="homm-points-banner">
      <div>
        <span class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">Трофеи с поля боя</span>
        <div class="${items.length > 0 ? 'gold' : 'emerald'}" style="font-size:16px;font-weight:800;">
          ${items.length > 0 ? `Осталось предметов: ${items.length}` : 'Вся добыча распределена!'}
        </div>
      </div>
      <span class="muted" style="font-size:11px;text-align:right;max-width:170px;">
        Перетаскивайте вещи на куклу, пояс, рюкзак или карточку героя снизу
      </span>
    </div>

    <div class="homm-sec-label">Список добычи (drag &amp; drop)</div>
    <div
      class="homm-loot-tray scroll-y"
      data-item-drop="loot"
      data-drop-accept="any"
      title="Перетащите сюда предмет из инвентаря, чтобы вернуть в список добычи"
    >
      ${
        items.length === 0
          ? `<div class="empty-state" style="margin:auto;">Все трофеи разложены по героям. Можно закрывать окно!</div>`
          : items
              .map(
                (it) => `
                  <div
                    class="homm-loot-card"
                    draggable="true"
                    data-item-drag="loot"
                    data-drag-slot="${esc(it.id)}"
                    data-drag-item-slot="${esc(it.slot || '')}"
                    data-drag-weapon-type="${esc(it.weaponType || it.itemType || '')}"
                    title="${esc(it.name + ' · ' + formatItemStats(it))}"
                  >
                    <div class="homm-loot-icon">
                      ${it.slot === 'consumable' ? renderConsumableIconSvg(it) : renderItemIconSvg(it)}
                    </div>
                    <div class="homm-loot-info">
                      <div class="homm-loot-top">
                        <span class="rarity-${esc(it.rarity)}">${esc(it.name)}</span>
                        <span class="muted tabular" style="font-size:11px;">Ур. ${it.level} · ${esc(ITEM_SLOTS[it.slot]?.name || it.slot)}</span>
                      </div>
                      <div class="homm-loot-stats tabular">${esc(formatItemStats(it))}</div>
                      <div class="homm-loot-hint">${esc(describeLootTargetHint(it))}</div>
                    </div>
                  </div>
                `
              )
              .join('')
      }
    </div>

    <div class="modal-actions" style="justify-content:flex-end;gap:8px;margin-top:4px;flex-shrink:0;">
      ${
        items.length > 0
          ? `<button type="button" class="btn-emerald" data-action="take-all-loot" ${heroes.length > 0 ? '' : 'disabled'}>Забрать всё</button>`
          : ''
      }
      <button type="button" class="btn-primary" data-action="close-loot-modal">
        ${items.length > 0 ? 'Оставить остальное и закрыть' : 'Готово'}
      </button>
    </div>
  `;

  return `
    <div class="modal-backdrop map-squad-backdrop">
      <div class="modal-box homm-squad-modal homm-loot-modal" role="dialog" aria-modal="true" aria-label="${esc(modal.title || 'Добыча с поля боя')}">
        <span class="homm-rivet tl" aria-hidden="true"></span>
        <span class="homm-rivet tr" aria-hidden="true"></span>
        <span class="homm-rivet bl" aria-hidden="true"></span>
        <span class="homm-rivet br" aria-hidden="true"></span>

        <div class="homm-squad-head">
          <div>
            <h3 class="modal-title" style="margin:0;">${esc(modal.title || 'Добыча с поля боя')}</h3>
            <div class="muted" style="font-size:11.5px;">
              Распределите трофеи вручную — при перетаскивании подходящие слоты героя подсвечиваются зелёным
            </div>
          </div>
          <button type="button" class="btn-sm btn-ghost" data-action="close-loot-modal" aria-label="Закрыть">✕</button>
        </div>

        <div class="homm-squad-body">
          <div class="homm-squad-left scroll-y">${leftPaneHtml}</div>
          <div class="homm-squad-right">${rightPaneHtml}</div>
        </div>

        <div class="homm-squad-bottom">
          <div class="homm-squad-bottom-head">
            <span class="muted" style="font-size:11px;">Состав отряда — клик переключает героя, дроп на героя кладёт в рюкзак</span>
          </div>
          <div class="map-army-strip homm-modal-strip">
            ${renderSquadSlotStripHtml(activeSquad, 'loot', selected)}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHeroProgRow(hero, { branchId, title, desc, rank, accentColor = null, tierRank = null }, showUnavailable) {
  const req = getAbilityRequirement(hero, branchId);
  const locked = !req.allowed;
  if (!showUnavailable && rank <= 0) return '';
  const cost = getPerkUpgradeCost(hero, branchId);
  const canClick = (hero.perkPoints || 0) >= cost && !locked;
  const rankTag = tierRank || req.tierRank;
  const isRace = branchId.startsWith('race:');
  const reqBadge = req.alreadyTaken
    ? `<span class="prog-tier-tag" style="color:${esc(accentColor || '#6ec495')};">Выбрана</span>`
    : req.blockedByRace
      ? `<span class="prog-req-badge">Только 1 раса</span>`
      : locked
        ? `<span class="prog-req-badge">С ур. ${req.requiredLevel}</span>`
        : '';
  const tierBadge = isRace
    ? `<span class="prog-tier-tag">Раса</span>`
    : rankTag
      ? `<span class="prog-tier-tag">Ранг ${rankTag}</span>`
      : '';
  const lockTitle = req.reason || `Требуется уровень героя ≥ ${req.requiredLevel}`;
  return `
    <div class="prog-row homm-prog-row ${locked && !req.alreadyTaken ? 'locked' : ''}">
      <div class="prog-row-info">
        <div class="prog-row-title">
          <span style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;">
            <span ${accentColor ? `style="color:${esc(accentColor)};"` : ''}>${esc(title)}</span>
            ${tierBadge}
            ${reqBadge}
          </span>
          <strong class="tabular ${rank > 0 ? (isRace ? 'emerald' : 'gold') : 'muted'}">${isRace ? (rank > 0 ? 'Активна' : '0/1') : `Ур. ${rank}`}</strong>
        </div>
        <div class="prog-row-sub">${esc(desc)}</div>
      </div>
      <button
        type="button"
        class="btn-sm perk-plus ${canClick ? 'btn-primary' : ''}"
        data-modal-invest-perk="${esc(hero.id)}:${esc(branchId)}"
        ${canClick ? '' : 'disabled'}
        title="${locked ? esc(lockTitle) : `Повысить за ${cost} оч. развития`}"
      >${req.alreadyTaken ? '✓' : cost > 1 ? `+${cost}` : '+'}</button>
    </div>
  `;
}

function renderSquadMenuModalHtml(exp, squad, app) {
  if (!squad) return '';
  const heroes = squad.heroes || [];
  const supports = squad.supportUnits || [];
  const power = calcSquadPower(heroes);
  const canSplit = heroes.length > 1;
  const adjacent = getAdjacentSquads(exp, squad);
  const isAct = exp.activeSquadId === squad.id;
  const showUnavailable = app.showUnavailableMapSkills !== false;
  const statsOpen = app.mapHeroStatsOpen !== false;

  // Определяем выбранного юнита в модалке (герой или существо)
  let selected = app.squadModalSelected;
  let selHero = null;
  let selSupport = null;
  if (selected?.kind === 'hero') {
    selHero = heroes.find((h) => h.id === selected.id) || null;
  } else if (selected?.kind === 'support') {
    selSupport = supports.find((s) => s.id === selected.id) || null;
  }
  if (!selHero && !selSupport) {
    if (heroes[0]) {
      selHero = heroes[0];
      selected = { kind: 'hero', id: selHero.id };
    } else if (supports[0]) {
      selSupport = supports[0];
      selected = { kind: 'support', id: selSupport.id };
    }
  }

  let leftPaneHtml = '';
  let rightPaneHtml = '';

  if (selHero) {
    normalizeHeroPerks(selHero);
    normalizeHeroVisualEquipment(selHero);
    normalizeHeroProgressionAndStorage(selHero);
    const stats = getHeroTotalStats(selHero);
    const pts = selHero.perkPoints || 0;
    const p = selHero.perks;

    leftPaneHtml = renderHeroEquipmentPaneHtml(selHero, { showActions: true });

    const meleeCombatSkills = Object.values(COMBAT_SKILL_CATALOG).filter((s) => s.group === 'melee');
    const rangedCombatSkills = Object.values(COMBAT_SKILL_CATALOG).filter((s) => s.group === 'ranged');

    const openMapSections = app.openMapProgSections || {};
    const renderMapSection = (id, title, badgeText, bodyHtml) => {
      if (!bodyHtml.trim()) return '';
      const isOpen = openMapSections[id] !== false;
      return `
        <div class="prog-accordion ${isOpen ? 'open' : 'collapsed'}" data-map-prog-section="${esc(id)}">
          <button type="button" class="homm-sec-toggle prog-acc-head" data-toggle-map-prog="${esc(id)}" aria-expanded="${isOpen ? 'true' : 'false'}">
            <span class="prog-acc-title">
              <span class="prog-acc-caret">${isOpen ? '▾' : '▸'}</span>
              <strong>${esc(title)}</strong>
            </span>
            <span class="homm-sec-meta tabular">${esc(badgeText)}</span>
          </button>
          ${isOpen ? `<div class="prog-acc-body homm-skills-list">${bodyHtml}</div>` : ''}
        </div>
      `;
    };

    const chosenRaceId = p.raceId && RACE_CATALOG[p.raceId] ? p.raceId : null;
    const meleeRanksSum =
      meleeCombatSkills.reduce((a, sk) => a + Number(p.combatSkills?.[sk.id] || 0), 0) +
      Object.values(p.meleeSkills || {}).reduce((a, v) => a + Number(v || 0), 0);
    const rangedRanksSum =
      rangedCombatSkills.reduce((a, sk) => a + Number(p.combatSkills?.[sk.id] || 0), 0) +
      Object.values(p.rangedSkills || {}).reduce((a, v) => a + Number(v || 0), 0);
    const spellsRanksSum =
      Object.values(p.magicPassives || {}).reduce((a, v) => a + Number(v || 0), 0) +
      Object.values(p.spells || {}).reduce((a, v) => a + Number(v || 0), 0);
    const aurasRanksSum = Object.values(p.auras || {}).reduce((a, v) => a + Number(v || 0), 0);
    const globalRanksSum = GLOBAL_SKILL_IDS.reduce((a, id) => a + Number(p.globalSkills?.[id] || 0), 0);
    const specsRanksSum = ALL_CREATURE_SPEC_IDS.reduce((a, id) => a + Number(p.creatureSpecs?.[id] || 0), 0);

    const racesBody = RACE_IDS.map((id) => {
      const r = RACE_CATALOG[id];
      const isChosen = chosenRaceId === id;
      return renderHeroProgRow(
        selHero,
        { branchId: `race:${id}`, title: `Раса: ${r.name}`, desc: r.desc, rank: isChosen ? 1 : 0, accentColor: r.color, tierRank: 1 },
        showUnavailable
      );
    }).join('');
    const meleeBody = [
      ...meleeCombatSkills.map((sk) => {
        const lv = p.combatSkills?.[sk.id] || 0;
        const cost = getPerkUpgradeCost(selHero, `combat:${sk.id}`);
        const isWhirlwind = sk.id === 'whirlwind_strike' || sk.id === 'whirlwind_strike_2' || sk.id === 'whirlwind_strike_3';
        const wwPct = lv > 0 ? 5 + (lv - 1) * 2 : 5;
        const desc =
          sk.id === 'vampirism'
            ? `${sk.desc} (${lv > 0 ? `+${lv}%, след. ур.: ${cost} оч.` : 'ур.1: +1%, 1 оч.'})`
            : sk.costType === 'linear10'
              ? `${sk.desc} (след. ур.: ${cost} оч.)`
              : isWhirlwind
                ? `${sk.desc} (${lv > 0 ? `сейчас ${wwPct}%` : 'ур.1: 5%'})`
                : sk.desc;
        return renderHeroProgRow(selHero, { branchId: `combat:${sk.id}`, title: sk.name, desc, rank: lv, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable);
      }),
      ...Object.values(MELEE_DEBUFF_MODES).map((m) =>
        renderHeroProgRow(selHero, { branchId: `melee:${m.id}`, title: m.name, desc: m.desc, rank: p.meleeSkills?.[m.id] || 0, accentColor: m.color, tierRank: m.tierRank || 1 }, showUnavailable)
      ),
    ].join('');
    const rangedBody = [
      ...rangedCombatSkills.map((sk) =>
        renderHeroProgRow(selHero, { branchId: `combat:${sk.id}`, title: sk.name, desc: sk.desc, rank: p.combatSkills?.[sk.id] || 0, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable)
      ),
      ...Object.values(RANGED_MODES).map((m) => {
        const sz = getRangedAreaSize(m);
        const areaNote = getRangedModeBase(m) === 'line' ? `линия ${sz} г.` : `радиус ${sz} г.`;
        return renderHeroProgRow(selHero, { branchId: `ranged:${m.id}`, title: m.name, desc: `${m.desc} (${areaNote})`, rank: p.rangedSkills?.[m.id] || 0, tierRank: m.tierRank || 1 }, showUnavailable);
      }),
    ].join('');
    const spellsBody = [
      ...MAGIC_PASSIVE_IDS.map((id) => {
        const mp = MAGIC_PASSIVE_CATALOG[id];
        const lv = p.magicPassives?.[id] || 0;
        const note =
          id === 'magic_attack'
            ? lv > 0 ? `дальн. ${4 + lv} г.` : 'посох/жезл, 5 г.'
            : `R${mp.blastRadius}, +${lv * 5}%`;
        return renderHeroProgRow(selHero, { branchId: `magicPassive:${mp.id}`, title: mp.name, desc: `${mp.desc} (${note})`, rank: lv, accentColor: mp.color, tierRank: mp.tierRank || 1 }, showUnavailable);
      }),
      ...SPELL_IDS.map((id) => {
        const sp = SPELL_CATALOG[id];
        const lv = p.spells?.[sp.id] || 0;
        const name = lv > 0 ? getSpellTierName(sp.id, lv) : getSpellTierName(sp.id, 1);
        const mpNote = isScalingMpSpell(sp)
          ? ` (${lv > 0 ? `сейчас: ${getSpellMpCost(sp, lv)} MP` : `ур.1: ${getSpellMpCost(sp, 1)} MP`})`
          : '';
        return renderHeroProgRow(selHero, { branchId: `spell:${sp.id}`, title: name, desc: `${sp.desc}${mpNote}`, rank: lv, accentColor: sp.color, tierRank: sp.tierRank || 1 }, showUnavailable);
      }),
    ].join('');
    const aurasBody = AURA_IDS.map((id) => {
      const au = AURA_CATALOG[id];
      const lv = p.auras?.[au.id] || 0;
      const effNow = formatAuraEffectText(au, Math.max(1, lv));
      const upkeepNow = getAuraUpkeepMp(au, Math.max(1, lv));
      const effNote = lv > 0 ? `сейчас: ${effNow}, ${upkeepNow} MP/ход` : `на ур.1: ${effNow}, ${upkeepNow} MP/ход`;
      return renderHeroProgRow(selHero, { branchId: `aura:${au.id}`, title: au.name, desc: `${au.desc} (${effNote})`, rank: lv, accentColor: au.color, tierRank: au.tierRank || 1 }, showUnavailable);
    }).join('');
    const globalBody = GLOBAL_SKILL_IDS.map((id) => {
      const sk = GLOBAL_SKILL_CATALOG[id];
      const lv = p.globalSkills?.[id] || 0;
      const unitSuffix = sk.unit || '';
      const bonusNote = lv > 0 ? `сейчас +${lv * sk.perRank}${unitSuffix}` : `на ур.1 +${sk.perRank}${unitSuffix}`;
      const costNote = sk.cost && sk.cost > 1 ? `, ${sk.cost} оч./ур.` : '';
      return renderHeroProgRow(selHero, { branchId: `global:${id}`, title: sk.name, desc: `${sk.desc} (${bonusNote}${costNote})`, rank: lv, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable);
    }).join('');
    const specsBody = ALL_CREATURE_SPEC_IDS.map((id) => {
      const meta = getCreatureSpecMeta(id);
      if (!meta) return '';
      const lv = p.creatureSpecs?.[id] || 0;
      const rankNum = meta.tierRank || meta.creatureLevel || 1;
      const statPct = Math.round(getCreatureSpecBonusPct(rankNum, Math.max(1, lv)) * 1000) / 10;
      const cost = getPerkUpgradeCost(selHero, `spec:${id}`);
      const minLvNote = meta.requiredHeroLevel > 1 ? `герой ≥ ${meta.requiredHeroLevel}` : 'с 1 ур.';
      const desc =
        meta.kind === 'wandering'
          ? `Ранг ${rankNum} (${minLvNote}) · ${cost} оч./ур. · ${lv > 0 ? `+${statPct}% HP/урон/защита` : `+${statPct}% HP/урон/защита на ур.1`}`
          : `${meta.desc || meta.role} · ранг ${rankNum} (${minLvNote}) · ${cost} оч./ур. · ${lv > 0 ? `+${statPct}% HP/урон/защита` : `+${statPct}% HP/урон/защита на ур.1`}`;
      return renderHeroProgRow(selHero, { branchId: `spec:${id}`, title: meta.name, desc, rank: lv, accentColor: meta.color }, showUnavailable);
    }).join('');

    const skillSectionsHtml = [
      renderMapSection('races', 'Способности рас (только одна)', chosenRaceId ? `Выбрана: ${RACE_CATALOG[chosenRaceId].name}` : 'Тип: Живое', racesBody),
      renderMapSection('melee', 'Ближний и стандартный бой', `Уровней: ${meleeRanksSum}`, meleeBody),
      renderMapSection('ranged', 'Дальний бой', `Уровней: ${rangedRanksSum}`, rangedBody),
      renderMapSection('spells', 'Заклинания', `Уровней: ${spellsRanksSum}`, spellsBody),
      renderMapSection('auras', 'Ауры', `Уровней: ${aurasRanksSum}`, aurasBody),
      renderMapSection('global', 'Глобальная карта', `Уровней: ${globalRanksSum}`, globalBody),
      renderMapSection('specs', 'Специализация по существам', `Уровней: ${specsRanksSum}`, specsBody),
    ].join('');

    rightPaneHtml = `
      <div class="homm-points-banner tabular">
        <div>
          <span class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">Единые очки развития</span>
          <div class="${pts > 0 ? 'gold' : 'muted'}" style="font-size:17px;font-weight:800;">${pts}</div>
        </div>
        <button type="button" class="btn-xs ${showUnavailable ? '' : 'btn-active'}" data-action="toggle-map-unavailable">
          ${showUnavailable ? 'Только изученные' : 'Показать все'}
        </button>
      </div>

      <div class="homm-right-scroll scroll-y">
        <button type="button" class="homm-sec-toggle" data-action="toggle-map-stats" aria-expanded="${statsOpen ? 'true' : 'false'}">
          <span>${statsOpen ? '▾' : '▸'} Характеристики</span>
          <span class="homm-sec-meta">${statsOpen ? 'Свернуть' : 'Развернуть'}</span>
        </button>
        ${
          statsOpen
            ? `<div class="homm-stats-grid">
                ${INVESTABLE_STATS.map((st) => {
                  const val = stats[st.id];
                  const inv = selHero.bonusStats?.[st.id] || 0;
                  const displayVal = st.isResist ? `${val}%${val > 200 ? '↑' : ''}` : val;
                  const valCls = st.isResist
                    ? val > 100
                      ? 'emerald'
                      : val === 100
                        ? 'sapphire'
                        : val < 0
                          ? 'crimson'
                          : 'gold'
                    : 'gold';
                  return `
                    <div class="homm-stat-cell">
                      <div style="min-width:0;">
                        <div class="homm-stat-top">
                          <span>${esc(st.name)}</span>
                          <strong class="${valCls} tabular">${displayVal}</strong>
                        </div>
                        <div class="homm-stat-sub">${esc(st.desc)}${inv > 0 ? ` · +${inv}` : ''}</div>
                      </div>
                      <button
                        type="button"
                        class="btn-sm perk-plus ${pts > 0 ? 'btn-primary' : ''}"
                        data-modal-invest-stat="${esc(selHero.id)}:${esc(st.id)}"
                        ${pts > 0 ? '' : 'disabled'}
                        title="Вложить 1 очко развития"
                      >+</button>
                    </div>
                  `;
                }).join('')}
              </div>`
            : ''
        }

        <div class="prog-accordion-list" style="margin-top:8px;">
          ${skillSectionsHtml || `<div class="muted" style="font-size:12px;padding:12px;text-align:center;">Изученных навыков пока нет. Нажмите «Показать все».</div>`}
        </div>
      </div>
    `;
  } else if (selSupport) {
    const tpl = getCreatureTemplate(selSupport.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
    const count = Math.max(1, Number(selSupport.count || 1));
    const bestSpec = getSquadBestCreatureSpec(squad.heroes || [], selSupport.typeId);
    const specMult = 1 + (bestSpec.statPct || 0);
    const specPct = Math.round((bestSpec.statPct || 0) * 100);

    leftPaneHtml = renderSupportArtPaneHtml(selSupport, squad.heroes || []);

    rightPaneHtml = `
      <div class="homm-sec-label">Характеристики стека</div>
      <div class="homm-sup-stats tabular">
        <div class="homm-sup-stat"><span>Количество</span><strong class="gold">×${count}</strong></div>
        <div class="homm-sup-stat"><span>Здоровье (ед.)</span><strong>${Math.round(tpl.hp * specMult)}${specPct > 0 ? ` <span class="emerald" style="font-size:10px;">+${specPct}%</span>` : ''}</strong></div>
        <div class="homm-sup-stat"><span>Атака</span><strong>${Math.round((tpl.atk ?? 10) * specMult)}${specPct > 0 ? ` <span class="emerald" style="font-size:10px;">+${specPct}%</span>` : ''}</strong></div>
        <div class="homm-sup-stat"><span>Защита</span><strong>${Math.round((tpl.def ?? 8) * specMult)}${specPct > 0 ? ` <span class="emerald" style="font-size:10px;">+${specPct}%</span>` : ''}</strong></div>
        <div class="homm-sup-stat"><span>Скорость</span><strong>${tpl.spd ?? 8}</strong></div>
        <div class="homm-sup-stat"><span>Специализация</span><strong class="emerald">${bestSpec.rank > 0 ? `Ур. ${bestSpec.rank} (+${specPct}%)` : 'База'}</strong></div>
      </div>
      ${
        bestSpec.rank > 0
          ? `<div class="muted" style="font-size:11.5px;margin-top:6px;">
               Макс. бонус отряда: <strong class="gold">${esc(bestSpec.heroName)}</strong> — HP/урон/защита +${specPct}% (не стакается).
             </div>`
          : `<div class="muted" style="font-size:11.5px;margin-top:6px;">
               Даёт +${Math.round(getCreatureSpecPerRankPct(tpl.tierRank || tpl.creatureLevel || 1) * 1000) / 10}% HP, урона и защиты за уровень специализации (не стакается между героями в отряде).
             </div>`
      }
      <div class="homm-sec-label" style="margin-top:10px;">Сопротивление стихиям</div>
      <div style="padding:5px 8px;border-radius:4px;background:rgba(16,12,8,0.62);border:1px solid rgba(202,158,76,0.28);">
        ${renderResistsRowHtml(tpl.resists, { showLabel: true })}
      </div>
      <div class="homm-sec-label" style="margin-top:12px;">Умение и аура</div>
      <div class="action-card" style="background:rgba(16,12,8,0.72);border-color:rgba(202,158,76,0.38);">
        <strong style="color:${esc(tpl.color || '#f2ca6b')};">${esc(tpl.skillName || 'Без активного умения')}</strong>
        <div class="soft" style="font-size:12.5px;line-height:1.45;">${esc(tpl.skillDesc || tpl.desc || 'Сражается в составе союзного отряда.')}</div>
      </div>
      <div class="muted" style="font-size:11.5px;margin-top:10px;line-height:1.45;">
        Подсказка: перетаскивайте юнитов в нижней полосе, чтобы менять их порядок. Стек существ можно перенести на соседний дружественный отряд прямо с нижней панели карты.
      </div>
    `;
  }

  return `
    <div class="modal-backdrop map-squad-backdrop" data-action="close-squad-menu-bg">
      <div class="modal-box homm-squad-modal" role="dialog" aria-modal="true" aria-label="Отряд ${esc(squad.name)}">
        <span class="homm-rivet tl" aria-hidden="true"></span>
        <span class="homm-rivet tr" aria-hidden="true"></span>
        <span class="homm-rivet bl" aria-hidden="true"></span>
        <span class="homm-rivet br" aria-hidden="true"></span>

        <div class="homm-squad-head">
          <div>
            <h3 class="modal-title" style="margin:0;">Отряд «${esc(squad.name)}»</h3>
            <div class="muted tabular" style="font-size:11.5px;">
              (${squad.x + 1}, ${squad.y + 1}) · ОД ${Number(squad.movePoints.toFixed(1))}/${squad.maxMovePoints} · Сила героев: <strong class="gold">${power.total}</strong>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${
              !isAct
                ? `<button type="button" class="btn-sm btn-primary" data-modal-select-squad="${esc(squad.id)}">Сделать активным</button>`
                : ''
            }
            <button type="button" class="btn-sm btn-ghost" data-action="close-squad-menu" aria-label="Закрыть">✕</button>
          </div>
        </div>

        <div class="homm-squad-body">
          <div class="homm-squad-left scroll-y">${leftPaneHtml}</div>
          <div class="homm-squad-right">${rightPaneHtml}</div>
        </div>

        <div class="homm-squad-bottom">
          <div class="homm-squad-bottom-head">
            <span class="muted" style="font-size:11px;">Состав отряда — клик выбирает, перетаскивание меняет ячейки</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              ${
                selHero && canSplit
                  ? `
                    ${
                      supports.length > 0
                        ? `
                          <select class="perk-select" data-split-support-for="${esc(selHero.id)}" title="Передать стек существ новому отряду">
                            <option value="">Без существ</option>
                            ${supports
                              .map((su) => {
                                const tpl = getCreatureTemplate(su.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
                                return `<option value="${esc(su.typeId)}">+ ${esc(tpl.name)} ×${Math.max(1, Number(su.count || 1))}</option>`;
                              })
                              .join('')}
                          </select>
                        `
                        : ''
                    }
                    <button type="button" class="btn-sm btn-emerald" data-modal-split-hero="${esc(selHero.id)}">
                      Отделить ${esc(selHero.name)}
                    </button>
                  `
                  : ''
              }
              ${adjacent
                .map(
                  (other) => `
                    <button type="button" class="btn-sm btn-primary" data-modal-merge="${esc(squad.id)}:${esc(other.id)}">
                      Объединить с «${esc(other.name)}»
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>
          <div class="map-army-strip homm-modal-strip">
            ${renderSquadSlotStripHtml(squad, 'modal', selected)}
          </div>
        </div>
      </div>
    </div>
  `;
}

function resIconSvg(key, size = 14) {
  const s = size;
  if (key === 'gold') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><circle cx="8" cy="8" r="6.2" fill="#e8b94d" stroke="#6f4b10" stroke-width="1.4"/><circle cx="8" cy="8" r="3.2" fill="none" stroke="#fff3b8" stroke-width="1.1"/></svg>`;
  }
  if (key === 'wood') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><rect x="2" y="5" width="12" height="6" rx="2.5" fill="#a97642" stroke="#4f3216" stroke-width="1.2"/><ellipse cx="12.2" cy="8" rx="1.8" ry="2.8" fill="#dfb989" stroke="#4f3216" stroke-width="1"/></svg>`;
  }
  if (key === 'metal') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><path d="M2.5 11.5L5.2 5h5.6l2.7 6.5H2.5z" fill="#9cb0c7" stroke="#384658" stroke-width="1.2"/><path d="M5.5 6.3h5l1.3 3H4.2z" fill="#d2e0ee" opacity="0.7"/></svg>`;
  }
  if (key === 'sulfur') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><path d="M3 12.5l2.5-6 3.5-2.5 3.5 3.2 1 5.3H3z" fill="#e6d34d" stroke="#695c11" stroke-width="1.2"/><path d="M6 7l3-1.8 2 2.2" fill="none" stroke="#fff8b8" stroke-width="1.2"/></svg>`;
  }
  if (key === 'crystals') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><path d="M8 1.6l4.4 5-1.5 7.4H5.1L3.6 6.6 8 1.6z" fill="#e56c98" stroke="#691f3b" stroke-width="1.2"/><path d="M8 2.4l1.8 4.4-1.8 6.4L6.2 6.8z" fill="#ffc0d7" opacity="0.7"/></svg>`;
  }
  if (key === 'mercury') {
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><path d="M6 2h4v2.2l3 6a3.5 3.5 0 01-3.1 4.8H6.1A3.5 3.5 0 013 10.2l3-6V2z" fill="#7dd8eb" stroke="#205866" stroke-width="1.2"/><circle cx="6.7" cy="10.8" r="1.3" fill="#e3fbff"/></svg>`;
  }
  return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" class="res-ico-svg"><path d="M8 1.8l5 4.2-2.2 7.8H5.2L3 6l5-4.2z" fill="#9b7ef5" stroke="#3e2b7a" stroke-width="1.2"/><path d="M8 2.6l2.4 3.4L8 12.6 5.6 6z" fill="#d9ccff" opacity="0.7"/></svg>`;
}

function renderResCostPills(cost, exp) {
  if (!cost) return '<span class="muted" style="font-size:11px;">Макс. уровень</span>';
  const parts = [];
  for (const key of EXPEDITION_RESOURCE_KEYS) {
    const need = Math.max(0, Number(cost[key] || 0));
    if (need <= 0) continue;
    const have = getExpeditionResourceValue(exp, key);
    const meta = RESOURCE_META[key];
    const ok = have >= need;
    parts.push(
      `<span class="castle-cost-pill ${ok ? 'ok' : 'miss'} tabular" title="${esc(meta.name)}: есть ${have}, нужно ${need}">${resIconSvg(key, 12)}<span>${need}</span></span>`
    );
  }
  if (!parts.length) return '<span class="emerald" style="font-size:11px;">Бесплатно</span>';
  return `<div class="castle-cost-row">${parts.join('')}</div>`;
}

function getCastleBuildingStatus(castleObj, key) {
  if (key === 'town_hall') {
    const th = getTownHallInfo(castleObj);
    return { level: th.current.level, maxLevel: th.maxLevel, built: true, stock: 0, name: th.current.name };
  }
  if (key === 'mage_guild') {
    const mg = getMageGuildInfo(castleObj);
    return { level: mg.current.level, maxLevel: mg.maxLevel, built: mg.current.level > 0, stock: 0, name: mg.current.name };
  }
  if (key === 'infirmary') {
    const inf = getInfirmaryInfo(castleObj);
    return { level: inf.current.level, maxLevel: inf.maxLevel, built: inf.current.level > 0, stock: 0, name: inf.current.name };
  }
  const d = castleObj.dwellings?.[key];
  if (!d) return { level: 0, maxLevel: 3, built: false, stock: 0, name: key };
  return {
    level: d.built ? Math.max(1, d.level || 1) : 0,
    maxLevel: d.maxLevel || 3,
    built: Boolean(d.built),
    stock: Math.max(0, d.stock || 0),
    name: d.name,
  };
}

function renderCastleBuildingInspectorHtml(exp, activeSquad, castleObj, selectedKey) {
  const maxSupport = Math.max(activeSquad.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - activeSquad.heroes.length));

  if (selectedKey === 'town_hall') {
    const th = getTownHallInfo(castleObj);
    const canUp = Boolean(th.next && checkResourceCost(exp, th.next.upgradeCost).ok);
    return `
      <div class="castle-inspector-card">
        <div class="castle-insp-head">
          <div class="castle-insp-title-row">
            <strong class="gold">${esc(th.current.name)}</strong>
            <span class="castle-lv-badge tabular">Ур. ${th.current.level}/${th.maxLevel}</span>
          </div>
          <div class="muted" style="font-size:11.5px;">Ратуша приносит ежедневное золото замка.</div>
        </div>
        <div class="castle-insp-stats tabular">
          <div class="castle-stat-line"><span>Текущий доход:</span><strong class="gold">+${th.current.goldIncome} зол./день</strong></div>
          ${th.next ? `<div class="castle-stat-line"><span>Следующий («${esc(th.next.name)}»):</span><strong class="emerald">+${th.next.goldIncome} зол./день</strong></div>` : '<div class="castle-stat-line"><span class="emerald">Построен максимальный Капитолий!</span></div>'}
        </div>
        ${th.next ? `
          <div class="castle-insp-cost">
            <span class="muted" style="font-size:10.5px;">Стоимость улучшения:</span>
            ${renderResCostPills(th.next.upgradeCost, exp)}
          </div>
          <button type="button" class="btn-sm btn-primary" data-upgrade-town-hall="${esc(castleObj.id)}" ${canUp ? '' : 'disabled'}>
            Улучшить до «${esc(th.next.name)}»
          </button>
        ` : ''}
      </div>
    `;
  }

  if (selectedKey === 'mage_guild') {
    const mg = getMageGuildInfo(castleObj);
    const canUp = Boolean(mg.next && checkResourceCost(exp, mg.next.upgradeCost).ok);
    const isBuilt = mg.current.level > 0;
    const castleHeroes = getCastleHealableHeroes(exp, castleObj);
    return `
      <div class="castle-inspector-card">
        <div class="castle-insp-head">
          <div class="castle-insp-title-row">
            <strong class="sapphire">${isBuilt ? esc(mg.current.name) : 'Гильдия магов'}</strong>
            <span class="castle-lv-badge tabular">Ур. ${mg.current.level}/${mg.maxLevel}</span>
          </div>
          <div class="muted" style="font-size:11.5px;">Восстанавливает ману героям в замке каждый ход и позволяет восстановить +${CASTLE_MP_STEP_AMOUNT} MP за ${CASTLE_MP_STEP_COST} зол.</div>
        </div>
        <div class="castle-insp-stats tabular">
          <div class="castle-stat-line"><span>Текущий реген MP:</span><strong class="sapphire">+${mg.current.mpRegen} MP/ход</strong></div>
          ${mg.next ? `<div class="castle-stat-line"><span>Уровень ${mg.next.level}:</span><strong class="emerald">+${mg.next.mpRegen} MP/ход</strong></div>` : '<div class="castle-stat-line"><span class="emerald">Максимальный уровень гильдии!</span></div>'}
        </div>
        ${mg.next ? `
          <div class="castle-insp-cost">
            <span class="muted" style="font-size:10.5px;">Стоимость ${isBuilt ? 'улучшения' : 'постройки'}:</span>
            ${renderResCostPills(mg.next.upgradeCost, exp)}
          </div>
          <button type="button" class="btn-sm btn-primary" data-upgrade-mage-guild="${esc(castleObj.id)}" ${canUp ? '' : 'disabled'}>
            ${isBuilt ? `Улучшить до ур. ${mg.next.level}` : 'Построить Гильдию магов I'}
          </button>
        ` : ''}

        <div style="margin-top:10px;border-top:1px solid rgba(255,255,255,0.1);padding-top:8px;">
          <div class="soft" style="font-size:11.5px;font-weight:700;margin-bottom:6px;">Восстановление маны (+${CASTLE_MP_STEP_AMOUNT} MP за ${CASTLE_MP_STEP_COST} зол.)</div>
          ${
            !isBuilt
              ? '<div class="muted" style="font-size:11px;">Постройте гильдию магов, чтобы восстанавливать ману героям.</div>'
              : castleHeroes.length === 0
                ? '<div class="muted" style="font-size:11px;">В замке сейчас нет героев.</div>'
                : castleHeroes
                    .map((entry) => {
                      const canAfford = (exp.localGold || 0) >= CASTLE_MP_STEP_COST;
                      return `
                        <div class="castle-stat-line" style="align-items:center;gap:6px;margin-bottom:4px;">
                          <span style="font-size:11.5px;">
                            <strong>${esc(entry.hero.name)}</strong>
                            <span class="muted">(${entry.curMp}/${entry.maxMp} MP)</span>
                          </span>
                          ${
                            entry.maxMp <= 0
                              ? '<span class="muted" style="font-size:11px;">Нет MP</span>'
                              : entry.missingMp > 0
                                ? `<button type="button" class="btn-xs btn-primary" data-restore-mp-castle="${esc(castleObj.id)}:${esc(entry.hero.id)}" ${canAfford ? '' : 'disabled'}>+${CASTLE_MP_STEP_AMOUNT} MP (${CASTLE_MP_STEP_COST}з)</button>`
                                : '<span class="sapphire" style="font-size:11px;">Полная MP</span>'
                          }
                        </div>
                      `;
                    })
                    .join('')
          }
        </div>
      </div>
    `;
  }

  if (selectedKey === 'infirmary') {
    const inf = getInfirmaryInfo(castleObj);
    const canUp = Boolean(inf.next && checkResourceCost(exp, inf.next.upgradeCost).ok);
    const isBuilt = inf.current.level > 0;
    const healable = getCastleHealableHeroes(exp, castleObj);
    const fallen = Array.isArray(exp.fallenHeroes) ? exp.fallenHeroes : [];
    return `
      <div class="castle-inspector-card">
        <div class="castle-insp-head">
          <div class="castle-insp-title-row">
            <strong class="emerald">${isBuilt ? esc(inf.current.name) : 'Лазарет'}</strong>
            <span class="castle-lv-badge tabular">Ур. ${inf.current.level}/${inf.maxLevel}</span>
          </div>
          <div class="muted" style="font-size:11.5px;">+10 реген HP/ход за уровень для героев в замке, лечение +${CASTLE_HEAL_STEP_HP} HP за ${CASTLE_HEAL_STEP_COST} зол. и воскрешение павших или сбежавших героев.</div>
        </div>
        <div class="castle-insp-stats tabular">
          <div class="castle-stat-line"><span>Текущий реген HP:</span><strong class="emerald">+${inf.current.hpRegen} HP/ход</strong></div>
          ${inf.next ? `<div class="castle-stat-line"><span>Уровень ${inf.next.level}:</span><strong class="emerald">+${inf.next.hpRegen} HP/ход</strong></div>` : '<div class="castle-stat-line"><span class="emerald">Максимальный уровень лазарета!</span></div>'}
        </div>
        ${inf.next ? `
          <div class="castle-insp-cost">
            <span class="muted" style="font-size:10.5px;">Стоимость ${isBuilt ? 'улучшения' : 'постройки'}:</span>
            ${renderResCostPills(inf.next.upgradeCost, exp)}
          </div>
          <button type="button" class="btn-sm btn-primary" data-upgrade-infirmary="${esc(castleObj.id)}" ${canUp ? '' : 'disabled'}>
            ${isBuilt ? `Улучшить до ур. ${inf.next.level}` : 'Построить Лазарет I'}
          </button>
        ` : ''}

        <div style="margin-top:10px;border-top:1px solid rgba(255,255,255,0.1);padding-top:8px;">
          <div class="soft" style="font-size:11.5px;font-weight:700;margin-bottom:6px;">Исцеление героев в замке (+${CASTLE_HEAL_STEP_HP} HP за ${CASTLE_HEAL_STEP_COST} зол.)</div>
          ${
            !isBuilt
              ? '<div class="muted" style="font-size:11px;">Постройте лазарет, чтобы лечить героев.</div>'
              : healable.length === 0
                ? '<div class="muted" style="font-size:11px;">В замке сейчас нет героев.</div>'
                : healable
                    .map((entry) => {
                      const canAfford = (exp.localGold || 0) >= CASTLE_HEAL_STEP_COST;
                      return `
                        <div class="castle-stat-line" style="align-items:center;gap:6px;margin-bottom:4px;">
                          <span style="font-size:11.5px;">
                            <strong>${esc(entry.hero.name)}</strong>
                            <span class="muted">(${entry.curHp}/${entry.maxHp} HP)</span>
                          </span>
                          ${
                            entry.missingHp > 0
                              ? `<button type="button" class="btn-xs btn-emerald" data-heal-hero-castle="${esc(castleObj.id)}:${esc(entry.hero.id)}" ${canAfford ? '' : 'disabled'}>+${CASTLE_HEAL_STEP_HP} HP (${CASTLE_HEAL_STEP_COST}з)</button>`
                              : '<span class="emerald" style="font-size:11px;">Полное HP</span>'
                          }
                        </div>
                      `;
                    })
                    .join('')
          }
        </div>

        <div style="margin-top:10px;border-top:1px solid rgba(255,255,255,0.1);padding-top:8px;">
          <div class="soft" style="font-size:11.5px;font-weight:700;margin-bottom:6px;">Павшие и сбежавшие герои (${fallen.length})</div>
          ${
            !isBuilt
              ? '<div class="muted" style="font-size:11px;">Постройте лазарет, чтобы возвращать героев в строй.</div>'
              : fallen.length === 0
                ? '<div class="muted" style="font-size:11px;">Нет погибших или сбежавших героев.</div>'
                : fallen
                    .map((entry) => {
                      const cost = getResurrectCost(entry);
                      const canAfford = (exp.localGold || 0) >= cost;
                      const isFled = entry.status === 'fled';
                      const heroId = entry.id || entry.hero?.id;
                      const heroName = entry.hero?.name || entry.name || 'Герой';
                      const heroLv = entry.hero?.level || entry.level || 1;
                      return `
                        <div class="castle-stat-line" style="align-items:center;gap:6px;margin-bottom:4px;">
                          <span style="font-size:11.5px;">
                            <strong>${esc(heroName)}</strong>
                            <span class="${isFled ? 'gold' : 'crimson'}" style="font-size:10.5px;">${isFled ? 'сбежал' : 'пал'} · ур.${heroLv}</span>
                          </span>
                          <button type="button" class="btn-xs btn-primary" data-resurrect-hero="${esc(castleObj.id)}:${esc(heroId)}" ${canAfford ? '' : 'disabled'}>
                            ${isFled ? 'Вернуть' : 'Воскресить'} (${cost}з)
                          </button>
                        </div>
                      `;
                    })
                    .join('')
          }
        </div>
      </div>
    `;
  }

  const d = castleObj.dwellings?.[selectedKey];
  if (!d) return '';
  const tpl = getCreatureTemplate(selectedKey) || SUPPORT_UNIT_TYPES.banner_guard;
  const rank = tpl.rank || d.tier || 1;
  const stock = Math.max(0, d.stock || 0);
  const unitCost = Math.max(15, Number(d.unitCost || tpl.cost || 60));
  const hasExisting = activeSquad.supportUnits.some((u) => u.typeId === selectedKey);
  const hasRoom = hasExisting || activeSquad.supportUnits.length < maxSupport;
  const canBuild = !d.built && checkResourceCost(exp, d.buildCost).ok;
  const upInfo = d.built ? getDwellingUpgradeInfo(d) : null;
  const canUp = Boolean(upInfo?.nextLevel && upInfo?.cost && checkResourceCost(exp, upInfo.cost).ok);
  const canHireOne = Boolean(d.built && stock > 0 && hasRoom && (exp.localGold || 0) >= unitCost);

  return `
    <div class="castle-inspector-card">
      <div class="castle-insp-unit-row">
        <div class="homm3-dwelling-art" style="border-color:${esc(tpl.color || '#c89a44')}88;">
          <canvas width="52" height="58" data-castle-unit-canvas="${esc(selectedKey)}"></canvas>
          <span class="homm3-dwelling-tier tabular">Р${rank}</span>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="castle-insp-title-row">
            <strong style="color:${esc(tpl.color || '#f2ca6b')};">${esc(d.name)}</strong>
            <span class="castle-lv-badge tabular">${d.built ? `Ур. ${d.level || 1}/${d.maxLevel || 3}` : 'Не постр.'}</span>
          </div>
          <div class="soft" style="font-size:12px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span>${esc(tpl.name)}</span>
            ${renderTypeBadgeHtml(getCreatureTypeMeta(tpl))}
          </div>
          <div class="muted tabular" style="font-size:11px;">Цена: <strong class="gold">${unitCost}з</strong> · Прирост: <strong>+${d.weeklyGrowth}/нед.</strong></div>
          <div style="margin-top:3px;">${renderResistsRowHtml(tpl.resists, { showLabel: false, compact: true })}</div>
        </div>
      </div>

      ${
        !d.built
          ? `
              <div class="castle-insp-cost">
                <span class="muted" style="font-size:10.5px;">Стоимость постройки:</span>
                ${renderResCostPills(d.buildCost, exp)}
              </div>
              <button type="button" class="btn-sm btn-primary" data-build-dwelling="${esc(castleObj.id)}:${esc(selectedKey)}" ${canBuild ? '' : 'disabled'}>
                Построить
              </button>
            `
          : `
              <div class="castle-insp-stats tabular">
                <div class="castle-stat-line"><span>В наличии:</span><strong class="${stock > 0 ? 'emerald' : 'muted'}">${stock} ед.</strong></div>
                ${!hasRoom ? '<div class="castle-stat-line"><span class="crimson">В отряде нет свободных ячеек!</span></div>' : ''}
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-sm btn-emerald" style="flex:1;" data-hire-castle-unit="${esc(castleObj.id)}:${esc(selectedKey)}:1" ${canHireOne ? '' : 'disabled'}>Нанять +1 (${unitCost}з)</button>
                <button type="button" class="btn-sm" data-hire-castle-unit="${esc(castleObj.id)}:${esc(selectedKey)}:max" ${canHireOne ? '' : 'disabled'}>Всё</button>
              </div>
              ${
                upInfo?.nextLevel && upInfo?.cost
                  ? `
                      <div class="divider" style="margin:2px 0;"></div>
                      <div class="castle-insp-cost">
                        <span class="muted" style="font-size:10.5px;">Улучшить до ур. ${upInfo.nextLevel} (прирост → +${upInfo.nextGrowth}/нед., сразу +${upInfo.delta} ед.):</span>
                        ${renderResCostPills(upInfo.cost, exp)}
                      </div>
                      <button type="button" class="btn-sm btn-primary" data-upgrade-dwelling="${esc(castleObj.id)}:${esc(selectedKey)}" ${canUp ? '' : 'disabled'}>
                        Улучшить здание (ур. ${upInfo.nextLevel})
                      </button>
                    `
                  : '<div class="muted" style="font-size:11px;text-align:center;">Здание на макс. уровне</div>'
              }
            `
      }
    </div>
  `;
}

function renderCastleListGridHtml(exp, activeSquad, castleObj) {
  const maxSupport = Math.max(activeSquad.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - activeSquad.heroes.length));
  const th = getTownHallInfo(castleObj);
  const canTh = Boolean(th.next && checkResourceCost(exp, th.next.upgradeCost).ok);
  const mg = getMageGuildInfo(castleObj);
  const canMg = Boolean(mg.next && checkResourceCost(exp, mg.next.upgradeCost).ok);
  const inf = getInfirmaryInfo(castleObj);
  const canInf = Boolean(inf.next && checkResourceCost(exp, inf.next.upgradeCost).ok);
  const fallenCount = Array.isArray(exp.fallenHeroes) ? exp.fallenHeroes.length : 0;
  const castleDwellings = castleObj.dwellings || {};
  const orderedIds = getCastleUnitIds(castleObj.faction).filter((id) => castleDwellings[id]);

  return `
    <div class="castle-list-grid">
      <div class="castle-building-card special">
        <div class="castle-card-top">
          <strong class="gold">${esc(th.current.name)}</strong>
          <span class="castle-lv-badge tabular">Ур. ${th.current.level}/${th.maxLevel}</span>
        </div>
        <div class="muted tabular" style="font-size:11px;">Доход замка: <strong class="gold">+${th.current.goldIncome} зол./день</strong></div>
        ${th.next ? renderResCostPills(th.next.upgradeCost, exp) : '<span class="emerald" style="font-size:11px;">Капитолий построен</span>'}
        ${th.next ? `<button type="button" class="btn-xs btn-primary" data-upgrade-town-hall="${esc(castleObj.id)}" ${canTh ? '' : 'disabled'}>→ ${esc(th.next.name)} (+${th.next.goldIncome}з)</button>` : ''}
      </div>

      ${(() => {
        const fort = getCastleFortificationSpec(castleObj.level || 1);
        const fortCost = Math.max(10, Math.round(Number(castleObj.upgradeCost || 120)));
        const canFort = (exp.localGold || 0) >= fortCost;
        return `
          <div class="castle-building-card special">
            <div class="castle-card-top">
              <strong class="gold">Укрепления замка</strong>
              <span class="castle-lv-badge tabular">Ур. ${fort.level}</span>
            </div>
            <div class="muted tabular" style="font-size:10.5px;">
              ${esc(fort.name)}${fort.hasWall ? ` · Стена ${fort.wallHp} HP, ворота ${fort.gateHp} HP` : ''}${fort.towerCount > 0 ? ` · Вышек: ${fort.towerCount} (${fort.towerDamage} ур.)` : ''}${fort.hasMoat ? ` · Ров: ${fort.moatDamage} ур.` : ''}
            </div>
            <div class="muted" style="font-size:10px;">Далее: ${esc(fort.nextUnlock)} (без прироста дохода)</div>
            <button type="button" class="btn-xs btn-primary" data-upgrade-castle="${esc(castleObj.id)}" ${canFort ? '' : 'disabled'}>Укрепить (${fortCost} зол.)</button>
          </div>
        `;
      })()}

      <div class="castle-building-card special">
        <div class="castle-card-top">
          <strong class="sapphire">${mg.current.level > 0 ? esc(mg.current.name) : 'Гильдия магов'}</strong>
          <span class="castle-lv-badge tabular">Ур. ${mg.current.level}/${mg.maxLevel}</span>
        </div>
        <div class="muted tabular" style="font-size:11px;">Реген MP в замке: <strong class="sapphire">+${mg.current.mpRegen} MP/ход</strong></div>
        ${mg.next ? renderResCostPills(mg.next.upgradeCost, exp) : '<span class="emerald" style="font-size:11px;">Макс. уровень</span>'}
        ${mg.next ? `<button type="button" class="btn-xs btn-primary" data-upgrade-mage-guild="${esc(castleObj.id)}" ${canMg ? '' : 'disabled'}>${mg.current.level > 0 ? `Ур. ${mg.next.level}` : 'Построить'} (+${mg.next.mpRegen} MP)</button>` : ''}
      </div>

      <div class="castle-building-card special">
        <div class="castle-card-top">
          <strong class="emerald">${inf.current.level > 0 ? esc(inf.current.name) : 'Лазарет'}</strong>
          <span class="castle-lv-badge tabular">Ур. ${inf.current.level}/${inf.maxLevel}</span>
        </div>
        <div class="muted tabular" style="font-size:11px;">Реген HP в замке: <strong class="emerald">+${inf.current.hpRegen} HP/ход</strong> · В ожидании: ${fallenCount}</div>
        ${inf.next ? renderResCostPills(inf.next.upgradeCost, exp) : '<span class="emerald" style="font-size:11px;">Макс. уровень</span>'}
        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          ${inf.next ? `<button type="button" class="btn-xs btn-primary" data-upgrade-infirmary="${esc(castleObj.id)}" ${canInf ? '' : 'disabled'}>${inf.current.level > 0 ? `Ур. ${inf.next.level}` : 'Построить'} (+${inf.next.hpRegen} HP)</button>` : ''}
          <button type="button" class="btn-xs" data-castle-spot="infirmary" data-castle-tab="town">Открыть</button>
        </div>
      </div>

      ${orderedIds
        .map((uid) => {
          const d = castleDwellings[uid];
          const tpl = getCreatureTemplate(uid) || SUPPORT_UNIT_TYPES.banner_guard;
          const rank = tpl.rank || d.tier || 1;
          const stock = Math.max(0, d.stock || 0);
          const unitCost = Math.max(15, Number(d.unitCost || tpl.cost || 60));
          const hasExisting = activeSquad.supportUnits.some((u) => u.typeId === uid);
          const hasRoom = hasExisting || activeSquad.supportUnits.length < maxSupport;
          const canBuild = !d.built && checkResourceCost(exp, d.buildCost).ok;
          const upInfo = d.built ? getDwellingUpgradeInfo(d) : null;
          const canUp = Boolean(upInfo?.nextLevel && upInfo?.cost && checkResourceCost(exp, upInfo.cost).ok);
          const canHireOne = Boolean(d.built && stock > 0 && hasRoom && (exp.localGold || 0) >= unitCost);
          return `
            <div class="castle-building-card ${d.built ? 'built' : 'locked'}">
              <div class="homm3-dwelling-top">
                <div class="homm3-dwelling-art" style="width:44px;height:48px;border-color:${esc(tpl.color || '#c89a44')}88;">
                  <canvas width="44" height="48" data-castle-unit-canvas="${esc(uid)}"></canvas>
                  <span class="homm3-dwelling-tier tabular">Р${rank}</span>
                </div>
                <div style="flex:1;min-width:0;">
                  <div class="castle-card-top">
                    <strong style="color:${esc(tpl.color || '#f2ca6b')};font-size:12px;">${esc(d.name)}</strong>
                    <span class="castle-lv-badge tabular">${d.built ? `ур.${d.level || 1}` : '—'}</span>
                  </div>
                  <div class="muted tabular" style="font-size:10.5px;">${esc(tpl.name)} · +${d.weeklyGrowth}/нед. · ${unitCost}з</div>
                </div>
              </div>
              ${
                !d.built
                  ? `
                      ${renderResCostPills(d.buildCost, exp)}
                      <button type="button" class="btn-xs btn-primary" data-build-dwelling="${esc(castleObj.id)}:${esc(uid)}" ${canBuild ? '' : 'disabled'}>Построить</button>
                    `
                  : `
                      <div class="castle-card-actions">
                        <span class="tabular ${stock > 0 ? 'emerald' : 'muted'}" style="font-size:11px;font-weight:700;">Есть: ${stock}</span>
                        <div style="display:flex;gap:4px;">
                          <button type="button" class="btn-xs btn-emerald" data-hire-castle-unit="${esc(castleObj.id)}:${esc(uid)}:1" ${canHireOne ? '' : 'disabled'}>+1</button>
                          <button type="button" class="btn-xs" data-hire-castle-unit="${esc(castleObj.id)}:${esc(uid)}:max" ${canHireOne ? '' : 'disabled'}>Всё</button>
                        </div>
                      </div>
                      ${
                        upInfo?.nextLevel && upInfo?.cost
                          ? `
                              ${renderResCostPills(upInfo.cost, exp)}
                              <button type="button" class="btn-xs btn-primary" data-upgrade-dwelling="${esc(castleObj.id)}:${esc(uid)}" ${canUp ? '' : 'disabled'}>Ур. ${upInfo.nextLevel} (+${upInfo.nextGrowth}/нед.)</button>
                            `
                          : '<span class="muted" style="font-size:10px;">Макс. уровень</span>'
                      }
                    `
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderCastleArmySlotHtml(castleObj, row, idx, slot, selectedSlot) {
  const isSel = selectedSlot && selectedSlot.row === row && selectedSlot.idx === idx;
  const attr = `data-castle-slot="${esc(castleObj.id)}:${row}:${idx}"`;
  if (!slot) {
    return `
      <button type="button" class="homm3-castle-slot empty ${isSel ? 'selected' : ''}" ${attr} title="Свободная ячейка (${idx + 1}) — перетащите сюда героя или отряд">
        <span class="muted" style="font-size:11px;opacity:0.5;">—</span>
      </button>
    `;
  }
  if (slot.kind === 'hero') {
    const h = row === 'garrison' ? slot.hero : slot.data;
    if (!h) {
      return `<button type="button" class="homm3-castle-slot empty" ${attr}><span class="muted">—</span></button>`;
    }
    return `
      <button type="button" class="homm3-castle-slot hero ${isSel ? 'selected' : ''}" ${attr} draggable="true" title="${esc(h.name)} (ур. ${h.level}) — перетащите или нажмите для переноса/обмена">
        <canvas width="34" height="38" data-castle-hero-canvas="${esc(h.id)}"></canvas>
        <span class="homm3-castle-slot-name">${esc(h.name)}</span>
        <span class="homm3-castle-slot-badge gold">ур.${h.level}</span>
      </button>
    `;
  }
  const su = row === 'garrison' ? slot.unit : slot.data;
  if (!su) {
    return `<button type="button" class="homm3-castle-slot empty" ${attr}><span class="muted">—</span></button>`;
  }
  const tpl = getCreatureTemplate(su.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
  return `
    <button type="button" class="homm3-castle-slot support ${isSel ? 'selected' : ''}" ${attr} draggable="true" title="${esc(tpl.name)} ×${su.count} — перетащите или нажмите для переноса/слияния">
      <canvas width="34" height="38" data-castle-support-canvas="${esc(su.typeId)}"></canvas>
      <span class="homm3-castle-slot-name">${esc(tpl.name)}</span>
      <span class="homm3-castle-slot-badge emerald">×${su.count}</span>
    </button>
  `;
}

function renderExchangeArmySlotHtml(side, idx, slot, selectedSlot) {
  const isSel = selectedSlot && selectedSlot.side === side && selectedSlot.idx === idx;
  const attr = `data-exchange-slot="${side}:${idx}"`;
  if (!slot) {
    return `
      <button type="button" class="homm3-castle-slot empty ${isSel ? 'selected' : ''}" ${attr} title="Свободная ячейка (${idx + 1})">
        <span class="muted" style="font-size:11px;opacity:0.5;">—</span>
      </button>
    `;
  }
  if (slot.kind === 'hero') {
    const h = slot.data;
    if (!h) {
      return `<button type="button" class="homm3-castle-slot empty" ${attr}><span class="muted">—</span></button>`;
    }
    return `
      <button type="button" class="homm3-castle-slot hero ${isSel ? 'selected' : ''}" ${attr} title="${esc(h.name)} (ур. ${h.level}) — нажмите для обмена/переноса">
        <canvas width="34" height="38" data-exchange-hero-canvas="${esc(h.id)}"></canvas>
        <span class="homm3-castle-slot-name">${esc(h.name)}</span>
        <span class="homm3-castle-slot-badge gold">ур.${h.level}</span>
      </button>
    `;
  }
  const su = slot.data;
  if (!su) {
    return `<button type="button" class="homm3-castle-slot empty" ${attr}><span class="muted">—</span></button>`;
  }
  const tpl = getCreatureTemplate(su.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
  return `
    <button type="button" class="homm3-castle-slot support ${isSel ? 'selected' : ''}" ${attr} title="${esc(tpl.name)} ×${su.count} — нажмите для переноса/слияния/обмена">
      <canvas width="34" height="38" data-exchange-support-canvas="${esc(su.typeId)}"></canvas>
      <span class="homm3-castle-slot-name">${esc(tpl.name)}</span>
      <span class="homm3-castle-slot-badge emerald">×${su.count}</span>
    </button>
  `;
}

function renderSquadExchangeModalHtml(exp, exchangeModal) {
  if (!exchangeModal) return '';
  const leftSq = (exp.squads || []).find((s) => s.id === exchangeModal.leftSquadId);
  const rightSq = (exp.squads || []).find((s) => s.id === exchangeModal.rightSquadId);
  if (!leftSq || !rightSq || leftSq.id === rightSq.id) return '';

  const sel = exchangeModal.selectedSlot || null;
  const leftSlots = getSquadSlots(leftSq);
  const rightSlots = getSquadSlots(rightSq);
  const leftUsed = (leftSq.heroes?.length || 0) + (leftSq.supportUnits?.length || 0);
  const rightUsed = (rightSq.heroes?.length || 0) + (rightSq.supportUnits?.length || 0);
  const leftHero = leftSq.heroes?.[0] || null;
  const rightHero = rightSq.heroes?.[0] || null;

  const canSwapAll =
    ((leftSq.supportUnits?.length || 0) > 0 || (rightSq.supportUnits?.length || 0) > 0) &&
    (leftSq.heroes?.length || 0) + (rightSq.supportUnits?.length || 0) <= MAX_EXPEDITION_UNITS &&
    (rightSq.heroes?.length || 0) + (leftSq.supportUnits?.length || 0) <= MAX_EXPEDITION_UNITS;

  const mergedTypes = new Set([
    ...(leftSq.supportUnits || []).map((u) => u.typeId),
    ...(rightSq.supportUnits || []).map((u) => u.typeId),
  ]);
  const canMerge =
    (leftSq.heroes?.length || 0) + (rightSq.heroes?.length || 0) + mergedTypes.size <= MAX_EXPEDITION_UNITS;

  return `
    <div class="modal-backdrop homm3-castle-overlay" data-action="close-exchange-bg">
      <div class="homm3-castle-modal homm-map-frame" role="dialog" aria-modal="true" aria-label="Обмен между отрядами" style="max-width:780px;height:auto;max-height:92vh;">
        <span class="homm-rivet tl" aria-hidden="true"></span>
        <span class="homm-rivet tr" aria-hidden="true"></span>
        <span class="homm-rivet bl" aria-hidden="true"></span>
        <span class="homm-rivet br" aria-hidden="true"></span>

        <div class="homm3-castle-header">
          <div class="homm3-castle-title-wrap">
            <div>
              <h2 style="margin:0;font-size:18px;color:#dfb350;">Обмен между отрядами</h2>
              <div class="muted" style="font-size:11.5px;">Нажмите ячейку, затем целевую ячейку — чтобы перенести, объединить или обменять героя/существ</div>
            </div>
          </div>
          <button type="button" class="btn-sm" data-action="close-exchange" title="Закрыть обмен (Esc)">✕ Готово</button>
        </div>

        <div class="castle-army-transfer-bar" style="border-top:none;padding:16px 18px;gap:14px;">
          <div class="castle-army-row" style="flex-direction:column;align-items:stretch;gap:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;">
                ${leftHero ? `<canvas width="40" height="44" data-exchange-hero-canvas="${esc(leftHero.id)}" style="border:1px solid rgba(223,179,80,0.45);border-radius:4px;background:#141a1d;"></canvas>` : ''}
                <div>
                  <strong class="gold" style="font-size:14px;">${esc(leftSq.name)}</strong>
                  <div class="muted tabular" style="font-size:11px;">Героев: ${leftSq.heroes.length} · Ячеек: ${leftUsed}/${MAX_EXPEDITION_UNITS} · ОД ${Number(leftSq.movePoints.toFixed(1))}/${leftSq.maxMovePoints}</div>
                </div>
              </div>
              <button type="button" class="btn-xs ${exp.activeSquadId === leftSq.id ? 'btn-primary' : ''}" data-exchange-select-active="${esc(leftSq.id)}" ${exp.activeSquadId === leftSq.id ? 'disabled' : ''}>
                ${exp.activeSquadId === leftSq.id ? 'Активный' : 'Выбрать'}
              </button>
            </div>
            <div class="homm3-castle-army-slots">
              ${leftSlots.map((slot, idx) => renderExchangeArmySlotHtml('left', idx, slot, sel)).join('')}
            </div>
          </div>

          <div class="castle-transfer-toolbar" style="justify-content:center;flex-wrap:wrap;gap:8px;padding:6px 0;">
            <button type="button" class="btn-sm" data-action="exchange-swap-creatures" ${canSwapAll ? '' : 'disabled'} title="Поменять местами все стеки существ">
              ⇅ Поменять существ
            </button>
            <button type="button" class="btn-sm" data-action="exchange-move-all" data-dir="left_to_right" ${(leftSq.supportUnits?.length || 0) > 0 ? '' : 'disabled'} title="Передать существ в нижний отряд">
              ↓ Все вниз
            </button>
            <button type="button" class="btn-sm" data-action="exchange-move-all" data-dir="right_to_left" ${(rightSq.supportUnits?.length || 0) > 0 ? '' : 'disabled'} title="Передать существ в верхний отряд">
              ↑ Все вверх
            </button>
            <button type="button" class="btn-sm btn-emerald" data-action="exchange-merge" ${canMerge ? '' : 'disabled'} title="Объединить оба отряда в один">
              Объединить в 1 отряд
            </button>
          </div>

          <div class="castle-army-row" style="flex-direction:column;align-items:stretch;gap:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;">
                ${rightHero ? `<canvas width="40" height="44" data-exchange-hero-canvas="${esc(rightHero.id)}" style="border:1px solid rgba(91,147,214,0.5);border-radius:4px;background:#141a1d;"></canvas>` : ''}
                <div>
                  <strong class="sapphire" style="font-size:14px;">${esc(rightSq.name)}</strong>
                  <div class="muted tabular" style="font-size:11px;">Героев: ${rightSq.heroes.length} · Ячеек: ${rightUsed}/${MAX_EXPEDITION_UNITS} · ОД ${Number(rightSq.movePoints.toFixed(1))}/${rightSq.maxMovePoints}</div>
                </div>
              </div>
              <button type="button" class="btn-xs ${exp.activeSquadId === rightSq.id ? 'btn-primary' : ''}" data-exchange-select-active="${esc(rightSq.id)}" ${exp.activeSquadId === rightSq.id ? 'disabled' : ''}>
                ${exp.activeSquadId === rightSq.id ? 'Активный' : 'Выбрать'}
              </button>
            </div>
            <div class="homm3-castle-army-slots">
              ${rightSlots.map((slot, idx) => renderExchangeArmySlotHtml('right', idx, slot, sel)).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCastleMenuModalHtml(exp, activeSquad, castleObj, app) {
  if (!castleObj || !castleObj.captured || !activeSquad) return '';
  ensureCastleState(castleObj, exp);
  const tab = app.castleViewTab === 'list' ? 'list' : 'town';
  const selectedKey = app.castleSelectedBuilding || 'town_hall';
  const selectedSlot = app.castleSelectedSlot || null;
  const th = getTownHallInfo(castleObj);
  const mg = getMageGuildInfo(castleObj);
  const inf = getInfirmaryInfo(castleObj);
  const castleDwellings = castleObj.dwellings || {};
  const orderedIds = getCastleUnitIds(castleObj.faction).filter((id) => castleDwellings[id]);
  const isUndeadCastle = castleObj.faction === 'undead';
  const isElementalCastle = castleObj.faction === 'elemental';
  const crestFill = isUndeadCastle ? '#6ad9cf' : isElementalCastle ? '#57d4ff' : '#dfb350';
  const crestStroke = isUndeadCastle ? '#1b4f4d' : isElementalCastle ? '#195078' : '#614213';
  const factionLabel =
    castleObj.factionName ||
    (isUndeadCastle ? 'Некрополис' : isElementalCastle ? 'Цитадель стихий' : 'Замок людей');

  let totalStock = 0;
  let builtCount = 0;
  for (const uid of orderedIds) {
    const d = castleDwellings[uid];
    if (d?.built) {
      builtCount += 1;
      totalStock += Math.max(0, d.stock || 0);
    }
  }

  const garrisonSlots = getCastleGarrisonSlots(castleObj);
  const visitingSlots = getSquadSlots(activeSquad);
  const garrisonCount = (castleObj.garrisonHero ? 1 : 0) + (castleObj.garrisonSupports?.length || 0);
  const visitingCount = (activeSquad.heroes?.length || 0) + (activeSquad.supportUnits?.length || 0);
  const hasAnyGarrisonHero = Boolean(castleObj.garrisonHero) || (activeSquad.heroes?.length || 0) > 1;
  const hasVisitingCreatures = (activeSquad.supportUnits?.length || 0) > 0;
  const hasGarrisonCreatures = (castleObj.garrisonSupports?.length || 0) > 0;

  return `
    <div class="modal-backdrop homm3-castle-overlay" data-action="close-castle-bg">
      <div class="homm3-castle-modal homm-map-frame" role="dialog" aria-modal="true" aria-label="Меню замка">
        <span class="homm-rivet tl" aria-hidden="true"></span>
        <span class="homm-rivet tr" aria-hidden="true"></span>
        <span class="homm-rivet bl" aria-hidden="true"></span>
        <span class="homm-rivet br" aria-hidden="true"></span>

        <div class="homm3-castle-header">
          <div class="homm3-castle-title-wrap">
            <svg class="homm3-castle-crest" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 21V9h3V5h3v3h6V5h3v4h3v12h-7v-5h-4v5H3z" fill="${crestFill}" stroke="${crestStroke}" stroke-width="1.3"/>
              <path d="M10 10h4v3h-4z" fill="#182022"/>
            </svg>
            <div>
              <h2 style="margin:0;font-size:18px;color:${crestFill};">${esc(castleObj.label)} <span class="muted" style="font-size:11px;font-weight:400;">· ${esc(factionLabel)}</span></h2>
              <div class="muted tabular" style="font-size:11px;">
                ${esc(th.current.name)} (+${th.current.goldIncome}з/день) · Гильдия магов ур.${mg.current.level} (+${mg.current.mpRegen} MP) · Лазарет ур.${inf.current.level} (+${inf.current.hpRegen} HP) · Жилищ: ${builtCount}/${orderedIds.length} · Найм: ${totalStock}
              </div>
            </div>
          </div>

          <div class="castle-tabs-wrap">
            <div class="castle-tabs" role="tablist">
              <button type="button" class="castle-tab-btn ${tab === 'town' ? 'active' : ''}" data-castle-tab="town">Город</button>
              <button type="button" class="castle-tab-btn ${tab === 'list' ? 'active' : ''}" data-castle-tab="list">Все здания</button>
            </div>
            <button type="button" class="btn-sm" data-action="close-castle" title="Вернуться на карту (Esc)">✕ На карту</button>
          </div>
        </div>

        <div class="homm3-castle-main">
          ${
            tab === 'town'
              ? `
                  <div class="castle-town-split">
                    <div class="castle-scene-wrap">
                      <canvas id="castle-scene-canvas" width="${CASTLE_SCENE_W}" height="${CASTLE_SCENE_H}"></canvas>
                      ${getCastleBuildingSpots(castleObj.faction).map((sp) => {
                        const st = getCastleBuildingStatus(castleObj, sp.key);
                        const isSel = selectedKey === sp.key;
                        const left = ((sp.x - sp.w / 2) * 100).toFixed(2);
                        const top = ((sp.y - sp.h / 2) * 100).toFixed(2);
                        const width = (sp.w * 100).toFixed(2);
                        const height = (sp.h * 100).toFixed(2);
                        const edgeCls = sp.x <= 0.16 ? 'edge-left' : sp.x >= 0.84 ? 'edge-right' : '';
                        return `
                          <button
                            type="button"
                            class="castle-hotspot ${st.built ? 'built' : 'unbuilt'} ${isSel ? 'selected' : ''} ${edgeCls}"
                            style="left:${left}%;top:${top}%;width:${width}%;height:${height}%;"
                            data-castle-spot="${esc(sp.key)}"
                            title="${esc(sp.label)} (${st.built ? `ур. ${st.level}` : 'не построено'})"
                          >
                            <span class="castle-spot-plate">
                              <span class="castle-spot-label">${esc(sp.label)}</span>
                              ${st.stock > 0 ? `<span class="castle-spot-stock tabular">+${st.stock}</span>` : ''}
                              <span class="castle-spot-lv tabular">${st.built ? `у${st.level}` : '+'}</span>
                            </span>
                          </button>
                        `;
                      }).join('')}
                    </div>
                    <aside class="castle-inspector">
                      ${renderCastleBuildingInspectorHtml(exp, activeSquad, castleObj, selectedKey)}
                    </aside>
                  </div>
                `
              : `<div class="castle-list-scroll">${renderCastleListGridHtml(exp, activeSquad, castleObj)}</div>`
          }
        </div>

        <div class="castle-army-transfer-bar">
          <div class="castle-army-row">
            <div class="castle-army-row-label">
              <strong class="sapphire">Гарнизон</strong>
              <span class="muted tabular">${garrisonCount}/${MAX_EXPEDITION_UNITS}</span>
            </div>
            <div class="homm3-castle-army-slots">
              ${garrisonSlots.map((slot, idx) => renderCastleArmySlotHtml(castleObj, 'garrison', idx, slot, selectedSlot)).join('')}
            </div>
          </div>

          <div class="castle-transfer-toolbar">
            <span class="muted" style="font-size:11px;">
              ${selectedSlot ? 'Выберите целевую ячейку для переноса / обмена / слияния' : 'Перетащите мышкой (drag & drop) или кликните по слоту — пустые ячейки в отряде сохраняются'}
            </span>
            <div class="castle-transfer-btns">
              <button type="button" class="btn-xs btn-primary" data-upgrade-castle="${esc(castleObj.id)}" ${(exp.localGold || 0) >= Math.max(10, Math.round(Number(castleObj.upgradeCost || 120))) ? '' : 'disabled'} title="${esc(getCastleFortificationSpec((castleObj.level || 1) + 1).name)}">Укрепл. ур.${castleObj.level || 1}→${(castleObj.level || 1) + 1} (${Math.max(10, Math.round(Number(castleObj.upgradeCost || 120)))}з)</button>
              <button type="button" class="btn-xs" data-castle-swap-heroes="${esc(castleObj.id)}" ${hasAnyGarrisonHero ? '' : 'disabled'}>Поменять героев</button>
              <button type="button" class="btn-xs btn-primary" data-castle-store-all="${esc(castleObj.id)}" ${hasVisitingCreatures ? '' : 'disabled'}>Оставить войска</button>
              <button type="button" class="btn-xs btn-emerald" data-castle-take-all="${esc(castleObj.id)}" ${hasGarrisonCreatures ? '' : 'disabled'}>Забрать всё</button>
              <button type="button" class="btn-xs" data-action="close-castle">Закрыть</button>
            </div>
          </div>

          <div class="castle-army-row">
            <div class="castle-army-row-label">
              <strong class="gold">${esc(activeSquad.name)}</strong>
              <span class="muted tabular">${visitingCount}/${MAX_EXPEDITION_UNITS}</span>
            </div>
            <div class="homm3-castle-army-slots">
              ${visitingSlots.map((slot, idx) => renderCastleArmySlotHtml(castleObj, 'visiting', idx, slot, selectedSlot)).join('')}
            </div>
          </div>
        </div>

        <div class="castle-res-strip-7 tabular">
          ${EXPEDITION_RESOURCE_KEYS.map((key) => {
            const meta = RESOURCE_META[key];
            const val = getExpeditionResourceValue(exp, key);
            return `<div class="castle-res-chip" title="${esc(meta.name)}">${resIconSvg(key, 13)}<span class="muted">${esc(meta.short)}</span><strong style="color:${meta.color};">${val}</strong></div>`;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderChestModalHtml(exp, activeSquad, app) {
  const modal = app.chestModal;
  if (!modal || !Array.isArray(modal.options) || modal.options.length < 2) return '';
  const heroes = activeSquad?.heroes || [];
  const heroCount = Math.max(1, heroes.length);

  const renderOptCard = (opt, idx) => {
    let artHtml = '';
    let title = '';
    let desc = '';
    let accent = '#f2ca6b';

    if (opt.kind === 'gold') {
      accent = '#f2ca6b';
      artHtml = resIconSvg('gold', 42);
      title = `+${opt.amount} золота`;
      desc = 'Золото экспедиции для постройки зданий, улучшений и найма существ.';
    } else if (opt.kind === 'resources') {
      accent = '#b794f6';
      const resChips = EXPEDITION_RESOURCE_KEYS
        .filter((k) => Number(opt.resources?.[k] || 0) > 0)
        .map((k) => {
          const meta = RESOURCE_META[k];
          return `<span class="chest-res-pill tabular">${resIconSvg(k, 16)}<strong>+${opt.resources[k]}</strong> <span class="muted">${esc(meta.short)}</span></span>`;
        })
        .join('');
      artHtml = `<div class="chest-res-bundle">${resChips}</div>`;
      title = 'Ценные ресурсы';
      desc = 'Пополнят казну вылазки для строительства и улучшений в замке.';
    } else if (opt.kind === 'creatures') {
      const tpl = getCreatureTemplate(opt.unitTypeId) || SUPPORT_UNIT_TYPES.militia;
      accent = tpl.color || '#6ee39b';
      artHtml = `<canvas width="64" height="68" data-chest-unit-canvas="${esc(opt.unitTypeId)}"></canvas>`;
      title = `${tpl.name} ×${opt.count}`;
      desc = 'Готовы бесплатно присоединиться к вашему отряду.';
    } else {
      accent = '#79c2ff';
      const share = Math.floor(Number(opt.amount || 90) / heroCount);
      artHtml = `<svg width="42" height="42" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 7.1-1.01L12 2z" fill="#79c2ff" stroke="#204b73" stroke-width="1.4"/></svg>`;
      title = `+${opt.amount} опыта`;
      desc = heroCount > 1
        ? `Фиксированный опыт (1→2 ур.) разделится поровну между героями (~+${share} каждому).`
        : 'Фиксированный опыт, достаточный для перехода с 1-го на 2-й уровень.';
    }

    return `
      <button type="button" class="chest-option-card" style="--chest-accent:${esc(accent)};" data-chest-choice="${idx}">
        <div class="chest-option-art">${artHtml}</div>
        <strong class="chest-option-title" style="color:${esc(accent)};">${esc(title)}</strong>
        <span class="chest-option-desc muted">${esc(desc)}</span>
        <span class="chest-option-cta">Выбрать</span>
      </button>
    `;
  };

  return `
    <div class="modal-backdrop homm3-castle-overlay">
      <div class="chest-modal homm-map-frame" role="dialog" aria-modal="true" aria-label="Выбор награды в сундуке">
        <span class="homm-rivet tl" aria-hidden="true"></span>
        <span class="homm-rivet tr" aria-hidden="true"></span>
        <span class="homm-rivet bl" aria-hidden="true"></span>
        <span class="homm-rivet br" aria-hidden="true"></span>
        <div class="chest-modal-head">
          <h3 class="gold" style="margin:0;">${esc(modal.label || 'Сундук с сокровищами')}</h3>
          <div class="muted" style="font-size:12px;">Выберите одну из двух наград:</div>
        </div>
        <div class="chest-options-grid">
          ${modal.options.slice(0, 2).map((opt, idx) => renderOptCard(opt, idx)).join('')}
        </div>
      </div>
    </div>
  `;
}

export function renderMapView(container, app, actions) {
  const exp = app.expedition;
  const capturedCastles = getCapturedCastles(exp);
  const rawActiveSquad = getActiveSquad(exp);
  const activeSquad = rawActiveSquad || {
    id: null,
    name: 'Нет отряда',
    x: capturedCastles[0]?.x ?? exp.heroPos?.x ?? 0,
    y: capturedCastles[0]?.y ?? exp.heroPos?.y ?? 0,
    movePoints: 0,
    maxMovePoints: 0,
    heroes: [],
    supportUnits: [],
    queuedPath: null,
  };
  const date = getCalendarDate(exp.turn);
  const currentTile = exp.tiles[activeSquad.y]?.[activeSquad.x] || null;
  const currentObj = currentTile?.object || null;
  const capturedMines = getCapturedMines(exp);
  const garrisonedList = getGarrisonedHeroes(exp);
  const maxSupport = Math.max(activeSquad.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - activeSquad.heroes.length));
  const modalSquad = app.squadModalSquadId
    ? (exp.squads || []).find((s) => s.id === app.squadModalSquadId) || null
    : null;
  const hasQueuedPath = Boolean(activeSquad.queuedPath && activeSquad.queuedPath.length > 0);
  const sizeBadge = exp.sizeLabel || `${exp.cols}×${exp.rows}`;

  let contextualHtml = '';
  if (currentObj && currentObj.type === OBJECT_TYPES.DWELLING) {
    const cost = Math.max(20, Math.round((currentObj.unitCost || 65) * 0.85));
    const hasExistingStack = activeSquad.supportUnits.some((u) => u.typeId === currentObj.unitTypeId);
    const hasRoom = hasExistingStack || activeSquad.supportUnits.length < maxSupport;
    const canHire = (currentObj.stock || 0) > 0 && exp.localGold >= cost && hasRoom;
    contextualHtml = `
      <div class="action-card">
        <div class="gold" style="font-weight:700;">${esc(currentObj.label)}</div>
        <div class="soft" style="font-size:12px;">
          Доступно: <strong>${currentObj.stock || 0} ед.</strong> «${esc(currentObj.unitName)}» (прирост +${currentObj.weeklyGrowth || 2}/нед., скидка 15%).
        </div>
        <button type="button" class="btn-sm btn-emerald" data-hire-dwelling="${esc(currentObj.id)}" ${canHire ? '' : 'disabled'}>
          Нанять 1 ед. (${cost} зол. карты)
        </button>
      </div>
    `;
  } else if (currentObj && currentObj.type === OBJECT_TYPES.CASTLE && currentObj.captured) {
    const canUp = exp.localGold >= currentObj.upgradeCost;
    const gHero = currentObj.garrisonHero;
    let garrisonHtml = '';

    if (gHero) {
      const incomeBonus = 22 + gHero.level * 8;
      const spec = gHero.perks?.creatureSpec || { rank: 0, unitTypeId: 'banner_guard' };
      const specTpl = getCreatureTemplate(spec.unitTypeId) || SUPPORT_UNIT_TYPES.banner_guard;
      const discountPct = Math.min(0.45, 0.25 + (spec.rank || 0) * 0.05);
      const specCost = Math.max(20, Math.round(specTpl.cost * (1 - discountPct)));
      const canHireSpec = activeSquad.supportUnits.length < maxSupport && exp.localGold >= specCost;
      garrisonHtml = `
        <div class="divider" style="margin:4px 0;"></div>
        <div class="sapphire" style="font-size:12px;font-weight:700;">
          Гарнизон: ${esc(gHero.name)} (ур. ${gHero.level})
        </div>
        <div class="muted tabular" style="font-size:11.5px;">
          +${incomeBonus} зол./ход · +${Math.round((0.06 + Math.min(0.12, (gHero.level - 1) * 0.015)) * 100)}% ЗАЩ отряду
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-sm btn-emerald" data-hire-castle-spec="${esc(specTpl.id)}:${discountPct}:${spec.rank || 0}" ${canHireSpec ? '' : 'disabled'}>
            ${esc(specTpl.name)} (${specCost} зол.)
          </button>
          <button type="button" class="btn-sm" data-retrieve-garrison="${esc(currentObj.id)}">
            Забрать героя
          </button>
        </div>
      `;
    } else {
      const canAssign = activeSquad.heroes.length > 1;
      const selectedId =
        activeSquad.heroes.find((h) => h.id === app.garrisonPickHeroId)?.id || activeSquad.heroes[0]?.id || '';
      garrisonHtml = `
        <div class="divider" style="margin:4px 0;"></div>
        <div class="muted" style="font-size:11.5px;">
          ${canAssign ? 'Оставьте героя для дохода, защиты отряда и скидки на профильный найм:' : 'В отряде должен остаться минимум 1 герой.'}
        </div>
        <div class="map-garrison-row">
          <select class="perk-select" id="garrison-hero-select" ${canAssign ? '' : 'disabled'}>
            ${activeSquad.heroes
              .map(
                (h) =>
                  `<option value="${esc(h.id)}" ${h.id === selectedId ? 'selected' : ''}>${esc(h.name)} (${esc(ROLES[h.role].name)}, ур.${h.level})</option>`
              )
              .join('')}
          </select>
          <button type="button" class="btn-sm" data-assign-garrison="${esc(currentObj.id)}" ${canAssign ? '' : 'disabled'}>
            Оставить
          </button>
        </div>
      `;
    }

    const castleDwellings = currentObj.dwellings || {};
    const orderedIds = getCastleUnitIds(currentObj.faction).filter((id) => castleDwellings[id]);
    const dwellingsHtml = orderedIds.length > 0
      ? `
        <div class="divider" style="margin:4px 0;"></div>
        <div class="gold" style="font-size:11.5px;font-weight:700;">
          ${esc(currentObj.factionName || 'Замок людей')} — постройки и найм (ранги 1–8)
        </div>
        <div class="castle-build-list">
          ${orderedIds
            .map((uid) => {
              const d = castleDwellings[uid];
              const tpl = getCreatureTemplate(uid);
              const costParts = [];
              if ((d.buildCost?.gold || 0) > 0) costParts.push(`${d.buildCost.gold}з`);
              if ((d.buildCost?.wood || 0) > 0) costParts.push(`${d.buildCost.wood}д`);
              if ((d.buildCost?.metal || 0) > 0) costParts.push(`${d.buildCost.metal}м`);
              if (!d.built) {
                const canBuild =
                  (exp.localGold || 0) >= (d.buildCost?.gold || 0) &&
                  (exp.wood || 0) >= (d.buildCost?.wood || 0) &&
                  (exp.metal || 0) >= (d.buildCost?.metal || 0);
                return `
                  <div class="castle-build-row unbuilt">
                    <div class="castle-build-info">
                      <span class="mono muted">Р${d.tier}</span>
                      <strong>${esc(d.name)}</strong>
                      <span class="muted">(${esc(d.unitName)}, +${d.weeklyGrowth}/нед.)</span>
                    </div>
                    <button type="button" class="btn-xs btn-primary" data-build-dwelling="${esc(currentObj.id)}:${esc(uid)}" ${canBuild ? '' : 'disabled'} title="Построить жилище ранга ${d.tier}">
                      Строить (${costParts.join(' ')})
                    </button>
                  </div>
                `;
              }
              const unitCost = Math.max(15, d.unitCost || tpl?.cost || 35);
              const stock = Math.max(0, d.stock || 0);
              const hasExisting = activeSquad.supportUnits.some((u) => u.typeId === uid);
              const hasRoom = hasExisting || activeSquad.supportUnits.length < maxSupport;
              const canHireOne = stock > 0 && (exp.localGold || 0) >= unitCost && hasRoom;
              return `
                <div class="castle-build-row built">
                  <div class="castle-build-info">
                    <span class="mono gold">Р${d.tier}</span>
                    <strong>${esc(d.unitName)}</strong>
                    <span class="muted tabular">[${stock} · +${d.weeklyGrowth}/нед. · ${unitCost}з]</span>
                  </div>
                  <div class="castle-hire-btns">
                    <button type="button" class="btn-xs btn-emerald" data-hire-castle-unit="${esc(currentObj.id)}:${esc(uid)}:1" ${canHireOne ? '' : 'disabled'} title="Нанять 1 ед. за ${unitCost} зол.">
                      +1
                    </button>
                    <button type="button" class="btn-xs" data-hire-castle-unit="${esc(currentObj.id)}:${esc(uid)}:max" ${canHireOne ? '' : 'disabled'} title="Нанять максимум доступных">
                      Всё
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : '';

    const fort = getCastleFortificationSpec(currentObj.level || 1);
    const fortCost = Math.max(10, Math.round(Number(currentObj.upgradeCost || 120)));
    contextualHtml = `
      <div class="action-card">
        <div class="emerald" style="font-weight:700;">${esc(currentObj.label)} (укрепл. ур. ${currentObj.level})</div>
        <div class="soft" style="font-size:12px;">
          ${esc(fort.name)}${fort.hasWall ? ` · стена ${fort.wallHp} / ворота ${fort.gateHp} HP` : ''}${fort.towerCount > 0 ? ` · вышки: ${fort.towerCount} (${fort.towerDamage} ур.)` : ''}${fort.hasMoat ? ` · ров ${fort.moatDamage} ур.` : ''}.
        </div>
        <div class="muted" style="font-size:11px;">
          Далее: ${esc(fort.nextUnlock)} · Доход даёт только Ратуша.
        </div>
        <button type="button" class="btn-sm btn-emerald" data-open-castle="${esc(currentObj.id)}">
          🏰 Войти в замок (HoMM3)
        </button>
        <button type="button" class="btn-sm btn-primary" data-upgrade-castle="${esc(currentObj.id)}" ${canUp ? '' : 'disabled'}>
          Улучшить укрепления (${fortCost} зол.)
        </button>
        ${garrisonHtml}
      </div>
    `;
  } else if (currentObj && currentObj.type === OBJECT_TYPES.PORTAL && (!exp.goal?.type || exp.goal.type === 'extract')) {
    contextualHtml = `
      <div class="action-card">
        <div class="sapphire" style="font-weight:700;">Портал выхода</div>
        <div class="soft" style="font-size:12px;">
          Сохранит опыт, уровни, перки и всё снаряжение при себе у каждого героя (включая разделённые отряды и гарнизоны).
        </div>
        <button type="button" class="btn-sm btn-emerald" data-action="extract-portal">
          Выйти через портал
        </button>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="map-layout homm-map-frame">
      <span class="homm-rivet tl" aria-hidden="true"></span>
      <span class="homm-rivet tr" aria-hidden="true"></span>
      <span class="homm-rivet bl" aria-hidden="true"></span>
      <span class="homm-rivet br" aria-hidden="true"></span>

      <div class="map-main-col">
        <div class="map-resource-bar">
          <div class="map-res-group">
            ${EXPEDITION_RESOURCE_KEYS.map((key) => {
              const meta = RESOURCE_META[key];
              const val = getExpeditionResourceValue(exp, key);
              const isRare = key !== 'gold' && key !== 'wood' && key !== 'metal';
              return `<div class="map-res-pill ${key === 'gold' ? 'gold-pill' : isRare ? 'rare' : ''}" title="${esc(meta.name)} экспедиции">${resIconSvg(key, 13)}<span class="map-res-label">${esc(meta.short)}</span><strong class="tabular" style="color:${meta.color};">${val}</strong></div>`;
            }).join('')}
            <div class="map-res-pill" title="Захваченные замки / шахты">
              <span class="map-res-dot castle"></span>
              <span class="map-res-label">Замки</span>
              <strong class="tabular soft">${capturedCastles.length}</strong>
              <span class="muted">/</span>
              <span class="map-res-label">Шахты</span>
              <strong class="tabular soft">${capturedMines.length}</strong>
            </div>
          </div>
          <div class="map-res-group">
            <div class="map-res-pill" title="Текущая игровая дата">
              <strong class="tabular gold">Нед. ${date.week} · День ${date.day}</strong>
            </div>
            <div class="map-res-pill" title="Очки хода активного отряда">
              <span class="map-res-label">ОД</span>
              <strong class="tabular emerald">${Number(activeSquad.movePoints.toFixed(1))}/${activeSquad.maxMovePoints}</strong>
            </div>
            ${
              exp.difficulty
                ? `<div class="map-res-pill" title="Сложность вылазки: ${esc(exp.difficultyName || '')} (${Math.round((exp.enemyPowerMult || 1) * 100)}% враги, ${Math.round((exp.goldRewardMult || 1) * 100)}% золото)">
                     <span class="map-res-label">Сл.</span>
                     <strong class="tabular" style="color:${esc(exp.difficultyColor || '#f2ca6b')};">${exp.difficulty}/${EXPEDITION_DIFFICULTY_IDS.length}</strong>
                   </div>`
                : ''
            }
            <div class="map-res-pill size-pill">
              <span class="mono muted">${esc(sizeBadge)}</span>
            </div>
            ${
              exp.hotseat
                ? `<div class="map-res-pill" style="border-color:${exp.hotseatTurn === 'p2' ? 'rgba(217,83,79,0.7)' : 'rgba(91,147,214,0.7)'};">
                     <strong style="color:${exp.hotseatTurn === 'p2' ? '#f08a84' : '#85bbf2'};">${exp.hotseatTurn === 'p2' ? 'Ход: Игрок 2' : 'Ход: Игрок 1'}</strong>
                   </div>`
                : exp.goal?.type === 'rival'
                  ? `<div class="map-res-pill" style="border-color:rgba(245,149,83,0.7);">
                       <strong style="color:#f5a962;">Соперники: ${exp.goal.defeated || 0}/${exp.goal.total || 1}</strong>
                     </div>`
                  : exp.goal?.type === 'monsters'
                    ? `<div class="map-res-pill" style="border-color:rgba(240,101,93,0.7);">
                         <strong class="crimson">Чудища 7+: ${exp.goal.defeated || 0}/${exp.goal.total || 1}${exp.goal.totalCreatures ? ` (×${exp.goal.totalCreatures})` : ''}</strong>
                       </div>`
                    : `<div class="map-res-pill" style="border-color:rgba(78,168,109,0.75);" title="Цель: добраться до портала выхода">
                         <strong class="emerald">Выход: портал</strong>
                       </div>`
            }
          </div>
        </div>

        <div class="canvas-stage homm-canvas-well">
          <canvas id="map-canvas"></canvas>
          <div id="map-hover-tip" class="map-hover-tip">ЛКМ — путь / обмен с отрядом · ПКМ по отряду — меню · Колесо — зум · WASD/тянуть — камера</div>
        </div>

        <div class="map-army-bar">
          <div class="map-army-meta">
            <div class="map-army-title-row">
              <strong class="gold">${esc(activeSquad.name)}</strong>
              <span class="mono soft" style="font-size:10.5px;">ОД ${Number(activeSquad.movePoints.toFixed(1))}/${activeSquad.maxMovePoints}</span>
            </div>
            <div class="map-army-actions">
              <button type="button" class="btn-sm btn-ghost" data-action="open-active-squad-menu" title="Открыть меню отряда (ПКМ по отряду)">
                Меню отряда
              </button>
              <button type="button" class="btn-sm btn-ghost" data-action="center-camera" title="Центрировать камеру (Space)">
                К отряду
              </button>
            </div>
          </div>
          <div class="map-army-strip">
            ${renderBottomArmyStripHtml(activeSquad)}
          </div>
        </div>
      </div>

      <aside class="map-sidebar homm-sidebar homm3-panel">
        <div class="sidebar-section homm-minimap-box">
          <div class="homm-minimap-frame">
            <canvas id="map-minimap-canvas" width="248" height="142" style="width:100%;height:auto;display:block;border-radius:2px;background:#0d100c;cursor:crosshair;"></canvas>
          </div>
          <div class="map-minimap-foot">
            <span class="mono muted">${esc(sizeBadge)}</span>
            <button type="button" class="homm3-mini-btn" data-action="center-camera" title="Центрировать на отряде">⌖ К отряду</button>
          </div>
        </div>

        <div class="homm3-status-plaque">
          <div class="homm3-date-row">
            <div class="homm3-date-badge tabular">
              <span class="homm3-date-icon" aria-hidden="true">☀</span>
              <span>М${Math.ceil(date.week / 4)} · Н${((date.week - 1) % 4) + 1} · Д${date.day}</span>
            </div>
            <div class="homm3-mp-text tabular" title="Очки движения активного отряда">
              ОД <strong class="emerald">${Number(activeSquad.movePoints.toFixed(1))}</strong>/${activeSquad.maxMovePoints}
            </div>
          </div>
          <div class="homm3-mp-track" aria-hidden="true">
            <div class="homm3-mp-fill" style="width:${Math.max(0, Math.min(100, Math.round((activeSquad.movePoints / Math.max(1, activeSquad.maxMovePoints)) * 100)))}%;"></div>
          </div>
          ${
            garrisonedList.length > 0
              ? `<div class="homm3-garrison-note tabular">
                   Гарнизоны (${garrisonedList.length}): ЗАЩ +${Math.round(exp.capturedCastleBonusDef * 100)}% · рег +${Math.round((exp.capturedCastleRegenPct || 0) * 100)}%
                 </div>`
              : ''
          }
          <div class="map-speed-controls" style="display:flex;flex-direction:column;gap:4px;margin-top:6px;padding-top:5px;border-top:1px solid rgba(212,184,122,0.18);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10.5px;">
              <span class="muted">Скорость героя</span>
              <div style="display:flex;gap:2px;">
                ${[0.5, 1, 2, 4]
                  .map(
                    (sp) =>
                      `<button type="button" class="btn-xs ${Number(app.mapOptions?.heroSpeed ?? 1) === sp ? 'btn-active' : 'btn-ghost'}" data-hero-speed="${sp}" style="padding:1px 5px;font-size:10px;">${sp}×</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10.5px;">
              <span class="muted">Ход врагов</span>
              <div style="display:flex;gap:2px;align-items:center;">
                ${[0.5, 1, 2, 4, 'instant']
                  .map((sp) => {
                    const label = sp === 'instant' ? 'Мгн' : `${sp}×`;
                    const isAct = (app.mapOptions?.rivalSpeed ?? 1) === sp;
                    return `<button type="button" class="btn-xs ${isAct ? 'btn-active' : 'btn-ghost'}" data-rival-speed="${sp}" style="padding:1px 4px;font-size:10px;" title="${sp === 'instant' ? 'Мгновенный ход соперников' : `Скорость хода соперников ${sp}×`}">${label}</button>`;
                  })
                  .join('')}
                <button type="button" class="btn-xs ${app.mapOptions?.followRival !== false ? 'btn-active' : 'btn-ghost'}" data-action="toggle-follow-rival" style="padding:1px 4px;font-size:10px;" title="Камера следит за бегущим соперником">👁</button>
              </div>
            </div>
            ${
              app.rivalTravel?.active
                ? `<button type="button" class="btn-xs btn-emerald" data-action="skip-rival-anim" style="width:100%;margin-top:2px;">Пропустить ход врагов</button>`
                : ''
            }
          </div>
        </div>

        <div class="homm3-kingdom-panel">
          <div class="homm3-quick-menu" role="toolbar" aria-label="Меню HoMM3">
            <button
              type="button"
              class="homm3-qbtn"
              data-open-castle="${capturedCastles[0] ? esc(capturedCastles[0].id) : ''}"
              ${capturedCastles.length > 0 ? '' : 'disabled'}
              title="${capturedCastles.length > 0 ? 'Открыть меню замка' : 'Сначала захватите замок'}"
            >
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true"><path d="M2 16V7h2.5V4h2.5v2.5h4V4h2.5v3H16v9h-5v-4H7v4H2z" fill="currentColor"/></svg>
              <span>Замок</span>
            </button>
            <button
              type="button"
              class="homm3-qbtn"
              data-open-squad-menu="${activeSquad.id ? esc(activeSquad.id) : ''}"
              ${activeSquad.id ? '' : 'disabled'}
              title="${activeSquad.id ? 'Открыть меню отряда и героев' : 'Нет активного отряда — воскресите героя в лазарете замка'}"
            >
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true"><path d="M9 2l6 2.5v4.8c0 3.6-2.6 5.9-6 7.2-3.4-1.3-6-3.6-6-7.2V4.5L9 2z" fill="currentColor"/></svg>
              <span>Отряд</span>
            </button>
            <button
              type="button"
              class="homm3-qbtn"
              data-action="center-camera"
              title="Центрировать карту на отряде (Пробел)"
            >
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true"><circle cx="9" cy="9" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="9" r="1.8" fill="currentColor"/></svg>
              <span>Центр</span>
            </button>
            <button
              type="button"
              class="homm3-qbtn gold-btn"
              data-action="end-turn"
              title="Завершить ход (передать день)"
            >
              <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true"><path d="M4 2h10v2l-3.2 5 3.2 5v2H4v-2l3.2-5L4 4V2z" fill="currentColor"/></svg>
              <span>Конец хода</span>
            </button>
          </div>

          <div class="homm3-sub-head">
            <span>ЗАМКИ ИГРОКА</span>
            <span class="tabular ${capturedCastles.length > 0 ? 'gold' : 'muted'}">${capturedCastles.length}</span>
          </div>
          <div class="homm3-castle-list">
            ${
              capturedCastles.length > 0
                ? capturedCastles
                    .map((c) => {
                      const readyStock = Object.values(c.dwellings || {}).reduce(
                        (sum, d) => sum + (d && d.built ? Math.max(0, d.stock || 0) : 0),
                        0
                      );
                      const activeModal = app.castleModalId === c.id;
                      return `
                        <button type="button" class="homm3-castle-item ${activeModal ? 'active' : ''}" data-open-castle="${esc(c.id)}" title="Войти в меню замка «${esc(c.label)}»">
                          <div class="homm3-castle-item-icon" aria-hidden="true">
                            <svg viewBox="0 0 18 18" width="16" height="16"><path d="M2 16V7h2.5V4h2.5v2.5h4V4h2.5v3H16v9h-5v-4H7v4H2z" fill="#dfb350" stroke="#5b3c11" stroke-width="1"/></svg>
                          </div>
                          <div class="homm3-castle-item-info">
                            <strong class="homm3-unit-name">${esc(c.label)}</strong>
                            <span class="muted tabular" style="font-size:10px;">Ур. ${c.level}${c.garrisonHero ? ` · ${esc(c.garrisonHero.name)}` : ''}</span>
                          </div>
                          ${readyStock > 0 ? `<span class="homm3-stock-pill tabular" title="Существ готово к найму">+${readyStock}</span>` : `<span class="muted" style="font-size:10px;">→</span>`}
                        </button>
                      `;
                    })
                    .join('')
                : `<div class="muted" style="font-size:11px;padding:4px 6px;">Захваченных замков пока нет.</div>`
            }
          </div>
          ${
            Array.isArray(exp.rivalFactions) && exp.rivalFactions.length > 0
              ? `
                  <div class="homm3-sub-head" style="margin-top:4px;">
                    <span>СОПЕРНИКИ</span>
                    <span class="tabular crimson">${exp.rivalFactions.filter((f) => f && f.alive && !f.defeated).length}/${exp.rivalFactions.length}</span>
                  </div>
                  <div class="homm3-rival-list">
                    ${exp.rivalFactions
                      .map((rf) => {
                        let rCastles = 0;
                        let rMines = 0;
                        for (let yy = 0; yy < exp.rows; yy++) {
                          for (let xx = 0; xx < exp.cols; xx++) {
                            const oo = exp.tiles[yy]?.[xx]?.object;
                            if (!oo || oo.owner !== rf.id) continue;
                            if (oo.type === OBJECT_TYPES.CASTLE) rCastles += 1;
                            if (oo.type === OBJECT_TYPES.MINE) rMines += 1;
                          }
                        }
                        const dead = !rf.alive || rf.defeated;
                        const recovering = !dead && Boolean(rf.heroesDefeated);
                        const statusText = dead
                          ? 'Повержен'
                          : recovering
                            ? `Восстановление · Замков: ${rCastles} · Шахт: ${rMines}`
                            : `Замков: ${rCastles} · Шахт: ${rMines}`;
                        return `
                          <div class="homm3-rival-item ${dead ? 'dead' : ''}" title="${esc(rf.lastAction || '')}">
                            <span class="homm3-rival-dot" style="background:${esc(rf.color || '#cf4a44')};"></span>
                            <div class="homm3-rival-info">
                              <strong>${esc(rf.name)}</strong>
                              <span class="muted tabular" style="font-size:9.5px;">${statusText}</span>
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                `
              : ''
          }
        </div>

        ${
          (() => {
            const ownSquads = exp.hotseat
              ? (exp.squads || []).filter((sq) => (sq.owner || 'p1') === (exp.hotseatTurn || 'p1'))
              : exp.squads || [];
            if (ownSquads.length <= 1) return '';
            return `
              <div class="homm3-squads-bar">
                <div class="homm3-sub-head">
                  <span>ОТРЯДЫ</span>
                  <span class="tabular">${ownSquads.length}</span>
                </div>
                <div class="map-squad-chips">
                  ${ownSquads
                    .map((sq) => {
                      const act = sq.id === activeSquad.id;
                      return `
                        <button type="button" class="map-squad-chip homm3-sq-chip ${act ? 'active' : ''}" data-select-squad="${esc(sq.id)}" title="Выбрать отряд (ПКМ — меню)">
                          <strong>${esc(sq.name)}</strong>
                          <span class="mono">${sq.heroes.length}г${sq.supportUnits.length ? `+${sq.supportUnits.length}` : ''} · ${Number(sq.movePoints.toFixed(0))}ОД</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `;
          })()
        }

        ${contextualHtml ? `<div class="sidebar-section homm3-context-box">${contextualHtml}</div>` : ''}

        <div class="map-footer homm3-footer">
          ${
            exp.log[0]
              ? `<div class="homm3-log-line" title="${esc(exp.log[0])}">${esc(exp.log[0])}</div>`
              : ''
          }
          ${
            hasQueuedPath
              ? `<button type="button" class="btn-sm btn-emerald" style="width:100%;" data-action="continue-path" ${activeSquad.movePoints > 0.5 ? '' : 'disabled'}>
                   Продолжить путь (${activeSquad.queuedPath.length} кл.)
                 </button>`
              : ''
          }
          <div class="homm3-footer-btns">
            <button type="button" class="homm3-end-turn-btn" data-action="end-turn" title="Завершить ход (передать день)">
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <path d="M5 2h10v2l-3.5 5 3.5 5v2H5v-2l3.5-5L5 4V2zm2.2 2L10 8l2.8-4H7.2zm0 12h5.6L10 12l-2.8 4z" fill="currentColor"/>
              </svg>
              <span>Конец хода</span>
            </button>
            <button type="button" class="homm3-retreat-btn" data-action="abort-expedition" title="Отступить в таверну">
              Отступить
            </button>
          </div>
        </div>
      </aside>
    </div>
    ${(() => {
      const modalCastle = app.castleModalId
        ? capturedCastles.find((c) => c.id === app.castleModalId) || null
        : null;
      if (app.chestModal) return renderChestModalHtml(exp, activeSquad, app);
      if (app.lootModal) return renderLootModalHtml(exp, activeSquad, app);
      if (app.exchangeModal) return renderSquadExchangeModalHtml(exp, app.exchangeModal);
      if (modalCastle) return renderCastleMenuModalHtml(exp, activeSquad, modalCastle, app);
      if (modalSquad) return renderSquadMenuModalHtml(exp, modalSquad, app);
      return '';
    })()}
  `;

  // Рисуем мини-спрайты героев и существ в нижней ленте и модальном меню отряда
  const paintHeroMini = (el, heroId) => {
    const hero =
      (exp.squads || []).flatMap((s) => s.heroes || []).find((h) => h.id === heroId) ||
      capturedCastles.map((c) => c.garrisonHero).find((h) => h && h.id === heroId) ||
      null;
    if (hero) drawHeroPortraitSprite(el, hero);
  };
  const paintSupportMini = (el, typeId) => {
    const tpl = getCreatureTemplate(typeId);
    if (!tpl) return;
    drawSupportPortraitSprite(el, typeId, tpl.color, tpl.enemyTypeId || null);
  };

  container.querySelectorAll('[data-army-hero-canvas]').forEach((c) => paintHeroMini(c, c.getAttribute('data-army-hero-canvas')));
  container.querySelectorAll('[data-army-support-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-army-support-canvas')));
  container.querySelectorAll('[data-modal-hero-canvas]').forEach((c) => paintHeroMini(c, c.getAttribute('data-modal-hero-canvas')));
  container.querySelectorAll('[data-modal-support-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-modal-support-canvas')));
  container.querySelectorAll('[data-sidebar-hero-canvas]').forEach((c) => paintHeroMini(c, c.getAttribute('data-sidebar-hero-canvas')));
  container.querySelectorAll('[data-sidebar-support-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-sidebar-support-canvas')));
  container.querySelectorAll('[data-castle-unit-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-castle-unit-canvas')));
  container.querySelectorAll('[data-castle-support-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-castle-support-canvas')));
  container.querySelectorAll('[data-castle-hero-canvas]').forEach((c) => paintHeroMini(c, c.getAttribute('data-castle-hero-canvas')));
  container.querySelectorAll('[data-exchange-hero-canvas]').forEach((c) => paintHeroMini(c, c.getAttribute('data-exchange-hero-canvas')));
  container.querySelectorAll('[data-exchange-support-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-exchange-support-canvas')));
  container.querySelectorAll('[data-chest-unit-canvas]').forEach((c) => paintSupportMini(c, c.getAttribute('data-chest-unit-canvas')));

  // Большая кукла героя в левой панели HoMM3-меню отряда
  container.querySelectorAll('[data-modal-doll-hero]').forEach((el) => {
    const heroId = el.getAttribute('data-modal-doll-hero');
    const hero = (exp.squads || []).flatMap((s) => s.heroes || []).find((h) => h.id === heroId);
    if (!hero) return;
    const dCtx = el.getContext('2d');
    if (!dCtx) return;
    dCtx.clearRect(0, 0, el.width, el.height);
    drawUnitSprite(
      dCtx,
      { ...hero, unitKind: 'hero', team: 'ally' },
      el.width / 2,
      el.height - 10,
      Math.min(el.width, el.height) * 0.9,
      0,
      { anchorFeet: true, facing: 1 }
    );
  });

  // Увеличенная иллюстрация существа на художественном фоне в HoMM3-меню отряда
  container.querySelectorAll('[data-modal-support-art]').forEach((el) => {
    const typeId = el.getAttribute('data-modal-support-art');
    const tpl = getCreatureTemplate(typeId);
    if (!tpl) return;
    const sCtx = el.getContext('2d');
    if (!sCtx) return;
    sCtx.clearRect(0, 0, el.width, el.height);
    drawUnitSprite(
      sCtx,
      {
        id: `modal_art_${typeId}`,
        unitKind: 'support',
        supportTypeId: typeId,
        enemyTypeId: tpl.enemyTypeId || null,
        role: 'support',
        team: 'ally',
        color: tpl.color,
      },
      el.width / 2,
      el.height - 18,
      Math.min(el.width, el.height) * 0.88,
      0,
      { anchorFeet: true, facing: 1 }
    );
  });

  // Кнопки панели и нижней ленты
  container.querySelectorAll('[data-action="end-turn"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.endMapTurn());
  });
  container.querySelector('[data-action="continue-path"]')?.addEventListener('click', () => actions.continueQueuedPath());
  container.querySelector('[data-action="abort-expedition"]')?.addEventListener('click', () => actions.abortExpedition());
  container.querySelector('[data-action="extract-portal"]')?.addEventListener('click', () => actions.extractViaPortal());
  container.querySelector('[data-action="open-active-squad-menu"]')?.addEventListener('click', () => {
    if (activeSquad.id) actions.openSquadMenu(activeSquad.id);
  });
  container.querySelectorAll('[data-action="center-camera"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.centerCameraOnSquad());
  });
  container.querySelectorAll('[data-hero-speed]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setHeroMapSpeed(Number(btn.getAttribute('data-hero-speed'))));
  });
  container.querySelectorAll('[data-rival-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.getAttribute('data-rival-speed');
      actions.setRivalMapSpeed(raw === 'instant' ? 'instant' : Number(raw));
    });
  });
  container.querySelector('[data-action="toggle-follow-rival"]')?.addEventListener('click', () => actions.toggleFollowRival());
  container.querySelector('[data-action="skip-rival-anim"]')?.addEventListener('click', () => actions.skipRivalAnimation());
  container.querySelectorAll('[data-select-squad]').forEach((btn) => {
    btn.addEventListener('click', () => actions.selectMapSquad(btn.getAttribute('data-select-squad')));
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      actions.openSquadMenu(btn.getAttribute('data-select-squad'));
    });
  });

  // Нижняя лента отряда (клик открывает меню прямо на выбранном юните)
  container.querySelectorAll('[data-quick-split]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.splitSquadHero(activeSquad.id, btn.getAttribute('data-quick-split'), null);
    });
  });
  container.querySelectorAll('[data-open-squad-menu]').forEach((el) => {
    const openFn = () => {
      const unitAttr = el.getAttribute('data-open-squad-unit');
      const selectUnit = unitAttr
        ? { kind: unitAttr.split(':')[0], id: unitAttr.split(':')[1] }
        : null;
      actions.openSquadMenu(el.getAttribute('data-open-squad-menu'), selectUnit);
    };
    el.addEventListener('click', openFn);
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openFn();
    });
  });

  // Модальное меню отряда в стиле HoMM3
  container.querySelectorAll('[data-action="close-squad-menu"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.closeSquadMenu());
  });
  container.querySelector('[data-action="close-squad-menu-bg"]')?.addEventListener('click', (e) => {
    if (e.target.getAttribute('data-action') === 'close-squad-menu-bg') actions.closeSquadMenu();
  });
  container.querySelectorAll('[data-modal-select-squad]').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.selectMapSquad(btn.getAttribute('data-modal-select-squad'));
      actions.closeSquadMenu();
    });
  });
  container.querySelectorAll('[data-modal-pick-unit]').forEach((el) => {
    el.addEventListener('click', () => {
      const [kind, id] = el.getAttribute('data-modal-pick-unit').split(':');
      actions.selectSquadModalUnit(kind, id);
    });
  });
  container.querySelector('[data-action="toggle-map-unavailable"]')?.addEventListener('click', () => {
    actions.toggleUnavailableMapSkills();
  });
  container.querySelector('[data-action="toggle-map-stats"]')?.addEventListener('click', () => {
    actions.toggleMapHeroStats?.();
  });
  container.querySelectorAll('[data-toggle-map-prog]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleMapProgSection?.(btn.getAttribute('data-toggle-map-prog')));
  });
  container.querySelectorAll('[data-modal-invest-stat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, statKey] = btn.getAttribute('data-modal-invest-stat').split(':');
      actions.investMapHeroStat(heroId, statKey);
    });
  });
  container.querySelectorAll('[data-modal-invest-perk]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = btn.getAttribute('data-modal-invest-perk').indexOf(':');
      const raw = btn.getAttribute('data-modal-invest-perk');
      const heroId = raw.slice(0, idx);
      const branchId = raw.slice(idx + 1);
      actions.investMapPerk(heroId, branchId);
    });
  });
  container.querySelectorAll('[data-modal-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, slotKey] = btn.getAttribute('data-modal-unequip').split(':');
      actions.mapUnequipDoll(heroId, slotKey);
    });
  });
  container.querySelectorAll('[data-modal-bp-equip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, idxStr] = btn.getAttribute('data-modal-bp-equip').split(':');
      actions.mapEquipBackpackItem(heroId, Number(idxStr));
    });
  });
  container.querySelectorAll('[data-modal-bp-belt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, idxStr] = btn.getAttribute('data-modal-bp-belt').split(':');
      actions.mapMoveBackpackToBelt(heroId, Number(idxStr));
    });
  });
  container.querySelectorAll('[data-modal-belt-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, idxStr] = btn.getAttribute('data-modal-belt-unequip').split(':');
      actions.mapUnequipBelt(heroId, Number(idxStr));
    });
  });
  container.querySelectorAll('[data-modal-split-hero]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!modalSquad) return;
      const heroId = btn.getAttribute('data-modal-split-hero');
      const sel = container.querySelector(`[data-split-support-for="${heroId}"]`);
      const moveSupportTypeId = sel ? sel.value || null : null;
      actions.splitSquadHero(modalSquad.id, heroId, moveSupportTypeId);
    });
  });
  container.querySelectorAll('[data-modal-merge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [fromId, intoId] = btn.getAttribute('data-modal-merge').split(':');
      actions.mergeAdjacentSquad(fromId, intoId);
    });
  });

  // Модальное окно распределения добычи с поля боя
  container.querySelectorAll('[data-chest-choice]').forEach((btn) => {
    btn.addEventListener('click', () => actions.chooseChestReward(Number(btn.getAttribute('data-chest-choice'))));
  });
  container.querySelectorAll('[data-action="take-all-loot"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.takeAllLootItems());
  });
  container.querySelectorAll('[data-action="close-loot-modal"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.closeLootModal());
  });
  container.querySelectorAll('[data-loot-pick-unit]').forEach((el) => {
    el.addEventListener('click', () => {
      const [kind, id] = el.getAttribute('data-loot-pick-unit').split(':');
      actions.selectLootModalUnit(kind, id);
    });
  });

  // Drag-and-drop предметов (из добычи, рюкзака, пояса и куклы в подходящие слоты героя)
  let itemDrag = null; // { sourceKind, sourceHeroId, sourceSlot, itemSlot, dollTarget }

  const resolveDollKeyForItemSlot = (itemSlot) => {
    if (itemSlot === 'weapon' || itemSlot === 'mount') return 'mainHand';
    if (itemSlot === 'offhand') return 'offHand';
    if (itemSlot === 'armor') return 'armor';
    if (itemSlot === 'helmet') return 'helmet';
    if (itemSlot === 'boots') return 'boots';
    if (itemSlot === 'gloves') return 'gloves';
    return null;
  };

  const canDropOnEl = (target, drag) => {
    if (!drag) return false;
    const accept = target.getAttribute('data-drop-accept') || '';
    if (accept === 'blocked') return false;
    if (accept === 'any') return true;
    if (accept === 'belt') return drag.itemSlot === 'consumable';
    if (accept === 'doll:offHand') {
      if (drag.dollTarget === 'offHand') return true;
      if (drag.itemSlot === 'weapon' && (drag.weaponType === 'sword' || drag.weaponType === 'dagger')) {
        return true;
      }
      return false;
    }
    if (accept.startsWith('doll:')) {
      return Boolean(drag.dollTarget && accept === `doll:${drag.dollTarget}`);
    }
    return false;
  };

  const clearItemDropHighlights = () => {
    container.querySelectorAll('.is-dragging, .is-drop-valid, .is-drop-active, .is-drop-invalid').forEach((n) => {
      n.classList.remove('is-dragging', 'is-drop-valid', 'is-drop-active', 'is-drop-invalid');
    });
  };

  container.querySelectorAll('[data-item-drag]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      const sourceKind = el.getAttribute('data-item-drag');
      const sourceHeroId = el.getAttribute('data-drag-hero') || null;
      const sourceSlot = el.getAttribute('data-drag-slot');
      const itemSlot = el.getAttribute('data-drag-item-slot') || '';
      const weaponType = el.getAttribute('data-drag-weapon-type') || '';
      itemDrag = {
        sourceKind,
        sourceHeroId,
        sourceSlot,
        itemSlot,
        weaponType,
        dollTarget: resolveDollKeyForItemSlot(itemSlot),
      };
      el.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', `item:${sourceKind}:${sourceSlot}`);
        } catch {
          // ignore browser security restrictions
        }
      }
      container.querySelectorAll('[data-item-drop]').forEach((dropEl) => {
        if (canDropOnEl(dropEl, itemDrag)) dropEl.classList.add('is-drop-valid');
        else dropEl.classList.add('is-drop-invalid');
      });
    });
    el.addEventListener('dragend', () => {
      itemDrag = null;
      clearItemDropHighlights();
    });
  });

  container.querySelectorAll('[data-item-drop]').forEach((target) => {
    target.addEventListener('dragover', (e) => {
      if (!itemDrag || !canDropOnEl(target, itemDrag)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      target.classList.add('is-drop-active');
    });
    target.addEventListener('dragleave', () => {
      target.classList.remove('is-drop-active');
    });
    target.addEventListener('drop', (e) => {
      if (!itemDrag) return;
      e.preventDefault();
      e.stopPropagation();
      const valid = canDropOnEl(target, itemDrag);
      const dragSnapshot = itemDrag;
      itemDrag = null;
      clearItemDropHighlights();
      if (!valid) return;
      actions.dropItemToHeroSlot({
        sourceKind: dragSnapshot.sourceKind,
        sourceHeroId: dragSnapshot.sourceHeroId,
        sourceSlot: dragSnapshot.sourceSlot,
        targetHeroId: target.getAttribute('data-drop-hero') || null,
        targetType: target.getAttribute('data-item-drop'),
        targetSlot: target.getAttribute('data-drop-slot'),
      });
    });
  });

  // Контекстные объекты и сайдбар
  container.querySelectorAll('[data-hire-support]').forEach((btn) => {
    btn.addEventListener('click', () => actions.hireSupport(btn.getAttribute('data-hire-support')));
  });
  container.querySelectorAll('[data-hire-dwelling]').forEach((btn) => {
    btn.addEventListener('click', () => actions.hireDwellingUnit(btn.getAttribute('data-hire-dwelling')));
  });
  container.querySelectorAll('[data-hire-castle-spec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [unitTypeId, discountStr, specRankStr] = btn.getAttribute('data-hire-castle-spec').split(':');
      actions.hireCastleSpecUnit(unitTypeId, Number(discountStr), Number(specRankStr));
    });
  });
  container.querySelectorAll('[data-dismiss-support]').forEach((btn) => {
    btn.addEventListener('click', () => actions.dismissSupport(btn.getAttribute('data-dismiss-support')));
  });
  container.querySelectorAll('[data-open-castle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.getAttribute('data-open-castle');
      if (cid) actions.openCastleMenu(cid);
    });
  });
  container.querySelectorAll('[data-action="close-castle"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.closeCastleMenu());
  });
  container.querySelector('[data-action="close-castle-bg"]')?.addEventListener('click', (e) => {
    if (e.target.getAttribute('data-action') === 'close-castle-bg') actions.closeCastleMenu();
  });
  container.querySelectorAll('[data-upgrade-castle]').forEach((btn) => {
    btn.addEventListener('click', () => actions.upgradeMapCastle(btn.getAttribute('data-upgrade-castle')));
  });
  container.querySelectorAll('[data-build-dwelling]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, unitTypeId] = btn.getAttribute('data-build-dwelling').split(':');
      actions.buildCastleBuilding(castleId, unitTypeId);
    });
  });
  container.querySelectorAll('[data-hire-castle-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, unitTypeId, qtyStr] = btn.getAttribute('data-hire-castle-unit').split(':');
      actions.hireCastleUnit(castleId, unitTypeId, qtyStr === 'max' ? 'max' : Number(qtyStr));
    });
  });
  container.querySelector('#garrison-hero-select')?.addEventListener('change', (e) => {
    app.garrisonPickHeroId = e.target.value;
  });
  container.querySelectorAll('[data-assign-garrison]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sel = container.querySelector('#castle-modal-garrison-select') || container.querySelector('#garrison-hero-select');
      const heroId = sel ? sel.value : activeSquad.heroes[0]?.id;
      actions.assignGarrison(btn.getAttribute('data-assign-garrison'), heroId);
    });
  });
  container.querySelectorAll('[data-retrieve-garrison]').forEach((btn) => {
    btn.addEventListener('click', () => actions.retrieveGarrison(btn.getAttribute('data-retrieve-garrison')));
  });
  container.querySelectorAll('[data-castle-tab]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setCastleTab(btn.getAttribute('data-castle-tab')));
  });
  let hoveredCastleBuildingKey = null;
  container.querySelectorAll('[data-castle-spot]').forEach((btn) => {
    btn.addEventListener('click', () => actions.selectCastleBuilding(btn.getAttribute('data-castle-spot')));
  });
  container.querySelectorAll('.castle-scene-wrap [data-castle-spot]').forEach((btn) => {
    const key = btn.getAttribute('data-castle-spot');
    btn.addEventListener('mouseenter', () => {
      hoveredCastleBuildingKey = key;
    });
    btn.addEventListener('mouseleave', () => {
      if (hoveredCastleBuildingKey === key) hoveredCastleBuildingKey = null;
    });
    btn.addEventListener('focus', () => {
      hoveredCastleBuildingKey = key;
    });
    btn.addEventListener('blur', () => {
      if (hoveredCastleBuildingKey === key) hoveredCastleBuildingKey = null;
    });
  });
  container.querySelectorAll('[data-upgrade-town-hall]').forEach((btn) => {
    btn.addEventListener('click', () => actions.upgradeCastleTownHall(btn.getAttribute('data-upgrade-town-hall')));
  });
  container.querySelectorAll('[data-upgrade-mage-guild]').forEach((btn) => {
    btn.addEventListener('click', () => actions.upgradeCastleMageGuild(btn.getAttribute('data-upgrade-mage-guild')));
  });
  container.querySelectorAll('[data-upgrade-infirmary]').forEach((btn) => {
    btn.addEventListener('click', () => actions.upgradeCastleInfirmary(btn.getAttribute('data-upgrade-infirmary')));
  });
  container.querySelectorAll('[data-heal-hero-castle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, heroId] = btn.getAttribute('data-heal-hero-castle').split(':');
      actions.healCastleHero(castleId, heroId);
    });
  });
  container.querySelectorAll('[data-restore-mp-castle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, heroId] = btn.getAttribute('data-restore-mp-castle').split(':');
      actions.restoreCastleHeroMp(castleId, heroId);
    });
  });
  container.querySelectorAll('[data-resurrect-hero]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, heroId] = btn.getAttribute('data-resurrect-hero').split(':');
      actions.resurrectCastleHero(castleId, heroId);
    });
  });
  container.querySelectorAll('[data-upgrade-dwelling]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [castleId, unitTypeId] = btn.getAttribute('data-upgrade-dwelling').split(':');
      actions.upgradeCastleDwellingBuilding(castleId, unitTypeId);
    });
  });
  let draggingCastleSlot = null;
  let suppressCastleClickOnce = false;
  container.querySelectorAll('[data-castle-slot]').forEach((btn) => {
    const parseSlot = () => {
      const [castleId, row, idxStr] = btn.getAttribute('data-castle-slot').split(':');
      return { castleId, row, idx: Number(idxStr) };
    };
    btn.addEventListener('click', () => {
      if (suppressCastleClickOnce) {
        suppressCastleClickOnce = false;
        return;
      }
      const { castleId, row, idx } = parseSlot();
      actions.clickCastleSlot(castleId, row, idx);
    });
    if (btn.getAttribute('draggable') === 'true') {
      btn.addEventListener('dragstart', (e) => {
        const info = parseSlot();
        draggingCastleSlot = info;
        btn.classList.add('drag-source');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try {
            e.dataTransfer.setData('text/plain', `${info.castleId}:${info.row}:${info.idx}`);
          } catch (_) {
            // ignore iframe restrictions
          }
        }
      });
      btn.addEventListener('dragend', () => {
        btn.classList.remove('drag-source');
        draggingCastleSlot = null;
        container.querySelectorAll('.homm3-castle-slot.drag-over').forEach((el) => el.classList.remove('drag-over'));
      });
    }
    btn.addEventListener('dragover', (e) => {
      if (!draggingCastleSlot) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      btn.classList.add('drag-over');
    });
    btn.addEventListener('dragleave', () => {
      btn.classList.remove('drag-over');
    });
    btn.addEventListener('drop', (e) => {
      e.preventDefault();
      btn.classList.remove('drag-over');
      const target = parseSlot();
      let src = draggingCastleSlot;
      if (!src && e.dataTransfer) {
        try {
          const raw = e.dataTransfer.getData('text/plain');
          if (raw && raw.includes(':')) {
            const [castleId, row, idxStr] = raw.split(':');
            src = { castleId, row, idx: Number(idxStr) };
          }
        } catch (_) {
          // ignore
        }
      }
      draggingCastleSlot = null;
      if (!src || src.castleId !== target.castleId) return;
      if (src.row === target.row && src.idx === target.idx) return;
      suppressCastleClickOnce = true;
      actions.dropCastleSlot(target.castleId, src.row, src.idx, target.row, target.idx);
    });
  });
  container.querySelectorAll('[data-castle-swap-heroes]').forEach((btn) => {
    btn.addEventListener('click', () => actions.swapCastleHeroesAction(btn.getAttribute('data-castle-swap-heroes')));
  });
  container.querySelectorAll('[data-castle-store-all]').forEach((btn) => {
    btn.addEventListener('click', () => actions.storeAllCastleCreatures(btn.getAttribute('data-castle-store-all')));
  });
  container.querySelectorAll('[data-castle-take-all]').forEach((btn) => {
    btn.addEventListener('click', () => actions.takeAllCastleCreatures(btn.getAttribute('data-castle-take-all')));
  });
  container.querySelectorAll('[data-action="close-exchange"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.closeSquadExchange());
  });
  container.querySelector('[data-action="close-exchange-bg"]')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) actions.closeSquadExchange();
  });
  container.querySelectorAll('[data-exchange-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [side, idxStr] = btn.getAttribute('data-exchange-slot').split(':');
      actions.clickExchangeSlot(side, Number(idxStr));
    });
  });
  container.querySelector('[data-action="exchange-swap-creatures"]')?.addEventListener('click', () => actions.swapExchangeCreatures());
  container.querySelectorAll('[data-action="exchange-move-all"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.moveAllExchangeCreatures(btn.getAttribute('data-dir')));
  });
  container.querySelector('[data-action="exchange-merge"]')?.addEventListener('click', () => actions.mergeExchangeSquads());
  container.querySelectorAll('[data-exchange-select-active]').forEach((btn) => {
    btn.addEventListener('click', () => actions.switchActiveFromExchange(btn.getAttribute('data-exchange-select-active')));
  });
  container.querySelectorAll('[data-map-toggle-perk]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleMapPerkPanel(btn.getAttribute('data-map-toggle-perk')));
  });
  bindPerkDrawerEvents(
    container,
    'map',
    (heroId, branchId) => actions.investMapPerk(heroId, branchId),
    (heroId, branchId, field, value) => actions.changeMapPerkOption(heroId, branchId, field, value)
  );

  // Canvas loop, камера HoMM3 (зум, панорамирование, мини-карта, ПКМ)
  const canvas = container.querySelector('#map-canvas');
  const tipEl = container.querySelector('#map-hover-tip');
  let hoverTile = null;
  let lastMetrics = null;
  let rafId = null;
  const ctx = canvas.getContext('2d');
  const keysDown = new Set();

  let panState = null; // { startX, startY, camX, camY, button, moved }
  let minimapDragging = false;

  const resize = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(220, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const onResize = () => resize();
  window.addEventListener('resize', onResize);

  const minimapCanvas = container.querySelector('#map-minimap-canvas');
  const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  const castleSceneCanvas = container.querySelector('#castle-scene-canvas');
  const modalCastleForScene = app.castleModalId
    ? capturedCastles.find((c) => c.id === app.castleModalId) || null
    : null;
  if (castleSceneCanvas && modalCastleForScene) {
    preloadTownPanoramas();
    renderCastleSceneCanvas(
      castleSceneCanvas,
      modalCastleForScene,
      app.castleSelectedBuilding || 'town_hall',
      0,
      hoveredCastleBuildingKey
    );
  }

  const jumpCameraFromMinimap = (e) => {
    if (!minimapCanvas) return;
    const rect = minimapCanvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    if (!exp.camera) exp.camera = { x: activeSquad.x, y: activeSquad.y, tileSize: 48 };
    exp.camera.x = nx * exp.cols;
    exp.camera.y = ny * exp.rows;
    const stageRect = canvas.parentElement.getBoundingClientRect();
    clampCamera(exp, stageRect.width, stageRect.height);
  };

  const onMinimapDown = (e) => {
    minimapDragging = true;
    jumpCameraFromMinimap(e);
  };
  const onMinimapMove = (e) => {
    if (minimapDragging) jumpCameraFromMinimap(e);
  };
  const onMinimapUp = () => {
    minimapDragging = false;
  };
  if (minimapCanvas) {
    minimapCanvas.addEventListener('mousedown', onMinimapDown);
    window.addEventListener('mousemove', onMinimapMove);
    window.addEventListener('mouseup', onMinimapUp);
  }

  const onCanvasMouseDown = (e) => {
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey)) {
      if (!exp.camera) exp.camera = { x: activeSquad.x, y: activeSquad.y, tileSize: 48 };
      panState = {
        startX: e.clientX,
        startY: e.clientY,
        camX: exp.camera.x,
        camY: exp.camera.y,
        button: e.button,
        moved: false,
      };
    }
  };

  const onWindowMouseMove = (e) => {
    if (!panState) return;
    const dx = e.clientX - panState.startX;
    const dy = e.clientY - panState.startY;
    if (Math.hypot(dx, dy) > 5) panState.moved = true;
    if (panState.moved) {
      const tileSize = exp.camera?.tileSize || 48;
      exp.camera.x = panState.camX - dx / tileSize;
      exp.camera.y = panState.camY - dy / tileSize;
      const stageRect = canvas.parentElement?.getBoundingClientRect();
      if (stageRect) clampCamera(exp, stageRect.width, stageRect.height);
    }
  };

  const onWindowMouseUp = (e) => {
    if (!panState) return;
    const wasMoved = panState.moved;
    const btn = panState.button;
    panState = null;
    if (btn === 2 && !wasMoved && lastMetrics && !app.mapTravel?.active) {
      const rect = canvas.getBoundingClientRect();
      const tile = pixelToMapTile(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
      if (tile) {
        const sq = getSquadAt(exp, tile.x, tile.y);
        if (sq) {
          actions.openSquadMenu(sq.id);
        }
      }
    }
  };

  const onContextMenu = (e) => {
    e.preventDefault();
  };

  const onWheel = (e) => {
    e.preventDefault();
    if (!exp.camera) exp.camera = { x: activeSquad.x, y: activeSquad.y, tileSize: 48 };
    const delta = e.deltaY > 0 ? -4 : 4;
    exp.camera.tileSize = Math.max(24, Math.min(64, (exp.camera.tileSize || 48) + delta));
    const stageRect = canvas.parentElement?.getBoundingClientRect();
    if (stageRect) clampCamera(exp, stageRect.width, stageRect.height);
  };

  const onKeyDown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
    const key = e.key.toLowerCase();
    if (key === 'w' || key === 'a' || key === 's' || key === 'd' || key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright') {
      keysDown.add(key);
    } else if (e.code === 'Space' && !app.squadModalSquadId && !app.castleModalId && !app.exchangeModal) {
      e.preventDefault();
      actions.centerCameraOnSquad();
    } else if (key === 'escape' && app.exchangeModal) {
      actions.closeSquadExchange();
    } else if (key === 'escape' && app.castleModalId) {
      actions.closeCastleMenu();
    } else if (key === 'escape' && app.squadModalSquadId) {
      actions.closeSquadMenu();
    }
  };

  const onKeyUp = (e) => {
    keysDown.delete(e.key.toLowerCase());
  };

  const onMove = (e) => {
    if (!lastMetrics || panState?.moved) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    hoverTile = pixelToMapTile(px, py, lastMetrics);
    if (tipEl) {
      if (hoverTile) {
        const tile = exp.tiles[hoverTile.y][hoverTile.x];
        tipEl.textContent = describeTile(tile, exp);
      } else {
        tipEl.textContent = 'ЛКМ — путь · ПКМ по отряду — меню · Колесо — зум · WASD/тянуть — камера';
      }
    }
  };

  const onClick = (e) => {
    if (e.shiftKey || !lastMetrics || app.mapTravel?.active) return;
    const rect = canvas.getBoundingClientRect();
    const tile = pixelToMapTile(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    if (tile) actions.clickMapTile(tile.x, tile.y);
  };

  // Перетаскивание юнитов в ячейки отряда И прямо на соседние клетки карты (разделение/передача)
  let dragState = null; // { active, scope, squadId, fromIdx, kind, unitId, hoverTile }

  const clearDragClasses = () => {
    container.querySelectorAll('.is-dragging, .drag-over').forEach((n) => {
      n.classList.remove('is-dragging', 'drag-over');
    });
  };

  container.querySelectorAll('[data-slot-drag]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      const raw = el.getAttribute('data-slot-drag');
      const [scope, idxStr, kind, unitId] = raw.split(':');
      const squadId = el.getAttribute('data-slot-squad');
      dragState = {
        active: true,
        scope,
        squadId,
        fromIdx: Number(idxStr),
        kind,
        unitId,
        hoverTile: null,
      };
      el.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', `${squadId}:${scope}:${idxStr}:${kind}:${unitId}`);
        } catch {
          // ignore browser security restrictions
        }
      }
      if (scope === 'bar' && tipEl) {
        tipEl.textContent =
          kind === 'hero'
            ? 'Перетащите на другую ячейку отряда или на подсвеченную соседнюю клетку карты'
            : 'Перетащите на другую ячейку отряда или на соседний дружественный отряд';
      }
    });
    el.addEventListener('dragend', () => {
      dragState = null;
      clearDragClasses();
      if (tipEl) {
        tipEl.textContent = 'ЛКМ — путь · ПКМ по отряду — меню · Колесо — зум · WASD/тянуть — камера';
      }
    });
  });

  container.querySelectorAll('[data-slot-drop]').forEach((target) => {
    target.addEventListener('dragover', (e) => {
      if (!dragState?.active) return;
      const [tScope] = target.getAttribute('data-slot-drop').split(':');
      const tSquad = target.getAttribute('data-slot-squad');
      if (tScope !== dragState.scope || tSquad !== dragState.squadId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      target.classList.add('drag-over');
    });
    target.addEventListener('dragleave', () => {
      target.classList.remove('drag-over');
    });
    target.addEventListener('drop', (e) => {
      e.preventDefault();
      target.classList.remove('drag-over');
      if (!dragState?.active) return;
      const [tScope, tIdxStr] = target.getAttribute('data-slot-drop').split(':');
      const tSquad = target.getAttribute('data-slot-squad');
      if (tScope !== dragState.scope || tSquad !== dragState.squadId) return;
      const fromIdx = dragState.fromIdx;
      const toIdx = Number(tIdxStr);
      dragState = null;
      clearDragClasses();
      actions.reorderSquadSlot(tSquad, fromIdx, toIdx);
    });
  });

  const onCanvasDragOver = (e) => {
    if (!dragState?.active || dragState.scope !== 'bar' || !lastMetrics) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const rect = canvas.getBoundingClientRect();
    dragState.hoverTile = pixelToMapTile(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
  };
  const onCanvasDragLeave = () => {
    if (dragState) dragState.hoverTile = null;
  };
  const onCanvasDrop = (e) => {
    if (!dragState?.active || dragState.scope !== 'bar' || !lastMetrics) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const tile = pixelToMapTile(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    const { squadId, kind, unitId } = dragState;
    dragState = null;
    clearDragClasses();
    if (tile) {
      actions.transferOrSplitUnitToTile(squadId, kind, unitId, tile.x, tile.y);
    }
  };

  canvas.addEventListener('mousedown', onCanvasMouseDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('dragover', onCanvasDragOver);
  canvas.addEventListener('dragleave', onCanvasDragLeave);
  canvas.addEventListener('drop', onCanvasDrop);
  window.addEventListener('mousemove', onWindowMouseMove);
  window.addEventListener('mouseup', onWindowMouseUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let lastTs = performance.now();
  const frame = (ts) => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    // Плавное панорамирование камеры WASD / стрелками
    if (keysDown.size > 0 && exp.camera) {
      const speed = 16 * (48 / Math.max(24, exp.camera.tileSize || 48));
      let vx = 0;
      let vy = 0;
      if (keysDown.has('a') || keysDown.has('arrowleft')) vx -= 1;
      if (keysDown.has('d') || keysDown.has('arrowright')) vx += 1;
      if (keysDown.has('w') || keysDown.has('arrowup')) vy -= 1;
      if (keysDown.has('s') || keysDown.has('arrowdown')) vy += 1;
      if (vx !== 0 || vy !== 0) {
        exp.camera.x += vx * speed * dt;
        exp.camera.y += vy * speed * dt;
        clampCamera(exp, rect.width, rect.height);
      }
    }

    const result = renderMapCanvas(
      ctx,
      rect.width,
      rect.height,
      exp,
      hoverTile,
      ts / 1000,
      app.mapTravel,
      dragState?.scope === 'bar' ? dragState : null,
      app.rivalTravel
    );
    if (minimapCtx && minimapCanvas) {
      renderMapMinimap(minimapCtx, minimapCanvas.width, minimapCanvas.height, exp, rect.width, rect.height, app.rivalTravel);
    }
    if (castleSceneCanvas && modalCastleForScene) {
      renderCastleSceneCanvas(
        castleSceneCanvas,
        modalCastleForScene,
        app.castleSelectedBuilding || 'town_hall',
        ts / 1000,
        hoveredCastleBuildingKey
      );
    }
    lastMetrics = result.metrics;
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('mousedown', onCanvasMouseDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('dragover', onCanvasDragOver);
    canvas.removeEventListener('dragleave', onCanvasDragLeave);
    canvas.removeEventListener('drop', onCanvasDrop);
    window.removeEventListener('mousemove', onWindowMouseMove);
    window.removeEventListener('mouseup', onWindowMouseUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    if (minimapCanvas) {
      minimapCanvas.removeEventListener('mousedown', onMinimapDown);
      window.removeEventListener('mousemove', onMinimapMove);
      window.removeEventListener('mouseup', onMinimapUp);
    }
  };
}
