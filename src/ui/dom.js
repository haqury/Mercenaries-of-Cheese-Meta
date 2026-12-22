export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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

export function openHireHeroModal({
  roleIds,
  roles,
  price,
  hasAllRoles = false,
  drawPortrait,
  onSelect,
}) {
  const existing = document.getElementById('hire-modal-backdrop');
  if (existing) existing.remove();

  const subtitle = hasAllRoles
    ? 'В таверне уже есть все 4 класса — выберите любого героя:'
    : 'Выберите один из недостающих классов в таверне:';

  const backdrop = document.createElement('div');
  backdrop.id = 'hire-modal-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-box hire-modal-box" role="dialog" aria-modal="true" aria-label="Нанять героя">
      <div class="hire-modal-head">
        <h3 class="modal-title">Нанять героя</h3>
        <span class="gold tabular" style="font-weight:600;">${esc(price)} зол.</span>
      </div>
      <div class="soft" style="font-size:12.5px;">${esc(subtitle)}</div>
      <div class="hire-grid">
        ${roleIds
          .map((roleId) => {
            const role = roles[roleId];
            if (!role) return '';
            const st = role.baseStats;
            return `
              <div class="hire-class-card" style="--role-accent:${esc(role.color)};">
                <div class="hire-class-top">
                  <canvas class="hire-class-portrait" width="76" height="92" data-hire-portrait="${esc(role.id)}"></canvas>
                  <div class="hire-class-info">
                    <div class="hire-class-name-row">
                      <strong class="hire-class-name">${esc(role.name)}</strong>
                      <span class="hire-class-tag">${esc(role.short)}</span>
                    </div>
                    <div class="hire-class-skill">
                      <span class="gold">${esc(role.skillName)}:</span>
                      <span class="muted">${esc(role.skillDesc)}</span>
                    </div>
                  </div>
                </div>
                <div class="hire-class-stats tabular">
                  <span>HP <strong>${st.hp}</strong></span>
                  <span>АТК <strong>${st.atk}</strong></span>
                  <span>ЗАЩ <strong>${st.def}</strong></span>
                  <span>МАГ <strong>${st.mag}</strong></span>
                  <span>СКР <strong>${st.spd}</strong></span>
                  <span>ДАЛ <strong>${role.range}</strong></span>
                </div>
                <button type="button" class="btn-primary btn-sm" data-hire-role="${esc(role.id)}">
                  Нанять: ${esc(role.name)}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="modal-actions">
        <button type="button" data-action="cancel">Отмена</button>
      </div>
    </div>
  `;

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('[data-action="cancel"]').addEventListener('click', close);
  backdrop.querySelectorAll('[data-hire-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const roleId = btn.getAttribute('data-hire-role');
      close();
      if (onSelect) onSelect(roleId);
    });
  });

  document.body.appendChild(backdrop);

  if (drawPortrait) {
    backdrop.querySelectorAll('[data-hire-portrait]').forEach((canvas) => {
      const roleId = canvas.getAttribute('data-hire-portrait');
      drawPortrait(canvas, { id: `preview_${roleId}`, role: roleId, level: 1 });
    });
  }
}
