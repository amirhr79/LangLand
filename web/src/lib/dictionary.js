let worker = null;
let seq = 0;
const pending = new Map();
let readyPromise = null;

function rpc(type, payload) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, payload });
  });
}

export function initDictionary(dictionaryUrl) {
  if (readyPromise) return readyPromise;
  worker = new Worker(new URL('../workers/dictionary.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (event) => {
    const { id, ok, result, error } = event.data || {};
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error));
  };
  worker.onerror = (err) => {
    for (const { reject } of pending.values()) reject(new Error(err.message || 'dictionary worker error'));
    pending.clear();
  };
  readyPromise = rpc('init', { dictionaryUrl });
  return readyPromise;
}

export function dictionaryLookup(raw) {
  if (!readyPromise) return Promise.reject(new Error('dictionary not initialized'));
  return readyPromise.then(() => rpc('lookup', { raw }));
}

export function dictionaryCount() {
  if (!readyPromise) return Promise.resolve({ count: 0, idiomCount: 0 });
  return readyPromise.then(() => rpc('count'));
}
