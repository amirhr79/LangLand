// هستهٔ دیکشنری — قالب باینری LLD2، بدون هیچ وابستگی (جایگزین SQLite/WASM).
// جستجوی دودویی روی کلیدهای مرتب + ریشه‌یابی واژه‌های صرف‌شده.
import { normalizeTerm, stemCandidates } from './text.js';
import { IDIOMS } from './idioms.js';
import { MAGPIE_IDIOM_TERMS } from './idioms-magpie.js';

// Word-for-word glosses used only for corpus-derived idioms without a hand-written literal.
// These are intentionally approximate; the figurative Persian sense still comes from the phrase dictionary.
const LITERAL_TOKEN_GLOSSES = Object.freeze({
  a: 'یک', an: 'یک', the: 'آن', and: 'و', or: 'یا', but: 'اما', as: 'مثل',
  to: 'به', of: 'از', in: 'در', on: 'روی', at: 'در', by: 'با', for: 'برای',
  from: 'از', with: 'با', without: 'بدون', into: 'به‌داخل', out: 'بیرون',
  up: 'بالا', down: 'پایین', over: 'بالای', under: 'زیر', off: 'جدا از',
  around: 'اطراف', across: 'از عرض', through: 'از میان', between: 'میان',
  behind: 'پشت', before: 'پیش از', after: 'پس از', along: 'در امتداد',
  against: 'علیه', upon: 'بر', about: 'دربارهٔ', beyond: 'فراتر از',
  all: 'همه', any: 'هر', no: 'نه', one: 'یک', two: 'دو',
  someone: 'کسی', somebody: 'کسی', something: 'چیزی', anyone: 'هر کسی',
  anybody: 'هر کسی', anything: 'هر چیزی', everyone: 'همه', everybody: 'همه',
  everything: 'همه‌چیز', sb: 'کسی', sth: 'چیزی',
  "one's": 'خود', "someone's": 'کسیِ', "somebody's": 'کسیِ', "anyone's": 'هر کسیِ',
  you: 'تو', your: 'تو', yourself: 'خودت', my: 'من', me: 'من', myself: 'خودم',
  we: 'ما', us: 'ما', our: 'ما', they: 'آنها', them: 'آنها', their: 'آنها',
  he: 'او', him: 'او', his: 'او', she: 'او', her: 'او', it: 'آن', its: 'آن',
  long: 'بلند', short: 'کوتاه', run: 'دویدن', bear: 'حمل‌کردن', mind: 'ذهن',
  view: 'دیدگاه', scratch: 'خراش', least: 'کمترین', fall: 'افتادن', follow: 'دنبال‌کردن',
  suit: 'لباس', question: 'پرسش', rank: 'رتبه', file: 'پرونده', face: 'چهره',
  change: 'تغییر', hand: 'دست', go: 'رفتن', public: 'عمومی', fire: 'آتش',
  take: 'گرفتن', stock: 'موجودی', scene: 'صحنه', pull: 'کشیدن', come: 'آمدن',
  age: 'سن', say: 'گفتن', board: 'تخته', hook: 'قلاب', think: 'فکرکردن',
  twice: 'دو بار', rule: 'قاعده', beg: 'التماس‌کردن', end: 'پایان', day: 'روز',
  root: 'ریشه', vengeance: 'انتقام', measure: 'اندازه', make: 'ساختن', history: 'تاریخ',
  token: 'نشان', break: 'شکستن', even: 'برابر', keep: 'نگه‌داشتن', peace: 'صلح',
  tune: 'آهنگ', alone: 'تنها', new: 'جدید', ground: 'زمین', jump: 'پریدن',
  conclusion: 'نتیجه‌گیری', counter: 'پیشخوان', thing: 'چیز', plunge: 'شیرجه',
  larger: 'بزرگ‌تر', life: 'زندگی', easy: 'آسان', paid: 'پرداخت‌شده',
  swing: 'تاب‌خوردن', clean: 'تمیز', once: 'یک‌بار', while: 'زمانی که', spring: 'بهار',
  steer: 'هدایت‌کردن', flesh: 'گوشت', bars: 'میله‌ها', tongue: 'زبان', cheek: 'گونه',
  riot: 'شورش', table: 'میز', grab: 'گرفتن', light: 'نور', show: 'نمایش',
  company: 'شرکت', paper: 'کاغذ', heart: 'قلب', soul: 'روح', hold: 'نگه‌داشتن',
  line: 'خط', lost: 'گم‌شده', net: 'تور', red: 'قرمز', leave: 'ترک‌کردن',
  cut: 'بریدن', dried: 'خشک‌شده', wide: 'عریض', mark: 'نشان', bright: 'روشن',
  picture: 'تصویر', record: 'سابقه', tight: 'محکم', bits: 'تکه‌ها', bobs: 'خرده‌ریز',
  court: 'دادگاه', buck: 'دلار', rear: 'عقب', lie: 'دروغ', low: 'پایین', spur: 'مهمیز',
  moment: 'لحظه', hint: 'اشاره', night: 'شب', wall: 'دیوار', arms: 'بازوها',
  nick: 'شکاف', time: 'زمان', being: 'بودن', neck: 'گردن', dry: 'خشک', world: 'جهان',
  home: 'خانه', insult: 'توهین', injury: 'آسیب', bluff: 'بلوف', ice: 'یخ',
  mend: 'ترمیم', limb: 'اندام', waves: 'موج‌ها', ways: 'راه‌ها', eye: 'چشم',
  hell: 'جهنم', breeze: 'نسیم', cloud: 'ابر', sundry: 'متفرقه',
  those: 'آنها', that: 'آن', this: 'این', these: 'اینها', better: 'بهتر', safe: 'امن',
  sorry: 'متأسف', betwixt: 'میان', "bob's": 'باب', beggars: 'گداها', choosers: 'انتخاب‌کنندگان',
  "can't": 'نمی‌توانند', "i'll": 'من خواهم', will: 'خواهد', would: 'می‌خواست', what: 'چه',
  "what's": 'هزینه چیست', luck: 'بخت', have: 'داشتن', bring: 'آوردن', bacon: 'بیکن',
  charity: 'خیریه', begins: 'آغاز می‌شود', hatch: 'دریچه', bill: 'صورت‌حساب', tied: 'بسته',
  beans: 'لوبیاها', gild: 'زراندودکردن', halves: 'نصف‌ها', overboard: 'از کشتی به بیرون',
  park: 'پارک', ballpark: 'زمین بیسبال', stone: 'سنگ', licence: 'مجوز',
  license: 'مجوز', print: 'چاپ‌کردن', money: 'پول', live: 'زندگی‌کردن', sin: 'گناه',
  nip: 'نیشگون', tuck: 'تا زدن', miss: 'از دست‌دادن', trick: 'ترفند', bitten: 'گزیده',
  shy: 'خجالتی', possum: 'صاریغ', play: 'بازی‌کردن', tan: 'دباغی‌کردن', hide: 'پوست',
  max: 'بیشینه', snuff: 'انفیه', damage: 'آسیب', head: 'سر', heels: 'پاشنه‌ها',
  tail: 'دم', crow: 'کلاغ', flies: 'پرواز می‌کند', unturned: 'برنگشته',
  full: 'پر', easier: 'آسان‌تر', done: 'انجام‌شده', does: 'انجام می‌دهد',
  'i': 'من', 'sine': 'گناه', 'mississippi': 'از دست‌دادن',
});

const LITERAL_PHRASE_GLOSSES = Object.freeze({
  'in the long run': 'در دوی طولانی',
  'for the time being': 'برای زمانِ بودن',
  'as luck would have it': 'چنان‌که بخت می‌خواست آن را',
  'by and large': 'با و بزرگ',
  'to say the least': 'برای گفتنِ کمترین',
  'out of the question': 'بیرون از پرسش',
  'on the face of it': 'روی چهرهٔ آن',
  'by heart': 'با قلب',
  'behind the scenes': 'پشت صحنه‌ها',
  'at the end of the day': 'در پایانِ روز',
  'in the short run': 'در دوی کوتاه',
  'by the same token': 'با همان نشان',
  'off the hook': 'از قلاب جدا',
  'go without saying': 'رفتن بدون گفتن',
  'across the board': 'از عرض تخته',
  'think twice': 'فکرکردن دو بار',
  'come of age': 'آمدن به سن',
  'go hand in hand': 'رفتن دست در دست',
  'fall short': 'افتادن کوتاه',
  'under fire': 'زیر آتش',
  'face to face': 'چهره در چهره',
  'behind bars': 'پشت میله‌ها',
  'break even': 'شکستنِ برابر',
  'in the nick of time': 'در لحظهٔ آخر زمان',
});

function readU32(bytes, off) {
  return (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
}

function hasMagic(bytes) {
  return bytes[0] === 0x4c && bytes[1] === 0x4c && bytes[2] === 0x44 && bytes[3] === 0x32; // 'LLD2'
}

// جستجوی دودویی روی آرایهٔ کلیدهای مرتب (ترتیب بایتی UTF-8 با ترتیب رشتهٔ JS برای BMP یکسان است).
function bsearch(terms, key) {
  let lo = 0, hi = terms.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = terms[mid];
    if (t === key) return mid;
    if (t < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/**
 * باز کردن قالب باینری LLD2 (بخش مدخل‌ها + بخش عبارت‌ها).
 * دیکشنری فارسی و انگلیسی زبان‌لند هر دو از همین قالب استفاده می‌کنند و فقط
 * شکل payload هر مدخل با هم فرق دارد.
 */
export function openLld2(bytes) {
  if (bytes.length < 48 || !hasMagic(bytes)) {
    throw new Error('قالب دیکشنری نامعتبر است');
  }
  const entryCount = readU32(bytes, 8) >>> 0;
  const phraseCount = readU32(bytes, 12) >>> 0;
  const offs = [];
  for (let i = 0; i < 8; i++) offs.push(readU32(bytes, 16 + i * 4) >>> 0);
  offs.push(bytes.length);
  const dec = new TextDecoder('utf-8');

  function loadSection(ti, oi, di, count) {
    const termsBlob = bytes.subarray(offs[ti], offs[ti + 1]);
    const termOff = bytes.subarray(offs[oi], offs[oi + 1]);
    const dataOff = bytes.subarray(offs[di], offs[di + 1]);
    const dataBlob = bytes.subarray(offs[di + 1], offs[di + 2]); // data section follows dataOffsets
    const terms = new Array(count);
    for (let i = 0; i < count; i++) {
      const start = readU32(termOff, i * 4) >>> 0;
      const end = readU32(termOff, (i + 1) * 4) >>> 0;
      terms[i] = dec.decode(termsBlob.subarray(start, end));
    }
    return { terms, termOff, dataOff, dataBlob };
  }

  // بخش‌ها: [entryTerms, entryTermOffsets, entryDataOffsets, entryData, phrase…]
  const entries = loadSection(0, 1, 2, entryCount);
  const phrases = loadSection(4, 5, 6, phraseCount);

  function payload(sec, i) {
    const start = readU32(sec.dataOff, i * 4) >>> 0;
    const end = readU32(sec.dataOff, (i + 1) * 4) >>> 0;
    return JSON.parse(dec.decode(sec.dataBlob.subarray(start, end)));
  }

  function findEntry(key) {
    const i = bsearch(entries.terms, key);
    return i < 0 ? null : payload(entries, i);
  }
  function findPhrase(key) {
    const i = bsearch(phrases.terms, key);
    return i < 0 ? null : payload(phrases, i);
  }

  return { entryCount, phraseCount, findEntry, findPhrase };
}

export function createDict(bytes, { includeIdioms = true } = {}) {
  const { entryCount, phraseCount, findEntry, findPhrase } = openLld2(bytes);

  function makeEntry(key, rec, via) {
    const senses = rec.s || [];
    const meaning = senses.length ? senses[0].tr.join('، ') : '';
    return { term: key, display: rec.t || key, pron: rec.p || '', kind: 'entry', senses, meaning, via: via || null };
  }
  function makePhrase(key, rec) {
    return { term: key, display: rec.t || key, pron: '', kind: 'phrase', head: rec.h || '', senses: [{ g: [], tr: [rec.f] }], meaning: rec.f, via: null };
  }

  function makeIdiom(idiom, via = null) {
    const term = normalizeTerm(idiom.term);
    const phraseMeaning = findPhrase(term)?.f || '';
    const figurativeMeaning = idiom.meaning || phraseMeaning;
    if (!figurativeMeaning) throw new Error(`idiom has no Persian meaning: ${term}`);
    const literalApprox = !idiom.literal;
    const literal = idiom.literal || literalGloss(term);
    const literalLabel = literalApprox ? 'ترجمهٔ واژه‌به‌واژهٔ تقریبی' : 'ترجمهٔ تحت‌اللفظی';
    const meaning = `${figurativeMeaning} — ${literalLabel}: ${literal}`;
    return {
      term,
      display: idiom.term,
      pron: '',
      kind: 'idiom',
      senses: [{ g: [], tr: [figurativeMeaning] }],
      meaning,
      literal,
      literalApprox,
      note: idiom.note || '',
      via,
    };
  }

  function phraseTokens(value) {
    return normalizeTerm(value).match(/[a-z0-9]+(?:'[a-z0-9]+)*/g) || [];
  }

  function literalWord(word) {
    const normalized = normalizeTerm(word);
    if (LITERAL_TOKEN_GLOSSES[normalized]) return LITERAL_TOKEN_GLOSSES[normalized];
    for (const stem of stemCandidates(normalized)) {
      if (LITERAL_TOKEN_GLOSSES[stem]) return LITERAL_TOKEN_GLOSSES[stem];
    }
    const entry = lookupWord(normalized);
    const raw = entry?.senses?.[0]?.tr?.[0] || '';
    const gloss = raw.replace(/^\s*\d+\s*[-.)]\s*/, '').replace(/\([^)]*\)/g, '')
      .split(/[،,;؛|/]/, 1)[0].trim();
    return gloss && gloss.length <= 24 && !gloss.startsWith('رجوع شود') ? gloss : normalized;
  }

  function literalGloss(term) {
    const normalized = normalizeTerm(term);
    return LITERAL_PHRASE_GLOSSES[normalized] || phraseTokens(normalized).map(literalWord).join(' ');
  }

  const idiomByPattern = new Map();
  const idiomTrie = { children: new Map(), idiom: null };
  const idiomTerms = new Set();
  const idioms = includeIdioms
    ? [...IDIOMS, ...MAGPIE_IDIOM_TERMS.map((term) => ({ term }))]
    : [];
  for (const idiom of idioms) {
    const canonical = normalizeTerm(idiom.term);
    idiomTerms.add(canonical);
    for (const pattern of [idiom.term, ...(idiom.aliases || [])]) {
      const key = normalizeTerm(pattern);
      const previous = idiomByPattern.get(key);
      if (previous && previous !== idiom) throw new Error(`duplicate idiom pattern: ${key}`);
      idiomByPattern.set(key, idiom);
      const tokens = phraseTokens(key);
      if (tokens.length < 2) throw new Error(`idiom must contain at least two words: ${key}`);
      let node = idiomTrie;
      for (const token of tokens) {
        if (!node.children.has(token)) node.children.set(token, { children: new Map(), idiom: null });
        node = node.children.get(token);
      }
      if (node.idiom && node.idiom !== idiom) throw new Error(`duplicate idiom token path: ${key}`);
      node.idiom = idiom;
    }
  }

  function findIdiomsInText(query) {
    return matchIdiomsInTokens(phraseTokens(query), idiomTrie, stemCandidates)
      .map(({ idiom, matched }) => makeIdiom(idiom, matched === normalizeTerm(idiom.term) ? null : matched));
  }

  const idiomCount = [...idiomTerms].filter((term) => !findEntry(term) && !findPhrase(term)).length;

  function lookupWord(word) {
    const direct = findEntry(word);
    if (direct) return makeEntry(word, direct);
    for (const c of stemCandidates(word)) {
      const rec = findEntry(c);
      if (rec) return makeEntry(c, rec, word);
    }
    return null;
  }

  function lookup(raw) {
    const original = String(raw ?? '').trim();
    const query = normalizeTerm(raw);
    if (!query) return { query: '', original, entries: [], notFound: [] };

    const exactIdiom = idiomByPattern.get(query);
    if (exactIdiom) {
      const canonical = normalizeTerm(exactIdiom.term);
      return { query, original, entries: [makeIdiom(exactIdiom, query === canonical ? null : query)], notFound: [] };
    }

    const e = findEntry(query);
    if (e) return { query, original, entries: [makeEntry(query, e)], notFound: [] };
    const p = findPhrase(query);
    if (p) return { query, original, entries: [makePhrase(query, p)], notFound: [] };

    const idiomsInText = findIdiomsInText(query);
    if (idiomsInText.length) return { query, original, entries: idiomsInText, notFound: [] };

    const parts = query.split(/[\s-]+/).filter(Boolean);
    if (parts.length > 1) {
      // عبارت‌های فعلیِ صرف‌شده: هر جایگاه را با ریشه‌های ممکن جایگزین کن
      // (مثلاً gave up → give up، taking care → take care، looked after → look after).
      for (let i = 0; i < parts.length; i++) {
        for (const c of stemCandidates(parts[i])) {
          const variant = parts.map((w, j) => (j === i ? c : w)).join(' ');
          const pv = findPhrase(variant);
          if (pv) return { query, original, entries: [makePhrase(variant, pv)], notFound: [] };
          const ev = findEntry(variant);
          if (ev) return { query, original, entries: [makeEntry(variant, ev)], notFound: [] };
        }
      }
      const entries = [];
      const notFound = [];
      for (const part of parts) {
        const w = lookupWord(part);
        if (w) entries.push(w);
        else notFound.push(part);
      }
      return { query, original, entries, notFound };
    }

    const w = lookupWord(query);
    return { query, original, entries: w ? [w] : [], notFound: w ? [] : [query] };
  }

  return { lookup, count: entryCount + phraseCount + idiomCount, entryCount, phraseCount, idiomCount, idiomTermCount: idiomTerms.size };
}

/**
 * یافتن اصطلاح‌ها در دنباله‌ای از توکن‌ها با پیمایش trie.
 * همهٔ شاخه‌های ممکن (شکل اصلی و ریشه‌های هر توکن) هم‌زمان دنبال می‌شوند؛
 * قبلاً پیمایش حریصانه اولین شاخه را برمی‌داشت و مثلاً در «sitting tight»
 * شاخهٔ «sitting» (از sitting pretty) انتخاب می‌شد و «sit tight» پیدا نمی‌شد.
 * در هر نقطهٔ شروع، طولانی‌ترین تطابق برگزیده می‌شود؛ در تساوی، شکل اصلی بر ریشه مقدم است.
 */
export function matchIdiomsInTokens(tokens, trie, stemCandidates) {
  const found = [];
  for (let start = 0; start < tokens.length; start++) {
    let states = [trie];
    let bestIdiom = null;
    let bestEnd = start;
    for (let end = start; end < tokens.length; end++) {
      const forms = [...new Set([tokens[end], ...stemCandidates(tokens[end])])];
      const nextStates = [];
      for (const node of states) {
        for (const form of forms) {
          const next = node.children.get(form);
          if (next && !nextStates.includes(next)) nextStates.push(next);
        }
      }
      if (!nextStates.length) break;
      states = nextStates;
      const complete = states.find((node) => node.idiom);
      if (complete) {
        bestIdiom = complete.idiom;
        bestEnd = end + 1;
      }
    }
    if (bestIdiom) {
      found.push({ idiom: bestIdiom, matched: tokens.slice(start, bestEnd).join(' ') });
      start = bestEnd - 1;
    }
  }
  return found;
}
