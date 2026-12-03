// تست روش جایگزین رنگ‌کردن واژه‌ها (مرورگرهای بدون CSS Custom Highlight API)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { WORD_CLASS, unwrapWords, wrapRanges, textSegments, logicalText, toTextBoundaries } from '../../src/lib/wordWrap.js';

const dom0 = new JSDOM('');
for (const key of ['window', 'document', 'Node', 'XPathResult']) {
  if (!(key in globalThis)) globalThis[key] = key === 'window' ? dom0.window : dom0.window[key];
}
const require = createRequire(import.meta.url);
const EpubCFI = require('epubjs/lib/epubcfi.js').default;
const BASE = '/6/4[chap01]';

const XHTML = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>
<p id="p1">The dog will sit tight while the dog sleeps.</p>
<p>She was <i>sit</i>ting tight, and <b>very <i>quiet</i></b> indeed.</p>
<p>Another dog barked at another dog near the doghouse.</p>
</body></html>`;

function makeDoc() {
  return new JSDOM(XHTML, { contentType: 'application/xhtml+xml' }).window.document;
}

// آدرس‌دهی با offset متنی سراسری (مستقل از span‌ها)
function textNodes(doc) {
  const out = [];
  const w = doc.createTreeWalker(doc.body, 4);
  for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n);
  return out;
}
function point(doc, i) {
  let acc = 0;
  for (const t of textNodes(doc)) {
    if (i <= acc + t.data.length) return [t, i - acc];
    acc += t.data.length;
  }
  throw new Error('out of range');
}
function rangeAt(doc, a, b) {
  const r = doc.createRange();
  r.setStart(...point(doc, a));
  r.setEnd(...point(doc, b));
  return r;
}
function find(doc, needle, nth = 0) {
  const all = doc.body.textContent;
  let i = -1;
  for (let k = 0; k <= nth; k++) i = all.indexOf(needle, i + 1);
  assert.ok(i >= 0, needle);
  return [i, i + needle.length];
}
const cfiOf = (range, ignore) => new EpubCFI(range, BASE, ignore).toString();
const canonical = (range) => cfiOf(toTextBoundaries(range), WORD_CLASS);

function wrapWords(doc, specs) {
  const items = specs.map(([needle, nth], id) => {
    const [a, b] = find(doc, needle, nth);
    return { range: rangeAt(doc, a, b), id };
  });
  return wrapRanges(doc, items);
}

test('several words in one text node are all colored (previously later CFIs broke)', () => {
  const doc = makeDoc();
  // ابتدا CFIها روی DOM اصلی ساخته و سپس — مثل برنامه — از روی CFI بازه ساخته می‌شود
  const cfis = [['dog', 0], ['sit tight', 0], ['dog', 1]].map(([n, k]) => cfiOf(rangeAt(doc, ...find(doc, n, k))));
  const items = cfis.map((c, id) => ({ range: new EpubCFI(c).toRange(doc), id }));
  wrapRanges(doc, items);
  const spans = [...doc.querySelectorAll(`span.${WORD_CLASS}`)].map((s) => s.textContent);
  assert.deepEqual(spans, ['dog', 'sit tight', 'dog']);
  assert.equal(doc.getElementById('p1').textContent, 'The dog will sit tight while the dog sleeps.');
});

test('a range crossing element boundaries is colored piecewise (surroundContents used to throw)', () => {
  const doc = makeDoc();
  const n = wrapWords(doc, [['sitting tight', 0], ['very quiet', 0]]);
  const spans = [...doc.querySelectorAll(`span.${WORD_CLASS}`)].map((s) => s.textContent);
  assert.deepEqual(spans, ['sit', 'ting tight', 'very ', 'quiet']);
  assert.equal(n, 4);
});

test('overlapping and duplicate ranges are merged, wrapping is idempotent after unwrap', () => {
  const doc = makeDoc();
  const original = doc.body.innerHTML;
  wrapWords(doc, [['sit tight', 0], ['tight while', 0], ['sit tight', 0]]);
  assert.deepEqual([...doc.querySelectorAll(`span.${WORD_CLASS}`)].map((s) => s.textContent), ['sit tight while']);
  assert.equal(unwrapWords(doc), true);
  assert.equal(doc.body.innerHTML, original);
  wrapWords(doc, [['dog', 0], ['doghouse', 0]]);
  unwrapWords(doc);
  assert.equal(doc.body.innerHTML, original, 'DOM restored exactly');
  assert.equal(unwrapWords(doc), false);
});

test('CFIs made on the colored DOM equal CFIs on the original DOM', () => {
  const pristine = makeDoc();
  const wrapped = makeDoc();
  wrapWords(wrapped, [['dog', 0], ['sit tight', 0], ['dog', 1], ['sitting tight', 0], ['very quiet', 0], ['another dog', 0], ['doghouse', 0]]);
  const len = pristine.body.textContent.length;
  assert.equal(wrapped.body.textContent.length, len);
  let checked = 0;
  // همهٔ بازه‌های کوتاه و بلند با گام‌های مختلف
  for (let a = 0; a < len; a += 3) {
    for (const span of [0, 1, 4, 9, 17, 40]) {
      const b = Math.min(len, a + span);
      const want = cfiOf(rangeAt(pristine, a, b));
      const got = canonical(rangeAt(wrapped, a, b));
      // نقطهٔ مرزی بین دو گره را می‌توان دو جور نوشت؛ هر دو باید به همان متن برسند
      if (got !== want) {
        const r1 = new EpubCFI(want).toRange(pristine);
        const r2 = new EpubCFI(got).toRange(pristine);
        assert.equal(r2.toString(), r1.toString(), `range ${a}-${b}: ${got} vs ${want}`);
      }
      checked++;
    }
  }
  assert.ok(checked > 100);
});

test('the same CFI resolves to the same text after unwrapping', () => {
  const doc = makeDoc();
  wrapWords(doc, [['dog', 0], ['sit tight', 0]]);
  const [a, b] = find(doc, 'the dog sleeps');
  const cfi = canonical(rangeAt(doc, a, b));
  unwrapWords(doc);
  assert.equal(new EpubCFI(cfi).toRange(doc).toString(), 'the dog sleeps');
});

test('element-level boundaries are converted to text boundaries', () => {
  const doc = makeDoc();
  wrapWords(doc, [['She was', 0]]);
  const p = doc.querySelectorAll('p')[1];
  const r = doc.createRange();
  r.setStart(p, 0);
  r.setEnd(p, p.childNodes.length);
  const t = toTextBoundaries(r);
  assert.equal(t.startContainer.nodeType, 3);
  assert.equal(t.endContainer.nodeType, 3);
  assert.equal(t.toString(), r.toString());
  assert.doesNotThrow(() => canonical(r));
  const pristine = makeDoc();
  const p2 = pristine.querySelectorAll('p')[1];
  const r2 = pristine.createRange();
  r2.setStart(p2, 0); r2.setEnd(p2, p2.childNodes.length);
  assert.equal(new EpubCFI(canonical(r)).toRange(pristine).toString(), r2.toString());
});

test('logicalText sees the whole word even when part of it is colored', () => {
  const doc = makeDoc();
  wrapWords(doc, [['dog', 4]]); // «dog» درون doghouse
  const span = doc.querySelector(`span.${WORD_CLASS}`);
  const inner = span.firstChild;
  const lt = logicalText(inner, 1);
  assert.equal(lt.text, 'Another dog barked at another dog near the doghouse.');
  assert.equal(lt.text.slice(lt.offset - 1, lt.offset + 5), 'doghou');
  const s = lt.locate(lt.offset - 1);
  const e = lt.locate(lt.offset - 1 + 'doghouse'.length);
  const r = doc.createRange();
  r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset);
  assert.equal(r.toString(), 'doghouse');
});

test('textSegments skips nothing inside a single text node', () => {
  const doc = makeDoc();
  const r = rangeAt(doc, ...find(doc, 'will sit'));
  assert.deepEqual(textSegments(r).map((s) => s.node.data.slice(s.start, s.end)), ['will sit']);
});

test('on an uncolored DOM the canonical CFI equals the plain epub.js CFI (old saved words stay valid)', () => {
  const doc = makeDoc();
  const len = doc.body.textContent.length;
  for (let a = 0; a < len; a += 5) {
    for (const span of [1, 3, 12, 30]) {
      const r = rangeAt(doc, a, Math.min(len, a + span));
      if (r.startContainer.nodeType !== 3 || r.endContainer.nodeType !== 3) continue;
      assert.equal(canonical(r), cfiOf(r));
    }
  }
});
