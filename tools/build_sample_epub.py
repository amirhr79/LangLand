#!/usr/bin/env python3
"""ساخت کتاب نمونهٔ EPUB برای تست زبان‌لند.

همهٔ واژه‌های این کتاب در دیکشنری آفلاین برنامه موجودند تا بتوانید
جریان کامل (انتخاب → معنی → لایتنر → هایلایت → مرور) را بلافاصله تست کنید.

Usage: python tools/build_sample_epub.py
Output: sample/The_Lantern_in_the_Forest.epub
"""
import gzip
import io
import os
import re
import sqlite3
import sys
import uuid
import zipfile
from xml.etree import ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TITLE = 'The Lantern in the Forest'
AUTHOR = 'LangLand'

CHAPTERS = [
    ('Chapter 1 — The Visitor', [
        "Once upon a time, long ago, there was a quiet village at the edge of a great forest. "
        "In front of the old bridge, a small house stood beside the river. An old woman named "
        "Mira lived there alone. She was happy to look after her garden, and every morning she "
        "carried fresh bread to the market.",
        "One night, when the rain fell softly on the window, a strange visitor knocked on her "
        "door. Mira opened it at once. A tall man stood in the dark, tired and hungry. He "
        "carried a small bag on his shoulder and a letter in his pocket.",
        "\u201cPlease, sit down,\u201d Mira said with a kind smile. \u201cYou are cold. Come to the kitchen.\u201d",
        "The visitor smiled and whispered, \u201cThank you. I have walked a long way. I must find "
        "out where the lantern is.\u201d",
        "Mira gave him bread and hot tea. The clock on the wall was old, and its sound filled "
        "the quiet room. The man looked at the candle on the table and said, \u201cI promised to "
        "come back before winter. I cannot give up now.\u201d",
    ]),
    ('Chapter 2 — The Letter', [
        "After tea, the visitor opened his bag and took out the letter. \u201cThis letter is from my "
        "brother,\u201d he explained. \u201cHe went into the forest last spring to find the old lantern. "
        "He did not come back.\u201d",
        "Mira read the letter slowly. The words were strange but clear: \u201cThe lantern sleeps "
        "where the shadow meets the mirror. Take the key from the stairs. Remember our promise. "
        "Do not forget the mountain.\u201d",
        "\u201cI remember your brother,\u201d Mira said at last. \u201cHe was a curious boy. He loved "
        "adventure. I decided long ago that the forest was dangerous, but he did not believe me.\u201d",
        "The visitor stood up. \u201cI must go at once. Will you help me?\u201d",
        "Mira looked at the rain outside. She was tired, but she could not let him go alone. "
        "\u201cI will take care of you,\u201d she said. \u201cWe will leave in the morning. Tonight, you "
        "must sleep.\u201d",
        "In the morning the sky was clear. They closed the door and started their journey. The "
        "river sang beside them, and the forest opened in front of them like a green door.",
    ]),
    ('Chapter 3 — The Lantern', [
        "They walked under the tall trees for two days. At night they slept near a fire, and "
        "Mira whispered old stories about the mountain. On the third morning they arrived at a "
        "stone tower. A broken mirror hung above its door, and dark stairs went down into the earth.",
        "\u201cThe shadow meets the mirror here,\u201d the visitor said. He put his hand into his pocket "
        "and found nothing. \u201cThe key! I lost the key!\u201d",
        "Mira smiled and opened her hand. A small key lay in it. \u201cI found it in your bag last "
        "night. You dropped it in the kitchen.\u201d",
        "They opened the old door and went down the stairs. In a quiet room below the tower, "
        "they found the lantern \u2014 and beside it, sleeping under a blanket, was the brother. He "
        "was thin but alive.",
        "\u201cYou came back,\u201d he whispered. \u201cI could not find out the way home.\u201d",
        "At last they carried him up into the light. The forest was quiet, and the sun was warm. "
        "The brother looked at Mira and smiled. \u201cYou did not give up.\u201d",
        "\u201cNever,\u201d Mira said. \u201cNow, let us go home. The garden needs water, and I have bread "
        "to make.\u201d",
        "They walked back to the village together, and that night the lantern stood in front of "
        "the small house, bright and happy, like a little star.",
    ]),
]

IRREGULARS = {
    'went': 'go', 'came': 'come', 'took': 'take', 'gave': 'give', 'found': 'find',
    'lost': 'lose', 'lay': 'lie', 'slept': 'sleep', 'sang': 'sing', 'hung': 'hang',
    'stood': 'stand', 'fell': 'fall', 'read': 'read', 'let': 'let', 'put': 'put',
    'was': 'be', 'were': 'be', 'is': 'be', 'had': 'have', 'did': 'do', 'said': 'say',
    'made': 'make', 'left': 'leave', 'felt': 'feel', 'kept': 'keep', 'held': 'hold',
    'told': 'tell', 'brought': 'bring', 'bought': 'buy', 'thought': 'think',
    'taught': 'teach', 'caught': 'catch', 'ran': 'run', 'sat': 'sit', 'met': 'meet',
    'led': 'lead', 'heard': 'hear', 'lived': 'live',
}


def stems(w):
    out = [w]
    if w in IRREGULARS:
        out.append(IRREGULARS[w])
    if w.endswith('ies') and len(w) > 4:
        out.append(w[:-3] + 'y')
    if w.endswith('es') and len(w) > 3:
        out.append(w[:-2])
    if w.endswith('s') and not w.endswith('ss') and len(w) > 3:
        out.append(w[:-1])
    if w.endswith('ed') and len(w) > 3:
        out += [w[:-2], w[:-1], w[:-3] + w[-3]]
    if w.endswith('ing') and len(w) > 4:
        out += [w[:-3], w[:-3] + 'e', w[:-4] + w[-4]]
    if w.endswith('ly') and len(w) > 4:
        out += [w[:-2], w[:-3] + 'y']
    return out


def check_vocab(db):
    text = ' '.join(p for _, ps in CHAPTERS for p in ps)
    tokens = sorted(set(re.findall(r"[a-z']+", text.lower())))
    missing = []
    for t in tokens:
        if any(db.execute('SELECT 1 FROM entries WHERE term=?', (c,)).fetchone()
               for c in stems(t)):
            continue
        missing.append(t)
    print(f'vocab: {len(tokens)} unique tokens, {len(missing)} missing')
    if missing:
        print('MISSING:', ', '.join(missing))
    return missing


def make_cover():
    from PIL import Image, ImageDraw, ImageFont
    w, h = 600, 900
    img = Image.new('RGB', (w, h), (18, 42, 32))
    d = ImageDraw.Draw(img)
    # درخت‌های ساده در پس‌زمینه
    import random
    rng = random.Random(7)
    for _ in range(26):
        x = rng.randint(-40, w + 40)
        base = rng.randint(560, 900)
        ht = rng.randint(180, 420)
        wd = rng.randint(60, 130)
        shade = rng.randint(8, 22)
        d.polygon([(x - wd // 2, base), (x + wd // 2, base), (x, base - ht)],
                  fill=(shade, 40 + shade, 30 + shade))
    # هالهٔ نور فانوس
    cx, cy = 300, 470
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r, a in [(190, 14), (150, 20), (110, 30), (75, 46), (48, 70)]:
        gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 196, 92, a))
    img = Image.alpha_composite(img.convert('RGBA'), glow).convert('RGB')
    d = ImageDraw.Draw(img)
    # فانوس
    d.rectangle([cx - 26, cy - 40, cx + 26, cy + 44], fill=(40, 34, 26), outline=(212, 175, 90), width=3)
    d.rectangle([cx - 16, cy - 28, cx + 16, cy + 32], fill=(255, 214, 120))
    d.line([cx, cy - 40, cx, cy - 66], fill=(212, 175, 90), width=4)
    d.arc([cx - 16, cy - 82, cx + 16, cy - 50], 180, 360, fill=(212, 175, 90), width=4)
    # عنوان
    font_b = os.path.join(ROOT, 'assets', 'fonts', 'Vazirmatn-Bold.ttf')
    font_r = os.path.join(ROOT, 'assets', 'fonts', 'Vazirmatn-Regular.ttf')
    f1 = ImageFont.truetype(font_b, 56)
    f2 = ImageFont.truetype(font_b, 56)
    f3 = ImageFont.truetype(font_r, 26)
    for line, y in [('The Lantern', 120), ('in the Forest', 190)]:
        bb = d.textbbox((0, 0), line, font=f1)
        d.text(((w - bb[2] + bb[0]) / 2 - bb[0], y), line, font=f2, fill=(245, 238, 220))
    sub = 'A short story for LangLand'
    bb = d.textbbox((0, 0), sub, font=f3)
    d.text(((w - bb[2] + bb[0]) / 2 - bb[0], 268), sub, font=f3, fill=(190, 205, 190))
    bb = d.textbbox((0, 0), AUTHOR, font=f3)
    d.text(((w - bb[2] + bb[0]) / 2 - bb[0], 800), AUTHOR, font=f3, fill=(212, 175, 90))
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=88)
    return buf.getvalue()


def xhtml(title, body):
    paras = '\n'.join(f'    <p>{p}</p>' for p in body)
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <title>{title}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <section epub:type="chapter">
    <h1>{title}</h1>
{paras}
  </section>
</body>
</html>
'''


def build(db):
    out_dir = os.path.join(ROOT, 'sample')
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, 'The_Lantern_in_the_Forest.epub')
    book_id = f'urn:uuid:{uuid.uuid4()}'

    manifest_items = [
        ('nav', 'nav.xhtml', 'application/xhtml+xml', 'nav'),
        ('ncx', 'toc.ncx', 'application/x-dtbncx+xml', ''),
        ('css', 'style.css', 'text/css', ''),
        ('cover-image', 'cover.jpg', 'image/jpeg', 'cover-image'),
        ('coverpage', 'cover.xhtml', 'application/xhtml+xml', ''),
    ]
    for i in range(len(CHAPTERS)):
        manifest_items.append((f'ch{i+1}', f'ch{i+1}.xhtml', 'application/xhtml+xml', ''))

    def esc(s):
        return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

    manifest_xml = '\n'.join(
        f'    <item id="{i}" href="{h}" media-type="{m}"' + (f' properties="{p}"' if p else '') + '/>'
        for i, h, m, p in manifest_items)
    spine_xml = '\n'.join(f'    <itemref idref="{i}"/>'
                          for i in ['coverpage'] + [f'ch{k+1}' for k in range(len(CHAPTERS))])
    opf = f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">{book_id}</dc:identifier>
    <dc:title>{esc(TITLE)}</dc:title>
    <dc:creator>{esc(AUTHOR)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:description>A three-chapter sample story. Every word is in the LangLand offline dictionary.</dc:description>
    <meta name="cover" content="cover-image"/>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
{manifest_xml}
  </manifest>
  <spine toc="ncx">
{spine_xml}
  </spine>
</package>
'''
    nav_lis = '\n'.join(
        f'      <li><a href="ch{k+1}.xhtml">{esc(t)}</a></li>'
        for k, (t, _) in enumerate(CHAPTERS))
    nav = f'''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head><title>Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
{nav_lis}
    </ol>
  </nav>
</body>
</html>
'''
    navpoints = '\n'.join(
        f'''    <navPoint id="np{k+1}" playOrder="{k+1}">
      <navLabel><text>{esc(t)}</text></navLabel>
      <content src="ch{k+1}.xhtml"/>
    </navPoint>''' for k, (t, _) in enumerate(CHAPTERS))
    ncx = f'''<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="{book_id}"/>
    <meta name="dtb:depth" content="1"/>
  </head>
  <docTitle><text>{esc(TITLE)}</text></docTitle>
  <navMap>
{navpoints}
  </navMap>
</ncx>
'''
    css = '''body { font-family: Georgia, "Times New Roman", serif; line-height: 1.7; margin: 1.2em; }
h1 { font-size: 1.4em; margin-bottom: 1em; }
p { margin: 0 0 0.9em 0; text-align: justify; }
img { max-width: 100%; }
'''
    coverpage = '''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head><title>Cover</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><div style="text-align:center"><img src="cover.jpg" alt="Cover"/></div></body>
</html>
'''
    container = '''<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
'''
    with zipfile.ZipFile(out_path, 'w') as z:
        z.writestr(zipfile.ZipInfo('mimetype'), 'application/epub+zip',
                   compress_type=zipfile.ZIP_STORED)
        z.writestr('META-INF/container.xml', container)
        z.writestr('OEBPS/content.opf', opf)
        z.writestr('OEBPS/nav.xhtml', nav)
        z.writestr('OEBPS/toc.ncx', ncx)
        z.writestr('OEBPS/style.css', css)
        z.writestr('OEBPS/cover.xhtml', coverpage)
        z.writestr('OEBPS/cover.jpg', make_cover())
        for k, (t, ps) in enumerate(CHAPTERS):
            z.writestr(f'OEBPS/ch{k+1}.xhtml', xhtml(esc(t), [esc(p) for p in ps]))

    # ---- اعتبارسنجی ساختار ----
    with zipfile.ZipFile(out_path) as z:
        assert z.namelist()[0] == 'mimetype', 'mimetype must be first'
        assert z.getinfo('mimetype').compress_type == zipfile.ZIP_STORED
        c = ET.fromstring(z.read('META-INF/container.xml'))
        opf_path = c.find('.//{urn:oasis:names:tc:opendocument:xmlns:container}rootfile').get('full-path')
        pkg = ET.fromstring(z.read(opf_path))
        ns = {'opf': 'http://www.idpf.org/2007/opf', 'dc': 'http://purl.org/dc/elements/1.1/'}
        title = pkg.find('.//dc:title', ns).text
        creator = pkg.find('.//dc:creator', ns).text
        ids = {it.get('id'): it.get('href') for it in pkg.findall('.//opf:item', ns)}
        base = os.path.dirname(opf_path)
        for href in ids.values():
            assert f'{base}/{href}' in z.namelist(), f'missing {href}'
        for ref in pkg.findall('.//opf:itemref', ns):
            assert ref.get('idref') in ids
        # شبیه‌سازی منطق BookService برای جلد
        meta = pkg.find('.//opf:meta[@name="cover"]', ns)
        cover_href = ids[meta.get('content')]
        assert cover_href == 'cover.jpg'
        print(f'EPUB OK: title="{title}", author="{creator}", cover={cover_href}, '
              f'{len(CHAPTERS)} chapters, {os.path.getsize(out_path)//1024} KB')
    return out_path


def main():
    db_path = '/tmp/dictcheck/dictionary.db'
    if not os.path.exists(db_path):
        os.makedirs('/tmp/dictcheck', exist_ok=True)
        with gzip.open(os.path.join(ROOT, 'assets', 'dictionary.db.gz'), 'rb') as f:
            with open(db_path, 'wb') as o:
                o.write(f.read())
    db = sqlite3.connect(db_path)
    missing = check_vocab(db)
    if missing:
        print('هشدار: واژه‌های بالا در دیکشنری نیستند (ریشه‌یابی برنامه ممکن است پوشش دهد).')
    build(db)


if __name__ == '__main__':
    main()
