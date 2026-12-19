import { openDB } from 'idb';
import { mergeWords, isSameCard } from './wordMerge.js';

const DB_NAME = 'langland-web';
const DB_VERSION = 3;
export const GENERAL_WORD_FOLDER_ID = 'system:general';
export const UNFILED_WORD_FOLDER_ID = 'system:unfiled';

function stableId() { return globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function folderNameKey(value) { return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase(); }
function makeFolder({ id = stableId(), name, type = 'custom', sourceBookKey = null, sourceBookTitle = '', sortOrder = 0 }) {
  const now = Date.now();
  return { id, name: String(name).trim().replace(/\s+/g, ' '), normalizedName: folderNameKey(name), type, ...(sourceBookKey ? { sourceBookKey } : {}), sourceBookTitle, sortOrder, createdAt: now, updatedAt: now };
}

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
        if (oldVersion < 3) {
          const folders = db.createObjectStore('wordFolders', { keyPath: 'id' });
          folders.createIndex('by_name', 'normalizedName');
          folders.createIndex('by_source_book', 'sourceBookKey', { unique: true });
          const memberships = db.createObjectStore('wordFolderMemberships', { keyPath: ['folderId', 'wordId'] });
          memberships.createIndex('by_folder', 'folderId');
          memberships.createIndex('by_word', 'wordId');
        }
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
  const id = await tx.objectStore('books').add({ ...meta, syncId: meta.syncId || stableId() });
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

export async function listWordFolders() {
  const db = await getDB();
  const folders = await db.getAll('wordFolders');
  return folders.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
}

export async function importWordFolders(records = []) {
  const db = await getDB();
  const tx = db.transaction('wordFolders', 'readwrite');
  const store = tx.objectStore('wordFolders');
  const aliases = new Map();
  for (const raw of records) {
    if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string' || !raw.name.trim()) continue;
    const name = raw.name.trim().replace(/\s+/g, ' ').slice(0, 80);
    const normalizedName = folderNameKey(name);
    let existing = await store.get(raw.id);
    if (!existing && raw.sourceBookKey) existing = await store.index('by_source_book').get(raw.sourceBookKey);
    if (!existing && raw.type !== 'book') existing = await store.index('by_name').get(normalizedName);
    if (existing) aliases.set(raw.id, existing.id);
    else {
      const folder = { ...raw, name, normalizedName, type: ['system', 'book', 'custom'].includes(raw.type) ? raw.type : 'custom', updatedAt: Date.now() };
      if (typeof raw.sourceBookKey !== 'string' || !raw.sourceBookKey) delete folder.sourceBookKey;
      await store.put(folder);
      aliases.set(raw.id, folder.id);
    }
  }
  await tx.done;
  return aliases;
}

export async function ensureGeneralWordFolder() {
  const db = await getDB();
  const existing = await db.get('wordFolders', GENERAL_WORD_FOLDER_ID);
  if (existing) return existing;
  const folder = makeFolder({ id: GENERAL_WORD_FOLDER_ID, name: 'واژه‌های عمومی', type: 'system', sortOrder: -1 });
  try { await db.add('wordFolders', folder); } catch (error) { if (error?.name !== 'ConstraintError') throw error; }
  return db.get('wordFolders', GENERAL_WORD_FOLDER_ID);
}

export async function createWordFolder(name) {
  const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > 80) throw new Error('نام پوشه باید بین ۱ تا ۸۰ نویسه باشد.');
  const db = await getDB();
  const tx = db.transaction('wordFolders', 'readwrite');
  const store = tx.objectStore('wordFolders');
  const existing = await store.index('by_name').get(folderNameKey(cleaned));
  if (existing) { await tx.done; return existing; }
  const folder = makeFolder({ name: cleaned });
  await store.add(folder);
  await tx.done;
  return folder;
}

export async function ensureBookWordFolder(bookId, title = '') {
  const db = await getDB();
  const tx = db.transaction(['books', 'wordFolders'], 'readwrite');
  const books = tx.objectStore('books');
  const book = await books.get(Number(bookId));
  if (!book) { await tx.done; return null; }
  const syncId = book.syncId || stableId();
  if (!book.syncId) await books.put({ ...book, syncId });
  const sourceBookKey = `book:${syncId}`;
  const folders = tx.objectStore('wordFolders');
  let folder = await folders.index('by_source_book').get(sourceBookKey);
  if (!folder) {
    folder = makeFolder({ name: title || book.title || 'واژه‌های کتاب', type: 'book', sourceBookKey, sourceBookTitle: title || book.title || '' });
    await folders.add(folder);
  } else if (title && title !== folder.sourceBookTitle) {
    folder = { ...folder, name: title, normalizedName: folderNameKey(title), sourceBookTitle: title, updatedAt: Date.now() };
    await folders.put(folder);
  }
  await tx.done;
  return folder;
}

export async function wordFolderIds(wordId) {
  const db = await getDB();
  const rows = await db.getAllFromIndex('wordFolderMemberships', 'by_word', Number(wordId));
  return rows.map((row) => row.folderId);
}

export async function listWordFolderMemberships() {
  const db = await getDB();
  return db.getAll('wordFolderMemberships');
}

export async function linkWordToFolders(wordId, folderIds = []) {
  const db = await getDB();
  const tx = db.transaction(['words', 'wordFolders', 'wordFolderMemberships'], 'readwrite');
  if (!await tx.objectStore('words').get(Number(wordId))) { await tx.done; return []; }
  const folderStore = tx.objectStore('wordFolders');
  const membershipStore = tx.objectStore('wordFolderMemberships');
  const linked = [];
  for (const folderId of new Set(folderIds.filter(Boolean))) {
    if (await folderStore.get(folderId)) {
      await membershipStore.put({ folderId, wordId: Number(wordId), createdAt: Date.now() });
      linked.push(folderId);
    }
  }
  await tx.done;
  return linked;
}

export async function renameWordFolder(folderId, name) {
  if (folderId === GENERAL_WORD_FOLDER_ID) throw new Error('نام پوشهٔ واژه‌های عمومی قابل تغییر نیست.');
  const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > 80) throw new Error('نام پوشه باید بین ۱ تا ۸۰ نویسه باشد.');
  const db = await getDB();
  const tx = db.transaction('wordFolders', 'readwrite');
  const store = tx.objectStore('wordFolders');
  const folder = await store.get(folderId);
  if (!folder || folder.type !== 'custom') throw new Error('این پوشه قابل تغییر نیست.');
  const duplicate = await store.index('by_name').get(folderNameKey(cleaned));
  if (duplicate && duplicate.id !== folderId) throw new Error('پوشه‌ای با این نام از قبل وجود دارد.');
  await store.put({ ...folder, name: cleaned, normalizedName: folderNameKey(cleaned), updatedAt: Date.now() });
  await tx.done;
}

export async function deleteWordFolder(folderId) {
  if (folderId === GENERAL_WORD_FOLDER_ID) throw new Error('پوشهٔ واژه‌های عمومی قابل حذف نیست.');
  const db = await getDB();
  const tx = db.transaction(['wordFolders', 'wordFolderMemberships'], 'readwrite');
  const folderStore = tx.objectStore('wordFolders');
  const folder = await folderStore.get(folderId);
  if (!folder || folder.type !== 'custom') throw new Error('فقط پوشه‌های شخصی قابل حذف هستند.');
  let cursor = await tx.objectStore('wordFolderMemberships').index('by_folder').openCursor(IDBKeyRange.only(folderId));
  while (cursor) { await cursor.delete(); cursor = await cursor.continue(); }
  await folderStore.delete(folderId);
  await tx.done;
}

export async function wordFolderCounts(words) {
  const db = await getDB();
  const memberships = await db.getAll('wordFolderMemberships');
  const counts = new Map();
  for (const row of memberships) counts.set(row.folderId, (counts.get(row.folderId) || 0) + 1);
  const assigned = new Set(memberships.map((row) => Number(row.wordId)));
  counts.set(UNFILED_WORD_FOLDER_ID, words.reduce((total, word) => total + (assigned.has(Number(word.id)) ? 0 : 1), 0));
  return counts;
}

export async function wordsInFolder(folderId) {
  const db = await getDB();
  if (folderId === UNFILED_WORD_FOLDER_ID) {
    const [words, rows] = await Promise.all([db.getAll('words'), db.getAll('wordFolderMemberships')]);
    const assigned = new Set(rows.map((row) => Number(row.wordId)));
    return words.filter((word) => !assigned.has(Number(word.id)));
  }
  const rows = await db.getAllFromIndex('wordFolderMemberships', 'by_folder', folderId);
  const words = await Promise.all(rows.map((row) => db.get('words', Number(row.wordId))));
  return words.filter(Boolean);
}

export async function assignWordToFolders(wordId, folderIds) {
  const db = await getDB();
  const tx = db.transaction(['words', 'wordFolders', 'wordFolderMemberships'], 'readwrite');
  const word = await tx.objectStore('words').get(Number(wordId));
  if (!word) { await tx.done; return; }
  const folders = tx.objectStore('wordFolders');
  const memberships = tx.objectStore('wordFolderMemberships');
  let cursor = await memberships.index('by_word').openCursor(IDBKeyRange.only(Number(wordId)));
  while (cursor) { await cursor.delete(); cursor = await cursor.continue(); }
  const ids = [...new Set(folderIds.filter(Boolean))];
  let assigned = false;
  for (const folderId of ids) if (await folders.get(folderId)) { await memberships.put({ folderId, wordId: Number(wordId), createdAt: Date.now() }); assigned = true; }
  if (!assigned && await folders.get(GENERAL_WORD_FOLDER_ID)) await memberships.put({ folderId: GENERAL_WORD_FOLDER_ID, wordId: Number(wordId), createdAt: Date.now() });
  await tx.done;
}

export async function deleteBook(id) {
  const db = await getDB();
  const tx = db.transaction(['books', 'files', 'words', 'reviews', 'wordFolderMemberships'], 'readwrite');
  await tx.objectStore('books').delete(id);
  await tx.objectStore('files').delete(id);
  const words = tx.objectStore('words');
  const reviews = tx.objectStore('reviews');
  const memberships = tx.objectStore('wordFolderMemberships');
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
    let membershipCursor = await memberships.index('by_word').openCursor(IDBKeyRange.only(Number(word.id)));
    while (membershipCursor) {
      await memberships.put({ ...membershipCursor.value, wordId: Number(orphan.id) });
      await membershipCursor.delete();
      membershipCursor = await membershipCursor.continue();
    }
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
  const tx = db.transaction(['words', 'reviews', 'wordFolderMemberships'], 'readwrite');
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
  const memberships = tx.objectStore('wordFolderMemberships');
  for (const duplicate of matches.slice(1)) {
    primary = mergeWords(primary, { ...duplicate, contexts: sourceContext(duplicate) });
    await words.put(primary);
    await words.delete(duplicate.id);
    let membershipCursor = await memberships.index('by_word').openCursor(IDBKeyRange.only(duplicate.id));
    while (membershipCursor) {
      await memberships.put({ ...membershipCursor.value, wordId: matches[0].id });
      await membershipCursor.delete();
      membershipCursor = await membershipCursor.continue();
    }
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
  const { folderIds: selectedFolderIds = [], ...wordData } = word;
  const record = { ...wordData, bookId: word.bookId ?? 0 };
  const requestedFolders = [...new Set(selectedFolderIds)];
  if (!requestedFolders.length && record.bookId > 0) {
    const contextBooks = [...new Set([record.bookId, ...(record.contexts || []).map((context) => Number(context.bookId)).filter((id) => id > 0)])];
    for (const bookId of contextBooks) {
      const context = (record.contexts || []).find((item) => Number(item.bookId) === bookId);
      const folder = await ensureBookWordFolder(bookId, context?.bookTitle || record.bookTitle);
      if (folder) requestedFolders.push(folder.id);
    }
  }
  if (!requestedFolders.length) requestedFolders.push((await ensureGeneralWordFolder()).id);
  try {
    const tx = db.transaction(['words', 'wordFolders', 'wordFolderMemberships'], 'readwrite');
    const id = await tx.objectStore('words').add(record);
    const folderStore = tx.objectStore('wordFolders');
    const membershipStore = tx.objectStore('wordFolderMemberships');
    for (const folderId of requestedFolders) if (await folderStore.get(folderId)) await membershipStore.put({ folderId, wordId: id, createdAt: Date.now() });
    await tx.done;
    return { ...record, id, folderIds: requestedFolders };
  } catch (err) {
    if (err?.name === 'ConstraintError') {
      const existing = await findWord(record.bookId, record.lookupKey);
      if (existing) {
        const merged = mergeWords(existing, record);
        await db.put('words', merged);
        await linkWordToFolders(merged.id, requestedFolders);
        return merged;
      }
    }
    throw err;
  }
}

export async function updateWord(word) {
  const db = await getDB();
  const { folderIds, ...wordData } = word;
  await db.put('words', { ...wordData, bookId: word.bookId ?? 0 });
  if (Array.isArray(folderIds)) await assignWordToFolders(word.id, folderIds);
  return word;
}

export async function deleteWord(id) {
  const db = await getDB();
  const tx = db.transaction(['words', 'reviews', 'wordFolderMemberships'], 'readwrite');
  await tx.objectStore('words').delete(id);
  let membership = await tx.objectStore('wordFolderMemberships').index('by_word').openCursor(IDBKeyRange.only(Number(id)));
  while (membership) { await membership.delete(); membership = await membership.continue(); }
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
  const tx = db.transaction(['words', 'wordFolders', 'wordFolderMemberships'], 'readwrite');
  const store = tx.objectStore('words');
  const folderStore = tx.objectStore('wordFolders');
  const memberships = tx.objectStore('wordFolderMemberships');
  const byBookKey = store.index('by_book_key');
  const byKey = store.index('by_key');
  const result = { added: 0, merged: 0, skipped: 0 };
  try {
    for (const record of records) {
      const { folderIds = [], preserveUnfiled = false, ...recordData } = record;
      const rec = { ...recordData, bookId: record.bookId ?? 0 };
      if (typeof rec.lookupKey !== 'string' || !rec.lookupKey) throw new Error('رکورد واژه نامعتبر است');
      const existing = await byBookKey.get([rec.bookId, rec.lookupKey])
        || (await byKey.getAll(rec.lookupKey)).sort((a, b) => (b.reps || 0) - (a.reps || 0)
          || (b.lastReview || 0) - (a.lastReview || 0))[0];
      if (!existing) {
        const id = await store.add(rec);
        const targetFolderIds = folderIds.length ? folderIds : (preserveUnfiled ? [] : [(await folderStore.get(GENERAL_WORD_FOLDER_ID)) ? GENERAL_WORD_FOLDER_ID : null].filter(Boolean));
        let assigned = false;
        for (const folderId of targetFolderIds) if (await folderStore.get(folderId)) { await memberships.put({ folderId, wordId: id, createdAt: Date.now() }); assigned = true; }
        if (!assigned && !preserveUnfiled && await folderStore.get(GENERAL_WORD_FOLDER_ID)) await memberships.put({ folderId: GENERAL_WORD_FOLDER_ID, wordId: id, createdAt: Date.now() });
        result.added++;
      } else {
        const merged = mergeWords(existing, rec);
        const sameCard = isSameCard(existing, rec)
          && JSON.stringify(existing.contexts || []) === JSON.stringify(merged.contexts || []);
        if (sameCard) result.skipped++;
        else { await store.put(merged); result.merged++; }
        for (const folderId of folderIds) if (await folderStore.get(folderId)) await memberships.put({ folderId, wordId: existing.id, createdAt: Date.now() });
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

export async function getLibrarySummary() {
  const db = await getDB();
  const [books, words, reviews] = await Promise.all([
    db.count('books'), db.count('words'), db.count('reviews'),
  ]);
  return { books, words, reviews };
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
  onboardingPrompted: false,
  onboardingDone: false,
  onboardingStep: 0,
  onboardingSignals: '',
  lastBackupAt: null,
  dailyReviewGoal: 0,
  externalTranslationConsent: 'unset',
  targetCefrLevel: 'unset',
  leitnerFolderView: 'grid',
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
    onboardingPrompted: map.onboardingPrompted === 'true',
    onboardingDone: map.onboardingDone === 'true',
    onboardingStep: Math.max(0, Math.floor(Number(map.onboardingStep ?? 0) || 0)),
    onboardingSignals: typeof map.onboardingSignals === 'string' ? map.onboardingSignals : '',
    lastBackupAt: map.lastBackupAt ? Number(map.lastBackupAt) : null,
    dailyReviewGoal: Math.max(0, Math.min(100, Number(map.dailyReviewGoal ?? DEFAULT_SETTINGS.dailyReviewGoal) || 0)),
    externalTranslationConsent: ['unset', 'yes', 'no'].includes(map.externalTranslationConsent) ? map.externalTranslationConsent : 'unset',
    targetCefrLevel: ['unset', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(map.targetCefrLevel) ? map.targetCefrLevel : 'unset',
    leitnerFolderView: ['grid', 'list'].includes(map.leitnerFolderView) ? map.leitnerFolderView : DEFAULT_SETTINGS.leitnerFolderView,
  };
}

export async function setSetting(key, value) {
  const db = await getDB();
  await db.put('settings', { key, value: String(value) });
}
