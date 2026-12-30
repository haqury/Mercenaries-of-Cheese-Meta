import { getCreatureTemplate } from '../logic/constants.js';
import { formatItemStats } from '../logic/items.js';
import { esc } from './dom.js';

export function renderSummaryView(container, app, actions) {
  const sum = app.summary;
  const isExpeditionBattle = sum.mode === 'map_enemy' || sum.mode === 'map_castle';
  const isExtraction = sum.type === 'extraction';
  const isPvp = sum.type === 'pvp';

  const pendingLoot = sum.droppedItems ? sum.droppedItems.filter((d) => !d.decision).length : 0;
  const routeToLootModal = isExpeditionBattle && sum.victory && pendingLoot > 0;

  const isFled = Boolean(sum.fled);
  const canStayOnMap = Boolean(sum.stayOnMap);

  const isFailed = Boolean(sum.expeditionFailed);
  const continueLabel = isExtraction || sum.expeditionComplete
    ? 'Вернуться в таверну'
    : isPvp
      ? 'Вернуться в таверну'
      : isFailed
        ? 'В таверну (без добычи)'
        : sum.victory
          ? routeToLootModal
            ? `Распределить добычу (${pendingLoot})`
            : 'Вернуться на карту'
          : isFled || canStayOnMap
            ? 'Вернуться на карту'
            : 'В таверну (без добычи)';

  const postBonus = sum.castlePostBonus;
  const postCreaturesText =
    postBonus && postBonus.creatures
      ? Object.entries(postBonus.creatures)
          .filter(([, count]) => count > 0)
          .map(([id, count]) => `${getCreatureTemplate(id)?.name || id} +${count}`)
          .join(', ')
      : '';
  const syncGainedText =
    sum.creatureSync?.gained
      ? Object.entries(sum.creatureSync.gained)
          .filter(([, count]) => count > 0)
          .map(([id, count]) => `${getCreatureTemplate(id)?.name || id} +${count}`)
          .join(', ')
      : '';
  const syncLostText =
    sum.creatureSync?.lost
      ? Object.entries(sum.creatureSync.lost)
          .filter(([, count]) => count > 0)
          .map(([id, count]) => `${getCreatureTemplate(id)?.name || id} −${count}`)
          .join(', ')
      : '';

  const isHotseat = Boolean(sum.hotseat);
  const isExpeditionVictory = Boolean(isExtraction || (sum.expeditionComplete && sum.victory));
  const stats = sum.expeditionStats || null;
  const statusBadge = isExtraction
    ? 'ПОБЕДА · ВЫХОД'
    : isHotseat
      ? sum.winnerTeam === 'ally'
        ? 'ПОБЕДА ИГРОКА 1'
        : 'ПОБЕДА ИГРОКА 2'
      : isFailed
        ? 'ВЫЛАЗКА ПРОВАЛЕНА'
        : isExpeditionVictory
          ? 'ПОБЕДА В ВЫЛАЗКЕ'
          : isFled
            ? 'ПОБЕГ'
            : sum.victory
              ? 'ПОБЕДА'
              : 'ПОРАЖЕНИЕ';

  const modeVictoryLabel =
    stats?.goalType === 'rival'
      ? `Все соперники и их замки повержены (${stats.rivalsDefeated}/${stats.rivalsTotal}).`
      : stats?.goalType === 'monsters'
        ? `Отряд чудищ 7+ ур. повержен (существ: ${stats.monstersCreatures || stats.monstersTotal || 1}).`
        : stats?.goalType === 'hotseat_rival'
          ? `Схватка в режиме «Горячий стул» завершена.`
          : 'Эвакуация через портал успешно завершена.';

  const statsGridHtml =
    stats || isExtraction
      ? `
        <div class="action-card" style="background:rgba(78,168,109,0.12);border-color:rgba(78,168,109,0.52);">
          <div class="emerald" style="font-weight:700;font-size:13.5px;">
            ${isHotseat ? 'Итоги сражения' : 'Вылазка завершена — Победа!'}
          </div>
          <div class="soft" style="font-size:12.5px;margin-top:2px;">
            ${esc(modeVictoryLabel)}
          </div>
          <div class="tabular" style="display:flex;flex-wrap:wrap;gap:10px 18px;margin-top:6px;font-size:12.5px;">
            ${stats ? `<span>Время: <strong class="gold">Нед. ${stats.week || 1} · День ${stats.day || 1}</strong></span>` : ''}
            <span>Боёв выиграно: <strong class="gold">${stats?.battlesWon ?? sum.battlesWon ?? 0}</strong></span>
            <span>Замков: <strong class="gold">${stats?.castlesCaptured ?? sum.castlesCaptured ?? 0}</strong></span>
            ${stats ? `<span>Шахт: <strong class="gold">${stats.minesCaptured ?? 0}</strong></span>` : ''}
            ${stats ? `<span>Сундуков: <strong class="gold">${stats.chestsOpened ?? 0}</strong></span>` : ''}
            ${stats?.goalType === 'rival' ? `<span>Соперники: <strong class="emerald">${stats.rivalsDefeated}/${stats.rivalsTotal}</strong></span>` : ''}
            ${stats?.goalType === 'monsters' ? `<span>Чудища 7+: <strong class="emerald">${stats.monstersDefeated}/${stats.monstersTotal}</strong></span>` : ''}
            ${(sum.goldReward || 0) > 0 ? `<span>Награда: <strong class="gold">+${sum.goldReward} мета-зол.</strong></span>` : ''}
          </div>
          ${
            !isHotseat
              ? `<div class="muted" style="font-size:11.5px;margin-top:4px;">Весь опыт, уровни, перки, существа и предметы героев сохранены в таверне.</div>`
              : ''
          }
        </div>
      `
      : '';

  container.innerHTML = `
    <div class="summary-screen">
      <div class="summary-card">
        <div class="summary-header">
          <div>
            <h2 class="summary-title ${!isFailed && (sum.victory || isHotseat) ? 'gold' : 'crimson'}">${esc(sum.title)}</h2>
            <div class="muted tabular" style="margin-top:4px;font-size:13px;">
              ${
                isExtraction
                  ? `Снаряжения при героях: ${sum.extractedItems?.length || 0} · Мета-золото: +${sum.goldReward || 0} · Боёв: ${sum.battlesWon || 0} · Замков: ${sum.castlesCaptured || 0}`
                  : isHotseat
                    ? `Раундов: ${sum.rounds} · Режим «Горячий стул» (без изменения сохранений)`
                    : isFailed
                      ? `Раундов: ${sum.rounds} · Не осталось героев и захваченных замков`
                      : `Раундов: ${sum.rounds} · Награда: ${sum.goldReward > 0 ? `+${sum.goldReward} ${isPvp || isExpeditionVictory ? 'мета-зол.' : 'зол. карты'}` : '0'}`
              }
            </div>
          </div>
          <div class="mono" style="font-size:13px;color:${!isFailed && (sum.victory || isHotseat) ? '#77d497' : '#ef8a84'};font-weight:700;">
            ${statusBadge}
          </div>
        </div>

        ${statsGridHtml}

        ${
          isFailed
            ? `
              <div class="action-card" style="background:rgba(207,86,79,0.14);border-color:rgba(207,86,79,0.55);">
                <div class="crimson" style="font-weight:700;">Вылазка провалена</div>
                <div class="soft" style="font-size:12.5px;">
                  Не осталось ни одного героя и ни одного захваченного замка — продолжать вылазку невозможно.
                </div>
              </div>
            `
            : ''
        }

        ${
          sum.rows && sum.rows.length > 0
            ? `
              <div>
                <h3 class="panel-title" style="margin-bottom:8px;">Вклад героев в бой</h3>
                <div class="summary-table-wrap">
                  <table class="summary-table tabular">
                    <thead>
                      <tr>
                        <th>Герой</th>
                        <th>Урон</th>
                        <th>Поглощено</th>
                        <th>Лечение</th>
                        <th>Магия</th>
                        <th>Дебафы</th>
                        <th>Урон ауры</th>
                        <th>Баз. XP бафа</th>
                        <th>Доля XP (баф/спец)</th>
                        <th>Итого XP</th>
                        <th>Уровень</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${sum.rows
                        .map(
                          (r) => `
                            <tr>
                              <td><strong>${esc(r.name)}</strong> <span class="muted">(${esc(r.roleName)})</span></td>
                              <td>${r.damageDealt}</td>
                              <td>${r.damageAbsorbed}</td>
                              <td class="${r.healingDone > 0 ? 'emerald' : 'muted'}">${r.healingDone}</td>
                              <td class="${(r.magicContrib || 0) > 0 ? 'sapphire' : 'muted'}">${r.magicContrib || 0}</td>
                              <td class="${(r.debuffsApplied || 0) > 0 ? 'sapphire' : 'muted'}">${r.debuffsApplied || 0}</td>
                              <td class="${(r.auraDamage || 0) > 0 ? 'gold' : 'muted'}">${r.auraDamage || 0}</td>
                              <td class="${r.buffBaseXp > 0 ? 'sapphire' : 'muted'}">${r.buffBaseXp}</td>
                              <td class="${(r.buffXpShare || 0) + (r.specXpShare || 0) > 0 ? 'sapphire' : 'muted'}" title="Бафы: +${r.buffXpShare || 0}, Специализация: +${r.specXpShare || 0}">${(r.buffXpShare || 0) + (r.specXpShare || 0) > 0 ? `+${(r.buffXpShare || 0) + (r.specXpShare || 0)}` : '0'}</td>
                              <td class="gold"><strong>+${r.totalXp}</strong></td>
                              <td>
                                Ур. ${r.levelAfter}
                                ${r.levelsGained > 0 ? `<span class="emerald">(+${r.levelsGained})</span>` : ''}
                                ${typeof r.xpPctAfter === 'number' ? `<span class="muted tabular" style="font-size:11px;margin-left:3px;">${r.xpPctAfter.toFixed(1).replace(/\.0$/, '')}%</span>` : ''}
                              </td>
                            </tr>
                          `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `
            : ''
        }

        ${
          sum.supportLosses && sum.supportLosses.length > 0
            ? `
              <div class="action-card" style="background:rgba(207,86,79,0.08);border-color:rgba(207,86,79,0.4);">
                <div class="crimson" style="font-weight:700;">Потери существ (не восстанавливаются после боя)</div>
                <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:12.5px;">
                  ${sum.supportLosses
                    .map(
                      (l) =>
                        `<span class="soft">${esc(l.name)}: <strong class="crimson">-${l.lost}</strong> <span class="muted">(${l.before} → ${l.after}${l.after === 0 ? ', стек погиб' : ''})</span></span>`
                    )
                    .join('')}
                </div>
              </div>
            `
            : ''
        }

        ${
          sum.fallenHeroes && sum.fallenHeroes.length > 0
            ? `
              <div class="action-card" style="background:rgba(207,86,79,0.12);border-color:rgba(207,86,79,0.5);">
                <div class="crimson" style="font-weight:700;">Погибшие герои (удалены из отряда)</div>
                <div class="soft" style="font-size:12.5px;">
                  ${sum.fallenHeroes.map((h) => `<strong>${esc(h.name)}</strong> (ур. ${h.level || 1})`).join(', ')} — можно воскресить за золото в лазарете замка.
                </div>
              </div>
            `
            : ''
        }

        ${
          sum.fledHeroes && sum.fledHeroes.length > 0
            ? `
              <div class="action-card" style="background:rgba(223,179,80,0.12);border-color:rgba(223,179,80,0.45);">
                <div class="gold" style="font-weight:700;">Сбежавшие герои</div>
                <div class="soft" style="font-size:12.5px;">
                  ${sum.fledHeroes.map((h) => `<strong>${esc(h.name)}</strong> (ур. ${h.level || 1})`).join(', ')} — можно вернуть в строй за золото в лазарете замка. Все существа отряда погибли при побеге.
                </div>
              </div>
            `
            : ''
        }

        ${
          sum.necromancyRaised && sum.necromancyRaised.count > 0
            ? `
              <div class="action-card" style="background:rgba(106,217,207,0.1);border-color:rgba(106,217,207,0.45);">
                <div style="color:#6ad9cf;font-weight:700;">Некромантия</div>
                <div class="soft tabular" style="font-size:12.5px;">
                  Возрождено: <strong style="color:#6ad9cf;">${
                    Array.isArray(sum.necromancyRaised.entries) && sum.necromancyRaised.entries.length > 0
                      ? sum.necromancyRaised.entries
                          .map((e) => `+${e.count} ${esc(e.name)} (${e.pct}%)`)
                          .join(', ')
                      : `+${sum.necromancyRaised.count} ${esc(sum.necromancyRaised.name)}`
                  }</strong>
                  <span class="muted">(${sum.necromancyRaised.pct}%${sum.necromancyRaised.capped ? ' лимит' : ''} от ${sum.necromancyRaised.slain} павших не-нежити)</span>
                </div>
              </div>
            `
            : ''
        }

        ${
          isExtraction
            ? `
              ${
                postBonus && postBonus.postedCount > 0
                  ? `
                    <div class="action-card">
                      <div class="gold" style="font-weight:700;">Пост в замке (таверна)</div>
                      <div class="soft tabular" style="font-size:12.5px;">
                        Героев на посту: ${postBonus.postedCount} · Пассивный доход: <strong class="gold">+${postBonus.metaGold} мета-зол.</strong>
                        ${postCreaturesText ? ` · Пополнено в резерв: <strong class="emerald">${esc(postCreaturesText)}</strong>` : ''}
                      </div>
                    </div>
                  `
                  : ''
              }
              ${
                sum.returnedGarrisonNames && sum.returnedGarrisonNames.length > 0
                  ? `
                    <div class="action-card" style="background:rgba(91,147,214,0.08);border-color:rgba(91,147,214,0.4);">
                      <div class="sapphire" style="font-weight:700;">Возвращены из гарнизонов</div>
                      <div class="soft" style="font-size:12.5px;">
                        ${esc(sum.returnedGarrisonNames.join(', '))} — опыт, уровни, перки и экипировка сохранены.
                      </div>
                    </div>
                  `
                  : ''
              }
              ${
                syncGainedText || syncLostText
                  ? `
                    <div class="action-card">
                      <div class="gold" style="font-weight:700;">Существа в таверне</div>
                      <div class="soft tabular" style="font-size:12.5px;">
                        ${syncGainedText ? `Пополнено из отрядов: <strong class="emerald">${esc(syncGainedText)}</strong>` : ''}
                        ${syncGainedText && syncLostText ? ' · ' : ''}
                        ${syncLostText ? `Погибли в вылазке: <strong class="crimson">${esc(syncLostText)}</strong>` : ''}
                      </div>
                    </div>
                  `
                  : ''
              }
              <div>
                <h3 class="panel-title" style="margin-bottom:8px;">Герои вернулись с вещами при себе</h3>
                ${
                  !sum.extractedItems || sum.extractedItems.length === 0
                    ? `<div class="empty-state">У героев не было дополнительной экипировки в слотах, но весь опыт, уровни и перки сохранены.</div>`
                    : `<div class="summary-loot-grid">
                         ${sum.extractedItems
                           .map(
                             (it) => `
                               <div class="summary-loot-card">
                                 <div class="item-name rarity-${esc(it.rarity)}">${esc(it.name)}</div>
                                 <div class="item-meta">Ур. ${it.level} · ${esc(it.rarityName)}${it.ownerName ? ` · ${esc(it.ownerName)}` : ''}</div>
                                 <div class="item-stats tabular">${esc(formatItemStats(it))}</div>
                               </div>
                             `
                           )
                           .join('')}
                       </div>`
                }
              </div>
            `
            : sum.droppedItems && sum.droppedItems.length > 0
              ? `
                <div>
                  <div class="compact-row" style="margin-bottom:8px;">
                    <h3 class="panel-title">Выпавшая добыча</h3>
                    ${
                      isExpeditionBattle && sum.victory
                        ? `<span class="emerald" style="font-size:12px;">
                             Перенесётся в окно распределения (drag &amp; drop в слоты героев): <strong>${pendingLoot}</strong>
                           </span>`
                        : ''
                    }
                  </div>
                  <div class="summary-loot-grid">
                    ${sum.droppedItems
                      .map((entry, idx) => {
                        const it = entry.item;
                        const sellValue = isPvp ? it.metaValue : it.mapValue;
                        return `
                          <div class="summary-loot-card">
                            <div class="item-row-top">
                              <span class="item-name rarity-${esc(it.rarity)}">${esc(it.name)}</span>
                              <span class="item-meta tabular">Ур. ${it.level}</span>
                            </div>
                            <div class="item-meta">${esc(it.rarityName)}</div>
                            <div class="item-stats tabular">${esc(formatItemStats(it))}</div>
                            ${
                              isExpeditionBattle && sum.victory
                                ? `<div class="muted" style="font-size:11.5px;margin-top:4px;">Будет доступно для переноса в слоты героя.</div>`
                                : `<div style="display:flex;gap:6px;margin-top:4px;">
                                     ${
                                       entry.decision
                                         ? `<span class="${entry.decision === 'extract' ? 'emerald' : 'gold'}" style="font-size:12px;font-weight:600;">
                                              ${
                                                entry.decision === 'extract'
                                                  ? 'Отправлено на склад'
                                                  : `Продано (+${sellValue} зол.)`
                                              }
                                            </span>`
                                         : `<button type="button" class="btn-sm btn-emerald" data-loot-take="${idx}">
                                              ${isPvp ? 'На склад' : 'Забрать'}
                                            </button>
                                            <button type="button" class="btn-sm" data-loot-sell="${idx}">
                                              Продать (+${sellValue})
                                            </button>`
                                     }
                                   </div>`
                            }
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              `
              : !sum.victory && isExpeditionBattle
                ? `<div class="empty-state">${
                    isFled
                      ? 'Отряд сбежал с поля боя: существа погибли, а сбежавшие герои ждут возвращения в лазарете замка.'
                      : canStayOnMap
                        ? 'Отряд разбит, но у вас остались герои или захваченный замок — можно продолжить вылазку и воскресить павших в лазарете.'
                        : 'Вылазка завершена поражением. Добыча, золото карты и опыт текущей вылазки не перенесены в таверну.'
                  }</div>`
                : ''
        }

        <div class="summary-footer">
          <button type="button" class="btn-primary" data-action="summary-continue">
            ${esc(continueLabel)}
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-loot-take]').forEach((btn) => {
    btn.addEventListener('click', () => actions.summaryTakeLoot(Number(btn.getAttribute('data-loot-take'))));
  });
  container.querySelectorAll('[data-loot-sell]').forEach((btn) => {
    btn.addEventListener('click', () => actions.summarySellLoot(Number(btn.getAttribute('data-loot-sell'))));
  });
  container.querySelector('[data-action="summary-continue"]')?.addEventListener('click', () => actions.summaryContinue());
}
