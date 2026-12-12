import { listBooks, getBookFile, deleteBook, addBook, listWords, listReviews, updateBook } from '../lib/db.js';
import { importEpubFile } from '../lib/epub.js';
import { importSampleBook } from '../lib/sample.js';
import { estimateAndStoreDifficulty, isCefrAnalysisCurrent, compareCefrLevel, CEFR_LEVELS, cefrFriendlyLabel, cefrUserLabel } from '../lib/epubDifficulty.js';
import { store, navigate } from '../lib/store.js';
import { computeProgress } from '../lib/progress.js';
import { icon } from '../components/icons.js';
import { toast, confirmDialog, escapeHtml, openModal } from '../components/ui.js';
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
      ${store.settings.dailyReviewGoal > 0 ? (() => {
        const goal = store.settings.dailyReviewGoal;
        const pct = Math.min(100, Math.round((p.reviewsToday / goal) * 100));
        const done = p.reviewsToday >= goal;
        return `<div class="daily-goal" role="group" aria-label="پیشرفت هدف مرور روزانه">
          <div class="daily-goal-copy"><b>${done ? 'هدف امروزت انجام شد؛ آفرین!' : 'هدف روزانهٔ مرور'}</b><span>${faDigits(p.reviewsToday)} از ${faDigits(goal)} کارت</span></div>
          <div class="daily-goal-track" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(goal, p.reviewsToday)}" aria-label="پیشرفت مرور امروز"><span style="width:${pct}%"></span></div>
        </div>`;
      })() : ''}
    </section>`;
}

function continueHtml(book, coverUrl) {
  const pct = Math.round((book.progress || 0) * 100);
  const chapter = book.lastChapter?.trim() || 'ادامهٔ آخرین بخش';
  return `
    <section class="continue-card" aria-label="ادامهٔ مطالعهٔ ${escapeHtml(book.title)}">
      ${coverUrl
        ? `<img class="continue-cover" src="${coverUrl}" alt="" />`
        : `<div class="continue-cover book-cover-fallback">${icon('book', 28)}</div>`}
      <div class="continue-body">
        <div class="continue-book-copy"><b dir="auto">${escapeHtml(book.title)}</b><span dir="auto">${escapeHtml(chapter)}</span></div>
        <div class="continue-progress-row"><div class="book-progress"><div class="book-progress-bar" style="width:${pct}%"></div></div><span class="book-progress-label">${faDigits(pct)}٪</span></div>
      </div>
      <button class="icon-btn continue-btn" id="continue-btn" aria-label="ادامهٔ مطالعهٔ ${escapeHtml(book.title)}" title="ادامهٔ مطالعه">${icon('play', 19)}</button>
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

const inFlightEstimates = new Map();
const cefrChoiceModes = ['auto', 'manual', 'hidden'];
const cefrChoiceLabels = { auto: 'نمایش تخمین خودکار', manual: 'نمایش سطحی که خودم انتخاب می‌کنم', hidden: 'سطح نمایش داده نشود' };
const CEFR_LABEL_EXPLANATION = 'برچسب‌های خیلی ساده/ساده/متوسط/نسبتاً سخت/سخت/خیلی سخت نمایش ساده‌شدهٔ همان معیار A1 تا C2 هستند: خیلی ساده=A1، ساده=A2، متوسط=B1، نسبتاً سخت=B2، سخت=C1، خیلی سخت=C2.';

function percent(value) { return faDigits(Math.round((Number(value) || 0) * 100)); }
function cefrOptionList(selected = '') {
  return CEFR_LEVELS.map((level) => `<option value="${level.code}" ${level.code === selected ? 'selected' : ''}>${level.code} — ${escapeHtml(level.userLabel)}</option>`).join('');
}

export async function renderLibrary(container) {
  const coverUrls = [];
  let disposed = false;
  let bookFilter = 'all';
  function estimateInBackground(id, blob) {
    if (!blob) return;
    if (inFlightEstimates.has(id)) {
      inFlightEstimates.get(id).then(() => { if (!disposed) draw(); });
      return;
    }
    const job = updateBook(id, { cefrEstimateStatus: 'pending' })
      .then(() => estimateAndStoreDifficulty(id, blob))
      .catch(() => null)
      .finally(() => inFlightEstimates.delete(id));
    inFlightEstimates.set(id, job);
    job.then(() => { if (!disposed) draw(); });
  }

  async function draw() {
    const books = await listBooks();
    if (disposed) return;
    // One-time analysis for legacy/newly imported EPUBs only; a saved version prevents rescanning on later opens.
    books.forEach((book) => {
      if (!isCefrAnalysisCurrent(book) && !inFlightEstimates.has(book.id)) {
        getBookFile(book.id).then((file) => estimateInBackground(book.id, file?.epub)).catch(() => {});
      }
    });
    const words = await listWords();
    const reviews = await listReviews();
    const progress = computeProgress({ words, reviews, books });
    const visible = books.filter((b) => matchesBookFilter(b, bookFilter));
    const wordsByBook = new Map();
    for (const word of words) {
      const sourceBookIds = new Set([word.bookId, ...(word.contexts || []).map((context) => context.bookId)].filter(Boolean));
      for (const sourceBookId of sourceBookIds) {
        const list = wordsByBook.get(sourceBookId) || [];
        list.push(word);
        wordsByBook.set(sourceBookId, list);
      }
    }

    const cards = await Promise.all(visible.map(async (book) => {
      const bookWords = wordsByBook.get(book.id) || [];
      const reviewedBookWords = bookWords.filter((word) => (word.reps || 0) > 0).length;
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
      const choice = cefrChoiceModes.includes(book.cefrLevelChoice) ? book.cefrLevelChoice : 'auto';
      const manualLevel = CEFR_LEVELS.some((level) => level.code === book.manualCefrLevel) ? book.manualCefrLevel : null;
      const estimate = book.readingLevelEstimate;
      const recommendation = estimate?.recommendation;
      const friendly = cefrFriendlyLabel(recommendation);
      const automaticBadge = friendly || 'سطح کتاب';
      const compare = recommendation && choice === 'auto' ? compareCefrLevel(recommendation, store.settings.targetCefrLevel) : null;
      const levelMarkup = choice === 'hidden' ? '' : choice === 'manual'
        ? (manualLevel ? `<button type="button" class="difficulty-badge difficulty-manual" data-level-details="${book.id}" aria-label="سطح انتخابی شما ${cefrUserLabel(manualLevel)} (${manualLevel})؛ نمایش جزئیات تخمین">${cefrUserLabel(manualLevel)} (${manualLevel})</button>` : '<span class="book-difficulty muted">سطح انتخاب نشده</span>')
        : recommendation ? `<button type="button" class="difficulty-badge difficulty-estimate" data-level-details="${book.id}" aria-label="جزئیات ${escapeHtml(automaticBadge)} برای خواندن">${escapeHtml(automaticBadge)}</button>`
          : book.cefrEstimateStatus === 'insufficient' ? '<span class="book-difficulty muted">سطح نامشخص</span>'
            : book.cefrEstimateStatus === 'error' ? '<span class="book-difficulty muted">سطح نامشخص</span>'
              : '<span class="book-difficulty muted">در حال تخمین نمونهٔ کتاب…</span>';
      const fileState = file?.epub
        ? `<span class="book-cloud-state is-downloaded" role="img" aria-label="کتاب روی دستگاه ذخیره شده" title="روی دستگاه ذخیره شده">${icon('cloudCheck', 20)}</span>`
        : `<span class="book-cloud-state" role="img" aria-label="فایل کتاب روی دستگاه نیست" title="فایل کتاب روی دستگاه نیست">${icon('cloudDownload', 20)}</span>`;
      return `
        <article class="book-card" data-id="${book.id}" aria-label="${escapeHtml(book.title)}">
          <div class="book-cover-wrap">
            <button type="button" class="book-cover-open book-open-btn" data-open-reader="${book.id}" aria-label="بازکردن ${escapeHtml(book.title)}">${cover}</button>
            ${choice === 'hidden' ? '' : `<div class="book-cover-level">${levelMarkup}${compare?.far ? '<span class="cefr-level-hint">شاید کمی چالش‌برانگیز باشد</span>' : ''}</div>`}
          </div>
          <div class="book-info">
            <div class="book-card-tools">
              ${fileState}
              <details class="book-menu">
                <summary class="icon-btn book-menu-trigger" aria-label="گزینه‌های ${escapeHtml(book.title)}" title="گزینه‌ها">${icon('more', 21)}</summary>
                <div class="book-menu-panel">
                  <div class="book-menu-book"><b dir="auto">${escapeHtml(book.title)}</b><span dir="auto">${escapeHtml(book.author || 'نویسنده نامشخص')}</span></div>
                  <button type="button" data-book-details="${book.id}">جزئیات کتاب</button>
                  <button type="button" data-book-share="${book.id}">اشتراک‌گذاری</button>
                  <button type="button" data-level-settings="${book.id}">تنظیم سطح</button>
                  <button type="button" class="is-danger" data-delete="${book.id}">حذف از کتاب‌های من</button>
                </div>
              </details>
            </div>
            <div class="book-progress-row"><div class="book-progress"><div class="book-progress-bar" style="width:${pct}%"></div></div><span class="book-progress-label">${faDigits(pct)}٪</span></div>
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
            <h1>کتاب‌های من</h1>
            <p class="muted">کتاب‌هایی که برای خواندن و یادگیری ذخیره کرده‌ای.</p>
          </div>
        </div>

        ${showHero ? `
        <section class="empty-hero" aria-label="شروع">
          <h2>کتابتان را اضافه کنید</h2>
          <p class="muted">از فروشگاه کتابی به کتاب‌های من اضافه کن؛ EPUB خودت را هم می‌توانی همان‌جا وارد کنی.</p>
          <button class="btn btn-primary btn-large" id="store-btn">${icon('store', 18)} رفتن به فروشگاه کتاب</button>
          <div class="empty-hero-links">
            <button class="link-btn" id="sample-btn">افزودن کتاب نمونه</button>
          </div>
        </section>` : `
        <div class="home-row">
          ${progress.dueCount > 0 ? reviewDueHtml(progress.dueCount) : ''}
        </div>
        <div class="continue-dock">${continueHtml(books[0], continueCover)}</div>
        ${progressHtml(progress)}
        <details class="estimate-help"><summary>سطح پیشنهادی برای خواندن بر چه اساسی است؟</summary><p>این برچسب، تخمینی از متن نمونهٔ همین EPUB است؛ نه آزمون توانایی شما و نه سطح رسمی ناشر. نمونه از حداکثر ۸ بخشِ پراکنده در طول کتاب برداشته می‌شود. در نبود فهرست CEFR با مجوز و کالیبراسیون معتبر، برنامه از رتبه‌بندی محلیِ ۵۰۰۰ واژهٔ پرکاربرد انگلیسی برای نشانهٔ واژگانی (۵۰٪ وزن) و از طول جمله (۲۵٪)، پیوندهای پیچیده (۱۵٪) و اصطلاح‌های شناخته‌شده (۱۰٪) استفاده می‌کند. دیکشنری آفلاین فقط برای اصطلاح‌ها و یادداشت واژه‌های پیدا‌نشده به‌کار می‌رود، نه امتیاز واژگانی. برچسب‌های حدود A1 تا C2 استاندارد CEFR نیستند و نباید معادل آستانهٔ رسمی دانسته شوند. اطمینان فقط به تعداد و پراکندگی بخش‌ها و هم‌سویی نشانه‌ها مربوط است، نه تضمین دقت CEFR. اگر نمونه کافی نباشد، سطح حدس زده نمی‌شود. ${CEFR_LABEL_EXPLANATION} تخمین در پس‌زمینه انجام می‌شود؛ خواندن یا دسترسی به کتاب را مسدود نمی‌کند.</p></details>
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
    container.querySelector('#store-btn')?.addEventListener('click', () => navigate('#/online'));
    container.querySelector('#online-library-btn')?.addEventListener('click', () => navigate('#/online'));
    container.querySelector('#sample-btn')?.addEventListener('click', async () => {
      const btn = container.querySelector('#sample-btn');
      try {
        const id = await importSampleBook();
        const sampleFile = await getBookFile(id);
        estimateInBackground(id, sampleFile?.epub);
        toast('کتاب اضافه شد؛ تخمین محدود در پس‌زمینه انجام می‌شود');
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

    container.querySelectorAll('[data-open-reader]').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); navigate(`#/reader/${btn.dataset.openReader}`); });
    });
    container.querySelectorAll('.book-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, a, select, input, summary, details')) return;
        navigate(`#/reader/${card.dataset.id}`);
      });
    });
    container.querySelectorAll('[data-book-details]').forEach((btn) => btn.addEventListener('click', () => {
      const book = books.find((item) => item.id === Number(btn.dataset.bookDetails));
      const bookWords = wordsByBook.get(Number(btn.dataset.bookDetails)) || [];
      if (!book) return;
      btn.closest('details')?.removeAttribute('open');
      const body = document.createElement('div');
      body.innerHTML = `<p dir="auto"><b>${escapeHtml(book.title)}</b></p><p dir="auto">${escapeHtml(book.author || 'نویسنده نامشخص')}</p><p>${faDigits(Math.round((book.progress || 0) * 100))}٪ مطالعه · ${faDigits(bookWords.length)} واژهٔ ذخیره‌شده</p>`;
      openModal({ title: 'جزئیات کتاب', body, actions: [{ label: 'بستن', variant: 'btn-primary' }] });
    }));
    container.querySelectorAll('[data-book-share]').forEach((btn) => btn.addEventListener('click', async () => {
      const book = books.find((item) => item.id === Number(btn.dataset.bookShare));
      if (!book) return;
      btn.closest('details')?.removeAttribute('open');
      const url = new URL(`#/reader/${book.id}`, window.location.href).href;
      try {
        if (navigator.share) await navigator.share({ title: book.title, url });
        else { await navigator.clipboard.writeText(url); toast('پیوند کتاب کپی شد'); }
      } catch (error) { if (error?.name !== 'AbortError') toast('اشتراک‌گذاری این کتاب ممکن نشد', 'error'); }
    }));
    container.querySelectorAll('[data-level-details]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const book = books.find((item) => item.id === Number(btn.dataset.levelDetails));
        if (book) openCefrDetails(book);
      });
    });
    container.querySelectorAll('[data-level-settings]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const book = books.find((item) => item.id === Number(btn.dataset.levelSettings));
        if (book) openBookLevelSettings(book);
      });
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

  function openCefrDetails(book) {
    const estimate = book.readingLevelEstimate;
    const recommendation = estimate?.recommendation;
    const levels = recommendation ? CEFR_LEVELS.filter((level) => {
      const start = CEFR_LEVELS.findIndex((item) => item.code === recommendation.startLevel);
      const end = CEFR_LEVELS.findIndex((item) => item.code === recommendation.endLevel);
      const index = CEFR_LEVELS.findIndex((item) => item.code === level.code);
      return index >= start && index <= end;
    }) : [];
    const comparison = recommendation ? compareCefrLevel(recommendation, store.settings.targetCefrLevel) : null;
    const signals = estimate?.signals;
    const frequencySignal = signals?.frequency;
    const friendly = cefrFriendlyLabel(recommendation);
    const startLevel = recommendation?.startLevel || '';
    const endLevel = recommendation?.endLevel || startLevel;
    const recommendationHeading = recommendation
      ? `${friendly} (${startLevel === endLevel ? startLevel : `${startLevel}–${endLevel}`})`
      : '';
    const body = document.createElement('div');
    body.className = 'cefr-details';
    body.innerHTML = `
      <p class="cefr-book-name" dir="auto">${escapeHtml(book.title)}</p>
      ${recommendation ? `
        <div class="cefr-recommendation"><b>${escapeHtml(recommendationHeading)}</b><p>${levels.map((level) => `<span><b>${level.code} — ${escapeHtml(level.userLabel)}:</b> ${escapeHtml(level.description)}</span>`).join('<br>')}</p></div>
        <p><b>چرا؟</b> ${escapeHtml(estimate.reason || 'چند نشانهٔ واژگانی و جمله‌ای از نمونه بررسی شد.')}</p>
        <section class="cefr-confidence"><b>کفایت نمونه برای این تخمین: ${escapeHtml(estimate.confidence?.label || 'نمونهٔ ناکافی')}</b><p>${escapeHtml(estimate.confidence?.reason || 'نمونه محدود است.')}</p><small>این میزان فقط پایداری و گستردگی نمونه را می‌گوید، نه دقت علمیِ برچسب CEFR.</small></section>
        ${signals ? `<section><h4>نشانه‌های بررسی‌شده</h4><ul>
          <li>${faDigits(signals.sampleSections)} بخش از ${faDigits(signals.totalSpineSections)} بخشِ متن نمونه‌گیری شد؛ ${faDigits(signals.sampleTokens)} واژه و ${faDigits(signals.sampleSentences)} جمله.</li>
          ${frequencySignal ? `<li>سهم واژه‌های پرکاربرد: ${percent(frequencySignal.top2000Share)}٪ از توکن‌ها در ۲۰۰۰ واژهٔ پرکاربرد بودند؛ ${percent(frequencySignal.from2000To5000Share)}٪ در رتبه‌های ۲۰۰۰ تا ۵۰۰۰ و ${percent(frequencySignal.beyond5000Share)}٪ بیرون از ۵۰۰۰ واژه قرار داشتند. سهم رتبه‌های ۱۰۰۰ تا ۲۰۰۰ (${percent(frequencySignal.from1000To2000Share)}٪) در شاخص داخلی وزن جداگانه دارد.</li>` : ''}
          <li>از ${faDigits(signals.analyzedUniqueWords)} واژهٔ یکتای بررسی‌شده، ${faDigits(signals.dictionaryMissingWords)} واژه در دیکشنری آفلاین نبودند؛ این فقط یادداشت جانبی است و در امتیاز واژگانی وزن ندارد. پوشش بررسی واژگان یکتا: ${percent(signals.analyzedUniqueWordShare)}٪.</li>
          <li>میانگین طول جمله: ${faDigits(Number(signals.averageSentenceWords || 0).toFixed(1))} واژه؛ ${percent(signals.longSentenceShare)}٪ جمله‌ها بلند بودند.</li>
          <li>${percent(signals.complexSentenceShare)}٪ جمله‌ها نشانهٔ پیوندهای پیچیده داشتند؛ ${faDigits(signals.knownIdiomSentences)} جملهٔ دارای اصطلاح شناخته‌شده دیده شد.</li>
        </ul></section>${frequencySignal ? '' : '<p class="muted small">فهرست بسامد بارگذاری نشد؛ بخش سهم واژه‌های پرکاربرد نمایش داده نمی‌شود.</p>'}` : ''}
        <section><h4>سبک متن (جدا از سطح واژگان)</h4><ul>${(estimate.styleNotes || []).map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul></section>
        ${comparison ? `<p class="cefr-user-comparison ${comparison.far ? 'is-challenge' : ''}">${escapeHtml(comparison.message)}</p>` : ''}
      ` : '<p class="notice notice-warn">اطلاعات کافی برای تخمین سطح نداریم. کتاب همچنان قابل‌خواندن است.</p>'}
      <p class="muted small">عنوان این پنل «سطح پیشنهادی برای خواندن» است: تخمینی از نمونه‌های پراکندهٔ همین EPUB، نه آزمون سطح شما و نه سطح رسمی ناشر. دادهٔ فعلی برنامه فهرست CEFR با مجوز و کالیبراسیون معتبر ندارد؛ نشانهٔ واژگانی از رتبه‌بندی محلی ۵۰۰۰ واژهٔ پرکاربرد (وزن داخلی ۵۰٪) ساخته می‌شود و طول جمله (۲۵٪)، پیوندهای پیچیده (۱۵٪) و اصطلاح‌های شناخته‌شده (۱۰٪) نیز سهم دارند. دیکشنری آفلاین فقط برای تشخیص اصطلاح و یادداشت واژه‌های پیدا‌نشده است. تبدیل این نشانه‌ها به حدود/بازهٔ CEFR کالیبره نشده و هیچ‌کدام آستانهٔ رسمی نیستند. ${CEFR_LABEL_EXPLANATION} ممکن است نمونه مقدمه، ژانر یا سبک کل کتاب را نمایندگی نکند.</p>`;
    openModal({
      title: 'سطح پیشنهادی برای خواندن',
      body,
      wide: true,
      actions: [
        { label: 'تغییر نمایش یا سطح شخصی', variant: 'btn-ghost', onClick: (close) => { close(); openBookLevelSettings(book); } },
        { label: 'بستن', variant: 'btn-primary' },
      ],
    });
  }

  function openBookLevelSettings(book) {
    const mode = cefrChoiceModes.includes(book.cefrLevelChoice) ? book.cefrLevelChoice : 'auto';
    const manualLevel = CEFR_LEVELS.some((level) => level.code === book.manualCefrLevel) ? book.manualCefrLevel : 'B1';
    const body = document.createElement('div');
    body.innerHTML = `
      <p>این تنظیم فقط نحوهٔ نمایش برچسب همین کتاب را تغییر می‌دهد؛ با سطح خودکار اشتباه گرفته نمی‌شود.</p>
      <label>نمایش سطح
        <select id="book-cefr-choice">${cefrChoiceModes.map((choice) => `<option value="${choice}" ${mode === choice ? 'selected' : ''}>${cefrChoiceLabels[choice]}</option>`).join('')}</select>
      </label>
      <label id="manual-cefr-wrap">سطحی که خودتان برای این کتاب انتخاب می‌کنید
        <select id="book-cefr-manual">${cefrOptionList(manualLevel)}</select>
      </label>
      <p class="muted small">«خودکار» برچسب تخمینی برنامه را نشان می‌دهد؛ «دستی» انتخاب شما را نشان می‌دهد؛ «پنهان» برچسب را از کارت کتاب برمی‌دارد. این مقدار در پشتیبان ثبت می‌شود.</p>`;
    const modal = openModal({
      title: `تنظیم سطح کتاب: ${book.title}`,
      body,
      actions: [
        { label: 'انصراف', variant: 'btn-ghost' },
        { label: 'ذخیره', variant: 'btn-primary', onClick: async (close) => {
          const choice = modal.body.querySelector('#book-cefr-choice').value;
          const level = modal.body.querySelector('#book-cefr-manual').value;
          if (!cefrChoiceModes.includes(choice) || !CEFR_LEVELS.some((item) => item.code === level)) return;
          try {
            await updateBook(book.id, { cefrLevelChoice: choice, manualCefrLevel: level });
            close();
            toast('تنظیم سطح کتاب ذخیره شد');
            if (!disposed) await draw();
          } catch {
            toast('ذخیرهٔ تنظیم سطح ممکن نشد', 'error');
          }
        } },
      ],
    });
    const updateManualVisibility = () => { modal.body.querySelector('#manual-cefr-wrap').hidden = modal.body.querySelector('#book-cefr-choice').value !== 'manual'; };
    modal.body.querySelector('#book-cefr-choice').addEventListener('change', updateManualVisibility);
    updateManualVisibility();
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
      estimateInBackground(id, file);
      toast('کتاب اضافه شد؛ تخمین محدود در پس‌زمینه انجام می‌شود');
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
