// رنگ‌کردن واژه‌های ذخیره‌شده برای مرورگرهایی که CSS Custom Highlight API ندارند.
//
// در این حالت ناچاریم متن را در <span class="ll-word"> بپیچیم. این کار DOM را تغییر
// می‌دهد، پس سه قاعده رعایت می‌شود:
//   ۱) همهٔ بازه‌ها پیش از هر تغییری روی DOM دست‌نخورده محاسبه می‌شوند و پیچیدن هر
//      گرهٔ متنی از انتها به ابتدا انجام می‌شود تا offsetهای بعدی خراب نشوند؛
//   ۲) بازه‌ای که از مرز عنصرها می‌گذرد (مثلاً «<i>sit</i> tight») تکه‌تکه پیچیده
//      می‌شود — surroundContents در این حالت خطا می‌داد و واژه رنگ نمی‌شد؛
//   ۳) CFIهای ذخیره‌شده همیشه نسبت به DOM اصلی (بدون span) ساخته می‌شوند؛ با
//      ignoreClass در epub.js و toTextBoundaries پایین.

export const WORD_CLASS = 'll-word';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const isWordSpan = (n, cls) => !!n && n.nodeType === ELEMENT_NODE && n.classList?.contains(cls);

/** همهٔ spanهای رنگی را برمی‌دارد و گره‌های متنی تکه‌شده را دوباره یکی می‌کند. */
export function unwrapWords(doc, cls = WORD_CLASS) {
  const parents = new Set();
  doc.querySelectorAll(`span.${cls}`).forEach((span) => {
    const parent = span.parentNode;
    if (!parent) return;
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    parents.add(parent);
  });
  parents.forEach((p) => p.normalize());
  return parents.size > 0;
}

/** تکه‌های متنیِ یک بازه: [{node, start, end}] */
export function textSegments(range) {
  const segs = [];
  const push = (node, start, end) => { if (end > start) segs.push({ node, start, end }); };
  const root = range.commonAncestorContainer;
  if (root.nodeType === TEXT_NODE) {
    push(root, range.startOffset, range.endOffset);
    return segs;
  }
  const doc = root.ownerDocument || root;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!range.intersectsNode(n)) continue;
    const start = n === range.startContainer ? range.startOffset : 0;
    const end = n === range.endContainer ? range.endOffset : n.data.length;
    push(n, start, end);
  }
  return segs;
}

const SKIP_PARENTS = new Set(['script', 'style', 'title', 'head', 'svg', 'math', 'textarea']);

/**
 * بازه‌ها را (که روی DOM دست‌نخورده ساخته شده‌اند) در span رنگی می‌پیچد.
 * items: [{ range, id }] — بازه‌های هم‌پوشان ادغام می‌شوند. تعداد spanها را برمی‌گرداند.
 */
export function wrapRanges(doc, items, cls = WORD_CLASS) {
  const byNode = new Map();
  for (const { range, id } of items) {
    if (!range || range.collapsed) continue;
    for (const seg of textSegments(range)) {
      const parent = seg.node.parentNode;
      if (!parent || isWordSpan(parent, cls)) continue;
      if (SKIP_PARENTS.has(String(parent.localName || '').toLowerCase())) continue;
      if (!seg.node.data.slice(seg.start, seg.end).trim()) continue;
      if (!byNode.has(seg.node)) byNode.set(seg.node, []);
      byNode.get(seg.node).push({ start: seg.start, end: seg.end, id });
    }
  }
  let count = 0;
  for (const [node, segs] of byNode) {
    segs.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged = [];
    for (const s of segs) {
      const last = merged[merged.length - 1];
      if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else merged.push({ ...s });
    }
    // از انتها به ابتدا: node همیشه بخش آغازین را نگه می‌دارد، پس offsetهای قبلی معتبر می‌مانند
    for (let i = merged.length - 1; i >= 0; i--) {
      const { start, end, id } = merged[i];
      if (end < node.data.length) node.splitText(end);
      const middle = start > 0 ? node.splitText(start) : node;
      const span = doc.createElementNS(XHTML_NS, 'span');
      span.setAttribute('class', cls);
      if (id != null) span.setAttribute('data-word-id', String(id));
      middle.parentNode.insertBefore(span, middle);
      span.appendChild(middle);
      count++;
    }
  }
  return count;
}

/** گروه گره‌های متنی که پیش از پیچیدن یک گرهٔ متنی بوده‌اند (متن + spanهای رنگی مجاور). */
function textRun(node, cls) {
  const anchor = isWordSpan(node.parentNode, cls) ? node.parentNode : node;
  const isMember = (n) => !!n && (n.nodeType === TEXT_NODE || isWordSpan(n, cls));
  let first = anchor;
  while (isMember(first.previousSibling)) first = first.previousSibling;
  const texts = [];
  for (let n = first; isMember(n); n = n.nextSibling) {
    if (n.nodeType === TEXT_NODE) texts.push(n);
    else n.childNodes.forEach((c) => { if (c.nodeType === TEXT_NODE) texts.push(c); });
  }
  return texts;
}

/**
 * متن منطقیِ اطراف (node, offset) — انگار spanها وجود ندارند.
 * برای پیدا کردن کل واژه وقتی بخشی از آن رنگ شده است.
 */
export function logicalText(node, offset, cls = WORD_CLASS) {
  const texts = textRun(node, cls);
  let text = '';
  let pos = offset;
  for (const t of texts) {
    if (t === node) pos = text.length + offset;
    text += t.data;
  }
  const locate = (i) => {
    let acc = 0;
    for (const t of texts) {
      const len = t.data.length;
      if (i <= acc + len) return { node: t, offset: i - acc };
      acc += len;
    }
    const last = texts[texts.length - 1];
    return { node: last, offset: last.data.length };
  };
  return { text, offset: pos, locate };
}

function firstText(node) {
  if (node.nodeType === TEXT_NODE) return node;
  const w = (node.ownerDocument || node).createTreeWalker(node, 4);
  return w.nextNode();
}
function lastText(node) {
  if (node.nodeType === TEXT_NODE) return node;
  const w = (node.ownerDocument || node).createTreeWalker(node, 4);
  let last = null;
  for (let n = w.nextNode(); n; n = w.nextNode()) last = n;
  return last;
}

/**
 * مرزهای عنصری بازه را به مرز گرهٔ متنی معادل تبدیل می‌کند (یک Range جدید).
 * EpubCFI با ignoreClass فقط مرزهای متنی را درست اصلاح می‌کند و برای مرز عنصری خطا می‌دهد.
 */
export function toTextBoundaries(range) {
  const doc = range.startContainer.ownerDocument || range.startContainer;
  const fix = (container, offset, isEnd) => {
    if (container.nodeType === TEXT_NODE) return { node: container, offset };
    const kids = container.childNodes;
    if (!isEnd && offset < kids.length) {
      const t = firstText(kids[offset]);
      if (t && container.contains(t)) return { node: t, offset: 0 };
    }
    if (offset > 0) {
      const t = lastText(kids[offset - 1]);
      if (t) return { node: t, offset: t.data.length };
    }
    if (offset < kids.length) {
      const t = firstText(kids[offset]);
      if (t) return { node: t, offset: 0 };
    }
    return { node: container, offset };
  };
  const s = fix(range.startContainer, range.startOffset, false);
  const e = range.collapsed ? s : fix(range.endContainer, range.endOffset, true);
  const out = doc.createRange();
  out.setStart(s.node, s.offset);
  out.setEnd(e.node, e.offset);
  return out;
}
