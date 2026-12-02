// هستهٔ دیکشنری — قالب باینری LLD2، بدون هیچ وابستگی (جایگزین SQLite/WASM).
// جستجوی دودویی روی کلیدهای مرتب + ریشه‌یابی واژه‌های صرف‌شده.
import { normalizeTerm, stemCandidates } from './text.js';

function readU32(bytes, off) {
  return (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
}

function hasMagic(bytes) {
  return bytes[0] === 0x4c && bytes[1] === 0x4c && bytes[2] === 0x44 && bytes[3] === 0x32; // 'LLD2'
}

// جستجوی دودویی روی آرایهٔ کلیدهای مرتب (ترتیب بایتی UTF-8 با ترتیب رشتهٔ JS برای BMP یکسان است).
function bsearch(terms, key) {
  let lo = 0, hi = terms.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = terms[mid];
    if (t === key) return mid;
    if (t < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function createDict(bytes) {
  if (bytes.length < 48 || !hasMagic(bytes)) {
    throw new Error('قالب دیکشنری نامعتبر است');
  }
  const entryCount = readU32(bytes, 8) >>> 0;
  const phraseCount = readU32(bytes, 12) >>> 0;
  const offs = [];
  for (let i = 0; i < 8; i++) offs.push(readU32(bytes, 16 + i * 4) >>> 0);
  offs.push(bytes.length);
  const dec = new TextDecoder('utf-8');

  function loadSection(ti, oi, di, count) {
    const termsBlob = bytes.subarray(offs[ti], offs[ti + 1]);
    const termOff = bytes.subarray(offs[oi], offs[oi + 1]);
    const dataOff = bytes.subarray(offs[di], offs[di + 1]);
    const dataBlob = bytes.subarray(offs[di + 1], offs[di + 2]); // data section follows dataOffsets
    const terms = new Array(count);
    for (let i = 0; i < count; i++) {
      const start = readU32(termOff, i * 4) >>> 0;
      const end = readU32(termOff, (i + 1) * 4) >>> 0;
      terms[i] = dec.decode(termsBlob.subarray(start, end));
    }
    return { terms, termOff, dataOff, dataBlob };
  }

  // بخش‌ها: [entryTerms, entryTermOffsets, entryDataOffsets, entryData, phrase…]
  const entries = loadSection(0, 1, 2, entryCount);
  const phrases = loadSection(4, 5, 6, phraseCount);

  function payload(sec, i) {
    const start = readU32(sec.dataOff, i * 4) >>> 0;
    const end = readU32(sec.dataOff, (i + 1) * 4) >>> 0;
    return JSON.parse(dec.decode(sec.dataBlob.subarray(start, end)));
  }

  function findEntry(key) {
    const i = bsearch(entries.terms, key);
    return i < 0 ? null : payload(entries, i);
  }
  function findPhrase(key) {
    const i = bsearch(phrases.terms, key);
    return i < 0 ? null : payload(phrases, i);
  }

  function makeEntry(key, rec, via) {
    const senses = rec.s || [];
    const meaning = senses.length ? senses[0].tr.join('، ') : '';
    return { term: key, display: rec.t || key, pron: rec.p || '', kind: 'entry', senses, meaning, via: via || null };
  }
  function makePhrase(key, rec) {
    return { term: key, display: rec.t || key, pron: '', kind: 'phrase', head: rec.h || '', senses: [{ g: [], tr: [rec.f] }], meaning: rec.f, via: null };
  }

  function lookupWord(word) {
    const direct = findEntry(word);
    if (direct) return makeEntry(word, direct);
    for (const c of stemCandidates(word)) {
      const rec = findEntry(c);
      if (rec) return makeEntry(c, rec, word);
    }
    return null;
  }

  function lookup(raw) {
    const original = String(raw ?? '').trim();
    const query = normalizeTerm(raw);
    if (!query) return { query: '', original, entries: [], notFound: [] };

    const e = findEntry(query);
    if (e) return { query, original, entries: [makeEntry(query, e)], notFound: [] };
    const p = findPhrase(query);
    if (p) return { query, original, entries: [makePhrase(query, p)], notFound: [] };

    const parts = query.split(/[\s-]+/).filter(Boolean);
    if (parts.length > 1) {
      // عبارت‌های فعلیِ صرف‌شده: هر جایگاه را با ریشه‌های ممکن جایگزین کن
      // (مثلاً gave up → give up، taking care → take care، looked after → look after).
      for (let i = 0; i < parts.length; i++) {
        for (const c of stemCandidates(parts[i])) {
          const variant = parts.map((w, j) => (j === i ? c : w)).join(' ');
          const pv = findPhrase(variant);
          if (pv) return { query, original, entries: [makePhrase(variant, pv)], notFound: [] };
          const ev = findEntry(variant);
          if (ev) return { query, original, entries: [makeEntry(variant, ev)], notFound: [] };
        }
      }
      const entries = [];
      const notFound = [];
      for (const part of parts) {
        const w = lookupWord(part);
        if (w) entries.push(w);
        else notFound.push(part);
      }
      return { query, original, entries, notFound };
    }

    const w = lookupWord(query);
    return { query, original, entries: w ? [w] : [], notFound: w ? [] : [query] };
  }

  return { lookup, count: entryCount + phraseCount, entryCount, phraseCount };
}
