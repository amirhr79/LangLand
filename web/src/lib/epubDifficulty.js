// تخمین پس‌زمینه و محدودشده؛ هیچ EPUBی در زمان render کتاب‌خوان اسکن نمی‌شود.
import JSZip from 'jszip';
import { dictionaryLookup, waitDictionaryReady } from './dictionary.js';
import { listWords, updateBook } from './db.js';
import { normalizeTerm } from './text.js';

const MAX_SPINE_ITEMS = 6;
const MAX_HTML_BYTES = 320_000;
const MAX_SAMPLE_CHARS = 30_000;
const MAX_UNIQUE_WORDS = 240;

function local(el) { return el.localName || el.nodeName.split(':').pop(); }
function all(root, name) { return [...root.getElementsByTagName('*')].filter((el) => local(el) === name); }
function pathJoin(base, href) {
  const parts = base ? base.split('/') : [];
  for (const p of decodeURIComponent(href || '').split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop(); else parts.push(p);
  }
  return parts.join('/');
}

export function summarizeDifficulty(sampleText, dictionaryKnown, savedTerms = []) {
  const tokens = String(sampleText || '').toLowerCase().match(/[a-z]+(?:['’-][a-z]+)?/g) || [];
  const unique = [...new Set(tokens)].filter((word) => word.length > 1).slice(0, MAX_UNIQUE_WORDS);
  if (unique.length < 80 || String(sampleText).trim().length < 400) return null;
  const saved = new Set(savedTerms.map(normalizeTerm));
  const known = new Set(dictionaryKnown);
  const unfamiliar = unique.filter((word) => !known.has(word) && !saved.has(word)).length;
  return { sampleWords: unique.length, unfamiliarWords: unfamiliar, ratio: unfamiliar / unique.length };
}

async function extractSample(blob) {
  const zip = await JSZip.loadAsync(blob);
  const container = zip.file('META-INF/container.xml');
  if (!container) return '';
  const cdoc = new DOMParser().parseFromString(await container.async('text'), 'application/xml');
  const opfPath = all(cdoc, 'rootfile')[0]?.getAttribute('full-path');
  const opfEntry = opfPath && zip.file(opfPath);
  if (!opfEntry) return '';
  const opf = new DOMParser().parseFromString(await opfEntry.async('text'), 'application/xml');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const manifest = new Map(all(opf, 'item').map((item) => [item.getAttribute('id'), item]));
  const sample = [];
  let length = 0;
  for (const ref of all(opf, 'itemref').slice(0, MAX_SPINE_ITEMS)) {
    if (length >= MAX_SAMPLE_CHARS) break;
    const item = manifest.get(ref.getAttribute('idref'));
    if (!item || !/xhtml|html/i.test(item.getAttribute('media-type') || '')) continue;
    const entry = zip.file(pathJoin(base, item.getAttribute('href')));
    const declared = entry?._data?.uncompressedSize;
    if (!entry || (Number.isFinite(declared) && declared > MAX_HTML_BYTES)) continue;
    const html = await entry.async('text');
    if (html.length > MAX_HTML_BYTES) continue;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const text = (doc.body?.innerText || doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) { sample.push(text.slice(0, MAX_SAMPLE_CHARS - length)); length += text.length; }
  }
  return sample.join(' ');
}

export async function estimateAndStoreDifficulty(bookId, blob, savedWords = null) {
  try {
    const sample = await extractSample(blob);
    await waitDictionaryReady();
    const unique = [...new Set((sample.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)?/g) || []).filter((w) => w.length > 1))].slice(0, MAX_UNIQUE_WORDS);
    if (unique.length < 80 || sample.length < 400) {
      await updateBook(bookId, { difficultyEstimate: null, difficultyStatus: 'insufficient' });
      return null;
    }
    const words = savedWords || await listWords();
    const dictKnown = new Set();
    // دسته‌های کوچک و وقفهٔ بین دسته‌ها برای جلوگیری از قفل‌کردن رابط.
    for (let i = 0; i < unique.length; i += 12) {
      const batch = unique.slice(i, i + 12);
      const lookups = await Promise.all(batch.map((word) => dictionaryLookup(word)));
      lookups.forEach((result, offset) => { if (result.entries.length) dictKnown.add(batch[offset]); });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const estimate = summarizeDifficulty(sample, dictKnown, words.map((w) => w.lookupKey || w.term));
    await updateBook(bookId, { difficultyEstimate: estimate, difficultyStatus: estimate ? 'ready' : 'insufficient' });
    return estimate;
  } catch {
    await updateBook(bookId, { difficultyEstimate: null, difficultyStatus: 'insufficient' }).catch(() => {});
    return null;
  }
}
