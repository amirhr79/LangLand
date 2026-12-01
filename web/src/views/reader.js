import ePub from 'epubjs';
import { getBook, getBookFile, wordsForBook, addWord, findWord, deleteWord, updateBook, updateWord } from '../lib/db.js';
import { store, updateSetting, navigate } from '../lib/store.js';
import { dictionaryLookup } from '../lib/dictionary.js';
import { extractSentence, normalizeTerm, meaningLines, faDigits } from '../lib/text.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { openSheet, toast, escapeHtml, confirmDialog } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';

const THEMES = {
  light: { bg: '#FFFFFF', fg: '#1A1A1A' },
  sepia: { bg: '#FBF0D9', fg: '#3B2F2F' },
  dark: { bg: '#121212', fg: '#DDDDDD' },
};
const HIGHLIGHT = { fill: '#E91E63', 'fill-opacity': '0.35', 'mix-blend-mode': 'multiply' };

function mapFlow(flow) {
  return flow === 'scrolled' ? 'scrolled-doc' : 'paginated';
}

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
      <div class="reader-hint" id="reader-hint">${icon('sparkles', 16)} واژه یا عبارت را انتخاب کنید تا معنی فارسی نمایش داده شود</div>
    </div>`;

  const stage = container.querySelector('#epub-stage');
  const slider = container.querySelector('#reader-slider');
  const percentLabel = container.querySelector('#reader-percent');
  const chapterLabel = container.querySelector('#reader-chapter');
  const hint = container.querySelector('#reader-hint');
  setTimeout(() => hint.classList.add('hide'), 6000);

  function applyTheme() {
    if (!rendition) return;
    const t = THEMES[store.settings.readerTheme] || THEMES.sepia;
    stage.style.background = t.bg;
    rendition.themes.register('ll', {
      body: { 'font-family': 'Georgia, "Times New Roman", serif !important', 'line-height': '1.7 !important', background: `${t.bg} !important`, color: `${t.fg} !important` },
      p: { margin: '0 0 0.9em !important' },
      a: { color: 'inherit !important' },
    });
    rendition.themes.select('ll');
    rendition.themes.fontSize(`${store.settings.readerFontSize}px`);
  }

  function highlightWord(word) {
    if (!word.cfi || !rendition) return;
    try {
      rendition.annotations.remove(word.cfi, 'highlight');
      rendition.annotations.highlight(word.cfi, { wordId: word.id }, () => openSavedWord(word.id), 'll-saved', HIGHLIGHT);
    } catch { /* ignore */ }
  }

  function applyHighlights() {
    for (const w of words) highlightWord(w);
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      updateBook(bookId, { lastCfi: currentCfi, progress: currentProgress, lastReadAt: Date.now() });
    }, 600);
  }

  function openSelectionSheet({ text, cfi, sentence }) {
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    body.innerHTML = `<div class="loading">${icon('search', 18)} در حال جستجو…</div>`;
    const sheet = openSheet({ title: text.length > 40 ? text.slice(0, 40) + '…' : text, body, className: 'dict-sheet-panel' });
    activeSheet = sheet;

    dictionaryLookup(text).then(async (lookup) => {
      const key = normalizeTerm(text);
      const existing = await findWord(bookId, key);
      const meaning = lookup.entries.map((e) => e.meaning).join('، ');
      body.innerHTML = `
        <div class="dict-sheet-term" dir="ltr">${escapeHtml(text)}</div>
        ${lookup.entries.length ? `<ul class="meaning-list">${lookup.entries.map((e) => meaningLines(e.meaning).map((m) => `<li>${escapeHtml(m)}</li>`).join('')).join('')}</ul>` : `<div class="notice notice-warn">${icon('info', 18)}<span>معنی پیدا نشد.</span></div>`}
        ${lookup.notFound.length ? `<div class="chips not-found">${lookup.notFound.map((w) => `<span class="chip chip-muted" dir="ltr">${escapeHtml(w)}</span>`).join('')}</div>` : ''}
        ${sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(sentence)}</blockquote>` : ''}
        <div class="btn-row dict-sheet-actions">
          <button class="icon-btn" id="sheet-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
          ${existing
            ? `<button class="btn btn-danger" id="sheet-remove">${icon('trash', 18)} حذف از لایتنر</button>`
            : `<button class="btn btn-primary" id="sheet-save" ${lookup.entries.length ? '' : 'disabled'}>${icon('plus', 18)} افزودن به لایتنر</button>`}
        </div>`;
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
        highlightWord(word);
        toast('به لایتنر اضافه شد');
        sheet.close();
      });
      body.querySelector('#sheet-remove')?.addEventListener('click', async () => {
        await deleteWord(existing.id);
        words = words.filter((w) => w.id !== existing.id);
        try { rendition.annotations.remove(existing.cfi, 'highlight'); } catch { /* ignore */ }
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
    activeSheet?.close();
    const body = document.createElement('div');
    body.className = 'dict-sheet';
    body.innerHTML = `
      <div class="dict-sheet-term" dir="ltr">${escapeHtml(word.term)}</div>
      <ul class="meaning-list">${meaningLines(word.meaning).map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>
      ${word.sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(word.sentence)}</blockquote>` : ''}
      <div class="btn-row dict-sheet-actions">
        <button class="icon-btn" id="saved-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
        <button class="btn btn-ghost" id="saved-edit">${icon('edit', 18)} ویرایش</button>
        <button class="btn btn-danger" id="saved-delete">${icon('trash', 18)} حذف</button>
      </div>`;
    const sheet = openSheet({ title: 'واژهٔ ذخیره‌شده', body });
    activeSheet = sheet;
    body.querySelector('#saved-speak').addEventListener('click', () => speak(word.term));
    body.querySelector('#saved-edit').addEventListener('click', () => {
      sheet.close();
      openWordDetail(word.id, { onChange: async () => { words = await wordsForBook(bookId); applyHighlights(); } });
    });
    body.querySelector('#saved-delete').addEventListener('click', async () => {
      const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
      if (ok) {
        await deleteWord(word.id);
        words = words.filter((w) => w.id !== word.id);
        try { rendition.annotations.remove(word.cfi, 'highlight'); } catch { /* ignore */ }
        toast('واژه حذف شد');
        sheet.close();
      }
    });
  }

  function openToc() {
    const toc = epub?.navigation?.toc || [];
    const body = document.createElement('div');
    body.className = 'toc-list';
    const renderItems = (items, depth = 0) => items.map((item) => `
      <button class="toc-item" data-href="${escapeHtml(item.href)}" style="padding-inline-start:${12 + depth * 16}px">${escapeHtml(item.label?.trim() || item.href)}</button>
      ${item.subitems?.length ? renderItems(item.subitems, depth + 1) : ''}`).join('');
    body.innerHTML = toc.length ? renderItems(toc) : '<p class="muted">فهرستی یافت نشد.</p>';
    const sheet = openSheet({ title: 'فهرست فصل‌ها', body });
    activeSheet = sheet;
    body.querySelectorAll('[data-href]').forEach((btn) => btn.addEventListener('click', () => {
      rendition.display(btn.dataset.href);
      sheet.close();
    }));
  }

  function openSearch() {
    const body = document.createElement('div');
    body.className = 'search-sheet';
    body.innerHTML = `
      <div class="search-box">${icon('search', 18)}<input id="book-search-input" type="search" placeholder="جستجو در کتاب…" dir="ltr" /></div>
      <div id="book-search-results"></div>`;
    const sheet = openSheet({ title: 'جستجو در کتاب', body });
    activeSheet = sheet;
    const input = body.querySelector('#book-search-input');
    const results = body.querySelector('#book-search-results');
    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (q.length < 2) { results.innerHTML = ''; return; }
        results.innerHTML = '<div class="loading">در حال جستجو…</div>';
        const found = [];
        try {
          for (const item of epub.spine.spineItems) {
            await item.load(epub.load.bind(epub));
            const matches = item.find(q);
            for (const m of matches) found.push({ cfi: m.cfi, excerpt: m.excerpt });
            item.unload();
            if (found.length >= 60) break;
          }
        } catch { /* ignore */ }
        results.innerHTML = found.length ? found.map((r) => `<button class="search-result" data-cfi="${escapeHtml(r.cfi)}"><span dir="ltr">${escapeHtml(r.excerpt)}</span></button>`).join('') : '<p class="muted">نتیجه‌ای یافت نشد.</p>';
        results.querySelectorAll('[data-cfi]').forEach((btn) => btn.addEventListener('click', () => { rendition.display(btn.dataset.cfi); sheet.close(); }));
      }, 400);
    });
    setTimeout(() => input.focus(), 50);
  }

  function openReaderSettings() {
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
    const sheet = openSheet({ title: 'تنظیمات کتاب‌خوان', body });
    activeSheet = sheet;
    body.querySelector('#rs-font').addEventListener('input', (e) => {
      body.querySelector('#rs-font-val').textContent = faDigits(e.target.value);
      rendition.themes.fontSize(`${e.target.value}px`);
    });
    body.querySelector('#rs-font').addEventListener('change', (e) => updateSetting('readerFontSize', Number(e.target.value)));
    body.querySelectorAll('[data-theme]').forEach((btn) => btn.addEventListener('click', () => {
      updateSetting('readerTheme', btn.dataset.theme);
      body.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('active', b === btn));
      applyTheme();
    }));
    body.querySelectorAll('[data-flow]').forEach((btn) => btn.addEventListener('click', () => {
      updateSetting('readerFlow', btn.dataset.flow);
      body.querySelectorAll('[data-flow]').forEach((b) => b.classList.toggle('chip-active', b === btn));
      rendition.flow(mapFlow(btn.dataset.flow));
    }));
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
      if (!text) return;
      const doc = contents?.document;
      const paras = doc?.querySelectorAll?.('p');
      const pageText = paras?.length
        ? Array.from(paras).map((p) => p.innerText).join(' ')
        : (doc?.body?.innerText || '');
      const sentence = extractSentence(pageText, text);
      hint.classList.add('hide');
      openSelectionSheet({ text, cfi: cfiRange, sentence });
    });
    rendition.on('markClicked', (cfiRange) => {
      const word = words.find((w) => w.cfi === cfiRange);
      if (word) openSavedWord(word.id);
    });
    rendition.on('relocated', (location) => {
      currentCfi = location?.start?.cfi || currentCfi;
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
      applyHighlights();
    });
    rendition.on('rendered', () => applyHighlights());

    await rendition.display(book.lastCfi || undefined);
    applyHighlights();

    if (!book.locations) {
      epub.locations.generate(1024).then(() => {
        updateBook(bookId, { locations: epub.locations.save() });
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
      if (cfi) rendition.display(cfi);
    }
  });

  function onKey(e) {
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') rendition?.next();
    else if (e.key === 'ArrowLeft') rendition?.prev();
    else if (e.key === 'Escape' && !activeSheet) navigate('#/library');
  }
  document.addEventListener('keydown', onKey);

  return () => {
    clearTimeout(saveTimer);
    document.removeEventListener('keydown', onKey);
    resizeObserver?.disconnect();
    activeSheet?.close();
    try { rendition?.destroy(); } catch { /* ignore */ }
    try { epub?.destroy(); } catch { /* ignore */ }
    if (currentCfi) updateBook(bookId, { lastCfi: currentCfi, progress: currentProgress, lastReadAt: Date.now() });
  };
}
