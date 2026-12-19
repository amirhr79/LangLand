// ادغام دو کارت لایتنر برای یک واژه، بدون از دست رفتن پیشرفت مرور.
// وقتی دو کارت با کلید یکسان باید یکی شوند (حذف کتاب یا بازیابی پشتیبان)،
// کارتی که پیشرفت مرور بیشتری دارد نگه داشته می‌شود و فیلدهای خالی آن
// (معنی، جمله، موقعیت در کتاب) از کارت دیگر پر می‌شوند.

function progressScore(w) {
  return [Number(w.reps) || 0, Number(w.lastReview) || 0];
}

/** کارت پیشروتر را برمی‌گرداند (در تساوی، کارت قدیمی‌تر). */
export function pickPrimary(a, b) {
  const [ra, la] = progressScore(a);
  const [rb, lb] = progressScore(b);
  if (ra !== rb) return ra > rb ? a : b;
  if (la !== lb) return la > lb ? a : b;
  return (Number(a.createdAt) || 0) <= (Number(b.createdAt) || 0) ? a : b;
}

/** کلید زمینه، با هویت کتاب و هر سه دادهٔ جمله/بخش/موقعیت. */
export function contextKey(context = {}) {
  const bookIdentity = Number(context.bookId) > 0
    ? `id:${context.bookId}`
    : context.bookFileName ? `file:${context.bookFileName}` : `title:${context.bookTitle || ''}`;
  return JSON.stringify([
    bookIdentity,
    context.sentence || '',
    context.chapter || '',
    context.cfi || '',
  ]);
}

/** ادغام بدون تکثیر زمینهٔ یکسان؛ ترتیب ورودی حفظ می‌شود. */
export function mergeContexts(...lists) {
  const seen = new Set();
  return lists.flat().filter((context) => {
    if (!context || typeof context !== 'object') return false;
    const key = contextKey(context);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(-20);
}

/**
 * دو کارت را ادغام می‌کند. شناسه و bookId از `target` (کارتی که در پایگاه داده
 * می‌ماند) گرفته می‌شود؛ زمان‌بندی FSRS از کارت پیشروتر.
 */
export function mergeWords(target, other) {
  const primary = pickPrimary(target, other);
  const secondary = primary === target ? other : target;
  const merged = { ...primary };
  for (const field of ['meaning', 'definitionEn', 'sentence', 'cfi', 'chapter', 'bookTitle']) {
    if (!merged[field] && secondary[field]) merged[field] = secondary[field];
  }
  merged.contexts = mergeContexts(target.contexts || [], other.contexts || []);
  merged.createdAt = Math.min(Number(target.createdAt) || Infinity, Number(other.createdAt) || Infinity);
  if (!Number.isFinite(merged.createdAt)) merged.createdAt = Date.now();
  merged.id = target.id;
  merged.bookId = target.bookId ?? 0;
  merged.lookupKey = target.lookupKey;
  return merged;
}

/** آیا دو کارت در واقع همان کارت‌اند (مثلاً بازیابی دوبارهٔ یک فایل)؟ */
export function isSameCard(a, b) {
  return a.term === b.term
    && Number(a.createdAt) === Number(b.createdAt)
    && (Number(a.reps) || 0) === (Number(b.reps) || 0)
    && (a.lastReview ?? null) === (b.lastReview ?? null);
}
