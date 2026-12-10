import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clozeSentence, highlightTerm } from '../../src/views/review.js';
import { summarizeDifficulty, summarizeCefrSample, spreadSampleIndices, isCefrAnalysisCurrent, cefrFriendlyLabel, cefrUserLabel, compareCefrLevel, sampleVocabularyByFrequency } from '../../src/lib/epubDifficulty.js';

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

test('CEFR levels have friendly Persian labels for cards, selectors, and comparisons', () => {
  const codes = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  assert.deepEqual(codes.map(cefrUserLabel), ['خیلی ساده', 'ساده', 'متوسط', 'نسبتاً سخت', 'سخت', 'خیلی سخت']);
  assert.equal(cefrFriendlyLabel({ startLevel: 'A2', endLevel: 'A2' }), 'ساده');
  assert.equal(cefrFriendlyLabel({ startLevel: 'B1', endLevel: 'B2' }), 'متوسط تا نسبتاً سخت');
  assert.match(compareCefrLevel({ startLevel: 'C1', endLevel: 'C2' }, 'B1').message, /متوسط — B1/);
});

test('CEFR estimate requires multiple sections and reports sample confidence plus signals', () => {
  const sections = Array.from({ length: 4 }, (_, index) => ({
    index: index * 3,
    text: Array.from({ length: 18 }, () => 'The curious traveler walked across the quiet village before sunrise and watched the river flow beside old stone houses.').join(' '),
  }));
  const vocabulary = new Set(sections.flatMap((section) => section.text.toLowerCase().match(/[a-z]+/g)));
  const estimate = summarizeCefrSample({ sections, knownWords: vocabulary, totalSpineSections: 20, analyzedTokenShare: 1 });
  assert.ok(estimate.recommendation.label.startsWith('بین ') || estimate.recommendation.label.startsWith('حدود '));
  assert.ok(estimate.recommendation.badgeLabel.startsWith('تخمین '));
  assert.equal(estimate.recommendation.badgeLabel, `تخمین ${cefrFriendlyLabel(estimate.recommendation)}`);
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

test('frequency-stratified vocabulary detects hard prose and keeps limited familiar prose simple', () => {
  const countTokens = (sections) => {
    const counts = new Map();
    for (const section of sections) {
      for (const word of section.text.toLowerCase().match(/[a-z]+/g) || []) counts.set(word, (counts.get(word) || 0) + 1);
    }
    return counts;
  };
  const hardSections = Array.from({ length: 4 }, (_, sectionIndex) => ({
    index: sectionIndex,
    text: Array.from({ length: 20 }, (_, sentenceIndex) => {
      const rareTerms = Array.from({ length: 18 }, (_, wordIndex) => {
        const ordinal = sectionIndex * 360 + sentenceIndex * 18 + wordIndex;
        const first = String.fromCharCode(97 + Math.floor(ordinal / 676) % 26);
        const second = String.fromCharCode(97 + Math.floor(ordinal / 26) % 26);
        const third = String.fromCharCode(97 + ordinal % 26);
        return `obscurelexeme${first}${second}${third}`;
      }).join(' ');
      return `Although the ${rareTerms} render the phenomenon remarkably intricate and conceptually ambiguous, because the epistemological framework demands unusually nuanced interpretation, while the narrator considers contradictory implications, whereas the conventional account omits essential distinctions.`;
    }).join(' '),
  }));
  const hardCounts = countTokens(hardSections);
  const hardLayers = sampleVocabularyByFrequency(hardCounts);
  const chosen = hardLayers.flatMap((layer) => [...layer.sampledWords]);
  assert.ok(chosen.length <= 500);
  assert.ok(hardLayers.length > 1);
  assert.ok(hardLayers.every((layer) => layer.sampledWords.size <= 100));
  assert.ok(hardLayers.some((layer) => layer.index > 0 && layer.sampledWords.size > 0));
  const commonWords = new Set('although the render phenomenon remarkably intricate and conceptually ambiguous because epistemological framework demands unusually nuanced interpretation while narrator considers contradictory implications whereas conventional account omits essential distinctions'.split(' '));
  const hardEstimate = summarizeCefrSample({
    sections: hardSections,
    knownWords: commonWords,
    analyzedWordLayers: hardLayers,
    analyzedTokenShare: chosen.reduce((sum, word) => sum + (hardCounts.get(word) || 0), 0) / [...hardCounts.values()].reduce((sum, count) => sum + count, 0),
    analyzedUniqueWords: chosen.length,
  });
  assert.ok(hardEstimate.score >= 4);
  assert.ok(['C1', 'C2'].includes(hardEstimate.recommendation.startLevel) || ['C1', 'C2'].includes(hardEstimate.recommendation.endLevel));
  assert.ok(hardEstimate.signals.dictionaryCoverage < 1);

  const simpleText = 'The child reads a book and walks home each day.';
  const simpleSections = Array.from({ length: 4 }, (_, index) => ({ index, text: Array.from({ length: 20 }, () => simpleText).join(' ') }));
  const simpleCounts = countTokens(simpleSections);
  const simpleLayers = sampleVocabularyByFrequency(simpleCounts);
  const simpleVocabulary = new Set(simpleCounts.keys());
  const simpleEstimate = summarizeCefrSample({
    sections: simpleSections,
    knownWords: simpleVocabulary,
    analyzedWordLayers: simpleLayers,
    analyzedTokenShare: 1,
    analyzedUniqueWords: simpleVocabulary.size,
  });
  assert.ok(simpleEstimate.score < 1.5);
  assert.ok(['A1', 'A2'].includes(simpleEstimate.recommendation.startLevel));
  assert.equal(simpleEstimate.signals.dictionaryCoverage, 1);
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
