import ePub, { EpubCFI } from 'epubjs';
import { getBook, getBookFile, listWords, addWord, findWord, findWordForUser, deleteWord, updateWord, updateBook, ensureBookWordFolder, linkWordToFolders, wordFolderIds } from '../lib/db.js';
import { store, updateSetting, navigate } from '../lib/store.js';
import { dictionaryLookup } from '../lib/dictionary.js';
import { translateText } from '../lib/translate.js';
import { extractSentence, normalizeTerm, faDigits } from '../lib/text.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { openSheet, openModal, toast, escapeHtml, confirmDialog, isDialogOpen, isEditableTarget } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';
import { sensesHtml, entryHeadHtml, idiomDetailsHtml, bindSenseExpanders, meaningHtml, englishDefinitionHtml, bindEnglishDefinitions } from '../components/senses.js';
import { WORD_CLASS, unwrapWords, wrapRanges, logicalText, toTextBoundaries } from '../lib/wordWrap.js';
import { mergeContexts } from '../lib/wordMerge.js';
import { chooseWordFolders } from '../lib/wordFolders.js';
import { noteOnboardingSignal } from '../components/onboarding.js';

const THEMES = {
  light: { bg: '#FFFFFF', fg: '#1A1A1A' },
  sepia: { bg: '#FBF0D9', fg: '#3B2F2F' },
  dark: { bg: '#1b2027', fg: '#f2f4f7' },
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
  noteOnboardingSignal('book-opened');

  let words = (await listWords()).filter((word) => word.bookId === bookId
    || (word.contexts || []).some((context) => context.bookId === bookId));
  let epub = null;
  let rendition = null;
  let saveTimer = null;
  let resizeObserver = null;
  let currentCfi = book.lastCfi || '';
  let currentProgress = book.progress || 0;
  let activeSheet = null;
  let pendingSelection = null;
  let lastSwipeAt = 0;
  let popup = null;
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
          <button class="icon-btn" id="reader-find" aria-label="جستجو در کتاب" title="جستجو در کتاب">${icon('search', 20)}</button>
          <button class="icon-btn" id="reader-toc" aria-label="فهرست فصل‌ها">${icon('list', 20)}</button>
          <button class="icon-btn" id="reader-settings" aria-label="تنظیمات ظاهر متن">${icon('font', 20)}</button>
        </div>
      </header>
      <div class="reader-stage" id="epub-stage"></div>
      <footer class="reader-bottom" dir="ltr">
        <button class="icon-btn" id="reader-prev" aria-label="صفحه قبل" title="صفحه قبل">${icon('chevronLeft', 22)}</button>
        <input type="range" id="reader-slider" min="0" max="100" step="0.1" value="${Math.round(currentProgress * 100)}" aria-label="پیشرفت مطالعه" />
        <span id="reader-percent" class="reader-percent" dir="rtl">${faDigits(Math.round(currentProgress * 100))}٪</span>
        <button class="icon-btn" id="reader-next" aria-label="صفحه بعد" title="صفحه بعد">${icon('chevronRight', 22)}</button>
      </footer>
      <button class="reader-edge reader-edge-prev" id="edge-prev" aria-label="صفحه قبل" title="صفحه قبل"></button>
      <button class="reader-edge reader-edge-next" id="edge-next" aria-label="صفحه بعد" title="صفحه بعد"></button>
      <div class="reader-hint" id="reader-hint">${icon('sparkles', 16)} برای ترجمهٔ جمله یا عبارت، آن را انتخاب کنید؛ برای معنی واژه، رویش بزنید؛ برای ورق زدن، لبه‌ها یا کشیدن انگشت</div>
      <div class="sel-toolbar" id="sel-toolbar" hidden dir="rtl">
        <button class="sel-btn sel-btn-primary" id="sel-translate">${icon('sparkles', 16)} ترجمه</button>
        <span class="sel-sep"></span>
        <button class="sel-btn" id="sel-save">${icon('plus', 16)} ذخیره</button>
        <span class="sel-sep"></span>
        <button class="sel-btn" id="sel-copy">${icon('copy', 16)} کپی</button>
      </div>
    </div>`;

  const stage = container.querySelector('#epub-stage');
  const slider = container.querySelector('#reader-slider');
  const percentLabel = container.querySelector('#reader-percent');
  const chapterLabel = container.querySelector('#reader-chapter');
  const hint = container.querySelector('#reader-hint');
  const toolbar = container.querySelector('#sel-toolbar');
  setTimeout(() => hint.classList.add('hide'), 6000);
  updateSliderFill();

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

  function rangeOf(contents, rangeOrCfi) {
    if (rangeOrCfi && typeof rangeOrCfi !== 'string') return rangeOrCfi;
    let range = null;
    try { range = contents.range(rangeOrCfi); } catch { /* ignore */ }
    return range;
  }

  function selectionViewportRect(contents, rangeOrCfi) {
    const range = rangeOf(contents, rangeOrCfi);
    if (!range) return null;
    const rect = range.getBoundingClientRect();
    const iframe = contents.document.defaultView?.frameElement;
    if (!iframe || !rect || (rect.width === 0 && rect.height === 0)) return null;
    const ir = iframe.getBoundingClientRect();
    return {
      left: ir.left + rect.left,
      top: ir.top + rect.top,
      right: ir.left + rect.right,
      bottom: ir.top + rect.bottom,
    };
  }

  function showToolbar(contents, cfiRange) {
    const rect = selectionViewportRect(contents, cfiRange);
    if (!rect) return;
    toolbar.hidden = false;
    const tw = toolbar.offsetWidth, th = toolbar.offsetHeight;
    const centerX = (rect.left + rect.right) / 2;
    const left = Math.max(8, Math.min(centerX - tw / 2, window.innerWidth - tw - 8));
    let ttop = rect.top - th - 10;
    if (ttop < 8) ttop = Math.min(rect.bottom + 10, window.innerHeight - th - 8);
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${ttop}px`;
  }

  function applyTheme() {
    if (!rendition) return;
    const t = THEMES[store.settings.readerTheme] || THEMES.sepia;
    stage.style.background = t.bg;
    rendition.themes.register('ll', {
      body: {
        'font-family': 'Georgia, "Times New Roman", serif !important',
        'line-height': `${store.settings.readerLineHeight} !important`,
        direction: 'ltr !important',
        'text-align': 'left !important',
        background: `${t.bg} !important`,
        color: `${t.fg} !important`,
      },
      p: { margin: '0 0 0.9em !important' },
      a: { color: 'inherit !important' },
      '::selection': { background: 'rgba(39, 180, 178, 0.28)' },
    });
    rendition.themes.select('ll');
    rendition.themes.fontSize(`${store.settings.readerFontSize}px`);
  }

  // ---- رنگی‌کردن خودِ واژه (بدون هایلایت/پس‌زمینه) ----
  // از CSS Custom Highlight API استفاده می‌کنیم: فقط color روی ::highlight اعمال می‌شود.
  function wordColor() {
    return store.settings.readerTheme === 'dark' ? '#51d0ca' : '#7C3AED';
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
    const placements = [];
    for (const word of words) {
      const locations = [
        ...(word.bookId === bookId && word.cfi ? [{ bookId, cfi: word.cfi }] : []),
        ...(word.contexts || []).filter((context) => context.bookId === bookId && context.cfi),
      ];
      const seenCfis = new Set();
      for (const location of locations) {
        if (seenCfis.has(location.cfi)) continue;
        seenCfis.add(location.cfi);
        try {
          if (new EpubCFI(location.cfi).spinePos === contents.sectionIndex) placements.push({ ...word, cfi: location.cfi });
        } catch { /* legacy or stale CFI */ }
      }
    }
    return placements;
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

  // ورق زدن با کشیدن انگشت روی متن کتاب (جهت کتاب LTR: کشیدن به چپ = صفحه بعد)
  function attachSwipe(contents) {
    const doc = contents?.document;
    if (!doc || doc.__llSwipe) return;
    doc.__llSwipe = true;
    let startX = 0, startY = 0, startT = 0;
    doc.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      if (!t) return;
      startX = t.clientX; startY = t.clientY; startT = Date.now();
    }, { passive: true });
    doc.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX, dy = t.clientY - startY;
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - startT < 700) {
        lastSwipeAt = Date.now();
        if (dx < 0) rendition?.next();
        else rendition?.prev();
      }
    }, { passive: true });
  }

  function updateSliderFill() {
    slider.style.setProperty('--pct', String(Number(slider.value) || 0));
  }

  // ذخیرهٔ واژهٔ انتخاب‌شده با پیام کوتاه و امکان «برگرداندن».
  async function saveSelectionWord({ text, cfi, sentence }, meaningOverride, definitionOverride) {
    const key = normalizeTerm(text);
    const localExisting = await findWord(bookId, key);
    const existing = await findWordForUser(key) || localExisting;
    if (existing) {
      // کارت یکتا می‌ماند؛ زمینهٔ تازهٔ همین کتاب، در صورت وجود، جایگزین/تکمیل می‌شود.
      const occurrence = { bookId, bookTitle: book.title, bookFileName: book.fileName || '', chapter: chapterLabel.textContent || '', sentence: sentence || '', cfi: cfi || null };
      const contexts = mergeContexts(existing.contexts || [], [occurrence]);
      const refreshed = {
        ...existing,
        meaning: existing.meaning || meaningOverride || '',
        definitionEn: existing.definitionEn || definitionOverride || '',
        sentence: existing.sentence || sentence || '',
        chapter: existing.chapter || occurrence.chapter,
        cfi: existing.cfi || cfi || null,
        bookTitle: existing.bookTitle || book.title,
        contexts,
      };
      await updateWord(refreshed);
      const sourceFolder = await ensureBookWordFolder(bookId, book.title);
      if (sourceFolder) await linkWordToFolders(existing.id, [sourceFolder.id]);
      refreshed.folderIds = await wordFolderIds(existing.id);
      words = words.some((w) => w.id === existing.id)
        ? words.map((w) => w.id === existing.id ? refreshed : w)
        : [...words, refreshed];
      applyWordColors();
      noteOnboardingSignal('word-saved');
      toast('این واژه از قبل ذخیره شده؛ کارت موجود به‌روز شد', 'info', {
        actionLabel: 'نمایش کارت', onAction: () => openSavedWord(existing.id),
      });
      return refreshed;
    }
    let meaning = meaningOverride;
    if (meaning == null) {
      const lookup = await dictionaryLookup(text);
      meaning = lookup.entries.map((e) => e.meaning).filter(Boolean).join('، ');
    }
    const folderIds = await chooseWordFolders({ bookId, suggestedTitle: book.title });
    if (!folderIds) return null;
    const now = Date.now();
    const word = await addWord({
      bookId, term: text, lookupKey: key, meaning, sentence, bookTitle: book.title, folderIds,
      definitionEn: definitionOverride || '',
      chapter: chapterLabel.textContent || '', cfi,
      contexts: [{ bookId, bookTitle: book.title, bookFileName: book.fileName || '', chapter: chapterLabel.textContent || '', sentence: sentence || '', cfi: cfi || null }],
      createdAt: now, state: 0, step: 0, stability: null, difficulty: null,
      due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
    });
    words = words.filter((w) => w.id !== word.id);
    words.push(word);
    applyWordColors();
    noteOnboardingSignal('word-saved');
    toast('به لایتنر اضافه شد', 'info', {
      actionLabel: 'برگرداندن',
      onAction: async () => {
        await deleteWord(word.id);
        words = words.filter((w) => w.id !== word.id);
        applyWordColors();
        toast('برگردانده شد');
      },
    });
    return word;
  }

  // وقتی برنامه به پس‌زمینه می‌رود یا بسته می‌شود، پیشرفت فوراً ذخیره شود
  // (در موبایل ممکن است پاک‌سازی مسیر هرگز اجرا نشود)
  const onVisibility = () => { if (document.visibilityState === 'hidden') saveNow(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', saveNow);

  function openSelectionSheet({ text, cfi, sentence }) {
    hideToolbar();
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    body.innerHTML = `<div class="loading">${icon('search', 18)} در حال جستجو…</div>`;
    const sheet = openTrackedSheet({ title: 'معنی', body, className: 'dict-sheet-panel', onClose: () => clearSelections() });

    dictionaryLookup(text).then(async (lookup) => {
      const key = normalizeTerm(text);
      const localExisting = await findWord(bookId, key);
      const existing = await findWordForUser(key) || localExisting;
      const meaning = lookup.entries.map((e) => e.meaning).filter(Boolean).join('، ');
      const selectedChapter = chapterLabel.textContent || '';
      const contextAlreadySaved = existing && ((existing.bookId === bookId && existing.sentence === sentence
        && (existing.chapter || '') === selectedChapter && (existing.cfi || null) === (cfi || null))
        || (existing.contexts || []).some((context) => context.bookId === bookId && context.sentence === sentence
          && (context.chapter || '') === selectedChapter && (context.cfi || null) === (cfi || null)));
      const entriesHtml = lookup.entries.map((e) => `<div class="dict-entry">${entryHeadHtml(e)}${sensesHtml(e.senses)}${idiomDetailsHtml(e)}</div>`).join('');
      body.innerHTML = `
        ${lookup.entries.length ? entriesHtml : `<div class="notice notice-warn">${icon('info', 18)}<span>معنی پیدا نشد.</span></div>`}
        ${lookup.notFound.length ? `<div class="chips not-found">${lookup.notFound.map((w) => `<span class="chip chip-muted" dir="ltr">${escapeHtml(w)}</span>`).join('')}</div>` : ''}
        ${englishDefinitionHtml(text)}
        ${sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(sentence)}</blockquote>` : ''}
        ${existing?.chapter ? `<p class="muted small">${escapeHtml(existing.chapter)}</p>` : ''}
        <div class="btn-row dict-sheet-actions">
          <button class="icon-btn" id="sheet-speak" aria-label="تلفظ ${escapeHtml(text)}">${icon('volume', 20)}</button>
          ${existing
            ? `<span class="saved-state" role="status">✓ ذخیره‌شده</span><button class="btn btn-primary" id="sheet-open-card">${icon('cards', 18)} نمایش کارت</button>${sentence && !contextAlreadySaved ? `<button class="btn btn-ghost" id="sheet-add-context">ثبت جملهٔ این کتاب در کارت</button>` : ''}`
            : `<button class="btn btn-primary" id="sheet-save">${icon('plus', 18)} افزودن به لایتنر</button>`}
        </div>`;
      bindSenseExpanders(body);
      bindEnglishDefinitions(body);
      body.querySelector('#sheet-speak').addEventListener('click', () => { if (!speak(text)) toast('تلفظ در دسترس نیست', 'error'); });
      // تعریف انگلیسی فقط وقتی روی کارت می‌رود که کاربر آن را باز کرده باشد.
      const readDefinition = () => body.querySelector('details.en-def')?.dataset.definition || '';
      body.querySelector('#sheet-save')?.addEventListener('click', async () => {
        const saved = await saveSelectionWord({ text, cfi, sentence }, meaning, readDefinition());
        if (saved) sheet.close();
      });
      body.querySelector('#sheet-open-card')?.addEventListener('click', () => openSavedWord(existing.id));
      body.querySelector('#sheet-add-context')?.addEventListener('click', async () => {
        const saved = await saveSelectionWord({ text, cfi, sentence }, meaning, readDefinition());
        if (saved) sheet.close();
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

  // پاپ‌آپ ترجمه درست کنار بخش انتخاب‌شده (الگوی محصولات موفق: بدون ترک متن) — نه شیت پایین صفحه
  function closeTranslatePopup() {
    popup?.remove();
    popup = null;
    window.removeEventListener('resize', closeTranslatePopup);
  }

  function positionPopup(el, rect) {
    const w = el.offsetWidth, h = el.offsetHeight;
    const margin = 10;
    let left = rect ? rect.left : (window.innerWidth - w) / 2;
    let top = rect ? rect.bottom + 10 : 80;
    if (rect && top + h > window.innerHeight - margin) top = rect.top - h - 10;
    left = Math.max(margin, Math.min(left, window.innerWidth - w - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - h - margin));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  async function confirmTranslationConsent() {
    const current = store.settings.externalTranslationConsent;
    if (current === 'yes') return true;
    if (current === 'no') return false;
    return new Promise((resolve) => {
      let allowed = false;
      openModal({
        title: 'اجازهٔ ترجمهٔ آنلاین',
        body: `<div class="translation-consent"><p>برای این درخواست، ابتدا مدل محلیِ مرورگر امتحان می‌شود. اگر در دسترس نباشد و اجازه دهید، <b>تمام متن انگلیسی‌ای که همین حالا انتخاب کرده‌اید</b> برای ترجمه به Google Translate فرستاده می‌شود؛ اگر آن سرویس پاسخ ندهد، ممکن است همان متن به MyMemory فرستاده شود. متن انتخاب‌شده از جمله یا کتاب کامل کوچک‌تر/بزرگ‌تر نمی‌شود و به سرویس ترجمهٔ بیرونی فرستاده می‌شود؛ شرکت‌های مقصد می‌توانند آن را دریافت و طبق سیاست‌های خود پردازش کنند. زبان‌لند بر مشاهده یا نگهداری آن نزد این سرویس‌ها کنترلی ندارد.</p><p>با انتخاب «اجازه می‌دهم»، اجازه برای همین انتخاب و درخواست‌های ترجمهٔ آنلاین بعدی ذخیره می‌شود تا دوباره نپرسیم؛ می‌توانید هر زمان از تنظیمات لغوش کنید. رضایت فقط روی همین دستگاه ذخیره می‌شود و در پشتیبان وارد نمی‌شود.</p><p class="muted small">این اجازه جدا از دیکشنری آفلاین است: جست‌وجوی معنی، ذخیرهٔ واژه و مرور کارت‌ها محلی می‌مانند و نیازی به این اجازه ندارند.</p></div>`,
        actions: [
          { label: 'فقط قابلیت‌های محلی', variant: 'btn-ghost', onClick: async (close) => { await updateSetting('externalTranslationConsent', 'no'); allowed = false; close(); } },
          { label: 'اجازه می‌دهم', variant: 'btn-primary', onClick: async (close) => { await updateSetting('externalTranslationConsent', 'yes'); allowed = true; close(); } },
        ],
        onClose: () => resolve(allowed),
      });
    });
  }

  function providerLabel(provider) {
    if (provider === 'prompt-api') return 'ترجمه با مدل محلی مرورگر انجام شد؛ متنی از دستگاه خارج نشد.';
    if (provider === 'mymemory') return 'ترجمهٔ آنلاین: MyMemory (متن انتخاب‌شده ارسال شد).';
    return 'ترجمهٔ آنلاین: Google Translate (متن انتخاب‌شده ارسال شد).';
  }

  function openTranslatePopup(sel) {
    const text = sel?.text || '';
    if (!text) return;
    const { cfi, sentence, rect } = sel;
    hideToolbar();
    activeSheet?.close();
    closeTranslatePopup();

    const el = document.createElement('div');
    el.className = 'tr-popup';
    el.id = 'tr-popup';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'ترجمهٔ بخش انتخاب‌شده');
    el.innerHTML = `
      <div class="tr-head">
        <span class="tr-title">ترجمه</span>
        <button class="icon-btn" id="tr-close" aria-label="بستن">${icon('close', 18)}</button>
      </div>
      <p class="tr-source" dir="ltr">${escapeHtml(text)}</p>
      <div class="tr-result" id="tr-result"><div class="loading">${icon('search', 16)} در حال ترجمه…</div></div>`;
    container.querySelector('.reader-screen').appendChild(el);
    popup = el;
    positionPopup(el, rect);
    el.querySelector('#tr-close').addEventListener('click', closeTranslatePopup);
    window.addEventListener('resize', closeTranslatePopup);

    const run = () => {
      const result = el.querySelector('#tr-result');
      result.innerHTML = `<div class="loading">${icon('search', 16)} در حال ترجمه…</div>`;
      positionPopup(el, rect);
      // اصطلاح‌های شناخته‌شدهٔ متن (از ۶۷۵ اصطلاح curated) به‌عنوان «gloss» به موتور ترجمه داده می‌شوند
      dictionaryLookup(text).catch(() => ({ entries: [] })).then(async (lookup) => {
        const idiomFa = (e) => (e.senses?.[0]?.tr || []).filter(Boolean).join('، ');
        const idioms = (lookup.entries || []).filter((e) => e.kind === 'idiom' && idiomFa(e)).slice(0, 3);
        const hints = idioms.map((e) => ({ term: e.display || e.term, fa: idiomFa(e) }));
        const allowExternal = await confirmTranslationConsent();
        const { text: fa, provider } = await translateText(text, { hints, allowExternal });
        if (!el.isConnected) return;
        result.innerHTML = `
          ${idioms.length ? `<div class="tr-idioms">${idioms.map((e) => `<span class="tr-idiom-chip"><b dir="ltr">${escapeHtml(e.display || e.term)}</b> یعنی «${escapeHtml(idiomFa(e))}»</span>`).join('')}</div>` : ''}
          <p class="tr-fa" id="tr-fa">${escapeHtml(fa)}</p>
          <p class="tr-provider muted small">${escapeHtml(providerLabel(provider))}</p>
          <div class="tr-actions">
            <button class="icon-btn" id="tr-speak-en" aria-label="تلفظ متن انگلیسی" title="تلفظ متن انگلیسی">${icon('volume', 20)}</button>
            <button class="icon-btn" id="tr-speak-fa" aria-label="تلفظ ترجمه" title="تلفظ ترجمه">${icon('volume', 20)}</button>
            <button class="icon-btn" id="tr-copy" aria-label="کپی ترجمه" title="کپی ترجمه">${icon('copy', 20)}</button>
            <button class="btn btn-primary" id="tr-save">${icon('plus', 18)} افزودن به لایتنر</button>
          </div>`;
        positionPopup(el, rect);
        result.querySelector('#tr-speak-en').addEventListener('click', () => { if (!speak(text)) toast('تلفظ در دسترس نیست', 'error'); });
        result.querySelector('#tr-speak-fa').addEventListener('click', () => { if (!speak(fa, 'fa-IR')) toast('تلفظ در دسترس نیست', 'error'); });
        result.querySelector('#tr-copy').addEventListener('click', () => copyText(fa));
        result.querySelector('#tr-save').addEventListener('click', async () => {
          try {
            const saved = await saveSelectionWord({ text, cfi, sentence }, fa);
            if (saved) closeTranslatePopup();
          } catch (err) {
            toast(err.message || 'خطا در ذخیره', 'error');
          }
        });
      }).catch(() => {
        if (!el.isConnected) return;
        const consent = store.settings.externalTranslationConsent;
        const message = consent !== 'yes'
          ? 'ترجمهٔ محلیِ آماده‌ای پیدا نشد. چون اجازهٔ ارسال آنلاین نداده‌اید، متنی ارسال نشد؛ دیکشنری آفلاین همچنان در دسترس است.'
          : (navigator.onLine === false
            ? 'اتصال اینترنت در دسترس نیست؛ هیچ سرویس آنلاین پاسخ نداده است.'
            : 'ترجمه انجام نشد؛ ممکن است سرویس ترجمه موقتاً پاسخ‌گو نباشد. علت دقیق از مرورگر قابل تشخیص نیست.');
        result.innerHTML = `
          <div class="notice notice-warn">${icon('info', 18)}<span>${escapeHtml(message)}</span></div>
          <div class="tr-actions"><button class="btn btn-primary" id="tr-retry">${icon('refresh', 18)} تلاش دوباره</button></div>`;
        result.querySelector('#tr-retry').addEventListener('click', run);
        positionPopup(el, rect);
      });
    };
    run();
  }

  async function openSavedWord(wordId) {
    const word = words.find((w) => w.id === wordId) || await getWord(wordId);
    if (!word) return;
    hideToolbar();
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    const savedContexts = mergeContexts(word.contexts || [], (!word.contexts?.length && (word.sentence || word.bookTitle || word.chapter)) ? [{
      bookId: word.bookId ?? 0, bookTitle: word.bookTitle || '', chapter: word.chapter || '', sentence: word.sentence || '', cfi: word.cfi || null,
    }] : []);
    const contextsHtml = savedContexts.length ? `<section class="saved-contexts" aria-label="زمینه‌های ذخیره‌شده"><h4>زمینه‌های ذخیره‌شده</h4>${savedContexts.map((context) => `
      <article class="saved-context">
        <p class="muted small">${escapeHtml(context.bookTitle || 'کتاب حذف‌شده یا نامشخص')}${context.chapter ? ` · ${escapeHtml(context.chapter)}` : ''}</p>
        ${context.sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(context.sentence)}</blockquote>` : ''}
      </article>`).join('')}</section>` : '';
    body.innerHTML = `
      <div class="dict-sheet-term" dir="ltr">${escapeHtml(word.term)}</div>
      ${meaningHtml(word.meaning)}
      ${word.definitionEn ? `<div class="saved-def-en"><span class="saved-def-label">تعریف انگلیسی</span><p dir="ltr">${escapeHtml(word.definitionEn)}</p></div>` : ''}
      ${contextsHtml}
      <div class="btn-row dict-sheet-actions">
        <button class="icon-btn" id="saved-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
        <button class="btn btn-ghost" id="saved-edit">${icon('edit', 18)} ویرایش</button>
        <button class="btn btn-danger" id="saved-delete">${icon('trash', 18)} حذف</button>
      </div>`;
    const sheet = openTrackedSheet({ title: 'واژهٔ ذخیره‌شده', body });
    body.querySelector('#saved-speak').addEventListener('click', () => speak(word.term));
    body.querySelector('#saved-edit').addEventListener('click', () => {
      sheet.close();
      openWordDetail(word.id, { onChange: async () => { words = (await listWords()).filter((item) => item.bookId === bookId || (item.contexts || []).some((context) => context.bookId === bookId)); applyWordColors(); } });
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
    body.innerHTML = `<button class="btn btn-ghost btn-small toc-search-btn" id="reader-search">${icon('search', 16)} جستجو در کتاب</button>` +
      (toc.length ? renderItems(toc) : '<p class="muted">فهرستی یافت نشد.</p>');
    const sheet = openTrackedSheet({ title: 'فهرست فصل‌ها', body });
    body.querySelector('#reader-search').addEventListener('click', () => { sheet.close(); openSearch(); });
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
      <label class="range-label">فاصلهٔ خطوط: <b id="rs-line-val">${faDigits(store.settings.readerLineHeight.toFixed(2))}</b>
        <input type="range" id="rs-line" min="1.5" max="2" step="0.05" value="${store.settings.readerLineHeight}" /></label>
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
    body.querySelector('#rs-line').addEventListener('input', (e) => {
      body.querySelector('#rs-line-val').textContent = faDigits(Number(e.target.value).toFixed(2));
      store.settings.readerLineHeight = Number(e.target.value);
      applyTheme();
    });
    body.querySelector('#rs-line').addEventListener('change', (e) => updateSetting('readerLineHeight', Number(e.target.value)));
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

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('کپی شد');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('کپی شد'); } catch { toast('کپی ممکن نشد', 'error'); }
      ta.remove();
    }
  }

  container.querySelector('#sel-copy').addEventListener('click', async () => {
    const text = pendingSelection?.text;
    if (!text) return;
    await copyText(text);
    hideToolbar();
    clearSelections();
  });
  container.querySelector('#sel-translate').addEventListener('click', () => {
    if (pendingSelection) openTranslatePopup(pendingSelection);
  });
  container.querySelector('#sel-save').addEventListener('click', async () => {
    const sel = pendingSelection;
    if (!sel) return;
    hideToolbar();
    try {
      await saveSelectionWord(sel);
      clearSelections();
    } catch (err) {
      toast(err.message || 'خطا در ذخیرهٔ واژه', 'error');
    }
  });

  function sentenceForRange(range, selectedText, contents) {
    try {
      const node = range?.startContainer;
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      const block = element?.closest?.('p, li, blockquote, dd, dt, h1, h2, h3, h4, h5, h6');
      const localText = block?.innerText || block?.textContent;
      if (localText?.trim()) return extractSentence(localText, selectedText);
    } catch { /* a detached range falls back to visible section text */ }
    return extractSentence(pageTextOf(contents), selectedText);
  }

  function sentenceAtHit(contents, hit) {
    try { return sentenceForRange(contents.range(hit.cfi), hit.text, contents); }
    catch { return extractSentence(pageTextOf(contents), hit.text); }
  }

  // گشودن معنی یک واژهٔ یافته‌شده (مشترک بین لمسِ متن و لمسِ لبه)
  function openMeaning(hit, contents) {
    const key = normalizeTerm(hit.text);
    const saved = words.find((w) => w.lookupKey === key);
    if (saved) { openSavedWord(saved.id); return; }
    const sentence = sentenceAtHit(contents, hit);
    hint.classList.add('hide');
    openSelectionSheet({ text: hit.text, cfi: hit.cfi, sentence });
  }

  // اگر زیر نقطه‌ای از صفحه (مختصات والد) واژه‌ای از کتاب باشد معنی‌اش را باز می‌کند
  function openWordUnderPoint(clientX, clientY) {
    for (const c of rendition.getContents()) {
      const doc = c?.document;
      const win = doc?.defaultView;
      if (!doc?.body || doc.body.childElementCount === 0 || !win) continue;
      const rect = win.frameElement ? win.frameElement.getBoundingClientRect() : doc.documentElement.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) continue;
      const hit = wordAtPoint(c, x, y);
      if (!hit) continue;
      openMeaning(hit, c);
      return true;
    }
    return false;
  }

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
      const range = selection.rangeCount ? selection.getRangeAt(0) : null;
      const sentence = range ? sentenceForRange(range, text, contents) : extractSentence(pageTextOf(contents), text);
      const cfi = range ? (canonicalCfi(contents, range) || cfiRange) : cfiRange;
      const rect = selectionViewportRect(contents, range || cfiRange);
      pendingSelection = { text, cfi, sentence, rect };
      hint.classList.add('hide');
      closeTranslatePopup();
      showToolbar(contents, range || cfiRange);
    });

    rendition.on('click', (event, contents) => {
      if (Date.now() - lastSwipeAt < 450) return; // پس از کشیدن انگشت، کلیک ناخواسته باز نشود
      closeTranslatePopup();
      // فقط لینک‌های واقعی (href) ناوبری می‌شوند؛ لنگرهای <a id> که EPUBها متن را در آن می‌پیچند، متن عادی‌اند
      if (event?.target?.closest?.('a[href]')) return;
      const sel = contents?.window?.getSelection?.();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      const hit = wordAtPoint(contents, event.clientX, event.clientY);
      if (!toolbar.hidden) hideToolbar();
      if (!hit) return; // لمس جای خالی فقط نوار ابزار انتخاب را می‌بندد
      openMeaning(hit, contents);
    });

    rendition.on('relocated', (location) => {
      hideToolbar();
      closeTranslatePopup();
      currentCfi = canonicalLocationCfi(location?.start?.cfi) || currentCfi;
      const pct = location?.start?.percentage ?? currentProgress;
      if (typeof pct === 'number' && !Number.isNaN(pct)) {
        currentProgress = pct;
        slider.value = String(Math.round(pct * 1000) / 10);
        percentLabel.textContent = `${faDigits(Math.round(pct * 100))}٪`;
        updateSliderFill();
      }
      const href = location?.start?.href;
      const chapter = epub.navigation?.toc?.find((t) => t.href && href && t.href.split('#')[0] === href.split('#')[0]);
      chapterLabel.textContent = chapter?.label?.trim() || '';
      if (chapter?.label?.trim()) updateBook(bookId, { lastChapter: chapter.label.trim() }).catch(() => {});
      scheduleSave();
      applyWordColors();
    });
    // در روش جایگزین (span) نباید پیش از آن‌که epub.js به CFI مقصد برسد DOM تغییر کند؛
    // آن‌جا رنگ‌کردن پس از relocated / display انجام می‌شود.
    rendition.on('rendered', () => {
      if (rendition.getContents().every((c) => supportsHighlights(c.window))) applyWordColors();
      for (const c of rendition.getContents()) attachSwipe(c);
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
  // لمس ناحیهٔ لبه: لمسِ واژه هرگز صفحه نمی‌پراند (معنی باز می‌شود)؛
  // نوارِ بیرونی ۳۵ پیکسلیِ گوشه‌ها و جای خالی، ورق می‌زند.
  function edgeTurn(event, dir) {
    if (Date.now() - lastSwipeAt < 450) return; // پس از کشیدن انگشت، کلیک ناخواسته نادیده گرفته شود
    const r = event.currentTarget.getBoundingClientRect();
    const outerBand = dir === 'next' ? event.clientX >= r.right - 35 : event.clientX <= r.left + 35;
    if (!outerBand && openWordUnderPoint(event.clientX, event.clientY)) return;
    if (dir === 'prev') rendition?.prev();
    else rendition?.next();
  }
  container.querySelector('#edge-prev').addEventListener('click', (e) => edgeTurn(e, 'prev'));
  container.querySelector('#edge-next').addEventListener('click', (e) => edgeTurn(e, 'next'));
  container.querySelector('#reader-toc').addEventListener('click', openToc);
  container.querySelector('#reader-find').addEventListener('click', openSearch);
  container.querySelector('#reader-settings').addEventListener('click', openReaderSettings);
  slider.addEventListener('input', () => {
    const pct = Number(slider.value) / 100;
    percentLabel.textContent = `${faDigits(Math.round(pct * 100))}٪`;
    updateSliderFill();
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
      if (popup) closeTranslatePopup();
      else if (!toolbar.hidden) hideToolbar();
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
    closeTranslatePopup();
    try { rendition?.destroy(); } catch { /* ignore */ }
    try { epub?.destroy(); } catch { /* ignore */ }
  };
}
