import { listWords, addWord, findWordForUser } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { dictionaryLookup } from '../lib/dictionary.js';
import { State } from '../lib/fsrs.js';
import { normalizeTerm, dueLabel, faDigits } from '../lib/text.js';
import { icon } from '../components/icons.js';
import { toast, openModal, escapeHtml, emptyState } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';

function computeStats(words) {
  const now = Date.now();
  let newCount = 0, learningCount = 0, reviewCount = 0, learnedCount = 0, dueCount = 0;
  for (const w of words) {
    if (w.lastReview == null) newCount++;
    else if (w.state === State.Review) { reviewCount++; if ((w.stability ?? 0) >= 21) learnedCount++; }
    else learningCount++;
    if (w.due <= now) dueCount++;
  }
  return { total: words.length, newCount, learningCount, reviewCount, learnedCount, dueCount };
}

const FILTERS = [
  { id: 'all', label: 'همه' },
  { id: 'new', label: 'جدید' },
  { id: 'learning', label: 'یادگیری' },
  { id: 'review', label: 'مرور' },
  { id: 'learned', label: 'آموخته' },
];

function matchesFilter(w, filter) {
  switch (filter) {
    case 'new': return w.lastReview == null;
    case 'learning': return w.lastReview != null && w.state !== State.Review;
    case 'review': return w.state === State.Review;
    case 'learned': return w.state === State.Review && (w.stability ?? 0) >= 21;
    default: return true;
  }
}

const PAGE_SIZE = 200;

export async function renderLeitner(container) {
  let filter = 'all';
  let search = '';
  let words = [];
  let limit = PAGE_SIZE;
  let loadGen = 0;
  let searchTimer = null;

  // پوستهٔ صفحه (از جمله کادر جستجو) فقط یک بار ساخته می‌شود تا با هر حرف
  // فوکوس و کیبورد گوشی از دست نرود؛ فقط آمار و فهرست به‌روز می‌شوند.
  container.innerHTML = `
    <div class="page leitner-page">
      <div class="page-head">
        <div><h1>لایتنر</h1><p class="muted">مرور هوشمند با الگوریتم FSRS</p></div>
        <button class="btn btn-ghost" id="add-manual">${icon('plus', 18)} افزودن دستی</button>
      </div>
      <div id="leitner-stats"></div>
      <div class="search-box small">
        ${icon('search', 18)}
        <input id="word-search" type="search" placeholder="جستجو در واژه‌ها…" aria-label="جستجو در واژه‌ها" />
      </div>
      <div class="chips" role="group" aria-label="فیلتر واژه‌ها">${FILTERS.map((f) => `<button class="chip ${filter === f.id ? 'chip-active' : ''}" data-filter="${f.id}" aria-pressed="${filter === f.id}">${f.label}</button>`).join('')}</div>
      <div class="word-list" id="word-list"></div>
    </div>`;

  const statsEl = container.querySelector('#leitner-stats');
  const listEl = container.querySelector('#word-list');

  function drawStats() {
    const stats = computeStats(words);
    statsEl.innerHTML = `
      <div class="stat-grid">
        <div class="stat stat-new"><b>${faDigits(stats.newCount)}</b><span>جدید</span></div>
        <div class="stat stat-learning"><b>${faDigits(stats.learningCount)}</b><span>یادگیری</span></div>
        <div class="stat stat-review"><b>${faDigits(stats.reviewCount)}</b><span>مرور</span></div>
        <div class="stat stat-learned"><b>${faDigits(stats.learnedCount)}</b><span>آموخته</span></div>
      </div>
      <div class="due-banner ${stats.dueCount ? 'due-active' : ''}">
        <div>${icon('cards', 24)}<div><b>${stats.dueCount ? `${faDigits(stats.dueCount)} کارت آمادهٔ مرور` : 'مروری برای الان نیست'}</b><p class="muted small">${stats.total ? `مجموع ${faDigits(stats.total)} واژه` : 'واژه‌ها را از کتاب یا دیکشنری اضافه کنید'}</p></div></div>
        <button class="btn btn-primary" id="start-review" ${stats.dueCount ? '' : 'disabled'}>${icon('play', 18)} شروع مرور</button>
      </div>`;
    statsEl.querySelector('#start-review').addEventListener('click', () => navigate('#/review'));
  }

  function drawList() {
    const q = search;
    const visible = words.filter((w) => matchesFilter(w, filter) &&
      (!q || w.term.toLowerCase().includes(q) || (w.meaning || '').includes(q)));
    const shown = visible.slice(0, limit);
    listEl.innerHTML = shown.length ? shown.map((w) => `
      <button class="word-row" data-word="${w.id}">
        <span class="word-dot dot-${w.lastReview == null ? 'new' : w.state === State.Review ? ((w.stability ?? 0) >= 21 ? 'learned' : 'review') : 'learning'}"></span>
        <span class="word-row-main"><b dir="ltr">${escapeHtml(w.term)}</b><small>${escapeHtml((w.meaning || '').split('،')[0] || '')}${w.bookTitle ? ` · ${escapeHtml(w.bookTitle)}` : ''}</small></span>
        <span class="word-due">${dueLabel(w.due, { isNew: w.lastReview == null })}</span>
      </button>`).join('') + (visible.length > shown.length
      ? `<button class="btn btn-ghost" id="show-more">نمایش ${faDigits(Math.min(PAGE_SIZE, visible.length - shown.length))} واژهٔ دیگر</button>`
      : '')
      : emptyState('cards', 'واژه‌ای نیست', q || filter !== 'all' ? 'با این جستجو یا فیلتر واژه‌ای پیدا نشد.' : 'واژه‌ها را از کتاب یا دیکشنری اضافه کنید.');
  }

  async function reload() {
    const gen = ++loadGen;
    const fresh = await listWords();
    if (gen !== loadGen) return; // نتیجهٔ قدیمی‌تر روی نتیجهٔ جدیدتر ننشیند
    words = fresh;
    drawStats();
    drawList();
  }

  // یک شنوندهٔ مشترک برای ردیف‌ها (به‌جای ساختن شنونده برای هر ردیف در هر رسم)
  listEl.addEventListener('click', (e) => {
    if (e.target.closest('#show-more')) { limit += PAGE_SIZE; drawList(); return; }
    const row = e.target.closest('[data-word]');
    if (row) openWordDetail(Number(row.dataset.word), { onChange: reload });
  });
  container.querySelector('#add-manual').addEventListener('click', () => openManualAdd(reload));
  container.querySelector('#word-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const value = e.target.value.toLowerCase().trim();
    searchTimer = setTimeout(() => { search = value; limit = PAGE_SIZE; drawList(); }, 120);
  });
  container.querySelectorAll('[data-filter]').forEach((btn) => btn.addEventListener('click', () => {
    filter = btn.dataset.filter;
    limit = PAGE_SIZE;
    container.querySelectorAll('[data-filter]').forEach((b) => {
      b.classList.toggle('chip-active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    drawList();
  }));

  await reload();
  return () => { clearTimeout(searchTimer); loadGen++; };
}

function openManualAdd(onDone) {
  const body = document.createElement('div');
  body.className = 'form';
  body.innerHTML = `
    <label>واژه / عبارت انگلیسی<input id="manual-term" dir="ltr" type="text" placeholder="مثلاً look after" autofocus /></label>
    <div id="manual-meaning-wrap" hidden>
      <label>معنی فارسی<textarea id="manual-meaning" rows="3"></textarea></label>
    </div>
    <p class="muted small" id="manual-hint">با وارد کردن واژه، معنی از دیکشنری آفلاین پیشنهاد می‌شود.</p>`;
  const termInput = body.querySelector('#manual-term');
  const meaningWrap = body.querySelector('#manual-meaning-wrap');
  const meaningInput = body.querySelector('#manual-meaning');
  let lookupResult = null;
  let timer = null;
  termInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const raw = termInput.value.trim();
      if (!raw) { meaningWrap.hidden = true; return; }
      try {
        lookupResult = await dictionaryLookup(raw);
        if (lookupResult.entries.length) {
          meaningWrap.hidden = false;
          meaningInput.value = lookupResult.entries.map((e) => e.meaning).join('، ');
        } else {
          meaningWrap.hidden = false;
          meaningInput.value = '';
        }
      } catch { /* ignore */ }
    }, 300);
  });
  openModal({
    title: 'افزودن دستی واژه',
    body,
    actions: [
      { label: 'انصراف', variant: 'btn-ghost' },
      { label: 'افزودن', variant: 'btn-primary', onClick: async (close) => {
        const term = termInput.value.trim();
        if (!term) { toast('واژه را وارد کنید', 'error'); return; }
        const key = normalizeTerm(term);
        const existing = await findWordForUser(key);
        if (existing) { toast('این واژه قبلاً ذخیره شده'); close(); return; }
        const now = Date.now();
        await addWord({
          bookId: 0, term, lookupKey: key,
          meaning: meaningInput.value.trim(), sentence: '', cfi: null,
          createdAt: now, state: State.New, step: 0, stability: null, difficulty: null,
          due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
        });
        toast('واژه اضافه شد');
        close();
        onDone?.();
      } },
    ],
  });
  setTimeout(() => termInput.focus(), 50);
}
