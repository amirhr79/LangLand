# ابزارها

## build_dictionary.py

ساخت پایگاه دادهٔ دیکشنری آفلاین (`assets/dictionary.db.gz`) از فایل منبع:

- منبع: `.src/Data Source.txt` در ریپازیتوری
  [hossein1376/English-Persian-Kindle-Custom-Dictionary](https://github.com/hossein1376/English-Persian-Kindle-Custom-Dictionary)
- قالب هر سطر: `variant1|variant2|...\tmeaning`
- اسکریپت همهٔ شکل‌های صرفی را به مدخل‌های جداگانه نگاشت می‌کند،
  حروف عربی را به فارسی یکسان می‌کند و خروجی را فشرده می‌کند.

```bash
python tools/build_dictionary.py /path/to/Data\ Source.txt
```

منطق نرمال‌سازی کلیدها باید با `normalizeTerm` در
`lib/core/utils/text_utils.dart` یکسان بماند.
