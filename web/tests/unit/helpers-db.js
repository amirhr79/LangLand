// پایگاه دادهٔ IndexedDB شبیه‌سازی‌شده برای تست‌ها (fake-indexeddb)
import 'fake-indexeddb/auto';
import { getDB } from '../../src/lib/db.js';

export async function clearDB() {
  const db = await getDB();
  const stores = ['books', 'files', 'words', 'reviews', 'settings'];
  const tx = db.transaction(stores, 'readwrite');
  await Promise.all(stores.map((s) => tx.objectStore(s).clear()));
  await tx.done;
}

const DAY = 86400000;
export function wordRecord(extra = {}) {
  const now = Date.UTC(2026, 0, 1);
  return {
    bookId: 0, term: 'run', lookupKey: 'run', meaning: '', sentence: '', cfi: null,
    createdAt: now, state: 0, step: 0, stability: null, difficulty: null,
    due: now, lastReview: null, reps: 0, lapses: 0, elapsedDays: 0, scheduledDays: 0,
    ...extra,
  };
}
export function reviewedRecord(extra = {}) {
  const now = Date.UTC(2026, 0, 10);
  return wordRecord({ state: 2, stability: 12, difficulty: 5, lastReview: now, due: now + 12 * DAY, reps: 4, ...extra });
}
