import { dictionaryLookup } from '../lib/dictionary.js';
import { addWord, findWordForUser, deleteWord } from '../lib/db.js';
import { store } from '../lib/store.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { toast, escapeHtml, emptyState } from '../components/ui.js';
import { normalizeTerm, faDigits } from '../lib/text.js';
import { sensesHtml, entryHeadHtml, idiomDetailsHtml, bindSenseExpanders } from '../components/senses.js';

const SUGGESTIONS = ['break a leg', 'hit the books', 'in the long run', 'bear in mind', 'piece of cake', 'spill the beans'];

export async function renderDictionary(container) {
  let debounceTimer = null;
  let currentQuery = '';

  container.innerHTML = `
    <div class="page dictionary-page">
      <div class="page-head">
        <div>
          <h1>دیکشنری</h1>
          <p class="muted">انگلیسی → فارسی · ${store.dictReady ? `${faDigits(store.dictCount.toLocaleString('en-US'))} مدخل آفلاین · ${faDigits(store.dictIdiomCount)} اصطلاح شناخته‌شده` : 'در حال آماده‌سازی…'}</p>
        </div>
      </div>
      <div class="search-box">
        ${icon('search', 20)}
        <input id="dict-input" type="search" placeholder="واژه یا عبارت انگلیسی…" autocomplete="off" dir="ltr" />
      </div>
      <div class="chips" id="suggestions">
        ${SUGGESTIONS.map((s) => `<button class="chip" data-suggest="${escapeHtml(s)}" dir="ltr">${escapeHtml(s)}</button>`).join('')}
      </div>
      <div id="dict-results"></div>
    </div>`;

  const input = container.querySelector('#dict-input');
  const results = container.querySelector('#dict-results');

  function renderEntries(lookup) {
    if (!lookup.query) {
      results.innerHTML = emptyState('dictionary', 'جستجو کنید', 'یک واژه یا عبارت انگلیسی بنویسید؛ معنی فارسی فوراً نمایش داده می‌شود. این دیکشنری آفلاین است و بدون اینترنت کار می‌کند.');
      return;
    }
    if (!lookup.entries.length) {
      results.innerHTML = `<div class="notice notice-warn">${icon('info', 18)}<span>برای «<b dir="ltr">${escapeHtml(lookup.original)}</b>» معنی پیدا نشد.</span></div>`;
      return;
    }
    results.innerHTML = lookup.entries.map((entry) => `
      <div class="entry-card" data-term="${escapeHtml(entry.term)}">
        <div class="entry-head">
          ${entryHeadHtml(entry)}
          <div class="entry-actions">
            <button class="icon-btn" data-speak="${escapeHtml(entry.term)}" aria-label="تلفظ">${icon('volume', 18)}</button>
            <button class="btn btn-small btn-primary" data-add="${escapeHtml(entry.term)}">${icon('plus', 16)} ذخیره برای مرور</button>
          </div>
        </div>
        ${sensesHtml(entry.senses)}
        ${idiomDetailsHtml(entry)}
      </div>`).join('') +
      (lookup.notFound.length ? `<div class="chips not-found">${lookup.notFound.map((w) => `<span class="chip chip-muted" dir="ltr">${escapeHtml(w)}</span>`).join('')}</div>` : '');

    bindSenseExpanders(results);
    results.querySelectorAll('[data-speak]').forEach((btn) => btn.addEventListener('click', () => {
      if (!speak(btn.dataset.speak)) toast('تلفظ در دسترس نیست', 'error');
    }));
    results.querySelectorAll('[data-add]').forEach((btn) => btn.addEventListener('click', async () => {
      const term = btn.dataset.add;
      const entry = lookup.entries.find((e) => e.term === term);
      const key = normalizeTerm(term);
      const existing = await findWordForUser(key);
      if (existing) { toast('این واژه قبلاً ذخیره شده'); return; }
      const now = Date.now();
      await addWord({
        bookId: 0, term, lookupKey: key, bookTitle: '',
        meaning: entry.meaning, sentence: '', cfi: null,
        createdAt: now, state: 0, step: 0, stability: null, difficulty: null,
        due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
      });
      btn.innerHTML = `${icon('check', 16)} ذخیره شد`;
      btn.disabled = true;
      toast('به لایتنر اضافه شد');
    }));
  }

  async function doSearch(raw) {
    currentQuery = raw;
    if (!raw.trim()) { renderEntries({ query: '', original: '', entries: [], notFound: [] }); return; }
    if (!store.dictReady) { results.innerHTML = '<div class="loading">دیکشنری در حال آماده‌سازی…</div>'; return; }
    try {
      const lookup = await dictionaryLookup(raw);
      if (currentQuery === raw) renderEntries(lookup);
    } catch (err) {
      toast(err.message || 'خطا در جستجو', 'error');
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => doSearch(input.value), 250);
  });
  container.querySelectorAll('[data-suggest]').forEach((btn) => btn.addEventListener('click', () => {
    input.value = btn.dataset.suggest;
    doSearch(input.value);
  }));
  renderEntries({ query: '', original: '', entries: [], notFound: [] });
  input.focus();
  return () => clearTimeout(debounceTimer);
}
