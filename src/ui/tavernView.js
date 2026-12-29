import {
  ALL_CREATURE_SPEC_IDS,
  BASE_HIRE_PRICE,
  BASE_SLOT_PRICE,
  CASTLE_FACTIONS,
  CASTLE_FACTION_IDS,
  CREATURE_SPEC_CATALOG,
  DEFAULT_CASTLE_FACTION,
  DEFAULT_EXPEDITION_DIFFICULTY,
  DEFAULT_MAP_SIZE_ID,
  ENEMY_TEMPLATES,
  EXPEDITION_DIFFICULTIES,
  EXPEDITION_DIFFICULTY_IDS,
  INITIAL_TAVERN_SLOTS,
  ITEM_SLOTS,
  MAP_SIZES,
  MAP_SIZE_IDS,
  MAX_ACTIVE_SQUAD,
  MONSTER_TARGET_IDS,
  ROLES,
  SHOP_REFRESH_PRICE,
  getCreatureTemplate,
  getCreatureTypeMeta,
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
  getTavernSquadSlots,
  hitTestTavernScene,
  renderTavernScene,
  TAVERN_ZONES,
} from '../tavernScene.js';
import {
  getHeroSpecSlots,
  resolveSelectedServantStacks,
} from '../state.js';
import { drawHeroPortraitSprite, drawUnitSprite } from '../sprites.js';
import { createScene3DOverlay } from '../threeHeroLayer.js';
import { esc, renderResistsRowHtml, renderTypeBadgeHtml } from './dom.js';
import { renderItemIconSvg } from './gearIcons.js';

export function getSlotPrice(save) {
  const extra = Math.max(0, Math.floor(Number(save?.tavernSlots ?? INITIAL_TAVERN_SLOTS)) - INITIAL_TAVERN_SLOTS);
  return Math.round(BASE_SLOT_PRICE * (2 ** extra));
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
    const selectedDiffId = EXPEDITION_DIFFICULTIES[app.selectedDifficulty]
      ? Number(app.selectedDifficulty)
      : DEFAULT_EXPEDITION_DIFFICULTY;
    const selectedDiff = EXPEDITION_DIFFICULTIES[selectedDiffId];
    const selectedCastleFaction = CASTLE_FACTIONS[app.selectedCastleFaction]
      ? app.selectedCastleFaction
      : DEFAULT_CASTLE_FACTION;
    const selectedCastleMeta = CASTLE_FACTIONS[selectedCastleFaction];
    const goalCfg = app.expeditionGoal || {
      type: 'extract',
      rivalCount: 1,
      monsterCounts: { elder_dragon: 1, lich_archon: 0, void_behemoth: 0 },
    };
    const goalType = goalCfg.type || 'extract';
    const rivalCount = Math.max(1, Math.min(4, Number(goalCfg.rivalCount || 1)));
    const monsterCounts = goalCfg.monsterCounts || {};
    const totalMonsters = MONSTER_TARGET_IDS.reduce((acc, id) => acc + Math.max(0, Number(monsterCounts[id] || 0)), 0);
    const canLaunch = activeHeroes.length >= 1 && (goalType !== 'monsters' || totalMonsters > 0);
    const goalBtnText =
      goalType === 'rival'
        ? `Соперники: ${rivalCount}`
        : goalType === 'monsters'
          ? `1 отряд чудищ 7+ (×${totalMonsters})`
          : 'Выбраться';
    const deploySummary =
      servantStacks.length > 0
        ? servantStacks.map((s) => `${getCreatureTemplate(s.typeId)?.name || s.typeId} ×${s.count}`).join(', ')
        : 'Нет существ в отряде';
    return {
      title: 'Тактический стол с картой',
      body: `
        <div class="zone-stats-grid tabular">
          <div class="zone-stat-box"><span>Герои</span><strong class="gold">${activeHeroes.length}/${MAX_ACTIVE_SQUAD}</strong></div>
          <div class="zone-stat-box"><span>Сила героев</span><strong class="soft">${squadPower.total}</strong></div>
          <div class="zone-stat-box"><span>Существа</span><strong class="emerald">${servantStacks.length} стек. (${totalServantCount})</strong></div>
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
            Замков: ${selectedSize.castles} · Шахт: ${selectedSize.mines} · Жилищ: ${selectedSize.dwellings} · Отрядов врагов: ${Math.max(selectedDiff.id, Math.round(selectedSize.enemies * (selectedDiff.enemyCountMult || 1)))}
          </div>
        </div>
        <div class="map-size-picker">
          <div class="map-size-label">
            Сложность: <strong style="color:${selectedDiff.color};">${selectedDiff.id}/${EXPEDITION_DIFFICULTY_IDS.length} · ${esc(selectedDiff.name)} (${esc(selectedDiff.label)})</strong>
          </div>
          <div class="difficulty-grid">
            ${EXPEDITION_DIFFICULTY_IDS.map((id) => {
              const d = EXPEDITION_DIFFICULTIES[id];
              const act = id === selectedDiffId;
              return `
                <button
                  type="button"
                  class="map-size-btn diff-btn ${act ? 'active' : ''}"
                  data-exp-difficulty="${id}"
                  style="${act ? `border-color:${d.color};background:rgba(255,255,255,0.08);` : ''}"
                  title="${esc(d.desc)}"
                >
                  <strong style="color:${d.color};">${id}</strong>
                  <span style="font-size:10px;">${esc(d.label)}</span>
                  <small class="tabular">${Math.round(d.enemyPowerMult * 100)}%</small>
                </button>
              `;
            }).join('')}
          </div>
          <div class="muted" style="font-size:11px;">
            Враги: <strong style="color:${selectedDiff.color};">${Math.round(selectedDiff.enemyPowerMult * 100)}%</strong> сила / <strong>${Math.round((selectedDiff.enemyCountMult || 1) * 100)}%</strong> отрядов ·
            Боёв для выхода: <strong>${selectedDiff.id}</strong> ·
            Золото: <strong>${Math.round(selectedDiff.goldRewardMult * 100)}%</strong> ·
            Старт: ${selectedDiff.startGold}з${selectedDiff.startWood > 0 ? ` ${selectedDiff.startWood}д` : ''}${selectedDiff.startMetal > 0 ? ` ${selectedDiff.startMetal}м` : ''}${selectedDiff.lootLevelBonus > 0 ? ` · Добыча +${selectedDiff.lootLevelBonus} ур.` : ''}
          </div>
        </div>
        <div class="map-size-picker">
          <div class="map-size-label">
            Первичный замок на карте: <strong style="color:${selectedCastleMeta.color};">${esc(selectedCastleMeta.name)}</strong>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:6px;">
            ${CASTLE_FACTION_IDS.map((fid) => {
              const fm = CASTLE_FACTIONS[fid];
              const act = fid === selectedCastleFaction;
              return `
                <button
                  type="button"
                  class="map-size-btn ${act ? 'active' : ''}"
                  data-castle-faction="${esc(fid)}"
                  style="text-align:left;padding:7px 9px;${act ? `border-color:${fm.color};background:rgba(255,255,255,0.08);` : ''}"
                >
                  <strong style="color:${fm.color};font-size:12.5px;">${esc(fm.name)}</strong>
                  <span style="font-size:10.5px;opacity:0.85;">8 рангов существ</span>
                  <small style="font-size:10px;line-height:1.25;">${esc(fm.desc)}</small>
                </button>
              `;
            }).join('')}
          </div>
        </div>
        <div class="map-size-picker">
          <div class="map-size-label">Цель вылазки: <strong class="gold">${esc(goalBtnText)}</strong></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn-sm ${goalType === 'extract' ? 'btn-active' : 'btn-ghost'}" data-exp-goal="extract">
              Выбраться (боёв: ${selectedDiff.id})
            </button>
            <button type="button" class="btn-sm ${goalType === 'rival' ? 'btn-active' : 'btn-ghost'}" data-exp-goal="rival">
              Победить соперников
            </button>
            <button type="button" class="btn-sm ${goalType === 'monsters' ? 'btn-active' : 'btn-ghost'}" data-exp-goal="monsters">
              Убийство чудищ (7+ ур.)
            </button>
          </div>
          ${
            goalType === 'rival'
              ? `
                <div style="display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap;">
                  <span class="soft" style="font-size:12px;">Количество соперников:</span>
                  ${[1, 2, 3, 4]
                    .map(
                      (n) => `
                        <button type="button" class="btn-xs ${rivalCount === n ? 'btn-active' : 'btn-ghost'}" data-exp-rival-count="${n}">
                          ${n}
                        </button>
                      `
                    )
                    .join('')}
                </div>
              `
              : goalType === 'monsters'
                ? `
                  <div style="display:flex;flex-direction:column;gap:5px;margin-top:6px;">
                    ${MONSTER_TARGET_IDS.map((mid) => {
                      const tpl = ENEMY_TEMPLATES[mid];
                      const cnt = Math.max(0, Number(monsterCounts[mid] || 0));
                      return `
                        <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(16,19,16,0.55);border:1px solid rgba(212,184,122,0.18);border-radius:4px;padding:5px 8px;">
                          <div>
                            <strong style="color:${esc(tpl.color)};font-size:12px;">${esc(tpl.name)}</strong>
                            <span class="muted tabular" style="font-size:11px;"> · ур. ${tpl.tier} · ОЗ ${tpl.hp}</span>
                          </div>
                          <div class="qty-stepper tabular">
                            <button type="button" class="btn-xs" data-exp-monster-adj="${esc(mid)}:-1" ${cnt > 0 ? '' : 'disabled'}>−</button>
                            <strong class="${cnt > 0 ? 'emerald' : 'muted'}">${cnt}</strong>
                            <button type="button" class="btn-xs" data-exp-monster-adj="${esc(mid)}:1">+</button>
                          </div>
                        </div>
                      `;
                    }).join('')}
                    <div class="muted" style="font-size:11px;">Все выбранные существа соберутся в 1 отряд-цель (количество не ограничено).</div>
                    ${totalMonsters === 0 ? `<div class="crimson" style="font-size:11px;">Выберите хотя бы одно чудище 7+ уровня.</div>` : ''}
                  </div>
                `
                : `<div class="muted" style="font-size:11.5px;margin-top:4px;">Классическая вылазка: исследуйте карту, собирайте добычу и выйдите через портал.</div>`
          }
        </div>
        <div class="soft" style="font-size:12.5px;">
          ${
            activeHeroes.length > 0
              ? `Герои: <strong>${activeHeroes.map((h) => esc(h.name)).join(', ')}</strong>`
              : 'Выберите героев у стойки трактирщика.'
          }
        </div>
        <div class="muted" style="font-size:12px;">
          Существа в походе: ${esc(deploySummary)}
        </div>
      `,
      footer: `
        <div class="modal-actions tavern-zone-footer">
          <button type="button" data-action="close-zone">Закрыть</button>
          <button type="button" class="btn-primary" data-action="start-expedition" ${canLaunch ? '' : 'disabled'}>
            Начать вылазку · ${esc(selectedSize.id)} · ${esc(selectedCastleMeta.short)} · Сл. ${selectedDiff.id} · ${esc(goalBtnText)}
          </button>
        </div>
      `,
    };
  }

  if (zoneId === 'counter') {
    const slotPrice = getSlotPrice(save);
    const hirePrice = getHirePrice(save);
    const squadSlots = getTavernSquadSlots(save);
    const squadEntries = squadSlots.filter(Boolean);
    const squadCount = squadEntries.length;
    const hasSquadRoom = squadCount < MAX_ACTIVE_SQUAD;
    const reserveHeroes = save.heroes.filter((h) => !save.activeHeroIds.includes(h.id));
    const hasReserveRoom = reserveHeroes.length < save.tavernSlots;
    const canBuySlot = save.metaGold >= slotPrice;
    const totalHeroes = save.heroes?.length || 0;
    const maxTotalHeroes = MAX_ACTIVE_SQUAD + (save.tavernSlots || 0);
    const canHireMoreTotal = totalHeroes < maxTotalHeroes;
    const canHireHero = canHireMoreTotal && (hasSquadRoom || hasReserveRoom) && save.metaGold >= hirePrice;
    const tab = app.innkeeperTab === 'units' ? 'units' : 'heroes';

    const slotCardsHtml = Array.from({ length: MAX_ACTIVE_SQUAD }, (_, i) => {
      const entry = squadSlots[i];
      if (!entry) {
        return `
          <div class="inn-slot inn-slot-empty" data-inn-slot-idx="${i}">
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
          <div class="inn-slot inn-slot-hero" draggable="true" data-inn-slot-idx="${i}" title="Перетащите для смены позиции">
            <span class="inn-slot-num mono">${i + 1}</span>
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
        <div class="inn-slot inn-slot-servant" draggable="true" data-inn-slot-idx="${i}" title="Перетащите для смены позиции">
          <span class="inn-slot-num mono">${i + 1}</span>
          <canvas class="inn-slot-canvas" width="44" height="52" data-inn-servant-canvas="${esc(entry.typeId)}"></canvas>
          <div class="inn-slot-info">
            <div class="inn-slot-top">
              <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
              <span class="mono gold">×${entry.count}</span>
            </div>
            <div class="inn-slot-sub">
              <span class="muted">Существо · ур.${tpl.tier || 1}</span>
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
                          <div style="display:flex;align-items:center;gap:6px;flex:none;">
                            <button type="button" class="btn-xs ${canAdd ? 'btn-emerald' : ''}" data-squad-toggle-hero="${esc(h.id)}" ${canAdd ? '' : 'disabled'}>
                              ${posted ? 'На посту' : 'В отряд'}
                            </button>
                            <button
                              type="button"
                              class="btn-xs btn-ghost"
                              data-dismiss-hero="${esc(h.id)}"
                              title="${posted ? 'Сначала снимите героя с поста в замке' : totalHeroes <= 1 ? 'Нельзя уволить последнего героя' : 'Уволить наёмника'}"
                              ${posted || totalHeroes <= 1 ? 'disabled' : ''}
                            >✕</button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
          <div class="inn-right-foot">
            <button type="button" class="btn-sm" data-action="buy-slot" ${canBuySlot ? '' : 'disabled'}>
              +1 резерв (${slotPrice})
            </button>
            <button type="button" class="btn-primary" data-action="hire-hero" ${canHireHero ? '' : 'disabled'}>
              ${canHireMoreTotal ? `Нанять (${hirePrice} зол.) · ${totalHeroes}/${maxTotalHeroes}` : `Лимит героев ${maxTotalHeroes}/${maxTotalHeroes}`}
            </button>
          </div>
        `
        : `
          <div class="inn-list scroll-y">
            ${ALL_CREATURE_SPEC_IDS.map((typeId) => {
              const tpl = getCreatureTemplate(typeId);
              if (!tpl) return '';
              const owned = save.creatureReserve?.[typeId] || 0;
              const cap = specSlots.byType[typeId] || 0;
              const chosen = Math.min(save.activeServants?.[typeId] || 0, owned, cap);
              const maxTake = Math.min(owned, cap);
              const canAddNew = chosen > 0 ? chosen < maxTake : (hasSquadRoom && maxTake > 0);
              const sources = specSlots.unlockedBy[typeId] || [];
              return `
                <div class="inn-list-row">
                  <canvas class="inn-slot-canvas" width="42" height="50" data-inn-servant-canvas="${esc(typeId)}" data-inspect-servant="${esc(typeId)}" title="Посмотреть характеристики" style="cursor:pointer;"></canvas>
                  <div class="inn-slot-info" data-inspect-servant="${esc(typeId)}" title="Посмотреть характеристики" style="cursor:pointer;">
                    <div class="inn-slot-top">
                      <strong style="color:${esc(tpl.color)};">${esc(tpl.name)} <span class="gold" style="font-weight:500;font-size:10.5px;">ур.${tpl.tier}</span></strong>
                      <span class="muted tabular" style="font-size:11px;">рез. ${owned} · лим. ${cap}</span>
                    </div>
                    <div class="muted" style="font-size:10.5px;">
                      ${
                        sources.length > 0
                          ? sources.map((s) => `${esc(s.name)} (+${s.rank})`).join(', ')
                          : 'Лимит задаётся специализацией отряда'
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
            <div class="muted" style="font-size:10.5px;margin:-2px 0 4px;">Перетаскивайте героев и существ для смены позиций</div>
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
    const orderedIds = [...ALL_CREATURE_SPEC_IDS].sort((a, b) => {
      const ta = getCreatureTemplate(a);
      const tb = getCreatureTemplate(b);
      const tierDiff = (ta?.tier || 1) - (tb?.tier || 1);
      if (tierDiff !== 0) return tierDiff;
      return (ta?.name || a).localeCompare(tb?.name || b, 'ru');
    });

    const creatureRowsHtml = orderedIds
      .map((typeId) => {
        const tpl = getCreatureTemplate(typeId);
        if (!tpl) return '';
        const meta = CREATURE_SPEC_CATALOG[typeId];
        const unlockedList = allSpecSlots.unlockedBy[typeId] || [];
        const unlocked = unlockedList.length > 0;
        const totalSlots = specSlots.byType[typeId] || 0;
        const owned = save.creatureReserve?.[typeId] || 0;
        const price = Math.round(tpl.cost * 1.15);
        const canBuy = unlocked && save.metaGold >= price;
        const reqHeroLv = tpl.requiredHeroLevel || meta?.requiredHeroLevel || 1;
        const roleNote = tpl.isBossMonster ? 'Чудище 7+ ур.' : tpl.role;
        return `
          <div class="zone-item-row ${unlocked ? '' : 'locked'}">
            <canvas class="inn-slot-canvas" width="44" height="52" data-inn-servant-canvas="${esc(typeId)}" data-inspect-servant="${esc(typeId)}" title="Посмотреть характеристики" style="cursor:pointer;flex:none;"></canvas>
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
                <span class="gold tabular" style="font-size:11px;">Ур. ${tpl.tier}</span>
                <span class="muted" style="font-size:11px;">${esc(roleNote)}</span>
                <span class="muted tabular" style="font-size:11.5px;">В резерве: <strong class="emerald">${owned}</strong> · Лимит: ${totalSlots}</span>
              </div>
              <div class="soft tabular" style="font-size:11px;margin-top:2px;">
                ОЗ ${tpl.hp} · АТК ${tpl.atk} · ЗАЩ ${tpl.def}${tpl.mag > 0 ? ` · МАГ ${tpl.mag}` : ''} · СКР ${tpl.spd} · ХОД ${tpl.moveRange} · ДАЛЬН ${tpl.range}
              </div>
              ${
                tpl.skillName
                  ? `<div class="muted" style="font-size:11.5px;">${esc(tpl.skillName)}: ${esc(tpl.skillDesc)}</div>`
                  : ''
              }
              <div style="font-size:11px;margin-top:2px;" class="${unlocked ? 'soft' : 'crimson'}">
                ${
                  unlocked
                    ? `Открывает: ${unlockedList.map((u) => `${esc(u.name)} (ур. ${u.rank})`).join(', ')}`
                    : `Закрыто: прокачайте «Специализацию» (ранг ${tpl.tier} · ${tpl.tier} оч./ур.${reqHeroLv > 1 ? ` · с ${reqHeroLv} ур. героя` : ''})`
                }
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;flex:none;">
              <button type="button" class="btn-sm" data-inspect-servant="${esc(typeId)}">Статы</button>
              <button type="button" class="btn-sm ${canBuy ? 'btn-primary' : ''}" data-buy-creature="${esc(typeId)}" ${canBuy ? '' : 'disabled'}>
                Нанять (${price} зол.)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    return {
      title: 'Вербовщик существ (справочник и резерв)',
      body: `
        <div class="muted" style="font-size:12px;">
          Покупка любого существа открывается только после изучения перка <strong>«Специализация по существам»</strong> (цена ранга = уровень существа + текущий ранг). Посмотреть характеристики можно у всех юнитов.
        </div>
        <div class="zone-list scroll-y">
          ${creatureRowsHtml}
        </div>
        <div class="modal-actions" style="justify-content:space-between;align-items:center;">
          <span class="tabular soft" style="font-size:12px;">Золото: <strong class="gold">${save.metaGold}</strong></span>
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
    const r = save.raidRegistration || { registered: false, heroIds: [], power: 0 };
    const regNames = (t.heroIds || [])
      .map((id) => save.heroes.find((h) => h.id === id)?.name)
      .filter(Boolean);
    const raidNames = (r.heroIds || [])
      .map((id) => save.heroes.find((h) => h.id === id)?.name)
      .filter(Boolean);
    const draft = app.hotseatDraft;
    const totalHeroes = save.heroes.length;
    const canHotseat = totalHeroes >= 2;

    if (draft) {
      const p1Ids = Array.isArray(draft.p1HeroIds) ? draft.p1HeroIds : [];
      const p2Ids = Array.isArray(draft.p2HeroIds) ? draft.p2HeroIds : [];
      const isRaid = draft.kind === 'raid';
      const canLaunch = p1Ids.length > 0 && p2Ids.length > 0;
      const renderDraftColumn = (playerKey, label, color, chosenIds, otherIds) => `
        <div style="flex:1;min-width:190px;background:rgba(16,19,16,0.62);border:1px solid ${color}55;border-radius:6px;padding:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="color:${color};font-size:12.5px;">${label}</strong>
            <span class="mono muted" style="font-size:11px;">${chosenIds.length}/${MAX_ACTIVE_SQUAD}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;max-height:220px;overflow-y:auto;">
            ${save.heroes
              .map((h) => {
                const picked = chosenIds.includes(h.id);
                const takenByOther = otherIds.includes(h.id);
                const roleName = ROLES[h.role]?.name || h.role;
                return `
                  <button
                    type="button"
                    class="btn-sm ${picked ? 'btn-active' : 'btn-ghost'}"
                    style="display:flex;justify-content:space-between;align-items:center;text-align:left;width:100%;${picked ? `border-color:${color};` : ''}"
                    data-hotseat-pick="${playerKey}:${esc(h.id)}"
                    ${takenByOther ? 'disabled title="Выбран другим игроком"' : ''}
                  >
                    <span><strong>${esc(h.name)}</strong> <span class="muted">(${esc(roleName)}, ур.${h.level})</span></span>
                    <span class="mono" style="font-size:11px;">${picked ? '✓' : takenByOther ? 'занят' : '+'}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      return {
        title: isRaid ? 'Вылазка «Горячий стул» — набор отрядов' : 'Турнир «Горячий стул» — набор армий',
        body: `
          <div class="soft" style="font-size:12px;">
            Выберите героев с этого аккаунта для каждого игрока.
            ${isRaid ? 'Оба отряда выйдут на карту вылазки — побеждает тот, кто одолеет героев соперника.' : 'Оба игрока ходят вручную по очереди за одним экраном.'}
          </div>
          <div class="muted" style="font-size:11px;">
            Приглашение другого игрока по сети запланировано на будущее.
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">
            ${renderDraftColumn('p1', 'Игрок 1 (синее знамя)', '#74b2fa', p1Ids, p2Ids)}
            ${renderDraftColumn('p2', 'Игрок 2 (алое знамя)', '#f08a84', p2Ids, p1Ids)}
          </div>
          <div class="modal-actions" style="margin-top:8px;">
            <button type="button" class="btn-sm" data-action="hotseat-cancel">Назад</button>
            <button type="button" class="btn-primary" data-action="hotseat-launch" ${canLaunch ? '' : 'disabled'}>
              ${isRaid ? 'Начать вылазку' : 'Начать бой'}
            </button>
          </div>
        `,
      };
    }

    return {
      title: 'Доска объявлений',
      body: `
        <div class="zone-subhead">
          <strong>Турнир (арена)</strong>
          <span class="tabular ${t.registered ? 'emerald' : 'muted'}" style="font-size:11.5px;">${t.registered ? `Заявлен (${t.power})` : 'Не заявлен'}</span>
        </div>
        <div class="soft" style="font-size:12px;">
          ${
            t.registered
              ? `В турнире: <strong>${esc(regNames.join(', ') || '—')}</strong> (рейтинг ${t.power}).`
              : 'Зарегистрируйте текущий отряд для участия в турнире.'
          }
        </div>
        <div class="zone-action-row" style="flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" data-action="tournament-register" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            ${t.registered ? 'Обновить заявку' : 'Зарегистрировать отряд'}
          </button>
          ${
            t.registered
              ? `<button type="button" class="btn-sm btn-danger" data-action="tournament-unregister">Снять заявку</button>`
              : ''
          }
          <button type="button" class="btn-emerald btn-sm" data-action="tournament-test" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            Тестовый турнир
          </button>
          <button type="button" class="btn-sm" data-action="hotseat-open-tournament" ${canHotseat ? '' : 'disabled title="Нужно минимум 2 героя на аккаунте"'}>
            Турнир «Горячий стул»
          </button>
        </div>

        <div class="divider" style="margin:8px 0;"></div>

        <div class="zone-subhead">
          <strong>Вылазка-матч (победа над соперником)</strong>
          <span class="tabular ${r.registered ? 'emerald' : 'muted'}" style="font-size:11.5px;">${r.registered ? `Заявлен (${r.power})` : 'Не заявлен'}</span>
        </div>
        <div class="soft" style="font-size:12px;">
          ${
            r.registered
              ? `Заявка на вылазку: <strong>${esc(raidNames.join(', ') || '—')}</strong> (рейтинг ${r.power}).`
              : 'Регистрирует отряд на матч-вылазку, где цель — победить героев противника на карте.'
          }
        </div>
        <div class="zone-action-row" style="flex-wrap:wrap;">
          <button type="button" class="btn-primary btn-sm" data-action="raid-register" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            ${r.registered ? 'Обновить заявку' : 'Зарегистрировать на вылазку'}
          </button>
          ${
            r.registered
              ? `<button type="button" class="btn-sm btn-danger" data-action="raid-unregister">Снять заявку</button>`
              : ''
          }
          <button type="button" class="btn-emerald btn-sm" data-action="raid-test" ${activeHeroes.length > 0 ? '' : 'disabled'}>
            Тестовая вылазка-матч
          </button>
          <button type="button" class="btn-sm" data-action="hotseat-open-raid" ${canHotseat ? '' : 'disabled title="Нужно минимум 2 героя на аккаунте"'}>
            Вылазка «Горячий стул»
          </button>
        </div>

        <div class="muted" style="font-size:11.5px;margin-top:6px;">
          ${
            canHotseat
              ? 'В режиме «Горячий стул» два игрока набирают армии из героев этого аккаунта. Приглашение другого игрока по сети появится позже.'
              : 'Для режима «Горячий стул» наймите минимум второго героя в таверне.'
          }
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
          ['weapon', 'Оружие и маунты'],
          ['armor', 'Броня и др.'],
          ['consumable', 'Расходники'],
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
  const inspectedServantId = app.inspectedTavernServant || null;
  const inspectedTpl = inspectedServantId ? getCreatureTemplate(inspectedServantId) : null;
  const inspectedMeta = inspectedServantId ? CREATURE_SPEC_CATALOG[inspectedServantId] || null : null;
  const inspectedServantEntry = inspectedServantId
    ? squadEntries.find((e) => e.kind === 'servant' && e.typeId === inspectedServantId) || null
    : null;

  const servantModalHtml = inspectedTpl
    ? (() => {
        const specSlots = getHeroSpecSlots(activeHeroes);
        const allSpecSlots = getHeroSpecSlots(save.heroes);
        const typeId = inspectedTpl.id;
        const owned = inspectedServantEntry ? inspectedServantEntry.owned : (save.creatureReserve?.[typeId] || 0);
        const specCap = inspectedServantEntry ? inspectedServantEntry.specCap : (specSlots.byType[typeId] || 0);
        const count = inspectedServantEntry ? inspectedServantEntry.count : 0;
        const maxTake = Math.min(owned, specCap);
        const unitHp = inspectedServantEntry ? inspectedServantEntry.unit.unitHp : inspectedTpl.hp;
        const stackHp = inspectedServantEntry ? inspectedServantEntry.unit.hp : inspectedTpl.hp;
        const stackMaxHp = inspectedServantEntry ? inspectedServantEntry.unit.maxHp : inspectedTpl.hp;
        const unitAtk = inspectedServantEntry ? inspectedServantEntry.unit.atk : inspectedTpl.atk;
        const unitDef = inspectedServantEntry ? inspectedServantEntry.unit.def : inspectedTpl.def;
        const unitMag = inspectedServantEntry ? (inspectedServantEntry.unit.mag ?? inspectedTpl.mag ?? 0) : (inspectedTpl.mag || 0);
        const unitSpd = inspectedServantEntry ? inspectedServantEntry.unit.spd : inspectedTpl.spd;
        const unitMove = inspectedServantEntry ? inspectedServantEntry.unit.moveRange : inspectedTpl.moveRange;
        const unitRange = inspectedServantEntry ? inspectedServantEntry.unit.range : inspectedTpl.range;
        const price = Math.round(inspectedTpl.cost * 1.15);
        const unlockedList = allSpecSlots.unlockedBy[typeId] || [];
        const unlocked = unlockedList.length > 0;
        const canBuy = unlocked && save.metaGold >= price;
        const sources = specSlots.unlockedBy[typeId] || [];
        const reqHeroLv = inspectedTpl.requiredHeroLevel || inspectedMeta?.requiredHeroLevel || 1;
        const roleLabel = inspectedTpl.isBossMonster ? 'Чудище 7+ ур. (босс вылазки)' : inspectedTpl.role;
        return `
          <div class="modal-backdrop tavern-zone-backdrop" data-action="close-servant-bg">
            <div class="modal-box servant-info-modal" role="dialog" aria-modal="true" aria-label="${esc(inspectedTpl.name)}">
              <div class="hire-modal-head">
                <h3 class="modal-title" style="color:${esc(inspectedTpl.color)};">${esc(inspectedTpl.name)} <span class="gold mono">Ур. ${inspectedTpl.tier}</span>${count > 0 ? ` <span class="gold mono">×${count}</span>` : ''}</h3>
                <button type="button" class="btn-sm btn-ghost" data-action="close-servant" aria-label="Закрыть">✕</button>
              </div>
              <div class="muted" style="font-size:11.5px;margin-top:-4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                ${renderTypeBadgeHtml(getCreatureTypeMeta(inspectedTpl))}
                <span>${esc(roleLabel)} · ранг спец. ${inspectedTpl.tier} · ${inspectedTpl.tier} оч./ур.${reqHeroLv > 1 ? ` (с ${reqHeroLv} ур. героя)` : ''}</span>
              </div>
              <div class="servant-info-body">
                <canvas class="servant-info-canvas" width="96" height="106" data-inn-servant-canvas="${esc(typeId)}"></canvas>
                <div class="servant-info-stats tabular">
                  <div><span class="muted">В отряде / резерве:</span> <strong class="gold">${count}</strong> <span class="muted">(резерв: ${owned}, лимит: ${specCap})</span></div>
                  ${
                    count > 0
                      ? `
                        <div><span class="muted">ОЗ стека:</span> <strong>${stackHp}/${stackMaxHp}</strong> <span class="muted">(${unitHp} на ед.)</span></div>
                        <div><span class="muted">Атака стека:</span> <strong class="gold">${unitAtk * count}</strong> <span class="muted">(${unitAtk} на ед.)</span></div>
                      `
                      : `
                        <div><span class="muted">ОЗ (база):</span> <strong>${unitHp}</strong></div>
                        <div><span class="muted">Атака (база):</span> <strong class="gold">${unitAtk}</strong></div>
                      `
                  }
                  <div><span class="muted">Защита:</span> <strong>${unitDef}</strong>${unitMag > 0 ? ` · <span class="muted">Магия:</span> <strong>${unitMag}</strong>` : ''} · <span class="muted">Скорость:</span> <strong>${unitSpd}</strong></div>
                  <div><span class="muted">Ход:</span> <strong>${unitMove} гекс.</strong> · <span class="muted">Дальность:</span> <strong>${unitRange} гекс.</strong></div>
                  <div><span class="muted">Цена найма:</span> <strong class="gold">${price} зол.</strong></div>
                </div>
              </div>
              <div style="padding:5px 8px;border-radius:4px;background:rgba(16,18,16,0.55);border:1px solid rgba(212,184,122,0.18);">
                ${renderResistsRowHtml(inspectedTpl.resists)}
              </div>
              ${
                inspectedTpl.skillName
                  ? `<div class="soft" style="font-size:12px;">
                       <strong>${esc(inspectedTpl.skillName)}:</strong> ${esc(inspectedTpl.skillDesc)}
                     </div>`
                  : ''
              }
              <div class="${unlocked ? 'muted' : 'crimson'}" style="font-size:11px;">
                ${
                  sources.length > 0
                    ? `Лимит в отряд дают: ${sources.map((s) => `${esc(s.name)} (+${s.rank})`).join(', ')}`
                    : unlocked
                      ? `Специализация изучена: ${unlockedList.map((s) => `${esc(s.name)} (ур. ${s.rank})`).join(', ')}`
                      : `Закрыто для найма: прокачайте «Специализацию по существам»${reqHeroLv > 1 ? ` (с ${reqHeroLv} ур. героя)` : ''}`
                }
              </div>
              <div class="modal-actions" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  ${
                    maxTake > 0
                      ? `
                        <div class="qty-stepper tabular">
                          <button type="button" class="btn-sm" data-servant-adj="${esc(typeId)}:-1" ${count > 0 ? '' : 'disabled'}>−</button>
                          <strong class="emerald">${count}/${maxTake}</strong>
                          <button type="button" class="btn-sm" data-servant-adj="${esc(typeId)}:1" ${count < maxTake ? '' : 'disabled'}>+</button>
                        </div>
                      `
                      : ''
                  }
                  <button type="button" class="btn-sm ${canBuy ? 'btn-primary' : ''}" data-buy-creature="${esc(typeId)}" ${canBuy ? '' : 'disabled'}>
                    ${unlocked ? `Нанять (${price} зол.)` : reqHeroLv > 1 ? `Нужна спец. (${reqHeroLv}+ ур.)` : 'Нужна специализация'}
                  </button>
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
                  <div class="tavern-zone-body scroll-y">${modalMeta.body}</div>
                  ${modalMeta.footer || ''}
                </div>
              </div>
            `
            : ''
        }
        ${servantModalHtml}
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

  // Рисуем мини-портреты героев и существ внутри модалок трактирщика / карточки существа
  container.querySelectorAll('[data-inn-hero-canvas]').forEach((c) => {
    const heroId = c.getAttribute('data-inn-hero-canvas');
    const hero = save.heroes.find((h) => h.id === heroId);
    if (hero) drawHeroPortraitSprite(c, hero);
  });
  container.querySelectorAll('[data-inn-servant-canvas]').forEach((c) => {
    const typeId = c.getAttribute('data-inn-servant-canvas');
    const ctxMini = c.getContext('2d');
    if (!ctxMini) return;
    const tpl = getCreatureTemplate(typeId);
    if (!tpl) return;
    ctxMini.clearRect(0, 0, c.width, c.height);
    const drawSize = Math.min(c.width, c.height) * 0.88;
    drawUnitSprite(
      ctxMini,
      {
        id: `mini_${typeId}`,
        unitKind: 'support',
        supportTypeId: typeId,
        enemyTypeId: tpl.enemyTypeId || null,
        role: 'support',
        team: 'ally',
        color: tpl.color,
      },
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
  container.querySelectorAll('[data-inspect-servant]').forEach((el) => {
    el.addEventListener('click', () => actions.inspectTavernServant(el.getAttribute('data-inspect-servant')));
  });
  container.querySelectorAll('[data-action="close-servant"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.inspectTavernServant(null));
  });
  container.querySelector('[data-action="close-servant-bg"]')?.addEventListener('click', (e) => {
    if (e.target.getAttribute('data-action') === 'close-servant-bg') actions.inspectTavernServant(null);
  });
  container.querySelectorAll('[data-action="start-expedition"]').forEach((btn) => {
    btn.addEventListener('click', () => actions.startExpedition());
  });
  container.querySelectorAll('[data-map-size]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setMapSize(btn.getAttribute('data-map-size')));
  });
  container.querySelectorAll('[data-exp-difficulty]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setExpeditionDifficulty(btn.getAttribute('data-exp-difficulty')));
  });
  container.querySelectorAll('[data-castle-faction]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setCastleFaction(btn.getAttribute('data-castle-faction')));
  });
  container.querySelectorAll('[data-exp-goal]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setExpeditionGoalType(btn.getAttribute('data-exp-goal')));
  });
  container.querySelectorAll('[data-exp-rival-count]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setExpeditionRivalCount(Number(btn.getAttribute('data-exp-rival-count'))));
  });
  container.querySelectorAll('[data-exp-monster-adj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [enemyId, deltaStr] = btn.getAttribute('data-exp-monster-adj').split(':');
      actions.adjustExpeditionMonsterCount(enemyId, Number(deltaStr));
    });
  });
  container.querySelector('[data-action="buy-slot"]')?.addEventListener('click', () => actions.buyTavernSlot());
  container.querySelector('[data-action="hire-hero"]')?.addEventListener('click', () => actions.hireHero());
  container.querySelector('[data-action="refresh-shop"]')?.addEventListener('click', () => actions.refreshShopStock());
  container.querySelector('[data-action="tournament-register"]')?.addEventListener('click', () => actions.registerTournament());
  container.querySelector('[data-action="tournament-unregister"]')?.addEventListener('click', () => actions.unregisterTournament());
  container.querySelector('[data-action="tournament-test"]')?.addEventListener('click', () => actions.startTournamentTestBattle());
  container.querySelector('[data-action="raid-register"]')?.addEventListener('click', () => actions.registerRaid());
  container.querySelector('[data-action="raid-unregister"]')?.addEventListener('click', () => actions.unregisterRaid());
  container.querySelector('[data-action="raid-test"]')?.addEventListener('click', () => actions.startRaidTestMatch());
  container.querySelector('[data-action="hotseat-open-tournament"]')?.addEventListener('click', () => actions.openHotseatDraft('tournament'));
  container.querySelector('[data-action="hotseat-open-raid"]')?.addEventListener('click', () => actions.openHotseatDraft('raid'));
  container.querySelector('[data-action="hotseat-cancel"]')?.addEventListener('click', () => actions.closeHotseatDraft());
  container.querySelector('[data-action="hotseat-launch"]')?.addEventListener('click', () => actions.launchHotseatMatch());
  container.querySelectorAll('[data-hotseat-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [playerKey, heroId] = btn.getAttribute('data-hotseat-pick').split(':');
      actions.toggleHotseatHero(playerKey, heroId);
    });
  });

  container.querySelectorAll('[data-squad-toggle-hero]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleActiveHero(btn.getAttribute('data-squad-toggle-hero')));
  });
  container.querySelectorAll('[data-dismiss-hero]').forEach((btn) => {
    btn.addEventListener('click', () => actions.dismissHero(btn.getAttribute('data-dismiss-hero')));
  });
  container.querySelectorAll('[data-servant-adj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [typeId, deltaStr] = btn.getAttribute('data-servant-adj').split(':');
      actions.adjustActiveServant(typeId, Number(deltaStr));
    });
  });

  // Перетаскивание ячеек отряда в окне трактирщика (герои и существа)
  let dragFromSlot = null;
  container.querySelectorAll('[data-inn-slot-idx]').forEach((slotEl) => {
    const slotIdx = Number(slotEl.getAttribute('data-inn-slot-idx'));
    if (slotEl.getAttribute('draggable') === 'true') {
      slotEl.addEventListener('dragstart', (e) => {
        if (e.target && e.target.closest('button')) {
          e.preventDefault();
          return;
        }
        dragFromSlot = slotIdx;
        slotEl.classList.add('dragging');
        try {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(slotIdx));
        } catch {
          // ignore dataTransfer restrictions
        }
      });
      slotEl.addEventListener('dragend', () => {
        dragFromSlot = null;
        container.querySelectorAll('[data-inn-slot-idx]').forEach((el) => {
          el.classList.remove('dragging', 'drag-over');
        });
      });
    }
    slotEl.addEventListener('dragover', (e) => {
      if (dragFromSlot === null || dragFromSlot === slotIdx) return;
      e.preventDefault();
      try {
        e.dataTransfer.dropEffect = 'move';
      } catch {
        // ignore
      }
      slotEl.classList.add('drag-over');
    });
    slotEl.addEventListener('dragleave', () => {
      slotEl.classList.remove('drag-over');
    });
    slotEl.addEventListener('drop', (e) => {
      e.preventDefault();
      slotEl.classList.remove('drag-over');
      let from = dragFromSlot;
      if (from === null) {
        const raw = e.dataTransfer?.getData('text/plain');
        if (raw !== '') from = Number(raw);
      }
      dragFromSlot = null;
      if (Number.isInteger(from) && from !== slotIdx && actions.moveTavernSquadSlot) {
        actions.moveTavernSquadSlot(from, slotIdx);
      }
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
  const scene3dOverlay = createScene3DOverlay(canvas.parentElement);

  let hoverHit = null;
  let rafId = null;
  let lastTs = performance.now();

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
              title="Нажмите, чтобы посмотреть характеристики существа"
            >
              <div class="thb-top">
                <strong style="color:${esc(tpl.color)};">${esc(tpl.name)}</strong>
                <span class="mono gold">×${entry.count}</span>
              </div>
              <div class="thb-meta tabular">
                <span class="muted">Существо</span>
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
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const hero3dDescriptors = [];
    renderTavernScene(ctx, rect.width, rect.height, {
      save,
      hoverHit,
      timeSec: ts / 1000,
      hero3dActiveIds: scene3dOverlay.getReadyIds(),
      hero3dDescriptors,
    });
    scene3dOverlay.sync(hero3dDescriptors, rect.width, rect.height, dt, ts / 1000);
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    scene3dOverlay.dispose();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
  };
}
