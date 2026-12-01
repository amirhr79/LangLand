import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { gunzipSync } from 'fflate';
import { normalizeTerm, stemCandidates } from '../lib/text.js';

let db = null;
let exactStmt = null;
let entryCount = 0;

function exact(term) {
  exactStmt.bind([term]);
  let meaning = null;
  if (exactStmt.step()) meaning = exactStmt.getAsObject().meaning;
  exactStmt.reset();
  return meaning;
}

function lookupWord(word) {
  const direct = exact(word);
  if (direct != null) return { term: word, meaning: direct };
  for (const candidate of stemCandidates(word)) {
    const meaning = exact(candidate);
    if (meaning != null) return { term: candidate, meaning };
  }
  return null;
}

function lookup(raw) {
  const original = String(raw ?? '').trim();
  const query = normalizeTerm(raw);
  if (!query) return { query: '', original, entries: [], notFound: [] };

  const phrase = exact(query);
  if (phrase != null) {
    return { query, original, entries: [{ term: query, meaning: phrase }], notFound: [] };
  }

  const parts = query.split(/[\s\-]+/).filter(Boolean);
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

  const entry = lookupWord(query);
  return { query, original, entries: entry ? [entry] : [], notFound: entry ? [] : [query] };
}

async function init(dictionaryUrl) {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const response = await fetch(dictionaryUrl);
  if (!response.ok) throw new Error(`dictionary fetch failed: ${response.status}`);
  const raw = new Uint8Array(await response.arrayBuffer());
  // بعضی سرورها فایل .gz را با Content-Encoding: gzip می‌فرستند و مرورگر
  // خودکار آن را باز می‌کند؛ فقط در صورت وجود جادوی gzip دوباره باز کن.
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  db = new SQL.Database(bytes);
  exactStmt = db.prepare('SELECT meaning FROM entries WHERE term = ?');
  const countResult = db.exec('SELECT COUNT(*) AS c FROM entries');
  entryCount = countResult[0]?.values[0][0] ?? 0;
  return { ready: true, count: entryCount };
}

self.onmessage = async (event) => {
  const { id, type, payload } = event.data || {};
  try {
    let result;
    if (type === 'init') result = await init(payload.dictionaryUrl);
    else if (type === 'lookup') result = lookup(payload.raw);
    else if (type === 'count') result = { count: entryCount };
    else throw new Error(`unknown message type: ${type}`);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
