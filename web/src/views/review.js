import { dueWords, recordReview, deleteWord, getWord, getBook } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { review, previewIntervals, Rating, State, RATING_META } from '../lib/fsrs.js';
import { formatInterval, faDigits } from '../lib/text.js';
import { meaningHtml } from '../components/senses.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { toast, escapeHtml, emptyState, confirmDialog, isDialogOpen, isEditableTarget } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';
import { findOtherBookExamples } from '../lib/bookExamples.js';
import { mergeContexts } from '../lib/wordMerge.js';

const STATE_META = {
  [State.New]: { label: 'جدید', cls: 'st-new' },
  [State.Learning]: { label: 'یادگیری', cls: 'st-learning' },
  [State.Review]: { label: 'مرور', cls: 'st-review' },
  [State.Relearning]: { label: 'بازآموزی', cls: 'st-relearning' },
};

const SESSION_HORIZON = 10 * 60 * 1000; // کارت‌های با سررسید نزدیک در همین نشست تکرار می‌شوند

function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
export function clozeSentence(sentence, term) {
  const words = String(term || '').trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!words.length) return escapeHtml(sentence);
  const re = new RegExp(`\\b${words.join('\\s+')}\\b`, 'i');
  const match = re.exec(sentence);
  if (!match) return escapeHtml(sentence);
  return `${escapeHtml(sentence.slice(0, match.index))}<span class="fc-cloze" aria-label="جای خالی">_____</span>${escapeHtml(sentence.slice(match.index + match[0].length))}`;
}
export function highlightTerm(sentence, term) {
  const words = String(term || '').trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!words.length) return escapeHtml(sentence);
  const re = new RegExp(`(\\b${words.join('\\s+')}\\b)`, 'ig');
  let html = '';
  let last = 0;
  for (const match of sentence.matchAll(re)) {
    html += escapeHtml(sentence.slice(last, match.index)) + `<mark class="book-example-word">${escapeHtml(match[0])}</mark>`;
    last = match.index + match[0].length;
  }
  return html + escapeHtml(sentence.slice(last));
}
const MAX_ATTEMPTS = 6;

export async function renderReview(container) {
  let queue = await dueWords(); // مرتب بر اساس سررسید
  // نام کتاب مبدأ هر واژه کنارش می‌ماند تا معنی هرگز از زمینهٔ متن جدا نشود.
  for (const w of queue) {
    if (!w.bookTitle && w.bookId) w.bookTitle = (await getBook(w.bookId))?.title || '';
  }
  const counts = { [Rating.Again]: 0, [Rating.Hard]: 0, [Rating.Good]: 0, [Rating.Easy]: 0 };
  const attempts = new Map();
  const seen = new Set();
  const nextDues = [];
  let answered = 0;
  let revealed = false;
  let finished = false;
  let waitTimer = null;
  // حالت صفحه: 'card' | 'waiting' | 'summary' | 'empty' — میان‌برها فقط در حالت مناسب کار می‌کنند
  let mode = 'empty';
  // جلوگیری از ثبت دوبارهٔ نمره با کلیک/کلید سریع
  let rating = false;
  // شناسهٔ کارتی که کاربر خواسته زودتر از موعد مرور شود
  let earlyId = null;
  let disposed = false;
  const bookCache = new Map();

  function clearWait() { if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; } }

  function insertByDue(word) {
    // درج به ترتیب سررسید تا کارت‌های یادگیری در زمان درست برگردند
    let lo = 0, hi = queue.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (queue[mid].due <= word.due) lo = mid + 1; else hi = mid; }
    queue.splice(lo, 0, word);
  }

  function draw() {
    clearWait();
    if (finished || !queue.length) { drawSummary(); return; }
    const word = queue[0];
    const now = Date.now();
    if (word.due > now && earlyId !== word.id) { drawWaiting(word); return; }
    mode = 'card';
    seen.add(word.id);
    const previews = previewIntervals(word);
    const st = STATE_META[word.state] || STATE_META[State.New];
    const remaining = queue.length;
    const progress = answered + remaining ? Math.round((answered / (answered + remaining)) * 100) : 0;
    const reviewContexts = mergeContexts(word.contexts || [], (!word.contexts?.length && (word.sentence || word.bookTitle || word.chapter)) ? [{
      bookId: word.bookId ?? 0, bookTitle: word.bookTitle || '', chapter: word.chapter || '', sentence: word.sentence || '', cfi: word.cfi || null,
    }] : []);
    const contextHtml = reviewContexts.length ? `
      <div class="fc-context">
        <span class="fc-context-label">${icon('book', 13)} زمینهٔ واژه در متن</span>
        ${reviewContexts.map((context) => `<article class="saved-context">
          ${context.sentence ? `<blockquote class="sentence fc-sentence" dir="ltr">${revealed ? escapeHtml(context.sentence) : clozeSentence(context.sentence, word.term)}</blockquote>` : ''}
          ${(context.bookTitle || context.chapter) ? `<span class="flashcard-book fc-book">${icon('book', 13)} ${escapeHtml(context.bookTitle || 'کتاب حذف‌شده یا نامشخص')}${context.chapter ? ` · ${escapeHtml(context.chapter)}` : ''}</span>` : ''}
        </article>`).join('')}
      </div>` : '';
    const examplesHtml = revealed ? '<section class="book-examples" id="book-examples" aria-live="polite"><b>در کتاب‌های دیگر</b><p class="muted small">در حال جست‌وجوی محدود در EPUBهای واردشدهٔ دیگر…</p></section>' : '';
    container.innerHTML = `
      <div class="review-screen">
        <header class="review-top">
          <button class="icon-btn" id="review-exit" aria-label="خروج از جلسه">${icon('close', 22)}</button>
          <div class="review-progress"><div class="review-progress-bar" style="width:${progress}%"></div></div>
          <span class="review-count">${faDigits(answered + 1)} از ${faDigits(answered + remaining)}</span>
        </header>
        <div class="flashcard ${revealed ? 'revealed' : ''}" id="flashcard" tabindex="0" role="button" aria-label="نمایش معنی">
          <div class="flashcard-meta">
            <span class="state-badge ${st.cls}">${st.label}</span>
            <span class="flashcard-reps">${icon('refresh', 13)} ${faDigits(word.reps ?? 0)}</span>
            ${word.bookTitle ? `<span class="flashcard-book">${icon('book', 13)} ${escapeHtml(word.bookTitle)}</span>` : ''}
          </div>
          ${revealed ? `
            <div class="fc-head">
              <h2 dir="ltr">${escapeHtml(word.term)}</h2>
              <button class="icon-btn" id="review-speak" aria-label="تلفظ ${escapeHtml(word.term)}">${icon('volume', 20)}</button>
            </div>
            <div class="flashcard-back">
              ${meaningHtml(word.meaning)}
              ${contextHtml}
              ${examplesHtml}
            </div>
          ` : `
            <div class="flashcard-front">
              ${contextHtml || '<p class="recall-prompt">واژهٔ موردنظر را به خاطر بیاورید.</p>'}
              <span class="flashcard-hint">برای آشکارکردن پاسخ و معنی لمس کنید</span>
            </div>
          `}
        </div>
        ${revealed ? `
          <div class="rating-row">
            ${[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((r) => `
              <button class="rating-btn rating-${RATING_META[r].color}" data-rate="${r}">
                <b>${RATING_META[r].label}</b>
                <small>${formatInterval(previews[r])}</small>
                <span class="rating-key">${faDigits(RATING_META[r].key)}</span>
              </button>`).join('')}
          </div>
          <p class="review-keys">کلید <b>Space</b> نمایش پاسخ · کلیدهای <b>${faDigits(1)}</b> تا <b>${faDigits(4)}</b> برای ارزیابی</p>
          <div class="review-tools">
            <button class="btn btn-ghost btn-small" id="review-edit">${icon('edit', 16)} ویرایش</button>
            <button class="btn btn-ghost btn-small" id="review-delete">${icon('trash', 16)} حذف</button>
          </div>` : `<p class="review-tip">پس از دیدن معنی، میزان یادآوری خود را انتخاب کنید.</p>`}
      </div>`;

    container.querySelector('#review-exit').addEventListener('click', () => navigate('#/leitner'));
    container.querySelector('#review-speak')?.addEventListener('click', (e) => { e.stopPropagation(); if (!speak(word.term)) toast('تلفظ در دسترس نیست', 'error'); });
    if (revealed) {
      const examples = container.querySelector('#book-examples');
      const sourceBookIds = [...new Set([word.bookId, ...(word.contexts || []).map((context) => context.bookId)].filter((id) => id > 0))];
      findOtherBookExamples(word.term, sourceBookIds).then((items) => {
        if (!examples?.isConnected) return;
        examples.innerHTML = `<b>در کتاب‌های دیگر</b><p class="muted small">جست‌وجو فقط در EPUBهای دیگرِ واردشدهٔ شماست (حداکثر ۸ کتاب، ۵۰ بخش آغازین و ۱۰۰٬۰۰۰ نویسه از هر کتاب)؛ کتاب مربوط به این کارت و کتاب نمونهٔ داخلی کنار گذاشته می‌شوند. حداکثر ۳ نمونه نشان داده می‌شود.</p>${items.length
          ? items.map((item) => `<article class="book-example"><span class="flashcard-book">${icon('book', 13)} ${escapeHtml(item.bookTitle)}${item.chapter ? ` · ${escapeHtml(item.chapter)}` : ''}</span><blockquote class="sentence" dir="ltr">${highlightTerm(item.sentence, word.term)}</blockquote></article>`).join('')
          : '<p class="muted small">در محدودهٔ بررسی‌شده (حداکثر ۸ EPUB دیگر، ۵۰ بخش آغازین و ۱۰۰٬۰۰۰ نویسه از هرکدام) نمونه‌ای پیدا نشد؛ ممکن است واژه در بخش‌های بررسی‌نشده باشد.</p>'}`;
      }).catch(() => {
        if (examples?.isConnected) examples.innerHTML = '<b>در کتاب‌های دیگر</b><p class="muted small">جست‌وجو کامل نشد؛ می‌توانی بعداً دوباره مرور کنی.</p>';
      });
    }
    const card = container.querySelector('#flashcard');
    card.addEventListener('click', () => { if (!revealed) { revealed = true; draw(); } });
    container.querySelectorAll('[data-rate]').forEach((btn) => btn.addEventListener('click', () => rate(Number(btn.dataset.rate))));
    container.querySelector('#review-edit')?.addEventListener('click', () => {
      openWordDetail(word.id, {
        onChange: async () => {
          if (disposed) return;
          const fresh = await getWord(word.id);
          // اگر واژه در پنجرهٔ جزئیات حذف شده باشد از صف برداشته می‌شود
          queue = fresh ? queue.map((w) => (w.id === word.id ? { ...fresh } : w)) : queue.filter((w) => w.id !== word.id);
          draw();
        },
      });
    });
    container.querySelector('#review-delete')?.addEventListener('click', async () => {
      const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
      if (!ok || disposed) return;
      await deleteWord(word.id);
      // ممکن است در این فاصله صف تغییر کرده باشد؛ فقط همین واژه حذف شود
      queue = queue.filter((w) => w.id !== word.id);
      revealed = false;
      toast('واژه حذف شد');
      draw();
    });
  }

  function drawWaiting(word) {
    mode = 'waiting';
    revealed = false;
    const render = () => {
      if (disposed) return;
      const wait = Math.max(0, word.due - Date.now());
      if (wait <= 0) { revealed = false; draw(); return; }
      container.innerHTML = `
        <div class="review-screen">
          <header class="review-top">
            <button class="icon-btn" id="review-exit" aria-label="خروج">${icon('close', 22)}</button>
            <div class="review-progress"><div class="review-progress-bar" style="width:100%"></div></div>
            <span class="review-count">${faDigits(answered + 1)} از ${faDigits(answered + queue.length)}</span>
          </header>
          <div class="review-waiting">
            ${icon('refresh', 48)}
            <h2>کارت بعدی به‌زودی آماده می‌شود</h2>
            <p class="muted">برای تثبیت یادگیری، کمی صبر کنید.</p>
            <div class="waiting-count">${formatInterval(wait)}</div>
            <button class="btn btn-primary" id="wait-skip">${icon('play', 18)} ادامهٔ زودهنگام</button>
          </div>
        </div>`;
      container.querySelector('#review-exit').addEventListener('click', () => navigate('#/leitner'));
      // ادامهٔ زودهنگام: همین کارت یک بار پیش از موعد نمایش داده می‌شود
      // (قبلاً فقط همان صفحهٔ انتظار دوباره رسم می‌شد)
      container.querySelector('#wait-skip').addEventListener('click', () => { clearWait(); earlyId = word.id; revealed = false; draw(); });
      waitTimer = setTimeout(render, Math.min(wait, 1000));
    };
    render();
  }

  async function rate(grade) {
    // فقط وقتی کارت جاری نمایش داده شده و معنی‌اش دیده شده؛ و فقط یک نمره در هر لحظه
    if (rating || mode !== 'card' || !revealed) return;
    const word = queue[0];
    if (!word) return;
    rating = true;
    container.querySelectorAll('[data-rate]').forEach((b) => { b.disabled = true; });
    const now = new Date();
    const updated = review(word, grade, now);
    const { _log, ...record } = updated;
    try {
      // کارت و رکورد مرور در یک تراکنش ذخیره می‌شوند
      await recordReview(record, { wordId: word.id, rating: grade, reviewedAt: now.getTime(), state: updated.state, due: updated.due });
    } catch (err) {
      console.error(err);
      rating = false;
      if (disposed) return;
      container.querySelectorAll('[data-rate]').forEach((b) => { b.disabled = false; });
      toast('ذخیرهٔ مرور ناموفق بود؛ دوباره تلاش کنید', 'error');
      return;
    }
    rating = false;
    if (disposed) return;
    // کارت فقط پس از ذخیرهٔ موفق از صف برداشته می‌شود
    if (queue[0]?.id === word.id) queue.shift();
    else queue = queue.filter((w) => w.id !== word.id);
    if (earlyId === word.id) earlyId = null;
    counts[grade]++;
    answered++;
    nextDues.push(updated.due);
    const delay = updated.due - Date.now();
    const tries = attempts.get(word.id) || 0;
    const stillLearning = updated.state === State.Learning || updated.state === State.Relearning;
    if (stillLearning && delay <= SESSION_HORIZON && tries < MAX_ATTEMPTS) {
      attempts.set(word.id, tries + 1);
      insertByDue(record);
    }
    revealed = false;
    draw();
  }

  function drawSummary() {
    finished = true;
    mode = 'summary';
    clearWait();
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const recalled = counts[Rating.Good] + counts[Rating.Easy];
    const pct = total ? Math.round((recalled / total) * 100) : 0;
    const soon = nextDues.filter((d) => d <= Date.now() + 24 * 3600 * 1000).length;
    const nextDueText = soon
      ? `${faDigits(soon)} کارت تا فردا دوباره نمایش داده می‌شود.`
      : 'کارت‌ها برای روزهای بعد برنامه‌ریزی شدند.';
    container.innerHTML = `
      <div class="review-screen">
        <div class="review-summary">
          ${icon('sparkles', 56)}
          <h2>مرور تمام شد!</h2>
          <p class="muted">${faDigits(seen.size)} واژه · ${faDigits(total)} پاسخ</p>
          <p class="muted small">${nextDueText}</p>
          <div class="summary-accuracy"><b>${faDigits(pct)}٪</b><span>یادآوری موفق</span></div>
          <div class="summary-counts">
            ${[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((r) => `<div class="summary-count rating-${RATING_META[r].color}"><b>${faDigits(counts[r])}</b><span>${RATING_META[r].label}</span></div>`).join('')}
          </div>
          <button class="btn btn-primary" id="summary-done">${icon('check', 18)} بازگشت به لایتنر</button>
        </div>
      </div>`;
    container.querySelector('#summary-done').addEventListener('click', () => navigate('#/leitner'));
  }

  function onKey(e) {
    if (finished || e.repeat || e.defaultPrevented) return;
    // وقتی مودال/شیت باز است یا کاربر در فیلد متنی تایپ می‌کند، میان‌برها غیرفعال‌اند
    if (isDialogOpen() || isEditableTarget(e.target)) return;
    if (e.key === 'Escape') { navigate('#/leitner'); return; }
    if (mode !== 'card') return;
    if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); revealed = true; draw(); return; }
    if (revealed && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); rate(Number(e.key)); }
  }
  document.addEventListener('keydown', onKey);

  if (!queue.length) {
    container.innerHTML = `<div class="review-screen">${emptyState('cards', 'مروری برای الان نیست', 'کارت‌های سررسیدشده اینجا نمایش داده می‌شوند.')}<button class="btn btn-primary" id="empty-back">بازگشت</button></div>`;
    container.querySelector('#empty-back').addEventListener('click', () => navigate('#/leitner'));
  } else {
    draw();
  }
  return () => { disposed = true; clearWait(); document.removeEventListener('keydown', onKey); };
}
