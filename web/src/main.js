import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { initStore, store, navigate, updateSetting } from './lib/store.js';
import { initAppHeight } from './lib/viewport.js';
import { initDictionary, dictionaryCount, setEnglishDictionaryUrl } from './lib/dictionary.js';
import { renderLibrary } from './views/library.js';
import { renderOnlineLibrary } from './views/onlineLibrary.js';
import { renderReader } from './views/reader.js';
import { renderLeitner } from './views/leitner.js';
import { renderReview } from './views/review.js';
import { renderDictionary } from './views/dictionary.js';
import { renderSettings } from './views/settings.js';
import { renderAccount } from './views/account.js';
import { maybeOfferOnboarding } from './components/onboarding.js';
import { icon } from './components/icons.js';
import { toast, escapeHtml } from './components/ui.js';
import dictionaryUrl from '../../assets/dictionary.ll.gz?url';
import englishDictionaryUrl from '../../assets/dictionary-en.ll.gz?url';
import appIconUrl from '../../assets/icon.png?url';

const app = document.getElementById('app');
let currentCleanup = null;

const NAV = [
  { route: 'online', label: 'فروشگاه', icon: 'store' },
  { route: 'library', label: 'کتاب‌های من', icon: 'library' },
  { route: 'leitner', label: 'لایتنر', icon: 'cards' },
  { route: 'dictionary', label: 'دیکشنری', icon: 'dictionary' },
  { route: 'settings', label: 'تنظیمات', icon: 'settings' },
];

function renderShell() {
  app.innerHTML = `
    <button class="skip-link" id="skip-link">رفتن به محتوای اصلی</button>
    <header class="app-header">
      <div class="app-brand-group">
        <button type="button" class="icon-btn header-back" id="header-back" aria-label="بازگشت" title="بازگشت">${icon('back', 21)}</button>
        <a class="app-brand" href="#/library" aria-label="زبان‌لند، رفتن به کتابخانه">
          <img src="${appIconUrl}" alt="" />
          <span>زبان‌لند</span>
        </a>
      </div>
      <div class="app-header-actions">
        <button type="button" class="icon-btn" id="header-theme" aria-label="تغییر به پوستهٔ روشن" title="تغییر به پوستهٔ روشن">${icon('sun', 21)}</button>
        <button type="button" class="icon-btn" id="header-search" aria-label="جست‌وجوی کتاب‌ها" title="جست‌وجوی کتاب‌ها">${icon('search', 21)}</button>
        <button type="button" class="icon-btn" id="header-account" aria-label="حساب کاربری" title="حساب کاربری">${icon('user', 21)}</button>
      </div>
    </header>
    <main id="view" class="app-view" tabindex="-1"></main>
    <nav class="bottom-nav" aria-label="ناوبری اصلی">
      ${NAV.map((n) => `<button class="nav-btn" data-route="${n.route}">${icon(n.icon, 22)}<span>${n.label}</span></button>`).join('')}
    </nav>`;
  app.querySelectorAll('.nav-btn').forEach((btn) => btn.addEventListener('click', () => navigate(`#/${btn.dataset.route}`)));
  app.querySelector('#header-back').addEventListener('click', () => {
    if (routeHistory.length > 1) {
      routeHistory.pop();
      navigate(routeHistory[routeHistory.length - 1]);
    } else if (window.location.hash !== '#/library') {
      routeHistory[0] = '#/library';
      navigate('#/library');
    }
  });
  app.querySelector('#header-search').addEventListener('click', () => {
    if ((window.location.hash || '#/library').startsWith('#/online')) {
      app.querySelector('#view #online-search-input')?.focus({ preventScroll: true });
      return;
    }
    focusOnlineSearch = true;
    navigate('#/online');
  });
  app.querySelector('#header-account').addEventListener('click', () => navigate('#/account'));
  app.querySelector('#header-theme').addEventListener('click', async () => {
    const nextTheme = store.settings.appTheme === 'dark' ? 'light' : 'dark';
    await updateSetting('appTheme', nextTheme);
    syncThemeButton();
  });
  document.getElementById('skip-link').addEventListener('click', () => {
    const view = document.getElementById('view');
    view?.focus();
    view?.scrollTo?.({ top: 0 });
  });
}

function syncThemeButton() {
  const button = app.querySelector('#header-theme');
  if (!button) return;
  const isDark = store.settings.appTheme === 'dark';
  const label = isDark ? 'تغییر به پوستهٔ روشن' : 'تغییر به پوستهٔ تیره';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = icon(isDark ? 'sun' : 'moon', 21);
}

function setActiveNav(route) {
  app.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.route === route;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const backButton = app.querySelector('#header-back');
  const hasOnlineBook = route === 'online' && Boolean((window.location.hash || '').split('/')[2]);
  if (backButton) backButton.hidden = !hasOnlineBook;
}

let routeGen = 0;
const routeHistory = [];
let focusOnlineSearch = false;

async function route() {
  // هر ناوبری یک شمارهٔ نسل و یک ظرف جدا دارد؛ اگر کاربر پیش از پایان بارگذاری
  // صفحه به صفحهٔ دیگری برود، نتیجهٔ دیرهنگام روی صفحهٔ جدید نمی‌نشیند و
  // پاک‌سازی‌اش (مثلاً بستن کتاب‌خوان) بلافاصله اجرا می‌شود.
  const gen = ++routeGen;
  const hash = window.location.hash || '#/library';
  if (routeHistory[routeHistory.length - 1] !== hash) {
    if (routeHistory.length > 1 && routeHistory[routeHistory.length - 2] === hash) routeHistory.pop();
    else routeHistory.push(hash);
  }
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
  setActiveNav(name);
  const mount = document.createElement('div');
  mount.className = 'view-mount';
  view.replaceChildren(mount);
  view.scrollTop = 0;

  let cleanup = null;
  try {
    if (name === 'reader') cleanup = await renderReader(mount, Number(param));
    else if (name === 'online') cleanup = renderOnlineLibrary(mount, param || '');
    else if (name === 'review') cleanup = await renderReview(mount, param ? decodeURIComponent(param) : '');
    else if (name === 'leitner') cleanup = await renderLeitner(mount, param ? decodeURIComponent(param) : '');
    else if (name === 'dictionary') cleanup = await renderDictionary(mount);
    else if (name === 'settings') cleanup = await renderSettings(mount);
    else if (name === 'account') cleanup = await renderAccount(mount);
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
  if (name === 'online' && focusOnlineSearch) {
    focusOnlineSearch = false;
    document.querySelector('#online-search-input')?.focus({ preventScroll: true });
  }
}

async function boot() {
  initAppHeight();
  renderShell();
  await initStore();
  syncThemeButton();
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    store.installPrompt = e;
  });
  registerSW({ immediate: true });
  route();
  maybeOfferOnboarding().catch((err) => console.error(err));
  // دیکشنری انگلیسی حجیم است و هنگام راه‌اندازی دانلود نمی‌شود؛ فقط آدرسش ثبت می‌شود
  // تا اولین درخواست «تعریف انگلیسی» آن را تنبل بارگذاری کند.
  setEnglishDictionaryUrl(new URL(englishDictionaryUrl, document.baseURI).href);
  initDictionary(new URL(dictionaryUrl, document.baseURI).href)
    .then(async () => {
      store.dictReady = true;
      const { count, idiomCount } = await dictionaryCount();
      store.dictCount = count;
      store.dictIdiomCount = idiomCount;
    })
    .catch((err) => {
      console.error(err);
      toast('خطا در آماده‌سازی دیکشنری', 'error');
    });
}

boot();
