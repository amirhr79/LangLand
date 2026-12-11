import { store, updateSetting, navigate } from '../lib/store.js';
import { exportBackup, importBackup, downloadJson, previewImportData } from '../lib/backup.js';
import { listWords, listBooks, loadSettings } from '../lib/db.js';
import { ttsAvailable } from '../lib/tts.js';
import { CEFR_LEVELS, cefrUserLabel } from '../lib/epubDifficulty.js';
import { faDigits, formatInterval } from '../lib/text.js';
import { icon } from '../components/icons.js';
import { toast, openModal, escapeHtml } from '../components/ui.js';
import iconUrl from '../../../assets/icon.png?url';

function backupStatusHtml(lastBackupAt, now = Date.now()) {
  if (!lastBackupAt) return `${icon('info', 14)} هنوز پشتیبانی نگرفته‌اید؛ برای امنیت بیشتر هر چند وقت یک‌بار خروجی JSON بگیرید.`;
  return `${icon('check', 14)} آخرین پشتیبان: <b>${formatInterval(now - lastBackupAt)} پیش</b>`;
}

// پیش از اعمالِ بازیابی، خلاصهٔ تغییرات را نشان می‌دهد؛ ادامه فقط با تأیید کاربر.
function confirmImport(summary) {
  return new Promise((resolve) => {
    const body = document.createElement('div');
    body.className = 'import-summary';
    body.innerHTML = `
      <p>این فایل شامل <b>${faDigits(summary.total)} واژه</b> است. با ادامه، وضعیت فعلی شما این‌طور تغییر می‌کند:</p>
      <ul>
        <li>${icon('plus', 14)} <b>${faDigits(summary.addCount)}</b> واژهٔ جدید اضافه می‌شود.</li>
        <li>${icon('check', 14)} <b>${faDigits(summary.skipCount)}</b> مورد تکراری است و بدون تغییر می‌ماند.</li>
      </ul>
      <p class="muted small">${faDigits(summary.withMeaning)} واژه با معنی · ${faDigits(summary.withSentence)} واژه با جملهٔ زمینه · ${faDigits(summary.withBook)} واژه از کتاب</p>
      ${summary.dailyReviewGoal != null ? `<p class="muted small">هدف مرور روزانهٔ فایل: ${summary.dailyReviewGoal ? faDigits(summary.dailyReviewGoal) + ' کارت' : 'خاموش'} (رضایت ترجمه به این دستگاه منتقل نمی‌شود).</p>` : ''}
      ${summary.targetCefrLevel != null ? `<p class="muted small">سطح انتخابی برای مقایسه: ${summary.targetCefrLevel === 'unset' ? 'بدون مقایسه' : `${cefrUserLabel(summary.targetCefrLevel)} (${summary.targetCefrLevel})`}</p>` : ''}
      ${summary.bookLevelPreferenceCount ? `<p class="muted small">تنظیم دستی/پنهان‌سازی سطح برای ${faDigits(summary.bookLevelPreferenceCount)} کتاب در پشتیبان ثبت شده است؛ برای EPUBهای موجود با شناسهٔ فایل/عنوان منطبق اعمال می‌شود.</p>` : ''}
      ${summary.sampleTerms.length ? `<p class="muted small">نمونهٔ واژه‌ها: <b dir="ltr">${summary.sampleTerms.map(escapeHtml).join('، ')}</b></p>` : ''}
      <p class="muted small">هیچ داده‌ای حذف نمی‌شود؛ فقط موارد جدید افزوده می‌شوند.</p>`;
    openModal({
      title: 'خلاصهٔ تغییرات بازیابی',
      body,
      actions: [
        { label: 'انصراف', variant: 'btn-ghost', onClick: (close) => { resolve(false); close(); } },
        { label: 'ادامه و بازیابی', variant: 'btn-primary', onClick: (close) => { resolve(true); close(); } },
      ],
      onClose: () => resolve(false),
    });
  });
}

export async function renderSettings(container) {
  const s = store.settings;
  const words = await listWords();
  const books = await listBooks();

  container.innerHTML = `
    <div class="page settings-page">
      <div class="page-head"><div><h1>تنظیمات</h1><p class="muted">شخصی‌سازی کتاب‌خوان، مرور و پشتیبان‌گیری</p></div></div>

      <section class="settings-card">
        <h3>${icon('settings', 18)} ظاهر برنامه</h3>
        <label>تم برنامه
          <select id="set-app-theme">
            <option value="dark" ${s.appTheme === 'dark' ? 'selected' : ''}>تیره</option>
            <option value="light" ${s.appTheme === 'light' ? 'selected' : ''}>روشن</option>
          </select>
        </label>
        <p class="muted small">این انتخاب در همهٔ بخش‌های برنامه اعمال و روی همین دستگاه ذخیره می‌شود.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('book', 18)} کتاب‌خوان</h3>
        <label class="range-label">اندازهٔ قلم: <b id="font-val">${faDigits(s.readerFontSize)}</b>
          <input type="range" id="set-font" min="14" max="28" step="1" value="${s.readerFontSize}" />
        </label>
        <label class="range-label">فاصلهٔ خطوط کتاب: <b id="lineheight-val">${faDigits(s.readerLineHeight.toFixed(2))}</b>
          <input type="range" id="set-lineheight" min="1.5" max="2" step="0.05" value="${s.readerLineHeight}" />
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
        <h3>${icon('book', 18)} سطح فعلی زبان برای مقایسه</h3>
        <label>سطحی که خودتان برای انگلیسی انتخاب می‌کنید
          <select id="set-target-cefr">
            <option value="unset" ${s.targetCefrLevel === 'unset' ? 'selected' : ''}>مقایسه نکن</option>
            ${CEFR_LEVELS.map((level) => `<option value="${level.code}" ${s.targetCefrLevel === level.code ? 'selected' : ''}>${level.code} — ${escapeHtml(level.userLabel)}</option>`).join('')}
          </select>
        </label>
        <p class="muted small">این سطح فقط برای پیام راهنمای مقایسه با برآورد کتاب است؛ آزمون تعیین سطح نیست و دسترسی یا شروع مطالعه را محدود نمی‌کند. سطح کتاب نیز تخمینی از متن است، نه سطح رسمی ناشر.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('cards', 18)} لایتنر (FSRS)</h3>
        <label class="range-label">نرخ یادآوری هدف: <b id="retention-val">${faDigits(Math.round(s.desiredRetention * 100))}٪</b>
          <input type="range" id="set-retention" min="0.80" max="0.97" step="0.01" value="${s.desiredRetention}" />
        </label>
        <p class="muted small">هرچه بالاتر، مرورهای زودتر و بیشتر.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('check', 18)} هدف روزانهٔ مرور</h3>
        <label>تعداد کارت‌های مرورشده در روز
          <select id="set-daily-goal">
            <option value="0" ${s.dailyReviewGoal === 0 ? 'selected' : ''}>خاموش</option>
            <option value="5" ${s.dailyReviewGoal === 5 ? 'selected' : ''}>۵ واژه</option>
            <option value="10" ${s.dailyReviewGoal === 10 ? 'selected' : ''}>۱۰ واژه</option>
            <option value="20" ${s.dailyReviewGoal === 20 ? 'selected' : ''}>۲۰ واژه</option>
            <option value="30" ${s.dailyReviewGoal === 30 ? 'selected' : ''}>۳۰ واژه</option>
          </select>
        </label>
        <p class="muted small">پیشرفت از ثبت واقعی پاسخ‌های مرور امروز محاسبه می‌شود. هر زمان خواستید هدف را خاموش یا عوض کنید؛ روزهای ازدست‌رفته جریمه ندارند.</p>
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
        <p class="backup-status" id="backup-status">${backupStatusHtml(store.settings.lastBackupAt)}</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="export-btn">${icon('download', 18)} خروجی JSON</button>
          <button class="btn btn-ghost" id="import-btn">${icon('upload', 18)} بازیابی</button>
          <input type="file" id="import-input" accept=".json,application/json" hidden />
        </div>
        <p class="muted small">پیش از بازیابی، خلاصهٔ تغییرات نمایش داده می‌شود و داده‌های فعلی شما حذف نمی‌شوند.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('sparkles', 18)} ترجمهٔ آنلاین و حریم خصوصی</h3>
        <p class="muted small">دیکشنری آریانپور روی همین دستگاه جست‌وجو می‌شود و از ترجمهٔ جمله جداست. ترجمه ابتدا مدل محلی مرورگر را امتحان می‌کند؛ اگر آماده نباشد و اجازه داده باشید، تمام متن انتخاب‌شده برای Google Translate و در صورت بی‌پاسخ‌ماندن آن، احتمالاً برای MyMemory فرستاده می‌شود. سرویس مقصد می‌تواند متن را دریافت و طبق سیاست‌های خود پردازش کند؛ زبان‌لند بر مشاهده یا نگهداری آن نزد سرویس بیرونی کنترلی ندارد. این انتخاب روی همین دستگاه ذخیره می‌شود و در پشتیبان نیست.</p>
        <label>اجازهٔ ارسال متن انتخاب‌شده برای ترجمهٔ آنلاین
          <select id="set-translation-consent">
            <option value="unset" ${s.externalTranslationConsent === 'unset' ? 'selected' : ''}>هنوز تصمیم نگرفته‌ام</option>
            <option value="yes" ${s.externalTranslationConsent === 'yes' ? 'selected' : ''}>اجازه می‌دهم</option>
            <option value="no" ${s.externalTranslationConsent === 'no' ? 'selected' : ''}>خیر؛ فقط قابلیت‌های محلی</option>
          </select>
        </label>
        <p class="muted small">با انتخاب «خیر»، دیکشنری آفلاین، ذخیرهٔ واژه و مرور همچنان کار می‌کنند؛ ترجمهٔ جمله فقط در صورت آماده‌بودن مدل محلی ممکن است.</p>
      </section>

      <section class="settings-card">
        <h3>${icon('install', 18)} نصب و آفلاین</h3>
        <p class="local-note">${icon('wifiOff', 16)} کتاب‌ها، واژه‌ها و پیشرفت مرور به‌صورت محلی ذخیره می‌شوند و برنامه برای خواندن و دیکشنری آفلاین کار می‌کند. ترجمهٔ بیرونی اختیاری است و فقط پس از اجازه، متن انتخاب‌شده را ارسال می‌کند.</p>
        <p class="net-status" id="offline-status"><span class="net-dot"></span><span id="offline-text"></span></p>
        <button class="btn btn-primary" id="install-btn" hidden>${icon('install', 18)} نصب برنامه</button>
        <details class="install-guide">
          <summary>راهنمای نصب برنامه</summary>
          <ol>
            <li><b>Chrome (اندروید):</b> منوی سه‌نقطهٔ ⋮ ← «افزودن به صفحهٔ اصلی» یا «نصب برنامه».</li>
            <li><b>Chrome (دسکتاپ):</b> منوی سه‌نقطهٔ ⋮ ← «نصب برنامه / Save and share ← Install page as app»، یا آیکون نصب در نوار آدرس.</li>
            <li><b>Safari (آیفون/آیپد):</b> دکمهٔ اشتراک‌گذاری ← «افزودن به صفحهٔ اصلی».</li>
          </ol>
          <p class="muted small">پس از نصب، برنامه مانند یک اپ مستقل باز می‌شود و برای ادامهٔ مطالعه به اینترنت نیاز ندارد.</p>
        </details>
      </section>

      <section class="settings-card about">
        <img src="${iconUrl}" alt="زبان‌لند" class="about-icon" />
        <h3>زبان‌لند · نسخهٔ وب ۱٫۱</h3>
        <p class="muted small">یادگیری با کتاب خواندن؛ داده‌ها محلی‌اند و ترجمهٔ آنلاین اختیاری است.</p>
        <p class="muted small">دیکشنری: فرهنگ انگلیسی–فارسی آریانپور (Aryanpour) · زمان‌بندی: FSRS · کتاب‌خوان: epub.js · قلم: وزیرمتن</p>
        <p class="muted small">منبع دیکشنری: ilius/aryanpour-tei · ویرایش ۲۰۲۶٫۱۱ · پروانهٔ CC BY-SA 3.0</p>
        <p class="muted small">${faDigits(words.length)} واژه · ${faDigits(books.length)} کتاب · ${store.dictReady ? faDigits(store.dictCount.toLocaleString('en-US')) + ' مدخل دیکشنری' : ''}</p>
        <button class="btn btn-ghost btn-small" id="tour-again-btn">${icon('sparkles', 16)} نمایش دوبارهٔ راهنمای شروع</button>
      </section>
    </div>`;

  const bindRange = (id, key, valId, fmt) => {
    const input = container.querySelector(id);
    input.addEventListener('input', () => { container.querySelector(valId).textContent = fmt(input.value); });
    input.addEventListener('change', () => updateSetting(key, Number(input.value)));
  };
  bindRange('#set-font', 'readerFontSize', '#font-val', (v) => faDigits(v));
  bindRange('#set-lineheight', 'readerLineHeight', '#lineheight-val', (v) => faDigits(Number(v).toFixed(2)));
  bindRange('#set-retention', 'desiredRetention', '#retention-val', (v) => faDigits(Math.round(v * 100)) + '٪');
  bindRange('#set-rate', 'speechRate', '#rate-val', (v) => faDigits(Number(v).toFixed(2)));
  container.querySelector('#set-app-theme').addEventListener('change', (e) => updateSetting('appTheme', e.target.value));
  container.querySelector('#set-theme').addEventListener('change', (e) => updateSetting('readerTheme', e.target.value));
  container.querySelector('#set-flow').addEventListener('change', (e) => updateSetting('readerFlow', e.target.value));
  container.querySelector('#set-target-cefr').addEventListener('change', (e) => updateSetting('targetCefrLevel', e.target.value));
  container.querySelector('#set-tts').addEventListener('change', (e) => updateSetting('ttsEnabled', e.target.checked));
  container.querySelector('#set-daily-goal').addEventListener('change', (e) => updateSetting('dailyReviewGoal', Number(e.target.value)));
  container.querySelector('#set-translation-consent').addEventListener('change', (e) => updateSetting('externalTranslationConsent', e.target.value));

  const backupStatus = container.querySelector('#backup-status');
  container.querySelector('#export-btn').addEventListener('click', async () => {
    const json = await exportBackup();
    downloadJson(`langland-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
    await updateSetting('lastBackupAt', Date.now());
    backupStatus.innerHTML = backupStatusHtml(store.settings.lastBackupAt);
    toast('فایل پشتیبان دانلود شد');
  });
  const importInput = container.querySelector('#import-input');
  container.querySelector('#import-btn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = previewImportData(text, { words: await listWords(), books: await listBooks() });
      if (!summary.ok) { toast(summary.error, 'error'); return; }
      const proceed = await confirmImport(summary);
      if (!proceed) return;
      const r = await importBackup(text);
      store.settings = await loadSettings();
      container.querySelector('#set-daily-goal').value = String(store.settings.dailyReviewGoal);
      container.querySelector('#set-target-cefr').value = store.settings.targetCefrLevel;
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

  const updateOnline = () => {
    const dot = container.querySelector('.net-dot');
    const text = container.querySelector('#offline-text');
    const online = navigator.onLine;
    if (dot) dot.classList.toggle('online', online);
    if (text) {
      text.textContent = online
        ? 'آنلاین هستید — برنامه پس از اولین بارگذاری کامل، بدون اینترنت هم کار می‌کند.'
        : 'آفلاین هستید — برنامه از حافظهٔ همین دستگاه اجرا می‌شود و کاملاً کار می‌کند.';
    }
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

  container.querySelector('#tour-again-btn').addEventListener('click', async () => {
    await updateSetting('tourDone', false);
    navigate('#/library');
  });

  return () => {
    window.removeEventListener('online', updateOnline);
    window.removeEventListener('offline', updateOnline);
  };
}
