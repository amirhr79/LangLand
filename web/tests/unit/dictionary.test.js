import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { createDict } from '../../src/lib/dictCore.js';
import { normalizeTerm, stemCandidates } from '../../src/lib/text.js';

let dict;

test.before(() => {
  const compressed = readFileSync(new URL('../../../assets/dictionary.ll.gz', import.meta.url));
  dict = createDict(gunzipSync(compressed));
});

test('dictionary has expected entry count', () => {
  assert.ok(dict.entryCount > 70000, `entries=${dict.entryCount}`);
  assert.ok(dict.phraseCount > 5000, `phrases=${dict.phraseCount}`);
});

test('exact phrase look after', () => {
  const r = dict.lookup('look after');
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].kind, 'phrase');
  assert.ok(r.entries[0].meaning.includes('پرستاری'));
});

test('pronoun I resolves to من (not roman numeral)', () => {
  const r = dict.lookup('I');
  assert.equal(r.entries.length, 1);
  assert.ok(r.entries[0].meaning.includes('من'));
  assert.ok(r.entries[0].senses[0].g.includes('ضمیر'));
});

test('visitor has noun POS and correct meaning', () => {
  const r = dict.lookup('visitor');
  assert.equal(r.entries.length, 1);
  assert.ok(r.entries[0].senses[0].g.includes('اسم'));
  assert.ok(r.entries[0].meaning.includes('بازدید'));
});

test('goodbye and curious present', () => {
  assert.ok(dict.lookup('goodbye').entries.length);
  assert.ok(dict.lookup('curious').entries.length);
});

test('inflected form went resolves (direct or stem)', () => {
  const r = dict.lookup(normalizeTerm('went'));
  assert.ok(r.entries.length);
  assert.ok(['went', 'go'].includes(r.entries[0].term));
});

test('stem fallback for running', () => {
  assert.ok(stemCandidates('running').includes('run'));
  const r = dict.lookup('running');
  assert.ok(r.entries.length, 'running should resolve');
});

test('multiword split finds each word', () => {
  const r = dict.lookup('curious visitor');
  assert.equal(r.notFound.length, 0);
  assert.ok(r.entries.length >= 2);
});

test('inflected phrase looked after resolves to look after', () => {
  const r = dict.lookup('looked after');
  assert.ok(r.entries.length);
  assert.equal(r.entries[0].kind, 'phrase');
});

test('structured senses carry POS and multiple translations', () => {
  const r = dict.lookup('water');
  const e = r.entries[0];
  assert.ok(Array.isArray(e.senses));
  assert.ok(e.senses[0].tr.length >= 1);
  assert.ok(e.pron.length > 0);
});
