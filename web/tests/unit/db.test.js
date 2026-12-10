import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearDB, wordRecord, reviewedRecord } from './helpers-db.js';
import { getDB, addBook, addWord, deleteBook, listWords, addReview, recordReview, importWords, findWordForUser } from '../../src/lib/db.js';

beforeEach(clearDB);

test('database schema keeps existing stores and indexes reviews by timestamp', async () => {
  const db = await getDB();
  assert.ok(db.objectStoreNames.contains('books'));
  assert.ok(db.objectStoreNames.contains('words'));
  const tx = db.transaction('reviews');
  assert.ok(tx.store.indexNames.contains('by_reviewed_at'));
  await tx.done;
});

async function newBook(title) {
  const res = await addBook({ title, author: '', addedAt: Date.now() }, new Blob(['x']));
  return typeof res === 'object' ? res.id : res;
}

test('deleteBook moves words to "no book" (bookId 0)', async () => {
  const bookId = await newBook('A');
  await addWord(wordRecord({ bookId, term: 'run', lookupKey: 'run' }));
  await deleteBook(bookId);
  const words = await listWords();
  assert.equal(words.length, 1);
  assert.equal(words[0].bookId, 0);
});

test('deleteBook no longer fails when the same word already exists without a book', async () => {
  // قبلاً: ConstraintError و برگشت کل حذف
  const orphan = await addWord(wordRecord({ bookId: 0, meaning: '', sentence: '' }));
  const bookId = await newBook('A');
  const bookWord = await addWord(reviewedRecord({ bookId, meaning: 'دویدن', sentence: 'I run every day.' }));
  await addReview({ wordId: bookWord.id, rating: 3, reviewedAt: 1, state: 2, due: 2 });

  await deleteBook(bookId);

  const db = await getDB();
  assert.equal(await db.get('books', bookId), undefined, 'book deleted');
  const words = await listWords();
  assert.equal(words.length, 1, 'cards merged into one');
  const [w] = words;
  assert.equal(w.id, orphan.id);
  assert.equal(w.bookId, 0);
  assert.equal(w.reps, 4, 'more advanced review progress kept');
  assert.equal(w.meaning, 'دویدن');
  assert.equal(w.sentence, 'I run every day.');
  const reviews = await db.getAll('reviews');
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].wordId, orphan.id, 'review history moved to the surviving card');
});

test('deleting two books that share a word works', async () => {
  const a = await newBook('A');
  const b = await newBook('B');
  await addWord(wordRecord({ bookId: a }));
  await addWord(wordRecord({ bookId: b }));
  await deleteBook(a);
  await deleteBook(b);
  const words = await listWords();
  assert.equal(words.length, 1);
  assert.equal(words[0].bookId, 0);
});

test('recordReview saves card and review log together', async () => {
  const w = await addWord(wordRecord());
  await recordReview({ ...w, reps: 1, lastReview: 5, state: 1 }, { wordId: w.id, rating: 3, reviewedAt: 5, state: 1, due: 6 });
  const db = await getDB();
  assert.equal((await db.get('words', w.id)).reps, 1);
  assert.equal((await db.getAll('reviews')).length, 1);
});

test('findWordForUser consolidates legacy cross-book duplicates and moves review history', async () => {
  const a = await addWord(wordRecord({ bookId: 4, contexts: [{ bookId: 4, sentence: 'First source.', cfi: 'cfi-a' }] }));
  const b = await addWord(wordRecord({ bookId: 5, reps: 4, lastReview: 20, contexts: [{ bookId: 5, sentence: 'Second source.', cfi: 'cfi-b' }] }));
  await addReview({ wordId: a.id, rating: 2, reviewedAt: 10, state: 2, due: 11 });
  await addReview({ wordId: b.id, rating: 3, reviewedAt: 20, state: 2, due: 30 });
  const primary = await findWordForUser('run');
  assert.equal(primary.id, b.id);
  assert.equal((await listWords()).length, 1);
  assert.equal(primary.contexts.length, 2);
  const logs = await (await getDB()).getAll('reviews');
  assert.equal(logs.length, 2);
  assert.ok(logs.every((log) => log.wordId === primary.id));
});

test('importWords merges the same user word across books and keeps fresh contexts', async () => {
  const result = await importWords([
    wordRecord({ bookId: 1, contexts: [{ bookId: 1, bookTitle: 'A', sentence: 'A useful sentence.', cfi: 'cfi-a' }] }),
    wordRecord({ bookId: 2, contexts: [{ bookId: 2, bookTitle: 'B', sentence: 'A different real sentence.', cfi: 'cfi-b' }] }),
  ]);
  assert.equal(result.added, 1);
  assert.equal(result.merged, 1);
  const words = await listWords();
  assert.equal(words.length, 1);
  assert.equal(words[0].contexts.length, 2);
});

test('importWords is all-or-nothing', async () => {
  await assert.rejects(importWords([wordRecord({ term: 'a', lookupKey: 'a' }), { bad: true }]));
  assert.equal((await listWords()).length, 0, 'nothing written after a failure');
});
