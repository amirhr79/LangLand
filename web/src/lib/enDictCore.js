// هستهٔ دیکشنری انگلیسی→انگلیسی — همان قالب باینری LLD2، اما payload هر مدخل
// تعریف‌های Open English WordNet است: { t: شکل نمایشی, s: [[کد نقش دستوری, تعریف], …] }
import { openLld2 } from './dictCore.js';
import { normalizeTerm, stemCandidates } from './text.js';

// کدهای نقش دستوری WN-LMF به برچسب خوانا.
const POS_LABEL = Object.freeze({
  n: 'noun',
  v: 'verb',
  a: 'adjective',
  s: 'adjective',
  r: 'adverb',
  p: 'phrase',
});

export function createEnDict(bytes) {
  const { entryCount, findEntry } = openLld2(bytes);

  function makeEntry(key, rec, via) {
    const senses = (rec.s || []).map(([pos, definition]) => ({
      g: [POS_LABEL[pos] || String(pos || '')],
      def: String(definition || ''),
    })).filter((sense) => sense.def);
    return {
      term: key,
      display: rec.t || key,
      pron: '',
      kind: 'en',
      senses,
      definition: senses.map((sense) => sense.def).join(' · '),
      via: via || null,
    };
  }

  function lookupWord(word) {
    const direct = findEntry(word);
    if (direct) return makeEntry(word, direct);
    for (const candidate of stemCandidates(word)) {
      const rec = findEntry(candidate);
      if (rec) return makeEntry(candidate, rec, word);
    }
    return null;
  }

  function lookup(raw) {
    const original = String(raw ?? '').trim();
    const query = normalizeTerm(raw);
    if (!query) return { query: '', original, entries: [], notFound: [] };

    const exact = findEntry(query);
    if (exact) return { query, original, entries: [makeEntry(query, exact)], notFound: [] };

    const parts = query.split(/[\s-]+/).filter(Boolean);
    if (parts.length > 1) {
      const entries = [];
      const notFound = [];
      for (const part of parts) {
        const entry = lookupWord(part);
        if (entry) entries.push(entry);
        else notFound.push(part);
      }
      return { query, original, entries, notFound };
    }

    const word = lookupWord(query);
    return { query, original, entries: word ? [word] : [], notFound: word ? [] : [query] };
  }

  return { lookup, count: entryCount, entryCount };
}
