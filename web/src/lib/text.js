// ابزارهای متن — پورت جاوااسکریپتی منطق برنامهٔ اندروید (text_utils.dart).

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function faDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => FA_DIGITS[+d]);
}

export function collapseWhitespace(input) {
  return String(input ?? '')
    .replace(/[\u200f\u200e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const EDGE_PUNCT = /^[\s'"()‘’“”,.;:!?…،؛؟\[\]{}<>*]+|[\s'"()‘’“”,.;:!?…،؛؟\[\]{}<>*]+$/g;

export function normalizeTerm(input) {
  let s = String(input ?? '').replace(/[\u2019\u2018]/g, "'");
  s = s.replace(/[\u2013\u2014]/g, '-');
  s = s.toLowerCase();
  s = collapseWhitespace(s);
  return s.replace(EDGE_PUNCT, '');
}

const isConsonant = (ch) => !'aeiou'.includes(ch);

export const IRREGULARS = {
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', being: 'be',
  has: 'have', had: 'have',
  does: 'do', did: 'do', done: 'do',
  goes: 'go', went: 'go', gone: 'go',
  says: 'say', said: 'say',
  made: 'make',
  broke: 'break', broken: 'break',
  saw: 'see', seen: 'see',
  took: 'take', taken: 'take',
  came: 'come',
  gave: 'give', given: 'give',
  got: 'get', gotten: 'get',
  knew: 'know', known: 'know',
  thought: 'think',
  found: 'find',
  told: 'tell',
  brought: 'bring',
  bought: 'buy',
  caught: 'catch',
  taught: 'teach',
  felt: 'feel',
  left: 'leave',
  lost: 'lose',
  met: 'meet',
  paid: 'pay',
  put: 'put',
  read: 'read',
  ran: 'run',
  sang: 'sing', sung: 'sing',
  sat: 'sit',
  spoke: 'speak', spoken: 'speak',
  stood: 'stand',
  swam: 'swim', swum: 'swim',
  threw: 'throw', thrown: 'throw',
  understood: 'understand',
  woke: 'wake', woken: 'wake',
  won: 'win',
  wrote: 'write', written: 'write',
  children: 'child',
  men: 'man', women: 'woman',
  teeth: 'tooth', feet: 'foot',
  mice: 'mouse', geese: 'goose',
  people: 'person',
  better: 'good', best: 'good',
  worse: 'bad', worst: 'bad',
  more: 'many', most: 'many',
  further: 'far', farther: 'far',
};

export function stemCandidates(word) {
  const out = [];
  const add = (w) => {
    if (w.length > 1 && w !== word && !out.includes(w)) out.push(w);
  };
  const undouble = (base) => {
    if (base.length > 2 && isConsonant(base[base.length - 1]) &&
        base[base.length - 1] === base[base.length - 2]) {
      add(base.slice(0, -1));
    }
  };

  const irregular = IRREGULARS[word];
  if (irregular) add(irregular);

  if (word.endsWith("'s")) add(word.slice(0, -2));
  if (word.endsWith("s'")) add(word.slice(0, -1));

  if (word.endsWith('ies') && word.length > 4) add(word.slice(0, -3) + 'y');
  if (word.endsWith('ves') && word.length > 4) {
    add(word.slice(0, -3) + 'f');
    add(word.slice(0, -3) + 'fe');
  }
  if (word.endsWith('es') && word.length > 3) {
    const base = word.slice(0, -2);
    if (/(s|x|z|ch|sh)$/.test(base)) add(base);
  }
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) add(word.slice(0, -1));

  if (word.endsWith('ied') && word.length > 4) add(word.slice(0, -3) + 'y');
  if (word.endsWith('ed') && word.length > 3) {
    const base = word.slice(0, -2);
    add(base); add(base + 'e'); undouble(base);
  }
  if (word.endsWith('ing') && word.length > 4) {
    const base = word.slice(0, -3);
    add(base); add(base + 'e'); undouble(base);
  }
  if (word.endsWith('ily') && word.length > 4) add(word.slice(0, -3) + 'y');
  if (word.endsWith('ly') && word.length > 4) add(word.slice(0, -2));
  if (word.endsWith('er') && word.length > 3) {
    const base = word.slice(0, -2);
    add(base); add(base + 'e'); undouble(base);
  }
  if (word.endsWith('est') && word.length > 4) {
    const base = word.slice(0, -3);
    add(base); add(base + 'e'); undouble(base);
  }
  return out;
}

const ABBREVIATIONS = [
  'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'St.', 'Jr.', 'Sr.', 'vs.', 'etc.',
  'e.g.', 'i.e.', 'No.', 'Fig.', 'Capt.', 'Lt.', 'Sgt.', 'Rev.', 'Hon.',
  'U.S.', 'U.K.', 'a.m.', 'p.m.',
];

export function splitSentences(text) {
  let protectedText = text;
  const tokens = [];
  ABBREVIATIONS.forEach((abbr, i) => {
    const token = `\u0000${i}\u0000`;
    protectedText = protectedText.split(abbr).join(token);
    tokens.push(token);
  });
  const parts = protectedText.split(/(?<=[.!?…])["’”)\]]*\s+/);
  const result = [];
  for (let part of parts) {
    tokens.forEach((token, i) => { part = part.split(token).join(ABBREVIATIONS[i]); });
    const t = part.trim();
    if (t) result.push(t);
  }
  return result;
}

export function extractSentence(pageText, selection) {
  const text = collapseWhitespace(pageText);
  const sel = collapseWhitespace(selection);
  if (!sel) return '';
  if (!text) return sel;

  const selLower = sel.toLowerCase();
  const sentences = splitSentences(text);
  const collect = (needle) => {
    const buf = [];
    let found = false;
    for (const s of sentences) {
      if (s.toLowerCase().includes(needle)) { buf.push(s); found = true; }
      else if (found) break;
    }
    return found ? buf.join(' ') : null;
  };
  let out = collect(selLower);
  if (out == null) out = collect(selLower.replace(/'/g, '\u2019'));
  if (out == null) return sel;

  if (out.length > 420) {
    const i = out.toLowerCase().indexOf(selLower);
    const at = i < 0 ? 0 : i;
    const start = Math.max(0, at - 120);
    const end = Math.min(out.length, at + sel.length + 220);
    out = (start > 0 ? '…' : '') + out.slice(start, end) + (end < out.length ? '…' : '');
  }
  return out;
}

export function formatInterval(ms) {
  const seconds = Math.floor(ms / 1000);
  if (seconds <= 0) return 'الان';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `${faDigits(seconds)} ثانیه`;
  if (minutes < 60) return `${faDigits(minutes)} دقیقه`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${faDigits(hours)} ساعت`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${faDigits(days)} روز`;
  if (days < 365) return `${faDigits(Math.floor(days / 30))} ماه`;
  return `${faDigits(Math.floor(days / 365))} سال`;
}

export function dueLabel(dueMs, { isNew = false, now = Date.now() } = {}) {
  if (isNew) return 'جدید';
  const diff = dueMs - now;
  if (diff <= 0) return 'آمادهٔ مرور';
  return formatInterval(diff);
}

export function meaningLines(meaning) {
  return String(meaning ?? '').split('،').map((s) => s.trim()).filter(Boolean);
}
