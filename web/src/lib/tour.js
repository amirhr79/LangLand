// راهنمای شروع سریع — منطق خالص گام‌ها؛ وضعیت هر گام از داده‌های واقعی کاربر استخراج می‌شود.

export function tourSteps({ bookCount = 0, wordCount = 0, sawMeaning = false } = {}) {
  return [
    {
      id: 'add-book',
      title: 'یک کتاب اضافه کنید',
      desc: 'کتاب نمونه را اضافه کنید یا فایل EPUB خودتان را وارد کنید.',
      action: 'sample',
      actionLabel: 'افزودن کتاب نمونه',
      done: bookCount > 0,
    },
    {
      id: 'see-meaning',
      title: 'یک واژه را لمس کنید و معنی را ببینید',
      desc: 'در کتاب، روی هر واژهٔ ناآشنا بزنید تا معنی فارسی آن را ببینید.',
      action: 'open-book',
      actionLabel: 'باز کردن کتاب',
      done: sawMeaning || wordCount > 0,
    },
    {
      id: 'save-word',
      title: 'آن واژه را به لایتنر بسپارید',
      desc: 'با دکمهٔ «افزودن به لایتنر»، واژه همراه با جملهٔ کتاب ذخیره و در زمان درست مرور می‌شود.',
      action: '#/leitner',
      actionLabel: 'دیدن لایتنر',
      done: wordCount > 0,
    },
  ];
}

export function isTourComplete(steps) {
  return steps.every((s) => s.done);
}
