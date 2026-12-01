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
