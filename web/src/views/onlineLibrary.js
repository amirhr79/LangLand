import { listBooks, getBookFile, addBook } from '../lib/db.js';
import { importEpubFile } from '../lib/epub.js';
import { estimateAndStoreDifficulty, cefrUserLabel } from '../lib/epubDifficulty.js';
import { navigate } from '../lib/store.js';
import { icon } from '../components/icons.js';
import { emptyState, escapeHtml, toast } from '../components/ui.js';
import { faDigits } from '../lib/text.js';
import { downloadCatalogEpub, fetchCatalog, getCatalogUrl } from '../lib/catalog.js';

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(date);
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${faDigits(Math.max(1, Math.round(bytes / 1024)))} کیلوبایت`;
  return `${faDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

function getCoverUrl(catalogUrl, path) {
  if (!path) return '';
  try {
    const base = new URL(catalogUrl);
    const resolved = new URL(path, base);
    if (resolved.origin !== base.origin) return '';
    return resolved.href;
  } catch {
    return '';
  }
}

export function renderOnlineLibrary(container, requestedBookId = '') {
  let disposed = false;
  let catalog = null;
  let catalogUrl = getCatalogUrl();
  let entries = [];
  let localBooks = [];
  let activeDetailBook = null;
  let loadController = null;
  const downloadControllers = new Map();

  container.innerHTML = `
    <div class="page online-library-page">
      <div class="page-head online-library-head">
        <div class="online-library-title">
          <div>
            <h1>فروشگاه کتاب</h1>
            <p class="muted">از فهرست عمومی کتاب بردار یا EPUB شخصی‌ات را به کتاب‌های من اضافه کن.</p>
          </div>
        </div>
        <div class="online-library-actions">
          <button class="btn btn-primary" id="online-add-book">${icon('plus', 17)} افزودن کتاب</button>
          <button class="btn btn-ghost" id="online-refresh">${icon('refresh', 17)} به‌روزرسانی</button>
        </div>
      </div>

      <div class="online-status" id="online-status" role="status" aria-live="polite" hidden></div>
      <div class="search-box online-search">${icon('search', 18)}<input id="online-search-input" type="search" placeholder="جستجو در عنوان، نویسنده یا موضوع…" aria-label="جستجو در کتابخانهٔ آنلاین" /></div>
      <div class="online-grid book-grid" id="online-book-grid"></div>
      <p class="online-footnote">فهرست عمومی به اینترنت نیاز دارد. کتابی که از دستگاهت وارد می‌کنی در «کتاب‌های من» ذخیره می‌شود و آفلاین در دسترس می‌ماند.</p>
    </div>`;

  const status = container.querySelector('#online-status');
  const grid = container.querySelector('#online-book-grid');
  const searchInput = container.querySelector('#online-search-input');
  const uploadInput = document.createElement('input');
  uploadInput.type = 'file';
  uploadInput.accept = '.epub,application/epub+zip';
  uploadInput.hidden = true;
  uploadInput.setAttribute('aria-label', 'انتخاب فایل کتاب EPUB');
  container.appendChild(uploadInput);
  container.querySelector('#online-add-book').addEventListener('click', () => uploadInput.click());
  uploadInput.addEventListener('change', async () => {
    const file = uploadInput.files?.[0];
    uploadInput.value = '';
    if (!file) return;
    const button = container.querySelector('#online-add-book');
    button.disabled = true;
    try {
      toast('در حال افزودن کتاب…');
      const localId = await importEpubFile(file, addBook);
      toast('کتاب به کتاب‌های من اضافه شد.');
      navigate(`#/reader/${localId}`);
    } catch (error) {
      toast(error.message || 'افزودن کتاب ناموفق بود.', 'error');
      button.disabled = false;
    }
  });
  const setStatus = (message, type = 'info') => {
    if (disposed) return;
    status.textContent = message;
    status.className = `online-status online-status-${type}`;
    status.hidden = !message;
  };

  function renderBookDetail(book) {
    activeDetailBook = book;
    const localBook = localBooks.find((item) => item.onlineSource?.catalogId === catalog?.catalogId && item.onlineSource?.bookId === book.id);
    const coverUrl = getCoverUrl(catalogUrl, book.cover);
    const cover = coverUrl
      ? `<img class="book-detail-cover" src="${escapeHtml(coverUrl)}" alt="جلد ${escapeHtml(book.title)}" />`
      : `<div class="book-detail-cover book-cover-fallback">${icon('book', 42)}</div>`;
    const level = book.cefrLevel
      ? `<span class="level-chip">${escapeHtml(book.cefrLevel)} · ${escapeHtml(cefrUserLabel(book.cefrLevel))}</span>`
      : '';
    const action = localBook
      ? `<button class="btn btn-primary" data-detail-open="${localBook.id}">${icon('book', 18)} ادامهٔ خواندن</button>`
      : `<button class="btn btn-primary" data-detail-download="${escapeHtml(book.id)}">${icon('download', 18)} افزودن به کتابخانه</button>`;
    container.innerHTML = `
      <div class="page online-library-page book-detail-page">
        <div class="book-detail-hero">${cover}<div class="book-detail-heading">
          <h2 dir="auto">${escapeHtml(book.title)}</h2><p dir="auto">${escapeHtml(book.authors.join('، '))}</p>
          <div class="online-book-badges">${level}<span class="meta-chip">${escapeHtml(book.language.toUpperCase())} · ${formatBytes(book.size)}</span></div>
        </div></div>
        <div class="book-detail-action">${action}</div>
        <nav class="book-detail-nav" role="tablist" aria-label="بخش‌های اطلاعات کتاب"><button type="button" id="detail-tab-intro" role="tab" aria-controls="detail-intro" aria-selected="true" class="active" data-detail-tab="detail-intro">معرفی</button><button type="button" id="detail-tab-specs" role="tab" aria-controls="detail-specs" aria-selected="false" data-detail-tab="detail-specs">مشخصات</button><button type="button" id="detail-tab-license" role="tab" aria-controls="detail-license" aria-selected="false" data-detail-tab="detail-license">مجوز و منبع</button></nav>
        <section class="book-detail-section" role="tabpanel" tabindex="0" aria-labelledby="detail-tab-intro" id="detail-intro"><h3>معرفی کتاب</h3><p>${escapeHtml(book.description || 'برای این کتاب توضیحی ثبت نشده است.')}</p>
          ${book.tags.length ? `<div class="book-detail-tags">${book.tags.map((tag) => `<span class="chip chip-muted">${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
        </section>
        <section class="book-detail-section" role="tabpanel" tabindex="0" aria-labelledby="detail-tab-specs" id="detail-specs" hidden><h3>مشخصات</h3><dl class="book-detail-facts">
          <div><dt>نویسنده</dt><dd dir="auto">${escapeHtml(book.authors.join('، '))}</dd></div><div><dt>زبان</dt><dd>${escapeHtml(book.language.toUpperCase())}</dd></div>
          <div><dt>حجم فایل</dt><dd>${formatBytes(book.size)}</dd></div>${book.cefrLevel ? `<div><dt>سطح تقریبی</dt><dd>${escapeHtml(book.cefrLevel)} · ${escapeHtml(cefrUserLabel(book.cefrLevel))}</dd></div>` : ''}
        </dl></section>
        <section class="book-detail-section" role="tabpanel" tabindex="0" aria-labelledby="detail-tab-license" id="detail-license" hidden><h3>مجوز و منبع</h3><p>${escapeHtml(book.license.attribution)}</p>
          <div class="online-book-meta"><a href="${escapeHtml(book.sourceUrl)}" target="_blank" rel="noopener noreferrer">صفحهٔ منبع کتاب</a><a href="${escapeHtml(book.license.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(book.license.name)}</a></div>
        </section>
      </div>`;
  }

  container.addEventListener('click', async (event) => {
      const sectionButton = event.target.closest('[data-detail-tab]');
      if (sectionButton) {
        container.querySelectorAll('[data-detail-tab]').forEach((tab) => {
          const active = tab === sectionButton;
          tab.classList.toggle('active', active);
          tab.setAttribute('aria-selected', String(active));
        });
        container.querySelectorAll('.book-detail-section').forEach((panel) => {
          panel.hidden = panel.id !== sectionButton.dataset.detailTab;
        });
        return;
      }
      const openButton = event.target.closest('[data-detail-open], [data-open-book]');
      if (openButton) {
        const id = Number(openButton.dataset.detailOpen || openButton.dataset.openBook);
        navigate(`#/reader/${id}`);
        return;
      }
      const downloadButton = event.target.closest('[data-detail-download]');
      const book = activeDetailBook;
      if (!downloadButton || !catalog || !book || downloadControllers.has(book.id)) return;
      const controller = new AbortController();
      downloadControllers.set(book.id, controller);
      downloadButton.disabled = true;
      downloadButton.textContent = 'در حال دریافت…';
      try {
        const localId = await downloadCatalogEpub(catalogUrl, book, catalog, { signal: controller.signal });
        const localFile = await getBookFile(localId);
        if (localFile?.epub) estimateAndStoreDifficulty(localId, localFile.epub).catch(() => {});
        if (disposed) return;
        localBooks = await listBooks();
        renderBookDetail(book);
        toast('کتاب به کتاب‌های این دستگاه اضافه شد؛ تخمین محدود در پس‌زمینه انجام می‌شود.');
      } catch (err) {
        if (!disposed && err?.name !== 'AbortError') toast(err.message || 'دریافت کتاب ناموفق بود.', 'error');
        if (!disposed) renderBookDetail(book);
      } finally {
        downloadControllers.delete(book.id);
      }
  });

  function renderCards() {
    if (disposed) return;
    const query = searchInput.value.trim().toLocaleLowerCase();
    const visible = entries.filter((book) => {
      const haystack = [book.title, ...book.authors, book.description, ...book.tags].join(' ').toLocaleLowerCase();
      return haystack.includes(query);
    });

    if (!visible.length) {
      grid.innerHTML = emptyState('book', entries.length ? 'کتابی پیدا نشد' : 'این مخزن هنوز کتابی ندارد', entries.length ? 'عبارت دیگری را جستجو کن.' : 'وقتی کتابی در مخزن ثبت شود، اینجا نمایش داده می‌شود.');
      return;
    }

    grid.innerHTML = visible.map((book) => {
      const coverUrl = getCoverUrl(catalogUrl, book.cover);
      const cover = coverUrl
        ? `<img class="book-cover online-book-cover" src="${escapeHtml(coverUrl)}" alt="جلد ${escapeHtml(book.title)}" loading="lazy" referrerpolicy="no-referrer" />`
        : `<div class="book-cover book-cover-fallback online-book-cover">${icon('book', 36)}</div>`;
      return `
        <article class="online-book-card" data-view-book="${escapeHtml(book.id)}" role="link" tabindex="0" aria-label="مشاهدهٔ ${escapeHtml(book.title)}، ${escapeHtml(book.authors.join('، '))}">
          <div class="online-book-media">${cover}</div>
          <div class="online-book-info">
            <h2 class="book-title" dir="auto">${escapeHtml(book.title)}</h2>
            <p class="book-author" dir="auto">${escapeHtml(book.authors.join('، '))}</p>
          </div>
        </article>`;
    }).join('');
  }

  async function loadCatalog() {
    loadController?.abort();
    loadController = new AbortController();
    catalogUrl = getCatalogUrl();
    catalog = null;
    entries = [];
    localBooks = [];
    grid.innerHTML = '';

    if (!catalogUrl) {
      setStatus('مخزن عمومی در این نسخهٔ برنامه هنوز پیکربندی نشده است.', 'info');
      grid.innerHTML = emptyState('library', 'مخزن آنلاین آماده نیست', 'پس از اتصال مخزن مشترک، کتاب‌ها برای همهٔ کاربران همین‌جا نمایش داده می‌شوند.');
      return;
    }

    try {
      setStatus('در حال دریافت فهرست کتاب‌ها…', 'loading');
      const result = await fetchCatalog(catalogUrl, { signal: loadController.signal });
      if (disposed) return;
      catalogUrl = result.url;
      catalog = result.catalog;
      entries = catalog.books;
      localBooks = await listBooks();
      if (disposed) return;
      const updated = formatDate(catalog.updatedAt);
      setStatus(`${catalog.name} · ${faDigits(entries.length)} کتاب · به‌روزرسانی: ${updated}`, 'success');
      if (requestedBookId) {
        const selectedBook = entries.find((item) => item.id === requestedBookId);
        if (selectedBook) renderBookDetail(selectedBook);
        else {
          setStatus('این کتاب در فهرست فروشگاه پیدا نشد.', 'error');
          renderCards();
        }
      } else renderCards();
    } catch (err) {
      if (disposed || err?.name === 'AbortError') return;
      setStatus(`${err.message || 'اتصال به مخزن ناموفق بود.'} بررسی کن که نشانی درست باشد و میزبان اجازهٔ درخواست مرورگر (CORS) بدهد.`, 'error');
      renderCards();
    }
  }

  container.querySelector('#online-refresh').addEventListener('click', () => loadCatalog());
  searchInput.addEventListener('input', renderCards);

  grid.addEventListener('click', async (event) => {
    const detailButton = event.target.closest('[data-view-book]');
    if (detailButton) {
      navigate(`#/online/${encodeURIComponent(detailButton.dataset.viewBook)}`);
      return;
    }
    const downloadButton = event.target.closest('[data-download-book]');
    if (!downloadButton || !catalog) return;
    const book = entries.find((item) => item.id === downloadButton.dataset.downloadBook);
    if (!book || downloadControllers.has(book.id)) return;

    const controller = new AbortController();
    downloadControllers.set(book.id, controller);
    downloadButton.disabled = true;
    downloadButton.textContent = 'در حال دریافت…';
    try {
      const localId = await downloadCatalogEpub(catalogUrl, book, catalog, { signal: controller.signal });
      const localFile = await getBookFile(localId);
      if (localFile?.epub) estimateAndStoreDifficulty(localId, localFile.epub).catch(() => {});
      if (disposed) return;
      localBooks = await listBooks();
      renderCards();
      toast('کتاب به کتابخانهٔ این دستگاه اضافه شد؛ تخمین محدود در پس‌زمینه انجام می‌شود.');
      grid.querySelector(`[data-open-book="${localId}"]`)?.focus();
    } catch (err) {
      if (!disposed && err?.name !== 'AbortError') toast(err.message || 'دریافت کتاب ناموفق بود.', 'error');
      if (!disposed) renderCards();
    } finally {
      downloadControllers.delete(book.id);
    }
  });

  grid.addEventListener('keydown', (event) => {
    const card = event.target.closest('[data-view-book]');
    if (!card || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    navigate(`#/online/${encodeURIComponent(card.dataset.viewBook)}`);
  });

  loadCatalog();
  return () => {
    disposed = true;
    uploadInput.remove();
    loadController?.abort();
    for (const controller of downloadControllers.values()) controller.abort();
    downloadControllers.clear();
  };
}
