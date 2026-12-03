import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { createDict } from '../../src/lib/dictCore.js';
import { normalizeTerm, stemCandidates } from '../../src/lib/text.js';
import { MAGPIE_IDIOM_TERMS } from '../../src/lib/idioms-magpie.js';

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

test('curated idioms include both figurative and literal meanings', () => {
  const success = dict.lookup('break a leg');
  assert.equal(success.entries.length, 1);
  assert.equal(success.entries[0].kind, 'idiom');
  assert.ok(success.entries[0].meaning.includes('موفق باشی'));
  assert.equal(success.entries[0].literal, 'پایت را بشکن');

  const study = dict.lookup('hit the books');
  assert.equal(study.entries.length, 1);
  assert.equal(study.entries[0].kind, 'idiom');
  assert.ok(study.entries[0].meaning.includes('با جدیت درس'));
  assert.equal(study.entries[0].literal, 'به کتاب‌ها ضربه‌زدن');
  assert.equal(dict.idiomTermCount, 675, `supported idiom count=${dict.idiomTermCount}`);
  assert.equal(dict.idiomCount, 50, `new idiom entries beyond the base dictionary=${dict.idiomCount}`);
});

test('all MAGPIE terms resolve with an approximate Persian word-by-word gloss', () => {
  assert.equal(MAGPIE_IDIOM_TERMS.length, 585);
  for (const term of MAGPIE_IDIOM_TERMS) {
    const entry = dict.lookup(term).entries[0];
    assert.equal(entry?.kind, 'idiom', `${term} should resolve as an idiom`);
    assert.equal(entry.literalApprox, true, `${term} should mark its gloss approximate`);
    assert.ok(entry.literal, `${term} should have a literal gloss`);
    assert.doesNotMatch(entry.literal, /[A-Za-z]/, `${term} gloss should not leak untranslated English`);
  }
});

test('corpus-backed idioms use the base Persian sense and mark literal glosses as approximate', () => {
  const exact = dict.lookup('in the long run');
  assert.equal(exact.entries.length, 1);
  assert.equal(exact.entries[0].kind, 'idiom');
  assert.ok(exact.entries[0].senses[0].tr[0].includes('درازمدت'));
  assert.equal(exact.entries[0].literalApprox, true);
  assert.ok(exact.entries[0].literal.length > 0);

  const inSentence = dict.lookup('It will pay off in the long run.');
  assert.equal(inSentence.entries.length, 1);
  assert.equal(inSentence.entries[0].term, 'in the long run');
});

test('idioms are recognized inside selected sentences and inflected forms', () => {
  const sentence = dict.lookup('I need to hit the books tonight.');
  assert.equal(sentence.entries.length, 1);
  assert.equal(sentence.entries[0].term, 'hit the books');
  assert.equal(sentence.entries[0].kind, 'idiom');

  const inflected = dict.lookup('She is hitting the books this week.');
  assert.equal(inflected.entries.length, 1);
  assert.equal(inflected.entries[0].term, 'hit the books');
  assert.equal(inflected.entries[0].via, 'hitting the books');
});

test('idiom aliases and multiple idioms in a selection are resolved', () => {
  const pulled = dict.lookup('He pulled your leg');
  assert.equal(pulled.entries.length, 1);
  assert.equal(pulled.entries[0].kind, 'idiom');
  assert.equal(pulled.entries[0].term, "pull someone's leg");

  const several = dict.lookup('It was a piece of cake, but hit the books and spill the beans.');
  assert.equal(several.entries.length, 3);
  assert.ok(several.entries.every((entry) => entry.kind === 'idiom'));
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
