import { MAX_EXTRACT_SLOTS, MAX_SUPPORT_UNITS, OBJECT_TYPES, ROLES, SUPPORT_UNIT_TYPES } from '../logic/constants.js';
import { formatItemStats } from '../logic/items.js';
import { getCapturedCastles, getGarrisonedHeroes } from '../logic/mapLogic.js';
import { pixelToMapTile, renderMapCanvas } from '../render/mapRenderer.js';
import { esc } from './dom.js';
import { bindPerkDrawerEvents, renderPerkDrawerHtml } from './perkPanel.js';

function describeTile(tile) {
  if (!tile) return '';
  const names = {
    grass: 'Луг (1.5 хода)',
    road: 'Дорога (1 ход)',
    forest: 'Лес (2 хода)',
    mountain: 'Горы (непроходимо)',
    water: 'Вода (непроходимо)',
  };
  let text = names[tile.type] || '';
  const obj = tile.object;
  if (obj) {
    if (obj.type === OBJECT_TYPES.ENEMY && !obj.cleared) {
      text += ` · Враги: ${obj.label} (сила ×${obj.enemy.scale})`;
    } else if (obj.type === OBJECT_TYPES.CASTLE) {
      text += obj.captured
        ? ` · Ваш замок «${obj.label}» ур.${obj.level}${obj.garrisonHero ? ` (гарнизон: ${obj.garrisonHero.name})` : ''}`
        : ` · Замок «${obj.label}» (гарнизон ×${obj.enemy.scale})`;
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

export function renderMapView(container, app, actions) {
  const exp = app.expedition;
  const currentTile = exp.tiles[exp.heroPos.y][exp.heroPos.x];
  const currentObj = currentTile.object;
  const capturedCastles = getCapturedCastles(exp);
  const garrisonedList = getGarrisonedHeroes(exp);
  const maxSupport = exp.maxSupportUnits || MAX_SUPPORT_UNITS;

  let contextualHtml = '';
  if (currentObj && currentObj.type === OBJECT_TYPES.ALTAR) {
    contextualHtml = `
      <div class="action-card">
        <div class="gold" style="font-weight:700;">Алтарь союзников</div>
        <div class="muted" style="font-size:11.5px;">Юниты поддержки усиливают героев аурами и ослабляют врагов.</div>
        <div class="slot-strip">
          ${currentObj.offers
            .map((o) => {
              const disabled = exp.supportUnits.length >= maxSupport || exp.localGold < o.cost;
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
  } else if (currentObj && currentObj.type === OBJECT_TYPES.CASTLE && currentObj.captured) {
    const canUp = exp.localGold >= currentObj.upgradeCost;
    const gHero = currentObj.garrisonHero;
    let garrisonHtml = '';

    if (gHero) {
      const incomeBonus = 22 + gHero.level * 8;
      const spec = gHero.perks?.creatureSpec || { rank: 0, unitTypeId: 'banner_guard' };
      const specTpl = SUPPORT_UNIT_TYPES[spec.unitTypeId] || SUPPORT_UNIT_TYPES.banner_guard;
      const discountPct = Math.min(0.45, 0.25 + (spec.rank || 0) * 0.05);
      const specCost = Math.max(20, Math.round(specTpl.cost * (1 - discountPct)));
      const canHireSpec = exp.supportUnits.length < maxSupport && exp.localGold >= specCost;
      garrisonHtml = `
        <div class="divider" style="margin:4px 0;"></div>
        <div class="sapphire" style="font-size:12px;font-weight:700;">
          Гарнизон: ${esc(gHero.name)} (ур. ${gHero.level})
        </div>
        <div class="muted tabular" style="font-size:11.5px;">
          +${incomeBonus} зол./ход · +${Math.round((0.06 + Math.min(0.12, (gHero.level - 1) * 0.015)) * 100)}% ЗАЩ отряду · реген +${Math.round((0.08 + (gHero.perks?.magic?.rank || 0) * 0.02) * 100)}% после боя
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
      const canAssign = exp.heroes.length > 1;
      const selectedId =
        exp.heroes.find((h) => h.id === app.garrisonPickHeroId)?.id || exp.heroes[0]?.id || '';
      garrisonHtml = `
        <div class="divider" style="margin:4px 0;"></div>
        <div class="muted" style="font-size:11.5px;">
          ${canAssign ? 'Оставьте героя для дохода, защиты отряда и скидки на профильный найм:' : 'В отряде должен остаться минимум 1 герой.'}
        </div>
        <div class="map-garrison-row">
          <select class="perk-select" id="garrison-hero-select" ${canAssign ? '' : 'disabled'}>
            ${exp.heroes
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

    contextualHtml = `
      <div class="action-card">
        <div class="emerald" style="font-weight:700;">${esc(currentObj.label)} (ур. ${currentObj.level})</div>
        <div class="soft" style="font-size:12px;">
          Доход: +${currentObj.income} зол./ход · Бонус отряда: +${currentObj.level * 5}% АТК, +${currentObj.level * 8}% ЗАЩ.
        </div>
        <button type="button" class="btn-sm btn-primary" data-upgrade-castle="${esc(currentObj.id)}" ${canUp ? '' : 'disabled'}>
          Улучшить замок (${currentObj.upgradeCost} зол.)
        </button>
        ${garrisonHtml}
      </div>
    `;
  } else if (currentObj && currentObj.type === OBJECT_TYPES.PORTAL) {
    contextualHtml = `
      <div class="action-card">
        <div class="sapphire" style="font-weight:700;">Портал выхода</div>
        <div class="soft" style="font-size:12px;">
          Сохранит опыт, уровни, перки героев (включая гарнизоны) и ${exp.extractSlots.length}/${MAX_EXTRACT_SLOTS} предметов в таверну.
        </div>
        <button type="button" class="btn-sm btn-emerald" data-action="extract-portal">
          Выйти через портал
        </button>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="map-layout">
      <div class="canvas-stage">
        <canvas id="map-canvas"></canvas>
        <div id="map-hover-tip" class="map-hover-tip">Кликните по клетке, чтобы переместить отряд</div>
      </div>
      <aside class="map-sidebar">
        <div class="sidebar-section">
          <h3 class="sidebar-heading">
            <span>Поход · Ход ${exp.turn}</span>
            <span class="tabular soft">ОД ${Number(exp.movePoints.toFixed(1))}/${exp.maxMovePoints}</span>
          </h3>
          <div class="compact-row tabular">
            <span class="muted">Золото карты:</span>
            <strong class="gold">${exp.localGold}</strong>
          </div>
          <div class="compact-row tabular">
            <span class="muted">Захвачено замков:</span>
            <strong class="soft">${capturedCastles.length}</strong>
          </div>
          ${
            garrisonedList.length > 0
              ? `<div class="compact-row tabular">
                   <span class="muted">Гарнизоны (${garrisonedList.length}):</span>
                   <strong class="sapphire">ЗАЩ +${Math.round(exp.capturedCastleBonusDef * 100)}% · рег +${Math.round((exp.capturedCastleRegenPct || 0) * 100)}%</strong>
                 </div>`
              : ''
          }
          <div class="compact-row tabular">
            <span class="muted">Уровень лута / сила:</span>
            <strong class="soft">Ур.${exp.lootLevel} / ${exp.entryPower}</strong>
          </div>
        </div>

        ${contextualHtml ? `<div class="sidebar-section">${contextualHtml}</div>` : ''}

        <div class="sidebar-section scroll-y" style="flex:1;">
          <h3 class="sidebar-heading">
            <span>Перки отряда</span>
            <span class="tabular muted">${exp.heroes.length} гер.</span>
          </h3>
          <div class="slot-strip" style="margin-bottom:10px;">
            ${exp.heroes
              .map((h) => {
                const free = h.perkPoints || 0;
                const open = app.mapPerkHeroId === h.id;
                return `
                  <div>
                    <div class="mini-item">
                      <div class="mini-item-main">
                        <div class="mini-item-title">${esc(h.name)} <span class="muted" style="font-weight:400;">ур.${h.level}</span></div>
                        <div class="mini-item-sub">${esc(ROLES[h.role].name)} · ОЗ ${Math.round((h.currentHpRatio ?? 1) * 100)}%</div>
                      </div>
                      <button type="button" class="btn-sm ${free > 0 ? 'btn-primary' : open ? 'btn-active' : 'btn-ghost'}" data-map-toggle-perk="${esc(h.id)}">
                        Перки${free > 0 ? ` (+${free})` : ''}
                      </button>
                    </div>
                    ${open ? renderPerkDrawerHtml(h, 'map') : ''}
                  </div>
                `;
              })
              .join('')}
          </div>

          <h3 class="sidebar-heading">
            <span>Поддержка</span>
            <span class="tabular muted">${exp.supportUnits.length}/${maxSupport}</span>
          </h3>
          <div class="slot-strip" style="margin-bottom:10px;">
            ${
              exp.supportUnits.length === 0
                ? `<div class="muted" style="font-size:12px;">Наймите юнитов на алтаре или переведите из резерва через специализацию.</div>`
                : exp.supportUnits
                    .map((su) => {
                      const tpl = SUPPORT_UNIT_TYPES[su.typeId];
                      return `
                        <div class="mini-item">
                          <div class="mini-item-main">
                            <div class="mini-item-title">${esc(tpl.name)}${Number(su.count || 1) > 1 ? ` <span class="gold">×${Number(su.count)}</span>` : ''}${su.specRank > 0 ? ` <span class="soft" style="font-size:11px;">(ур. ${su.specRank})</span>` : ''}</div>
                            <div class="mini-item-sub">${esc(tpl.skillName)}${su.fromReserve ? ' · резерв' : ''}</div>
                          </div>
                          <button type="button" class="btn-sm btn-ghost" data-dismiss-support="${esc(su.id)}" title="Отпустить">×</button>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>

          <h3 class="sidebar-heading">
            <span>Слоты выноса</span>
            <span class="tabular emerald">${exp.extractSlots.length}/${MAX_EXTRACT_SLOTS}</span>
          </h3>
          <div class="slot-strip" style="margin-bottom:10px;">
            ${
              exp.extractSlots.length === 0
                ? `<div class="muted" style="font-size:12px;">Пусто. Всё здесь сохранится при выходе через портал.</div>`
                : exp.extractSlots
                    .map(
                      (it) => `
                        <div class="mini-item" title="${esc(formatItemStats(it))}">
                          <div class="mini-item-main">
                            <div class="mini-item-title rarity-${esc(it.rarity)}">${esc(it.name)}</div>
                            <div class="mini-item-sub">Ур.${it.level} · ${esc(formatItemStats(it))}</div>
                          </div>
                          <button type="button" class="btn-sm btn-ghost" data-to-field="${esc(it.id)}" title="В походную сумку">↓</button>
                        </div>
                      `
                    )
                    .join('')
            }
          </div>

          <h3 class="sidebar-heading">
            <span>Добыча в походе</span>
            <span class="tabular muted">${exp.fieldLoot.length}</span>
          </h3>
          <div class="slot-strip">
            ${
              exp.fieldLoot.length === 0
                ? `<div class="muted" style="font-size:12px;">Добытые предметы можно продать за золото карты или переложить в слот выноса.</div>`
                : exp.fieldLoot
                    .map(
                      (it) => `
                        <div class="mini-item" title="${esc(formatItemStats(it))}">
                          <div class="mini-item-main">
                            <div class="mini-item-title rarity-${esc(it.rarity)}">${esc(it.name)}</div>
                            <div class="mini-item-sub">Ур.${it.level} · +${it.mapValue} зол.</div>
                          </div>
                          <div style="display:flex;gap:3px;">
                            <button type="button" class="btn-sm" style="padding:2px 6px;" data-to-extract="${esc(it.id)}" title="В слот выноса" ${exp.extractSlots.length >= MAX_EXTRACT_SLOTS ? 'disabled' : ''}>↑</button>
                            <button type="button" class="btn-sm btn-ghost" style="padding:2px 6px;" data-sell-field="${esc(it.id)}" title="Продать за золото карты">$</button>
                          </div>
                        </div>
                      `
                    )
                    .join('')
            }
          </div>
        </div>

        <div class="map-footer">
          <div class="muted" style="font-size:11.5px;max-height:36px;overflow:hidden;">
            ${esc(exp.log[0] || '')}
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-primary" style="flex:1;" data-action="end-turn">
              Следующий ход
            </button>
            <button type="button" class="btn-danger btn-sm" data-action="abort-expedition">
              Отступить
            </button>
          </div>
        </div>
      </aside>
    </div>
  `;

  // Кнопки панели
  container.querySelector('[data-action="end-turn"]')?.addEventListener('click', () => actions.endMapTurn());
  container.querySelector('[data-action="abort-expedition"]')?.addEventListener('click', () => actions.abortExpedition());
  container.querySelector('[data-action="extract-portal"]')?.addEventListener('click', () => actions.extractViaPortal());
  container.querySelectorAll('[data-hire-support]').forEach((btn) => {
    btn.addEventListener('click', () => actions.hireSupport(btn.getAttribute('data-hire-support')));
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
  container.querySelector('#garrison-hero-select')?.addEventListener('change', (e) => {
    app.garrisonPickHeroId = e.target.value;
  });
  container.querySelectorAll('[data-assign-garrison]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sel = container.querySelector('#garrison-hero-select');
      const heroId = sel ? sel.value : exp.heroes[0]?.id;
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
  container.querySelectorAll('[data-sell-field]').forEach((btn) => {
    btn.addEventListener('click', () => actions.sellMapFieldItem(btn.getAttribute('data-sell-field')));
  });
  container.querySelectorAll('[data-to-extract]').forEach((btn) => {
    btn.addEventListener('click', () => actions.moveMapItemToExtract(btn.getAttribute('data-to-extract')));
  });
  container.querySelectorAll('[data-to-field]').forEach((btn) => {
    btn.addEventListener('click', () => actions.moveMapItemToField(btn.getAttribute('data-to-field')));
  });

  // Canvas loop & interaction
  const canvas = container.querySelector('#map-canvas');
  const tipEl = container.querySelector('#map-hover-tip');
  let hoverTile = null;
  let lastMetrics = null;
  let rafId = null;
  const ctx = canvas.getContext('2d');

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

  const onMove = (e) => {
    if (!lastMetrics) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    hoverTile = pixelToMapTile(px, py, lastMetrics);
    if (tipEl) {
      if (hoverTile) {
        const tile = exp.tiles[hoverTile.y][hoverTile.x];
        tipEl.textContent = describeTile(tile);
      } else {
        tipEl.textContent = 'Кликните по клетке, чтобы переместить отряд';
      }
    }
  };

  const onClick = (e) => {
    if (!lastMetrics || app.mapTravel?.active) return;
    const rect = canvas.getBoundingClientRect();
    const tile = pixelToMapTile(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    if (tile) actions.clickMapTile(tile.x, tile.y);
  };

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);

  const frame = (ts) => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const result = renderMapCanvas(ctx, rect.width, rect.height, exp, hoverTile, ts / 1000, app.mapTravel);
    lastMetrics = result.metrics;
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
  };
}
