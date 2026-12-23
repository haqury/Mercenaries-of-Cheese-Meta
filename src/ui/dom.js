import { BASE_HERO_STATS, ELEMENTS, ELEMENT_IDS, HERO_NAMES, INVESTABLE_STATS } from '../logic/constants.js';

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderTypeBadgeHtml(typeMeta, { inline = true } = {}) {
  if (!typeMeta || !typeMeta.name) return '';
  const col = typeMeta.color || '#efe7d2';
  const style = inline
    ? `color:${esc(col)};border:1px solid ${esc(col)}55;background:${esc(col)}18;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:700;white-space:nowrap;`
    : `color:${esc(col)};font-weight:700;`;
  return `<span class="unit-type-badge" style="${style}" title="${esc(typeMeta.desc || '')}">${esc(typeMeta.name)}</span>`;
}

export function renderResistsRowHtml(resists = {}, { showLabel = true, compact = false } = {}) {
  const chips = ELEMENT_IDS.map((elId) => {
    const el = ELEMENTS[elId];
    const val = Math.round(Number(resists?.[elId] ?? 0));
    const bonusHeal = val > 200 ? val - 200 : 0;
    const valCls =
      val > 100
        ? 'emerald'
        : val === 100
          ? 'sapphire'
          : val > 0
            ? 'gold'
            : val < 0
              ? 'crimson'
              : 'muted';
    const title =
      bonusHeal > 0
        ? `${el.name}: ${val}% (лечит +${bonusHeal}% бонус сверх 100%)`
        : val > 100
          ? `${el.name}: ${val}% (лечит на ${val - 100}% от урона)`
          : val === 100
            ? `${el.name}: 100% (иммунитет)`
            : val < 0
              ? `${el.name}: ${val}% (уязвимость, +${-val}% урона)`
              : `${el.name}: ${val}%`;
    return `<span title="${esc(title)}" style="display:inline-flex;align-items:center;gap:2px;"><span style="color:${esc(el.color)}">${esc(el.short)}</span> <strong class="${valCls}">${val}%${bonusHeal > 0 ? '↑' : ''}</strong></span>`;
  }).join('');
  if (compact) {
    return `<div class="unit-resists-row tabular" style="display:flex;flex-wrap:wrap;gap:3px 7px;font-size:10.5px;">${chips}</div>`;
  }
  return `
    <div class="unit-resists-row tabular" style="display:flex;flex-wrap:wrap;gap:4px 9px;font-size:11px;align-items:center;">
      ${showLabel ? `<span class="muted" style="width:100%;">Сопротивление стихиям (>100% лечит · >200% бонус леч.):</span>` : ''}
      ${chips}
    </div>
  `;
}

export function showToast(message, duration = 2600) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 220ms ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 240);
  }, duration);
}

export function openConfirmModal({ title, body, confirmText = 'Подтвердить', cancelText = 'Отмена', danger = false, onConfirm }) {
  const existing = document.getElementById('confirm-modal-backdrop');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'confirm-modal-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-box" role="dialog" aria-modal="true">
      <h3 class="modal-title">${esc(title)}</h3>
      <div class="soft">${esc(body)}</div>
      <div class="modal-actions">
        <button type="button" data-action="cancel">${esc(cancelText)}</button>
        <button type="button" class="${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm">${esc(confirmText)}</button>
      </div>
    </div>
  `;

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('[data-action="cancel"]').addEventListener('click', close);
  backdrop.querySelector('[data-action="confirm"]').addEventListener('click', () => {
    close();
    if (onConfirm) onConfirm();
  });
  document.body.appendChild(backdrop);
}

function pickRandomName(roleId, usedNames = []) {
  const pool = HERO_NAMES[roleId] || HERO_NAMES.warrior;
  const free = pool.filter((n) => !usedNames.includes(n));
  const list = free.length ? free : pool;
  return list[Math.floor(Math.random() * list.length)];
}

function computePreviewStats(_role, preset) {
  const base = BASE_HERO_STATS;
  const bonus = preset?.bonusStats || {};
  const perPt = {};
  for (const st of INVESTABLE_STATS) perPt[st.id] = st.perPoint;
  return {
    hp: Math.round((base.hp || 0) + (bonus.hp || 0) * perPt.hp),
    atk: Math.round((base.atk || 0) + (bonus.atk || 0) * perPt.atk),
    def: Math.round((base.def || 0) + (bonus.def || 0) * perPt.def),
    ranged: Math.round((base.ranged || 0) + (bonus.ranged || 0) * perPt.ranged),
    mag: Math.round((base.mag || 0) + (bonus.mag || 0) * perPt.mag),
    mp: Math.round((base.mp || 0) + (bonus.mp || 0) * perPt.mp),
  };
}

/**
 * Конструктор найма героя из 2 шагов:
 * 1) Персонаж: чистый выбор внешности (без надписей) первым пунктом + тип/характеристики, имя и место назначения
 * 2) Способность: стартовая способность (открывается на 1 уровне)
 */
export function openHireHeroModal({
  roleIds,
  roles,
  presets = [],
  startingAbilities = [],
  usedNames = [],
  hasSquadRoom = true,
  hasReserveRoom = true,
  price,
  heroLevel = 1,
  drawPortrait,
  onSelect,
}) {
  const existing = document.getElementById('hire-modal-backdrop');
  if (existing) existing.remove();

  const initialRole = roleIds[0] || 'warrior';
  const state = {
    roleId: initialRole,
    portraitSeed: Math.floor(Math.random() * 5),
    name: pickRandomName(initialRole, usedNames),
    presetId: presets[0]?.id || 'ratnik',
    joinSquad: hasSquadRoom,
  };

  const backdrop = document.createElement('div');
  backdrop.id = 'hire-modal-backdrop';
  backdrop.className = 'modal-backdrop';

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  const renderModal = () => {
    const curRole = roles[state.roleId] || roles.warrior;
    const curPreset = presets.find((p) => p.id === state.presetId) || presets[0];

    const stepBody = `
      <div class="hire-appearance-strip">
        ${roleIds
          .map((roleId) => {
            const role = roles[roleId];
            if (!role) return '';
            const selected = state.roleId === roleId;
            return `
              <button
                type="button"
                class="hire-appearance-tile ${selected ? 'selected' : ''}"
                data-pick-role="${esc(role.id)}"
                aria-label="Образ"
              >
                <canvas class="hire-appearance-canvas" width="92" height="110" data-hire-portrait="${esc(role.id)}"></canvas>
              </button>
            `;
          })
          .join('')}
      </div>
      <div class="hire-variant-dots" role="group" aria-label="Вариант">
        ${[0, 1, 2, 3, 4]
          .map(
            (seed) =>
              `<button type="button" class="hire-variant-dot ${state.portraitSeed === seed ? 'active' : ''}" data-pick-seed="${seed}" aria-label="${seed + 1}"></button>`
          )
          .join('')}
      </div>
      <div class="hire-preset-grid scroll-y">
        ${presets
          .map((pr) => {
            const selected = state.presetId === pr.id;
            const st = computePreviewStats(curRole, pr);
            return `
              <button type="button" class="hire-option-card ${selected ? 'selected' : ''}" data-pick-preset="${esc(pr.id)}">
                <div class="hire-option-top">
                  <strong class="gold">${esc(pr.name)}</strong>
                  <span class="muted" style="font-size:11px;">${esc(pr.summary)}</span>
                </div>
                <div class="hire-class-stats tabular">
                  <span>HP <strong>${st.hp}</strong></span>
                  <span>СИЛ <strong>${st.atk}</strong></span>
                  <span>ЗАЩ <strong>${st.def}</strong></span>
                  <span>СТР <strong>${st.ranged}</strong></span>
                  <span>МАГ <strong>${st.mag}</strong></span>
                  <span>MP <strong>${st.mp}</strong></span>
                </div>
                <div class="muted" style="font-size:11px;">Снаряжение: ${esc(pr.gearLabel)}</div>
              </button>
            `;
          })
          .join('')}
      </div>
      <div class="hire-customize-row">
        <label class="hire-field">
          <span class="muted">Имя героя</span>
          <div style="display:flex;gap:6px;">
            <input type="text" class="hire-name-input" id="hire-hero-name" maxlength="20" value="${esc(state.name)}" placeholder="Введите имя" />
            <button type="button" class="btn-sm" data-action="rand-name" title="Случайное имя">🎲</button>
          </div>
        </label>
        <div class="hire-field">
          <span class="muted">Куда поместить</span>
          <div class="hire-dest-row">
            <button type="button" class="btn-sm ${state.joinSquad ? 'btn-active' : ''}" data-pick-dest="squad" ${hasSquadRoom ? '' : 'disabled'}>
              В отряд
            </button>
            <button type="button" class="btn-sm ${!state.joinSquad ? 'btn-active' : ''}" data-pick-dest="reserve" ${hasReserveRoom ? '' : 'disabled'}>
              В резерв
            </button>
          </div>
        </div>
      </div>
      <div class="hire-summary-strip">
        <span>Тип: <strong class="gold">${esc(curPreset?.name || '—')}</strong></span>
        <span>Навык: <strong class="emerald">+1 очко способностей</strong> (выбор в окне героя)</span>
      </div>
    `;

    backdrop.innerHTML = `
      <div class="modal-box hire-modal-box hire-wizard-box" role="dialog" aria-modal="true" aria-label="Создание героя">
        <div class="hire-modal-head">
          <h3 class="modal-title">Найм героя</h3>
          <span class="gold tabular" style="font-weight:700;">${esc(price)} зол.</span>
        </div>
        <div class="hire-step-body">${stepBody}</div>
        <div class="modal-actions">
          <button type="button" data-action="cancel">Отмена</button>
          <button type="button" class="btn-primary" data-action="confirm-hire">Нанять за ${esc(price)} зол.</button>
        </div>
      </div>
    `;

    backdrop.querySelector('[data-action="cancel"]').addEventListener('click', close);

    backdrop.querySelectorAll('[data-pick-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRole = btn.getAttribute('data-pick-role');
        if (nextRole && nextRole !== state.roleId) {
          state.roleId = nextRole;
          state.name = pickRandomName(nextRole, usedNames);
        }
        renderModal();
      });
    });
    backdrop.querySelector('#hire-hero-name')?.addEventListener('input', (e) => {
      state.name = e.target.value;
    });
    backdrop.querySelector('[data-action="rand-name"]')?.addEventListener('click', () => {
      state.name = pickRandomName(state.roleId, [...usedNames, state.name]);
      renderModal();
    });
    backdrop.querySelectorAll('[data-pick-seed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portraitSeed = Number(btn.getAttribute('data-pick-seed'));
        renderModal();
      });
    });
    backdrop.querySelectorAll('[data-pick-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.presetId = btn.getAttribute('data-pick-preset');
        renderModal();
      });
    });
    backdrop.querySelectorAll('[data-pick-dest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dest = btn.getAttribute('data-pick-dest');
        state.joinSquad = dest === 'squad' ? hasSquadRoom : !hasReserveRoom;
        renderModal();
      });
    });
    backdrop.querySelector('[data-action="confirm-hire"]')?.addEventListener('click', () => {
      const payload = {
        roleId: state.roleId,
        portraitSeed: state.portraitSeed,
        name: (state.name || '').trim() || pickRandomName(state.roleId, usedNames),
        presetId: state.presetId,
        joinSquad: state.joinSquad,
      };
      close();
      if (onSelect) onSelect(payload);
    });

    if (drawPortrait) {
      backdrop.querySelectorAll('[data-hire-portrait]').forEach((canvas) => {
        const roleId = canvas.getAttribute('data-hire-portrait');
        drawPortrait(canvas, { id: `preview_${roleId}`, role: roleId, portraitSeed: state.portraitSeed, level: 1 });
      });
    }
  };

  renderModal();
  document.body.appendChild(backdrop);
}
