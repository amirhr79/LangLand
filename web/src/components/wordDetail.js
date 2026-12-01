import { getWord, getBook, updateWord, deleteWord } from '../lib/db.js';
import { navigate } from '../lib/store.js';
import { speak } from '../lib/tts.js';
import { normalizeTerm, dueLabel, faDigits, meaningLines } from '../lib/text.js';
import { State } from '../lib/fsrs.js';
import { icon } from './icons.js';
import { openModal, confirmDialog, toast, escapeHtml } from './ui.js';

const STATE_LABEL = { [State.New]: 'جدید', [State.Learning]: 'یادگیری', [State.Review]: 'مرور', [State.Relearning]: 'بازآموزی' };

export async function openWordDetail(wordId, { onChange, onDelete } = {}) {
  const word = await getWord(wordId);
  if (!word) return;
  const book = word.bookId ? await getBook(word.bookId) : null;

  const body = document.createElement('div');
  body.className = 'word-detail';
  body.innerHTML = `
    <div class="word-detail-term">
      <h2 dir="ltr">${escapeHtml(word.term)}</h2>
      <button class="icon-btn" data-speak aria-label="تلفظ">${icon('volume', 20)}</button>
    </div>
    <ul class="meaning-list">${meaningLines(word.meaning).map((m) => `<li>${escapeHtml(m)}</li>`).join('') || '<li class="muted">معنی ثبت نشده</li>'}</ul>
    ${word.sentence ? `<blockquote class="sentence" dir="ltr">${escapeHtml(word.sentence)}</blockquote>` : ''}
    ${book ? `<p class="muted small">${icon('book', 14)} ${escapeHtml(book.title)}</p>` : ''}
    <div class="fsrs-stats">
      <div><span>وضعیت</span><b>${STATE_LABEL[word.state] ?? '—'}</b></div>
      <div><span>موعد مرور</span><b>${dueLabel(word.due, { isNew: word.lastReview == null })}</b></div>
      <div><span>پایداری</span><b>${word.stability != null ? faDigits(word.stability.toFixed(1)) : '—'}</b></div>
      <div><span>دشواری</span><b>${word.difficulty != null ? faDigits(word.difficulty.toFixed(1)) : '—'}</b></div>
      <div><span>تکرارها</span><b>${faDigits(word.reps ?? 0)}</b></div>
      <div><span>فراموشی‌ها</span><b>${faDigits(word.lapses ?? 0)}</b></div>
    </div>`;
  body.querySelector('[data-speak]').addEventListener('click', () => {
    if (!speak(word.term)) toast('تلفظ در دسترس نیست', 'error');
  });

  const modal = openModal({
    title: 'جزئیات واژه',
    body,
    wide: true,
    actions: [
      { label: 'مرور الان', variant: 'btn-ghost', onClick: async (close) => {
        await updateWord({ ...word, due: Date.now() });
        toast('واژه برای مرور آماده شد');
        close();
        onChange?.();
        navigate('#/review');
      } },
      { label: 'ویرایش', variant: 'btn-ghost', onClick: (close) => { close(); openEdit(word, onChange); } },
      { label: 'حذف', variant: 'btn-danger', onClick: async (close) => {
        const ok = await confirmDialog(`واژهٔ «${word.term}» حذف شود؟`, { danger: true });
        if (ok) { await deleteWord(word.id); toast('واژه حذف شد'); close(); onDelete?.(word); onChange?.(); }
      } },
    ],
  });
  return modal;
}

function openEdit(word, onChange) {
  const body = document.createElement('div');
  body.className = 'form';
  body.innerHTML = `
    <label>واژه / عبارت<input id="edit-term" dir="ltr" type="text" /></label>
    <label>معنی فارسی<textarea id="edit-meaning" rows="3"></textarea></label>
    <label>جملهٔ کتاب<textarea id="edit-sentence" rows="3" dir="ltr"></textarea></label>`;
  body.querySelector('#edit-term').value = word.term;
  body.querySelector('#edit-meaning').value = word.meaning;
  body.querySelector('#edit-sentence').value = word.sentence || '';
  openModal({
    title: 'ویرایش واژه',
    body,
    actions: [
      { label: 'انصراف', variant: 'btn-ghost' },
      { label: 'ذخیره', variant: 'btn-primary', onClick: async (close) => {
        const term = body.querySelector('#edit-term').value.trim();
        if (!term) { toast('واژه نمی‌تواند خالی باشد', 'error'); return; }
        await updateWord({
          ...word,
          term,
          lookupKey: normalizeTerm(term),
          meaning: body.querySelector('#edit-meaning').value.trim(),
          sentence: body.querySelector('#edit-sentence').value.trim(),
        });
        toast('ذخیره شد');
        close();
        onChange?.();
      } },
    ],
  });
}
