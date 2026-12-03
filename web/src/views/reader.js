import ePub, { EpubCFI } from 'epubjs';
import { getBook, getBookFile, wordsForBook, addWord, findWord, deleteWord, updateBook } from '../lib/db.js';
import { store, updateSetting, navigate } from '../lib/store.js';
import { dictionaryLookup } from '../lib/dictionary.js';
import { extractSentence, normalizeTerm, faDigits } from '../lib/text.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { openSheet, toast, escapeHtml, confirmDialog, isDialogOpen, isEditableTarget } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';
import { sensesHtml, entryHeadHtml, idiomDetailsHtml, bindSenseExpanders, meaningHtml } from '../components/senses.js';
import { WORD_CLASS, unwrapWords, wrapRanges, logicalText, toTextBoundaries } from '../lib/wordWrap.js';

const THEMES = {
  light: { bg: '#FFFFFF', fg: '#1A1A1A' },
  sepia: { bg: '#FBF0D9', fg: '#3B2F2F' },
  dark: { bg: '#121212', fg: '#DDDDDD' },
};

function mapFlow(flow) {
  return flow === 'scrolled' ? 'scrolled-doc' : 'paginated';
}

function pageTextOf(contents) {
  const doc = contents?.document;
  const paras = doc?.querySelectorAll?.('p');
  return paras?.length ? Array.from(paras).map((p) => p.innerText).join(' ') : (doc?.body?.innerText || '');
}

function wordAtPoint(contents, x, y) {
  const doc = contents.document;
  let caret = null;
  if (doc.caretRangeFromPoint) caret = doc.caretRangeFromPoint(x, y);
  else if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) { caret = doc.createRange(); caret.setStart(pos.offsetNode, pos.offset); caret.collapse(true); }
  }
  if (!caret) return null;
  const node = caret.startContainer;
  if (!node || node.nodeType !== 3) return null;
  // متن منطقی: اگر بخشی از واژه در span رنگی (روش جایگزین) باشد، کل واژه دیده شود
  const run = logicalText(node, caret.startOffset);
  const text = run.text;
  const isWordChar = (c) => /[A-Za-z0-9'’-]/.test(c);
  let start = run.offset, end = start;
  while (start > 0 && isWordChar(text[start - 1])) start--;
  while (end < text.length && isWordChar(text[end])) end++;
  if (end <= start) return null;
  const word = text.slice(start, end).replace(/^['’-]+|['’-]+$/g, '');
  if (!word || !/[A-Za-z]/.test(word)) return null;
  const s = run.locate(start), e = run.locate(end);
  const range = doc.createRange();
  range.setStart(s.node, s.offset);
  range.setEnd(e.node, e.offset);
  return { text: word, cfi: canonicalCfi(contents, range) };
}

// CFI همیشه نسبت به DOM اصلیِ کتاب (بدون spanهای رنگی) ساخته می‌شود تا پس از
// بازکردن دوباره یا در مرورگری با CSS Highlight API هم به همان متن برسد.
function canonicalCfi(contents, range) {
  try { return contents.cfiFromRange(toTextBoundaries(range), WORD_CLASS); } catch { /* fall through */ }
  try { return contents.cfiFromRange(range); } catch { return ''; }
}

const supportsHighlights = (win) => !!(win?.CSS?.highlights && win.Highlight);

export async function renderReader(container, bookId) {
  const book = await getBook(bookId);
  if (!book) { navigate('#/library'); return; }
  const file = await getBookFile(bookId);
  if (!file?.epub) { toast('فایل کتاب یافت نشد', 'error'); navigate('#/library'); return; }

  let words = await wordsForBook(bookId);
  let epub = null;
  let rendition = null;
  let saveTimer = null;
  let resizeObserver = null;
  let currentCfi = book.lastCfi || '';
  let currentProgress = book.progress || 0;
  let activeSheet = null;
  let pendingSelection = null;
  let disposed = false;
  let searchGen = 0;

  // شیت جاری را دنبال می‌کند و هنگام بسته شدن پاکش می‌کند
  // (قبلاً activeSheet پس از بستن باقی می‌ماند و Escape دیگر به کتابخانه برنمی‌گشت)
  function openTrackedSheet(opts) {
    activeSheet?.close();
    const sheet = openSheet({
      ...opts,
      onClose: () => {
        opts.onClose?.();
        if (activeSheet === sheet) activeSheet = null;
      },
    });
    activeSheet = sheet;
    return sheet;
  }

  container.innerHTML = `
    <div class="reader-screen">
      <header class="reader-top">
        <button class="icon-btn" id="reader-back" aria-label="بازگشت">${icon('back', 22)}</button>
        <div class="reader-title"><b dir="auto">${escapeHtml(book.title)}</b><span id="reader-chapter" class="muted small"></span></div>
        <div class="reader-top-actions">
          <button class="icon-btn" id="reader-search" aria-label="جستجو">${icon('search', 20)}</button>
          <button class="icon-btn" id="reader-toc" aria-label="فهرست">${icon('list', 20)}</button>
          <button class="icon-btn" id="reader-settings" aria-label="تنظیمات">${icon('font', 20)}</button>
        </div>
      </header>
      <div class="reader-stage" id="epub-stage"></div>
      <footer class="reader-bottom">
        <button class="icon-btn" id="reader-prev" aria-label="صفحه قبل">${icon('chevronRight', 22)}</button>
        <input type="range" id="reader-slider" min="0" max="100" step="0.1" value="${Math.round(currentProgress * 100)}" />
        <span id="reader-percent" class="reader-percent">${faDigits(Math.round(currentProgress * 100))}٪</span>
        <button class="icon-btn" id="reader-next" aria-label="صفحه بعد">${icon('chevronLeft', 22)}</button>
      </footer>
      <div class="reader-hint" id="reader-hint">${icon('sparkles', 16)} واژه را لمس کنید یا عبارت را انتخاب کنید</div>
      <div class="sel-toolbar" id="sel-toolbar" hidden dir="rtl">
        <button class="sel-btn" id="sel-copy">${icon('copy', 16)} کپی</button>
        <span class="sel-sep"></span>
        <button class="sel-btn sel-btn-primary" id="sel-translate">${icon('dictionary', 16)} ترجمه</button>
      </div>
    </div>`;

  const stage = container.querySelector('#epub-stage');
  const slider = container.querySelector('#reader-slider');
  const percentLabel = container.querySelector('#reader-percent');
  const chapterLabel = container.querySelector('#reader-chapter');
  const hint = container.querySelector('#reader-hint');
  const toolbar = container.querySelector('#sel-toolbar');
  setTimeout(() => hint.classList.add('hide'), 6000);

  function hideToolbar() {
    toolbar.hidden = true;
    pendingSelection = null;
  }

  function clearSelections() {
    if (!rendition) return;
    for (const c of rendition.getContents()) {
      try { c.window.getSelection().removeAllRanges(); } catch { /* ignore */ }
    }
  }

  function showToolbar(contents, rangeOrCfi) {
    let range = typeof rangeOrCfi === 'string' ? null : rangeOrCfi;
    if (!range) { try { range = contents.range(rangeOrCfi); } catch { /* ignore */ } }
    if (!range) return;
    const rect = range.getBoundingClientRect();
    const iframe = contents.document.defaultView?.frameElement;
    if (!iframe || !rect || (rect.width === 0 && rect.height === 0)) return;
    const ir = iframe.getBoundingClientRect();
    const top = ir.top + rect.top;
    const bottom = ir.top + rect.bottom;
    const centerX = ir.left + rect.left + rect.width / 2;
    toolbar.hidden = false;
    const tw = toolbar.offsetWidth, th = toolbar.offsetHeight;
    const left = Math.max(8, Math.min(centerX - tw / 2, window.innerWidth - tw - 8));
    let ttop = top - th - 10;
    if (ttop < 8) ttop = Math.min(bottom + 10, window.innerHeight - th - 8);
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${ttop}px`;
  }

  function applyTheme() {
    if (!rendition) return;
    const t = THEMES[store.settings.readerTheme] || THEMES.sepia;
    stage.style.background = t.bg;
    rendition.themes.register('ll', {
      body: { 'font-family': 'Georgia, "Times New Roman", serif !important', 'line-height': '1.7 !important', background: `${t.bg} !important`, color: `${t.fg} !important` },
      p: { margin: '0 0 0.9em !important' },
      a: { color: 'inherit !important' },
      '::selection': { background: 'rgba(124, 58, 237, 0.22)' },
    });
    rendition.themes.select('ll');
    rendition.themes.fontSize(`${store.settings.readerFontSize}px`);
  }

  // ---- رنگی‌کردن خودِ واژه (بدون هایلایت/پس‌زمینه) ----
  // از CSS Custom Highlight API استفاده می‌کنیم: فقط color روی ::highlight اعمال می‌شود.
  function wordColor() {
    return store.settings.readerTheme === 'dark' ? '#A78BFA' : '#7C3AED';
  }
  function injectWordColorCss(contents) {
    const c = wordColor();
    try {
      contents.addStylesheetCss(`::highlight(ll-saved){color:${c};}span.${WORD_CLASS}{color:${c} !important;}`, 'll-word-color');
    } catch { /* ignore */ }
  }

  // فقط واژه‌هایی که CFI آن‌ها مال همین فصل است. قبلاً CFI فصل‌های دیگر هم روی
  // سند جاری resolve می‌شد و ممکن بود متن بی‌ربطی رنگ شود.
  function sectionWords(contents) {
    return words.filter((w) => {
      if (!w.cfi) return false;
      try { return new EpubCFI(w.cfi).spinePos === contents.sectionIndex; } catch { return false; }
    });
  }
  function resolveWordRange(contents, w) {
    try {
      const r = contents.range(w.cfi);
      return r && !r.collapsed ? r : null;
    } catch { return null; }
  }

  // امضای واژه‌های پیچیده‌شده در هر سند؛ تا وقتی تغییری نیست DOM دوباره دست نمی‌خورد
  // (تغییر DOM در هر ورق‌زدن، انتخاب متن کاربر را هم پاک می‌کرد).
  const wrappedSig = new WeakMap();

  function applyWordColors() {
    if (!rendition) return;
    let changed = false;
    for (const contents of rendition.getContents()) {
      const win = contents.window, doc = contents.document;
      if (!win || !doc) continue;
      injectWordColorCss(contents);
      const list = sectionWords(contents);
      if (supportsHighlights(win)) {
        const hl = new win.Highlight();
        for (const w of list) {
          const r = resolveWordRange(contents, w);
          if (r) hl.add(r);
        }
        win.CSS.highlights.set('ll-saved', hl);
        continue;
      }
      // روش جایگزین برای مرورگرهای بدون CSS Custom Highlight API: پیچیدن متن در span رنگی
      const sig = list.map((w) => `${w.id}@${w.cfi}`).join('|');
      if (wrappedSig.get(doc) === sig) continue;
      const hadSpans = unwrapWords(doc);
      // همهٔ بازه‌ها روی DOM دست‌نخورده محاسبه و سپس یکجا پیچیده می‌شوند
      const items = [];
      for (const w of list) {
        const r = resolveWordRange(contents, w);
        if (r) items.push({ range: r, id: w.id });
      }
      const count = wrapRanges(doc, items);
      wrappedSig.set(doc, sig);
      if (hadSpans || count) changed = true;
    }
    // ساختار DOM عوض شده؛ موقعیت داخلی epub.js با DOM جدید دوباره محاسبه شود
    if (changed) { try { rendition.reportLocation(); } catch { /* ignore */ } }
  }

  // پیش از پرش به CFI، DOM به حالت اصلی برمی‌گردد تا CFIهای ذخیره‌شده دقیق resolve شوند؛
  // پس از جابه‌جایی، واژه‌ها دوباره رنگ می‌شوند.
  function unwrapAllWords() {
    if (!rendition) return;
    for (const contents of rendition.getContents()) {
      const doc = contents.document;
      if (!doc) continue;
      unwrapWords(doc);
      wrappedSig.delete(doc);
    }
  }
  function displayAt(target) {
    if (!rendition) return Promise.resolve();
    unwrapAllWords();
    return rendition.display(target).then(() => { if (!disposed) applyWordColors(); });
  }

  // CFI موقعیت را epub.js روی DOM فعلی (شاید با span) می‌سازد؛ نسخهٔ ذخیره‌شده باید مستقل از span باشد
  function canonicalLocationCfi(cfi) {
    if (!cfi || !rendition) return cfi;
    const contentsList = rendition.getContents();
    if (!contentsList.some((c) => c.document?.querySelector(`span.${WORD_CLASS}`))) return cfi;
    try {
      const range = rendition.getRange(cfi);
      const owner = range && contentsList.find((c) => c.document === range.startContainer.ownerDocument);
      return (owner && canonicalCfi(owner, range)) || cfi;
    } catch { return cfi; }
  }

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!currentCfi) return Promise.resolve();
    return updateBook(bookId, { lastCfi: currentCfi, progress: currentProgress, lastReadAt: Date.now() })
      .catch((err) => console.error('ذخیرهٔ پیشرفت ناموفق بود', err));
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 600);
  }

  // وقتی برنامه به پس‌زمینه می‌رود یا بسته می‌شود، پیشرفت فوراً ذخیره شود
  // (در موبایل ممکن است پاک‌سازی مسیر هرگز اجرا نشود)
  const onVisibility = () => { if (document.visibilityState === 'hidden') saveNow(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', saveNow);

  function openSelectionSheet({ text, cfi, sentence }) {
    hideToolbar();
    clearSelections();
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    body.innerHTML = `<div class="loading">${icon('search', 18)} در حال جستجو…</div>`;
    const sheet = openTrackedSheet({ title: 'ترجمه', body, className: 'dict-sheet-panel' });

    dictionaryLookup(text).then(async (lookup) => {
      const key = normalizeTerm(text);
      const existing = await findWord(bookId, key);
      const meaning = lookup.entries.map((e) => e.meaning).filter(Boolean).join('، ');
      const entriesHtml = lookup.entries.map((e) => `<div class="dict-entry">${entryHeadHtml(e)}${sensesHtml(e.senses)}${idiomDetailsHtml(e)}</div>`).join('');
      body.innerHTML = `
        ${lookup.entries.length ? entriesHtml : `<div class="notice notice-warn">${icon('info', 18)}<span>معنی پیدا نشد.</span></div>`}
        ${lookup.notFound.length ? `<div class="chips not-found">${lookup.notFound.map((w) => `<span class="chip chip-muted" dir="ltr">${escapeHtml(w)}</span>`).join('')}</div>` : ''}
        ${sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(sentence)}</blockquote>` : ''}
        <div class="btn-row dict-sheet-actions">
          <button class="icon-btn" id="sheet-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
          ${existing
            ? `<button class="btn btn-danger" id="sheet-remove">${icon('trash', 18)} حذف از لایتنر</button>`
            : `<button class="btn btn-primary" id="sheet-save" ${lookup.entries.length ? '' : 'disabled'}>${icon('plus', 18)} افزودن به لایتنر</button>`}
        </div>`;
      bindSenseExpanders(body);
      body.querySelector('#sheet-speak').addEventListener('click', () => { if (!speak(text)) toast('تلفظ در دسترس نیست', 'error'); });
      body.querySelector('#sheet-save')?.addEventListener('click', async () => {
        const now = Date.now();
        const word = await addWord({
          bookId, term: text, lookupKey: key, meaning, sentence, cfi,
          createdAt: now, state: 0, step: 0, stability: null, difficulty: null,
          due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
        });
        words = words.filter((w) => w.id !== word.id);
        words.push(word);
        applyWordColors();
        toast('به لایتنر اضافه شد');
        sheet.close();
      });
      body.querySelector('#sheet-remove')?.addEventListener('click', async () => {
        await deleteWord(existing.id);
        words = words.filter((w) => w.id !== existing.id);
        applyWordColors();
        toast('از لایتنر حذف شد');
        sheet.close();
      });
    }).catch((err) => {
      body.innerHTML = `<div class="notice notice-warn">${icon('info', 18)}<span>${escapeHtml(err.message || 'خطا در جستجو')}</span></div>`;
    });
  }

  async function openSavedWord(wordId) {
    const word = words.find((w) => w.id === wordId);
    if (!word) return;
    hideToolbar();
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    body.innerHTML = `
      <div class="dict-sheet-term" dir="ltr">${escapeHtml(word.term)}</div>
      ${meaningHtml(word.meaning)}
      ${word.sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(word.sentence)}</blockquote>` : ''}
      <div class="btn-row dict-sheet-actions">
        <button class="icon-btn" id="saved-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
        <button class="btn btn-ghost" id="saved-edit">${icon('edit', 18)} ویرایش</button>
        <button class="btn btn-danger" id="saved-delete">${icon('trash', 18)} حذف</button>
      </div>`;
    const sheet = openTrackedSheet({ title: 'واژهٔ ذخیره‌شده', body });
    body.querySelector('#saved-speak').addEventListener('click', () => speak(word.term));
    body.querySelector('#saved-edit').addEventListener('click', () => {
      sheet.close();
      openWordDetail(word.id, { onChange: async () => { words = await wordsForBook(bookId); applyWordColors(); } });
    });
    body.querySelector('#saved-delete').addEventListener('click', async () => {
      const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
      if (ok) {
        await deleteWord(word.id);
        words = words.filter((w) => w.id !== word.id);
        applyWordColors();
        toast('واژه حذف شد');
        sheet.close();
      }
    });
  }

  function openToc() {
    hideToolbar();
    const toc = epub?.navigation?.toc || [];
    const body = document.createElement('div');
    body.className = 'toc-list';
    const renderItems = (items, depth = 0) => items.map((item) => `
      <button class="toc-item" data-href="${escapeHtml(item.href)}" style="padding-inline-start:${12 + depth * 16}px">${escapeHtml(item.label?.trim() || item.href)}</button>
      ${item.subitems?.length ? renderItems(item.subitems, depth + 1) : ''}`).join('');
    body.innerHTML = toc.length ? renderItems(toc) : '<p class="muted">فهرستی یافت نشد.</p>';
    const sheet = openTrackedSheet({ title: 'فهرست فصل‌ها', body });
    body.querySelectorAll('[data-href]').forEach((btn) => btn.addEventListener('click', () => {
      displayAt(btn.dataset.href);
      sheet.close();
    }));
  }

  function openSearch() {
    hideToolbar();
    const body = document.createElement('div');
    body.className = 'search-sheet';
    body.innerHTML = `
      <div class="search-box">${icon('search', 18)}<input id="book-search-input" type="search" placeholder="جستجو در کتاب…" dir="ltr" /></div>
      <div id="book-search-results"></div>`;
    let sheetCleanup = () => {};
    const sheet = openTrackedSheet({ title: 'جستجو در کتاب', body, onClose: () => sheetCleanup() });
    const input = body.querySelector('#book-search-input');
    const results = body.querySelector('#book-search-results');
    let timer = null;
    let searchRun = Promise.resolve();
    const MAX_RESULTS = 60;

    async function runSearch(gen, q) {
      const stale = () => gen !== searchGen || disposed;
      if (stale()) return;
      results.innerHTML = '<div class="loading">در حال جستجو…</div>';
      const found = [];
      let failed = false;
      for (const item of epub.spine.spineItems) {
        if (stale() || found.length >= MAX_RESULTS) break;
        try {
          await item.load(epub.load.bind(epub));
          if (stale()) break;
          for (const m of item.find(q)) {
            found.push({ cfi: m.cfi, excerpt: m.excerpt });
            if (found.length >= MAX_RESULTS) break;
          }
        } catch (err) {
          console.error(err);
          failed = true;
        } finally {
          try { item.unload(); } catch { /* ignore */ }
        }
      }
      if (stale()) return; // نتیجهٔ جستجوی قدیمی روی جستجوی جدید ننشیند
      results.innerHTML = found.length
        ? found.map((r) => `<button class="search-result" data-cfi="${escapeHtml(r.cfi)}"><span dir="ltr">${escapeHtml(r.excerpt)}</span></button>`).join('')
        : `<p class="muted">${failed ? 'جستجو در بخشی از کتاب ممکن نشد.' : 'نتیجه‌ای یافت نشد.'}</p>`;
      results.querySelectorAll('[data-cfi]').forEach((btn) => btn.addEventListener('click', () => { displayAt(btn.dataset.cfi); sheet.close(); }));
    }

    input.addEventListener('input', () => {
      clearTimeout(timer);
      searchGen++;
      timer = setTimeout(() => {
        const q = input.value.trim();
        const gen = ++searchGen;
        if (q.length < 2) { results.innerHTML = ''; return; }
        // جستجوها پشت سر هم اجرا می‌شوند تا بخش‌های مشترک کتاب هم‌زمان بارگذاری/تخلیه نشوند
        searchRun = searchRun.then(() => runSearch(gen, q)).catch((err) => console.error(err));
      }, 400);
    });
    sheetCleanup = () => { clearTimeout(timer); searchGen++; };
    setTimeout(() => input.focus(), 50);
  }

  function openReaderSettings() {
    hideToolbar();
    const body = document.createElement('div');
    body.className = 'form reader-settings';
    body.innerHTML = `
      <label class="range-label">اندازهٔ قلم: <b id="rs-font-val">${faDigits(store.settings.readerFontSize)}</b>
        <input type="range" id="rs-font" min="14" max="28" value="${store.settings.readerFontSize}" /></label>
      <div class="theme-buttons">
        ${Object.entries(THEMES).map(([id, t]) => `<button class="theme-btn ${store.settings.readerTheme === id ? 'active' : ''}" data-theme="${id}" style="background:${t.bg};color:${t.fg}">متن</button>`).join('')}
      </div>
      <div class="chips">
        <button class="chip ${store.settings.readerFlow === 'paginated' ? 'chip-active' : ''}" data-flow="paginated">صفحه‌ای</button>
        <button class="chip ${store.settings.readerFlow === 'scrolled' ? 'chip-active' : ''}" data-flow="scrolled">پیوسته</button>
      </div>`;
    const sheet = openTrackedSheet({ title: 'تنظیمات کتاب‌خوان', body });
    body.querySelector('#rs-font').addEventListener('input', (e) => {
      body.querySelector('#rs-font-val').textContent = faDigits(e.target.value);
      rendition.themes.fontSize(`${e.target.value}px`);
    });
    body.querySelector('#rs-font').addEventListener('change', (e) => updateSetting('readerFontSize', Number(e.target.value)));
    body.querySelectorAll('[data-theme]').forEach((btn) => btn.addEventListener('click', async () => {
      body.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('active', b === btn));
      // ابتدا تنظیم ذخیره و در store اعمال شود، سپس تم و رنگ واژه‌ها از روی مقدار جدید رسم شوند
      // (قبلاً applyTheme مقدار قبلی را می‌خواند)
      try {
        await updateSetting('readerTheme', btn.dataset.theme);
      } catch (err) {
        console.error(err);
        store.settings.readerTheme = btn.dataset.theme;
      }
      if (disposed) return;
      applyTheme();
      applyWordColors();
    }));
    body.querySelectorAll('[data-flow]').forEach((btn) => btn.addEventListener('click', () => {
      updateSetting('readerFlow', btn.dataset.flow);
      body.querySelectorAll('[data-flow]').forEach((b) => b.classList.toggle('chip-active', b === btn));
      rendition.flow(mapFlow(btn.dataset.flow));
    }));
  }

  container.querySelector('#sel-copy').addEventListener('click', async () => {
    const text = pendingSelection?.text;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast('کپی شد');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('کپی شد'); } catch { toast('کپی ممکن نشد', 'error'); }
      ta.remove();
    }
    hideToolbar();
    clearSelections();
  });
  container.querySelector('#sel-translate').addEventListener('click', () => {
    if (pendingSelection) openSelectionSheet(pendingSelection);
  });

  try {
    const buffer = await file.epub.arrayBuffer();
    epub = ePub(buffer);
    await epub.ready;
    if (book.locations) { try { epub.locations.load(book.locations); } catch { /* ignore */ } }

    rendition = epub.renderTo(stage, {
      width: '100%',
      height: '100%',
      flow: mapFlow(store.settings.readerFlow),
      spread: 'none',
      allowScriptedContent: false,
      manager: 'default',
    });
    applyTheme();

    rendition.on('selected', (cfiRange, contents) => {
      const selection = contents?.window?.getSelection?.();
      const text = selection?.toString().trim();
      if (!text) { hideToolbar(); return; }
      const sentence = extractSentence(pageTextOf(contents), text);
      const range = selection.rangeCount ? selection.getRangeAt(0) : null;
      const cfi = range ? (canonicalCfi(contents, range) || cfiRange) : cfiRange;
      pendingSelection = { text, cfi, sentence };
      hint.classList.add('hide');
      showToolbar(contents, range || cfiRange);
    });

    rendition.on('click', (event, contents) => {
      if (event?.target?.closest?.('a')) return;
      const sel = contents?.window?.getSelection?.();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      if (!toolbar.hidden) { hideToolbar(); return; }
      const hit = wordAtPoint(contents, event.clientX, event.clientY);
      if (!hit) return;
      const key = normalizeTerm(hit.text);
      const saved = words.find((w) => w.lookupKey === key);
      if (saved) { openSavedWord(saved.id); return; }
      const sentence = extractSentence(pageTextOf(contents), hit.text);
      hint.classList.add('hide');
      openSelectionSheet({ text: hit.text, cfi: hit.cfi, sentence });
    });

    rendition.on('relocated', (location) => {
      hideToolbar();
      currentCfi = canonicalLocationCfi(location?.start?.cfi) || currentCfi;
      const pct = location?.start?.percentage ?? currentProgress;
      if (typeof pct === 'number' && !Number.isNaN(pct)) {
        currentProgress = pct;
        slider.value = String(Math.round(pct * 1000) / 10);
        percentLabel.textContent = `${faDigits(Math.round(pct * 100))}٪`;
      }
      const href = location?.start?.href;
      const chapter = epub.navigation?.toc?.find((t) => t.href && href && t.href.split('#')[0] === href.split('#')[0]);
      chapterLabel.textContent = chapter?.label?.trim() || '';
      scheduleSave();
      applyWordColors();
    });
    // در روش جایگزین (span) نباید پیش از آن‌که epub.js به CFI مقصد برسد DOM تغییر کند؛
    // آن‌جا رنگ‌کردن پس از relocated / display انجام می‌شود.
    rendition.on('rendered', () => {
      if (rendition.getContents().every((c) => supportsHighlights(c.window))) applyWordColors();
    });

    await rendition.display(book.lastCfi || undefined);
    applyWordColors();

    if (!book.locations) {
      epub.locations.generate(1024).then(() => {
        if (disposed) return;
        updateBook(bookId, { locations: epub.locations.save() }).catch((err) => console.error(err));
        rendition.reportLocation();
      }).catch(() => {});
    }

    resizeObserver = new ResizeObserver(() => {
      if (rendition && stage.clientWidth && stage.clientHeight) rendition.resize(stage.clientWidth, stage.clientHeight);
    });
    resizeObserver.observe(stage);
  } catch (err) {
    stage.innerHTML = `<div class="reader-error">${icon('info', 40)}<h3>کتاب باز نشد</h3><p>${escapeHtml(err.message || 'فایل EPUB معتبر نیست')}</p><button class="btn btn-primary" id="error-back">بازگشت</button></div>`;
    stage.querySelector('#error-back')?.addEventListener('click', () => navigate('#/library'));
  }

  container.querySelector('#reader-back').addEventListener('click', () => navigate('#/library'));
  container.querySelector('#reader-prev').addEventListener('click', () => rendition?.prev());
  container.querySelector('#reader-next').addEventListener('click', () => rendition?.next());
  container.querySelector('#reader-toc').addEventListener('click', openToc);
  container.querySelector('#reader-search').addEventListener('click', openSearch);
  container.querySelector('#reader-settings').addEventListener('click', openReaderSettings);
  slider.addEventListener('input', () => {
    const pct = Number(slider.value) / 100;
    percentLabel.textContent = `${faDigits(Math.round(pct * 100))}٪`;
    if (epub?.locations?.length()) {
      const cfi = epub.locations.cfiFromPercentage(pct);
      if (cfi) displayAt(cfi);
    }
  });

  function onKey(e) {
    if (isEditableTarget(e.target) || isDialogOpen()) return;
    if (e.key === 'ArrowRight') rendition?.next();
    else if (e.key === 'ArrowLeft') rendition?.prev();
    else if (e.key === 'Escape') {
      if (!toolbar.hidden) hideToolbar();
      else if (!activeSheet) navigate('#/library');
    }
  }
  document.addEventListener('keydown', onKey);

  return () => {
    disposed = true;
    searchGen++;
    saveNow();
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', saveNow);
    resizeObserver?.disconnect();
    activeSheet?.close();
    try { rendition?.destroy(); } catch { /* ignore */ }
    try { epub?.destroy(); } catch { /* ignore */ }
  };
}
