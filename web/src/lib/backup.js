import { listWords, listBooks, importWords } from './db.js';
import { normalizeTerm } from './text.js';
import { State } from './fsrs.js';

export async function exportBackup() {
  const words = await listWords();
  const books = await listBooks();
  const titles = new Map(books.map((b) => [b.id, b.title]));
  const data = {
    app: 'langland',
    version: 1,
    exportedAt: new Date().toISOString(),
    words: words.map((w) => ({
      term: w.term,
      meaning: w.meaning,
      sentence: w.sentence,
      bookTitle: w.bookId ? titles.get(w.bookId) ?? null : null,
      createdAt: w.createdAt,
      card: {
        state: w.state === State.New ? 1 : w.state,
        step: w.step ?? null,
        stability: w.stability ?? null,
        difficulty: w.difficulty ?? null,
        due: w.due,
        lastReview: w.lastReview ?? null,
        reps: w.reps ?? 0,
        lapses: w.lapses ?? 0,
      },
    })),
  };
  return JSON.stringify(data, null, 2);
}

const SUPPORTED_VERSION = 1;
const MAX_TEXT = 20000;
// بازهٔ معقول برای زمان‌ها (میلی‌ثانیه از ۱۹۷۰): ۲۰۰۰ تا ۲۲۰۰ میلادی
const MIN_TIME = Date.UTC(2000, 0, 1);
const MAX_TIME = Date.UTC(2200, 0, 1);

function finiteNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function timestamp(v) {
  let n = finiteNumber(v);
  if (n == null && typeof v === 'string') {
    const parsed = Date.parse(v);
    n = Number.isFinite(parsed) ? parsed : null;
  }
  if (n == null || n < MIN_TIME || n > MAX_TIME) return null;
  return Math.round(n);
}

function nonNegInt(v, fallback = 0) {
  const n = finiteNumber(v);
  return n != null && n >= 0 ? Math.floor(n) : fallback;
}

function text(v) {
  return typeof v === 'string' ? v.slice(0, MAX_TEXT) : '';
}

/**
 * فایل پشتیبان را پیش از هر نوشتنی کامل اعتبارسنجی و نرمال می‌کند.
 * خروجی: { records, rejected, reset }
 *  - rejected: ردیف‌هایی که واژهٔ معتبر نداشتند
 *  - reset: کارت‌هایی که داده‌های زمان‌بندی‌شان نامعتبر بود و به «جدید» برگشتند
 */
export function parseBackup(jsonStr, books = [], now = Date.now()) {
  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    throw new Error('فایل JSON معتبر نیست.');
  }
  if (!data || typeof data !== 'object' || data.app !== 'langland') {
    throw new Error('فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).');
  }
  const version = data.version == null ? 1 : Number(data.version);
  if (!Number.isInteger(version) || version < 1) throw new Error('نسخهٔ فایل پشتیبان معتبر نیست.');
  if (version > SUPPORTED_VERSION) throw new Error('این فایل پشتیبان با نسخهٔ جدیدتری از برنامه ساخته شده است.');
  if (!Array.isArray(data.words)) throw new Error('فایل پشتیبان معتبر نیست.');

  const records = [];
  let rejected = 0;
  let reset = 0;
  for (const item of data.words) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) { rejected++; continue; }
    const term = typeof item.term === 'string' ? item.term.trim().slice(0, 300) : '';
    const key = term ? normalizeTerm(term) : '';
    if (!key) { rejected++; continue; }

    let bookId = 0;
    if (typeof item.bookTitle === 'string' && item.bookTitle) {
      const book = books.find((b) => b.title === item.bookTitle);
      if (book) bookId = book.id;
    }

    const card = item.card && typeof item.card === 'object' ? item.card : {};
    const createdAt = timestamp(item.createdAt) ?? now;
    const lastReview = timestamp(card.lastReview);
    const rawState = finiteNumber(card.state);
    const stability = finiteNumber(card.stability);
    const difficulty = finiteNumber(card.difficulty);
    const due = timestamp(card.due);

    const base = {
      bookId,
      term,
      lookupKey: key,
      meaning: text(item.meaning),
      sentence: text(item.sentence),
      cfi: typeof item.cfi === 'string' ? item.cfi : null,
      createdAt,
      elapsedDays: 0,
      scheduledDays: 0,
    };

    const reviewed = lastReview != null;
    const validScheduling = reviewed
      && [State.Learning, State.Review, State.Relearning].includes(rawState)
      && stability != null && stability > 0
      && difficulty != null && difficulty >= 1 && difficulty <= 10
      && due != null;

    if (validScheduling) {
      records.push({
        ...base,
        state: rawState,
        step: nonNegInt(card.step, 0),
        stability,
        difficulty,
        due,
        lastReview,
        reps: nonNegInt(card.reps, 0),
        lapses: nonNegInt(card.lapses, 0),
      });
    } else {
      // کارت مرورنشده، یا داده‌های زمان‌بندی نامعتبر → کارت جدید (واژه حفظ می‌شود)
      if (reviewed) reset++;
      records.push({
        ...base,
        state: State.New,
        step: 0,
        stability: null,
        difficulty: null,
        due: reviewed ? now : (due ?? createdAt),
        lastReview: null,
        reps: 0,
        lapses: 0,
      });
    }
  }
  return { records, rejected, reset };
}

/**
 * بازیابی پشتیبان: ابتدا کل فایل اعتبارسنجی می‌شود، سپس همه در یک تراکنش نوشته می‌شوند.
 * خروجی: { added, merged, skipped, rejected, reset }
 */
export async function importBackup(jsonStr) {
  const books = await listBooks();
  const { records, rejected, reset } = parseBackup(jsonStr, books);
  const result = await importWords(records);
  return { ...result, rejected, reset };
}

export function downloadJson(filename, jsonStr) {
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
