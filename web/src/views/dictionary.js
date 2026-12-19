import { dictionaryLookup, englishDictionaryLookup, waitDictionaryReady } from '../lib/dictionary.js';
import { addWord, findWordForUser, deleteWord } from '../lib/db.js';
import { store } from '../lib/store.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { toast, escapeHtml, emptyState } from '../components/ui.js';
import { normalizeTerm, faDigits } from '../lib/text.js';
import {
  sensesHtml, entryHeadHtml, idiomDetailsHtml, bindSenseExpanders,
  englishDefinitionHtml, bindEnglishDefinitions, englishDefinitionSummary,
} from '../components/senses.js';
import { chooseWordFolders } from '../lib/wordFolders.js';
import { noteOnboardingSignal } from '../components/onboarding.js';

const SUGGESTIONS = ['break a leg', 'hit the books', 'in the long run', 'bear in mind', 'piece of cake', 'spill the beans'];

export async function renderDictionary(container) {
  let debounceTimer = null;
  let currentQuery = '';
  // «fa» دیکشنری انگلیسی→فارسی و «en» تعریف‌های انگلیسی Open English WordNet است.
  let language = container.dataset.dictLang === 'en' ? 'en' : 'fa';

  container.innerHTML = `
    <div class="page dictionary-page">
      <div class="page-head">
        <div>
          <h1>دیکشنری</h1>
          <p class="muted" id="dict-hint"></p>
        </div>
      </div>
      <div class="segmented" id="dict-lang" role="tablist" aria-label="زبان معنی">
        <button type="button" role="tab" data-lang="fa">فارسی</button>
        <button type="button" role="tab" data-lang="en">English</button>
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
  const hint = container.querySelector('#dict-hint');
  const langButtons = [...container.querySelectorAll('#dict-lang button')];

  function syncChrome() {
    langButtons.forEach((btn) => {
      const active = btn.dataset.lang === language;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    hint.textContent = language === 'en'
      ? `انگلیسی → انگلیسی · تعریف‌ها از Open English WordNet (آفلاین)`
      : (store.dictReady
        ? `انگلیسی → فارسی · ${faDigits(store.dictCount.toLocaleString('en-US'))} واژه و عبارت آفلاین · ${faDigits(store.dictIdiomCount)} اصطلاح شناخته‌شده`
        : 'در حال آماده‌سازی…');
    input.placeholder = language === 'en' ? 'واژهٔ انگلیسی…' : 'واژه یا عبارت انگلیسی…';
  }

  function renderEntries(lookup) {
    if (!lookup.query) {
      results.innerHTML = language === 'en'
        ? emptyState('dictionary', 'جستجو کنید', 'واژهٔ انگلیسی را بنویسید تا تعریف انگلیسی آن را ببینید. برای هر واژه، تعریف‌ها و نقش دستوری می‌آید.')
        : emptyState('dictionary', 'جستجو کنید', 'یک واژه یا عبارت انگلیسی بنویسید؛ معنی فارسی فوراً نمایش داده می‌شود. این دیکشنری آفلاین است و بدون اینترنت کار می‌کند.');
      return;
    }
    if (!lookup.entries.length) {
      results.innerHTML = `<div class="notice notice-warn">${icon('info', 18)}<span>برای «<b dir="ltr">${escapeHtml(lookup.original)}</b>» معنی پیدا نشد.</span></div>`;
      return;
    }
    results.innerHTML = lookup.entries.map((entry) => {
      // در حالت فارسی، تعریف انگلیسی پشت یک بلوک بازشدنی می‌ماند تا صفحه شلوغ نشود.
      const englishBlock = language === 'fa' ? englishDefinitionHtml(entry.term) : '';
      const persianLine = entry.kind === 'en'
        ? `<p class="en-fa muted small" data-fa="${escapeHtml(entry.term)}" hidden></p>`
        : '';
      return `
      <div class="entry-card" data-term="${escapeHtml(entry.term)}">
        <div class="entry-head">
          ${entryHeadHtml(entry)}
          <div class="entry-actions">
            <button class="icon-btn" data-speak="${escapeHtml(entry.term)}" aria-label="تلفظ">${icon('volume', 18)}</button>
            <button class="btn btn-small btn-primary" data-add="${escapeHtml(entry.term)}">${icon('plus', 16)} ذخیره برای مرور</button>
          </div>
        </div>
        ${persianLine}
        ${sensesHtml(entry.senses)}
        ${idiomDetailsHtml(entry)}
        ${englishBlock}
      </div>`;
    }).join('') +
      (lookup.notFound.length ? `<div class="chips not-found">${lookup.notFound.map((w) => `<span class="chip chip-muted" dir="ltr">${escapeHtml(w)}</span>`).join('')}</div>` : '');

    bindSenseExpanders(results);
    bindEnglishDefinitions(results);
    if (language === 'en') fillPersianMeanings(results);
    results.querySelectorAll('[data-speak]').forEach((btn) => btn.addEventListener('click', () => {
      if (!speak(btn.dataset.speak)) toast('تلفظ در دسترس نیست', 'error');
    }));
    results.querySelectorAll('[data-add]').forEach((btn) => btn.addEventListener('click', async () => {
      const term = btn.dataset.add;
      const entry = lookup.entries.find((e) => e.term === term);
      const key = normalizeTerm(term);
      const existing = await findWordForUser(key);
      if (existing) { toast('این واژه قبلاً ذخیره شده'); return; }
      const folderIds = await chooseWordFolders();
      if (!folderIds) return;
      const card = btn.closest('.entry-card');
      const definitionEn = await resolveEnglishDefinition(entry, card);
      let persianMeaning = entry.kind === 'en' ? (card.querySelector('[data-fa]')?.dataset.meaning || '') : entry.meaning;
      // اگر معنی فارسی هنوز نرسیده باشد، همان لحظه گرفته می‌شود تا کارت خالی نماند.
      if (!persianMeaning && entry.kind === 'en') {
        try {
          const persian = await dictionaryLookup(term);
          persianMeaning = persian.entries.map((item) => item.meaning).filter(Boolean).join('، ');
        } catch { /* بدون معنی فارسی هم افزودن واژه ادامه دارد */ }
      }
      const now = Date.now();
      await addWord({
        bookId: 0, term, lookupKey: key, bookTitle: '', folderIds,
        meaning: persianMeaning,
        definitionEn, sentence: '', cfi: null,
        createdAt: now, state: 0, step: 0, stability: null, difficulty: null,
        due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
      });
      btn.innerHTML = `${icon('check', 16)} ذخیره شد`;
      btn.disabled = true;
      noteOnboardingSignal('word-saved');
      toast('به لایتنر اضافه شد');
    }));
  }

  /** معنی فارسی هر مدخل انگلیسی را جداگانه پر می‌کند تا کارت خالی نماند. */
  async function fillPersianMeanings(root) {
    const targets = [...root.querySelectorAll('[data-fa]')];
    for (const target of targets) {
      try {
        const persian = await dictionaryLookup(target.dataset.fa);
        const meaning = persian.entries.map((entry) => entry.meaning).filter(Boolean).join('، ');
        target.dataset.meaning = meaning;
        if (meaning) {
          target.textContent = `فارسی: ${meaning}`;
          target.hidden = false;
        }
      } catch { /* بی‌صدا: تعریف انگلیسی مستقل از معنی فارسی کار می‌کند */ }
    }
  }

  /** تعریفی که کاربر دیده ذخیره می‌شود؛ در حالت انگلیسی همان تعریف مدخل است. */
  async function resolveEnglishDefinition(entry, card) {
    if (entry.kind === 'en') return englishDefinitionSummary(entry, 3);
    const details = card?.querySelector('details.en-def');
    if (details?.dataset.definition) return details.dataset.definition;
    return '';
  }

  async function doSearch(raw) {
    currentQuery = raw;
    if (!raw.trim()) { renderEntries({ query: '', original: '', entries: [], notFound: [] }); return; }
    if (language === 'fa' && !store.dictReady) { results.innerHTML = '<div class="loading">دیکشنری در حال آماده‌سازی…</div>'; return; }
    try {
      const lookup = language === 'en'
        ? await englishDictionaryLookup(raw)
        : await dictionaryLookup(raw);
      if (currentQuery === raw) renderEntries(lookup);
    } catch (err) {
      if (currentQuery !== raw) return;
      results.innerHTML = `<div class="notice notice-warn">${icon('info', 18)}<span>${escapeHtml(err.message || 'خطا در جستجو')}</span></div>`;
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => doSearch(input.value), 250);
  });
  langButtons.forEach((btn) => btn.addEventListener('click', () => {
    if (language === btn.dataset.lang) return;
    language = btn.dataset.lang;
    container.dataset.dictLang = language;
    if (language === 'en') results.innerHTML = '<div class="loading">دیکشنری انگلیسی در حال آماده‌سازی… (بار اول چند ثانیه)</div>';
    syncChrome();
    doSearch(input.value);
  }));
  container.querySelectorAll('[data-suggest]').forEach((btn) => btn.addEventListener('click', () => {
    input.value = btn.dataset.suggest;
    doSearch(input.value);
  }));
  syncChrome();
  // اگر صفحه پیش از آماده‌شدن دیکشنری باز شده باشد، راهنما بعد از آماده‌شدن به‌روز می‌شود.
  if (!store.dictReady) {
    waitDictionaryReady()
      .then(async () => {
        store.dictReady = true;
        syncChrome();
        if (input.value.trim()) doSearch(input.value);
      })
      .catch(() => {});
  }
  renderEntries({ query: '', original: '', entries: [], notFound: [] });
  input.focus();
  return () => clearTimeout(debounceTimer);
}
