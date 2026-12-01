#!/usr/bin/env python3
"""Build the offline English->Persian dictionary SQLite asset.

Source: hossein1376/English-Persian-Kindle-Custom-Dictionary (.src/Data Source.txt)
Format: variant1|variant2|...\tmeaning  (Persian meanings separated by Arabic comma)
Output: assets/dictionary.db.gz  (gzipped SQLite database, decompressed on first run)
"""
import gzip, os, re, sqlite3, sys, time

SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ref/kindle_source.txt'
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'dictionary.db.gz')
OUT = os.path.abspath(OUT)

AR2FA = str.maketrans({'\u064a': '\u06cc', '\u0643': '\u06a9', '\u0649': '\u06cc'})
EDGE_PUNCT = ' \t\r\n\'"()\u2018\u2019\u201c\u201d,.;:!?\u2026\u060c\u061b\u061f[]{}<>*'

def norm_term(s: str) -> str:
    s = s.replace('\u2019', "'").replace('\u2018', "'")
    s = s.replace('\u2013', '-').replace('\u2014', '-')
    s = s.lower()
    s = re.sub(r'\s+', ' ', s)
    return s.strip(EDGE_PUNCT)

def clean_meaning(s: str) -> str:
    s = s.translate(AR2FA)
    s = s.replace('\u200f', '').replace('\u200e', '')
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip().strip('\u200c').strip()

entries = {}
bad = 0
with open(SRC, encoding='utf-8') as f:
    for line in f:
        line = line.rstrip('\r\n')
        if '\t' not in line:
            bad += 1
            continue
        key, meaning = line.split('\t', 1)
        meaning = clean_meaning(meaning)
        if not meaning:
            bad += 1
            continue
        for variant in key.split('|'):
            term = norm_term(variant)
            if not term:
                continue
            bucket = entries.setdefault(term, [])
            if meaning not in bucket:
                bucket.append(meaning)

# واژه‌های پرکاربردی که در منبع اصلی نیستند (بررسی شده با اسکریپت واژگان رایج).
# فقط وقتی اضافه می‌شوند که در منبع وجود نداشته باشند.
SUPPLEMENTS = {
    'i': 'من (ضمیر اول‌شخص مفرد)',
    'goodbye': 'خداحافظ، بدرود',
}
for term, meaning in SUPPLEMENTS.items():
    if term not in entries:
        entries[term] = [meaning]

db_path = OUT[:-3]
if os.path.exists(db_path):
    os.remove(db_path)
con = sqlite3.connect(db_path)
con.execute('PRAGMA journal_mode=OFF')
con.execute('PRAGMA synchronous=OFF')
con.execute('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)')
con.execute('CREATE TABLE entries (term TEXT PRIMARY KEY, meaning TEXT NOT NULL)')
rows = [(t, '\u060c '.join(m)) for t, m in sorted(entries.items())]
con.executemany('INSERT INTO entries (term, meaning) VALUES (?, ?)', rows)
con.executemany('INSERT INTO meta (key, value) VALUES (?, ?)', [
    ('source', 'hossein1376/English-Persian-Kindle-Custom-Dictionary (free)'),
    ('entries', str(len(rows))),
    ('built_at', time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())),
])
con.commit()
con.execute('VACUUM')
con.close()

raw = open(db_path, 'rb').read()
with open(OUT, 'wb') as f:
    f.write(gzip.compress(raw, compresslevel=9, mtime=0))
os.remove(db_path)

print(f'unique terms: {len(rows):,}')
print(f'skipped lines: {bad}')
print(f'db raw: {len(raw)/1e6:.1f} MB, gz: {os.path.getsize(OUT)/1e6:.1f} MB')
# sanity lookups
con = sqlite3.connect(db_path.replace('.db', '.check.db')) if False else None
import tempfile, shutil
tmp = tempfile.mktemp(suffix='.db')
with open(tmp, 'wb') as f:
    f.write(gzip.decompress(open(OUT, 'rb').read()))
c = sqlite3.connect(tmp)
for w in ['bring', 'street', 'household', 'ran', 'kick the bucket', 'look after', 'unique']:
    r = c.execute('SELECT meaning FROM entries WHERE term=?', (w,)).fetchone()
    print(f'  {w}: {r[0][:70] if r else "MISSING"}')
print('rows in db:', c.execute('SELECT COUNT(*) FROM entries').fetchone()[0])
c.close()
os.remove(tmp)
