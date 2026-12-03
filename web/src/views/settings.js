import { store, updateSetting } from '../lib/store.js';
import { exportBackup, importBackup, downloadJson } from '../lib/backup.js';
import { listWords, listBooks, getDB } from '../lib/db.js';
import { ttsAvailable } from '../lib/tts.js';
import { faDigits } from '../lib/text.js';
import { icon } from '../components/icons.js';
import { toast, confirmDialog } from '../components/ui.js';
import iconUrl from '../../../assets/icon.png?url';

export async function renderSettings(container) {
  const s = store.settings;
  const words = await listWords();
  const books = await listBooks();

  container.innerHTML = `
    <div class="page settings-page">
      <div class="page-head"><div><h1>تنظیمات</h1><p class="muted">شخصی‌سازی کتاب‌خوان، مرور و پشتیبان‌گیری</p></div></div>

      <section class="settings-card">
        <h3>${icon('book', 18)} کتاب‌خوان</h3>
        <label class="range-label">اندازهٔ قلم: <b id="font-val">${faDigits(s.readerFontSize)}</b>
          <input type="range" id="set-font" min="14" max="28" step="1" value="${s.readerFontSize}" />
        </label>
        <label>پس‌زمینه
          <select id="set-theme">
            <option value="light" ${s.readerTheme === 'light' ? 'selected' : ''}>روشن</option>
            <option value="sepia" ${s.readerTheme === 'sepia' ? 'selected' : ''}>کاغذی</option>
            <option value="dark" ${s.readerTheme === 'dark' ? 'selected' : ''}>تاریک</option>
          </select>
        </label>
        <label>حالت ورق زدن
          <select id="set-flow">
            <option value="paginated" ${s.readerFlow === 'paginated' ? 'selected' : ''}>صفحه‌ای</option>
            <option value="scrolled" ${s.readerFlow === 'scrolled' ? 'selected' : ''}>پیوسته</option>
          </select>
        </label>
      </section>

      <section class="settings-card">
        <h3>${icon('cards', 18)} لایتنر (FSRS)</h3>
        <label class="range-label">نرخ یادآوری هدف: <b id="retention-val">${faDigits(Math.round(s.desiredRetention * 100))}٪</b>
          <input type="range" id="set-retention" min="0.80" max="0.97" step="0.01" value="${s.desiredRetention}" />
        </label>
        <p class="muted small">هرچه بالاتر، مرورهای زودتر و بیشتر.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('volume', 18)} تلفظ</h3>
        <label class="switch-label"><input type="checkbox" id="set-tts" ${s.ttsEnabled ? 'checked' : ''} /> فعال‌سازی تلفظ</label>
        <label class="range-label">سرعت گفتار: <b id="rate-val">${faDigits(s.speechRate.toFixed(2))}</b>
          <input type="range" id="set-rate" min="0.3" max="0.8" step="0.05" value="${s.speechRate}" />
        </label>
        ${ttsAvailable() ? '' : '<p class="muted small">مرورگر شما از گفتار پشتیبانی نمی‌کند.</p>'}
      </section>

      <section class="settings-card">
        <h3>${icon('download', 18)} پشتیبان‌گیری</h3>
        <p class="muted small">واژه‌ها و پیشرفت مرور را به فایل JSON منتقل کنید (سازگار با نسخهٔ اندروید).</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="export-btn">${icon('download', 18)} خروجی JSON</button>
          <button class="btn btn-ghost" id="import-btn">${icon('upload', 18)} بازیابی</button>
          <input type="file" id="import-input" accept=".json,application/json" hidden />
        </div>
      </section>

      <section class="settings-card">
        <h3>${icon('install', 18)} نصب و آفلاین</h3>
        <p class="muted small" id="offline-status"></p>
        <button class="btn btn-ghost" id="install-btn" hidden>${icon('install', 18)} نصب برنامه</button>
      </section>

      <section class="settings-card about">
        <img src="${iconUrl}" alt="زبان‌لند" class="about-icon" />
        <h3>زبان‌لند · نسخهٔ وب ۱٫۱</h3>
        <p class="muted small">یادگیری انگلیسی با کتاب خواندن — کاملاً آفلاین.</p>
        <p class="muted small">دیکشنری: فرهنگ انگلیسی–فارسی آریانپور (Aryanpour) · زمان‌بندی: FSRS · کتاب‌خوان: epub.js · قلم: وزیرمتن</p>
        <p class="muted small">منبع دیکشنری: ilius/aryanpour-tei · ویرایش ۲۰۲۶٫۱۱ · پروانهٔ CC BY-SA 3.0</p>
        <p class="muted small">${faDigits(words.length)} واژه · ${faDigits(books.length)} کتاب · ${store.dictReady ? faDigits(store.dictCount.toLocaleString('en-US')) + ' مدخل دیکشنری' : ''}</p>
      </section>
    </div>`;

  const bindRange = (id, key, valId, fmt) => {
    const input = container.querySelector(id);
    input.addEventListener('input', () => { container.querySelector(valId).textContent = fmt(input.value); });
    input.addEventListener('change', () => updateSetting(key, Number(input.value)));
  };
  bindRange('#set-font', 'readerFontSize', '#font-val', (v) => faDigits(v));
  bindRange('#set-retention', 'desiredRetention', '#retention-val', (v) => faDigits(Math.round(v * 100)) + '٪');
  bindRange('#set-rate', 'speechRate', '#rate-val', (v) => faDigits(Number(v).toFixed(2)));
  container.querySelector('#set-theme').addEventListener('change', (e) => updateSetting('readerTheme', e.target.value));
  container.querySelector('#set-flow').addEventListener('change', (e) => updateSetting('readerFlow', e.target.value));
  container.querySelector('#set-tts').addEventListener('change', (e) => updateSetting('ttsEnabled', e.target.checked));

  container.querySelector('#export-btn').addEventListener('click', async () => {
    const json = await exportBackup();
    downloadJson(`langland-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
    toast('فایل پشتیبان دانلود شد');
  });
  const importInput = container.querySelector('#import-input');
  container.querySelector('#import-btn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const r = await importBackup(await file.text());
      const parts = [`${faDigits(r.added)} واژهٔ تازه`];
      if (r.merged) parts.push(`${faDigits(r.merged)} ادغام`);
      if (r.skipped) parts.push(`${faDigits(r.skipped)} تکراری`);
      if (r.rejected) parts.push(`${faDigits(r.rejected)} ردیف نامعتبر`);
      if (r.reset) parts.push(`${faDigits(r.reset)} کارت با زمان‌بندی نامعتبر از نو`);
      toast(`بازیابی شد: ${parts.join('، ')}`);
    } catch (err) {
      toast(err.message || 'خطا در بازیابی', 'error');
    }
    importInput.value = '';
  });

  const offlineStatus = container.querySelector('#offline-status');
  const updateOnline = () => {
    offlineStatus.textContent = navigator.onLine
      ? 'برنامه برای استفادهٔ آفلاین آماده است؛ پس از بارگذاری کامل، بدون اینترنت کار می‌کند.'
      : 'شما آفلاین هستید — برنامه از حافظهٔ محلی اجرا می‌شود.';
  };
  updateOnline();
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);

  const installBtn = container.querySelector('#install-btn');
  if (store.installPrompt) {
    installBtn.hidden = false;
    installBtn.addEventListener('click', async () => {
      store.installPrompt.prompt();
      const choice = await store.installPrompt.userChoice;
      if (choice.outcome === 'accepted') toast('برنامه نصب شد');
      store.installPrompt = null;
      installBtn.hidden = true;
    });
  }

  return () => {
    window.removeEventListener('online', updateOnline);
    window.removeEventListener('offline', updateOnline);
  };
}
