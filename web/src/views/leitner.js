import { listWords, addWord, findWordForUser, listWordFolders, listWordFolderMemberships, wordFolderCounts, createWordFolder, renameWordFolder, deleteWordFolder, ensureGeneralWordFolder, loadSettings, setSetting, UNFILED_WORD_FOLDER_ID } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { dictionaryLookup } from '../lib/dictionary.js';
import { State } from '../lib/fsrs.js';
import { normalizeTerm, dueLabel, faDigits } from '../lib/text.js';
import { icon } from '../components/icons.js';
import { toast, openModal, escapeHtml, emptyState, confirmDialog } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';
import { chooseWordFolders } from '../lib/wordFolders.js';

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

export async function renderLeitner(container, initialFolder = '') {
  let filter = 'all';
  let search = '';
  let words = [];
  let limit = PAGE_SIZE;
  let loadGen = 0;
  let searchTimer = null;
  let folders = [];
  let memberships = [];
  let folderCounts = new Map();
  let folderScopes = new Map();
  let folderSearch = '';
  let folderLimit = 48;
  let folderViewMode = (await loadSettings()).leitnerFolderView;

  // پوستهٔ صفحه (از جمله کادر جستجو) فقط یک بار ساخته می‌شود تا با هر حرف
  // فوکوس و کیبورد گوشی از دست نرود؛ فقط آمار و فهرست به‌روز می‌شوند.
  container.innerHTML = `
    <div class="page leitner-page">
      <div class="page-head">
        <div><h1>لایتنر</h1><p class="muted">مرور هوشمند با الگوریتم FSRS</p></div>
        <button class="btn btn-ghost" id="add-manual">${icon('plus', 18)} افزودن دستی</button>
      </div>
    <div id="leitner-stats"></div>
      <div class="leitner-folders" id="leitner-folders" aria-label="پوشه‌های لایتنر"></div>
      <div class="search-box small">
        ${icon('search', 18)}
        <input id="word-search" type="search" placeholder="جستجو در واژه‌ها…" aria-label="جستجو در واژه‌ها" />
      </div>
      <div class="chips" role="group" aria-label="فیلتر واژه‌ها">${FILTERS.map((f) => `<button class="chip ${filter === f.id ? 'chip-active' : ''}" data-filter="${f.id}" aria-pressed="${filter === f.id}">${f.label}</button>`).join('')}</div>
      <div class="word-list" id="word-list"></div>
    </div>`;

  const statsEl = container.querySelector('#leitner-stats');
  const listEl = container.querySelector('#word-list');
  const foldersEl = container.querySelector('#leitner-folders');
  let folderFilter = initialFolder;

  function scopedWords() { return folderFilter ? (folderScopes.get(folderFilter) || []) : words; }

  function drawStats() {
    const stats = computeStats(scopedWords());
    statsEl.innerHTML = `
      <div class="stat-grid">
        <div class="stat stat-new"><b>${faDigits(stats.newCount)}</b><span>جدید</span></div>
        <div class="stat stat-learning"><b>${faDigits(stats.learningCount)}</b><span>یادگیری</span></div>
        <div class="stat stat-review"><b>${faDigits(stats.reviewCount)}</b><span>مرور</span></div>
        <div class="stat stat-learned"><b>${faDigits(stats.learnedCount)}</b><span>آموخته</span></div>
      </div>
      <div class="due-banner ${stats.dueCount ? 'due-active' : ''}">
        <div>${icon('cards', 24)}<div><b>${stats.dueCount ? `${faDigits(stats.dueCount)} کارت آمادهٔ مرور` : 'مروری برای الان نیست'}</b><p class="muted small">${stats.total ? `مجموع ${faDigits(stats.total)} واژه` : 'واژه‌ها را از کتاب یا دیکشنری اضافه کنید'}</p></div></div>
        <button class="btn btn-primary" id="start-review" ${stats.dueCount ? '' : 'disabled'}>${icon('play', 18)} ${folderFilter ? `مرور «${escapeHtml(folders.find((folder) => folder.id === folderFilter)?.name || 'بدون پوشه')}»` : 'مرور کلی'}</button>
      </div>`;
    statsEl.querySelector('#start-review').addEventListener('click', () => navigate(folderFilter ? `#/review/${encodeURIComponent(folderFilter)}` : '#/review'));
  }

  function drawList() {
    const q = search;
    const visible = scopedWords().filter((w) => matchesFilter(w, filter) &&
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

  function drawFolders() {
    const allItems = [...folders, { id: UNFILED_WORD_FOLDER_ID, name: 'بدون پوشه', type: 'virtual' }]
      .filter((folder) => (folderCounts.get(folder.id) || 0) > 0 || folder.type !== 'virtual')
      .filter((folder) => !folderSearch || folder.name.toLocaleLowerCase().includes(folderSearch) || folder.id === folderFilter);
    const shown = allItems.slice(0, folderLimit);
    foldersEl.innerHTML = `<div class="leitner-folder-heading"><div><b>پوشه‌ها</b><span class="muted small">واژه‌ها می‌توانند در چند پوشه باشند.</span></div><div class="leitner-folder-actions"><div class="folder-view-toggle" role="group" aria-label="نحوهٔ نمایش پوشه‌ها"><button type="button" data-folder-view="grid" aria-label="نمایش شبکه‌ای" title="نمایش شبکه‌ای" aria-pressed="${folderViewMode === 'grid'}">${icon('grid', 18)}</button><button type="button" data-folder-view="list" aria-label="نمایش ردیفی" title="نمایش ردیفی" aria-pressed="${folderViewMode === 'list'}">${icon('list', 18)}</button></div><button class="btn btn-ghost btn-small" id="new-folder">${icon('plus', 16)} پوشهٔ تازه</button></div></div>${folders.length > 12 ? `<div class="search-box small folder-search">${icon('search', 16)}<input type="search" id="folder-search" placeholder="جست‌وجوی پوشه‌ها" aria-label="جست‌وجوی پوشه‌ها" value="${escapeHtml(folderSearch)}" /></div>` : ''}<div class="leitner-folder-grid ${folderViewMode === 'list' ? 'is-list' : ''}"><button class="leitner-folder-card ${folderFilter ? '' : 'is-active'}" aria-pressed="${!folderFilter}" data-folder-filter=""><span class="folder-card-glyph">${icon('cards', 19)}</span><span class="folder-card-copy"><b>همهٔ واژه‌ها</b><span>${faDigits(words.length)} واژه</span></span><small class="folder-card-due">${faDigits(computeStats(words).dueCount)} آمادهٔ مرور</small></button>${shown.map((folder) => { const scope = folderScopes.get(folder.id) || []; const stats = computeStats(scope); return `<div class="leitner-folder-card-wrap"><button class="leitner-folder-card ${folderFilter === folder.id ? 'is-active' : ''}" aria-pressed="${folderFilter === folder.id}" data-folder-filter="${escapeHtml(folder.id)}"><span class="folder-card-glyph">${icon('folder', 19)}</span><span class="folder-card-copy"><b>${escapeHtml(folder.name)}</b><span>${faDigits(scope.length)} واژه</span></span><small class="folder-card-due">${faDigits(stats.dueCount)} آمادهٔ مرور</small></button>${folder.type === 'custom' ? `<button class="icon-btn folder-menu" data-manage-folder="${escapeHtml(folder.id)}" aria-label="مدیریت پوشهٔ ${escapeHtml(folder.name)}">${icon('more', 18)}</button>` : ''}</div>`; }).join('')}</div>${allItems.length > shown.length ? `<button type="button" class="btn btn-ghost btn-small folder-show-more" id="folder-show-more">نمایش پوشه‌های بیشتر (${faDigits(allItems.length - shown.length)})</button>` : ''}`;
    foldersEl.querySelectorAll('[data-folder-view]').forEach((button) => button.addEventListener('click', async () => {
      folderViewMode = button.dataset.folderView;
      await setSetting('leitnerFolderView', folderViewMode);
      drawFolders();
    }));
    foldersEl.querySelectorAll('[data-folder-filter]').forEach((button) => button.addEventListener('click', () => {
      folderFilter = button.dataset.folderFilter;
      const hash = folderFilter ? `#/leitner/${encodeURIComponent(folderFilter)}` : '#/leitner';
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
      foldersEl.querySelectorAll('[data-folder-filter]').forEach((item) => {
        const active = item.dataset.folderFilter === folderFilter;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      drawStats(); drawList();
    }));
    foldersEl.querySelector('#new-folder').addEventListener('click', () => manageFolder());
    foldersEl.querySelectorAll('[data-manage-folder]').forEach((button) => button.addEventListener('click', (event) => { event.stopPropagation(); const folder = folders.find((item) => item.id === button.dataset.manageFolder); if (folder) manageFolder(folder); }));
    foldersEl.querySelector('#folder-search')?.addEventListener('input', (event) => {
      const caret = event.target.selectionStart;
      folderSearch = event.target.value.trim().toLocaleLowerCase();
      folderLimit = 48;
      drawFolders();
      const nextInput = foldersEl.querySelector('#folder-search');
      nextInput?.focus({ preventScroll: true });
      if (caret != null) nextInput?.setSelectionRange(caret, caret);
    });
    foldersEl.querySelector('#folder-show-more')?.addEventListener('click', () => { folderLimit += 48; drawFolders(); });
  }

  async function reload() {
    const gen = ++loadGen;
    const fresh = await listWords();
    if (gen !== loadGen) return; // نتیجهٔ قدیمی‌تر روی نتیجهٔ جدیدتر ننشیند
    words = fresh;
    await ensureGeneralWordFolder();
    [folders, memberships, folderCounts] = await Promise.all([listWordFolders(), listWordFolderMemberships(), wordFolderCounts(fresh)]);
    const wordsById = new Map(words.map((word) => [Number(word.id), word]));
    const assigned = new Set();
    folderScopes = new Map();
    for (const item of memberships) {
      const word = wordsById.get(Number(item.wordId));
      if (!word) continue;
      assigned.add(Number(word.id));
      if (!folderScopes.has(item.folderId)) folderScopes.set(item.folderId, []);
      folderScopes.get(item.folderId).push(word);
    }
    folderScopes.set(UNFILED_WORD_FOLDER_ID, words.filter((word) => !assigned.has(Number(word.id))));
    if (folderFilter && folderFilter !== UNFILED_WORD_FOLDER_ID && !folders.some((folder) => folder.id === folderFilter)) folderFilter = '';
    drawFolders();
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

  function manageFolder(folder = null) {
    const body = document.createElement('div');
    body.className = 'form';
    body.innerHTML = `<label>نام پوشه<input id="folder-name" type="text" maxlength="80" value="${escapeHtml(folder?.name || '')}" autofocus /></label>`;
    openModal({
      title: folder ? 'ویرایش پوشه' : 'ساخت پوشه', body,
      actions: [
        ...(folder ? [{ label: 'حذف پوشه', variant: 'btn-danger', onClick: async (close) => { const ok = await confirmDialog(`پوشهٔ «${folder.name}» حذف شود؟ واژه‌ها و سابقهٔ مرورشان باقی می‌مانند.`, { danger: true }); if (!ok) return; await deleteWordFolder(folder.id); if (folderFilter === folder.id) { folderFilter = ''; navigate('#/leitner'); } close(); await reload(); } }] : []),
        { label: 'انصراف', variant: 'btn-ghost' },
        { label: folder ? 'ذخیره' : 'ساخت پوشه', variant: 'btn-primary', onClick: async (close) => { try { const name = body.querySelector('#folder-name').value; if (folder) await renameWordFolder(folder.id, name); else await createWordFolder(name); close(); await reload(); } catch (error) { toast(error.message, 'error'); } } },
      ],
    });
  }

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
        close();
        const folderIds = await chooseWordFolders();
        if (!folderIds) return;
        const now = Date.now();
        await addWord({
          bookId: 0, term, lookupKey: key, folderIds,
          meaning: meaningInput.value.trim(), sentence: '', cfi: null,
          createdAt: now, state: State.New, step: 0, stability: null, difficulty: null,
          due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
        });
        toast('واژه اضافه شد');
        onDone?.();
      } },
    ],
  });
  setTimeout(() => termInput.focus(), 50);
}
