import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { createEnDict } from '../../src/lib/enDictCore.js';
import { createDict, openLld2 } from '../../src/lib/dictCore.js';
import { buildEnglishDictionary } from '../../scripts/build-english-wordnet.mjs';

let enDict;

test.before(() => {
  const compressed = readFileSync(new URL('../../../assets/dictionary-en.ll.gz', import.meta.url));
  enDict = createEnDict(gunzipSync(compressed));
});

test('english dictionary has the expected entry count', () => {
  assert.ok(enDict.entryCount > 100000, `entries=${enDict.entryCount}`);
});

test('an exact word returns English definitions with part of speech', () => {
  const result = enDict.lookup('water');
  assert.equal(result.entries.length, 1);
  const entry = result.entries[0];
  assert.equal(entry.kind, 'en');
  assert.ok(entry.senses.length >= 1);
  assert.ok(entry.senses.every((sense) => sense.def.length > 0));
  assert.ok(entry.senses.every((sense) => /^[a-z]+$/.test(sense.g[0])));
  assert.ok(entry.definition.length > 0);
});

test('definitions never contain raw XML entities', () => {
  for (const term of ['water', "can't", 'and/or']) {
    for (const entry of enDict.lookup(term).entries) {
      for (const sense of entry.senses) {
        assert.doesNotMatch(sense.def, /&(amp|lt|gt|quot|apos|#\d+);/, `${term} leaked an XML entity`);
      }
    }
  }
});

test('inflected forms fall back to their base form', () => {
  const result = enDict.lookup('running');
  assert.ok(result.entries.length >= 1);
  assert.ok(['running', 'run'].includes(result.entries[0].term));
  assert.equal(result.entries[0].via === null || result.entries[0].via === 'running', true);
});

test('multiword queries report the words that were not found', () => {
  const result = enDict.lookup('water zzzznotaword');
  assert.equal(result.notFound.length, 1);
  assert.equal(result.notFound[0], 'zzzznotaword');
  assert.ok(result.entries.length >= 1);
});

test('empty queries do not touch the dictionary', () => {
  const result = enDict.lookup('   ');
  assert.equal(result.query, '');
  assert.equal(result.entries.length, 0);
});

test('both dictionaries share the same container reader', () => {
  const persian = openLld2(gunzipSync(readFileSync(new URL('../../../assets/dictionary.ll.gz', import.meta.url))));
  assert.ok(persian.entryCount > 70000);
  assert.ok(persian.phraseCount > 5000);
  assert.equal(createDict(gunzipSync(readFileSync(new URL('../../../assets/dictionary.ll.gz', import.meta.url)))).entryCount, persian.entryCount);
});

test('the generator refuses to run without an input path', () => {
  assert.throws(() => buildEnglishDictionary({}), /inputPath/);
});
