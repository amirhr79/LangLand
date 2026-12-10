// جست‌وجوی نمونهٔ واقعی در فایل‌های EPUB خود کاربر. کش فقط برای همین نشست و
// خروجی محدود است؛ فایل/متن کتاب‌ها در IndexedDB تغییر نمی‌کند.
import JSZip from 'jszip';
import { listBooks, getBookFile } from './db.js';

const MAX_BOOKS = 8;
const MAX_SECTIONS_PER_BOOK = 50;
const MAX_CHARS_PER_BOOK = 100_000;
const MAX_SECTION_BYTES = 256_000;
const MAX_EXAMPLES = 3;
const MAX_CACHE_ENTRIES = 40;
const cache = new Map();

function local(el) { return el.localName || el.nodeName.split(':').pop(); }
function elements(root, name) { return [...root.getElementsByTagName('*')].filter((el) => local(el) === name); }
function resolvePath(base, href) {
  const parts = base ? base.split('/') : [];
  for (const part of decodeURIComponent(href || '').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return parts.join('/');
}
function sentenceAround(text, index, term) {
  const start = Math.max(text.lastIndexOf('.', index), text.lastIndexOf('!', index), text.lastIndexOf('?', index)) + 1;
  const candidates = [text.indexOf('.', index + term.length), text.indexOf('!', index + term.length), text.indexOf('?', index + term.length)].filter((n) => n >= 0);
  const end = candidates.length ? Math.min(...candidates) + 1 : text.length;
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}
function yieldToUi() { return new Promise((resolve) => setTimeout(resolve, 0)); }

async function searchOneBook(book, term) {
  const stored = await getBookFile(book.id);
  if (!stored?.epub) return [];
  let zip;
  try { zip = await JSZip.loadAsync(stored.epub); } catch { return []; }
  const container = zip.file('META-INF/container.xml');
  if (!container) return [];
  const containerDoc = new DOMParser().parseFromString(await container.async('text'), 'application/xml');
  const opfPath = elements(containerDoc, 'rootfile')[0]?.getAttribute('full-path');
  const opfFile = opfPath && zip.file(opfPath);
  if (!opfFile) return [];
  const opf = new DOMParser().parseFromString(await opfFile.async('text'), 'application/xml');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const manifest = new Map(elements(opf, 'item').map((item) => [item.getAttribute('id'), item]));
  const spine = elements(opf, 'itemref').slice(0, MAX_SECTIONS_PER_BOOK);
  const needle = String(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matcher = new RegExp(`\\b${needle}\\b`, 'i');
  let chars = 0;
  const found = [];
  for (let i = 0; i < spine.length && chars < MAX_CHARS_PER_BOOK && found.length < 2; i++) {
    const item = manifest.get(spine[i].getAttribute('idref'));
    if (!item || !/html|xhtml/i.test(item.getAttribute('media-type') || '')) continue;
    const path = resolvePath(opfDir, item.getAttribute('href'));
    const file = zip.file(path);
    const declaredSize = file?._data?.uncompressedSize;
    if (!file || (Number.isFinite(declaredSize) && declaredSize > MAX_SECTION_BYTES)) continue;
    let source;
    try { source = await file.async('text'); } catch { continue; }
    const doc = new DOMParser().parseFromString(source, 'text/html');
    doc.querySelectorAll('script,style,nav,header,footer,aside,form,[role="doc-toc"]').forEach((node) => node.remove());
    doc.querySelectorAll('*').forEach((node) => {
      const labels = `${node.id || ''} ${typeof node.className === 'string' ? node.className : ''} ${node.getAttribute('epub:type') || ''}`;
      if (/(^|[\s_-])(toc|contents|titlepage|title-page|copyright|colophon|frontmatter|front-matter)([\s_-]|$)/i.test(labels)) node.remove();
    });
    const text = (doc.body?.innerText || doc.body?.textContent || '').split(/[\r\n]+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line && !/^(contents|table of contents|copyright|all rights reserved|isbn(?:[-: ]|$)|published by|publisher:|printed in |cover design|www\.)/i.test(line))
      .join(' ').replace(/\s+/g, ' ').trim();
    const remainingChars = MAX_CHARS_PER_BOOK - chars;
    let boundedText = text.slice(0, remainingChars);
    if (text.length > remainingChars) boundedText = boundedText.slice(0, Math.max(0, boundedText.lastIndexOf(' ')));
    chars += boundedText.length;
    const match = matcher.exec(boundedText);
    if (match) {
      const sentence = sentenceAround(boundedText, match.index, match[0]);
      if (sentence) {
        const location = item.getAttribute('href')?.split('#')[0]?.split('/').pop()?.replace(/\.(xhtml|html?)$/i, '') || `بخش ${i + 1}`;
        found.push({ bookTitle: book.title, chapter: location, sentence });
      }
    }
    // decompression/parsing در بخش‌های کوچک انجام می‌شود تا UI فرصت پاسخ‌گویی داشته باشد.
    if (i % 3 === 2) await yieldToUi();
  }
  return found;
}

export async function findOtherBookExamples(term, currentBookId) {
  const normalized = String(term || '').trim().toLowerCase();
  if (!normalized) return [];
  const excludedIds = new Set((Array.isArray(currentBookId) ? currentBookId : [currentBookId]).filter((id) => id != null && id !== 0));
  const excludedKey = [...excludedIds].sort((a, b) => a - b).join(',');
  const candidates = (await listBooks()).filter((book) => !excludedIds.has(book.id) && !book.bundledSample
    && !(book.fileName === 'The_Lantern_in_the_Forest.epub' && book.title === 'The Lantern in the Forest')).slice(0, MAX_BOOKS);
  const libraryKey = candidates.map((book) => `${book.id}:${book.fileName || ''}:${book.fileSize || 0}:${book.addedAt || 0}`).join('|');
  const cacheKey = `${excludedKey}:${libraryKey}:${normalized}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  const task = (async () => {
    const books = candidates;
    const results = [];
    for (const book of books) {
      try { results.push(...await searchOneBook(book, term)); } catch { /* یک EPUB خراب نباید جلسه را مختل کند */ }
      if (results.length >= MAX_EXAMPLES) break;
    }
    return results.slice(0, MAX_EXAMPLES);
  })();
  cache.set(cacheKey, task);
  try { return await task; } catch (error) { cache.delete(cacheKey); throw error; }
}
