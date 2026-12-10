import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearDB } from './helpers-db.js';
import { parseBackup, importBackup, previewImportData } from '../../src/lib/backup.js';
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

// --- تست‌های خلاصهٔ پیش از بازیابی (previewImportData) ---
function backupFile(words, over = {}) {
  return JSON.stringify({ app: 'langland', version: 1, exportedAt: '2026-06-01T00:00:00Z', words, ...over });
}

test('preview rejects invalid JSON and foreign files', () => {
  assert.equal(previewImportData('not-json').ok, false);
  assert.equal(previewImportData('{"app":"other"}').ok, false);
  assert.equal(previewImportData('{"app":"langland"}').ok, false);
});

test('preview summarizes additions, duplicates and context fields', () => {
  const str = backupFile([
    { term: 'look after', meaning: 'مواظب بودن', sentence: 'She looks after the kids.', bookTitle: 'Tom Sawyer' },
    { term: 'visitor', meaning: 'بازدیدکننده', sentence: '', bookTitle: '' },
    { term: '  ', meaning: '', sentence: '' }, // نادیده گرفته می‌شود
  ]);
  const s = previewImportData(str);
  assert.equal(s.ok, true);
  assert.equal(s.total, 3);
  assert.equal(s.addCount, 2);
  assert.equal(s.skipCount, 0);
  assert.equal(s.withMeaning, 2);
  assert.equal(s.withSentence, 1);
  assert.equal(s.withBook, 1);
  assert.deepEqual(s.sampleTerms, ['look after', 'visitor']);
  assert.equal(s.exportedAt, '2026-06-01T00:00:00Z');
});

test('preview detects duplicates against current words (same book match)', () => {
  const str = backupFile([
    { term: 'Look after', meaning: 'x', bookTitle: 'Tom Sawyer' },
    { term: 'brave', meaning: 'شجاع' },
    { term: 'brave', meaning: 'شجاع' }, // تکرار داخل خود فایل
  ]);
  const books = [{ id: 7, title: 'Tom Sawyer' }];
  const words = [{ term: 'look after', lookupKey: 'look after', bookId: 7 }];
  const s = previewImportData(str, { words, books });
  assert.equal(s.addCount, 1); // فقط brave افزوده می‌شود
  assert.equal(s.skipCount, 2); // یکی موجود + یکی تکرار داخل فایل
});

test('daily review goal is included in backup and restored, while consent is not transferred', async () => {
  const { loadSettings, setSetting } = await import('../../src/lib/db.js');
  const { exportBackup } = await import('../../src/lib/backup.js');
  await setSetting('dailyReviewGoal', 20);
  await setSetting('externalTranslationConsent', 'yes');
  const exported = JSON.parse(await exportBackup());
  assert.equal(exported.version, 2);
  assert.equal(exported.preferences.dailyReviewGoal, 20);
  assert.equal(exported.preferences.externalTranslationConsent, undefined);

  await importBackup(JSON.stringify({ app: 'langland', version: 2, words: [], preferences: { dailyReviewGoal: 10, externalTranslationConsent: 'no' } }));
  const settings = await loadSettings();
  assert.equal(settings.dailyReviewGoal, 10);
  assert.equal(settings.externalTranslationConsent, 'yes', 'existing device consent is left untouched');
});

test('backup preserves CEFR target and per-book manual/hide choices without breaking older backups', async () => {
  const { addBook, getBook, loadSettings, setSetting, updateBook } = await import('../../src/lib/db.js');
  const { exportBackup } = await import('../../src/lib/backup.js');
  const id = await addBook({ title: 'A sample novel', fileName: 'novel.epub', fileSize: 123, addedAt: NOW }, new Blob(['book']));
  await updateBook(id, { cefrLevelChoice: 'manual', manualCefrLevel: 'C1' });
  await setSetting('targetCefrLevel', 'B1');
  const exported = JSON.parse(await exportBackup());
  assert.equal(exported.preferences.targetCefrLevel, 'B1');
  assert.deepEqual(exported.preferences.bookLevelPreferences, [{
    title: 'A sample novel', fileName: 'novel.epub', fileSize: 123, choice: 'manual', manualLevel: 'C1',
  }]);

  await updateBook(id, { cefrLevelChoice: 'auto', manualCefrLevel: '' });
  await setSetting('targetCefrLevel', 'unset');
  await importBackup(JSON.stringify({ app: 'langland', version: 2, words: [], preferences: exported.preferences }));
  assert.equal((await getBook(id)).cefrLevelChoice, 'manual');
  assert.equal((await getBook(id)).manualCefrLevel, 'C1');
  assert.equal((await loadSettings()).targetCefrLevel, 'B1');

  const old = parseBackup(JSON.stringify({ app: 'langland', version: 2, words: [] }));
  assert.equal(old.preferences.targetCefrLevel, null);
  assert.deepEqual(old.preferences.bookLevelPreferences, []);
});

test('backup round-trip parser keeps source contexts and restores same-title books by filename', () => {
  const { records } = parseBackup(JSON.stringify({
    app: 'langland', version: 2,
    words: [{ term: 'bright', contexts: [
      { bookTitle: 'A', bookFileName: 'a.epub', sentence: 'A bright day.', chapter: 'chapter-1', cfi: 'epubcfi(/6/2)' },
      { bookTitle: 'A', bookFileName: 'a-copy.epub', sentence: 'A bright night.', chapter: 'chapter-2', cfi: 'epubcfi(/6/4)' },
    ] }],
  }), [{ id: 7, title: 'A', fileName: 'a.epub' }, { id: 8, title: 'A', fileName: 'a-copy.epub' }]);
  assert.equal(records[0].contexts.length, 2);
  assert.equal(records[0].contexts[0].sentence, 'A bright day.');
  assert.equal(records[0].contexts[0].chapter, 'chapter-1');
  assert.deepEqual(records[0].contexts.map((context) => context.bookId), [7, 8]);
});
