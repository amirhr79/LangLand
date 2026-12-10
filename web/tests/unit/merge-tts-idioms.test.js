import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeWords, pickPrimary } from '../../src/lib/wordMerge.js';
import { pickEnglishVoice } from '../../src/lib/tts.js';
import { matchIdiomsInTokens } from '../../src/lib/dictCore.js';
import { stemCandidates } from '../../src/lib/text.js';

test('mergeWords keeps the more advanced card and fills empty fields', () => {
  const target = { id: 1, bookId: 0, lookupKey: 'x', reps: 0, meaning: '', sentence: 's1', createdAt: 5 };
  const other = { id: 2, bookId: 9, lookupKey: 'x', reps: 3, lastReview: 10, meaning: 'm', sentence: '', createdAt: 3, stability: 4 };
  const m = mergeWords(target, other);
  assert.equal(m.id, 1);
  assert.equal(m.bookId, 0);
  assert.equal(m.reps, 3);
  assert.equal(m.stability, 4);
  assert.equal(m.meaning, 'm');
  assert.equal(m.sentence, 's1', 'empty sentence filled from the other card');
  assert.equal(m.createdAt, 3);
  const withContexts = mergeWords(
    { ...target, contexts: [{ cfi: 'a', sentence: 'first', chapter: '1' }] },
    { ...other, contexts: [{ cfi: 'b', sentence: 'second', chapter: '2' }] },
  );
  assert.equal(withContexts.contexts.length, 2, 'merging cards preserves distinct book contexts');
  const contextsWithIdentity = mergeWords(
    { ...target, contexts: [{ bookId: 1, bookTitle: 'A', sentence: 'Same.', chapter: '1', cfi: 'same' }] },
    { ...other, contexts: [
      { bookId: 2, bookTitle: 'B', sentence: 'Same.', chapter: '1', cfi: 'same' },
      { bookId: 1, bookTitle: 'A', sentence: 'Same.', chapter: '1', cfi: 'same' },
    ] },
  );
  assert.equal(contextsWithIdentity.contexts.length, 2, 'book identity prevents collisions, exact repeats are deduplicated');
  assert.equal(contextsWithIdentity.contexts[0].bookId, 1);
  assert.equal(contextsWithIdentity.contexts[1].bookId, 2);
  assert.equal(pickPrimary({ reps: 1, lastReview: 1 }, { reps: 1, lastReview: 2 }).lastReview, 2);
});

test('pickEnglishVoice prefers on-device voices', () => {
  const voices = [
    { name: 'Cloud', lang: 'en-US', localService: false },
    { name: 'Local GB', lang: 'en-GB', localService: true },
    { name: 'Persian', lang: 'fa-IR', localService: true },
  ];
  assert.equal(pickEnglishVoice(voices).name, 'Local GB');
  assert.equal(pickEnglishVoice([...voices, { name: 'Local US', lang: 'en_US', localService: true }]).name, 'Local US');
  assert.equal(pickEnglishVoice([{ name: 'Cloud', lang: 'en-US', localService: false }]).name, 'Cloud');
  assert.equal(pickEnglishVoice([{ lang: 'fa' }]), null);
});

function trieOf(terms) {
  const root = { children: new Map(), idiom: null };
  for (const term of terms) {
    let node = root;
    for (const t of term.split(' ')) {
      if (!node.children.has(t)) node.children.set(t, { children: new Map(), idiom: null });
      node = node.children.get(t);
    }
    node.idiom = { term };
  }
  return root;
}

test('idiom matching follows both the literal and the stemmed branch', () => {
  const trie = trieOf(['sit tight', 'sitting pretty']);
  const tokens = 'we are sitting tight'.split(' ');
  const found = matchIdiomsInTokens(tokens, trie, stemCandidates);
  assert.deepEqual(found.map((f) => f.idiom.term), ['sit tight']);
  assert.equal(found[0].matched, 'sitting tight');
  const pretty = matchIdiomsInTokens('sitting pretty now'.split(' '), trie, stemCandidates);
  assert.deepEqual(pretty.map((f) => f.idiom.term), ['sitting pretty']);
});

test('idiom matching prefers the longest match', () => {
  const trie = trieOf(['look after', 'look after yourself']);
  const found = matchIdiomsInTokens('please look after yourself'.split(' '), trie, stemCandidates);
  assert.deepEqual(found.map((f) => f.idiom.term), ['look after yourself']);
});
