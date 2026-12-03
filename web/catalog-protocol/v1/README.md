# پروتکل مخزن کتاب زبان‌لند — نسخهٔ ۱

این قرارداد برای یک **فهرست عمومی، فقط‌خواندنی و قابل میزبانی به‌صورت فایل‌های ایستا** طراحی شده است؛ مثلاً در یک مخزن عمومی GitHub. برنامه برای دیدن و دریافت کتاب‌ها فقط `GET` می‌زند و هیچ فایلی را خودکار در مخزن عمومی بارگذاری نمی‌کند.

## چیدمان مخزن

```text
v1/
├── catalog.json
└── books/
    └── the-lantern-in-the-forest/
        ├── manifest.json
        ├── book.epub
        └── cover.jpg          # اختیاری
```

هر کتاب پوشه و `manifest.json` مستقل دارد. `catalog.json` فهرست و خلاصهٔ قابل جستجو را نگه می‌دارد؛ مسیرهای `manifest`، `cover` و فایل‌های داخل manifest نسبت به همان فایل JSON هستند. مسیرها باید نسبی بمانند و اجازهٔ `..`، URL کامل یا خروج از ریشهٔ مخزن را ندارند.

## نمونهٔ `catalog.json`

```json
{
  "protocol": "langland-catalog",
  "version": 1,
  "catalogId": "community",
  "name": "کتابخانهٔ آزاد زبان‌لند",
  "updatedAt": "2026-12-02T00:00:00Z",
  "books": [
    {
      "id": "example-book",
      "manifest": "books/example-book/manifest.json",
      "title": "Example Book",
      "authors": ["Example Author"],
      "language": "en",
      "description": "A short description of the book.",
      "size": 123456,
      "sourceUrl": "https://example.org/example-book",
      "cover": "books/example-book/cover.jpg",
      "tags": ["fiction", "beginner"],
      "license": {
        "id": "CC-BY-4.0",
        "name": "Creative Commons Attribution 4.0 International",
        "url": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": "© Example Author. Used under CC BY 4.0."
      }
    }
  ]
}
```

`catalogId` باید در طول عمر مخزن ثابت و یکتا باشد. شناسهٔ کتاب فقط از حروف کوچک انگلیسی، عدد و خط تیره ساخته می‌شود و پس از انتشار عوض نمی‌شود.

## نمونهٔ `books/example-book/manifest.json`

```json
{
  "protocol": "langland-book",
  "version": 1,
  "id": "example-book",
  "title": "Example Book",
  "authors": ["Example Author"],
  "language": "en",
  "description": "A short description of the book.",
  "content": {
    "format": "epub",
    "path": "book.epub",
    "size": 123456,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  },
  "cover": { "path": "cover.jpg" },
  "license": {
    "id": "CC-BY-4.0",
    "name": "Creative Commons Attribution 4.0 International",
    "url": "https://creativecommons.org/licenses/by/4.0/",
    "attribution": "© Example Author. Used under CC BY 4.0."
  },
  "sourceUrl": "https://example.org/example-book"
}
```

`size` اندازهٔ دقیق فایل EPUB برحسب بایت و `sha256` هش SHA-256 فایل خام است. فایل نباید بیش از ۱۰۰ مگابایت باشد. برنامه پیش از ذخیره، اندازه و هش را بررسی می‌کند و سپس ساختار EPUB را می‌خواند. جلد اختیاری است؛ جلدی که در خلاصهٔ `catalog.json` آمده باید در همان مخزن موجود باشد.

## روند افزودن کتاب

1. **حق انتشار را بررسی کنید.** فقط کتابی پذیرفته می‌شود که در مالکیت ارسال‌کننده باشد، در مالکیت عمومی باشد، مجوز بازِ صریح برای بازتوزیع داشته باشد، یا اجازهٔ کتبیِ قابل بررسی برای انتشار عمومی آن ارائه شود. داشتن نسخهٔ خریداری‌شده به‌تنهایی اجازهٔ بازتوزیع نیست.
2. EPUB و در صورت نیاز جلد را در پوشه‌ای با شناسهٔ پایدار قرار دهید. از نام کاربری، ایمیل یا اطلاعات شخصی در شناسه و metadata استفاده نکنید.
3. برای همان کتاب یک manifest بسازید؛ نام و نویسنده باید با خود کتاب سازگار باشد و `license`، پیوند منبع و attribution کامل باشند.
4. مقدار اندازه و هش را از فایل نهایی بسازید:
   ```bash
   wc -c book.epub
   sha256sum book.epub
   ```
   این دو مقدار را در `content.size` و `content.sha256` بگذارید.
5. خلاصهٔ همان کتاب را به `catalog.json` اضافه و `updatedAt` را تغییر دهید. `id` و `manifest` باید با پوشه و manifest تطبیق داشته باشند.
6. اعتبارسنجی محلی را اجرا کنید:
   ```bash
   cd web
   npm run catalog:validate -- /path/to/catalog-repo/v1/catalog.json
   ```
7. تغییرات را به شکل Pull Request به مخزن عمومی کتاب‌ها بفرستید. مدیر مخزن مجوز، attribution، metadata، فایل EPUB و هش‌ها را بازبینی می‌کند؛ فقط پس از تأیید و merge، کتاب برای همه در فهرست ظاهر می‌شود.

**آپلود آزاد و بی‌واسطه از داخل برنامه عمداً وجود ندارد.** این مدل Git/PR از افشای کلیدهای دسترسی، خرابکاری مخزن و انتشار تصادفی آثار بدون مجوز جلوگیری می‌کند. برای ادعای نقض حق نشر نیز باید راه تماس و روند حذف محتوا در مخزن عمومی مشخص شود.

## رفتار برنامه و میزبانی

- آدرس ورودی مشترک برنامه، URL کامل `catalog.json` است و مالک برنامه آن را یک‌بار در build تنظیم می‌کند. میزبان باید فایل‌ها را عمومی ارائه کند و درخواست مرورگر از مبدأ برنامه را با CORS مجاز بداند؛ در محیط تولید HTTPS لازم است.
- نمونهٔ الگوی GitHub Raw: `https://raw.githubusercontent.com/OWNER/REPO/BRANCH/v1/catalog.json`.
- برنامه فایل EPUB را پس از دریافت و بررسی، فقط در IndexedDB همان دستگاه ذخیره می‌کند؛ پس از دانلود می‌توان آن را آفلاین خواند. سابقهٔ مطالعه و واژه‌های کاربر با مخزن عمومی به اشتراک گذاشته نمی‌شود.
- فایل‌های metadata محدود به ۲ مگابایت برای index و ۲۵۶ کیلوبایت برای هر manifest هستند. URLهای فایل باید از همان origin مخزن و مسیرهای نسبی باشند.
- فیلدهای الزامی و نسخهٔ wire format در `catalog.schema.json` و `book.schema.json` تعریف شده‌اند. تغییر ناسازگار باید با نسخهٔ جدید پروتکل انجام شود (برای نمونه `v2`)؛ فیلدهای اختیاری جدید را می‌توان در نسخهٔ ۱ افزود.
- برای حفظ پیشرفت خواندن کاربر، تغییر محتوای EPUB بهتر است با شناسهٔ edition جدید منتشر شود، نه اینکه محتوای یک شناسهٔ موجود بی‌خبر جایگزین شود.

## اتصال برنامه

به‌صورت پیش‌فرض برنامه کاتالوگ کنار فایل‌های خود برنامه را از `./catalog/v1/catalog.json` می‌خواند؛ در این ریپو فایل‌ها در `web/public/catalog/v1/` نگهداری می‌شوند. کاربر نهایی هیچ URLی وارد نمی‌کند. اگر در آینده کاتالوگ به مخزن عمومی جداگانه منتقل شد، مالک برنامه می‌تواند یک‌بار در build نشانی مشترک را override کند:

```bash
VITE_LANG_LAND_CATALOG_URL=https://raw.githubusercontent.com/OWNER/REPO/BRANCH/v1/catalog.json
```

برای میزبانی خارجی، این URL راز یا کلید دسترسی نیست، فایل‌ها باید بدون ورود در دسترس باشند و CORS مناسب لازم است. خود برنامه فضای ذخیره‌سازی عمومی یا backend آپلود ایجاد نمی‌کند.
