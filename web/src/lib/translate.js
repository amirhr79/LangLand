// ترجمهٔ طبیعی و یک‌تکهٔ متن انگلیسی به فارسی (بازنویسی پس از تحقیق روی محصولات و موتورها).
//
// یافته‌های تحقیق که این ساختار را شکل دادند:
// - endpoint رایج client=gtx از سپتامبر ۲۰۲۶ با HTTP 429 («کوئری خودکار») بلاک می‌شود؛
//   client=at و client=dict-chrome-ex همان پاسخ را بدون بلاک برمی‌گردانند.
// - موتورهای NMT برای اصطلاح‌ها تحت‌الفظی عمل می‌کنند؛ «gloss» دادن معنی اصطلاح‌های شناخته‌شده
//   به مدل زبانی، دقت اصطلاح را به‌طور معناداری بالا می‌برد (lexicon constraints / glossed prompts).
// - Translator API داخلی Chrome فارسی (fa) را پشتیبانی نمی‌کند؛ Prompt API (Gemini Nano) در صورت
//   آماده‌بودن می‌تواند ترجمهٔ غیرتحت‌الفظی و طبیعی تولید کند.
//
// ترتیب ارائه‌دهنده‌ها: مدل زبانی محلی مرورگر (اگر از قبل آماده باشد) ← گوگل web (client=at) ←
// گوگل (client=dict-chrome-ex) ← MyMemory. خروجی همیشه «ترجمهٔ کل بخش» است، نه چسباندن تک‌کلمه‌ها.

const CHUNK_LEN = 900;
const GOOGLE_MIN_GAP_MS = 250;
const FETCH_TIMEOUT_MS = 10000;

const cache = new Map();
let googleQueue = Promise.resolve();
let lastGoogleAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchJson(url, { timeoutMs = FETCH_TIMEOUT_MS, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).then(async (res) => {
    if (!res.ok) throw new Error(`translate-service-${res.status}`);
    return res.json();
  }).finally(() => clearTimeout(timer));
}

// صف پشت‌سرهم برای درخواست‌های گوگل — فاصلهٔ حداقلی بین درخواست‌ها از بلاک‌شدن جلوگیری می‌کند.
function enqueueGoogle(task) {
  const run = googleQueue.then(async () => {
    const gap = Date.now() - lastGoogleAt;
    if (gap < GOOGLE_MIN_GAP_MS) await sleep(GOOGLE_MIN_GAP_MS - gap);
    lastGoogleAt = Date.now();
    return task();
  });
  googleQueue = run.catch(() => {});
  return run;
}

// تقسیم متن‌های بلند بر مرز جمله؛ هر تکه کمتر از maxLen نویسه می‌شود.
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

// پاسخ گوگل: با dj=1 به‌صورت {sentences:[{trans}]} و بدون آن به‌صورت [[["ترجمه","source",...],...],...].
export function parseGoogleResponse(data) {
  if (data && Array.isArray(data.sentences)) {
    const out = data.sentences
      .map((seg) => (typeof seg?.trans === 'string' ? seg.trans : ''))
      .join('')
      .trim();
    if (out) return out;
    throw new Error('bad-translation-response');
  }
  if (!Array.isArray(data) || !Array.isArray(data[0]) || data[0].some((seg) => !Array.isArray(seg))) {
    throw new Error('bad-translation-response');
  }
  const out = data[0]
    .map((seg) => (typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
    .trim();
  if (!out) throw new Error('bad-translation-response');
  return out;
}

// پاسخ MyMemory: {responseData:{translatedText}}.
export function parseMyMemoryResponse(data) {
  const out = data?.responseData?.translatedText;
  if (typeof out !== 'string' || !out.trim() || /PLEASE SELECT/i.test(out)) {
    throw new Error('bad-translation-response');
  }
  return out.trim();
}

// prompt آگاه از اصطلاح (glossed prompting): معنی اصطلاح‌های شناخته‌شده به مدل داده می‌شود.
export function buildPrompt(text, hints = []) {
  const gloss = hints
    .map((h) => `- "${h.term}" یعنی «${h.fa}»؛ همین معنی را در ترجمه رعایت کن.`)
    .join('\n');
  return `You are a professional English-to-Persian translator. Translate the text below into natural, fluent Persian.
Rules:
- Translate the real meaning of the whole text; never translate word-by-word or literally.
- Render idioms and figurative phrases with their natural Persian equivalents.
- Use a natural, neutral register of everyday written Persian.
- Keep the tone and style of the source.
- Output ONLY the Persian translation, nothing else.${gloss ? `\nKnown phrases:\n${gloss}` : ''}
Text:
${text}`;
}

// مدل زبانی محلی مرورگر (Gemini Nano از طریق Prompt API) — فقط وقتی از قبل آماده باشد.
async function translateWithPromptApi(text, hints) {
  const LM = globalThis.LanguageModel || globalThis.ai?.languageModel;
  if (!LM || typeof LM.create !== 'function') throw new Error('prompt-api-missing');
  let availability = 'unavailable';
  if (typeof LM.availability === 'function') availability = await LM.availability();
  else if (typeof LM.capabilities === 'function') {
    const caps = await LM.capabilities();
    availability = caps?.available === 'readily' ? 'available' : 'unavailable';
  }
  // دانلود مدل چند گیگابایتی را شروع نمی‌کنیم؛ فقط از مدل آماده بهره می‌بریم.
  if (availability !== 'available') throw new Error('prompt-api-not-ready');
  const session = await LM.create({ temperature: 0.3 });
  try {
    const out = String(await session.prompt(buildPrompt(text, hints)) || '').replace(/^["«]|["»]$/g, '').trim();
    if (!out) throw new Error('prompt-api-empty');
    return out;
  } finally {
    try { session.destroy?.(); } catch { /* ignore */ }
  }
}

// سرویس ترجمهٔ گوگل (endpoint وب؛ بدون کلید). client=gtx بلاک است؛ at و dict-chrome-ex کار می‌کنند.
function translateWithGoogle(text, client) {
  return enqueueGoogle(async () => {
    const out = [];
    for (const chunk of splitForTranslation(text)) {
      const url = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=en&tl=fa&dt=t&dj=1&q=${encodeURIComponent(chunk)}`;
      out.push(parseGoogleResponse(await fetchJson(url)));
    }
    return out.join(' ').trim();
  });
}

// آخرین پناهگاه: MyMemory (رایگان، با محدودیت تعداد نویسه در هر درخواست).
async function translateWithMyMemory(text) {
  const out = [];
  for (const chunk of splitForTranslation(text, 450)) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=en|fa`;
    out.push(parseMyMemoryResponse(await fetchJson(url)));
  }
  return out.join(' ').trim();
}

async function translateUncached(text, hints, allowExternal) {
  const attempts = [['prompt-api', () => translateWithPromptApi(text, hints)]];
  if (allowExternal) attempts.push(
    ['google-at', () => translateWithGoogle(text, 'at')],
    ['google-dict-chrome-ex', () => translateWithGoogle(text, 'dict-chrome-ex')],
    ['mymemory', () => translateWithMyMemory(text)],
  );
  let lastError = null;
  for (const [provider, run] of attempts) {
    try {
      const result = await run();
      if (result) return { text: result, provider };
    } catch (err) {
      lastError = err;
    }
  }
  if (!allowExternal) throw new Error('offline-translation-unavailable');
  throw lastError || new Error('translate-failed');
}

// ترجمهٔ کل متن به‌صورت طبیعی؛ hints شامل اصطلاح‌های شناخته‌شدهٔ متن است (برای ترجمهٔ غیرتحت‌الفظی).
// نتیجه در حافظهٔ همین نشست نگه داشته می‌شود؛ در شکست پاک می‌شود تا «تلاش دوباره» کار کند.
export function translateText(text, { hints = [], allowExternal = false } = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return Promise.reject(new Error('empty-selection'));
  const key = `${clean}::${hints.map((h) => h.term).join(',')}::external-${allowExternal ? 'yes' : 'no'}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const promise = translateUncached(clean, hints, allowExternal).catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, promise);
  return promise;
}
