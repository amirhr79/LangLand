// A deliberately heuristic, offline estimate from several EPUB sections.
// The current bundled dictionary is not CEFR-graded; never present this as an
// official CEFR rating or as a measure of the reader's own proficiency.
import JSZip from 'jszip';
import { dictionaryLookup, waitDictionaryReady } from './dictionary.js';
import { getBook, listWords, updateBook } from './db.js';
import { normalizeTerm } from './text.js';

const ANALYSIS_VERSION = 1;
const MAX_SAMPLE_SECTIONS = 8;
const MAX_HTML_BYTES = 320_000;
const MAX_CHARS_PER_SECTION = 6_000;
const MAX_SAMPLE_CHARS = MAX_SAMPLE_SECTIONS * MAX_CHARS_PER_SECTION;
const MAX_ANALYZED_WORDS = 500;
const MAX_IDIOM_SENTENCES = 40;
const MIN_SAMPLE_SECTIONS = 2;
const MIN_SAMPLE_TOKENS = 500;
const MIN_SAMPLE_SENTENCES = 15;

export const CEFR_LEVELS = [
  { code: 'A1', title: 'مقدماتی', userLabel: 'خیلی ساده', description: 'جمله‌ها و واژه‌های بسیار ساده و روزمره' },
  { code: 'A2', title: 'پایه', userLabel: 'ساده', description: 'متن‌های کوتاه دربارهٔ موضوع‌های آشنا و جمله‌های نسبتاً ساده' },
  { code: 'B1', title: 'متوسط', userLabel: 'متوسط', description: 'متن پیوسته دربارهٔ موضوع‌های آشنا، با واژگان و ساختار متنوع‌تر' },
  { code: 'B2', title: 'متوسط رو به بالا', userLabel: 'نسبتاً سخت', description: 'متن پیچیده‌تر، واژگان گسترده‌تر و جمله‌های دشوارتر' },
  { code: 'C1', title: 'پیشرفته', userLabel: 'سخت', description: 'متن بلند و پیچیده، زبان ادبی یا انتزاعی و گاهی معنای ضمنی' },
  { code: 'C2', title: 'تسلط بسیار بالا', userLabel: 'خیلی سخت', description: 'متن بسیار ظریف، فشرده یا سبک‌مند که درک لحن و تفاوت‌های معنایی آن دشوار است' },
];

export function cefrUserLabel(code) {
  return CEFR_LEVELS.find((level) => level.code === code)?.userLabel || code;
}

export function cefrFriendlyLabel(recommendation) {
  if (!recommendation?.startLevel) return '';
  const start = cefrUserLabel(recommendation.startLevel);
  const end = cefrUserLabel(recommendation.endLevel);
  return start === end ? start : `${start} تا ${end}`;
}

const WORDS = /[a-z]+(?:['’-][a-z]+)?/g;
const CLAUSE_MARKERS = /\b(?:although|because|while|whereas|unless|if|when|which|who|whom|whose|that|since|despite|however|therefore|moreover|nevertheless|whenever|wherever)\b/i;
const ARCHAIC_MARKERS = /\b(?:thou|thee|thy|thine|hath|hast|doth|dost|wherefore|whence|ere|ye|methinks|nay)\b/gi;
const CONTRACTION_MARKERS = /\b[a-z]+['’](?:t|re|ve|ll|d|m)\b/gi;
const LEVEL_INDEX = new Map(CEFR_LEVELS.map((level, index) => [level.code, index]));

function local(el) { return el.localName || el.nodeName.split(':').pop(); }
function all(root, name) { return [...root.getElementsByTagName('*')].filter((el) => local(el) === name); }
function tokensOf(text) { return String(text || '').toLowerCase().match(WORDS) || []; }
function pathJoin(base, href) {
  const parts = base ? base.split('/') : [];
  for (const p of decodeURIComponent(href || '').split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop(); else parts.push(p);
  }
  return parts.join('/');
}

/** Select evenly spaced spine positions, not just the introduction and chapter one. */
export function spreadSampleIndices(sectionCount, maxSections = MAX_SAMPLE_SECTIONS) {
  const count = Math.max(0, Math.floor(Number(sectionCount) || 0));
  const limit = Math.max(1, Math.floor(Number(maxSections) || 1));
  if (count <= limit) return Array.from({ length: count }, (_, index) => index);
  if (limit === 1) return [Math.floor((count - 1) / 2)];
  return [...new Set(Array.from({ length: limit }, (_, index) => Math.round(index * (count - 1) / (limit - 1))))];
}

function sentenceList(text) {
  return (String(text || '').match(/[^.!?]+(?:[.!?]+|$)/g) || [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => tokensOf(sentence).length >= 3);
}

function countRegex(text, regex) {
  return (String(text || '').match(regex) || []).length;
}

function mean(values) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0; }
function stddev(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

// These ordinal buckets are internal heuristics only, not CEFR cut scores.
function bucket(value, cutoffs) {
  let score = 0;
  while (score < cutoffs.length && value >= cutoffs[score]) score++;
  return score;
}

function sectionMetrics(section, knownWords, idiomSentenceCount = 0, idiomSentenceSampleCount = 0, analyzedWordLayers = null) {
  const terms = tokensOf(section.text);
  const sentences = sentenceList(section.text);
  const sentenceLengths = sentences.map((sentence) => tokensOf(sentence).length);
  const termCounts = new Map();
  for (const term of terms) termCounts.set(term, (termCounts.get(term) || 0) + 1);
  const layers = analyzedWordLayers || [{
    words: new Set(termCounts.keys()),
    sampledWords: new Set(termCounts.keys()),
  }];
  let weightedUnfamiliarity = 0;
  let weightedTokenMass = 0;
  let assessedTokens = 0;
  let knownTokens = 0;
  for (const layer of layers) {
    let layerTokenMass = 0;
    let sampledTokenMass = 0;
    let sampledKnownTokens = 0;
    for (const [term, count] of termCounts) {
      if (layer.words.has(term)) layerTokenMass += count;
      if (layer.sampledWords.has(term)) {
        sampledTokenMass += count;
        if (knownWords.has(term)) sampledKnownTokens += count;
      }
    }
    if (!sampledTokenMass) continue;
    const unfamiliarShareLayer = 1 - sampledKnownTokens / sampledTokenMass;
    weightedUnfamiliarity += unfamiliarShareLayer * layerTokenMass;
    weightedTokenMass += layerTokenMass;
    assessedTokens += sampledTokenMass;
    knownTokens += sampledKnownTokens;
  }
  const unfamiliarShare = weightedTokenMass ? weightedUnfamiliarity / weightedTokenMass : 0;
  const dictionaryCoverage = assessedTokens ? knownTokens / assessedTokens : null;
  const averageSentenceWords = mean(sentenceLengths);
  const longSentenceShare = sentences.length
    ? sentenceLengths.filter((length) => length >= 25).length / sentences.length : 0;
  const complexSentenceShare = sentences.length
    ? sentences.filter((sentence) => CLAUSE_MARKERS.test(sentence)).length / sentences.length : 0;
  const sampledIdiomRate = idiomSentenceSampleCount
    ? idiomSentenceCount / idiomSentenceSampleCount : 0;
  const lexicalScore = bucket(unfamiliarShare, [0.05, 0.12, 0.22, 0.35, 0.50]);
  const sentenceScore = bucket(averageSentenceWords, [9, 13, 18, 24, 32]);
  const clauseScore = bucket(complexSentenceShare, [0.05, 0.12, 0.22, 0.35, 0.50]);
  const idiomScore = bucket(sampledIdiomRate, [0.01, 0.03, 0.06, 0.10, 0.18]);
  const score = lexicalScore * 0.50 + sentenceScore * 0.25 + clauseScore * 0.15 + idiomScore * 0.10;
  return {
    sectionIndex: section.index,
    tokenCount: terms.length,
    sentenceCount: sentences.length,
    unfamiliarShare,
    dictionaryCoverage,
    assessedTokens,
    knownTokens,
    averageSentenceWords,
    longSentenceShare,
    complexSentenceShare,
    idiomSentenceCount,
    score,
  };
}

function recommendationForScore(score, confidence) {
  const rounded = clamp(Math.round(score), 0, CEFR_LEVELS.length - 1);
  if (confidence === 'high' && Math.abs(score - rounded) <= 0.30) {
    const level = CEFR_LEVELS[rounded];
    return { kind: 'around', startLevel: level.code, endLevel: level.code, label: `حدود ${level.code}`, badgeLabel: `تخمین ${level.userLabel}` };
  }
  let lower = clamp(Math.floor(score), 0, CEFR_LEVELS.length - 1);
  let upper = clamp(Math.ceil(score), 0, CEFR_LEVELS.length - 1);
  if (lower === upper) {
    if (lower === 0) upper = 1;
    else if (lower === CEFR_LEVELS.length - 1) lower--;
    else if (score <= 2.5) lower--;
    else upper++;
  }
  return {
    kind: 'range',
    startLevel: CEFR_LEVELS[lower].code,
    endLevel: CEFR_LEVELS[upper].code,
    label: `بین ${CEFR_LEVELS[lower].code} و ${CEFR_LEVELS[upper].code}`,
    badgeLabel: `تخمین ${CEFR_LEVELS[lower].userLabel} تا ${CEFR_LEVELS[upper].userLabel}`,
  };
}

function confidenceForSample(sectionMetricsList, totalTokens, analyzedShare) {
  const count = sectionMetricsList.length;
  const variation = stddev(sectionMetricsList.map((item) => item.score));
  if (count >= 6 && totalTokens >= 1_500 && variation <= 0.55 && analyzedShare >= 0.85) {
    return { value: 'high', label: 'نمونهٔ کافی', reason: `${count} بخشِ پراکنده و سیگنال‌های نسبتاً هم‌سو بررسی شد.` };
  }
  if (count >= 4 && totalTokens >= 900 && variation <= 1.15 && analyzedShare >= 0.70) {
    return { value: 'medium', label: 'نمونهٔ تقریباً کافی', reason: `${count} بخش بررسی شد، اما نمونه یا نشانه‌ها هنوز کمی تفاوت دارند.` };
  }
  return { value: 'low', label: 'نمونهٔ ناکافی', reason: `فقط ${count} بخشِ قابل استفاده یا نمونه/نشانه‌های کم‌ثبات‌تری در دسترس بود.` };
}

/** Pure analysis layer, separately testable from EPUB parsing and browser dictionary APIs. */
export function summarizeCefrSample({ sections, knownWords = new Set(), analyzedWordLayers = null, idiomHitsBySection = new Map(), totalSpineSections = 0, poetryMarkup = false, analyzedTokenShare = 1, analyzedUniqueWords = 0 }) {
  const usable = (sections || []).filter((section) => section?.text);
  const allTokens = usable.flatMap((section) => tokensOf(section.text));
  const allSentences = usable.flatMap((section) => sentenceList(section.text));
  if (usable.length < MIN_SAMPLE_SECTIONS || allTokens.length < MIN_SAMPLE_TOKENS || allSentences.length < MIN_SAMPLE_SENTENCES) return null;

  const analyzedShare = clamp(Number(analyzedTokenShare) || 0, 0, 1);
  const sectionMetricsList = usable.map((section) => {
    const idiom = idiomHitsBySection.get(section.index) || { hits: 0, sampled: 0 };
    return sectionMetrics(section, knownWords, idiom.hits, idiom.sampled, analyzedWordLayers);
  });
  const score = mean(sectionMetricsList.map((item) => item.score));
  const unfamiliarShare = mean(sectionMetricsList.map((item) => item.unfamiliarShare));
  const assessedTokens = sectionMetricsList.reduce((sum, item) => sum + item.assessedTokens, 0);
  const knownTokens = sectionMetricsList.reduce((sum, item) => sum + item.knownTokens, 0);
  const coverage = assessedTokens ? knownTokens / assessedTokens : null;
  const averageSentenceWords = mean(sectionMetricsList.map((item) => item.averageSentenceWords));
  const longSentenceShare = mean(sectionMetricsList.map((item) => item.longSentenceShare));
  const complexSentenceShare = mean(sectionMetricsList.map((item) => item.complexSentenceShare));
  const idiomSentenceCount = sectionMetricsList.reduce((sum, item) => sum + item.idiomSentenceCount, 0);
  const highVariation = stddev(sectionMetricsList.map((item) => item.score));
  const confidence = confidenceForSample(sectionMetricsList, allTokens.length, analyzedShare);
  const recommendation = recommendationForScore(score, confidence.value);

  const archaicCount = countRegex(allTokens.join(' '), ARCHAIC_MARKERS);
  const contractionCount = countRegex(allTokens.join(' '), CONTRACTION_MARKERS);
  const styleNotes = [];
  if (poetryMarkup) styleNotes.push('در ساختار EPUB نشانه‌گذاریِ شعر/بندهای منظوم دیده شد؛ این به‌تنهایی دشواری ادبی را ثابت نمی‌کند.');
  if (archaicCount >= 3) styleNotes.push('چند واژهٔ کهن یا ادبی دیده شد؛ ممکن است متن تاریخی/ادبی باشد.');
  if (contractionCount >= Math.max(5, allTokens.length * 0.015)) styleNotes.push('صورت‌های کوتاه‌شده و گفتاری در متن دیده شد.');
  if (idiomSentenceCount > 0) styleNotes.push(`${idiomSentenceCount} جملهٔ نمونه دست‌کم یک اصطلاحِ شناخته‌شده در دیکشنری داشت.`);
  if (!styleNotes.length) styleNotes.push('سبک شاعرانه، کلاسیک، تاریخی یا محاوره‌ای از این نمونه به‌طور قابل‌اعتماد تشخیص داده نمی‌شود.');

  const reasons = [];
  if (unfamiliarShare >= 0.20) reasons.push('سهم واژه‌های نمونه‌شدهٔ پیدا‌نشده در دیکشنری آفلاین نسبتاً بالاست');
  else if (coverage != null && coverage >= 0.88) reasons.push('بخش بزرگی از واژه‌های نمونه‌شده در دیکشنری آفلاین پیدا شد');
  if (averageSentenceWords >= 20 || longSentenceShare >= 0.25) reasons.push('جمله‌های بلند در نمونه دیده شد');
  if (complexSentenceShare >= 0.20) reasons.push('جمله‌های دارای پیوندهای وابسته‌ساز دیده شد');
  if (idiomSentenceCount > 0) reasons.push('چند اصطلاح شناخته‌شده در نمونه پیدا شد');
  const reason = reasons.slice(0, 2).join('؛ ') || 'نشانه‌های واژگانی و جمله‌ای در محدودهٔ ساده‌ترِ نمونه بودند';

  return {
    analysisVersion: ANALYSIS_VERSION,
    recommendation,
    score,
    confidence: { ...confidence, reason: confidence.reason, sectionVariation: highVariation },
    reason,
    styleNotes,
    signals: {
      sampleSections: usable.length,
      totalSpineSections,
      sampleTokens: allTokens.length,
      sampleSentences: allSentences.length,
      dictionaryCoverage: coverage,
      unfamiliarShare,
      analyzedTokenShare: analyzedShare,
      analyzedUniqueWords,
      averageSentenceWords,
      longSentenceShare,
      complexSentenceShare,
      knownIdiomSentences: idiomSentenceCount,
    },
  };
}

// Kept for older callers/tests and for migration compatibility with existing stored estimates.
export function summarizeDifficulty(sampleText, dictionaryKnown, savedTerms = []) {
  const tokens = String(sampleText || '').toLowerCase().match(WORDS) || [];
  const unique = [...new Set(tokens)].filter((word) => word.length > 1).slice(0, 240);
  if (unique.length < 80 || String(sampleText).trim().length < 400) return null;
  const saved = new Set(savedTerms.map(normalizeTerm));
  const known = new Set(dictionaryKnown);
  const unfamiliar = unique.filter((word) => !known.has(word) && !saved.has(word)).length;
  return { sampleWords: unique.length, unfamiliarWords: unfamiliar, ratio: unfamiliar / unique.length };
}

function cleanedSectionText(doc) {
  doc.querySelectorAll('script,style,nav,header,footer,aside,form,[role="doc-toc"]').forEach((node) => node.remove());
  doc.querySelectorAll('*').forEach((node) => {
    const labels = `${node.id || ''} ${typeof node.className === 'string' ? node.className : ''} ${node.getAttribute('epub:type') || ''}`;
    if (/(^|[\s_-])(toc|contents|titlepage|title-page|copyright|colophon|frontmatter|front-matter)([\s_-]|$)/i.test(labels)) node.remove();
  });
  const raw = doc.body?.innerText || doc.body?.textContent || '';
  return raw.split(/[\r\n]+/).map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line
    && !/^(contents|table of contents|copyright|all rights reserved|isbn(?:[-: ]|$)|published by|publisher:|printed in |cover design|www\.)/i.test(line)).join(' ').replace(/\s+/g, ' ').trim();
}

async function extractBookSample(blob) {
  const zip = await JSZip.loadAsync(blob);
  const container = zip.file('META-INF/container.xml');
  if (!container) return { sections: [], totalSpineSections: 0, poetryMarkup: false };
  const cdoc = new DOMParser().parseFromString(await container.async('text'), 'application/xml');
  const opfPath = all(cdoc, 'rootfile')[0]?.getAttribute('full-path');
  const opfEntry = opfPath && zip.file(opfPath);
  if (!opfEntry) return { sections: [], totalSpineSections: 0, poetryMarkup: false };
  const opf = new DOMParser().parseFromString(await opfEntry.async('text'), 'application/xml');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const manifest = new Map(all(opf, 'item').map((item) => [item.getAttribute('id'), item]));
  const spine = all(opf, 'itemref').filter((item) => item.getAttribute('linear') !== 'no');
  const selectedIndices = spreadSampleIndices(spine.length);
  const sections = [];
  let totalChars = 0;
  let poetryMarkup = false;
  for (const index of selectedIndices) {
    if (totalChars >= MAX_SAMPLE_CHARS) break;
    const item = manifest.get(spine[index]?.getAttribute('idref'));
    if (!item || !/xhtml|html/i.test(item.getAttribute('media-type') || '')) continue;
    const entry = zip.file(pathJoin(base, item.getAttribute('href')));
    const declared = entry?._data?.uncompressedSize;
    if (!entry || (Number.isFinite(declared) && declared > MAX_HTML_BYTES)) continue;
    let html;
    try { html = await entry.async('text'); } catch { continue; }
    if (html.length > MAX_HTML_BYTES) continue;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const node of doc.querySelectorAll('[class],[id]')) {
      const labels = `${node.id || ''} ${typeof node.className === 'string' ? node.className : ''} ${node.getAttribute('epub:type') || ''}`;
      if (/(^|[\s_-])(poem|poetry|verse|stanza)([\s_-]|$)/i.test(labels)) { poetryMarkup = true; break; }
    }
    const text = cleanedSectionText(doc);
    if (!text) continue;
    const remaining = MAX_SAMPLE_CHARS - totalChars;
    const bounded = text.slice(0, Math.min(MAX_CHARS_PER_SECTION, remaining));
    if (bounded.length < 120) continue;
    sections.push({ index, text: bounded });
    totalChars += bounded.length;
  }
  return { sections, totalSpineSections: spine.length, poetryMarkup };
}

function countTokensByWord(sections) {
  const counts = new Map();
  let total = 0;
  for (const section of sections) {
    section.tokenCounts = new Map();
    for (const token of tokensOf(section.text)) {
      total++;
      counts.set(token, (counts.get(token) || 0) + 1);
      section.tokenCounts.set(token, (section.tokenCounts.get(token) || 0) + 1);
    }
  }
  return { counts, total };
}

function spreadItems(items, maxItems) {
  if (items.length <= maxItems) return items;
  if (maxItems <= 1) return [items[Math.floor((items.length - 1) / 2)]];
  return [...new Set(Array.from({ length: maxItems }, (_, index) => items[Math.round(index * (items.length - 1) / (maxItems - 1))]))];
}

/** Spread a fixed lookup budget across frequency ranks instead of only checking common words. */
export function sampleVocabularyByFrequency(wordCounts, maxPerLayer = Math.floor(MAX_ANALYZED_WORDS / 5)) {
  const ranked = [...wordCounts.entries()].sort((a, b) => b[1] - a[1]);
  const rankRanges = [[0, 100], [100, 300], [300, 700], [700, 1_500], [1_500, Infinity]];
  return rankRanges.flatMap(([start, end], index) => {
    const entries = ranked.slice(start, end);
    if (!entries.length) return [];
    const sampledWords = new Set(spreadItems(entries, Math.min(entries.length, maxPerLayer)).map(([word]) => word));
    return [{
      index,
      words: new Set(entries.map(([word]) => word)),
      sampledWords,
      tokenMass: entries.reduce((sum, [, count]) => sum + count, 0),
    }];
  });
}

export async function estimateAndStoreDifficulty(bookId, blob) {
  try {
    const sample = await extractBookSample(blob);
    const tokenData = countTokensByWord(sample.sections);
    const sentences = sample.sections.flatMap((section) => sentenceList(section.text).map((text) => ({ sectionIndex: section.index, text })));
    if (sample.sections.length < MIN_SAMPLE_SECTIONS || tokenData.total < MIN_SAMPLE_TOKENS || sentences.length < MIN_SAMPLE_SENTENCES) {
      await updateBook(bookId, {
        difficultyEstimate: null,
        difficultyStatus: 'insufficient',
        readingLevelEstimate: null,
        cefrEstimateStatus: 'insufficient',
        cefrAnalysisAttempts: 0,
        cefrAnalysisVersion: ANALYSIS_VERSION,
      });
      return null;
    }

    await waitDictionaryReady();
    const savedWords = await listWords(); // legacy estimate only; saved cards do not affect book CEFR suggestion
    const analyzedWordLayers = sampleVocabularyByFrequency(tokenData.counts);
    const prioritizedTerms = analyzedWordLayers.flatMap((layer) => [...layer.sampledWords]);
    const knownWords = new Set();
    const analyzedWords = new Set(prioritizedTerms);
    for (let i = 0; i < prioritizedTerms.length; i += 12) {
      const batch = prioritizedTerms.slice(i, i + 12);
      const results = await Promise.all(batch.map((word) => dictionaryLookup(word)));
      results.forEach((result, offset) => { if (result.entries.length) knownWords.add(batch[offset]); });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const idiomHitsBySection = new Map();
    const idiomSample = spreadItems(sentences, MAX_IDIOM_SENTENCES);
    for (const sentence of idiomSample) {
      const result = await dictionaryLookup(sentence.text);
      if (result.entries.some((entry) => entry.kind === 'idiom')) {
        const current = idiomHitsBySection.get(sentence.sectionIndex) || { hits: 0, sampled: 0 };
        current.hits++;
        idiomHitsBySection.set(sentence.sectionIndex, current);
      }
      const current = idiomHitsBySection.get(sentence.sectionIndex) || { hits: 0, sampled: 0 };
      current.sampled++;
      idiomHitsBySection.set(sentence.sectionIndex, current);
    }

    // Only examined terms contribute to lexical unfamiliarity; coverage of the
    // entire sample is tracked separately and lowers sample adequacy.
    const assessedTokens = [...analyzedWords].reduce((sum, word) => sum + (tokenData.counts.get(word) || 0), 0);
    const coverageOfSample = tokenData.total ? assessedTokens / tokenData.total : 0;
    const readingLevelEstimate = summarizeCefrSample({
      sections: sample.sections,
      knownWords,
      analyzedWordLayers,
      idiomHitsBySection,
      totalSpineSections: sample.totalSpineSections,
      poetryMarkup: sample.poetryMarkup,
      analyzedTokenShare: coverageOfSample,
      analyzedUniqueWords: prioritizedTerms.length,
    });
    const legacyEstimate = summarizeDifficulty(sample.sections.map((section) => section.text).join(' '), knownWords,
      savedWords.map((word) => word.lookupKey || word.term));
    await updateBook(bookId, {
      difficultyEstimate: legacyEstimate,
      difficultyStatus: legacyEstimate ? 'ready' : 'insufficient',
      readingLevelEstimate,
      cefrEstimateStatus: readingLevelEstimate ? 'ready' : 'insufficient',
      cefrAnalysisAttempts: 0,
      cefrAnalysisVersion: ANALYSIS_VERSION,
    });
    return readingLevelEstimate;
  } catch {
    const attempts = await getBook(bookId)
      .then((book) => (Number(book?.cefrAnalysisAttempts) || 0) + 1)
      .catch(() => 3);
    await updateBook(bookId, {
      difficultyEstimate: null,
      difficultyStatus: 'insufficient',
      readingLevelEstimate: null,
      cefrEstimateStatus: attempts >= 3 ? 'insufficient' : 'error',
      cefrAnalysisAttempts: attempts,
      ...(attempts >= 3 ? { cefrAnalysisVersion: ANALYSIS_VERSION } : {}),
    }).catch(() => {});
    return null;
  }
}

export function isCefrAnalysisCurrent(book) {
  return Number(book?.cefrAnalysisVersion) === ANALYSIS_VERSION
    && !(book?.cefrEstimateStatus === 'error' && (Number(book?.cefrAnalysisAttempts) || 0) < 3);
}

export function compareCefrLevel(recommendation, targetLevel) {
  const targetIndex = LEVEL_INDEX.get(targetLevel);
  const startIndex = LEVEL_INDEX.get(recommendation?.startLevel);
  const endIndex = LEVEL_INDEX.get(recommendation?.endLevel);
  if (targetIndex == null || startIndex == null || endIndex == null) return null;
  const distance = targetIndex < startIndex ? startIndex - targetIndex : targetIndex > endIndex ? targetIndex - endIndex : 0;
  const targetLabel = `${cefrUserLabel(targetLevel)} — ${targetLevel}`;
  if (distance >= 2) return { far: true, distance, message: `این تخمین حدود ${distance} پله با سطح انتخابی شما (${targetLabel}) فاصله دارد؛ شاید کتاب چالش‌برانگیز باشد، اما شروع مطالعه کاملاً به انتخاب شماست.` };
  return { far: false, distance, message: `این تخمین به سطح انتخابی شما (${targetLabel}) نزدیک است؛ باز هم ممکن است تجربهٔ هر خواننده متفاوت باشد.` };
}
