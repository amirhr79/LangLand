#!/usr/bin/env node
// Build a compact idiom-term index from a local copy of the MAGPIE filtered corpus.
// Usage: node scripts/build-magpie-idioms.js /path/to/MAGPIE_filtered_split_random.jsonl
// Only high-confidence idiomatic labels with an existing Persian phrase entry are kept.
// Sentence contexts from the source corpus are never copied into this repository.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'fflate';
import { createDict } from '../src/lib/dictCore.js';
import { IDIOMS } from '../src/lib/idioms.js';
import { normalizeTerm } from '../src/lib/text.js';

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node scripts/build-magpie-idioms.js /path/to/MAGPIE_filtered_split_random.jsonl');
  process.exit(2);
}

const SOURCE_COMMIT = '7fa677b82b9a772dfa54bbdd0fb414412d73db3b';
const EXPECTED_INPUT_SHA256 = 'c08744eb74c7f435117bf31bf1ed3f9ff3a7d92e67ed152d28319c582331959b';
const input = readFileSync(resolve(inputPath));
const inputSha256 = createHash('sha256').update(input).digest('hex');
if (inputSha256 !== EXPECTED_INPUT_SHA256) {
  throw new Error(`Unexpected MAGPIE input checksum: ${inputSha256}`);
}
const sourceRecords = input.toString('utf8').split('\n').filter(Boolean);
const bytes = gunzipSync(readFileSync(new URL('../../assets/dictionary.ll.gz', import.meta.url)));
const baseDict = createDict(bytes, { includeIdioms: false });
const curatedPatterns = new Set(IDIOMS.flatMap(({ term, aliases = [] }) => [term, ...aliases]).map(normalizeTerm));
const tokenized = (term) => normalizeTerm(term).match(/[a-z0-9]+(?:'[a-z0-9]+)*/g) || [];
const curatedTokenPaths = new Set([...curatedPatterns].map((term) => tokenized(term).join(' ')));
const candidates = new Map();

for (const line of sourceRecords) {
  const record = JSON.parse(line);
  if (record.label !== 'i' || record.confidence < 0.75) continue;
  const term = normalizeTerm(record.idiom);
  const tokens = tokenized(term);
  if (tokens.length < 2 || curatedPatterns.has(term) || curatedTokenPaths.has(tokens.join(' '))) continue;
  const phraseEntry = baseDict.lookup(term).entries[0];
  if (phraseEntry?.kind !== 'phrase' || phraseEntry.term !== term) continue;
  candidates.set(term, (candidates.get(term) || 0) + 1);
}

const terms = [...candidates.keys()].sort();
const paths = new Set();
for (const term of terms) {
  const path = tokenized(term).join(' ');
  if (paths.has(path)) throw new Error(`duplicate idiom token path: ${term}`);
  paths.add(path);
}

const output = `// Filtered adaptation of the MAGPIE idiom-type inventory (CC BY 4.0).
// Source: Haagsma, Bos & Nissim (2020), MAGPIE, ${terms.length} terms retained.
// Source commit: ${SOURCE_COMMIT}.
// Input SHA-256: ${inputSha256}.
// Filters: label=i, confidence >= 0.75, exact Persian phrase lookup in LangLand's base dictionary;
// original sentence contexts are not included. See web/README.md for attribution and scope.
export const MAGPIE_IDIOM_TERMS = Object.freeze(${JSON.stringify(terms, null, 2)});\n`;
const target = new URL('../src/lib/idioms-magpie.js', import.meta.url);
writeFileSync(target, output);
console.log(`Wrote ${terms.length} MAGPIE idiom terms to ${target.pathname}`);
console.log(`Candidate frequency range: ${Math.min(...candidates.values())}–${Math.max(...candidates.values())} contexts per term (contexts are not retained).`);
