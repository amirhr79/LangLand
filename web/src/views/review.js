import { dueWords, updateWord, addReview, deleteWord, getWord } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { review, previewIntervals, Rating, RATING_META } from '../lib/fsrs.js';
import { formatInterval, faDigits, meaningLines } from '../lib/text.js';
import { speak } from '../lib/tts.js';
import { icon } from '../components/icons.js';
import { toast, escapeHtml, emptyState, confirmDialog } from '../components/ui.js';
import { openWordDetail } from '../components/wordDetail.js';

export async function renderReview(container) {
  let queue = await dueWords();
  let index = 0;
  let revealed = false;
  const counts = { [Rating.Again]: 0, [Rating.Hard]: 0, [Rating.Good]: 0, [Rating.Easy]: 0 };
  const attempts = new Map();
  let finished = false;

  function draw() {
    if (finished || index >= queue.length) { drawSummary(); return; }
    const word = queue[index];
    const previews = previewIntervals(word);
    const remaining = queue.length - index;
    container.innerHTML = `
      <div class="review-screen">
        <header class="review-top">
          <button class="icon-btn" id="review-exit" aria-label="خروج">${icon('close', 22)}</button>
          <div class="review-progress"><div class="review-progress-bar" style="width:${Math.round((index / queue.length) * 100)}%"></div></div>
          <span class="review-count">${faDigits(remaining)}</span>
        </header>
        <div class="flashcard ${revealed ? 'revealed' : ''}" id="flashcard" tabindex="0" role="button" aria-label="نمایش معنی">
          <div class="flashcard-front">
            <span class="flashcard-hint">${revealed ? '' : 'برای دیدن معنی لمس کنید'}</span>
            <h2 dir="ltr">${escapeHtml(word.term)}</h2>
            <button class="icon-btn" id="review-speak" aria-label="تلفظ">${icon('volume', 22)}</button>
          </div>
          ${revealed ? `
            <div class="flashcard-back">
              <ul class="meaning-list">${meaningLines(word.meaning).map((m) => `<li>${escapeHtml(m)}</li>`).join('') || '<li class="muted">معنی ثبت نشده</li>'}</ul>
              ${word.sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(word.sentence)}</blockquote>` : ''}
            </div>` : ''}
        </div>
        ${revealed ? `
          <div class="rating-row">
            ${[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((r) => `
              <button class="rating-btn rating-${RATING_META[r].color}" data-rate="${r}">
                <b>${RATING_META[r].label}</b>
                <small>${formatInterval(previews[r])}</small>
              </button>`).join('')}
          </div>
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
      openWordDetail(word.id, { onChange: async () => { queue[index] = await getWord(word.id); draw(); } });
    });
    container.querySelector('#review-delete')?.addEventListener('click', async () => {
      const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
      if (ok) { await deleteWord(word.id); queue.splice(index, 1); revealed = false; toast('واژه حذف شد'); draw(); }
    });
  }

  async function rate(rating) {
    const word = queue[index];
    const updated = review(word, rating);
    const { _log, ...record } = updated;
    await updateWord(record);
    await addReview({ wordId: word.id, rating, reviewedAt: Date.now(), state: updated.state, due: updated.due });
    counts[rating]++;
    const delay = updated.due - Date.now();
    const tries = attempts.get(word.id) || 0;
    if (delay <= 10 * 60 * 1000 && tries < 4) {
      attempts.set(word.id, tries + 1);
      queue.push(updated);
    }
    index++;
    revealed = false;
    draw();
  }

  function drawSummary() {
    finished = true;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    container.innerHTML = `
      <div class="review-screen">
        <div class="review-summary">
          ${icon('sparkles', 56)}
          <h2>مرور تمام شد!</h2>
          <p class="muted">${faDigits(total)} پاسخ ثبت شد</p>
          <div class="summary-counts">
            ${[Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((r) => `<div class="summary-count rating-${RATING_META[r].color}"><b>${faDigits(counts[r])}</b><span>${RATING_META[r].label}</span></div>`).join('')}
          </div>
          <button class="btn btn-primary" id="summary-done">${icon('check', 18)} بازگشت به لایتنر</button>
        </div>
      </div>`;
    container.querySelector('#summary-done').addEventListener('click', () => navigate('#/leitner'));
  }

  function onKey(e) {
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
  return () => document.removeEventListener('keydown', onKey);
}
