#!/usr/bin/env python3
"""سبک‌سازی دارایی‌های وب: زیرمجموعه‌سازی فونت وزیرمتن به WOFF2 و فشرده‌سازی آیکن‌ها."""
import os
from PIL import Image
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(ROOT, 'assets', 'fonts')

# محدوده‌های یونیکد موردنیاز: لاتین، فارسی/عربی، نشانه‌های تلفظ، اعداد و نقطه‌گذاری
UNICODES = (
    'U+0020-007E,U+00A0-00FF,U+0100-017F,U+0250-02AF,U+02B0-02FF,'
    'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,'
    'U+2000-206F,U+20AC,U+2190-21FF,U+2212,U+FEFF'
)


def subset_fonts():
    for weight in ('Regular', 'Medium', 'Bold'):
        src = os.path.join(FONTS, f'Vazirmatn-{weight}.ttf')
        out = os.path.join(FONTS, f'Vazirmatn-{weight}.woff2')
        args = [
            src,
            f'--output-file={out}',
            '--flavor=woff2',
            f'--unicodes={UNICODES}',
            '--layout-features=*',
            '--no-hinting',
            '--desubroutinize',
            '--drop-tables+=DSIG',
        ]
        subset.main(args)
        print(f'{weight}: {os.path.getsize(src)//1024}K ttf -> {os.path.getsize(out)//1024}K woff2')


def save_optimized(im, path):
    im.save(path, optimize=True)
    return os.path.getsize(path)


def slim_icons():
    src = Image.open(os.path.join(ROOT, 'assets', 'icon-master.png')).convert('RGBA')
    # آیکن برند (در سربرگ و درباره) — کوچک و بهینه
    brand = src.resize((256, 256), Image.LANCZOS)
    n = save_optimized(brand, os.path.join(ROOT, 'assets', 'icon.png'))
    print(f'brand icon.png -> {n//1024}K')

    pub = os.path.join(ROOT, 'web', 'public', 'icons')
    os.makedirs(pub, exist_ok=True)
    for size, name in ((192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png')):
        im = src.resize((size, size), Image.LANCZOS)
        n = save_optimized(im, os.path.join(pub, name))
        print(f'{name} -> {n//1024}K')
    # آیکن maskable با حاشیهٔ امن (~۱۰٪)
    size = 512
    canvas = Image.new('RGBA', (size, size), (61, 135, 196, 255))
    inner = int(size * 0.8)
    logo = src.resize((inner, inner), Image.LANCZOS)
    canvas.paste(logo, ((size - inner) // 2, (size - inner) // 2), logo)
    n = save_optimized(canvas, os.path.join(pub, 'maskable-512.png'))
    print(f'maskable-512.png -> {n//1024}K')


if __name__ == '__main__':
    subset_fonts()
    slim_icons()
