// ترجمهٔ طبیعی و یک‌تکهٔ متن انگلیسی به فارسی (نه کلمه‌به‌کلمه).
// ترتیب ارائه‌دهنده‌ها: اول موتور داخلی مرورگر (در صورت آماده‌بودن، محلی و خصوصی)،
// سپس سرویس آنلاین ترجمه. خروجی همیشه «ترجمهٔ کل بخش» است، نه چسباندن تک‌کلمه‌ها.

const CACHE = new Map();
const CHUNK_LEN = 700;

// تقسیم متن‌های بلند بر مرز جمله؛ هر تکه کمتر از CHUNK_LEN نویسه می‌شود.
export function splitForTranslation(text, maxLen = CHUNK_LEN) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
  const chunks = [];
  let current = '';
  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;
    if (current && current.length + piece.length + 1 > maxLen) {
      chunks.push(current);
      current = '';
    }
    if (piece.length > maxLen) {
      // جملهٔ خیلی بلند: شکستن اجباری روی مرز کلمه
      let rest = piece;
      while (rest.length > maxLen) {
        let cut = rest.lastIndexOf(' ', maxLen);
        if (cut < maxLen / 2) cut = maxLen;
        chunks.push(current ? `${current} ${rest.slice(0, cut)}` : rest.slice(0, cut));
        current = '';
        rest = rest.slice(cut).trim();
      }
      current = rest;
    } else {
      current = current ? `${current} ${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// پاسخ translate_a/single به‌صورت [[["ترجمه","source",...],...],...] است.
export function parseGoogleResponse(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0]) || data[0].some((seg) => !Array.isArray(seg))) {
    throw new Error('bad-translation-response');
  }
  return data[0]
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
    .trim();
}

// موتور داخلی مرورگر (Chrome Translator API) — فقط وقتی زبان فارسی از قبل آماده باشد.
async function translateWithBrowser(text) {
  const T = globalThis.Translator;
  if (!T || typeof T.create !== 'function') throw new Error('browser-translator-missing');
  const avail = await T.availability({ sourceLanguage: 'en', targetLanguage: 'fa' });
  if (avail !== 'available') throw new Error('browser-translator-not-ready');
  const translator = await T.create({ sourceLanguage: 'en', targetLanguage: 'fa' });
  try {
    const out = [];
    for (const chunk of splitForTranslation(text)) out.push(await translator.translate(chunk));
    return out.join(' ').trim();
  } finally {
    try { translator.destroy?.(); } catch { /* ignore */ }
  }
}

// سرویس آنلاین ترجمه (بدون کلید، مناسب استفادهٔ مستقیم از مرورگر).
async function translateWithGoogle(text) {
  const out = [];
  for (const chunk of splitForTranslation(text)) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fa&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('translate-service-unavailable');
    out.push(parseGoogleResponse(await res.json()));
  }
  return out.join(' ').trim();
}

async function translateUncached(text) {
  let lastError = null;
  for (const provider of [translateWithBrowser, translateWithGoogle]) {
    try {
      const result = await provider(text);
      if (result) return result;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('translate-failed');
}

// ترجمهٔ کل متن به‌صورت طبیعی؛ نتیجه در حافظهٔ همین نشست نگه داشته می‌شود.
export function translateText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return Promise.reject(new Error('empty-selection'));
  const cached = CACHE.get(clean);
  if (cached) return cached;
  // همیشه Promise در کش می‌نشیند؛ در شکست پاک می‌شود تا «تلاش دوباره» کار کند.
  const promise = translateUncached(clean).catch((err) => {
    CACHE.delete(clean);
    throw err;
  });
  CACHE.set(clean, promise);
  return promise;
}
