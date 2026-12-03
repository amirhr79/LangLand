import { icon } from './icons.js';

let toastTimer = null;

// پیام کوتاه نتیجه؛ با aria-live اعلام می‌شود و می‌تواند یک اقدام «برگرداندن» داشته باشد.
export function toast(message, type = 'info', { actionLabel, onAction } = {}) {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  root.innerHTML = `<div class="toast toast-${type}" role="status">${icon(type === 'error' ? 'info' : 'check', 18)}<span></span>${actionLabel ? `<button class="toast-action" type="button"></button>` : ''}</div>`;
  root.querySelector('span').textContent = message;
  const actionBtn = root.querySelector('.toast-action');
  if (actionBtn) {
    actionBtn.textContent = actionLabel;
    actionBtn.addEventListener('click', () => {
      root.classList.remove('show');
      onAction?.();
    });
  }
  root.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => root.classList.remove('show'), actionLabel ? 6000 : 3200);
}

let dialogSeq = 0;

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** آیا یک مودال یا شیت باز است؟ (برای غیرفعال کردن میان‌برهای صفحهٔ زیرین) */
export function isDialogOpen() {
  return !!document.querySelector('.modal-overlay, .sheet-overlay:not(.closing)');
}

/** آیا رویداد صفحه‌کلید از یک فیلد قابل‌ویرایش آمده است؟ */
export function isEditableTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

// مدیریت فوکوس مشترک: فوکوس اولیه، چرخش Tab داخل دیالوگ، Escape و بازگرداندن فوکوس
function setupDialogA11y(overlay, dialogEl, close) {
  const previous = document.activeElement;
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const items = [...dialogEl.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!items.length) { e.preventDefault(); dialogEl.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    // سایر کلیدها به میان‌برهای صفحهٔ زیرین (مرور/کتاب‌خوان) نرسند
    e.stopPropagation();
  });
  requestAnimationFrame(() => {
    const target = dialogEl.querySelector('[autofocus]') || dialogEl.querySelector('.modal-actions .btn-primary, .modal-actions .btn-danger') || dialogEl;
    target.focus?.({ preventScroll: true });
  });
  return () => {
    if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
      previous.focus({ preventScroll: true });
    }
  };
}

export function openModal({ title, body, actions = [], wide = false, onClose }) {
  const titleId = `dlg-title-${++dialogSeq}`;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
      <div class="modal-head">
        <h3 id="${titleId}"></h3>
        <button class="icon-btn modal-close" aria-label="بستن">${icon('close', 20)}</button>
      </div>
      <div class="modal-body"></div>
      <div class="modal-actions"></div>
    </div>`;
  overlay.querySelector('h3').textContent = title;
  const dialogEl = overlay.querySelector('.modal');
  const bodyEl = overlay.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  const actionsEl = overlay.querySelector('.modal-actions');
  let closed = false;
  let restoreFocus = () => {};
  // close فقط یک بار اجرا می‌شود؛ onClose پس از حذف مودال صدا زده می‌شود
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    restoreFocus();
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
  restoreFocus = setupDialogA11y(overlay, dialogEl, close);
  return { el: overlay, close, body: bodyEl };
}

export function confirmDialog(message, { title = 'تأیید', danger = false } = {}) {
  return new Promise((resolve) => {
    // نتیجه پیش از بستن تعیین می‌شود؛ onClose دقیقاً یک بار با همان نتیجه resolve می‌کند.
    // (قبلاً close() ابتدا resolve(false) را صدا می‌زد و تأیید هرگز اعمال نمی‌شد.)
    let result = false;
    const modal = openModal({
      title,
      body: `<p class="confirm-text"></p>`,
      actions: [
        { label: 'انصراف', variant: 'btn-ghost', onClick: (close) => { result = false; close(); } },
        { label: danger ? 'حذف' : 'تأیید', variant: danger ? 'btn-danger' : 'btn-primary', onClick: (close) => { result = true; close(); } },
      ],
      onClose: () => resolve(result),
    });
    modal.body.querySelector('.confirm-text').textContent = message;
  });
}

export function openSheet({ title, body, onClose, className = '' }) {
  const titleId = `dlg-title-${++dialogSeq}`;
  const overlay = document.createElement('div');
  overlay.className = 'sheet-overlay';
  overlay.innerHTML = `
    <div class="sheet ${className}" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h3 id="${titleId}"></h3>
        <button class="icon-btn sheet-close" aria-label="بستن">${icon('close', 20)}</button>
      </div>
      <div class="sheet-body"></div>
    </div>`;
  overlay.querySelector('h3').textContent = title;
  const dialogEl = overlay.querySelector('.sheet');
  const bodyEl = overlay.querySelector('.sheet-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  let closed = false;
  let restoreFocus = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.classList.add('closing');
    setTimeout(() => overlay.remove(), 180);
    restoreFocus();
    onClose?.();
  };
  overlay.querySelector('.sheet-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
  restoreFocus = setupDialogA11y(overlay, dialogEl, close);
  requestAnimationFrame(() => overlay.classList.add('open'));
  return { el: overlay, close, body: bodyEl };
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function emptyState(iconName, title, subtitle) {
  return `<div class="empty-state">${icon(iconName, 48)}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(subtitle)}</p></div>`;
}
