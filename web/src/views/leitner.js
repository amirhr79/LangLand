import { listWords, addWord, findWord } from '../lib/db.js';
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

export async function renderLeitner(container) {
  let filter = 'all';
  let search = '';

  async function draw() {
    const words = await listWords();
    const stats = computeStats(words);
    const visible = words.filter((w) => matchesFilter(w, filter) &&
      (!search || w.term.toLowerCase().includes(search) || w.meaning.includes(search)));

    container.innerHTML = `
      <div class="page leitner-page">
        <div class="page-head">
          <div><h1>لایتنر</h1><p class="muted">مرور هوشمند با الگوریتم FSRS</p></div>
          <button class="btn btn-ghost" id="add-manual">${icon('plus', 18)} افزودن دستی</button>
        </div>
        <div class="stat-grid">
          <div class="stat stat-new"><b>${faDigits(stats.newCount)}</b><span>جدید 🌱</span></div>
          <div class="stat stat-learning"><b>${faDigits(stats.learningCount)}</b><span>یادگیری 🌞</span></div>
          <div class="stat stat-review"><b>${faDigits(stats.reviewCount)}</b><span>مرور 🔁</span></div>
          <div class="stat stat-learned"><b>${faDigits(stats.learnedCount)}</b><span>آموخته 🏆</span></div>
        </div>
        <div class="due-banner ${stats.dueCount ? 'due-active' : ''}">
          <div>${icon('cards', 24)}<div><b>${stats.dueCount ? `${faDigits(stats.dueCount)} کارت آمادهٔ مرور` : 'مروری برای الان نیست'}</b><p class="muted small">${stats.total ? `مجموع ${faDigits(stats.total)} واژه` : 'واژه‌ها را از کتاب یا دیکشنری اضافه کنید'}</p></div></div>
          <button class="btn btn-primary" id="start-review" ${stats.dueCount ? '' : 'disabled'}>${icon('play', 18)} شروع مرور</button>
        </div>
        <div class="search-box small">
          ${icon('search', 18)}
          <input id="word-search" type="search" placeholder="جستجو در واژه‌ها…" value="${escapeHtml(search)}" />
        </div>
        <div class="chips">${FILTERS.map((f) => `<button class="chip ${filter === f.id ? 'chip-active' : ''}" data-filter="${f.id}">${f.label}</button>`).join('')}</div>
        <div class="word-list">
          ${visible.length ? visible.map((w) => `
            <button class="word-row" data-word="${w.id}">
              <span class="word-dot dot-${w.lastReview == null ? 'new' : w.state === State.Review ? ((w.stability ?? 0) >= 21 ? 'learned' : 'review') : 'learning'}"></span>
              <span class="word-row-main"><b dir="ltr">${escapeHtml(w.term)}</b><small>${escapeHtml(w.meaning.split('،')[0] || '')}${w.bookTitle ? ` · ${escapeHtml(w.bookTitle)}` : ''}</small></span>
              <span class="word-due">${dueLabel(w.due, { isNew: w.lastReview == null })}</span>
            </button>`).join('') : emptyState('cards', 'واژه‌ای نیست', 'واژه‌ها را از کتاب یا دیکشنری اضافه کنید.')}
        </div>
      </div>`;

    container.querySelector('#start-review').addEventListener('click', () => navigate('#/review'));
    container.querySelector('#add-manual').addEventListener('click', () => openManualAdd(draw));
    container.querySelector('#word-search').addEventListener('input', (e) => { search = e.target.value.toLowerCase(); draw(); });
    container.querySelectorAll('[data-filter]').forEach((btn) => btn.addEventListener('click', () => { filter = btn.dataset.filter; draw(); }));
    container.querySelectorAll('[data-word]').forEach((row) => row.addEventListener('click', () => openWordDetail(Number(row.dataset.word), { onChange: draw })));
  }

  await draw();
}

function openManualAdd(onDone) {
  const body = document.createElement('div');
  body.className = 'form';
  body.innerHTML = `
    <label>واژه / عبارت انگلیسی<input id="manual-term" dir="ltr" type="text" placeholder="مثلاً look after" /></label>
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
        const existing = await findWord(0, key);
        if (existing) { toast('این واژه قبلاً ذخیره شده'); close(); return; }
        const now = Date.now();
        await addWord({
          bookId: 0, term, lookupKey: key, bookTitle: '',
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
