import { openDB } from 'idb';

const DB_NAME = 'langland-web';
const DB_VERSION = 1;

let dbPromise;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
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
  const tx = db.transaction(['books', 'files', 'words'], 'readwrite');
  await tx.objectStore('books').delete(id);
  await tx.objectStore('files').delete(id);
  const words = tx.objectStore('words');
  const idx = words.index('by_book');
  let cursor = await idx.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.update({ ...cursor.value, bookId: 0 });
    cursor = await cursor.continue();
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
      if (existing) return existing;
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
  readerFontSize: 18,
  readerLineHeight: 1.7,
  readerTheme: 'sepia',
  readerFlow: 'paginated',
  desiredRetention: 0.9,
  ttsEnabled: true,
  speechRate: 0.45,
  tourDone: false,
  tourSawMeaning: false,
  lastBackupAt: null,
};

export async function loadSettings() {
  const db = await getDB();
  const rows = await db.getAll('settings');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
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
  };
}

export async function setSetting(key, value) {
  const db = await getDB();
  await db.put('settings', { key, value: String(value) });
}
