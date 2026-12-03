import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { initStore, store, navigate } from './lib/store.js';
import { initDictionary, dictionaryCount } from './lib/dictionary.js';
import { renderLibrary } from './views/library.js';
import { renderOnlineLibrary } from './views/onlineLibrary.js';
import { renderReader } from './views/reader.js';
import { renderLeitner } from './views/leitner.js';
import { renderReview } from './views/review.js';
import { renderDictionary } from './views/dictionary.js';
import { renderSettings } from './views/settings.js';
import { icon } from './components/icons.js';
import { toast } from './components/ui.js';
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
    <header class="app-header">
      <div class="brand"><img src="${iconUrl}" alt="" class="brand-icon" /><div><b>زبان‌لند</b><span class="brand-sub">یادگیری انگلیسی با کتاب</span></div></div>
      <span class="dict-badge" id="dict-badge">${icon('wifiOff', 14)} <span>آفلاین</span></span>
    </header>
    <main id="view" class="app-view"></main>
    <nav class="bottom-nav">
      ${NAV.map((n) => `<button class="nav-btn" data-route="${n.route}">${icon(n.icon, 22)}<span>${n.label}</span></button>`).join('')}
    </nav>`;
  app.querySelectorAll('.nav-btn').forEach((btn) => btn.addEventListener('click', () => navigate(`#/${btn.dataset.route}`)));
}

function updateDictBadge() {
  const badge = document.getElementById('dict-badge');
  if (!badge) return;
  if (store.dictReady) {
    badge.innerHTML = `${icon('check', 14)} <span>${faDigits(store.dictCount.toLocaleString('en-US'))} مدخل</span>`;
    badge.classList.add('ready');
  }
}

function setActiveNav(route) {
  app.querySelectorAll('.nav-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.route === route));
}

async function route() {
  const hash = window.location.hash || '#/library';
  const parts = hash.replace(/^#\//, '').split('/');
  const name = parts[0] || 'library';
  const param = parts[1];
  const view = document.getElementById('view');
  if (!view) return;

  currentCleanup?.();
  currentCleanup = null;
  const fullscreen = name === 'reader' || name === 'review';
  app.classList.toggle('fullscreen', fullscreen);
  setActiveNav(name === 'online' ? 'library' : name);
  view.scrollTop = 0;

  try {
    if (name === 'reader') currentCleanup = await renderReader(view, Number(param));
    else if (name === 'online') currentCleanup = renderOnlineLibrary(view);
    else if (name === 'review') currentCleanup = await renderReview(view);
    else if (name === 'leitner') currentCleanup = await renderLeitner(view);
    else if (name === 'dictionary') currentCleanup = await renderDictionary(view);
    else if (name === 'settings') currentCleanup = await renderSettings(view);
    else currentCleanup = await renderLibrary(view);
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="page"><div class="notice notice-warn">${icon('info', 18)}<span>خطا در بارگذاری صفحه: ${err.message}</span></div></div>`;
  }
}

async function boot() {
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
      updateDictBadge();
    })
    .catch((err) => {
      console.error(err);
      toast('خطا در آماده‌سازی دیکشنری', 'error');
    });
}

boot();
