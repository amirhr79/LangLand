#!/usr/bin/env node
// Build the compact offline English→English dictionary from an Open English WordNet release.
//
// Usage:
//   node scripts/build-english-wordnet.mjs /path/to/english-wordnet-2026.xml.gz
//
// Source: Open English WordNet (OEWN), derived from Princeton WordNet, CC BY 4.0.
// Output: assets/dictionary-en.ll.gz — same LLD2 container as the Persian dictionary,
// with gloss payloads shaped { t: displayForm, s: [[posCode, definition], …] }.
//
// The script is also importable so the build can be driven from tests or tooling:
//   import { buildEnglishDictionary } from './build-english-wordnet.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

// حداکثر حس‌های نگه‌داشته‌شده برای هر واژه؛ فراتر از این حد، حجم فایل بی‌جهت بالا می‌رود.
const MAX_SENSES = 6;
const MAX_TERM_LENGTH = 60;

const ENTITIES = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&amp;': '&',
};

export function unescapeXml(value) {
  return String(value)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ENTITIES[`&${name};`]);
}

// کلید جست‌وجو؛ منطقش با normalizeTerm در src/lib/text.js یکسان است.
export function normalizeEnglishTerm(value) {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s'"()[\]{}<>*.,;:!?…]+/, '')
    .replace(/[\s'"()[\]{}<>*.,;:!?…]+$/, '');
}

/** قالب LLD2 — هر دو بخش (مدخل‌ها و عبارت‌ها) با آرایه‌های uint32 مبدأگیری می‌شوند. */
export function buildLld2(entries, phrases = []) {
  function section(items) {
    const termParts = [];
    const termOffsets = [0];
    const dataParts = [];
    const dataOffsets = [0];
    let termLength = 0;
    let dataLength = 0;
    for (const [key, payload] of items) {
      const keyBytes = Buffer.from(key, 'utf8');
      termParts.push(keyBytes);
      termLength += keyBytes.length;
      termOffsets.push(termLength);
      const dataBytes = Buffer.from(JSON.stringify(payload), 'utf8');
      dataParts.push(dataBytes);
      dataLength += dataBytes.length;
      dataOffsets.push(dataLength);
    }
    const uint32Array = (values) => {
      const buffer = Buffer.alloc(values.length * 4);
      values.forEach((value, index) => buffer.writeUInt32LE(value, index * 4));
      return buffer;
    };
    return [Buffer.concat(termParts), uint32Array(termOffsets), uint32Array(dataOffsets), Buffer.concat(dataParts)];
  }

  const entrySection = section(entries);
  const phraseSection = section(phrases);
  const headerSize = 4 + 4 + 4 + 4 + 8 * 4;
  let offset = headerSize;
  const offsets = [];
  for (const blob of [...entrySection, ...phraseSection]) {
    offsets.push(offset);
    offset += blob.length;
  }
  const header = Buffer.alloc(headerSize);
  header.write('LLD2', 0, 'latin1');
  header.writeUInt32LE(1, 4);
  header.writeUInt32LE(entries.length, 8);
  header.writeUInt32LE(phrases.length, 12);
  offsets.forEach((value, index) => header.writeUInt32LE(value, 16 + index * 4));
  return Buffer.concat([header, ...entrySection, ...phraseSection], offset);
}

/** خواندن تعریف هر synset از بخش دوم فایل WN-LMF. */
function collectDefinitions(xml) {
  const definitions = new Map();
  const synsetRe = /<Synset id="([^"]+)"[^>]*>([\s\S]*?)<\/Synset>/g;
  let match;
  while ((match = synsetRe.exec(xml))) {
    const definition = /<Definition>([\s\S]*?)<\/Definition>/.exec(match[2]);
    if (!definition) continue;
    const gloss = unescapeXml(definition[1]).replace(/\s+/g, ' ').trim();
    if (gloss) definitions.set(match[1], gloss);
  }
  return definitions;
}

/** گروه‌بندی lemma‌ها بر اساس کلید نرمال‌شده و اتصال هر sense به تعریف synset. */
function collectEntries(xml, definitions) {
  const groups = new Map();
  const entryRe = /<LexicalEntry [^>]*>([\s\S]*?)<\/LexicalEntry>/g;
  let match;
  while ((match = entryRe.exec(xml))) {
    const block = match[1];
    const lemma = /<Lemma writtenForm="([^"]*)" partOfSpeech="([^"]*)"/.exec(block);
    if (!lemma) continue;
    const display = unescapeXml(lemma[1]);
    const pos = lemma[2];
    const key = normalizeEnglishTerm(display);
    if (!key || key.length > MAX_TERM_LENGTH) continue;
    const synsets = [];
    const senseRe = /synset="([^"]+)"/g;
    let sense;
    while ((sense = senseRe.exec(block))) {
      if (definitions.has(sense[1])) synsets.push(sense[1]);
    }
    if (!synsets.length) continue;
    let group = groups.get(key);
    if (!group) {
      group = { display, senses: [] };
      groups.set(key, group);
    }
    for (const synset of synsets) group.senses.push([pos, definitions.get(synset)]);
  }
  return groups;
}

export function buildEnglishDictionary({ inputPath, outputPath, maxSenses = MAX_SENSES } = {}) {
  if (!inputPath) throw new Error('inputPath لازم است (فایل xml یا xml.gz انتشار OEWN)');
  const compressed = readFileSync(resolve(inputPath));
  const xml = (compressed[0] === 0x1f && compressed[1] === 0x8b ? gunzipSync(compressed) : compressed).toString('utf8');

  const definitions = collectDefinitions(xml);
  const groups = collectEntries(xml, definitions);

  const records = [];
  for (const [key, group] of groups) {
    const seen = new Set();
    const senses = [];
    for (const [pos, definition] of group.senses) {
      const signature = `${pos}|${definition}`;
      if (seen.has(signature)) continue;
      seen.add(signature);
      if (senses.length < maxSenses) senses.push([pos, definition]);
    }
    records.push([key, { t: group.display, s: senses }]);
  }
  records.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const raw = buildLld2(records, []);
  const gzipped = gzipSync(raw, { level: 9 });
  if (outputPath) writeFileSync(resolve(outputPath), gzipped);
  return {
    entryCount: records.length,
    senseCount: records.reduce((total, [, record]) => total + record.s.length, 0),
    rawBytes: raw.length,
    gzipBytes: gzipped.length,
    sha256: createHash('sha256').update(gzipped).digest('hex'),
    sourceSha256: createHash('sha256').update(compressed).digest('hex'),
  };
}

const cliArgs = typeof process !== 'undefined' ? process.argv : null;
const invokedDirectly = cliArgs?.[1]
  && import.meta.url === pathToFileURL(resolve(cliArgs[1])).href;
if (invokedDirectly) {
  const inputPath = cliArgs[2];
  if (!inputPath) {
    console.error('Usage: node scripts/build-english-wordnet.mjs /path/to/english-wordnet-2026.xml.gz');
    process.exit(2);
  }
  const outputPath = cliArgs[3]
    || fileURLToPath(new URL('../../assets/dictionary-en.ll.gz', import.meta.url));
  const result = buildEnglishDictionary({ inputPath, outputPath });
  console.log(
    `entries=${result.entryCount} senses=${result.senseCount} `
    + `raw=${(result.rawBytes / 1e6).toFixed(1)}MB gz=${(result.gzipBytes / 1e6).toFixed(2)}MB`,
  );
  console.log(`sha256=${result.sha256}`);
  console.log(`source-sha256=${result.sourceSha256}`);
}
