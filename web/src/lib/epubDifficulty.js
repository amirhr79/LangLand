// A deliberately heuristic, offline estimate from several EPUB sections.
// The current bundled dictionary is not CEFR-graded; never present this as an
// official CEFR rating or as a measure of the reader's own proficiency.
import JSZip from 'jszip';
import { dictionaryLookup, waitDictionaryReady } from './dictionary.js';
import { getBook, updateBook } from './db.js';
import { normalizeTerm } from './text.js';

const ANALYSIS_VERSION = 2;
const FREQUENCY_ASSET_URL = new URL('../../../assets/english-frequency.json', import.meta.url);
let frequencyLexiconPromise;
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
const IRREGULAR_FREQUENCY_LEMMAS = {
  am: 'be', are: 'be', is: 'be', was: 'be', were: 'be', been: 'be', being: 'be',
  has: 'have', had: 'have', does: 'do', did: 'do', done: 'do', goes: 'go', went: 'go', gone: 'go',
  got: 'get', gotten: 'get', saw: 'see', seen: 'see', wrote: 'write', written: 'write', took: 'take', taken: 'take',
  gave: 'give', given: 'give', made: 'make', knew: 'know', known: 'know', thought: 'think', bought: 'buy', brought: 'bring',
  found: 'find', felt: 'feel', left: 'leave', kept: 'keep', held: 'hold', told: 'tell', said: 'say', paid: 'pay',
  stood: 'stand', understood: 'understand', men: 'man', women: 'woman', children: 'child', people: 'person',
  mice: 'mouse', teeth: 'tooth', feet: 'foot', better: 'good', best: 'good', worse: 'bad', worst: 'bad',
  "don't": 'do', "doesn't": 'do', "didn't": 'do', "can't": 'can', cannot: 'can', "won't": 'will',
  "isn't": 'be', "aren't": 'be', "wasn't": 'be', "weren't": 'be', "i'm": 'i', "you're": 'you',
  "we're": 'we', "they're": 'they', "it's": 'it', "he's": 'he', "she's": 'she',
};
const KEEP_FREQUENCY_FORMS = new Set(['news', 'series', 'species', 'business', 'address', 'unless', 'always', 'perhaps']);
let frequencyRankMapPromise;

async function loadFrequencyRankMap() {
  if (!frequencyRankMapPromise) {
    frequencyRankMapPromise = fetch(FREQUENCY_ASSET_URL)
      .then((response) => { if (!response.ok) throw new Error('frequency asset unavailable'); return response.json(); })
      .then((asset) => {
        if (!Array.isArray(asset?.words) || asset.words.length !== 5_000) throw new Error('invalid frequency asset');
        return new Map(asset.words.map((word, index) => [word, index]));
      })
      .catch(() => null);
  }
  return frequencyRankMapPromise;
}

function frequencyLemmaCandidates(word) {
  const candidates = [];
  if (IRREGULAR_FREQUENCY_LEMMAS[word]) candidates.push(IRREGULAR_FREQUENCY_LEMMAS[word]);
  if (KEEP_FREQUENCY_FORMS.has(word) || word.length < 4) return candidates;
  if (word.endsWith('ies') && word.length > 4) candidates.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ves')) candidates.push(`${word.slice(0, -3)}f`, `${word.slice(0, -3)}fe`);
  if (word.endsWith('ing') && word.length > 5) {
    const stem = word.slice(0, -3);
    candidates.push(stem);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
    candidates.push(`${stem}e`);
  }
  if (word.endsWith('ied') && word.length > 4) candidates.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ed') && word.length > 4) {
    const stem = word.slice(0, -2);
    candidates.push(stem);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
    candidates.push(`${stem}e`);
  }
  if (word.endsWith('est') && word.length > 5) {
    const stem = word.slice(0, -3);
    candidates.push(stem);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
    candidates.push(`${stem}e`);
  }
  if (word.endsWith('er') && word.length > 4) {
    const stem = word.slice(0, -2);
    candidates.push(stem);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
    candidates.push(`${stem}e`);
  }
  if (word.endsWith('es') && word.length > 4) candidates.push(word.slice(0, -2), word.slice(0, -1));
  else if (word.endsWith('s') && word.length > 3 && !/(?:ss|us|is)$/.test(word)) candidates.push(word.slice(0, -1));
  return candidates;
}

function rankFrequencyToken(token, frequencyRanks) {
  const word = String(token).toLowerCase().replaceAll('’', "'");
  const exact = frequencyRanks.get(word);
  if (exact !== undefined) return exact;
  for (const lemma of frequencyLemmaCandidates(word)) {
    const rank = frequencyRanks.get(lemma);
    if (rank !== undefined) return rank;
  }
  return null;
}

function frequencyStatsForTokens(tokens, frequencyRanks) {
  if (!frequencyRanks) return null;
  let top2000Tokens = 0;
  let from1000To2000Tokens = 0;
  let from2000To5000Tokens = 0;
  let beyond5000Tokens = 0;
  for (const token of tokens) {
    const rank = rankFrequencyToken(token, frequencyRanks);
    if (rank == null) beyond5000Tokens++;
    else if (rank < 1_000) top2000Tokens++;
    else if (rank < 2_000) { top2000Tokens++; from1000To2000Tokens++; }
    else if (rank < 5_000) from2000To5000Tokens++;
    else beyond5000Tokens++;
  }
  const total = tokens.length;
  if (!total) return null;
  const top2000Share = top2000Tokens / total;
  const from1000To2000Share = from1000To2000Tokens / total;
  const from2000To5000Share = from2000To5000Tokens / total;
  const beyond5000Share = beyond5000Tokens / total;
  return {
    top2000Share,
    from1000To2000Share,
    from2000To5000Share,
    beyond5000Share,
    lexicalDifficulty: 0.5 * beyond5000Share + 0.3 * from2000To5000Share + 0.2 * from1000To2000Share,
  };
}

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

function sectionMetrics(section, idiomSentenceCount = 0, idiomSentenceSampleCount = 0, frequencyRanks = null) {
  const terms = tokensOf(section.text);
  const sentences = sentenceList(section.text);
  const sentenceLengths = sentences.map((sentence) => tokensOf(sentence).length);
  const frequencyStats = frequencyStatsForTokens(terms, frequencyRanks);
  const averageSentenceWords = mean(sentenceLengths);
  const longSentenceShare = sentences.length
    ? sentenceLengths.filter((length) => length >= 25).length / sentences.length : 0;
  const complexSentenceShare = sentences.length
    ? sentences.filter((sentence) => CLAUSE_MARKERS.test(sentence)).length / sentences.length : 0;
  const sampledIdiomRate = idiomSentenceSampleCount
    ? idiomSentenceCount / idiomSentenceSampleCount : 0;
  const lexicalScore = frequencyStats ? bucket(frequencyStats.lexicalDifficulty, [0.07, 0.09, 0.11, 0.13, 0.16]) : null;
  const sentenceScore = bucket(averageSentenceWords, [9, 13, 18, 24, 32]);
  const clauseScore = bucket(complexSentenceShare, [0.05, 0.12, 0.22, 0.35, 0.50]);
  const idiomScore = bucket(sampledIdiomRate, [0.01, 0.03, 0.06, 0.10, 0.18]);
  const score = lexicalScore == null
    ? (sentenceScore * 0.25 + clauseScore * 0.15 + idiomScore * 0.10) / 0.50
    : lexicalScore * 0.50 + sentenceScore * 0.25 + clauseScore * 0.15 + idiomScore * 0.10;
  return {
    sectionIndex: section.index,
    tokenCount: terms.length,
    sentenceCount: sentences.length,
    frequencyStats,
    lexicalScore,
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

function confidenceForSample(sectionMetricsList, totalTokens, analyzedUniqueWordShare) {
  const count = sectionMetricsList.length;
  const variation = stddev(sectionMetricsList.map((item) => item.score));
  if (count >= 6 && totalTokens >= 1_500 && variation <= 0.55 && analyzedUniqueWordShare >= 0.30) {
    return { value: 'high', label: 'نمونهٔ کافی', reason: `${count} بخشِ پراکنده و واژه‌های یکتای کافی با نشانه‌های نسبتاً هم‌سو بررسی شد.` };
  }
  if (count >= 4 && totalTokens >= 900 && variation <= 1.15 && analyzedUniqueWordShare >= 0.18) {
    return { value: 'medium', label: 'نمونهٔ تقریباً کافی', reason: `${count} بخش بررسی شد، اما گستردگی واژه‌های یکتا یا هم‌سویی نشانه‌ها هنوز محدود است.` };
  }
  return { value: 'low', label: 'نمونهٔ ناکافی', reason: `فقط ${count} بخشِ قابل استفاده یا نمونه/نشانه‌های کم‌ثبات‌تری در دسترس بود.` };
}

/** Pure analysis layer, separately testable from EPUB parsing and browser dictionary APIs. */
export function summarizeCefrSample({ sections, frequencyRanks = null, dictionaryMissingWords = 0, idiomHitsBySection = new Map(), totalSpineSections = 0, poetryMarkup = false, analyzedUniqueWordShare = 1, analyzedUniqueWords = 0 }) {
  const usable = (sections || []).filter((section) => section?.text);
  const allTokens = usable.flatMap((section) => tokensOf(section.text));
  const allSentences = usable.flatMap((section) => sentenceList(section.text));
  if (usable.length < MIN_SAMPLE_SECTIONS || allTokens.length < MIN_SAMPLE_TOKENS || allSentences.length < MIN_SAMPLE_SENTENCES) return null;

  const analyzedShare = clamp(Number(analyzedUniqueWordShare) || 0, 0, 1);
  const sectionMetricsList = usable.map((section) => {
    const idiom = idiomHitsBySection.get(section.index) || { hits: 0, sampled: 0 };
    return sectionMetrics(section, idiom.hits, idiom.sampled, frequencyRanks);
  });
  const score = mean(sectionMetricsList.map((item) => item.score));
  const frequency = frequencyStatsForTokens(allTokens, frequencyRanks);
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
  if (frequency?.lexicalDifficulty >= 0.12) reasons.push('سهم واژه‌های بیرون از واژگان پرکاربرد در نمونه قابل‌توجه بود');
  else if (frequency && frequency.top2000Share >= 0.80) reasons.push('بخش بزرگی از توکن‌ها در ۲۰۰۰ واژهٔ پرکاربرد قرار داشت');
  if (averageSentenceWords >= 20 || longSentenceShare >= 0.25) reasons.push('جمله‌های بلند در نمونه دیده شد');
  if (complexSentenceShare >= 0.20) reasons.push('جمله‌های دارای پیوندهای وابسته‌ساز دیده شد');
  if (idiomSentenceCount > 0) reasons.push('چند اصطلاح شناخته‌شده در نمونه پیدا شد');
  const reason = reasons.slice(0, 2).join('؛ ') || (frequency ? 'نشانه‌های واژگانی و جمله‌ای در محدودهٔ ساده‌ترِ نمونه بودند' : 'فهرست بسامد در دسترس نبود؛ این برآورد فقط از نشانه‌های جمله‌ای استفاده کرد');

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
      frequencyListLoaded: !!frequency,
      frequency,
      dictionaryMissingWords,
      analyzedUniqueWordShare: analyzedShare,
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

    const frequencyPromise = loadFrequencyRankMap();
    await waitDictionaryReady();
    const frequencyRanks = await frequencyPromise;
    const analyzedWordLayers = sampleVocabularyByFrequency(tokenData.counts);
    const prioritizedTerms = analyzedWordLayers.flatMap((layer) => [...layer.sampledWords]);
    const knownWords = new Set();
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

    const uniqueWordCount = tokenData.counts.size;
    const analyzedUniqueWordShare = uniqueWordCount ? prioritizedTerms.length / uniqueWordCount : 0;
    const readingLevelEstimate = summarizeCefrSample({
      sections: sample.sections,
      frequencyRanks,
      dictionaryMissingWords: Math.max(0, prioritizedTerms.length - knownWords.size),
      idiomHitsBySection,
      totalSpineSections: sample.totalSpineSections,
      poetryMarkup: sample.poetryMarkup,
      analyzedUniqueWordShare,
      analyzedUniqueWords: prioritizedTerms.length,
    });
    await updateBook(bookId, {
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
