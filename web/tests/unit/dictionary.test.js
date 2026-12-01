import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'fflate';
import { createRequire } from 'node:module';
import { normalizeTerm, stemCandidates } from '../../src/lib/text.js';

const require = createRequire(import.meta.url);
const initSqlJs = require('sql.js');

let db;
let exactStmt;

test.before(async () => {
  const SQL = await initSqlJs({ locateFile: (f) => require.resolve(`sql.js/dist/${f}`) });
  const compressed = readFileSync(new URL('../../../assets/dictionary.db.gz', import.meta.url));
  db = new SQL.Database(gunzipSync(compressed));
  exactStmt = db.prepare('SELECT meaning FROM entries WHERE term = ?');
});

test.after(() => { db?.close(); });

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
  for (const c of stemCandidates(word)) {
    const m = exact(c);
    if (m != null) return { term: c, meaning: m };
  }
  return null;
}

test('dictionary has expected entry count', () => {
  const count = db.exec('SELECT COUNT(*) FROM entries')[0].values[0][0];
  assert.ok(count > 240000, `count=${count}`);
});

test('exact phrase look after', () => {
  assert.ok(exact('look after'));
});

test('supplemented pronoun i and goodbye', () => {
  assert.ok(exact('i'));
  assert.ok(exact('goodbye'));
});

test('inflected form went resolves (direct or stem)', () => {
  const entry = lookupWord(normalizeTerm('went'));
  assert.ok(entry);
  assert.ok(entry.meaning.length > 0);
  assert.ok(['went', 'go'].includes(entry.term));
});

test('stem fallback for a missing inflection', () => {
  // واژه‌ای که شکل صرفی‌اش در منبع نیست باید به ریشه برسد
  const candidates = stemCandidates('running');
  assert.ok(candidates.includes('run'));
  const entry = lookupWord('running');
  assert.ok(entry, 'running should resolve');
});

test('multiword split finds each word', () => {
  const parts = normalizeTerm('curious visitor').split(/\s+/);
  for (const p of parts) assert.ok(lookupWord(p), `missing ${p}`);
});
