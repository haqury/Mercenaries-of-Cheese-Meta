import {
  BASE_HIRE_PRICE,
  BASE_SLOT_PRICE,
  ITEM_SLOTS,
  MAX_ACTIVE_SQUAD,
  MAX_EXPEDITION_UNITS,
  ROLES,
  SUPPORT_TYPE_IDS,
  SUPPORT_UNIT_TYPES,
} from '../logic/constants.js';
import {
  calcHeroPower,
  calcSquadPower,
  getHeroTotalStats,
  xpToNextLevel,
} from '../logic/formulas.js';
import { formatItemStats, getRarityOrder } from '../logic/items.js';
import { matchRivals } from '../logic/pvp.js';
import { calcTavernCastlePostYield } from '../perks.js';
import { drawHeroPortraitSprite } from '../sprites.js';
import {
  ARMOR_LABELS,
  ARMOR_STAT_BONUSES,
  ARMOR_TYPES,
  HELMET_LABELS,
  HELMET_STAT_BONUSES,
  HELMET_TYPES,
  MOUNT_LABELS,
  MOUNT_STAT_BONUSES,
  MOUNT_TYPES,
  OFFHAND_LABELS,
  OFFHAND_TYPES,
  WEAPON_LABELS,
  WEAPON_TYPES,
  getHeroSpecSlots,
  isTwoHandedWeapon,
  normalizeHeroVisualEquipment,
  resolveStartingSpecUnits,
} from '../state.js';
import { esc } from './dom.js';
import { bindPerkDrawerEvents, renderPerkDrawerHtml } from './perkPanel.js';

function formatBonusHint(bonus) {
  if (!bonus) return '';
  const parts = [];
  if (bonus.hp) parts.push(`+${bonus.hp} ОЗ`);
  if (bonus.def) parts.push(`+${bonus.def} ЗАЩ`);
  if (bonus.mag) parts.push(`+${bonus.mag} МАГ`);
  if (bonus.spd) parts.push(`+${bonus.spd} СКР`);
  if (bonus.healBonus) parts.push(`+${bonus.healBonus} ЛЕЧ`);
  if (bonus.moveRange) parts.push(`+${bonus.moveRange} ход`);
  return parts.join(', ');
}

function renderHelmetIconSvg(helmetType) {
  switch (helmetType) {
    case 'knight_helm':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.8 0 6.5 2.7 6.5 6.8v4.2c0 2.5-1.5 4.8-3.8 6L12 21l-2.7-1.5c-2.3-1.2-3.8-3.5-3.8-6V9.3C5.5 5.2 8.2 2.5 12 2.5z" fill="#9ea7b0" stroke="#2c3238" stroke-width="1.4"/><path d="M8 11h8M12 6.5v10" stroke="#262b30" stroke-width="1.5" stroke-linecap="round"/><path d="M12 2.5c1.8-.9 3.6-.5 4.7.8" fill="none" stroke="#c94b45" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'hood':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c4.6 0 7.6 3.5 7.6 8.3 0 4.4-2.1 7.8-4.5 9.2L12 18.4l-3.1 2.1c-2.4-1.4-4.5-4.8-4.5-9.2C4.4 6.5 7.4 3 12 3z" fill="#3a7d58" stroke="#183827" stroke-width="1.4"/><path d="M12 6.8c2.4 0 4 2.1 4 4.8 0 2.4-1.3 4.3-4 5.2-2.7-.9-4-2.8-4-5.2 0-2.7 1.6-4.8 4-4.8z" fill="#1e2420"/></svg>`;
    case 'circlet':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 14.5c2.2-2.5 5-3.7 7.8-3.7s5.6 1.2 7.8 3.7l-1.3 2.5c-2-1.8-4.2-2.6-6.5-2.6s-4.5.8-6.5 2.6z" fill="#d9b25a" stroke="#5e4314" stroke-width="1.2"/><polygon points="12,6.5 14.8,11.2 12,14.8 9.2,11.2" fill="#70b8ff" stroke="#1f3e61" stroke-width="1.2"/></svg>`;
    case 'leather_cap':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13.5C5 8.5 8 5 12 5s7 3.5 7 8.5v2.2c-1.8 1.2-4.2 1.8-7 1.8s-5.2-.6-7-1.8z" fill="#8b5e3c" stroke="#3b2616" stroke-width="1.4"/><path d="M4.5 14.2c2.1 1.3 4.7 1.9 7.5 1.9s5.4-.6 7.5-1.9" fill="none" stroke="#c8a26d" stroke-width="1.6" stroke-linecap="round"/><path d="M12 5.2v9" stroke="#5a3b22" stroke-width="1.1"/></svg>`;
    case 'open_helm':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.2C5.5 7.4 8.3 4 12 4s6.5 3.4 6.5 8.2V17l-2.6 2-1.6-5.2h-4.6L8.1 19l-2.6-2z" fill="#a8b1ba" stroke="#2c3238" stroke-width="1.4"/><path d="M12 4v6.5" stroke="#d9b45d" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    default:
      return '';
  }
}

export function getSlotPrice(save) {
  const extra = Math.max(0, save.tavernSlots - 4);
  return Math.round(BASE_SLOT_PRICE * Math.pow(1.42, extra));
}

export function getHirePrice(save) {
  return Math.round(BASE_HIRE_PRICE + Math.max(0, save.heroes.length - 3) * 28);
}

export function renderTavernView(container, app, actions) {
  const save = app.save;
  const activeHeroes = save.heroes.filter((h) => save.activeHeroIds.includes(h.id));
  const focusedHero =
    save.heroes.find((h) => h.id === app.focusedHeroId) || activeHeroes[0] || save.heroes[0];
  if (focusedHero) app.focusedHeroId = focusedHero.id;

  const specSlots = getHeroSpecSlots(activeHeroes);
  const specCap = Math.max(0, MAX_EXPEDITION_UNITS - activeHeroes.length);
  const specPreviewUnits = resolveStartingSpecUnits(activeHeroes, save.creatureReserve, false, specCap);
  const squadPower = calcSquadPower(activeHeroes);
  const expeditionPower =
    specPreviewUnits.length > 0 ? calcSquadPower(activeHeroes, specPreviewUnits) : squadPower;
  const postYield = calcTavernCastlePostYield(save.heroes);

  const slotPrice = getSlotPrice(save);
  const hirePrice = getHirePrice(save);
  const canHire = save.heroes.length < save.tavernSlots && save.metaGold >= hirePrice;
  const canBuySlot = save.metaGold >= slotPrice;

  const invFilter = app.inventoryFilter || 'all';
  const filteredItems = save.inventory
    .filter((it) => invFilter === 'all' || it.slot === invFilter)
    .sort((a, b) => getRarityOrder(b.rarity) - getRarityOrder(a.rarity) || b.level - a.level);

  const matchedRivals = matchRivals(save.pvpRivals, squadPower.total, save.pvpTolerance);
  const maxRivalPower = save.pvpRivals.reduce((m, r) => Math.max(m, r.power), 0);
  const minRivalPower = save.pvpRivals.reduce((m, r) => Math.min(m, r.power), Infinity);

  const postCreatureText = Object.entries(postYield.creatures)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${SUPPORT_UNIT_TYPES[id]?.name || id} +${n}`)
    .join(', ');

  const deploySummary =
    specPreviewUnits.length > 0
      ? Object.entries(
          specPreviewUnits.reduce((acc, u) => {
            acc[u.typeId] = (acc[u.typeId] || 0) + 1;
            return acc;
          }, {})
        )
          .map(([id, n]) => `${SUPPORT_UNIT_TYPES[id]?.name || id} ×${n}`)
          .join(', ')
      : '';

  container.innerHTML = `
    <div class="tavern-layout">
      <!-- Левая колонка: Герои таверны -->
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">Герои таверны</h2>
          <div class="muted tabular" style="font-size:12px;">
            Слоты: <strong class="soft">${save.heroes.length}/${save.tavernSlots}</strong>
            · Отряд: <strong class="gold">${activeHeroes.length}/${MAX_ACTIVE_SQUAD}</strong>
          </div>
        </div>
        <div class="panel-body scroll-y" style="flex:1;">
          <div class="roster-list">
            ${save.heroes
              .map((h) => {
                normalizeHeroVisualEquipment(h);
                const role = ROLES[h.role] || ROLES.warrior;
                const stats = getHeroTotalStats(h);
                const power = calcHeroPower(h);
                const needXp = xpToNextLevel(h.level);
                const xpPct = Math.min(100, Math.round(((h.xp || 0) / needXp) * 100));
                const isSelected = save.activeHeroIds.includes(h.id);
                const isFocused = focusedHero && focusedHero.id === h.id;
                const isPosted = Boolean(h.postedInCastle);
                const isPerkOpen = app.expandedPerkHeroId === h.id;
                const freePerks = h.perkPoints || 0;
                const helmVal = h.helmet?.helmetType || '';
                const helmHint = helmVal ? formatBonusHint(HELMET_STAT_BONUSES[helmVal]) : '';
                const helmTitle = helmVal
                  ? `Шлем: ${HELMET_LABELS[helmVal] || helmVal}${helmHint ? ` (${helmHint})` : ''}`
                  : '';
                return `
                  <article class="hero-card ${isSelected ? 'selected' : ''} ${isPosted ? 'posted' : ''} ${isFocused ? 'focused' : ''}" data-hero-id="${esc(h.id)}">
                    <div class="hero-portrait-wrap">
                      <canvas width="112" height="112" style="width:56px;height:56px;" data-portrait-id="${esc(h.id)}"></canvas>
                      ${
                        helmVal
                          ? `<span class="hero-helmet-badge" title="${esc(helmTitle)}" aria-label="${esc(helmTitle)}">${renderHelmetIconSvg(helmVal)}</span>`
                          : ''
                      }
                    </div>
                    <div style="min-width:0;">
                      <div class="hero-info-top">
                        <span class="hero-name">${esc(h.name)}</span>
                        <span class="mono gold" style="font-size:12px;">Сила ${power}</span>
                      </div>
                      <div class="hero-subline tabular">
                        ${esc(role.name)} · Ур. ${h.level} · Опыт ${h.xp || 0}/${needXp}
                        ${isPosted ? ' · <span class="sapphire">На посту в замке</span>' : ''}
                      </div>
                      <div class="hero-stats-line tabular">
                        <span>ОЗ ${stats.hp}</span>
                        <span>АТК ${stats.atk}</span>
                        <span>ЗАЩ ${stats.def}</span>
                        <span>МАГ ${stats.mag}</span>
                        <span>СКР ${stats.spd}</span>
                        ${stats.healBonus > 0 ? `<span>ЛЕЧ ${stats.healBonus}</span>` : ''}
                      </div>
                      <div class="xp-bar"><div style="width:${xpPct}%;"></div></div>
                    </div>
                    <div class="hero-card-actions">
                      <div class="hero-action-row">
                        <button type="button" class="btn-sm ${isSelected ? 'btn-active' : ''}" data-toggle-hero="${esc(h.id)}" ${isPosted ? 'disabled title="Снимите героя с поста в замке"' : ''}>
                          ${isSelected ? 'В отряде' : 'Взять'}
                        </button>
                      </div>
                      <div class="hero-action-row">
                        <button type="button" class="btn-sm ${freePerks > 0 ? 'btn-primary' : isPerkOpen ? 'btn-active' : 'btn-ghost'}" data-toggle-perks="${esc(h.id)}">
                          Перки${freePerks > 0 ? ` (${freePerks})` : ''}
                        </button>
                        <button type="button" class="btn-sm btn-ghost" data-focus-hero="${esc(h.id)}">
                          ${isFocused ? 'Выбран' : 'Экип.'}
                        </button>
                      </div>
                      ${
                        !isSelected
                          ? `<button type="button" class="btn-sm ${isPosted ? 'btn-active' : 'btn-ghost'}" data-toggle-post="${esc(h.id)}">
                               ${isPosted ? 'С поста' : 'На пост'}
                             </button>`
                          : ''
                      }
                    </div>
                    <div class="equip-grid">
                      ${['weapon', 'armor', 'trinket']
                        .map((slotKey) => {
                          const item = h.equipment?.[slotKey];
                          const slotName = ITEM_SLOTS[slotKey]?.name || slotKey;
                          return `
                            <div class="equip-slot" title="${item ? esc(item.name + ' (' + formatItemStats(item) + ')') : 'Пустой слот'}">
                              <span class="equip-slot-label">${esc(slotName.slice(0, 3))}.</span>
                              ${
                                item
                                  ? `<span class="equip-slot-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                                     <button type="button" class="btn-ghost" style="padding:0 3px;font-size:11px;" data-unequip="${esc(h.id)}:${slotKey}" title="Снять">×</button>`
                                  : `<span class="equip-slot-name muted">—</span>`
                              }
                            </div>
                          `;
                        })
                        .join('')}
                    </div>
                    ${(() => {
                      normalizeHeroVisualEquipment(h);
                      const mainWep = h.mainHand?.weaponType || '';
                      const offItem = h.offHand?.itemType || '';
                      const armorVal = h.armor?.armorType || '';
                      const helmVal = h.helmet?.helmetType || '';
                      const mountVal = h.mount?.mountType || '';
                      const twoHanded = isTwoHandedWeapon(h.mainHand?.weaponType);
                      return `
                        <div class="visual-loadout-grid">
                          <label class="visual-slot-ctrl">
                            <span>Рука</span>
                            <select data-visual-slot="${esc(h.id)}:mainHand">
                              <option value="" ${mainWep === '' ? 'selected' : ''}>Нет</option>
                              ${WEAPON_TYPES.map((wt) => {
                                const label = WEAPON_LABELS[wt] || wt;
                                return `<option value="${esc(wt)}" ${mainWep === wt ? 'selected' : ''}>${esc(label)}</option>`;
                              }).join('')}
                            </select>
                          </label>
                          <label class="visual-slot-ctrl ${twoHanded ? 'is-locked' : ''}">
                            <span>Вторая</span>
                            <select data-visual-slot="${esc(h.id)}:offHand" ${twoHanded ? 'disabled title="Занято двуручным оружием"' : ''}>
                              ${
                                twoHanded
                                  ? `<option value="" selected>Двуручное</option>`
                                  : `<option value="" ${offItem === '' ? 'selected' : ''}>Нет</option>` +
                                    OFFHAND_TYPES.map((ot) => {
                                      const label = OFFHAND_LABELS[ot] || ot;
                                      return `<option value="${esc(ot)}" ${offItem === ot ? 'selected' : ''}>${esc(label)}</option>`;
                                    }).join('')
                              }
                            </select>
                          </label>
                          <label class="visual-slot-ctrl" title="${esc(mountVal ? formatBonusHint(MOUNT_STAT_BONUSES[mountVal]) : 'Пеший герой')}">
                            <span>Верхом</span>
                            <select data-visual-slot="${esc(h.id)}:mount">
                              <option value="" ${mountVal === '' ? 'selected' : ''}>Пеший</option>
                              ${MOUNT_TYPES.map((mt) => {
                                const label = MOUNT_LABELS[mt] || mt;
                                return `<option value="${esc(mt)}" ${mountVal === mt ? 'selected' : ''}>${esc(label)}</option>`;
                              }).join('')}
                            </select>
                          </label>
                          <label class="visual-slot-ctrl" title="${esc(formatBonusHint(ARMOR_STAT_BONUSES[armorVal]))}">
                            <span>Броня</span>
                            <select data-visual-slot="${esc(h.id)}:armor">
                              ${ARMOR_TYPES.map((at) => {
                                const label = ARMOR_LABELS[at] || at;
                                return `<option value="${esc(at)}" ${armorVal === at ? 'selected' : ''}>${esc(label)}</option>`;
                              }).join('')}
                            </select>
                          </label>
                          <label class="visual-slot-ctrl visual-slot-span2" title="${esc(helmVal ? formatBonusHint(HELMET_STAT_BONUSES[helmVal]) : 'Без шлема')}">
                            <span>Шлем</span>
                            <select data-visual-slot="${esc(h.id)}:helmet">
                              <option value="" ${helmVal === '' ? 'selected' : ''}>Без шлема</option>
                              ${HELMET_TYPES.map((ht) => {
                                const label = HELMET_LABELS[ht] || ht;
                                return `<option value="${esc(ht)}" ${helmVal === ht ? 'selected' : ''}>${esc(label)}</option>`;
                              }).join('')}
                            </select>
                          </label>
                        </div>
                      `;
                    })()}
                    ${isPerkOpen ? renderPerkDrawerHtml(h, 'tavern') : ''}
                  </article>
                `;
              })
              .join('')}
          </div>

          <div class="castle-post-box">
            <div class="castle-post-head">
              <span>Пост в замке и резерв существ</span>
              <span class="tabular muted" style="font-weight:400;">
                На посту: <strong class="sapphire">${postYield.postedCount}</strong>
              </span>
            </div>
            <div class="reserve-strip tabular">
              ${SUPPORT_TYPE_IDS.map((id) => {
                const tpl = SUPPORT_UNIT_TYPES[id];
                const cnt = save.creatureReserve?.[id] || 0;
                return `<span>${esc(tpl?.name || id)}: <strong class="${cnt > 0 ? 'emerald' : 'muted'}">${cnt}</strong></span>`;
              }).join('')}
            </div>
            <div class="muted tabular" style="font-size:11.5px;">
              ${
                postYield.postedCount > 0
                  ? `После выхода через портал: <strong class="gold">+${postYield.metaGold} мета-зол.</strong>${postCreatureText ? ` · ${esc(postCreatureText)}` : ''}`
                  : 'Назначьте свободного героя «На пост», чтобы получать мета-золото и существ после вылазки.'
              }
            </div>
            ${
              specSlots.totalBonusSlots > 0
                ? `<div class="soft" style="font-size:11.5px;">
                     Слоты специализации отряда: <strong class="gold">${specSlots.totalBonusSlots}</strong>
                     ${
                       deploySummary
                         ? ` · С 1 хода в поход: <strong class="emerald">${esc(deploySummary)}</strong> (из резерва)`
                         : ' · Резерв профильных существ пуст.'
                     }
                   </div>`
                : ''
            }
          </div>
        </div>
        <div class="tavern-footer-bar">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-sm" data-action="buy-slot" ${canBuySlot ? '' : 'disabled'}>
              +1 слот (${slotPrice} зол.)
            </button>
            <button type="button" class="btn-sm" data-action="hire-hero" ${canHire ? '' : 'disabled'}>
              Нанять героя (${hirePrice} зол.)
            </button>
          </div>
          <button type="button" class="btn-primary" data-action="start-expedition" ${activeHeroes.length >= 1 ? '' : 'disabled'}>
            На вылазку (${activeHeroes.length}${specPreviewUnits.length > 0 ? `+${specPreviewUnits.length}` : ''}/${MAX_EXPEDITION_UNITS})
          </button>
        </div>
      </section>

      <!-- Средняя колонка: Инвентарь таверны -->
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">Склад и экипировка</h2>
          <span class="muted tabular" style="font-size:12px;">${save.inventory.length} предм.</span>
        </div>
        <div style="padding:8px 14px 0;display:flex;flex-direction:column;gap:8px;">
          <div class="compact-row" style="font-size:12px;">
            <span class="muted">Цель экипировки:</span>
            <strong class="soft">${focusedHero ? esc(focusedHero.name) : '—'}</strong>
          </div>
          <div class="filter-row">
            ${[
              ['all', 'Все'],
              ['weapon', 'Оружие'],
              ['armor', 'Броня'],
              ['trinket', 'Артефакт'],
            ]
              .map(
                ([key, label]) =>
                  `<button type="button" class="filter-tab ${invFilter === key ? 'active' : ''}" data-inv-filter="${key}">${label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="panel-body scroll-y" style="flex:1;">
          ${
            filteredItems.length === 0
              ? `<div class="empty-state">Предметы не найдены. Добывайте экипировку в вылазках и выносите её через портал.</div>`
              : `<div class="item-list">
                  ${filteredItems
                    .map(
                      (item) => `
                        <div class="item-row">
                          <div class="item-row-top">
                            <span class="item-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                            <span class="item-meta tabular">Ур. ${item.level}</span>
                          </div>
                          <div class="item-meta">${esc(ITEM_SLOTS[item.slot]?.name || item.slot)} · ${esc(item.rarityName || '')}</div>
                          <div class="item-stats tabular">${esc(formatItemStats(item))}</div>
                          <div class="item-actions">
                            <button type="button" class="btn-sm btn-ghost" data-sell-item="${esc(item.id)}">
                              Продать (+${item.metaValue})
                            </button>
                            <button type="button" class="btn-sm" data-equip-item="${esc(item.id)}" ${focusedHero ? '' : 'disabled'}>
                              Надеть
                            </button>
                          </div>
                        </div>
                      `
                    )
                    .join('')}
                </div>`
          }
        </div>
      </section>

      <!-- Правая колонка: Прототип подбора PvP -->
      <section class="panel">
        <div class="panel-head">
          <h2 class="panel-title">Подбор PvP-арены</h2>
          <button type="button" class="btn-sm btn-ghost" data-action="reroll-pvp">Обновить</button>
        </div>
        <div class="panel-body scroll-y" style="flex:1;">
          <div class="rating-box">
            <div class="rating-big">
              <div>
                <div class="muted" style="font-size:11.5px;">Рейтинг отряда (PvP)</div>
                <div class="rating-value tabular">${squadPower.total}</div>
              </div>
              <div style="text-align:right;font-size:12px;">
                <div class="soft tabular">Диапазон соперников</div>
                <div class="mono muted">${minRivalPower === Infinity ? 0 : minRivalPower}–${maxRivalPower}</div>
              </div>
            </div>
            <div class="rating-breakdown tabular">
              <span>Сумма героев:</span>
              <span style="text-align:right;">${squadPower.sum}</span>
              <span>Штраф перекоса:</span>
              <span style="text-align:right;" class="${squadPower.skewPenalty > 0 ? 'crimson' : 'emerald'}">
                +${squadPower.skewPenalty}
              </span>
              <span>Макс / среднее:</span>
              <span style="text-align:right;">×${squadPower.skewRatio}</span>
              ${
                specPreviewUnits.length > 0
                  ? `<span>Вылазка с резервом:</span>
                     <span style="text-align:right;" class="emerald">${expeditionPower.total}</span>`
                  : ''
              }
            </div>
            ${
              squadPower.skewPenalty > 0
                ? `<div class="crimson" style="font-size:11.5px;margin-top:6px;">
                     Перекос силы в одного героя: нелинейный штраф завышает общий рейтинг отряда.
                   </div>`
                : ''
            }
          </div>

          <div class="slider-group">
            <div class="slider-label tabular">
              <span>Допустимая разница</span>
              <strong class="gold">±${save.pvpTolerance}</strong>
            </div>
            <input type="range" min="10" max="65" step="5" value="${save.pvpTolerance}" data-input="pvp-tolerance" />
          </div>

          <div class="divider"></div>

          <div class="compact-row" style="margin-bottom:6px;">
            <span class="soft" style="font-size:12.5px;font-weight:600;">Найденные соперники</span>
            <span class="muted tabular" style="font-size:12px;">${matchedRivals.length} из ${save.pvpRivals.length}</span>
          </div>

          ${
            activeHeroes.length === 0
              ? `<div class="empty-state">Выберите хотя бы одного героя для подбора PvP.</div>`
              : matchedRivals.length === 0
                ? `<div class="empty-state">
                     <div class="crimson" style="font-weight:600;margin-bottom:4px;">Соперники не найдены</div>
                     Рейтинг вашего отряда (${squadPower.total}) выше доступного диапазона даже при максимальной разнице ±65.
                     Снимите 1–2 героев из отряда слева, чтобы появился подходящий матч.
                   </div>`
                : `<div class="rival-list">
                     ${matchedRivals
                       .map(
                         (r) => `
                           <div class="rival-card">
                             <div class="rival-card-top">
                               <span class="rival-name">${esc(r.name)}</span>
                               <span class="mono gold" style="font-size:12px;">${r.power}</span>
                             </div>
                             <div class="muted tabular" style="font-size:11.5px;">
                               ${r.heroes.map((h) => `${(ROLES[h.role] || ROLES.warrior).name} ур.${h.level}`).join(', ')}
                               · Δ ${r.signedDiff >= 0 ? '+' : ''}${r.signedDiff}
                             </div>
                             <div class="compact-row" style="margin-top:2px;">
                               <span class="muted tabular" style="font-size:11.5px;">Награда: +${r.rewardMetaGold} зол.</span>
                               <button type="button" class="btn-sm btn-primary" data-start-pvp="${esc(r.id)}">
                                 В бой
                               </button>
                             </div>
                           </div>
                         `
                       )
                       .join('')}
                   </div>`
          }
        </div>
      </section>
    </div>
  `;

  // Рисуем предзапечённые процедурные спрайты героев на каждом <canvas>
  container.querySelectorAll('canvas[data-portrait-id]').forEach((cv) => {
    const hid = cv.getAttribute('data-portrait-id');
    const hero = save.heroes.find((h) => h.id === hid);
    if (hero) drawHeroPortraitSprite(cv, hero);
  });

  // Обработчики
  container.querySelectorAll('[data-toggle-hero]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleActiveHero(btn.getAttribute('data-toggle-hero')));
  });
  container.querySelectorAll('[data-focus-hero]').forEach((btn) => {
    btn.addEventListener('click', () => actions.focusHero(btn.getAttribute('data-focus-hero')));
  });
  container.querySelectorAll('[data-toggle-perks]').forEach((btn) => {
    btn.addEventListener('click', () => actions.togglePerkPanel(btn.getAttribute('data-toggle-perks')));
  });
  container.querySelectorAll('[data-toggle-post]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleCastlePost(btn.getAttribute('data-toggle-post')));
  });
  bindPerkDrawerEvents(
    container,
    'tavern',
    (heroId, branchId) => actions.investTavernPerk(heroId, branchId),
    (heroId, branchId, field, value) => actions.changeTavernPerkOption(heroId, branchId, field, value)
  );
  container.querySelectorAll('[data-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [heroId, slotKey] = btn.getAttribute('data-unequip').split(':');
      actions.unequipItem(heroId, slotKey);
    });
  });
  container.querySelectorAll('[data-visual-slot]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const [heroId, slot] = sel.getAttribute('data-visual-slot').split(':');
      actions.setHeroVisualEquipment(heroId, slot, sel.value || null);
    });
  });
  container.querySelectorAll('[data-inv-filter]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setInventoryFilter(btn.getAttribute('data-inv-filter')));
  });
  container.querySelectorAll('[data-equip-item]').forEach((btn) => {
    btn.addEventListener('click', () => actions.equipItem(btn.getAttribute('data-equip-item')));
  });
  container.querySelectorAll('[data-sell-item]').forEach((btn) => {
    btn.addEventListener('click', () => actions.sellInventoryItem(btn.getAttribute('data-sell-item')));
  });
  container.querySelector('[data-action="buy-slot"]')?.addEventListener('click', () => actions.buyTavernSlot());
  container.querySelector('[data-action="hire-hero"]')?.addEventListener('click', () => actions.hireHero());
  container.querySelector('[data-action="start-expedition"]')?.addEventListener('click', () => actions.startExpedition());
  container.querySelector('[data-action="reroll-pvp"]')?.addEventListener('click', () => actions.rerollPvpRivals());

  const slider = container.querySelector('[data-input="pvp-tolerance"]');
  if (slider) {
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      const label = container.querySelector('.slider-label strong');
      if (label) label.textContent = `±${val}`;
    });
    slider.addEventListener('change', () => actions.setPvpTolerance(Number(slider.value)));
  }

  container.querySelectorAll('[data-start-pvp]').forEach((btn) => {
    btn.addEventListener('click', () => actions.startPvpBattle(btn.getAttribute('data-start-pvp')));
  });
}
