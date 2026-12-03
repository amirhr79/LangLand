import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewImportData } from '../../src/lib/backup.js';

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
