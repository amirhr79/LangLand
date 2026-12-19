// وب‌ورکر دیکشنری — قالب باینری LLD2 را بدون SQLite/WASM بارگذاری و جستجو می‌کند.
import { gunzipSync } from 'fflate';
import { createDict } from '../lib/dictCore.js';
import { createEnDict } from '../lib/enDictCore.js';

let dict = null;
let entryCount = 0;
let idiomTermCount = 0;
// دیکشنری انگلیسی حجم قابل‌توجهی دارد و پیش‌بارگذاری نمی‌شود؛ فقط اولین باری که
// کاربر تعریف انگلیسی می‌خواهد دانلود می‌شود و بعد داخل Cache Storage می‌ماند.
let enDict = null;
let enEntryCount = 0;

const DICTIONARY_CACHE = 'langland-dictionary-v1';

async function loadBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`dictionary fetch failed: ${response.status}`);
  const raw = new Uint8Array(await response.arrayBuffer());
  // بعضی سرورها فایل .gz را با Content-Encoding: gzip می‌فرستند و مرورگر
  // خودکار آن را باز می‌کند؛ فقط در صورت وجود جادوی gzip دوباره باز کن.
  return raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
}

/** نسخهٔ کش‌شدهٔ دانلود؛ بعد از اولین دریافت، تعریف انگلیسی آفلاین هم کار می‌کند. */
async function loadBytesCached(url) {
  let cache = null;
  try {
    cache = await caches.open(DICTIONARY_CACHE);
    const hit = await cache.match(url);
    if (hit) {
      const raw = new Uint8Array(await hit.arrayBuffer());
      return raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
    }
  } catch { /* بدون Cache API هم ادامه بده */ }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`dictionary fetch failed: ${response.status}`);
  const buffer = await response.arrayBuffer();
  if (cache) {
    try {
      await cache.put(url, new Response(buffer.slice(0), {
        headers: { 'Content-Type': 'application/octet-stream' },
      }));
    } catch { /* پر شدن سهمیه نباید جست‌وجو را خراب کند */ }
  }
  const raw = new Uint8Array(buffer);
  return raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
}

async function init(dictionaryUrl) {
  const bytes = await loadBytes(dictionaryUrl);
  dict = createDict(bytes);
  entryCount = dict.count;
  idiomTermCount = dict.idiomTermCount;
  return { ready: true, count: entryCount, idiomCount: idiomTermCount };
}

async function initEnglish(dictionaryUrl) {
  if (!dictionaryUrl) throw new Error('آدرس دیکشنری انگلیسی تنظیم نشده');
  if (enDict) return { ready: true, count: enEntryCount };
  const bytes = await loadBytesCached(dictionaryUrl);
  enDict = createEnDict(bytes);
  enEntryCount = enDict.count;
  return { ready: true, count: enEntryCount };
}

function lookup(raw) {
  if (!dict) throw new Error('dictionary not initialized');
  return dict.lookup(raw);
}

async function lookupEnglish(raw, dictionaryUrl) {
  if (!enDict) await initEnglish(dictionaryUrl);
  return enDict.lookup(raw);
}

self.onmessage = async (event) => {
  const { id, type, payload } = event.data || {};
  try {
    let result;
    if (type === 'init') result = await init(payload.dictionaryUrl);
    else if (type === 'init-en') result = await initEnglish(payload.dictionaryUrl);
    else if (type === 'lookup') result = lookup(payload.raw);
    else if (type === 'lookup-en') result = await lookupEnglish(payload.raw, payload.dictionaryUrl);
    else if (type === 'count') result = { count: entryCount, idiomCount: idiomTermCount };
    else if (type === 'count-en') result = { count: enEntryCount };
    else throw new Error(`unknown message type: ${type}`);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
