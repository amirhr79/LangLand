import { dueWords, updateWord, addReview, deleteWord, getWord, getBook } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { review, previewIntervals, Rating, State, RATING_META } from '../lib/fsrs.js';
import { formatInterval, faDigits } from '../lib/text.js';
import { meaningHtml } from '../components/senses.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { toast, escapeHtml, emptyState, confirmDialog } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';

const STATE_META = {
  [State.New]: { label: 'جدید', cls: 'st-new' },
  [State.Learning]: { label: 'یادگیری', cls: 'st-learning' },
  [State.Review]: { label: 'مرور', cls: 'st-review' },
  [State.Relearning]: { label: 'بازآموزی', cls: 'st-relearning' },
};

const SESSION_HORIZON = 10 * 60 * 1000; // کارت‌های با سررسید نزدیک در همین نشست تکرار می‌شوند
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
    if (word.due > now) { drawWaiting(word); return; }
    seen.add(word.id);
    const previews = previewIntervals(word);
    const st = STATE_META[word.state] || STATE_META[State.New];
    const remaining = queue.length;
    const progress = answered + remaining ? Math.round((answered / (answered + remaining)) * 100) : 0;
    const contextHtml = (word.sentence || word.bookTitle) ? `
      <div class="fc-context">
        <span class="fc-context-label">${icon('book', 13)} زمینهٔ واژه در متن</span>
        ${word.sentence ? `<blockquote class="sentence fc-sentence" dir="ltr">${escapeHtml(word.sentence)}</blockquote>` : ''}
        ${word.bookTitle ? `<span class="flashcard-book fc-book">${icon('book', 13)} ${escapeHtml(word.bookTitle)}</span>` : ''}
      </div>` : '';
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
              <button class="icon-btn" id="review-speak" aria-label="تلفظ">${icon('volume', 20)}</button>
            </div>
            <div class="flashcard-back">
              ${meaningHtml(word.meaning)}
              ${contextHtml}
            </div>
          ` : `
            <div class="flashcard-front">
              <h2 dir="ltr">${escapeHtml(word.term)}</h2>
              <button class="icon-btn" id="review-speak" aria-label="تلفظ">${icon('volume', 22)}</button>
              ${contextHtml}
              <span class="flashcard-hint">برای دیدن معنی لمس کنید</span>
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
    container.querySelector('#review-speak').addEventListener('click', (e) => { e.stopPropagation(); if (!speak(word.term)) toast('تلفظ در دسترس نیست', 'error'); });
    const card = container.querySelector('#flashcard');
    card.addEventListener('click', () => { if (!revealed) { revealed = true; draw(); } });
    container.querySelectorAll('[data-rate]').forEach((btn) => btn.addEventListener('click', () => rate(Number(btn.dataset.rate))));
    container.querySelector('#review-edit')?.addEventListener('click', () => {
      openWordDetail(word.id, { onChange: async () => { queue[0] = await getWord(word.id); draw(); } });
    });
    container.querySelector('#review-delete')?.addEventListener('click', async () => {
      const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
      if (ok) { await deleteWord(word.id); queue.shift(); revealed = false; toast('واژه حذف شد'); draw(); }
    });
  }

  function drawWaiting(word) {
    const render = () => {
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
      container.querySelector('#wait-skip').addEventListener('click', () => { clearWait(); revealed = false; draw(); });
      waitTimer = setTimeout(render, Math.min(wait, 1000));
    };
    render();
  }

  async function rate(rating) {
    const word = queue.shift();
    const updated = review(word, rating);
    const { _log, ...record } = updated;
    await updateWord(record);
    await addReview({ wordId: word.id, rating, reviewedAt: Date.now(), state: updated.state, due: updated.due });
    counts[rating]++;
    answered++;
    nextDues.push(updated.due);
    const delay = updated.due - Date.now();
    const tries = attempts.get(word.id) || 0;
    const stillLearning = updated.state === State.Learning || updated.state === State.Relearning;
    if (stillLearning && delay <= SESSION_HORIZON && tries < MAX_ATTEMPTS) {
      attempts.set(word.id, tries + 1);
      insertByDue(updated);
    }
    revealed = false;
    draw();
  }

  function drawSummary() {
    finished = true;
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
    if (e.target.closest('input, textarea, select')) return;
    if (finished) return;
    if (e.key === 'Escape') { navigate('#/leitner'); return; }
    if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); revealed = true; draw(); return; }
    if (revealed && ['1', '2', '3', '4'].includes(e.key)) { rate(Number(e.key)); }
  }
  document.addEventListener('keydown', onKey);

  if (!queue.length) {
    container.innerHTML = `<div class="review-screen">${emptyState('cards', 'مروری برای الان نیست', 'کارت‌های سررسیدشده اینجا نمایش داده می‌شوند.')}<button class="btn btn-primary" id="empty-back">بازگشت</button></div>`;
    container.querySelector('#empty-back').addEventListener('click', () => navigate('#/leitner'));
  } else {
    draw();
  }
  return () => { clearWait(); document.removeEventListener('keydown', onKey); };
}
