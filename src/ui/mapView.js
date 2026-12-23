import {
  ALL_CREATURE_SPEC_IDS,
  BACKPACK_SIZE,
  BELT_SIZE,
  HUMAN_CASTLE_UNIT_IDS,
  INVESTABLE_STATS,
  ITEM_SLOTS,
  MAX_EXPEDITION_UNITS,
  OBJECT_TYPES,
  ROLES,
  SUPPORT_UNIT_TYPES,
  getCreatureSpecMeta,
  getCreatureTemplate,
  getStackSizeLabel,
} from '../logic/constants.js';
import { calcHeroPower, calcSquadPower, getHeroCurrentHp, getHeroCurrentMp, getHeroTotalStats, xpToNextLevel } from '../logic/formulas.js';
import { formatItemStats } from '../logic/items.js';
import { formatEnemyGroupComposition, getCalendarDate, getEnemyThreatInfo } from '../logic/mapGen.js';
import {
  getActiveSquad,
  getCapturedCastles,
  getCapturedMines,
  getGarrisonedHeroes,
  getSquadAt,
  getSquadSlots,
} from '../logic/mapLogic.js';
import {
  AURA_CATALOG,
  AURA_IDS,
  COMBAT_SKILL_CATALOG,
  GLOBAL_SKILL_CATALOG,
  GLOBAL_SKILL_IDS,
  MELEE_DEBUFF_MODES,
  RANGED_MODES,
  SPELL_CATALOG,
  SPELL_IDS,
  getAbilityRequirement,
  getAuraRadius,
  getPerkUpgradeCost,
  getRangedAreaSize,
  getRangedModeBase,
  getSpellTierName,
  getSquadBestCreatureSpec,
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
import { esc } from './dom.js';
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
    forest: 'Лес (1.5 ОД)',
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
      text += obj.captured
        ? ` · Ваш замок «${obj.label}» ур.${obj.level}${obj.garrisonHero ? ` (гарнизон: ${obj.garrisonHero.name})` : ''}`
        : ` · Замок «${obj.label}» (${comp})`;
    } else if (obj.type === OBJECT_TYPES.MINE) {
      text += obj.captured
        ? ` · Ваша шахта «${obj.label}» (+${obj.income} зол./ход)`
        : ` · ${obj.label} (захватить: +${obj.income} зол./ход)`;
    } else if (obj.type === OBJECT_TYPES.DWELLING) {
      text += ` · ${obj.label} (${obj.unitName}: ${obj.stock || 0} ед., +${obj.weeklyGrowth || 2}/нед.)`;
    } else if (obj.type === OBJECT_TYPES.SHRINE) {
      text += obj.visited
        ? ` · ${obj.label} (посещено)`
        : ` · ${obj.label}: ${obj.desc}`;
    } else if (obj.type === OBJECT_TYPES.GOLD_PILE && !obj.collected) {
      text += ` · ${obj.label} (+${obj.gold} зол.)`;
    } else if (obj.type === OBJECT_TYPES.CHEST && !obj.opened) {
      text += ` · ${obj.label}`;
    } else if (obj.type === OBJECT_TYPES.ALTAR) {
      text += ` · Алтарь найма поддержки`;
    } else if (obj.type === OBJECT_TYPES.PORTAL) {
      text += ` · Портал выхода в таверну`;
    }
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
  const needXp = xpToNextLevel(selHero.level);
  const xpPct = Math.min(100, Math.round(((selHero.xp || 0) / needXp) * 100));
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
        ${hasReal ? `draggable="true" data-item-drag="doll" data-drag-hero="${esc(selHero.id)}" data-drag-slot="${esc(slotMeta.key)}" data-drag-item-slot="${esc(selHero[slotMeta.key].slot || '')}"` : ''}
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

  return `
    <div class="homm-pane-head">
      <div>
        <strong class="gold" style="font-size:15px;">${esc(selHero.name)}</strong>
        <span class="muted tabular" style="font-size:11.5px;margin-left:6px;">ур. ${selHero.level} · <span style="color:${esc(role.color)};">${esc(role.name)}</span> · Сила ${hPower}</span>
      </div>
      <span class="tabular soft" style="font-size:11.5px;">ОЗ ${hpNow}/${stats.hp} · MP ${mpNow}/${stats.mp}</span>
    </div>
    <div class="xp-bar" style="margin-bottom:4px;flex-shrink:0;"><div style="width:${xpPct}%;"></div></div>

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

    <div class="modal-actions" style="justify-content:flex-end;margin-top:4px;flex-shrink:0;">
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
  const reqBadge = locked
    ? `<span class="prog-req-badge">С ур. ${req.requiredLevel}</span>`
    : '';
  const tierBadge = rankTag
    ? `<span class="prog-tier-tag">Ранг ${rankTag}</span>`
    : '';
  return `
    <div class="prog-row homm-prog-row ${locked ? 'locked' : ''}">
      <div class="prog-row-info">
        <div class="prog-row-title">
          <span style="display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;">
            <span ${accentColor ? `style="color:${esc(accentColor)};"` : ''}>${esc(title)}</span>
            ${tierBadge}
            ${reqBadge}
          </span>
          <strong class="tabular ${rank > 0 ? 'gold' : 'muted'}">Ур. ${rank}</strong>
        </div>
        <div class="prog-row-sub">${esc(desc)}</div>
      </div>
      <button
        type="button"
        class="btn-sm perk-plus ${canClick ? 'btn-primary' : ''}"
        data-modal-invest-perk="${esc(hero.id)}:${esc(branchId)}"
        ${canClick ? '' : 'disabled'}
        title="${locked ? `Требуется уровень героя ≥ ${req.requiredLevel}` : `Повысить за ${cost} оч. развития`}"
      >${cost > 1 ? `+${cost}` : '+'}</button>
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

    const skillRowsHtml = [
      ...meleeCombatSkills.map((sk) =>
        renderHeroProgRow(selHero, { branchId: `combat:${sk.id}`, title: sk.name, desc: sk.desc, rank: p.combatSkills?.[sk.id] || 0, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable)
      ),
      ...Object.values(MELEE_DEBUFF_MODES).map((m) =>
        renderHeroProgRow(selHero, { branchId: `melee:${m.id}`, title: m.name, desc: m.desc, rank: p.meleeSkills?.[m.id] || 0, accentColor: m.color, tierRank: m.tierRank || 1 }, showUnavailable)
      ),
      ...rangedCombatSkills.map((sk) =>
        renderHeroProgRow(selHero, { branchId: `combat:${sk.id}`, title: sk.name, desc: sk.desc, rank: p.combatSkills?.[sk.id] || 0, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable)
      ),
      ...Object.values(RANGED_MODES).map((m) => {
        const sz = getRangedAreaSize(m);
        const areaNote = getRangedModeBase(m) === 'line' ? `линия ${sz} г.` : `радиус ${sz} г.`;
        return renderHeroProgRow(selHero, { branchId: `ranged:${m.id}`, title: m.name, desc: `${m.desc} (${areaNote})`, rank: p.rangedSkills?.[m.id] || 0, tierRank: m.tierRank || 1 }, showUnavailable);
      }),
      ...SPELL_IDS.map((id) => {
        const sp = SPELL_CATALOG[id];
        const lv = p.spells?.[sp.id] || 0;
        const name = lv > 0 ? getSpellTierName(sp.id, lv) : getSpellTierName(sp.id, 1);
        return renderHeroProgRow(selHero, { branchId: `spell:${sp.id}`, title: name, desc: sp.desc, rank: lv, accentColor: sp.color, tierRank: sp.tierRank || 1 }, showUnavailable);
      }),
      ...AURA_IDS.map((id) => {
        const au = AURA_CATALOG[id];
        const lv = p.auras?.[au.id] || 0;
        const rad = getAuraRadius({ ...au, rank: Math.max(1, lv) });
        return renderHeroProgRow(selHero, { branchId: `aura:${au.id}`, title: au.name, desc: `${au.desc} (фикс. радиус ${rad} г.)`, rank: lv, accentColor: au.color, tierRank: au.tierRank || 1 }, showUnavailable);
      }),
      ...GLOBAL_SKILL_IDS.map((id) => {
        const sk = GLOBAL_SKILL_CATALOG[id];
        const lv = p.globalSkills?.[id] || 0;
        const bonusNote = lv > 0 ? `сейчас +${lv * sk.perRank}` : `на ур.1 +${sk.perRank}`;
        return renderHeroProgRow(selHero, { branchId: `global:${id}`, title: sk.name, desc: `${sk.desc} (${bonusNote})`, rank: lv, accentColor: sk.color, tierRank: sk.tierRank || 1 }, showUnavailable);
      }),
      ...ALL_CREATURE_SPEC_IDS.map((id) => {
        const meta = getCreatureSpecMeta(id);
        if (!meta) return '';
        const lv = p.creatureSpecs?.[id] || 0;
        const hLv = Math.max(1, Number(selHero.level || 1));
        const statPct = Math.round((lv || 1) * (6 + hLv * 2));
        const outPct = Math.round((lv || 1) * (6 + hLv * 1));
        const inPct = Math.min(60, Math.round((lv || 1) * (4 + hLv * 0.8)));
        const cost = getPerkUpgradeCost(selHero, `spec:${id}`);
        const rankNum = meta.tierRank || meta.creatureLevel || 1;
        const minLvNote = meta.requiredHeroLevel > 1 ? `герой ≥ ${meta.requiredHeroLevel}` : 'с 1 ур.';
        const desc =
          meta.kind === 'wandering'
            ? `Ранг ${rankNum} (${minLvNote}) · ${cost} оч./ур. · +${outPct}% урон / -${inPct}% получ.`
            : `${meta.desc || meta.role} · ранг ${rankNum} (${minLvNote}) · ${cost} оч./ур. · ${lv > 0 ? `+${statPct}%` : `+${statPct}% на ур.1`} (+2%/ур. героя)`;
        return renderHeroProgRow(selHero, { branchId: `spec:${id}`, title: meta.name, desc, rank: lv, accentColor: meta.color }, showUnavailable);
      }),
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

      <div class="homm-sec-label">Характеристики</div>
      <div class="homm-stats-grid">
        ${INVESTABLE_STATS.map((st) => {
          const val = stats[st.id];
          const inv = selHero.bonusStats?.[st.id] || 0;
          return `
            <div class="homm-stat-cell">
              <div style="min-width:0;">
                <div class="homm-stat-top">
                  <span>${esc(st.name)}</span>
                  <strong class="gold tabular">${val}</strong>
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
      </div>

      <div class="homm-sec-label" style="margin-top:8px;">Способности, магия и специализации</div>
      <div class="homm-skills-list scroll-y">
        ${skillRowsHtml || `<div class="muted" style="font-size:12px;padding:12px;text-align:center;">Изученных навыков пока нет. Нажмите «Показать все».</div>`}
      </div>
    `;
  } else if (selSupport) {
    const tpl = getCreatureTemplate(selSupport.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
    const count = Math.max(1, Number(selSupport.count || 1));
    const bestSpec = getSquadBestCreatureSpec(squad.heroes || [], selSupport.typeId);
    const specMult = 1 + (bestSpec.statPct || 0);
    const specPct = Math.round((bestSpec.statPct || 0) * 100);
    const skillPct = Math.round((bestSpec.skillPct || 0) * 100);

    leftPaneHtml = renderSupportArtPaneHtml(selSupport, squad.heroes || []);

    rightPaneHtml = `
      <div class="homm-sec-label">Характеристики стека</div>
      <div class="homm-sup-stats tabular">
        <div class="homm-sup-stat"><span>Количество</span><strong class="gold">×${count}</strong></div>
        <div class="homm-sup-stat"><span>Здоровье (ед.)</span><strong>${Math.round(tpl.hp * specMult)}${specPct > 0 ? ` <span class="emerald" style="font-size:10px;">+${specPct}%</span>` : ''}</strong></div>
        <div class="homm-sup-stat"><span>Атака</span><strong>${Math.round((tpl.atk ?? 10) * specMult)}</strong></div>
        <div class="homm-sup-stat"><span>Защита</span><strong>${Math.round((tpl.def ?? 8) * specMult)}</strong></div>
        <div class="homm-sup-stat"><span>Скорость</span><strong>${tpl.spd ?? 8}</strong></div>
        <div class="homm-sup-stat"><span>Специализация</span><strong class="emerald">${bestSpec.rank > 0 ? `Ур. ${bestSpec.rank} (+${specPct}%)` : 'База'}</strong></div>
      </div>
      ${
        bestSpec.rank > 0
          ? `<div class="muted" style="font-size:11.5px;margin-top:6px;">
               Макс. бонус отряда: <strong class="gold">${esc(bestSpec.heroName)}</strong> (ур. ${bestSpec.heroLevel}) — статы +${specPct}%, умение +${skillPct}% (не стакается).
             </div>`
          : `<div class="muted" style="font-size:11.5px;margin-top:6px;">
               Бонус специализации зависит от уровня героя и не стакается между героями в отряде.
             </div>`
      }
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

export function renderMapView(container, app, actions) {
  const exp = app.expedition;
  const activeSquad = getActiveSquad(exp);
  const date = getCalendarDate(exp.turn);
  const currentTile = exp.tiles[activeSquad.y][activeSquad.x];
  const currentObj = currentTile.object;
  const capturedCastles = getCapturedCastles(exp);
  const capturedMines = getCapturedMines(exp);
  const garrisonedList = getGarrisonedHeroes(exp);
  const maxSupport = Math.max(activeSquad.supportUnits.length, Math.max(0, MAX_EXPEDITION_UNITS - activeSquad.heroes.length));
  const modalSquad = app.squadModalSquadId
    ? (exp.squads || []).find((s) => s.id === app.squadModalSquadId) || null
    : null;
  const hasQueuedPath = Boolean(activeSquad.queuedPath && activeSquad.queuedPath.length > 0);
  const sizeBadge = exp.sizeLabel || `${exp.cols}×${exp.rows}`;

  let contextualHtml = '';
  if (currentObj && currentObj.type === OBJECT_TYPES.ALTAR) {
    contextualHtml = `
      <div class="action-card">
        <div class="gold" style="font-weight:700;">Алтарь союзников</div>
        <div class="muted" style="font-size:11.5px;">Юниты поддержки усиливают героев аурами и ослабляют врагов.</div>
        <div class="slot-strip">
          ${currentObj.offers
            .map((o) => {
              const disabled = activeSquad.supportUnits.length >= maxSupport || exp.localGold < o.cost;
              return `
                <div class="mini-item">
                  <div class="mini-item-main">
                    <div class="mini-item-title">${esc(o.name)}</div>
                    <div class="mini-item-sub">${esc(o.role)} · ${o.cost} зол.</div>
                  </div>
                  <button type="button" class="btn-sm" data-hire-support="${esc(o.unitTypeId)}" ${disabled ? 'disabled' : ''}>
                    Нанять
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  } else if (currentObj && currentObj.type === OBJECT_TYPES.DWELLING) {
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
    const orderedIds = HUMAN_CASTLE_UNIT_IDS.filter((id) => castleDwellings[id]);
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

    const castleResBonus = 1 + (currentObj.level >= 3 ? 1 : 0);
    contextualHtml = `
      <div class="action-card">
        <div class="emerald" style="font-weight:700;">${esc(currentObj.label)} (ур. ${currentObj.level})</div>
        <div class="soft" style="font-size:12px;">
          Доход: +${currentObj.income} зол., +${castleResBonus} дер., +${castleResBonus} мет./ход · +${currentObj.level * 5}% АТК, +${currentObj.level * 8}% ЗАЩ.
        </div>
        <button type="button" class="btn-sm btn-primary" data-upgrade-castle="${esc(currentObj.id)}" ${canUp ? '' : 'disabled'}>
          Улучшить замок (${currentObj.upgradeCost} зол.)
        </button>
        ${dwellingsHtml}
        ${garrisonHtml}
      </div>
    `;
  } else if (currentObj && currentObj.type === OBJECT_TYPES.PORTAL) {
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
            <div class="map-res-pill gold-pill" title="Золото экспедиции (тратится на замки, найм и улучшения)">
              <span class="map-res-dot gold"></span>
              <span class="map-res-label">Золото</span>
              <strong class="tabular gold">${exp.localGold}</strong>
            </div>
            <div class="map-res-pill" title="Дерево экспедиции">
              <span class="map-res-label">Дерево</span>
              <strong class="tabular" style="color:#c49a6c;">${exp.wood || 0}</strong>
            </div>
            <div class="map-res-pill" title="Металл экспедиции">
              <span class="map-res-label">Металл</span>
              <strong class="tabular" style="color:#a5b6c9;">${exp.metal || 0}</strong>
            </div>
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
                         <strong class="crimson">Чудища 7+: ${exp.goal.defeated || 0}/${exp.goal.total || 1}</strong>
                       </div>`
                    : `<div class="map-res-pill" style="border-color:rgba(78,168,109,0.5);">
                         <strong class="emerald">Цель: портал</strong>
                       </div>`
            }
          </div>
        </div>

        <div class="canvas-stage homm-canvas-well">
          <canvas id="map-canvas"></canvas>
          <div id="map-hover-tip" class="map-hover-tip">ЛКМ — путь · ПКМ по отряду — меню · Колесо — зум · WASD/тянуть — камера</div>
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
          <div class="homm3-res-grid tabular">
            <div class="homm3-res-cell" title="Золото карты">
              <svg class="homm3-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="#dfb350" stroke="#7a5416" stroke-width="1.4"/><circle cx="8" cy="8" r="3" fill="none" stroke="#fff3b0" stroke-width="1"/></svg>
              <strong class="gold">${exp.localGold}</strong>
            </div>
            <div class="homm3-res-cell" title="Захваченные замки">
              <svg class="homm3-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 14V7h2V4h2v2h4V4h2v3h2v7H9v-4H7v4H2z" fill="#8fb8e6" stroke="#2d4c73" stroke-width="1"/></svg>
              <span>${capturedCastles.length}</span>
            </div>
            <div class="homm3-res-cell" title="Захваченные шахты">
              <svg class="homm3-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l5-9 5 9H3z" fill="#a8b09a" stroke="#474d3d" stroke-width="1.1"/><circle cx="8" cy="9.5" r="1.8" fill="#f2ca6b"/></svg>
              <span>${capturedMines.length}</span>
            </div>
            <div class="homm3-res-cell" title="Дерево карты">
              <span class="homm3-cell-lbl" style="color:#c49a6c;">Д</span>
              <span>${exp.wood || 0}</span>
            </div>
            <div class="homm3-res-cell" title="Металл карты">
              <span class="homm3-cell-lbl" style="color:#a5b6c9;">М</span>
              <span>${exp.metal || 0}</span>
            </div>
          </div>
          ${
            garrisonedList.length > 0
              ? `<div class="homm3-garrison-note tabular">
                   Гарнизоны (${garrisonedList.length}): ЗАЩ +${Math.round(exp.capturedCastleBonusDef * 100)}% · рег +${Math.round((exp.capturedCastleRegenPct || 0) * 100)}%
                 </div>`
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

        <div class="homm3-roster-wrap">
          <div class="homm3-sub-head">
            <span>ОТРЯД · ${esc(activeSquad.name)}</span>
            <span class="tabular gold">${activeSquad.heroes.length + activeSquad.supportUnits.length}/${MAX_EXPEDITION_UNITS}</span>
          </div>
          <div class="sidebar-section scroll-y homm3-roster-scroll">
            <div class="homm3-roster-list">
              ${getSquadSlots(activeSquad)
                .filter(Boolean)
                .map((slot) => {
                  if (slot.kind === 'hero') {
                    const h = slot.data;
                    const free = h.perkPoints || 0;
                    const hStats = getHeroTotalStats(h);
                    const hHpNow = getHeroCurrentHp(h, hStats.hp);
                    const hMpNow = getHeroCurrentMp(h, hStats.mp);
                    const hpPct = Math.max(0, Math.min(100, Math.round((hHpNow / Math.max(1, hStats.hp)) * 100)));
                    const hpColor = hpPct >= 70 ? '#4ea86d' : hpPct >= 40 ? '#d9a441' : '#cf564f';
                    const open = app.mapPerkHeroId === h.id;
                    return `
                      <div class="homm3-unit-wrap">
                        <div class="homm3-unit-row ${open ? 'is-open' : ''}">
                          <button type="button" class="homm3-portrait-btn" data-open-squad-menu="${esc(activeSquad.id)}" data-open-squad-unit="hero:${esc(h.id)}" title="Открыть героя «${esc(h.name)}»">
                            <canvas width="38" height="44" data-sidebar-hero-canvas="${esc(h.id)}"></canvas>
                          </button>
                          <div class="homm3-unit-info" data-open-squad-menu="${esc(activeSquad.id)}" data-open-squad-unit="hero:${esc(h.id)}" title="Открыть героя">
                            <div class="homm3-unit-name-row">
                              <strong class="homm3-unit-name">${esc(h.name)}</strong>
                              <span class="homm3-lv-tag tabular">ур.${h.level}</span>
                            </div>
                            <div class="homm3-unit-sub tabular">ОЗ ${hHpNow}/${hStats.hp} · MP ${hMpNow}/${hStats.mp}</div>
                            <div class="homm3-hp-bar" title="Здоровье ${hHpNow}/${hStats.hp} (${hpPct}%)">
                              <div class="homm3-hp-fill" style="width:${hpPct}%;background:${hpColor};"></div>
                            </div>
                          </div>
                          <button type="button" class="homm3-action-btn ${free > 0 ? 'has-points' : open ? 'is-active' : ''}" data-map-toggle-perk="${esc(h.id)}" title="${free > 0 ? `Свободно очков: ${free}` : 'Перки героя'}">
                            ${free > 0 ? `+${free}` : 'П'}
                          </button>
                        </div>
                        ${open ? renderPerkDrawerHtml(h, 'map') : ''}
                      </div>
                    `;
                  }
                  const su = slot.data;
                  const tpl = getCreatureTemplate(su.typeId) || SUPPORT_UNIT_TYPES.banner_guard;
                  const bestSpec = getSquadBestCreatureSpec(activeSquad.heroes || [], su.typeId);
                  const specPct = Math.round((bestSpec.statPct || 0) * 100);
                  return `
                    <div class="homm3-unit-wrap">
                      <div class="homm3-unit-row homm3-support-row">
                        <button type="button" class="homm3-portrait-btn" style="border-color:${esc(tpl.color || '#c89a44')}88;" data-open-squad-menu="${esc(activeSquad.id)}" data-open-squad-unit="support:${esc(su.id)}" title="Осмотр «${esc(tpl.name)}»">
                          <canvas width="38" height="44" data-sidebar-support-canvas="${esc(su.typeId)}"></canvas>
                          <span class="homm3-stack-badge tabular">×${Number(su.count || 1)}</span>
                        </button>
                        <div class="homm3-unit-info" data-open-squad-menu="${esc(activeSquad.id)}" data-open-squad-unit="support:${esc(su.id)}" title="Осмотр стека">
                          <div class="homm3-unit-name-row">
                            <strong class="homm3-unit-name" style="color:${esc(tpl.color || '#f2ca6b')};">${esc(tpl.name)}</strong>
                          </div>
                          <div class="homm3-unit-sub">${esc(tpl.skillName || tpl.role || 'существо')}${specPct > 0 ? ` · <span class="emerald">+${specPct}%</span>` : ''}</div>
                        </div>
                        <button type="button" class="homm3-dismiss-btn" data-dismiss-support="${esc(su.id)}" title="Отпустить стек">×</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>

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
              <span>След. ход</span>
            </button>
            <button type="button" class="homm3-retreat-btn" data-action="abort-expedition" title="Отступить в таверну">
              Отступить
            </button>
          </div>
        </div>
      </aside>
    </div>
    ${app.lootModal ? renderLootModalHtml(exp, activeSquad, app) : modalSquad ? renderSquadMenuModalHtml(exp, modalSquad, app) : ''}
  `;

  // Рисуем мини-спрайты героев и существ в нижней ленте и модальном меню отряда
  const paintHeroMini = (el, heroId) => {
    const hero = (exp.squads || []).flatMap((s) => s.heroes || []).find((h) => h.id === heroId);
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
  container.querySelector('[data-action="end-turn"]')?.addEventListener('click', () => actions.endMapTurn());
  container.querySelector('[data-action="continue-path"]')?.addEventListener('click', () => actions.continueQueuedPath());
  container.querySelector('[data-action="abort-expedition"]')?.addEventListener('click', () => actions.abortExpedition());
  container.querySelector('[data-action="extract-portal"]')?.addEventListener('click', () => actions.extractViaPortal());
  container.querySelector('[data-action="open-active-squad-menu"]')?.addEventListener('click', () => actions.openSquadMenu(activeSquad.id));
  container.querySelectorAll('[data-action="center-camera"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.centerCameraOnSquad());
  });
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
      itemDrag = {
        sourceKind,
        sourceHeroId,
        sourceSlot,
        itemSlot,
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
      const sel = container.querySelector('#garrison-hero-select');
      const heroId = sel ? sel.value : activeSquad.heroes[0]?.id;
      actions.assignGarrison(btn.getAttribute('data-assign-garrison'), heroId);
    });
  });
  container.querySelectorAll('[data-retrieve-garrison]').forEach((btn) => {
    btn.addEventListener('click', () => actions.retrieveGarrison(btn.getAttribute('data-retrieve-garrison')));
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
    } else if (e.code === 'Space' && !app.squadModalSquadId) {
      e.preventDefault();
      actions.centerCameraOnSquad();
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
      dragState?.scope === 'bar' ? dragState : null
    );
    if (minimapCtx && minimapCanvas) {
      renderMapMinimap(minimapCtx, minimapCanvas.width, minimapCanvas.height, exp, rect.width, rect.height);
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
