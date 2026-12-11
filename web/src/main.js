import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { initStore, store, navigate } from './lib/store.js';
import { initAppHeight } from './lib/viewport.js';
import { initDictionary, dictionaryCount } from './lib/dictionary.js';
import { renderLibrary } from './views/library.js';
import { renderOnlineLibrary } from './views/onlineLibrary.js';
import { renderReader } from './views/reader.js';
import { renderLeitner } from './views/leitner.js';
import { renderReview } from './views/review.js';
import { renderDictionary } from './views/dictionary.js';
import { renderSettings } from './views/settings.js';
import { icon } from './components/icons.js';
import { toast, escapeHtml } from './components/ui.js';
import { faDigits } from './lib/text.js';
import dictionaryUrl from '../../assets/dictionary.ll.gz?url';
import iconUrl from '../../assets/icon.png?url';

const app = document.getElementById('app');
let currentCleanup = null;

const NAV = [
  { route: 'library', label: 'کتابخانه', icon: 'library' },
  { route: 'leitner', label: 'لایتنر', icon: 'cards' },
  { route: 'dictionary', label: 'دیکشنری', icon: 'dictionary' },
  { route: 'settings', label: 'تنظیمات', icon: 'settings' },
];

function renderShell() {
  app.innerHTML = `
    <button class="skip-link" id="skip-link">رفتن به محتوای اصلی</button>
    <header class="app-header">
      <div class="brand"><img src="${iconUrl}" alt="" class="brand-icon" /><div><b>زبان‌لند</b><span class="brand-sub">یادگیری انگلیسی با کتاب</span></div></div>
      <span class="dict-badge loading" id="dict-badge" role="status">${icon('refresh', 14)} <span>در حال آماده‌سازی دیکشنری…</span></span>
    </header>
    <main id="view" class="app-view" tabindex="-1"></main>
    <nav class="bottom-nav" aria-label="ناوبری اصلی">
      ${NAV.map((n) => `<button class="nav-btn" data-route="${n.route}">${icon(n.icon, 22)}<span>${n.label}</span></button>`).join('')}
    </nav>`;
  app.querySelectorAll('.nav-btn').forEach((btn) => btn.addEventListener('click', () => navigate(`#/${btn.dataset.route}`)));
  document.getElementById('skip-link').addEventListener('click', () => {
    const view = document.getElementById('view');
    view?.focus();
    view?.scrollTo?.({ top: 0 });
  });
}

function updateDictBadge(state = 'ready') {
  const badge = document.getElementById('dict-badge');
  if (!badge) return;
  badge.classList.remove('loading', 'ready', 'error');
  if (state === 'loading') {
    badge.classList.add('loading');
    badge.innerHTML = `${icon('refresh', 14)} <span>در حال آماده‌سازی دیکشنری…</span>`;
  } else if (state === 'error') {
    badge.classList.add('error');
    badge.innerHTML = `${icon('info', 14)} <span>خطا در آماده‌سازی دیکشنری</span>`;
  } else {
    badge.classList.add('ready');
    badge.innerHTML = `${icon('check', 14)} <span>${faDigits(store.dictCount.toLocaleString('en-US'))} مدخل آماده</span>`;
  }
}

function setActiveNav(route) {
  app.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.route === route;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

let routeGen = 0;

async function route() {
  // هر ناوبری یک شمارهٔ نسل و یک ظرف جدا دارد؛ اگر کاربر پیش از پایان بارگذاری
  // صفحه به صفحهٔ دیگری برود، نتیجهٔ دیرهنگام روی صفحهٔ جدید نمی‌نشیند و
  // پاک‌سازی‌اش (مثلاً بستن کتاب‌خوان) بلافاصله اجرا می‌شود.
  const gen = ++routeGen;
  const hash = window.location.hash || '#/library';
  const parts = hash.replace(/^#\//, '').split('/');
  const name = parts[0] || 'library';
  const param = parts[1];
  const view = document.getElementById('view');
  if (!view) return;

  const previousCleanup = currentCleanup;
  currentCleanup = null;
  try { previousCleanup?.(); } catch (err) { console.error(err); }
  const fullscreen = name === 'reader' || name === 'review';
  app.classList.toggle('fullscreen', fullscreen);
  app.classList.toggle('catalog-theme', name === 'library' || name === 'online');
  setActiveNav(name === 'online' ? 'library' : name);
  const mount = document.createElement('div');
  mount.className = 'view-mount';
  view.replaceChildren(mount);
  view.scrollTop = 0;

  let cleanup = null;
  try {
    if (name === 'reader') cleanup = await renderReader(mount, Number(param));
    else if (name === 'online') cleanup = renderOnlineLibrary(mount);
    else if (name === 'review') cleanup = await renderReview(mount);
    else if (name === 'leitner') cleanup = await renderLeitner(mount);
    else if (name === 'dictionary') cleanup = await renderDictionary(mount);
    else if (name === 'settings') cleanup = await renderSettings(mount);
    else cleanup = await renderLibrary(mount);
  } catch (err) {
    console.error(err);
    if (gen !== routeGen) return;
    mount.innerHTML = `<div class="page"><div class="notice notice-warn">${icon('info', 18)}<span>خطا در بارگذاری صفحه: ${escapeHtml(err?.message || String(err))}</span></div></div>`;
    return;
  }
  if (gen !== routeGen) {
    // این صفحه دیگر جاری نیست
    try { if (typeof cleanup === 'function') cleanup(); } catch (err) { console.error(err); }
    return;
  }
  currentCleanup = typeof cleanup === 'function' ? cleanup : null;
}

async function boot() {
  initAppHeight();
  renderShell();
  await initStore();
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    store.installPrompt = e;
  });
  registerSW({ immediate: true });
  route();
  initDictionary(new URL(dictionaryUrl, document.baseURI).href)
    .then(async () => {
      store.dictReady = true;
      const { count, idiomCount } = await dictionaryCount();
      store.dictCount = count;
      store.dictIdiomCount = idiomCount;
      updateDictBadge('ready');
    })
    .catch((err) => {
      console.error(err);
      updateDictBadge('error');
      toast('خطا در آماده‌سازی دیکشنری', 'error');
    });
}

boot();
