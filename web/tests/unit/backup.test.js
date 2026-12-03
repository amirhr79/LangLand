import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearDB } from './helpers-db.js';
import { parseBackup, importBackup } from '../../src/lib/backup.js';
import { listWords } from '../../src/lib/db.js';
import { State } from '../../src/lib/fsrs.js';

beforeEach(clearDB);
const NOW = Date.UTC(2026, 5, 1);
const T = Date.UTC(2026, 0, 10);

function backup(words, extra = {}) {
  return JSON.stringify({ app: 'langland', version: 1, words, ...extra });
}
const reviewedCard = (extra = {}) => ({ state: 2, step: 0, stability: 10, difficulty: 5, due: T + 864e6, lastReview: T, reps: 3, lapses: 0, ...extra });

test('rejects files that are not LangLand backups or are newer', () => {
  assert.throws(() => parseBackup('not json'));
  assert.throws(() => parseBackup(JSON.stringify({ app: 'other', words: [] })));
  assert.throws(() => parseBackup(backup([], { version: 99 })), /جدیدتر/);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'langland', words: 'x' })));
});

test('keeps valid reviewed cards as they are', () => {
  const { records, rejected, reset } = parseBackup(backup([{ term: 'Run', meaning: 'دویدن', createdAt: T, card: reviewedCard() }]), [], NOW);
  assert.equal(rejected, 0);
  assert.equal(reset, 0);
  assert.equal(records[0].state, State.Review);
  assert.equal(records[0].stability, 10);
  assert.equal(records[0].due, T + 864e6);
  assert.equal(records[0].lookupKey, 'run');
});

test('invalid scheduling data resets the card instead of hiding it (NaN due)', () => {
  const { records, reset } = parseBackup(backup([{ term: 'run', createdAt: T, card: reviewedCard({ due: 'not-a-date' }) }]), [], NOW);
  assert.equal(reset, 1);
  assert.equal(records[0].state, State.New);
  assert.ok(Number.isFinite(records[0].due));
  assert.equal(records[0].due, NOW);
});

test('rows without a usable word are rejected and counted', () => {
  const { records, rejected } = parseBackup(backup([null, 5, { term: '' }, { term: '   ' }, { term: 'ok' }]), [], NOW);
  assert.equal(records.length, 1);
  assert.equal(rejected, 4);
});

test('Android-style unreviewed card (state 1, no lastReview) becomes New', () => {
  const { records } = parseBackup(backup([{ term: 'go', createdAt: T, card: { state: 1, due: T, lastReview: null } }]), [], NOW);
  assert.equal(records[0].state, State.New);
  assert.equal(records[0].due, T);
});

test('same word from two missing books is merged, not silently dropped', async () => {
  const json = backup([
    { term: 'run', meaning: '', sentence: 'From book A.', bookTitle: 'A', createdAt: T, card: { state: 1, lastReview: null, due: T } },
    { term: 'run', meaning: 'دویدن', sentence: 'From book B.', bookTitle: 'B', createdAt: T + 1, card: reviewedCard({ reps: 7 }) },
  ]);
  const result = await importBackup(json);
  assert.equal(result.added, 1);
  assert.equal(result.merged, 1);
  const words = await listWords();
  assert.equal(words.length, 1);
  assert.equal(words[0].reps, 7, 'review progress kept');
  assert.equal(words[0].meaning, 'دویدن');
});

test('importing the same backup twice does not duplicate words', async () => {
  const json = backup([{ term: 'run', createdAt: T, card: reviewedCard() }, { term: 'walk', createdAt: T, card: {} }]);
  await importBackup(json);
  const second = await importBackup(json);
  assert.equal(second.added, 0);
  assert.equal(second.skipped, 2);
  assert.equal((await listWords()).length, 2);
});
