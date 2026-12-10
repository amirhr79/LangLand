import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  splitForTranslation, parseGoogleResponse, parseMyMemoryResponse, buildPrompt, translateText,
} from '../../src/lib/translate.js';

const googleDj = (fa) => ({ sentences: [{ trans: fa }], src: 'en' });
const googleLegacy = (fa) => [[[fa, 'src', null, null, 3]], null, 'en'];
const mymemory = (fa) => ({ responseData: { translatedText: fa } });

function stubFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return handler(String(url));
  };
  return { calls, restore() { globalThis.fetch = original; } };
}

function stubLanguageModel(over = {}) {
  const original = globalThis.LanguageModel;
  if (over === null) {
    delete globalThis.LanguageModel;
    return { prompt: null, restore() { globalThis.LanguageModel = original; } };
  }
  const prompts = [];
  globalThis.LanguageModel = {
    availability: async () => over.availability ?? 'available',
    create: async () => ({
      prompt: async (p) => {
        prompts.push(p);
        return over.respond ? over.respond(p) : 'ترجمهٔ هوشمند';
      },
      destroy() {},
    }),
  };
  return { prompts, restore() { globalThis.LanguageModel = original; } };
}

test('splitForTranslation keeps short text as one chunk', () => {
  assert.deepEqual(splitForTranslation('  hello   world  '), ['hello world']);
  assert.deepEqual(splitForTranslation(''), []);
});

test('splitForTranslation splits long text at sentence boundaries under the limit', () => {
  const text = 'One first sentence here. A second sentence follows. Third sentence ends it!';
  const chunks = splitForTranslation(text, 40);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 40, `chunk too long: ${c}`);
  assert.equal(chunks.join(' '), text.replace(/\s+/g, ' ').trim());
});

test('splitForTranslation breaks a giant sentence on word boundaries', () => {
  const text = 'word '.repeat(60).trim();
  const chunks = splitForTranslation(text, 30);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 30);
  assert.equal(chunks.join(' '), text);
});

test('parseGoogleResponse handles the clean dj=1 shape', () => {
  assert.equal(parseGoogleResponse(googleDj('سلام دنیا')), 'سلام دنیا');
  assert.equal(parseGoogleResponse({ sentences: [{ trans: 'یک ' }, { trans: 'دو' }] }), 'یک دو');
});

test('parseGoogleResponse handles the legacy segment shape', () => {
  assert.equal(parseGoogleResponse(googleLegacy('سلام')), 'سلام');
  assert.equal(parseGoogleResponse([[['یک ', 'a'], [null, 'x'], ['دو', 'b']], null, 'en']), 'یک دو');
});

test('parseGoogleResponse rejects broken or empty shapes', () => {
  assert.throws(() => parseGoogleResponse({ bad: true }), /bad-translation-response/);
  assert.throws(() => parseGoogleResponse([['not-nested']]), /bad-translation-response/);
  assert.throws(() => parseGoogleResponse({ sentences: [] }), /bad-translation-response/);
  assert.throws(() => parseGoogleResponse(googleLegacy('')), /bad-translation-response/);
});

test('parseMyMemoryResponse extracts the translation and rejects junk', () => {
  assert.equal(parseMyMemoryResponse(mymemory('خوب')), 'خوب');
  assert.throws(() => parseMyMemoryResponse(mymemory('PLEASE SELECT TWO LANGUAGES')), /bad-translation-response/);
  assert.throws(() => parseMyMemoryResponse({}), /bad-translation-response/);
});

test('buildPrompt instructs natural non-literal translation and carries idiom glosses', () => {
  const withHints = buildPrompt('He gave up.', [{ term: 'give up', fa: 'دست کشیدن' }]);
  assert.ok(withHints.includes('never translate word-by-word or literally'));
  assert.ok(withHints.includes('give up'));
  assert.ok(withHints.includes('دست کشیدن'));
  assert.ok(withHints.includes('He gave up.'));
  assert.ok(!buildPrompt('Hi.').includes('Known phrases'));
});

test('translateText rejects empty selections', async () => {
  await assert.rejects(() => translateText('   '), /empty-selection/);
});

test('translateText prefers the local language model and glosses known idioms', async () => {
  const lm = stubLanguageModel({ respond: () => 'ترجمهٔ هوشمند و طبیعی' });
  const f = stubFetch(async () => { throw new Error('network must not be used'); });
  try {
    const result = await translateText('In the long run it paid off.', {
      hints: [{ term: 'in the long run', fa: 'درازمدت' }],
    });
    assert.deepEqual(result, { text: 'ترجمهٔ هوشمند و طبیعی', provider: 'prompt-api' });
    assert.equal(f.calls.length, 0);
    assert.ok(lm.prompts[0].includes('in the long run'));
    assert.ok(lm.prompts[0].includes('درازمدت'));
  } finally { lm.restore(); f.restore(); }
});

test('external translation is disabled unless the caller explicitly grants consent', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleDj('must not be sent') }));
  try {
    await assert.rejects(() => translateText('Private selected text.'), /offline-translation-unavailable/);
    assert.equal(f.calls.length, 0);
  } finally { lm.restore(); f.restore(); }
});

test('translateText skips a language model that is not downloaded yet', async () => {
  const lm = stubLanguageModel({ availability: 'downloadable' });
  const f = stubFetch(async () => ({ ok: true, json: async () => googleDj('از گوگل') }));
  try {
    const result = await translateText('Another sentence.', { allowExternal: true });
    assert.deepEqual(result, { text: 'از گوگل', provider: 'google-at' });
    assert.equal(f.calls.length, 1);
  } finally { lm.restore(); f.restore(); }
});

test('translateText uses Google client=at (gtx is blocked) with whole-text requests', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleDj('ترجمهٔ کل جمله') }));
  try {
    const result = await translateText('The lantern fell over the wood.', { allowExternal: true });
    assert.deepEqual(result, { text: 'ترجمهٔ کل جمله', provider: 'google-at' });
    assert.equal(f.calls.length, 1);
    assert.ok(f.calls[0].includes('client=at'));
    assert.ok(f.calls[0].includes('sl=en&tl=fa'));
    assert.ok(f.calls[0].includes('dj=1'));
    assert.ok(f.calls[0].includes(encodeURIComponent('The lantern fell over the wood.')));
    assert.ok(!f.calls[0].includes('client=gtx'));
  } finally { lm.restore(); f.restore(); }
});

test('translateText walks the whole fallback chain down to MyMemory', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async (url) => {
    if (url.includes('translate_a/single')) return { ok: false, status: 500 };
    return { ok: true, json: async () => mymemory('از مای‌مموری') };
  });
  try {
    const result = await translateText('A sentence needing fallbacks.', { allowExternal: true });
    assert.deepEqual(result, { text: 'از مای‌مموری', provider: 'mymemory' });
    assert.equal(f.calls.length, 3);
    assert.ok(f.calls[0].includes('client=at'));
    assert.ok(f.calls[1].includes('client=dict-chrome-ex'));
    assert.ok(f.calls[2].includes('api.mymemory.translated.net'));
  } finally { lm.restore(); f.restore(); }
});

test('translateText rejects when every provider fails', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async () => ({ ok: false, status: 500 }));
  try {
    await assert.rejects(() => translateText('Doomed sentence.', { allowExternal: true }), /translate-service-500/);
  } finally { lm.restore(); f.restore(); }
});

test('translateText caches results within the session', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleDj('نتیجه') }));
  try {
    const text = 'A sentence that must be cached.';
    assert.equal((await translateText(text, { allowExternal: true })).text, 'نتیجه');
    assert.equal((await translateText(text, { allowExternal: true })).text, 'نتیجه');
    assert.equal(f.calls.length, 1);
  } finally { lm.restore(); f.restore(); }
});

test('translateText clears the cache on failure so retry works', async () => {
  const lm = stubLanguageModel(null);
  let fail = true;
  const f = stubFetch(async () => (fail ? { ok: false, status: 500 } : { ok: true, json: async () => googleDj('پس از تلاش دوباره') }));
  try {
    const text = 'A sentence that fails first.';
    await assert.rejects(() => translateText(text, { allowExternal: true }), /translate-service-500/);
    fail = false;
    assert.equal((await translateText(text, { allowExternal: true })).text, 'پس از تلاش دوباره');
  } finally { lm.restore(); f.restore(); }
});

test('translateText chunks long selections and joins the translated pieces', async () => {
  const lm = stubLanguageModel(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleDj('تکه ') }));
  try {
    const text = 'This is a long sentence. '.repeat(40).trim();
    const result = await translateText(text, { allowExternal: true });
    assert.ok(f.calls.length > 1, 'expected chunked requests');
    assert.equal(result.text.split(' ').filter(Boolean).length, f.calls.length);
  } finally { lm.restore(); f.restore(); }
});
