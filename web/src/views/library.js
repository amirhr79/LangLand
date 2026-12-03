import { listBooks, getBookFile, deleteBook, addBook, listWords, listReviews } from '../lib/db.js';
import { importEpubFile } from '../lib/epub.js';
import { importSampleBook } from '../lib/sample.js';
import { store, navigate } from '../lib/store.js';
import { computeProgress } from '../lib/progress.js';
import { icon } from '../components/icons.js';
import { toast, confirmDialog, escapeHtml } from '../components/ui.js';
import { renderQuickStart } from '../components/quickStart.js';
import { faDigits } from '../lib/text.js';

function progressHtml(p) {
  return `
    <section class="progress-card" aria-label="پیشرفت">
      <div class="progress-stats">
        <div class="progress-stat"><b>${faDigits(p.learnedCount)}</b><span>واژهٔ آموخته</span></div>
        <div class="progress-stat"><b>${faDigits(p.reviewsToday)}</b><span>مرورهای امروز</span></div>
        <div class="progress-stat"><b>${faDigits(p.readingPercent)}٪</b><span>میزان مطالعه</span></div>
      </div>
    </section>`;
}

function continueHtml(book, coverUrl) {
  const pct = Math.round((book.progress || 0) * 100);
  const started = !!book.lastReadAt;
  const where = book.lastChapter
    ? escapeHtml(book.lastChapter)
    : started ? 'آخرین صفحهٔ خوانده‌شده' : 'هنوز شروع نکرده‌اید';
  return `
    <section class="continue-card" aria-label="ادامهٔ مطالعه">
      ${coverUrl
        ? `<img class="continue-cover" src="${coverUrl}" alt="" />`
        : `<div class="continue-cover book-cover-fallback">${icon('book', 28)}</div>`}
      <div class="continue-body">
        <span class="continue-label">${icon('book', 14)} ${started ? 'ادامهٔ مطالعه' : 'مطالعه را شروع کنید'}</span>
        <h2 class="continue-title" dir="auto">${escapeHtml(book.title)}</h2>
        <p class="muted small">${where}</p>
        <div class="book-progress"><div class="book-progress-bar" style="width:${pct}%"></div></div>
        <span class="book-progress-label">${faDigits(pct)}٪ خوانده شده</span>
      </div>
      <button class="btn btn-primary" id="continue-btn">${icon('play', 18)} ${started ? 'ادامه' : 'شروع'}</button>
    </section>`;
}

function reviewDueHtml(dueCount) {
  return `
    <section class="review-due-card" aria-label="مرور امروز">
      <div class="review-due-text">
        <b>${faDigits(dueCount)} واژه برای مرور</b>
        <p class="muted small">موعد مرورشان رسیده است.</p>
      </div>
      <button class="btn btn-primary btn-small" id="review-due-btn">${icon('cards', 16)} شروع مرور</button>
    </section>`;
}

const BOOK_FILTERS = [
  { id: 'all', label: 'همه' },
  { id: 'reading', label: 'در حال خواندن' },
  { id: 'finished', label: 'تمام‌شده' },
];

function matchesBookFilter(book, filter) {
  const pct = book.progress || 0;
  if (filter === 'reading') return pct > 0 && pct < 0.99;
  if (filter === 'finished') return pct >= 0.99;
  return true;
}

export async function renderLibrary(container) {
  const coverUrls = [];
  let disposed = false;
  let bookFilter = 'all';

  async function draw() {
    const books = await listBooks();
    if (disposed) return;
    const words = await listWords();
    const reviews = await listReviews();
    const progress = computeProgress({ words, reviews, books });
    const visible = books.filter((b) => matchesBookFilter(b, bookFilter));

    const cards = await Promise.all(visible.map(async (book) => {
      const file = await getBookFile(book.id);
      let cover = '';
      if (file?.cover) {
        const url = URL.createObjectURL(file.cover);
        coverUrls.push(url);
        cover = `<img class="book-cover" src="${url}" alt="" loading="lazy" />`;
      } else {
        cover = `<div class="book-cover book-cover-fallback">${icon('book', 36)}</div>`;
      }
      const pct = Math.round((book.progress || 0) * 100);
      return `
        <article class="book-card" data-id="${book.id}" tabindex="0" role="button" aria-label="${escapeHtml(book.title)}">
          ${cover}
          <div class="book-info">
            <h3 class="book-title" dir="auto">${escapeHtml(book.title)}</h3>
            <p class="book-author" dir="auto">${escapeHtml(book.author || 'نویسنده نامشخص')}</p>
            <div class="book-progress"><div class="book-progress-bar" style="width:${pct}%"></div></div>
            <span class="book-progress-label">${faDigits(pct)}٪ خوانده شده</span>
            <div class="book-actions">
              <button class="icon-btn book-delete-btn" data-delete="${book.id}" aria-label="حذف کتاب «${escapeHtml(book.title)}»">${icon('trash', 17)}</button>
            </div>
          </div>
        </article>`;
    }));

    // کارت ادامهٔ مطالعه از کتاب اخیر (مرتب‌شده بر اساس آخرین مطالعه) ساخته می‌شود.
    let continueCover = '';
    if (books[0]) {
      const file = await getBookFile(books[0].id);
      if (file?.cover && !disposed) {
        continueCover = URL.createObjectURL(file.cover);
        coverUrls.push(continueCover);
      }
    }

    const showHero = books.length === 0;
    const showFilters = books.length >= 4;

    container.innerHTML = `
      <div class="page library-page">
        <div class="page-head">
          <div>
            <h1>کتابخانه</h1>
            <p class="muted">کتاب انگلیسی وارد کنید و با انتخاب واژه‌ها، فارسی یاد بگیرید.</p>
          </div>
          ${showHero ? '' : `
          <div class="library-actions">
            <button class="btn btn-primary" id="import-btn">${icon('plus', 18)} افزودن کتاب</button>
            <button class="btn btn-ghost" id="online-library-btn">${icon('download', 18)} کتابخانهٔ آنلاین</button>
          </div>`}
        </div>

        ${showHero ? `
        <section class="empty-hero" aria-label="شروع">
          <h2>کتابتان را اضافه کنید</h2>
          <p class="muted">یک فایل EPUB وارد کنید؛ کتاب روی همین دستگاه می‌ماند و برای مطالعهٔ آفلاین آماده می‌شود.</p>
          <button class="btn btn-primary btn-large" id="import-btn">${icon('plus', 18)} افزودن کتاب EPUB</button>
          <div class="empty-hero-links">
            <button class="link-btn" id="sample-btn">افزودن کتاب نمونه</button>
            <span class="empty-hero-sep" aria-hidden="true"></span>
            <button class="link-btn" id="online-library-btn">کتابخانهٔ آنلاین</button>
          </div>
        </section>` : `
        <div class="home-row">
          ${continueHtml(books[0], continueCover)}
          ${progress.dueCount > 0 ? reviewDueHtml(progress.dueCount) : ''}
        </div>
        ${progressHtml(progress)}
        <div class="drop-zone" id="drop-zone">
          ${icon('upload', 28)}
          <p>فایل EPUB را اینجا رها کنید، یا <button class="link-btn" id="sample-btn">کتاب نمونه را اضافه کنید</button></p>
        </div>`}

        <div class="notice notice-warn import-error" id="import-error" hidden></div>

        <div id="quick-start"></div>

        ${showFilters ? `
        <div class="chips" id="book-filters" role="group" aria-label="فیلتر کتاب‌ها">
          ${BOOK_FILTERS.map((f) => `<button class="chip ${bookFilter === f.id ? 'chip-active' : ''}" data-book-filter="${f.id}" aria-pressed="${bookFilter === f.id}">${f.label}</button>`).join('')}
        </div>` : ''}

        ${visible.length
          ? `<div class="book-grid">${cards.join('')}</div>`
          : (books.length ? `<p class="muted empty-filter">کتابی با این فیلتر نیست.</p>` : '')}
      </div>`;

    container.querySelector('#import-btn')?.addEventListener('click', () => fileInput.click());
    container.querySelector('#online-library-btn')?.addEventListener('click', () => navigate('#/online'));
    container.querySelector('#sample-btn')?.addEventListener('click', async () => {
      const btn = container.querySelector('#sample-btn');
      try {
        const id = await importSampleBook();
        toast('کتاب اضافه شد');
        await draw();
        navigate(`#/reader/${id}`);
      } catch (err) {
        showImportError(err.message || 'خطا در افزودن کتاب نمونه');
        btn.disabled = false;
      }
    });
    container.querySelector('#continue-btn')?.addEventListener('click', () => {
      if (books[0]) navigate(`#/reader/${books[0].id}`);
    });
    container.querySelector('#review-due-btn')?.addEventListener('click', () => navigate('#/review'));

    const quickStartHost = container.querySelector('#quick-start');
    if (quickStartHost && !store.settings.tourDone) {
      renderQuickStart(quickStartHost, { books, words, draw });
    }

    container.querySelectorAll('[data-book-filter]').forEach((btn) => {
      btn.addEventListener('click', () => { bookFilter = btn.dataset.bookFilter; draw(); });
    });

    const dropZone = container.querySelector('#drop-zone');
    if (dropZone) {
      ['dragover', 'dragenter'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('drag'); }));
      ['dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('drag'); }));
      dropZone.addEventListener('drop', (e) => {
        const file = e.dataTransfer?.files?.[0];
        if (file) handleImport(file);
      });
    }

    container.querySelectorAll('.book-card').forEach((card) => {
      const open = () => navigate(`#/reader/${card.dataset.id}`);
      card.addEventListener('click', (e) => { if (!e.target.closest('[data-delete]')) open(); });
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    });
    container.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.delete);
        const book = books.find((b) => b.id === id);
        const ok = await confirmDialog(`کتاب «${book?.title}» حذف شود؟ واژه‌های لایتنر حفظ می‌شوند.`, { danger: true });
        if (ok) { await deleteBook(id); toast('کتاب حذف شد'); draw(); }
      });
    });
  }

  // خطاهای EPUB کنار همان محل ورود نشان داده می‌شوند.
  function showImportError(message) {
    const el = container.querySelector('#import-error');
    if (!el) return;
    el.hidden = false;
    el.innerHTML = `${icon('info', 18)}<span>${escapeHtml(message)}</span>`;
  }

  async function handleImport(file) {
    try {
      toast('در حال وارد کردن کتاب…');
      const id = await importEpubFile(file, addBook);
      toast('کتاب اضافه شد');
      await draw();
      navigate(`#/reader/${id}`);
    } catch (err) {
      showImportError(err.message || 'این فایل EPUB معتبر نیست.');
      toast(err.message || 'خطا در وارد کردن کتاب', 'error');
    }
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.epub,application/epub+zip';
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    if (fileInput.files?.[0]) handleImport(fileInput.files[0]);
    fileInput.value = '';
  });
  container.appendChild(fileInput);

  await draw();
  return () => {
    disposed = true;
    fileInput.remove();
    coverUrls.forEach((url) => URL.revokeObjectURL(url));
  };
}
