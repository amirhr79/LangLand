let worker = null;
let seq = 0;
const pending = new Map();
let readyPromise = null;
let lastUrl = null;

// زمان مجاز هر درخواست؛ init شامل دانلود/بازکردن دیکشنری است و زمان بیشتری می‌گیرد
const RPC_TIMEOUT_MS = 15000;
const INIT_TIMEOUT_MS = null; // بدون محدودیت: دانلود اولیه روی اینترنت کند ممکن است طول بکشد؛ خرابی worker از onerror گرفته می‌شود

function rejectAll(error) {
  for (const { reject, timer } of pending.values()) {
    clearTimeout(timer);
    reject(error);
  }
  pending.clear();
}

/** worker را کامل از کار می‌اندازد تا فراخوانی بعدی از نو شروع کند. */
function resetWorker(error) {
  rejectAll(error);
  try { worker?.terminate(); } catch { /* ignore */ }
  worker = null;
  readyPromise = null;
}

function rpc(type, payload, timeoutMs = RPC_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (!worker) { reject(new Error('dictionary worker is not running')); return; }
    const id = ++seq;
    const timer = timeoutMs ? setTimeout(() => {
      if (!pending.has(id)) return;
      pending.delete(id);
      reject(new Error('پاسخ دیکشنری طول کشید'));
    }, timeoutMs) : null;
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, type, payload });
  });
}

function startWorker(dictionaryUrl) {
  worker = new Worker(new URL('../workers/dictionary.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (event) => {
    const { id, ok, result, error } = event.data || {};
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error));
  };
  worker.onerror = (err) => {
    // خطای خود worker: همه چیز از نو ساخته می‌شود تا فراخوانی بعدی بتواند دوباره تلاش کند
    resetWorker(new Error(err?.message || 'dictionary worker error'));
  };
  const promise = rpc('init', { dictionaryUrl }, INIT_TIMEOUT_MS);
  // اگر آماده‌سازی شکست بخورد، promise ردشده برای همیشه نگه داشته نمی‌شود
  promise.catch((err) => { if (readyPromise === promise) resetWorker(err); });
  return promise;
}

export function initDictionary(dictionaryUrl) {
  if (dictionaryUrl) lastUrl = dictionaryUrl;
  if (readyPromise) return readyPromise;
  readyPromise = startWorker(lastUrl);
  return readyPromise;
}

// دیکشنری انگلیسی جداگانه و تنبل بارگذاری می‌شود؛ آدرسش فقط نگه داشته می‌شود
// تا پس از ری‌استارت worker (مثلاً بعد از یک خطای گذرا) دوباره قابل استفاده باشد.
let englishUrl = null;

export function setEnglishDictionaryUrl(dictionaryUrl) {
  if (dictionaryUrl) englishUrl = dictionaryUrl;
}

function ensureReady() {
  if (readyPromise) return readyPromise;
  // پس از یک شکست، با اولین استفادهٔ بعدی دوباره تلاش می‌شود
  if (lastUrl) return initDictionary(lastUrl);
  return Promise.reject(new Error('dictionary not initialized'));
}

export function waitDictionaryReady() { return ensureReady(); }

export function dictionaryLookup(raw) {
  return ensureReady().then(() => rpc('lookup', { raw }));
}

export function dictionaryCount() {
  if (!readyPromise && !lastUrl) return Promise.resolve({ count: 0, idiomCount: 0 });
  return ensureReady().then(() => rpc('count'));
}

/**
 * تعریف انگلیسی واژه را از دیکشنری آفلاین انگلیسی می‌آورد.
 * اولین فراخوانی فایل دیکشنری را دانلود می‌کند، پس مهلت طولانی می‌گیرد.
 */
export function englishDictionaryLookup(raw) {
  return ensureReady().then(() => rpc('lookup-en', { raw, dictionaryUrl: englishUrl }, INIT_TIMEOUT_MS));
}

/** بارگذاری پیش‌دستانهٔ دیکشنری انگلیسی (بعد از اولین درخواست، بی‌هزینه است). */
export function warmEnglishDictionary() {
  if (!englishUrl) return Promise.reject(new Error('آدرس دیکشنری انگلیسی تنظیم نشده'));
  return ensureReady().then(() => rpc('init-en', { dictionaryUrl: englishUrl }, INIT_TIMEOUT_MS));
}
