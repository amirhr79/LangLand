import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitForTranslation, parseGoogleResponse, translateText } from '../../src/lib/translate.js';

function googleFixture(fa) {
  return [[[fa, 'source', null, null, 3]], null, 'en'];
}

function stubFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return handler(String(url));
  };
  return {
    calls,
    restore() { globalThis.fetch = original; },
  };
}

function stubTranslator(over = {}) {
  const original = globalThis.Translator;
  if (over === null) {
    delete globalThis.Translator;
    return { restore() { globalThis.Translator = original; } };
  }
  globalThis.Translator = {
    availability: async () => over.availability ?? 'available',
    create: async () => ({
      translate: async (chunk) => `[fa]${chunk}`,
      destroy() {},
      ...over.instance,
    }),
  };
  return { restore() { globalThis.Translator = original; } };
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

test('parseGoogleResponse joins translated segments', () => {
  assert.equal(parseGoogleResponse(googleFixture('سلام')), 'سلام');
  assert.equal(parseGoogleResponse([[['یک ', 'a'], [null, 'x'], ['دو', 'b']], null, 'en']), 'یک دو');
  assert.throws(() => parseGoogleResponse({ bad: true }), /bad-translation-response/);
  assert.throws(() => parseGoogleResponse([['not-nested']]), /bad-translation-response/);
});

test('translateText rejects empty selections', async () => {
  await assert.rejects(() => translateText('   '), /empty-selection/);
});

test('translateText falls back to the online service and translates the whole selection at once', async () => {
  const t = stubTranslator(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleFixture('ترجمهٔ کل جمله') }));
  try {
    const fa = await translateText('The lantern fell over the wood.');
    assert.equal(fa, 'ترجمهٔ کل جمله');
    assert.equal(f.calls.length, 1);
    assert.ok(f.calls[0].includes('sl=en&tl=fa'));
    assert.ok(f.calls[0].includes(encodeURIComponent('The lantern fell over the wood.')));
  } finally { t.restore(); f.restore(); }
});

test('translateText caches results within the session', async () => {
  const t = stubTranslator(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleFixture('نتیجه') }));
  try {
    const text = 'A sentence that must be cached.';
    const a = await translateText(text);
    const b = await translateText(text);
    assert.equal(a, b);
    assert.equal(f.calls.length, 1);
  } finally { t.restore(); f.restore(); }
});

test('translateText clears the cache on failure so retry works', async () => {
  const t = stubTranslator(null);
  let fail = true;
  const f = stubFetch(async () => {
    if (fail) return { ok: false, status: 500 };
    return { ok: true, json: async () => googleFixture('پس از تلاش دوباره') };
  });
  try {
    const text = 'A sentence that fails first.';
    await assert.rejects(() => translateText(text), /translate-service-unavailable/);
    fail = false;
    assert.equal(await translateText(text), 'پس از تلاش دوباره');
    assert.equal(f.calls.length, 2);
  } finally { t.restore(); f.restore(); }
});

test('translateText prefers the built-in browser translator when it is ready', async () => {
  const f = stubFetch(async () => ({ ok: true, json: async () => googleFixture('آنلاین') }));
  const t = stubTranslator();
  try {
    assert.equal(await translateText('A private sentence.'), '[fa]A private sentence.');
    assert.equal(f.calls.length, 0);
  } finally { t.restore(); f.restore(); }
});

test('translateText skips a browser translator that is not downloaded yet', async () => {
  const t = stubTranslator({ availability: 'downloadable' });
  const f = stubFetch(async () => ({ ok: true, json: async () => googleFixture('آنلاین') }));
  try {
    assert.equal(await translateText('Another sentence.'), 'آنلاین');
    assert.equal(f.calls.length, 1);
  } finally { t.restore(); f.restore(); }
});

test('translateText chunks long selections and joins the translated pieces', async () => {
  const t = stubTranslator(null);
  const f = stubFetch(async () => ({ ok: true, json: async () => googleFixture('تکه ') }));
  try {
    const text = 'This is a long sentence. '.repeat(40).trim();
    const fa = await translateText(text);
    assert.ok(f.calls.length > 1, 'expected chunked requests');
    assert.equal(fa.split(' ').filter(Boolean).length, f.calls.length);
  } finally { t.restore(); f.restore(); }
});
