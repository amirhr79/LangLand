// وب‌ورکر دیکشنری — قالب باینری LLD2 را بدون SQLite/WASM بارگذاری و جستجو می‌کند.
import { gunzipSync } from 'fflate';
import { createDict } from '../lib/dictCore.js';

let dict = null;
let entryCount = 0;
let idiomTermCount = 0;

async function init(dictionaryUrl) {
  const response = await fetch(dictionaryUrl);
  if (!response.ok) throw new Error(`dictionary fetch failed: ${response.status}`);
  const raw = new Uint8Array(await response.arrayBuffer());
  // بعضی سرورها فایل .gz را با Content-Encoding: gzip می‌فرستند و مرورگر
  // خودکار آن را باز می‌کند؛ فقط در صورت وجود جادوی gzip دوباره باز کن.
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  dict = createDict(bytes);
  entryCount = dict.count;
  idiomTermCount = dict.idiomTermCount;
  return { ready: true, count: entryCount, idiomCount: idiomTermCount };
}

function lookup(raw) {
  if (!dict) throw new Error('dictionary not initialized');
  return dict.lookup(raw);
}

self.onmessage = async (event) => {
  const { id, type, payload } = event.data || {};
  try {
    let result;
    if (type === 'init') result = await init(payload.dictionaryUrl);
    else if (type === 'lookup') result = lookup(payload.raw);
    else if (type === 'count') result = { count: entryCount, idiomCount: idiomTermCount };
    else throw new Error(`unknown message type: ${type}`);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
