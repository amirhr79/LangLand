/**
 * ارتفاع پوستهٔ اپ را با اندازهٔ واقعی ناحیهٔ دید مرورگر هم‌تراز می‌کند.
 *
 * در مرورگرهای موبایل، نوار آدرس هنگام اسکرول جمع و باز می‌شود و مقدار 100dvh با
 * تأخیر به‌روز می‌شود؛ نتیجه این است که نوار ناوبری پایین صفحه گاهی زیر نوار
 * مرورگر می‌افتد و «محو» به نظر می‌رسد. با خواندن visualViewport.height و گذاشتن
 * آن در متغیر CSS به نام --app-h، پوسته همیشه دقیقاً هم‌اندازهٔ بخش دیده‌شده است.
 */
export function initAppHeight() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  let lastHeight = 0;

  const apply = () => {
    const height = Math.round(vv ? vv.height : window.innerHeight);
    if (!height) return;
    // باز شدن کیبورد ارتفاع را به‌شدت کم می‌کند؛ چیدمان را نگه می‌داریم تا فرم‌ها
    // وسط کار جمع نشوند. بستن کیبورد ارتفاع را به مقدار قبلی برمی‌گرداند.
    if (lastHeight && height < lastHeight - 140) return;
    if (height === lastHeight) return;
    lastHeight = height;
    root.style.setProperty('--app-h', `${height}px`);
  };

  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  if (vv) {
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
  }
}
