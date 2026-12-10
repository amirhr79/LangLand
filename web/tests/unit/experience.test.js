import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clozeSentence, highlightTerm } from '../../src/views/review.js';
import { summarizeDifficulty } from '../../src/lib/epubDifficulty.js';

test('review prompt blanks only the target and escapes book content', () => {
  const html = clozeSentence('She was ready to accept it. <script>alert(1)</script>', 'ready');
  assert.ok(html.includes('She was <span class="fc-cloze" aria-label="جای خالی">_____</span> to accept it.'));
  assert.ok(!html.includes('ready'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
});

test('book examples highlight target text while escaping source text', () => {
  const html = highlightTerm('She is ready; ready to go. <img src=x>', 'ready');
  assert.equal((html.match(/<mark/g) || []).length, 2);
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('<img'));
});

test('difficulty estimate uses only unique sample terms, dictionary coverage and saved terms', () => {
  const vocab = Array.from({ length: 100 }, (_, i) => `word${String.fromCharCode(97 + i % 26)}${String.fromCharCode(97 + Math.floor(i / 26))}`);
  const sample = vocab.join(' ');
  const result = summarizeDifficulty(sample, ['wordaa', 'wordba'], ['wordca']);
  assert.equal(result.sampleWords, 100);
  assert.equal(result.unfamiliarWords, 97);
  assert.equal(result.ratio, 0.97);
  assert.equal(summarizeDifficulty('too short sample', []), null);
});
