# مجوز دیکشنری انگلیسی→انگلیسی زبان‌لند

فایل `assets/dictionary-en.ll.gz` یک اثر اشتقاقی از **Open English WordNet (OEWN)** است.

- **عنوان منبع:** Open English Wordnet — نسخهٔ ۲۰۲۶ (2026-edition)
- **مخزن منبع:** https://github.com/globalwordnet/english-wordnet
- **صفحهٔ انتشار:** https://github.com/globalwordnet/english-wordnet/releases/tag/2026-edition
- **فایل مبنا:** `english-wordnet-2026.xml.gz`
- **اثر مبنایی:** Princeton WordNet
- **پروانه:** Creative Commons Attribution 4.0 International (CC BY 4.0)
  - متن پروانه: https://creativecommons.org/licenses/by/4.0/legalcode

## شرایط استفاده

بر پایهٔ CC BY 4.0، انتساب منبع الزامی است و اثر اشتقاقی می‌تواند تحت همان پروانه
یا پروانه‌ای سازگار منتشر شود. انتساب در فایل حاضر، در صفحهٔ «تنظیمات ← برنامه ←
منابع و کتابخانه‌ها» و در `web/README.md` آمده است.

## سازگاری با دیکشنری فارسی

این فایل مستقل از `assets/dictionary.ll.gz` (فرهنگ آریانپور، CC BY-SA 3.0) است و
دو منبع هیچ داده‌ای با هم مبادله نمی‌کنند؛ بنابراین پروانه‌ها روی هم اثر نمی‌گذارند.
دیکشنری انگلیسی به‌صورت تنبل بارگذاری می‌شود و بخشی از پیش‌بارگذاری برنامه نیست.

## بازتولید

```bash
node web/scripts/build-english-wordnet.mjs /path/to/english-wordnet-2026.xml.gz
```

خروجی: `assets/dictionary-en.ll.gz` در همان قالب باینری `LLD2` دیکشنری فارسی،
با payloadهای `{ t: شکل نمایشی, s: [[کد نقش دستوری, تعریف], …] }`.
حداکثر ۶ حس برای هر واژه نگه داشته می‌شود تا حجم فایل کنترل شود.

### اثر انگشت داده‌ها

| مورد | مقدار |
| --- | --- |
| SHA-256 فایل منبع (`english-wordnet-2026.xml.gz`) | `4be64823834af267cb311995bcd46fca7a64f1c7d5b5f21c3fd747f78b861c5c` |
| SHA-256 خروجی (`dictionary-en.ll.gz`) | `f235b9252b23b2971938a4411dc564f13f1b76c0afc25efb56979a3e9178c4ba` |
| شمار واژه‌ها | ۱۲۷٬۳۴۹ |
| شمار تعریف‌ها | ۱۷۶٬۰۳۲ |

## ارجاع

John P. McCrae, Alexandre Rademaker, Francis Bond, Ewa Rudnicka and Christiane Fellbaum (2019).
*English WordNet 2019 – An Open-Source WordNet for English.*
Proceedings of the 10th Global WordNet Conference (GWC 2019), Wrocław.
https://aclanthology.org/2019.gwc-1.31/
