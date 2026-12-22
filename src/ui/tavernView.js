import {
  ALL_SUPPORT_TYPE_IDS,
  BASE_HIRE_PRICE,
  BASE_SLOT_PRICE,
  DEFAULT_MAP_SIZE_ID,
  ITEM_SLOTS,
  MAP_SIZES,
  MAP_SIZE_IDS,
  MAX_ACTIVE_SQUAD,
  MAX_TAVERN_SLOTS,
  MAX_TOTAL_HEROES,
  ROLES,
  SHOP_REFRESH_PRICE,
  SUPPORT_UNIT_TYPES,
} from '../logic/constants.js';
import {
  calcHeroPower,
  calcSquadPower,
} from '../logic/formulas.js';
import { formatItemStats, getItemFilterCategory, getRarityOrder } from '../logic/items.js';
import { calcTavernCastlePostYield } from '../perks.js';
import {
  buildTavernSquadUnits,
  getHeroPlacement,
  hitTestTavernScene,
  renderTavernScene,
  TAVERN_ZONES,
} from '../tavernScene.js';
import {
  getHeroSpecSlots,
  resolveSelectedServantStacks,
} from '../state.js';
import { drawHeroPortraitSprite, drawUnitSprite } from '../sprites.js';
import { esc } from './dom.js';
import { renderItemIconSvg } from './gearIcons.js';

export function getSlotPrice(save) {
  const extra = Math.max(0, (save.tavernSlots || 7) - 7);
  return Math.round(BASE_SLOT_PRICE + extra * 25);
}

export function getHirePrice(save) {
  // 1 стартовый + 7 нанимаемых = 100, 120, 140, 160, 180, 200, 220 (всего 1120 зол.)
  return Math.round(BASE_HIRE_PRICE + Math.max(0, (save.heroes?.length || 1) - 1) * 20);
}

function renderZoneModalContent(zoneId, app) {
  const save = app.save;
  const activeHeroes = save.heroes.filter((h) => save.activeHeroIds.includes(h.id));
  const squadPower = calcSquadPower(activeHeroes);
  const specSlots = getHeroSpecSlots(activeHeroes);
  const allSpecSlots = getHeroSpecSlots(save.heroes);
  const servantStacks = resolveSelectedServantStacks(activeHeroes, save.creatureReserve, save.activeServants);
  const totalServantCount = servantStacks.reduce((a, s) => a + s.count, 0);
  const postYield = calcTavernCastlePostYield(save.heroes);

  if (zoneId === 'table') {
    const selectedSizeId = MAP_SIZES[app.selectedMapSizeId] ? app.selectedMapSizeId : DEFAULT_MAP_SIZE_ID;
    const selectedSize = MAP_SIZES[selectedSizeId];
    const deploySummary =
      servantStacks.length > 0
        ? servantStacks.map((s) => `${SUPPORT_UNIT_TYPES[s.typeId]?.name || s.typeId} ×${s.count}`).join(', ')
        : 'Нет слуг в отряде';
    return {
      title: 'Тактический стол с картой',
      body: `
        <div class="zone-stats-grid tabular">
          <div class="zone-stat-box"><span>Герои</span><strong class="gold">${activeHeroes.length}/${MAX_ACTIVE_SQUAD}</strong></div>
          <div class="zone-stat-box"><span>Сила героев</span><strong class="soft">${squadPower.total}</strong></div>
          <div class="zone-stat-box"><span>Слуги (HoMM3)</span><strong class="emerald">${servantStacks.length} стек. (${totalServantCount})</strong></div>
        </div>
        <div class="map-size-picker">
          <div class="map-size-label">Размер карты (стандарт HoMM3): <strong class="gold">${esc(selectedSize.label)}</strong></div>
          <div class="map-size-grid">
            ${MAP_SIZE_IDS.map((id) => {
              const s = MAP_SIZES[id];
              const act = id === selectedSizeId;
              return `
                <button type="button" class="map-size-btn ${act ? 'active' : ''}" data-map-size="${esc(id)}">
                  <strong>${esc(id)}</strong>
                  <span>${s.cols}×${s.rows}</span>
                  <small>${esc(s.name)}</small>
                </button>
              `;
            }).join('')}
          </div>
          <div class="muted" style="font-size:11px;">
            Замков: ${selectedSize.castles} · Шахт: ${selectedSize.mines} · Жилищ: ${selectedSize.dwellings} · Отрядов врагов: ${selectedSize.enemies}
          </div>
        </div>
        <div class="soft" style="font-size:12.5px;">
          ${
            activeHeroes.length > 0
              ? `Герои: <strong>${activeHeroes.map((h) => esc(h.name)).join(', ')}</strong>`
              : 'Выберите героев у стойки трактирщика.'
          }
        </div>
        <div class="muted" style="font-size:12px;">
          Слуги в походе: ${esc(deploySummary)}
        </div>
        <div class="modal-actions">
          <button type="button" data-action="close-zone">Закрыть</button>
          <button type="button" class="btn-primary" data-action="start-expedition" ${activeHeroes.length >= 1 ? '' : 'disabled'}>
            Начать вылазку · ${esc(selectedSize.id)} (${activeHeroes.length} гер.${totalServantCount > 0 ? ` + ${totalServantCount} слуг` : ''})
          </button>
        </div>
      `,
    };
  }

  if (zoneId === 'counter') {
    const slotPrice = getSlotPrice(save);
    const hirePrice = getHirePrice(save);
    const squadEntries = buildTavernSquadUnits(save);
    const squadCount = squadEntries.length;
    const hasSquadRoom = squadCount < MAX_ACTIVE_SQUAD;
    const reserveHeroes = save.heroes.filter((h) => !save.activeHeroIds.includes(h.id));
    const hasReserveRoom = reserveHeroes.length < save.tavernSlots;
    const canBuySlot = save.tavernSlots < MAX_TAVERN_SLOTS && save.metaGold >= slotPrice;
    const totalHeroes = save.heroes?.length || 0;
    const canHireMoreTotal = totalHeroes < MAX_TOTAL_HEROES;
    const canHireHero = canHireMoreTotal && (hasSquadRoom || hasReserveRoom) && save.metaGold >= hirePrice;
    const tab = app.innkeeperTab === 'units' ? 'units' : 'heroes';

    const slotCardsHtml = Array.from({ length: MAX_ACTIVE_SQUAD }, (_, i) => {
      const entry = squadEntries[i];
      if (!entry) {
        return `
          <div class="inn-slot inn-slot-empty">
            <span class="inn-slot-num mono">${i + 1}</span>
            <span class="muted" style="font-size:11px;">Свободная ячейка</span>
          </div>
        `;
      }
      if (entry.kind === 'hero') {
        const h = entry.hero;
        const role = ROLES[h.role] || ROLES.warrior;
        const power = calcHeroPower(h);
        return `
          <div class="inn-slot inn-slot-hero">
            <canvas class="inn-slot-canvas" width="44" height="52" data-inn-hero-canvas="${esc(h.id)}"></canvas>
            <div class="inn-slot-info">
              <div class="inn-slot-top">
                <strong>${esc(h.name)}</strong>
                <span class="mono gold">ур.${h.level}</span>
              </div>
              <div class="inn-slot-sub">
                <span style="color:${esc(role.color)};">${esc(role.name)}</span>
                <span class="muted tabular">Сила ${power}</span>
              </div>
            </div>
            <button type="button" class="btn-xs btn-ghost inn-slot-remove" data-squad-toggle-hero="${esc(h.id)}" title="Убрать в резерв">×</button>
          </div>
        `;
      }
      const tpl = entry.tpl;
      const maxTake = Math.min(entry.owned, entry.specCap);
      return `
        <div class="inn-slot inn-slot-servant">
          <canvas class="inn-slot-canvas" width="44" height="52" data-inn-servant-canvas="${esc(entry.typeId)}"></canvas>
          <div class="inn-slot-info">
            <div class="inn-slot-top">
              <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
              <span class="mono gold">×${entry.count}</span>
            </div>
            <div class="inn-slot-sub">
              <span class="muted">Слуга</span>
              <span class="muted tabular">ОЗ ${entry.unit.hp}</span>
            </div>
          </div>
          <div class="qty-stepper inn-slot-stepper">
            <button type="button" class="btn-xs" data-servant-adj="${esc(entry.typeId)}:-1">−</button>
            <button type="button" class="btn-xs" data-servant-adj="${esc(entry.typeId)}:1" ${entry.count < maxTake ? '' : 'disabled'}>+</button>
          </div>
        </div>
      `;
    }).join('');

    const rightListHtml =
      tab === 'heroes'
        ? `
          <div class="inn-list scroll-y">
            ${
              reserveHeroes.length === 0
                ? `<div class="muted" style="font-size:12px;padding:12px;text-align:center;">Все нанятые наёмники сейчас в отряде.</div>`
                : reserveHeroes
                    .map((h) => {
                      const role = ROLES[h.role] || ROLES.warrior;
                      const power = calcHeroPower(h);
                      const posted = Boolean(h.postedInCastle);
                      const canAdd = !posted && hasSquadRoom;
                      return `
                        <div class="inn-list-row ${posted ? 'posted' : ''}">
                          <canvas class="inn-slot-canvas" width="42" height="50" data-inn-hero-canvas="${esc(h.id)}"></canvas>
                          <div class="inn-slot-info">
                            <div class="inn-slot-top">
                              <strong>${esc(h.name)}</strong>
                              <span class="mono gold">ур.${h.level}</span>
                            </div>
                            <div class="inn-slot-sub">
                              <span style="color:${esc(role.color)};">${esc(role.name)}</span>
                              <span class="muted tabular">Сила ${power}</span>
                            </div>
                            ${posted ? '<div class="sapphire" style="font-size:10.5px;">На посту в замке</div>' : ''}
                          </div>
                          <button type="button" class="btn-xs ${canAdd ? 'btn-emerald' : ''}" data-squad-toggle-hero="${esc(h.id)}" ${canAdd ? '' : 'disabled'}>
                            ${posted ? 'На посту' : 'В отряд'}
                          </button>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
          <div class="inn-right-foot">
            <button type="button" class="btn-sm" data-action="buy-slot" ${canBuySlot ? '' : 'disabled'}>
              ${save.tavernSlots >= MAX_TAVERN_SLOTS ? `Резерв ${save.tavernSlots}/${MAX_TAVERN_SLOTS}` : `+1 резерв (${slotPrice})`}
            </button>
            <button type="button" class="btn-primary" data-action="hire-hero" ${canHireHero ? '' : 'disabled'}>
              ${canHireMoreTotal ? `Нанять (${hirePrice} зол.) · ${totalHeroes}/${MAX_TOTAL_HEROES}` : `Лимит героев ${MAX_TOTAL_HEROES}/${MAX_TOTAL_HEROES}`}
            </button>
          </div>
        `
        : `
          <div class="inn-list scroll-y">
            ${ALL_SUPPORT_TYPE_IDS.map((typeId) => {
              const tpl = SUPPORT_UNIT_TYPES[typeId];
              const owned = save.creatureReserve?.[typeId] || 0;
              const cap = specSlots.byType[typeId] || 0;
              const chosen = Math.min(save.activeServants?.[typeId] || 0, owned, cap);
              const maxTake = Math.min(owned, cap);
              const canAddNew = chosen > 0 ? chosen < maxTake : (hasSquadRoom && maxTake > 0);
              const sources = specSlots.unlockedBy[typeId] || [];
              return `
                <div class="inn-list-row ${cap === 0 && owned === 0 ? 'locked' : ''}">
                  <canvas class="inn-slot-canvas" width="42" height="50" data-inn-servant-canvas="${esc(typeId)}"></canvas>
                  <div class="inn-slot-info">
                    <div class="inn-slot-top">
                      <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
                      <span class="muted tabular" style="font-size:11px;">рез. ${owned} · лим. ${cap}</span>
                    </div>
                    <div class="muted" style="font-size:10.5px;">
                      ${
                        sources.length > 0
                          ? sources.map((s) => `${esc(s.name)} (+${s.rank})`).join(', ')
                          : 'Нужна специализация в отряде'
                      }
                    </div>
                  </div>
                  <div class="qty-stepper tabular">
                    <button type="button" class="btn-xs" data-servant-adj="${esc(typeId)}:-1" ${chosen > 0 ? '' : 'disabled'}>−</button>
                    <strong class="${chosen > 0 ? 'emerald' : 'muted'}">${chosen}/${maxTake}</strong>
                    <button type="button" class="btn-xs" data-servant-adj="${esc(typeId)}:1" ${canAddNew ? '' : 'disabled'}>+</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="inn-right-foot">
            <button type="button" class="btn-primary" style="width:100%;" data-open-zone="recruiter">
              Нанять
            </button>
          </div>
        `;

    return {
      title: 'Трактирщик — Отряд и найм',
      modalClass: 'innkeeper-modal',
      body: `
        <div class="innkeeper-layout">
          <div class="inn-left-col">
            <div class="zone-subhead">
              <strong>В отряде</strong>
              <span class="gold tabular">${squadCount}/${MAX_ACTIVE_SQUAD}</span>
            </div>
            <div class="inn-slots-list scroll-y">
              ${slotCardsHtml}
            </div>
          </div>
          <div class="inn-right-col">
            <div class="inn-tabs" role="tablist">
              <button type="button" class="inn-tab ${tab === 'heroes' ? 'active' : ''}" data-inn-tab="heroes">
                Наёмники (${reserveHeroes.length}/${save.tavernSlots})
              </button>
              <button type="button" class="inn-tab ${tab === 'units' ? 'active' : ''}" data-inn-tab="units">
                Юниты
              </button>
            </div>
            ${rightListHtml}
          </div>
        </div>
        <div class="modal-actions" style="justify-content:space-between;align-items:center;">
          <span class="tabular soft" style="font-size:12px;">Золото: <strong class="gold">${save.metaGold}</strong></span>
          <button type="button" data-action="close-zone">Закрыть</button>
        </div>
      `,
    };
  }

  if (zoneId === 'recruiter') {
    return {
      title: 'Вербовщик слуг (резерв таверны)',
      body: `
        <div class="muted" style="font-size:12px;">
          Покупка существ открывается навыком <strong>«Специализация по существам»</strong>. Выбранные у трактирщика слуги выходят в бой как стеки HoMM3 (до суммы уровней специализации героев отряда).
        </div>
        <div class="zone-list scroll-y">
          ${ALL_SUPPORT_TYPE_IDS.map((typeId) => {
            const tpl = SUPPORT_UNIT_TYPES[typeId];
            const unlockedList = allSpecSlots.unlockedBy[typeId] || [];
            const unlocked = unlockedList.length > 0;
            const totalSlots = specSlots.byType[typeId] || 0;
            const owned = save.creatureReserve?.[typeId] || 0;
            const price = Math.round(tpl.cost * 1.15);
            const canBuy = unlocked && save.metaGold >= price;
            return `
              <div class="zone-item-row ${unlocked ? '' : 'locked'}">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
                    <span class="muted tabular" style="font-size:11.5px;">В резерве: <strong class="emerald">${owned}</strong> · Лимит отряда: ${totalSlots}</span>
                  </div>
                  <div class="muted" style="font-size:11.5px;">${esc(tpl.skillName)}: ${esc(tpl.skillDesc)}</div>
                  <div style="font-size:11px;margin-top:2px;" class="${unlocked ? 'soft' : 'crimson'}">
                    ${
                      unlocked
                        ? `Открывает: ${unlockedList.map((u) => `${esc(u.name)} (ур. ${u.rank})`).join(', ')}`
                        : 'Закрыто: прокачайте «Специализацию по существам» на этот вид'
                    }
                  </div>
                </div>
                <button type="button" class="btn-sm ${canBuy ? 'btn-primary' : ''}" data-buy-creature="${esc(typeId)}" ${canBuy ? '' : 'disabled'}>
                  Нанять (${price} зол.)
                </button>
              </div>
            `;
          }).join('')}
        </div>
        <div class="modal-actions">
          <button type="button" data-action="close-zone">Закрыть</button>
        </div>
      `,
    };
  }

  if (zoneId === 'merchant') {
    const stock = save.shopStock || [];
    return {
      title: 'Лавка торговца / оружейника',
      body: `
        <div class="compact-row" style="font-size:12.5px;">
          <span class="soft">Купленные предметы отправляются в общий сундук таверны.</span>
          <span class="tabular">Золото: <strong class="gold">${save.metaGold}</strong></span>
        </div>
        <div class="zone-list scroll-y">
          ${
            stock.length === 0
              ? `<div class="empty-state">Лавка пуста. Обновите ассортимент!</div>`
              : stock
                  .map((item) => {
                    const price = item.buyPrice || 40;
                    const canBuy = save.metaGold >= price;
                    return `
                      <div class="zone-item-row">
                        <span class="slot-inline-icon" style="width:22px;height:22px;">${renderItemIconSvg(item)}</span>
                        <div style="min-width:0;flex:1;">
                          <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                            <span class="item-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                            <span class="muted" style="font-size:11px;">${esc(ITEM_SLOTS[item.slot]?.name || item.slot)}</span>
                          </div>
                          <div class="muted tabular" style="font-size:11.5px;">${esc(formatItemStats(item))}</div>
                        </div>
                        <button type="button" class="btn-sm ${canBuy ? 'btn-primary' : ''}" data-buy-shop="${esc(item.id)}" ${canBuy ? '' : 'disabled'}>
                          Купить (${price})
                        </button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-sm" data-action="refresh-shop" ${save.metaGold >= SHOP_REFRESH_PRICE ? '' : 'disabled'}>
            Обновить товары (${SHOP_REFRESH_PRICE} зол.)
          </button>
          <button type="button" data-action="close-zone">Закрыть</button>
        </div>
      `,
    };
  }

  if (zoneId === 'board') {
    const t = save.tournament || { registered: false, heroIds: [], power: 0 };
    const regNames = (t.heroIds || [])
      .map((id) => save.heroes.find((h) => h.id === id)?.name)
      .filter(Boolean);
    return {
      title: 'Доска объявлений (Турнир)',
      body: `
        <div class="zone-stats-grid tabular">
          <div class="zone-stat-box"><span>Статус</span><strong class="${t.registered ? 'emerald' : 'muted'}">${t.registered ? 'Зарегистрирован' : 'Не заявлен'}</strong></div>
          <div class="zone-stat-box"><span>Сила заявки</span><strong class="gold">${t.registered ? t.power : squadPower.total}</strong></div>
          <div class="zone-stat-box"><span>Текущий отряд</span><strong>${activeHeroes.length}/${MAX_ACTIVE_SQUAD}</strong></div>
        </div>
        <div class="soft" style="font-size:12.5px;">
          ${
            t.registered
              ? `Зарегистрирован в турнире: <strong>${esc(regNames.join(', ') || '—')}</strong> (рейтинг ${t.power}).`
              : 'Зарегистрируйте текущий отряд для участия в турнире.'
          }
        </div>
        <div class="muted" style="font-size:11.5px;">
          Онлайн-подбор соперников пока заглушён — доступен тестовый турнирный бой против ИИ-отряда схожего рейтинга.
        </div>
        <div class="zone-action-row" style="flex-wrap:wrap;">
          <button type="button" class="btn-primary" data-action="tournament-register" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            ${t.registered ? 'Обновить заявку' : 'Зарегистрировать отряд'}
          </button>
          ${
            t.registered
              ? `<button type="button" class="btn-sm btn-danger" data-action="tournament-unregister">Снять заявку</button>`
              : ''
          }
          <button type="button" class="btn-emerald" data-action="tournament-test" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            Тестовый турнирный бой
          </button>
        </div>
        <div class="modal-actions">
          <button type="button" data-action="close-zone">Закрыть</button>
        </div>
      `,
    };
  }

  // chest
  const chestFilter = app.chestFilter || 'all';
  const filteredChest = save.inventory
    .filter((it) => chestFilter === 'all' || getItemFilterCategory(it) === chestFilter)
    .sort((a, b) => getRarityOrder(b.rarity) - getRarityOrder(a.rarity) || (b.level || 1) - (a.level || 1));

  return {
    title: 'Сундук таверны и пост в замке',
    body: `
      <div class="zone-subhead">
        <strong>Назначение на пост в замке</strong>
        <span class="muted tabular" style="font-size:11.5px;">На посту: ${postYield.postedCount} (+${postYield.metaGold} зол. за вылазку)</span>
      </div>
      <div class="post-hero-row">
        ${save.heroes
          .map((h) => {
            const inSquad = save.activeHeroIds.includes(h.id);
            const posted = Boolean(h.postedInCastle);
            return `
              <button
                type="button"
                class="btn-sm ${posted ? 'btn-active' : 'btn-ghost'}"
                data-toggle-post="${esc(h.id)}"
                ${inSquad ? 'disabled title="Сначала уберите героя из отряда"' : ''}
              >
                ${esc(h.name)}: ${posted ? 'На посту ✓' : inSquad ? 'В отряде' : 'На пост'}
              </button>
            `;
          })
          .join('')}
      </div>
      <div class="divider" style="margin:6px 0;"></div>
      <div class="filter-row" style="flex-wrap:wrap;">
        ${[
          ['all', 'Всё'],
          ['weapon', 'Оружие'],
          ['armor', 'Броня и обувь'],
          ['consumable', 'Расходники'],
          ['mount', 'Маунты'],
        ]
          .map(([k, l]) => `<button type="button" class="filter-tab ${chestFilter === k ? 'active' : ''}" data-chest-filter="${k}">${l}</button>`)
          .join('')}
      </div>
      <div class="zone-list scroll-y">
        ${
          filteredChest.length === 0
            ? `<div class="empty-state">Сундук пуст в этой категории.</div>`
            : filteredChest
                .map(
                  (item) => `
                    <div class="zone-item-row">
                      <span class="slot-inline-icon" style="width:20px;height:20px;">${renderItemIconSvg(item)}</span>
                      <div style="min-width:0;flex:1;">
                        <span class="item-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                        <div class="muted tabular" style="font-size:11px;">${esc(ITEM_SLOTS[item.slot]?.name || item.slot)} · ${esc(formatItemStats(item))}</div>
                      </div>
                      <button type="button" class="btn-sm btn-ghost" data-sell-item="${esc(item.id)}">Продать (+${item.metaValue || 10})</button>
                    </div>
                  `
                )
                .join('')
        }
      </div>
      <div class="modal-actions">
        <button type="button" data-action="close-zone">Закрыть</button>
      </div>
    `,
  };
}

export function renderTavernView(container, app, actions) {
  const save = app.save;
  const activeHeroes = save.heroes.filter((h) => save.activeHeroIds.includes(h.id));
  const squadEntries = buildTavernSquadUnits(save);
  const squadPower = calcSquadPower(activeHeroes);
  const openZone = app.tavernZoneModal || null;
  const modalMeta = openZone ? renderZoneModalContent(openZone, app) : null;
  const inspectedServantId = !openZone ? app.inspectedTavernServant || null : null;
  const inspectedServantEntry = inspectedServantId
    ? squadEntries.find((e) => e.kind === 'servant' && e.typeId === inspectedServantId) || null
    : null;

  const servantModalHtml = inspectedServantEntry
    ? (() => {
        const e = inspectedServantEntry;
        const tpl = e.tpl;
        const u = e.unit;
        const maxTake = Math.min(e.owned, e.specCap);
        const specSlots = getHeroSpecSlots(activeHeroes);
        const sources = specSlots.unlockedBy[e.typeId] || [];
        return `
          <div class="modal-backdrop tavern-zone-backdrop" data-action="close-servant-bg">
            <div class="modal-box servant-info-modal" role="dialog" aria-modal="true" aria-label="${esc(tpl.name)}">
              <div class="hire-modal-head">
                <h3 class="modal-title" style="color:${esc(tpl.color)};">${esc(tpl.name)} <span class="gold mono">×${e.count}</span></h3>
                <button type="button" class="btn-sm btn-ghost" data-action="close-servant" aria-label="Закрыть">✕</button>
              </div>
              <div class="servant-info-body">
                <canvas class="servant-info-canvas" width="96" height="106" data-inn-servant-canvas="${esc(e.typeId)}"></canvas>
                <div class="servant-info-stats tabular">
                  <div><span class="muted">Количество:</span> <strong class="gold">${e.count}</strong> <span class="muted">(резерв: ${e.owned}, лимит: ${e.specCap})</span></div>
                  <div><span class="muted">ОЗ стека:</span> <strong>${u.hp}/${u.maxHp}</strong> <span class="muted">(${u.unitHp} на ед.)</span></div>
                  <div><span class="muted">Атака стека:</span> <strong class="gold">${u.atk * e.count}</strong> <span class="muted">(${u.atk} на ед.)</span></div>
                  <div><span class="muted">Защита:</span> <strong>${u.def}</strong> · <span class="muted">Скорость:</span> <strong>${u.spd}</strong></div>
                  <div><span class="muted">Ход:</span> <strong>${u.moveRange} гекс.</strong> · <span class="muted">Дальность:</span> <strong>${u.range} гекс.</strong></div>
                </div>
              </div>
              <div class="soft" style="font-size:12px;">
                <strong>${esc(tpl.skillName)}:</strong> ${esc(tpl.skillDesc)}
              </div>
              <div class="muted" style="font-size:11px;">
                ${
                  sources.length > 0
                    ? `Лимит дают: ${sources.map((s) => `${esc(s.name)} (+${s.rank})`).join(', ')}`
                    : 'Специализация не найдена в отряде'
                }
              </div>
              <div class="modal-actions" style="justify-content:space-between;align-items:center;">
                <div class="qty-stepper tabular">
                  <button type="button" class="btn-sm" data-servant-adj="${esc(e.typeId)}:-1">−</button>
                  <strong class="emerald">${e.count}/${maxTake}</strong>
                  <button type="button" class="btn-sm" data-servant-adj="${esc(e.typeId)}:1" ${e.count < maxTake ? '' : 'disabled'}>+</button>
                </div>
                <button type="button" data-action="close-servant">Закрыть</button>
              </div>
            </div>
          </div>
        `;
      })()
    : '';

  container.innerHTML = `
    <div class="tavern-scene-shell">
      <div class="tavern-canvas-wrap">
        <canvas id="tavern-scene-canvas"></canvas>
        <div id="tavern-hero-badges" class="tavern-hero-badges"></div>
        ${
          modalMeta
            ? `
              <div class="modal-backdrop tavern-zone-backdrop" data-action="close-zone-bg">
                <div class="modal-box tavern-zone-modal ${modalMeta.modalClass || ''}" role="dialog" aria-modal="true" aria-label="${esc(modalMeta.title)}">
                  <div class="hire-modal-head">
                    <h3 class="modal-title">${esc(modalMeta.title)}</h3>
                    <button type="button" class="btn-sm btn-ghost" data-action="close-zone" aria-label="Закрыть">✕</button>
                  </div>
                  ${modalMeta.body}
                </div>
              </div>
            `
            : servantModalHtml
        }
      </div>

      <div class="tavern-zone-bar">
        <div class="tavern-zone-buttons">
          ${TAVERN_ZONES.map(
            (z) => `
              <button type="button" class="btn-sm ${openZone === z.id ? 'btn-active' : ''}" data-open-zone="${esc(z.id)}" title="${esc(z.hint)}">
                ${esc(z.label)}
              </button>
            `
          ).join('')}
        </div>
        <div class="tavern-bar-cta tabular">
          <span class="soft">Отряд: <strong class="gold">${squadEntries.length}/${MAX_ACTIVE_SQUAD}</strong> · Сила <strong class="soft">${squadPower.total}</strong></span>
          <button type="button" class="btn-sm btn-primary" data-action="start-expedition" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            В вылазку
          </button>
        </div>
      </div>
    </div>
  `;

  // Рисуем мини-портреты героев и слуг внутри модалок трактирщика / карточки слуги
  container.querySelectorAll('[data-inn-hero-canvas]').forEach((c) => {
    const heroId = c.getAttribute('data-inn-hero-canvas');
    const hero = save.heroes.find((h) => h.id === heroId);
    if (hero) drawHeroPortraitSprite(c, hero);
  });
  container.querySelectorAll('[data-inn-servant-canvas]').forEach((c) => {
    const typeId = c.getAttribute('data-inn-servant-canvas');
    const tpl = SUPPORT_UNIT_TYPES[typeId];
    if (!tpl) return;
    const ctxMini = c.getContext('2d');
    if (!ctxMini) return;
    ctxMini.clearRect(0, 0, c.width, c.height);
    const drawSize = Math.min(c.width, c.height) * 0.88;
    drawUnitSprite(
      ctxMini,
      { id: `mini_${typeId}`, unitKind: 'support', supportTypeId: typeId, role: 'support', team: 'ally', color: tpl.color },
      c.width / 2,
      c.height - 4,
      drawSize,
      0,
      { anchorFeet: true, skipShadow: true, facing: 1 }
    );
  });

  // Привязка кнопок нижней панели и модальных окон
  container.querySelectorAll('[data-open-zone]').forEach((btn) => {
    btn.addEventListener('click', () => actions.openTavernZone(btn.getAttribute('data-open-zone')));
  });
  container.querySelectorAll('[data-inn-tab]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setInnkeeperTab(btn.getAttribute('data-inn-tab')));
  });
  container.querySelectorAll('[data-action="close-zone"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.openTavernZone(null));
  });
  container.querySelector('[data-action="close-zone-bg"]')?.addEventListener('click', (e) => {
    if (e.target.getAttribute('data-action') === 'close-zone-bg') actions.openTavernZone(null);
  });
  container.querySelectorAll('[data-action="close-servant"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.inspectTavernServant(null));
  });
  container.querySelector('[data-action="close-servant-bg"]')?.addEventListener('click', (e) => {
    if (e.target.getAttribute('data-action') === 'close-servant-bg') actions.inspectTavernServant(null);
  });
  container.querySelector('[data-action="start-expedition"]')?.addEventListener('click', () => actions.startExpedition());
  container.querySelectorAll('[data-map-size]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setMapSize(btn.getAttribute('data-map-size')));
  });
  container.querySelector('[data-action="buy-slot"]')?.addEventListener('click', () => actions.buyTavernSlot());
  container.querySelector('[data-action="hire-hero"]')?.addEventListener('click', () => actions.hireHero());
  container.querySelector('[data-action="refresh-shop"]')?.addEventListener('click', () => actions.refreshShopStock());
  container.querySelector('[data-action="tournament-register"]')?.addEventListener('click', () => actions.registerTournament());
  container.querySelector('[data-action="tournament-unregister"]')?.addEventListener('click', () => actions.unregisterTournament());
  container.querySelector('[data-action="tournament-test"]')?.addEventListener('click', () => actions.startTournamentTestBattle());

  container.querySelectorAll('[data-squad-toggle-hero]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleActiveHero(btn.getAttribute('data-squad-toggle-hero')));
  });
  container.querySelectorAll('[data-servant-adj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [typeId, deltaStr] = btn.getAttribute('data-servant-adj').split(':');
      actions.adjustActiveServant(typeId, Number(deltaStr));
    });
  });
  container.querySelectorAll('[data-buy-creature]').forEach((btn) => {
    btn.addEventListener('click', () => actions.buyCreatureToReserve(btn.getAttribute('data-buy-creature')));
  });
  container.querySelectorAll('[data-buy-shop]').forEach((btn) => {
    btn.addEventListener('click', () => actions.buyShopItem(btn.getAttribute('data-buy-shop')));
  });
  container.querySelectorAll('[data-toggle-post]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleCastlePost(btn.getAttribute('data-toggle-post')));
  });
  container.querySelectorAll('[data-chest-filter]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setChestFilter(btn.getAttribute('data-chest-filter')));
  });
  container.querySelectorAll('[data-sell-item]').forEach((btn) => {
    btn.addEventListener('click', () => actions.sellInventoryItem(btn.getAttribute('data-sell-item')));
  });

  // Инициализация живой Canvas-сцены таверны
  const canvas = container.querySelector('#tavern-scene-canvas');
  const badgesEl = container.querySelector('#tavern-hero-badges');
  if (!canvas || !badgesEl) return undefined;
  const ctx = canvas.getContext('2d');

  let hoverHit = null;
  let rafId = null;

  const updateBadges = (width, height) => {
    const entries = buildTavernSquadUnits(save);
    badgesEl.innerHTML = entries
      .map((entry, i) => {
        const p = getHeroPlacement(entry, i, save.activeHeroIds, width, height);
        const topPx = Math.max(46, Math.round(p.topY - 8));
        const leftPx = Math.max(60, Math.min(width - 60, Math.round(p.x)));
        if (entry.kind === 'servant') {
          const tpl = entry.tpl;
          return `
            <div
              class="tavern-hero-badge clickable servant"
              style="left:${leftPx}px;top:${topPx}px;border-color:${esc(tpl.color)};"
              data-badge-servant="${esc(entry.typeId)}"
              title="Нажмите, чтобы посмотреть характеристики слуги"
            >
              <div class="thb-top">
                <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
                <span class="mono gold">×${entry.count}</span>
              </div>
              <div class="thb-meta tabular">
                <span class="muted">Слуга</span>
                <span class="emerald">ОЗ ${entry.unit.hp}</span>
              </div>
            </div>
          `;
        }
        const h = entry.hero;
        const power = calcHeroPower(h);
        const freePts = h.perkPoints || 0;
        return `
          <div
            class="tavern-hero-badge clickable active"
            style="left:${leftPx}px;top:${topPx}px;"
            data-badge-hero="${esc(h.id)}"
            title="Нажмите, чтобы открыть героя"
          >
            <div class="thb-top">
              <strong>${esc(h.name)}</strong>
              <span class="mono gold">ур.${h.level}${freePts > 0 ? ` <span class="emerald">+${freePts}</span>` : ''}</span>
            </div>
            <div class="thb-meta tabular">
              <span>Сила ${power}</span>
              <span class="gold">В отряде</span>
            </div>
          </div>
        `;
      })
      .join('');

    badgesEl.querySelectorAll('[data-badge-hero]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        actions.openHeroScreen(el.getAttribute('data-badge-hero'));
      });
    });
    badgesEl.querySelectorAll('[data-badge-servant]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        actions.inspectTavernServant(el.getAttribute('data-badge-servant'));
      });
    });
  };

  const resize = () => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(320, Math.floor(rect.width * dpr));
    canvas.height = Math.max(240, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    updateBadges(rect.width, rect.height);
  };
  resize();
  window.addEventListener('resize', resize);

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestTavernScene(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
      squadEntries,
      save.activeHeroIds,
      save.tavernSlots || 4
    );
    hoverHit = hit;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  };

  const onClick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestTavernScene(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
      squadEntries,
      save.activeHeroIds,
      save.tavernSlots || 4
    );
    if (!hit) return;

    if (hit.kind === 'hero') {
      actions.openHeroScreen(hit.id);
      return;
    }

    if (hit.kind === 'servant') {
      actions.inspectTavernServant(hit.id);
      return;
    }

    if (hit.kind === 'chair') {
      if (hit.locked) {
        actions.openTavernZone('counter');
      } else {
        actions.hireHero();
      }
      return;
    }

    if (hit.kind === 'zone') {
      actions.openTavernZone(hit.id);
    }
  };

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);

  const frame = (ts) => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    renderTavernScene(ctx, rect.width, rect.height, {
      save,
      hoverHit,
      timeSec: ts / 1000,
    });
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
  };
}
