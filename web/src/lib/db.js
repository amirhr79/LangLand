import { openDB } from 'idb';
import { mergeWords, isSameCard } from './wordMerge.js';

const DB_NAME = 'langland-web';
const DB_VERSION = 2;

let dbPromise;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          const books = db.createObjectStore('books', { keyPath: 'id', autoIncrement: true });
          books.createIndex('addedAt', 'addedAt');
          db.createObjectStore('files', { keyPath: 'id' });
          const words = db.createObjectStore('words', { keyPath: 'id', autoIncrement: true });
          words.createIndex('by_book', 'bookId');
          words.createIndex('by_key', 'lookupKey');
          words.createIndex('by_due', 'due');
          words.createIndex('by_book_key', ['bookId', 'lookupKey'], { unique: true });
          const reviews = db.createObjectStore('reviews', { keyPath: 'id', autoIncrement: true });
          reviews.createIndex('by_word', 'wordId');
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (oldVersion < 2) transaction.objectStore('reviews').createIndex('by_reviewed_at', 'reviewedAt');
      },
    });
  }
  return dbPromise;
}

// ---------------------------------------------------------------- books ----

export async function listBooks() {
  const db = await getDB();
  const books = await db.getAll('books');
  return books.sort((a, b) => (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt));
}

export async function getBook(id) {
  const db = await getDB();
  return db.get('books', id);
}

export async function addBook(meta, epubBlob, coverBlob) {
  const db = await getDB();
  const tx = db.transaction(['books', 'files'], 'readwrite');
  const id = await tx.objectStore('books').add(meta);
  await tx.objectStore('files').put({ id, epub: epubBlob, cover: coverBlob || null });
  await tx.done;
  return id;
}

export async function getBookFile(id) {
  const db = await getDB();
  return db.get('files', id);
}

export async function updateBook(id, patch) {
  const db = await getDB();
  const tx = db.transaction('books', 'readwrite');
  const store = tx.objectStore('books');
  const book = await store.get(id);
  if (book) await store.put({ ...book, ...patch, id });
  await tx.done;
}

export async function deleteBook(id) {
  const db = await getDB();
  const tx = db.transaction(['books', 'files', 'words', 'reviews'], 'readwrite');
  await tx.objectStore('books').delete(id);
  await tx.objectStore('files').delete(id);
  const words = tx.objectStore('words');
  const reviews = tx.objectStore('reviews');
  // واژه‌های کتاب حفظ می‌شوند و به «بدون کتاب» (bookId=0) منتقل می‌شوند.
  // اگر همان واژه از قبل بدون کتاب وجود داشته باشد، ایندکس یکتای by_book_key
  // خطای ConstraintError می‌داد و کل حذف برگشت می‌خورد؛ حالا دو کارت ادغام می‌شوند.
  const bookWords = await words.index('by_book').getAll(IDBKeyRange.only(id));
  for (const word of bookWords) {
    const orphan = await words.index('by_book_key').get([0, word.lookupKey]);
    if (!orphan) {
      await words.put({ ...word, bookId: 0 });
      continue;
    }
    await words.put(mergeWords(orphan, word));
    await words.delete(word.id);
    // تاریخچهٔ مرور کارت حذف‌شده به کارت باقی‌مانده منتقل می‌شود
    let cursor = await reviews.index('by_word').openCursor(IDBKeyRange.only(word.id));
    while (cursor) {
      await cursor.update({ ...cursor.value, wordId: orphan.id });
      cursor = await cursor.continue();
    }
  }
  await tx.done;
}

// ---------------------------------------------------------------- words ----

export async function listWords() {
  const db = await getDB();
  const words = await db.getAll('words');
  return words.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getWord(id) {
  const db = await getDB();
  return db.get('words', id);
}

export async function findWord(bookId, lookupKey) {
  const db = await getDB();
  return db.getFromIndex('words', 'by_book_key', [bookId ?? 0, lookupKey]);
}

// واژه برای کاربر یکتا در نظر گرفته می‌شود؛ کارت پیشرفته‌تر برگردانده می‌شود.
// ایندکس by_key از قبل وجود دارد و جدول/ساختار موازی ایجاد نمی‌شود.
export async function findWordForUser(lookupKey) {
  const db = await getDB();
  const tx = db.transaction(['words', 'reviews'], 'readwrite');
  const words = tx.objectStore('words');
  const matches = await words.index('by_key').getAll(lookupKey);
  if (!matches.length) { await tx.done; return undefined; }
  matches.sort((a, b) => (b.reps || 0) - (a.reps || 0)
    || (b.lastReview || 0) - (a.lastReview || 0)
    || (a.createdAt || 0) - (b.createdAt || 0));
  const sourceContext = (word) => word.contexts?.length ? word.contexts : (word.bookId || word.sentence || word.cfi)
    ? [{ bookId: word.bookId ?? 0, bookTitle: word.bookTitle || '', chapter: word.chapter || '', sentence: word.sentence || '', cfi: word.cfi || null }]
    : [];
  let primary = { ...matches[0], contexts: sourceContext(matches[0]) };
  const reviews = tx.objectStore('reviews');
  for (const duplicate of matches.slice(1)) {
    primary = mergeWords(primary, { ...duplicate, contexts: sourceContext(duplicate) });
    await words.put(primary);
    await words.delete(duplicate.id);
    let cursor = await reviews.index('by_word').openCursor(IDBKeyRange.only(duplicate.id));
    while (cursor) {
      await cursor.update({ ...cursor.value, wordId: matches[0].id });
      cursor = await cursor.continue();
    }
  }
  await tx.done;
  return primary;
}

export async function wordsForBook(bookId) {
  const db = await getDB();
  return db.getAllFromIndex('words', 'by_book', bookId);
}

export async function addWord(word) {
  const db = await getDB();
  const record = { ...word, bookId: word.bookId ?? 0 };
  try {
    const id = await db.add('words', record);
    return { ...record, id };
  } catch (err) {
    if (err?.name === 'ConstraintError') {
      const existing = await findWord(record.bookId, record.lookupKey);
      if (existing) {
        const merged = mergeWords(existing, record);
        await db.put('words', merged);
        return merged;
      }
    }
    throw err;
  }
}

export async function updateWord(word) {
  const db = await getDB();
  await db.put('words', { ...word, bookId: word.bookId ?? 0 });
  return word;
}

export async function deleteWord(id) {
  const db = await getDB();
  const tx = db.transaction(['words', 'reviews'], 'readwrite');
  await tx.objectStore('words').delete(id);
  const reviews = tx.objectStore('reviews');
  let cursor = await reviews.index('by_word').openCursor(IDBKeyRange.only(id));
  while (cursor) { await cursor.delete(); cursor = await cursor.continue(); }
  await tx.done;
}

export async function dueWords(now = Date.now()) {
  const db = await getDB();
  const words = await db.getAllFromIndex('words', 'by_due', IDBKeyRange.upperBound(now));
  return words.sort((a, b) => a.due - b.due || a.createdAt - b.createdAt);
}

/**
 * ذخیرهٔ اتمیک نتیجهٔ مرور: کارت به‌روزشده و رکورد مرور در یک تراکنش.
 */
export async function recordReview(word, reviewLog) {
  const db = await getDB();
  const tx = db.transaction(['words', 'reviews'], 'readwrite');
  await tx.objectStore('words').put({ ...word, bookId: word.bookId ?? 0 });
  await tx.objectStore('reviews').add(reviewLog);
  await tx.done;
  return word;
}

/**
 * وارد کردن دسته‌ای واژه‌ها در یک تراکنش (همه یا هیچ).
 * واژهٔ تکراری حتی اگر در کتاب دیگری باشد با کارت موجود ادغام می‌شود؛
 * زمینه‌های کتابی تازه نگه داشته می‌شوند و پیشرفت مرور از دست نمی‌رود.
 */
export async function importWords(records) {
  const db = await getDB();
  const tx = db.transaction('words', 'readwrite');
  const store = tx.objectStore('words');
  const byBookKey = store.index('by_book_key');
  const byKey = store.index('by_key');
  const result = { added: 0, merged: 0, skipped: 0 };
  try {
    for (const record of records) {
      const rec = { ...record, bookId: record.bookId ?? 0 };
      if (typeof rec.lookupKey !== 'string' || !rec.lookupKey) throw new Error('رکورد واژه نامعتبر است');
      const existing = await byBookKey.get([rec.bookId, rec.lookupKey])
        || (await byKey.getAll(rec.lookupKey)).sort((a, b) => (b.reps || 0) - (a.reps || 0)
          || (b.lastReview || 0) - (a.lastReview || 0))[0];
      if (!existing) {
        await store.add(rec);
        result.added++;
      } else {
        const merged = mergeWords(existing, rec);
        const sameCard = isSameCard(existing, rec)
          && JSON.stringify(existing.contexts || []) === JSON.stringify(merged.contexts || []);
        if (sameCard) result.skipped++;
        else { await store.put(merged); result.merged++; }
      }
    }
  } catch (err) {
    // خطای هم‌زمان (مثلاً کلید نامعتبر) تراکنش را خودکار لغو نمی‌کند؛ صریحاً لغو می‌شود
    try { tx.abort(); } catch { /* already finished */ }
    await tx.done.catch(() => {});
    throw err;
  }
  await tx.done;
  return result;
}

export async function addReview(review) {
  const db = await getDB();
  return db.add('reviews', review);
}

export async function reviewsForWord(wordId) {
  const db = await getDB();
  return db.getAllFromIndex('reviews', 'by_word', wordId);
}

export async function listReviews() {
  const db = await getDB();
  const reviews = await db.getAll('reviews');
  return reviews.sort((a, b) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0));
}

// ------------------------------------------------------------- settings ----

export const DEFAULT_SETTINGS = {
  appTheme: 'dark',
  readerFontSize: 18,
  readerLineHeight: 1.7,
  readerTheme: 'dark',
  readerFlow: 'paginated',
  desiredRetention: 0.9,
  ttsEnabled: true,
  speechRate: 0.45,
  tourDone: false,
  tourSawMeaning: false,
  lastBackupAt: null,
  dailyReviewGoal: 0,
  externalTranslationConsent: 'unset',
  targetCefrLevel: 'unset',
};

export async function loadSettings() {
  const db = await getDB();
  const rows = await db.getAll('settings');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    appTheme: ['dark', 'light'].includes(map.appTheme) ? map.appTheme : DEFAULT_SETTINGS.appTheme,
    readerFontSize: Number(map.readerFontSize ?? DEFAULT_SETTINGS.readerFontSize),
    readerLineHeight: Math.min(2, Math.max(1.5, Number(map.readerLineHeight ?? DEFAULT_SETTINGS.readerLineHeight))),
    readerTheme: map.readerTheme ?? DEFAULT_SETTINGS.readerTheme,
    readerFlow: map.readerFlow ?? DEFAULT_SETTINGS.readerFlow,
    desiredRetention: Number(map.desiredRetention ?? DEFAULT_SETTINGS.desiredRetention),
    ttsEnabled: map.ttsEnabled !== 'false',
    speechRate: Number(map.speechRate ?? DEFAULT_SETTINGS.speechRate),
    tourDone: map.tourDone === 'true',
    tourSawMeaning: map.tourSawMeaning === 'true',
    lastBackupAt: map.lastBackupAt ? Number(map.lastBackupAt) : null,
    dailyReviewGoal: Math.max(0, Math.min(100, Number(map.dailyReviewGoal ?? DEFAULT_SETTINGS.dailyReviewGoal) || 0)),
    externalTranslationConsent: ['unset', 'yes', 'no'].includes(map.externalTranslationConsent) ? map.externalTranslationConsent : 'unset',
    targetCefrLevel: ['unset', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(map.targetCefrLevel) ? map.targetCefrLevel : 'unset',
  };
}

export async function setSetting(key, value) {
  const db = await getDB();
  await db.put('settings', { key, value: String(value) });
}
