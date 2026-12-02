# مجوز دیکشنری زبان‌لند

فایل `assets/dictionary.ll.gz` یک اثر اشتقاقی از **فرهنگ انگلیسی–فارسی آریانپور** است.

- **عنوان منبع:** Aryanpour [2026-11]
- **ویرایش:** 2026.11.19
- **نگهدارندهٔ نسخهٔ TEI:** Saeed Rasooli (ilius)
- **مخزن منبع:** https://github.com/ilius/aryanpour-tei
- **پروانه:** Creative Commons Attribution-ShareAlike 3.0 Unported (CC BY-SA 3.0)
  - متن پروانه: https://creativecommons.org/licenses/by-sa/3.0/legalcode

## شرایط استفاده

بر پایهٔ CC BY-SA 3.0:

1. **انتساب (Attribution):** نام منبع و پروانه باید در همراه محصول ذکر شود.
   این انتساب در صفحهٔ «تنظیمات ← دربارهٔ» برنامه و در `web/README.md` آمده است.
2. **اشتراک‌گذاری همانند (ShareAlike):** هر اثر اشتقاقی (از جمله همین فایل دیکشنری)
   باید تحت همان پروانهٔ CC BY-SA 3.0 منتشر شود.

## بازتولید

```bash
python3 tools/build_dictionary_v2.py /path/to/aryanpour.parts
```

این اسکریپت بخش‌های انگلیسی→فارسیِ TEI را می‌خواند و قالب باینری فشردهٔ `LLD2`
را می‌سازد (مدخل‌ها + عبارت‌های اصطلاحیِ ستاره‌دارِ خودِ فرهنگ).

> فایل `assets/dictionary.db.gz` (منبع Kindle) به‌طور جداگانه توسط نسخهٔ اندروید
> استفاده می‌شود و مشمول این مجوز نیست.
