import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clozeSentence, highlightTerm } from '../../src/views/review.js';
import { summarizeDifficulty, summarizeCefrSample, spreadSampleIndices, isCefrAnalysisCurrent } from '../../src/lib/epubDifficulty.js';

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

test('CEFR sampling spreads section positions across the spine', () => {
  assert.deepEqual(spreadSampleIndices(5, 8), [0, 1, 2, 3, 4]);
  assert.deepEqual(spreadSampleIndices(100, 8), [0, 14, 28, 42, 57, 71, 85, 99]);
});

test('CEFR estimate requires multiple sections and reports sample confidence plus signals', () => {
  const sections = Array.from({ length: 4 }, (_, index) => ({
    index: index * 3,
    text: Array.from({ length: 18 }, () => 'The curious traveler walked across the quiet village before sunrise and watched the river flow beside old stone houses.').join(' '),
  }));
  const vocabulary = new Set(sections.flatMap((section) => section.text.toLowerCase().match(/[a-z]+/g)));
  const estimate = summarizeCefrSample({ sections, knownWords: vocabulary, totalSpineSections: 20, analyzedTokenShare: 1 });
  assert.ok(estimate.recommendation.label.startsWith('بین ') || estimate.recommendation.label.startsWith('حدود '));
  assert.match(estimate.recommendation.badgeLabel, /^تخمین (?:[A-C][12]–[A-C][12]|[A-C][12])$/);
  assert.equal(estimate.confidence.value, 'medium');
  assert.equal(estimate.confidence.label, 'نمونهٔ تقریباً کافی');
  assert.equal(estimate.signals.sampleSections, 4);
  assert.equal(estimate.signals.totalSpineSections, 20);
  assert.ok(estimate.signals.averageSentenceWords > 0);
  assert.ok(estimate.reason.length > 0);
  assert.equal(summarizeCefrSample({ sections: sections.slice(0, 1), knownWords: vocabulary }), null);
});

test('transient CEFR errors remain eligible for retry until the third failed attempt', () => {
  assert.equal(isCefrAnalysisCurrent({ cefrEstimateStatus: 'error', cefrAnalysisAttempts: 1 }), false);
  assert.equal(isCefrAnalysisCurrent({ cefrEstimateStatus: 'error', cefrAnalysisAttempts: 2 }), false);
  assert.equal(isCefrAnalysisCurrent({ cefrEstimateStatus: 'insufficient', cefrAnalysisAttempts: 3, cefrAnalysisVersion: 1 }), true);
  assert.equal(isCefrAnalysisCurrent({ cefrEstimateStatus: 'ready', cefrAnalysisVersion: 1 }), true);
});

test('unexamined vocabulary in word-rich books does not count as unfamiliar', () => {
  const common = 'The traveler walked beside the quiet river and watched old houses in morning light.';
  const analyzedWords = new Set(common.toLowerCase().match(/[a-z]+/g));
  const knownWords = new Set(analyzedWords);
  const sections = Array.from({ length: 4 }, (_, index) => ({
    index,
    text: Array.from({ length: 30 }, (_, sentence) => {
      const suffix = `${String.fromCharCode(97 + Math.floor(sentence / 26))}${String.fromCharCode(97 + sentence % 26)}`;
      return common.replace('traveler', `rareword${index}${suffix}`);
    }).join(' '),
  }));
  const estimate = summarizeCefrSample({
    sections,
    knownWords,
    analyzedWords,
    analyzedTokenShare: 0.65,
  });
  assert.ok(estimate);
  assert.equal(estimate.signals.unfamiliarShare, 0);
  assert.equal(estimate.signals.dictionaryCoverage, 1);
  assert.equal(estimate.signals.analyzedTokenShare, 0.65);
  assert.equal(estimate.confidence.value, 'low');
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
