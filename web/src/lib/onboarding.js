// راهنمای معرفی برنامه — منطق خالص گام‌ها.
// دو بخش دارد: آشنایی با صفحه‌های اصلی، و تمرین اختیاری مسیر «کتاب ← واژه ← مرور».
import { faDigits } from './text.js';

export const INTRO_STEPS = [
  {
    id: 'library',
    icon: 'library',
    title: 'کتاب‌های من',
    desc: 'کتاب‌هایی که اضافه می‌کنی اینجا می‌مانند. با کارت هر کتاب یا دکمهٔ ادامه، مطالعه را از همان‌جا که ماندی پیش می‌بری.',
    route: '#/library',
  },
  {
    id: 'store',
    icon: 'store',
    title: 'فروشگاه',
    desc: 'کتاب تازه از کتابخانهٔ آنلاین انتخاب می‌شود و با یک ضربه به کتاب‌های من اضافه می‌شود.',
    route: '#/online',
  },
  {
    id: 'reader',
    icon: 'book',
    title: 'کتابخوان',
    desc: 'متن کتاب اینجا باز می‌شود. روی هر واژهٔ ناآشنا بزن؛ معنی همان‌جا باز می‌شود و می‌توانی برای مرور ذخیره‌اش کنی.',
    route: '#/reader',
  },
  {
    id: 'leitner',
    icon: 'cards',
    title: 'لایتنر',
    desc: 'واژه‌های ذخیره‌شده اینجا با زمان‌بندی هوشمند مرور می‌شوند؛ همگی با هم یا جداگانه برای هر پوشه.',
    route: '#/leitner',
  },
  {
    id: 'dictionary',
    icon: 'dictionary',
    title: 'دیکشنری',
    desc: 'بیرون از کتاب هم می‌توانی واژه جست‌وجو کنی؛ معنی فارسی و تعریف انگلیسی هر دو در دسترس‌اند.',
    route: '#/dictionary',
  },
  {
    id: 'settings',
    icon: 'settings',
    title: 'تنظیمات',
    desc: 'پوستهٔ روشن و تیره، هدف روزانهٔ مرور، پشتیبان‌گیری و حساب کاربری از اینجا مدیریت می‌شود.',
    route: '#/settings',
  },
];

export const PRACTICE_STEPS = [
  {
    id: 'practice-open',
    icon: 'book',
    title: 'یک کتاب باز کن',
    desc: 'از کتاب‌های من یک کتاب را باز کن و چند خط بخوان.',
    route: '#/reader',
    doneLabel: 'کتابخوان باز شد',
    signal: 'book-opened',
  },
  {
    id: 'practice-word',
    icon: 'bookmark',
    title: 'یک واژه ذخیره کن',
    desc: 'روی یک واژهٔ ناآشنا بزن و در پنجرهٔ معنی، «افزودن به لایتنر» را انتخاب کن.',
    route: '#/reader',
    doneLabel: 'واژه ذخیره شد',
    signal: 'word-saved',
  },
  {
    id: 'practice-review',
    icon: 'cards',
    title: 'مرورش کن',
    desc: 'در لایتنر کارت تازه را باز کن و یکی از گزینه‌های مرور را انتخاب کن.',
    route: '#/leitner',
    doneLabel: 'مرور انجام شد',
    signal: 'reviewed',
  },
];

export const PRACTICE_OFFER_STEP = {
  id: 'practice-offer',
  kind: 'offer',
  route: '#/library',
  title: 'مسیر اصلی را با هم امتحان کنیم',
  desc: 'در سه قدم کوتاه، از خواندن کتاب به ذخیره و مرور یک واژه می‌رسیم. اگر کتابی نداری، کتاب نمونه را پیشنهاد می‌کنم.',
};

export const FINISH_STEP = {
  id: 'finish',
  kind: 'finish',
  title: 'آموزش تمام شد',
  desc: 'هر وقت خواستی همین راهنما را از تنظیمات دوباره باز کن.',
};

// ترتیب کامل راهنما: معرفی صفحه‌ها، پیشنهاد تمرین، خود تمرین، پایان.
export function onboardingPlan() {
  return [
    ...INTRO_STEPS.map((step) => ({ ...step, kind: 'intro' })),
    { ...PRACTICE_OFFER_STEP },
    ...PRACTICE_STEPS.map((step) => ({ ...step, kind: 'practice' })),
    { ...FINISH_STEP },
  ];
}

export function onboardingLength() {
  return INTRO_STEPS.length + PRACTICE_STEPS.length + 2;
}

// برچسب کوتاه پیشرفت برای کارت راهنما.
export function onboardingProgress(plan, index) {
  const step = plan[index];
  if (!step) return '';
  if (step.kind === 'intro') {
    return `معرفی ${faDigits(index + 1)} از ${faDigits(INTRO_STEPS.length)}`;
  }
  if (step.kind === 'practice') {
    const practiceIndex = index - INTRO_STEPS.length - 1;
    return `تمرین ${faDigits(practiceIndex + 1)} از ${faDigits(PRACTICE_STEPS.length)}`;
  }
  return step.kind === 'finish' ? 'پایان' : 'تمرین';
}
