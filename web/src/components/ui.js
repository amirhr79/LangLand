import { icon } from './icons.js';

let toastTimer = null;

export function toast(message, type = 'info') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    document.body.appendChild(root);
  }
  root.innerHTML = `<div class="toast toast-${type}" role="status">${icon(type === 'error' ? 'info' : 'check', 18)}<span></span></div>`;
  root.querySelector('span').textContent = message;
  root.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => root.classList.remove('show'), 3200);
}

export function openModal({ title, body, actions = [], wide = false, onClose }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3></h3>
        <button class="icon-btn modal-close" aria-label="بستن">${icon('close', 20)}</button>
      </div>
      <div class="modal-body"></div>
      <div class="modal-actions"></div>
    </div>`;
  overlay.querySelector('h3').textContent = title;
  const bodyEl = overlay.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  const actionsEl = overlay.querySelector('.modal-actions');
  const close = () => {
    overlay.remove();
    onClose?.();
  };
  for (const action of actions) {
    const btn = document.createElement('button');
    btn.className = `btn ${action.variant || 'btn-ghost'}`;
    btn.textContent = action.label;
    btn.addEventListener('click', async () => {
      if (action.onClick) await action.onClick(close);
      else close();
    });
    actionsEl.appendChild(btn);
  }
  overlay.querySelector('.modal-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
  return { el: overlay, close, body: bodyEl };
}

export function confirmDialog(message, { title = 'تأیید', danger = false } = {}) {
  return new Promise((resolve) => {
    openModal({
      title,
      body: `<p class="confirm-text"></p>`,
      actions: [
        { label: 'انصراف', variant: 'btn-ghost', onClick: (close) => { close(); resolve(false); } },
        { label: danger ? 'حذف' : 'تأیید', variant: danger ? 'btn-danger' : 'btn-primary', onClick: (close) => { close(); resolve(true); } },
      ],
      onClose: () => resolve(false),
    });
    document.querySelector('.confirm-text').textContent = message;
  });
}

export function openSheet({ title, body, onClose, className = '' }) {
  const overlay = document.createElement('div');
  overlay.className = 'sheet-overlay';
  overlay.innerHTML = `
    <div class="sheet ${className}" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h3></h3>
        <button class="icon-btn sheet-close" aria-label="بستن">${icon('close', 20)}</button>
      </div>
      <div class="sheet-body"></div>
    </div>`;
  overlay.querySelector('h3').textContent = title;
  const bodyEl = overlay.querySelector('.sheet-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  const close = () => {
    overlay.classList.add('closing');
    setTimeout(() => overlay.remove(), 180);
    onClose?.();
  };
  overlay.querySelector('.sheet-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));
  return { el: overlay, close, body: bodyEl };
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function emptyState(iconName, title, subtitle) {
  return `<div class="empty-state">${icon(iconName, 48)}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(subtitle)}</p></div>`;
}
