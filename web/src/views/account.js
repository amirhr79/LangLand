import { getAccountSession, sendLoginLink, signOutAccount } from '../lib/accountAuth.js';
import { supabaseConfigured } from '../lib/supabase.js';
import { getLibrarySummary } from '../lib/db.js';
import { icon } from '../components/icons.js';
import { escapeHtml } from '../components/ui.js';

export async function renderAccount(container) {
  const session = getAccountSession();
  const summary = await getLibrarySummary();

  if (!supabaseConfigured) {
    container.innerHTML = `
      <div class="page account-page">
        <div class="page-head"><div><h1>حساب کاربری</h1><p class="muted">کتاب‌ها و واژه‌هایت را بین دستگاه‌ها همراه داشته باش.</p></div></div>
        <section class="account-card account-setup-card">
          <span class="account-symbol">${icon('info', 24)}</span>
          <h2>حساب هنوز راه‌اندازی نشده</h2>
          <p class="muted">بخش ورود آماده است؛ برای فعال‌شدنش باید پروژهٔ Supabase و تنظیمات خصوصی سایت یک‌بار پیکربندی شود.</p>
          <p class="small muted">کتابخانهٔ فعلی روی همین دستگاه محفوظ است.</p>
        </section>
      </div>`;
    return;
  }

  if (!session) {
    container.innerHTML = `
      <div class="page account-page">
        <div class="page-head"><div><h1>حساب کاربری</h1><p class="muted">برای نگهداری کتاب‌ها و واژه‌هایت در حساب شخصی وارد شو.</p></div></div>
        <section class="account-card account-login-card">
          <span class="account-symbol">${icon('library', 24)}</span>
          <h2>ورود با ایمیل</h2>
          <p class="muted">یک پیوند ورود برایت می‌فرستیم؛ به رمز عبور نیاز نیست.</p>
          <form id="account-login-form" class="account-login-form">
            <label for="account-email">نشانی ایمیل</label>
            <input id="account-email" name="email" type="email" autocomplete="email" required placeholder="name@example.com" dir="ltr" />
            <button class="btn btn-primary" type="submit">فرستادن پیوند ورود</button>
            <p id="account-login-status" class="account-status" role="status" aria-live="polite"></p>
          </form>
          <p class="small muted">ورود، کتابخانهٔ این دستگاه را خودکار آپلود نمی‌کند. پیش از همگام‌سازی، انتخاب داده‌ها را تأیید می‌کنی.</p>
        </section>
      </div>`;
    const form = container.querySelector('#account-login-form');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button');
      const status = form.querySelector('#account-login-status');
      button.disabled = true;
      status.textContent = 'در حال فرستادن…';
      try {
        await sendLoginLink(new FormData(form).get('email').trim());
        status.textContent = 'پیوند ورود به ایمیلت فرستاده شد. صندوق ورودی را بررسی کن.';
      } catch (error) {
        status.textContent = error?.message || 'فرستادن ایمیل ناموفق بود. دوباره تلاش کن.';
        status.setAttribute('role', 'alert');
      } finally { button.disabled = false; }
    });
    return;
  }

  container.innerHTML = `
    <div class="page account-page">
      <div class="page-head"><div><h1>حساب کاربری</h1><p class="muted">مدیریت کتابخانه و همگام‌سازی دستگاه‌ها</p></div></div>
      <section class="account-card account-profile-card">
        <div class="account-profile-heading"><span class="account-symbol">${icon('check', 24)}</span><div><h2>حساب متصل است</h2><p class="muted" dir="ltr">${escapeHtml(session.user.email || '')}</p></div></div>
        <div class="account-stats">
          <div><b>${summary.books}</b><span>کتاب</span></div>
          <div><b>${summary.words}</b><span>واژه</span></div>
          <div><b>${summary.reviews}</b><span>مرور</span></div>
        </div>
        <div class="account-sync-status" id="account-sync-status">ورود فعال است؛ پس از راه‌اندازی همگام‌سازی، اطلاعات دستگاه‌ها به این حساب وصل می‌شود.</div>
        <div class="btn-row account-actions">
          <button class="btn btn-primary" type="button" id="account-sync" disabled>${icon('refresh', 17)} همگام‌سازی اکنون</button>
          <button class="btn btn-ghost" type="button" id="account-sign-out">خروج از حساب</button>
        </div>
        <p class="small muted">فایل کتاب‌های شخصی برای بازشدن روی دستگاه دیگر در فضای خصوصی حساب ذخیره می‌شود.</p>
      </section>
    </div>`;
  container.querySelector('#account-sign-out').addEventListener('click', async (event) => {
    event.currentTarget.disabled = true;
    try { await signOutAccount(); } catch (error) { event.currentTarget.disabled = false; container.querySelector('#account-sync-status').textContent = error.message; }
  });
}
