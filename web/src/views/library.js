import { listBooks, getBookFile, deleteBook, addBook, listWords, listReviews } from '../lib/db.js';
import { importEpubFile } from '../lib/epub.js';
import { importSampleBook } from '../lib/sample.js';
import { store, navigate } from '../lib/store.js';
import { computeProgress } from '../lib/progress.js';
import { icon } from '../components/icons.js';
import { toast, confirmDialog, escapeHtml, emptyState } from '../components/ui.js';
import { renderQuickStart } from '../components/quickStart.js';
import { faDigits } from '../lib/text.js';

function progressHtml(p) {
  return `
    <section class="progress-card" aria-label="پیشرفت">
      <div class="progress-stats">
        <div class="progress-stat"><b>${faDigits(p.learnedCount)}</b><span>واژهٔ آموخته 🏆</span></div>
        <div class="progress-stat"><b>${faDigits(p.reviewsToday)}</b><span>مرورهای امروز 🔁</span></div>
        <div class="progress-stat"><b>${faDigits(p.readingPercent)}٪</b><span>میزان مطالعه 📖</span></div>
      </div>
      <div class="next-step">
        ${icon('play', 20)}
        <div class="next-step-text"><b>قدم بعدی شما</b><p class="muted small">${escapeHtml(p.nextStep.text)}</p></div>
        <button class="btn btn-primary btn-small" id="next-step-btn">${escapeHtml(p.nextStep.actionLabel)}</button>
      </div>
    </section>`;
}

export async function renderLibrary(container) {
  const coverUrls = [];
  let disposed = false;

  async function draw() {
    const books = await listBooks();
    if (disposed) return;
    const words = await listWords();
    const reviews = await listReviews();
    const progress = computeProgress({ words, reviews, books });
    const cards = await Promise.all(books.map(async (book) => {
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
          </div>
          <button class="icon-btn book-delete" data-delete="${book.id}" aria-label="حذف کتاب">${icon('trash', 18)}</button>
        </article>`;
    }));

    container.innerHTML = `
      <div class="page library-page">
        <div class="page-head">
          <div>
            <h1>کتابخانه</h1>
            <p class="muted">کتاب انگلیسی وارد کنید و با انتخاب واژه‌ها، فارسی یاد بگیرید.</p>
          </div>
          <div class="library-actions">
            <button class="btn btn-ghost" id="online-library-btn">${icon('download', 18)} کتابخانهٔ آنلاین</button>
            <button class="btn btn-primary" id="import-btn">${icon('plus', 18)} افزودن کتاب</button>
          </div>
        </div>
        <div id="quick-start"></div>
        ${progressHtml(progress)}
        <div class="drop-zone" id="drop-zone">
          ${icon('upload', 28)}
          <p>فایل EPUB را اینجا رها کنید، یا <button class="link-btn" id="sample-btn">کتاب نمونه را اضافه کنید</button></p>
        </div>
        <input type="file" id="file-input" accept=".epub,application/epub+zip" hidden />
        ${books.length ? `<div class="book-grid">${cards.join('')}</div>` : emptyState('library', 'هنوز کتابی ندارید', 'یک فایل EPUB وارد کنید یا کتاب نمونه را اضافه کنید.')}
      </div>`;

    const fileInput = container.querySelector('#file-input');
    container.querySelector('#online-library-btn').addEventListener('click', () => navigate('#/online'));
    container.querySelector('#import-btn').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      if (fileInput.files?.[0]) handleImport(fileInput.files[0]);
      fileInput.value = '';
    });
    container.querySelector('#sample-btn').addEventListener('click', async () => {
      try {
        const id = await importSampleBook();
        toast('کتاب اضافه شد');
        await draw();
        navigate(`#/reader/${id}`);
      } catch (err) {
        toast(err.message || 'خطا در افزودن کتاب نمونه', 'error');
      }
    });
    const quickStartHost = container.querySelector('#quick-start');
    if (quickStartHost && !store.settings.tourDone) {
      renderQuickStart(quickStartHost, { books, words, draw });
    }
    container.querySelector('#next-step-btn')?.addEventListener('click', () => {
      const step = progress.nextStep;
      // روی صفحهٔ کتابخانه، «ادامهٔ مطالعه» مستقیم کتاب آخر را باز می‌کند.
      const target = step.action === '#/library' && books[0] ? `#/reader/${books[0].id}` : step.action;
      navigate(target);
    });
    const dropZone = container.querySelector('#drop-zone');
    ['dragover', 'dragenter'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('drag'); }));
    dropZone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleImport(file);
    });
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

  async function handleImport(file) {
    try {
      toast('در حال وارد کردن کتاب…');
      const id = await importEpubFile(file, addBook);
      toast('کتاب اضافه شد');
      await draw();
      navigate(`#/reader/${id}`);
    } catch (err) {
      toast(err.message || 'خطا در وارد کردن کتاب', 'error');
    }
  }

  await draw();
  return () => {
    disposed = true;
    coverUrls.forEach((url) => URL.revokeObjectURL(url));
  };
}
