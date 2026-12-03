# کتاب‌های نمونهٔ پیش‌فرض زبان‌لند

این شش EPUB به همراه metadata پروتکل در `web/public/catalog/v1/` همین ریپو قرار دارند و در build وب در دسترس‌اند. کاتالوگ پیش‌فرض برنامه از همین مسیر خوانده می‌شود. اگر بعداً کتابخانه به مخزن مرکزی جدا منتقل شد، همین ساختار را می‌توان به مخزن جدید کپی کرد.

## عنوان‌ها

| شناسه | کتاب | نویسنده | شمارهٔ Project Gutenberg |
|---|---|---|---:|
| `alice-in-wonderland` | *Alice's Adventures in Wonderland* | Lewis Carroll (درگذشت ۱۸۹۸) | 11 |
| `pride-and-prejudice` | *Pride and Prejudice* | Jane Austen (درگذشت ۱۸۱۷) | 1342 |
| `adventures-of-sherlock-holmes` | *The Adventures of Sherlock Holmes* | Arthur Conan Doyle (درگذشت ۱۹۳۰) | 1661 |
| `frankenstein` | *Frankenstein; or, The Modern Prometheus* | Mary Wollstonecraft Shelley (درگذشت ۱۸۵۱) | 84 |
| `adventures-of-tom-sawyer` | *The Adventures of Tom Sawyer, Complete* | Mark Twain (درگذشت ۱۹۱۰) | 74 |
| `moby-dick` | *Moby Dick; Or, The Whale* | Herman Melville (درگذشت ۱۸۹۱) | 2701 |

این‌ها آثار کلاسیک انگلیسی هستند. فایل‌ها EPUBهای Project Gutenberg با پسوند `noimages` از مخزن عمومی [iveezor/litra-books](https://github.com/iveezor/litra-books) هستند؛ README آن مخزن می‌گوید فایل‌ها بدون تغییر از Project Gutenberg گرفته شده‌اند. منبع در commit `9db99ddbdd7d2a443eb215fdb8dc218231c2c86d` بررسی شد. جلدهای کوچک از همان EPUB استخراج شده‌اند و در catalog/manifest ثبت شده‌اند. هش و اندازهٔ هر فایل در manifest همان کتاب ثبت شده و اعلان Project Gutenberg داخل EPUB نگه داشته شده است. نشانی منبع رسمی و اطلاعات مجوز نیز در `catalog.json` و manifestها درج شده‌اند. مجوزِ محلی همیشه باید مطابق کشور محل انتشار بررسی شود؛ این نمونه‌ها بر اساس آثار اصلیِ نویسندگانی انتخاب شده‌اند که بیش از ۷۰ سال پیش درگذشته‌اند.

## اعتبارسنجی

```bash
cd web
npm run catalog:validate -- public/catalog/v1/catalog.json
```

ساختار هر کتاب مطابق پروتکل همین پوشه در `README.md` است: پوشهٔ مستقل، `manifest.json`، EPUB، اندازه و SHA-256.
