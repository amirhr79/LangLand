import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearDB, wordRecord, reviewedRecord } from './helpers-db.js';
import { getDB, addBook, addWord, deleteBook, listWords, addReview, recordReview, importWords } from '../../src/lib/db.js';

beforeEach(clearDB);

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

test('importWords is all-or-nothing', async () => {
  await assert.rejects(importWords([wordRecord({ term: 'a', lookupKey: 'a' }), { bad: true }]));
  assert.equal((await listWords()).length, 0, 'nothing written after a failure');
});
