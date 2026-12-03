// نمای پیشرفت — منطق خالص و بدون دسترسی به دیتابیس تا در آزمون واحد قابل بررسی باشد.
import { State } from './fsrs.js';
import { faDigits } from './text.js';

export const LEARNED_STABILITY = 21;

export function startOfDay(ts = Date.now()) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// هر واژه با پایداری کافی در وضعیت «مرور»، آموخته حساب می‌شود.
export function isLearned(word) {
  return word?.state === State.Review && (word.stability ?? 0) >= LEARNED_STABILITY;
}

export function computeProgress({ words = [], reviews = [], books = [], now = Date.now() } = {}) {
  const dayStart = startOfDay(now);
  let learnedCount = 0;
  let dueCount = 0;
  for (const w of words) {
    if (isLearned(w)) learnedCount++;
    if ((w.due ?? Infinity) <= now) dueCount++;
  }
  const reviewsToday = reviews.filter((r) => {
    const at = r.reviewedAt ?? 0;
    return at >= dayStart && at <= now;
  }).length;
  const booksStarted = books.filter((b) => (b.progress ?? 0) > 0).length;
  const booksFinished = books.filter((b) => (b.progress ?? 0) >= 0.99).length;
  const readingPercent = books.length
    ? Math.round((books.reduce((sum, b) => sum + Math.min(1, Math.max(0, b.progress ?? 0)), 0) / books.length) * 100)
    : 0;

  return {
    totalWords: words.length,
    learnedCount,
    dueCount,
    reviewsToday,
    booksTotal: books.length,
    booksStarted,
    booksFinished,
    readingPercent,
    nextStep: nextStepFor({ bookCount: books.length, wordCount: words.length, dueCount, reviewsToday }),
  };
}

// قدم بعدی کاربر: اولویت با راه‌اندازی، سپس مرور سررسیدشده، سپس مطالعه.
export function nextStepFor({ bookCount = 0, wordCount = 0, dueCount = 0, reviewsToday = 0 } = {}) {
  if (!bookCount) {
    return { key: 'add-book', text: 'برای شروع، یک کتاب به کتابخانه اضافه کنید.', action: '#/online', actionLabel: 'کتابخانهٔ آنلاین' };
  }
  if (!wordCount) {
    return { key: 'save-word', text: 'کتاب را باز کنید و هنگام خواندن، واژه‌ای ناآشنا را ذخیره کنید.', action: '#/library', actionLabel: 'ادامهٔ مطالعه' };
  }
  if (dueCount > 0) {
    return {
      key: 'review',
      text: `${faDigits(dueCount)} کارت آمادهٔ مرور است؛ مرور امروز را همین حالا انجام دهید.`,
      action: '#/review',
      actionLabel: 'شروع مرور',
    };
  }
  if (reviewsToday === 0) {
    return { key: 'read', text: 'مروری برای الان نیست؛ کمی از کتاب‌تان بخوانید و واژهٔ جدید ذخیره کنید.', action: '#/library', actionLabel: 'کتابخانه' };
  }
  return { key: 'all-done', text: 'آفرین! مرور امروز انجام شد. هر وقت خواستید مطالعه را ادامه دهید.', action: '#/library', actionLabel: 'کتابخانه' };
}
