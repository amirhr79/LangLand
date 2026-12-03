import { listWords, listBooks, findWord, addWord } from './db.js';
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
      bookTitle: w.bookTitle || (w.bookId ? titles.get(w.bookId) ?? null : null),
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

// خلاصهٔ تغییراتِ بازیابی پیش از اعمال — خالص و بدون دسترسی به دیتابیس.
// خروجی: { ok:false, error } یا { ok:true, total, addCount, skipCount, withMeaning, withSentence, withBook, sampleTerms, exportedAt }
export function previewImportData(jsonStr, { words: existingWords = [], books: existingBooks = [] } = {}) {
  let data;
  try {
    data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
  } catch {
    return { ok: false, error: 'فایل JSON معتبر نیست.' };
  }
  if (!data || data.app !== 'langland') {
    return { ok: false, error: 'فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).' };
  }
  if (!Array.isArray(data.words)) return { ok: false, error: 'فایل پشتیبان معتبر نیست.' };

  const titles = new Map(existingBooks.map((b) => [b.title, b.id]));
  const existingKeys = new Set(existingWords.map((w) => `${w.bookId ?? 0}|${w.lookupKey ?? normalizeTerm(w.term)}`));
  let addCount = 0;
  let skipCount = 0;
  let withMeaning = 0;
  let withSentence = 0;
  let withBook = 0;
  const sampleTerms = [];
  for (const item of data.words) {
    if (!item || typeof item !== 'object') continue;
    const term = String(item.term ?? '').trim();
    if (!term) continue;
    const bookId = item.bookTitle && titles.has(item.bookTitle) ? titles.get(item.bookTitle) : 0;
    const key = `${bookId}|${normalizeTerm(term)}`;
    if (existingKeys.has(key)) { skipCount++; continue; }
    existingKeys.add(key);
    addCount++;
    if (String(item.meaning ?? '').trim()) withMeaning++;
    if (String(item.sentence ?? '').trim()) withSentence++;
    if (item.bookTitle) withBook++;
    if (sampleTerms.length < 5) sampleTerms.push(term);
  }
  return { ok: true, total: data.words.length, addCount, skipCount, withMeaning, withSentence, withBook, sampleTerms, exportedAt: data.exportedAt ?? null };
}

export async function importBackup(jsonStr) {
  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    throw new Error('فایل JSON معتبر نیست.');
  }
  if (!data || data.app !== 'langland') {
    throw new Error('فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).');
  }
  if (!Array.isArray(data.words)) throw new Error('فایل پشتیبان معتبر نیست.');
  const books = await listBooks();
  let count = 0;
  for (const item of data.words) {
    if (!item || typeof item !== 'object') continue;
    const term = String(item.term ?? '').trim();
    if (!term) continue;
    const key = normalizeTerm(term);
    let bookId = 0;
    if (item.bookTitle) {
      const book = books.find((b) => b.title === item.bookTitle);
      if (book) bookId = book.id;
    }
    const existing = await findWord(bookId, key);
    if (existing) continue;
    const card = item.card || {};
    const createdAt = Number(item.createdAt ?? Date.now());
    const lastReview = card.lastReview != null ? Number(card.lastReview) : null;
    const state = lastReview == null ? State.New : Number(card.state ?? 1);
    await addWord({
      bookId,
      term,
      lookupKey: key,
      meaning: String(item.meaning ?? ''),
      sentence: String(item.sentence ?? ''),
      bookTitle: item.bookTitle ? String(item.bookTitle) : '',
      cfi: item.cfi ?? null,
      createdAt,
      state,
      step: card.step != null ? Number(card.step) : 0,
      stability: card.stability != null ? Number(card.stability) : null,
      difficulty: card.difficulty != null ? Number(card.difficulty) : null,
      due: Number(card.due ?? createdAt),
      lastReview,
      reps: Number(card.reps ?? 0),
      lapses: Number(card.lapses ?? 0),
      elapsedDays: 0,
      scheduledDays: 0,
    });
    count++;
  }
  return count;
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
