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
