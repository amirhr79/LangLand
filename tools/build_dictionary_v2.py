#!/usr/bin/env python3
"""ساخت دیکشنری ساخت‌یافتهٔ زبان‌لند از فرهنگ آریانپور (TEI).

منبع: ilius/aryanpour-tei — Aryanpour Dictionary, CC BY-SA 3.0.
خروجی: assets/dictionary.ll.gz  (قالب باینری فشرده، بدون نیاز به SQLite/WASM)

قالب باینری (پس از gunzip):
  magic 'LLD2' | uint32 version | uint32 entryCount | uint32 phraseCount
  uint32 offsets[8]:
    entryTerms, entryTermOffsets, entryDataOffsets, entryData,
    phraseTerms, phraseTermOffsets, phraseDataOffsets, phraseData
  سپس بخش‌ها به همان ترتیب.
  هر بخش terms: بایت‌های UTF-8 پیوستهٔ کلیدهای نرمال‌شده (مرتب بایتی).
  آرایهٔ offsets: uint32 little-endian به طول count+1.
  بخش data: پیوند JSONهای فشردهٔ هر مدخل.
"""
import gzip
import json
import os
import re
import struct
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = sys.argv[1] if len(sys.argv) > 1 else '/tmp/dictsrc/aryanpour-tei-main/aryanpour.parts'
OUT = os.path.join(ROOT, 'assets', 'dictionary.ll.gz')

AR2FA = str.maketrans({'\u064a': '\u06cc', '\u0643': '\u06a9', '\u0649': '\u06cc', '\u0624': '\u0648', '\u0623': '\u0627', '\u0625': '\u0627'})
EDGE = r"""\s'"()‘’“”,.;:!?…،؛؟\[\]{}<>*"""
EDGE_RE = re.compile(f'^[{EDGE}]+|[{EDGE}]+$')

# برچسب‌های نقش دستوری که برای واژه‌های کوتاهِ پرکاربرد اولویت دارند
FUNCTION_POS = {'ضمیر', 'حرف نکره', 'حرف تعریف', 'حرف اضافه', 'حرف ربط', 'فعل کمکی', 'حرف ندا'}


def norm_term(s):
    s = s.replace('\u2019', "'").replace('\u2018', "'")
    s = s.replace('\u2013', '-').replace('\u2014', '-')
    s = s.lower()
    s = re.sub(r'\s+', ' ', s).strip()
    return EDGE_RE.sub('', s)


def clean_fa(s):
    s = s.translate(AR2FA)
    s = s.replace('\u200f', '').replace('\u200e', '').replace('\u200d', '')
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip().strip('\u200c').strip()


def ln(el):
    return el.tag.split('}')[-1]


def text(el):
    return ''.join(el.itertext()).strip()


def xml_lang(el):
    return el.get('{http://www.w3.org/XML/1998/namespace}lang') or el.get('lang') or ''


def direct_children(el, name):
    return [c for c in el if ln(c) == name]


def collect_pos(sense):
    pos = []
    for gg in direct_children(sense, 'gramGrp'):
        for p in gg.iter():
            if ln(p) == 'pos':
                label = clean_fa(text(p)) or p.get('norm', '')
                if label and label not in pos:
                    pos.append(label)
    return pos


def parse_sense(sense, inherited_pos, out):
    """بازگشتی: معنی هر sense را با نقش دستوریِ ارثی ثبت می‌کند."""
    pos = inherited_pos + [p for p in collect_pos(sense) if p not in inherited_pos]
    trans = []
    for cit in direct_children(sense, 'cit'):
        if cit.get('type') == 'trans':
            for q in cit.iter():
                if ln(q) == 'quote':
                    t = clean_fa(text(q))
                    if t and t not in trans:
                        trans.append(t)
    if trans:
        out.append({'g': pos, 'tr': trans})
    for child in direct_children(sense, 'sense'):
        parse_sense(child, pos, out)


def parse_entry(entry):
    forms = [f for f in entry if ln(f) == 'form']
    orths = []
    pron = ''
    for form in forms:
        for orth in form.iter():
            if ln(orth) == 'orth':
                t = text(orth)
                if t:
                    orths.append(t)
        if not pron:
            for pr in form.iter():
                if ln(pr) == 'pron':
                    pron = text(pr)
                    break
    if not orths:
        return None
    senses = []
    for sense in direct_children(entry, 'sense'):
        parse_sense(sense, [], senses)
    if not senses:
        return None
    # عبارت‌های اصطلاحی که خودِ فرهنگ با ستاره نشان کرده است
    idioms = []
    for cit in entry.iter():
        if ln(cit) == 'cit' and cit.get('type') == 'example':
            q = cit.find('quote')
            if q is None:
                continue
            raw_en = text(q)
            if not raw_en.startswith('*'):
                continue
            en = raw_en.lstrip('* ').strip()
            fa = ''
            for sub in cit.iter():
                if ln(sub) == 'cit' and sub.get('type') == 'trans':
                    for qq in sub.iter():
                        if ln(qq) == 'quote':
                            fa = clean_fa(text(qq))
                            break
                    if fa:
                        break
            if en and fa:
                idioms.append((en, fa))
    return {'orths': orths, 'pron': pron, 'senses': senses, 'idioms': idioms}


def build():
    # گروه‌بندی مدخل‌ها بر اساس کلید نرمال‌شده تا اولویت‌بندی ممکن شود
    groups = {}
    phrases = {}
    files = sorted(f for f in os.listdir(SRC_DIR) if re.match(r'^(0[2-9]|1[0-9]|2[0-7])-.*\.xml$', f))
    total_parsed = 0
    for fname in files:
        raw = open(os.path.join(SRC_DIR, fname), encoding='utf-8').read()
        try:
            root = ET.fromstring('<root>' + raw + '</root>')
        except ET.ParseError as exc:
            print('parse error', fname, exc)
            continue
        for entry in root:
            if ln(entry) != 'entry':
                continue
            parsed = parse_entry(entry)
            if not parsed:
                continue
            total_parsed += 1
            head = parsed['orths'][0]
            for orth in parsed['orths']:
                key = norm_term(orth)
                if not key:
                    continue
                groups.setdefault(key, []).append(parsed)
            for en, fa in parsed['idioms']:
                pk = norm_term(en)
                words = pk.split()
                if 2 <= len(words) <= 8 and not re.search(r'[.?!;:]', pk) and not pk[0].isdigit():
                    if pk not in phrases or len(fa) < len(phrases[pk]['f']):
                        phrases[pk] = {'t': en, 'f': fa, 'h': head}
        print(f'  {fname}: groups={len(groups)} phrases={len(phrases)}')

    entries = {}
    for key, group in groups.items():
        # برای واژه‌های کوتاه، معنیِ نقشِ دستوریِ پرکاربرد (ضمیر/حرف…) اول بیاید
        if len(key) <= 4:
            group = sorted(group, key=lambda p: 0 if any(
                any(tag in FUNCTION_POS for tag in s['g']) for s in p['senses'][:1]) else 1)
        display = group[0]['orths'][0]
        pron = next((p['pron'] for p in group if p['pron']), '')
        merged = []
        seen = set()
        for p in group:
            for s in p['senses']:
                sig = json.dumps(s, ensure_ascii=False, sort_keys=True)
                if sig not in seen:
                    seen.add(sig)
                    merged.append(s)
        rec = {'t': display, 's': merged}
        if pron:
            rec['p'] = pron
        entries[key] = rec

    for pk in list(phrases):
        if pk in entries:
            del phrases[pk]
    print(f'parsed={total_parsed} unique_entries={len(entries)} phrases={len(phrases)}')
    write_binary(entries, phrases)


def section(items):
    items = sorted(items, key=lambda kv: kv[0].encode('utf-8'))
    terms = bytearray()
    term_offsets = [0]
    data = bytearray()
    data_offsets = [0]
    for key, payload in items:
        kb = key.encode('utf-8')
        terms.extend(kb)
        term_offsets.append(len(terms))
        db = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        data.extend(db)
        data_offsets.append(len(data))
    return bytes(terms), struct.pack(f'<{len(term_offsets)}I', *term_offsets), \
        struct.pack(f'<{len(data_offsets)}I', *data_offsets), bytes(data)


def write_binary(entries, phrases):
    e_items = list(entries.items())
    p_items = list(phrases.items())
    et, eto, edo, ed = section(e_items)
    pt, pto, pdo, pd = section(p_items)
    header_size = 4 + 4 + 4 + 4 + 8 * 4
    off = header_size
    offsets = []
    for blob in (et, eto, edo, ed, pt, pto, pdo, pd):
        offsets.append(off)
        off += len(blob)
    header = b'LLD2' + struct.pack('<III', 1, len(e_items), len(p_items)) + struct.pack('<8I', *offsets)
    raw = header + et + eto + edo + ed + pt + pto + pdo + pd
    with open(OUT, 'wb') as f:
        f.write(gzip.compress(raw, compresslevel=9, mtime=0))
    print(f'raw={len(raw)/1e6:.2f}MB gz={os.path.getsize(OUT)/1e6:.2f}MB')


if __name__ == '__main__':
    build()
