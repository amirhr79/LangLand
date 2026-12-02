import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTerm, stemCandidates, extractSentence, splitSentences, formatInterval, dueLabel, faDigits, meaningLines } from '../../src/lib/text.js';

test('normalizeTerm lowercases, trims, strips edge punctuation', () => {
  assert.equal(normalizeTerm('  Street  '), 'street');
  assert.equal(normalizeTerm('"Hello!"'), 'hello');
  assert.equal(normalizeTerm('don\u2019t'), "don't");
  assert.equal(normalizeTerm('well\u2013known'), 'well-known');
  assert.equal(normalizeTerm('،street،'), 'street');
});

test('stemCandidates handles plurals, -ed, -ing, irregulars', () => {
  assert.ok(stemCandidates('cats').includes('cat'));
  assert.ok(stemCandidates('cities').includes('city'));
  assert.ok(stemCandidates('wolves').includes('wolf'));
  assert.ok(stemCandidates('stopped').includes('stop'));
  assert.ok(stemCandidates('making').includes('make'));
  assert.ok(stemCandidates('running').includes('run'));
  assert.ok(stemCandidates('went').includes('go'));
  assert.ok(stemCandidates('children').includes('child'));
  assert.ok(stemCandidates('happily').includes('happy'));
});

test('splitSentences protects abbreviations', () => {
  const s = splitSentences('Mr. Smith went home. He slept.');
  assert.equal(s.length, 2);
  assert.ok(s[0].startsWith('Mr. Smith'));
});

test('extractSentence finds containing sentence', () => {
  const page = 'Mr. Sherlock Holmes lives at 221B Baker Street, in the middle of London. My story begins one morning. I heard a knock.';
  const s = extractSentence(page, 'middle of London');
  assert.ok(s.startsWith('Mr. Sherlock Holmes'));
  assert.ok(s.endsWith('London.'));
});

test('extractSentence falls back to selection', () => {
  assert.equal(extractSentence('Hello world.', 'nonexistent'), 'nonexistent');
  assert.equal(extractSentence('', 'word'), 'word');
});

test('formatInterval Persian units', () => {
  assert.equal(formatInterval(10 * 60 * 1000), '۱۰ دقیقه');
  assert.equal(formatInterval(5 * 3600 * 1000), '۵ ساعت');
  assert.equal(formatInterval(3 * 86400 * 1000), '۳ روز');
  assert.equal(formatInterval(60 * 86400 * 1000), '۲ ماه');
});

test('dueLabel', () => {
  const now = Date.UTC(2026, 0, 1, 12);
  assert.equal(dueLabel(now, { isNew: true, now }), 'جدید');
  assert.equal(dueLabel(now, { now }), 'آمادهٔ مرور');
  assert.equal(dueLabel(now + 3 * 86400 * 1000, { now }), '۳ روز');
});

test('faDigits and meaningLines', () => {
  assert.equal(faDigits(123), '۱۲۳');
  assert.deepEqual(meaningLines('الف، ب، '), ['الف', 'ب']);
});
