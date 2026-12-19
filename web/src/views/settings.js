import { store, updateSetting } from '../lib/store.js';
import { exportBackup, importBackup, downloadJson, previewImportData } from '../lib/backup.js';
import { listWords, listBooks, loadSettings } from '../lib/db.js';
import { ttsAvailable } from '../lib/tts.js';
import { CEFR_LEVELS, cefrUserLabel } from '../lib/epubDifficulty.js';
import { faDigits, formatInterval } from '../lib/text.js';
import { icon } from '../components/icons.js';
import { toast, openModal, escapeHtml } from '../components/ui.js';
import { startOnboarding } from '../components/onboarding.js';
import iconUrl from '../../../assets/icon.png?url';

function backupStatusHtml(lastBackupAt, now = Date.now()) {
  if (!lastBackupAt) return `${icon('info', 14)} هنوز پشتیبان نگرفته‌اید`;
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
      <div class="page-head"><h1>تنظیمات</h1></div>

      <section class="settings-group">
        <h2 class="settings-group-title">مطالعه</h2>
        <div class="settings-list">
          <div class="settings-row">
            <span class="settings-row-label">سطح زبان</span>
            <select id="set-target-cefr" class="settings-select">
              <option value="unset" ${s.targetCefrLevel === 'unset' ? 'selected' : ''}>بدون مقایسه</option>
              ${CEFR_LEVELS.map((level) => `<option value="${level.code}" ${s.targetCefrLevel === level.code ? 'selected' : ''}>${level.code} — ${escapeHtml(level.userLabel)}</option>`).join('')}
            </select>
          </div>
          <div class="settings-row">
            <span class="settings-row-label">هدف روزانه</span>
            <select id="set-daily-goal" class="settings-select">
              <option value="0" ${s.dailyReviewGoal === 0 ? 'selected' : ''}>خاموش</option>
              <option value="5" ${s.dailyReviewGoal === 5 ? 'selected' : ''}>۵ واژه</option>
              <option value="10" ${s.dailyReviewGoal === 10 ? 'selected' : ''}>۱۰ واژه</option>
              <option value="20" ${s.dailyReviewGoal === 20 ? 'selected' : ''}>۲۰ واژه</option>
              <option value="30" ${s.dailyReviewGoal === 30 ? 'selected' : ''}>۳۰ واژه</option>
            </select>
          </div>
          <div class="settings-row settings-row-stack">
            <div class="settings-row-head">
              <span class="settings-row-label">نرخ یادآوری</span>
              <b id="retention-val">${faDigits(Math.round(s.desiredRetention * 100))}٪</b>
            </div>
            <input type="range" id="set-retention" min="0.80" max="0.97" step="0.01" value="${s.desiredRetention}" />
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">تلفظ</h2>
        <div class="settings-list">
          <label class="settings-row">
            <span class="settings-row-label">فعال‌سازی تلفظ</span>
            <input type="checkbox" id="set-tts" class="settings-switch" ${s.ttsEnabled ? 'checked' : ''} />
          </label>
          <div class="settings-row settings-row-stack">
            <div class="settings-row-head">
              <span class="settings-row-label">سرعت گفتار</span>
              <b id="rate-val">${faDigits(s.speechRate.toFixed(2))}</b>
            </div>
            <input type="range" id="set-rate" min="0.3" max="0.8" step="0.05" value="${s.speechRate}" />
          </div>
          ${ttsAvailable() ? '' : '<p class="settings-note">مرورگر شما از گفتار پشتیبانی نمی‌کند.</p>'}
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">ترجمهٔ آنلاین</h2>
        <div class="settings-list">
          <div class="settings-row">
            <span class="settings-row-label">ارسال متن برای ترجمه</span>
            <select id="set-translation-consent" class="settings-select">
              <option value="unset" ${s.externalTranslationConsent === 'unset' ? 'selected' : ''}>تصمیم نگرفته‌ام</option>
              <option value="yes" ${s.externalTranslationConsent === 'yes' ? 'selected' : ''}>اجازه می‌دهم</option>
              <option value="no" ${s.externalTranslationConsent === 'no' ? 'selected' : ''}>فقط محلی</option>
            </select>
          </div>
          <details class="settings-more">
            <summary>حریم خصوصی</summary>
            <div class="settings-more-body">
              <p>دیکشنری روی همین دستگاه جست‌وجو می‌شود. با اجازهٔ شما، متن انتخاب‌شده برای ترجمه به Google Translate و در صورت بی‌پاسخ‌ماندن به MyMemory فرستاده می‌شود. این انتخاب روی همین دستگاه ذخیره می‌شود و در پشتیبان نیست.</p>
            </div>
          </details>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">داده‌ها</h2>
        <div class="settings-list">
          <div class="settings-row settings-row-stack">
            <p class="settings-note" id="backup-status">${backupStatusHtml(store.settings.lastBackupAt)}</p>
            <div class="settings-btn-row">
              <button class="btn btn-primary btn-small" id="export-btn">${icon('download', 16)} خروجی</button>
              <button class="btn btn-ghost btn-small" id="import-btn">${icon('upload', 16)} بازیابی</button>
              <input type="file" id="import-input" accept=".json,application/json" hidden />
            </div>
          </div>
        </div>
      </section>

      <section class="settings-group">
        <h2 class="settings-group-title">برنامه</h2>
        <div class="settings-list">
          <div class="settings-row">
            <span class="settings-row-label">وضعیت</span>
            <span class="net-status" id="offline-status"><span class="net-dot"></span><span id="offline-text"></span></span>
          </div>
          <div class="settings-row" id="install-row" hidden>
            <span class="settings-row-label">نصب روی این دستگاه</span>
            <button class="btn btn-primary btn-small" id="install-btn">${icon('install', 16)} نصب</button>
          </div>
          <details class="settings-more">
            <summary>راهنمای نصب</summary>
            <div class="settings-more-body">
              <ul>
                <li><b>اندروید (Chrome):</b> منوی ⋮ ← «افزودن به صفحهٔ اصلی»</li>
                <li><b>دسکتاپ (Chrome):</b> منوی ⋮ ← «نصب برنامه»</li>
                <li><b>آیفون/آیپد (Safari):</b> اشتراک‌گذاری ← «افزودن به صفحهٔ اصلی»</li>
              </ul>
            </div>
          </details>
          <div class="settings-row">
            <span class="settings-row-label">راهنمای برنامه</span>
            <button class="btn btn-ghost btn-small" id="onboarding-again-btn">شروع دوباره</button>
          </div>
        </div>
      </section>

      <section class="settings-about">
        <img src="${iconUrl}" alt="زبان‌لند" class="about-icon" />
        <div class="settings-about-text">
          <b>زبان‌لند</b>
          <span>نسخهٔ وب ۱٫۱ · ${faDigits(words.length)} واژه · ${faDigits(books.length)} کتاب</span>
        </div>
        <details class="settings-more">
          <summary>منابع و کتابخانه‌ها</summary>
          <div class="settings-more-body">
            <p>دیکشنری فارسی: فرهنگ انگلیسی–فارسی آریانپور (ilius/aryanpour-tei، CC BY-SA 3.0)</p>
            <p>تعریف انگلیسی: Open English WordNet 2026 (CC BY 4.0)</p>
            <p>زمان‌بندی: FSRS · کتاب‌خوان: epub.js · قلم: وزیرمتن</p>
          </div>
        </details>
      </section>
    </div>`;

  const bindRange = (id, key, valId, fmt) => {
    const input = container.querySelector(id);
    input.addEventListener('input', () => { container.querySelector(valId).textContent = fmt(input.value); });
    input.addEventListener('change', () => updateSetting(key, Number(input.value)));
  };
  bindRange('#set-retention', 'desiredRetention', '#retention-val', (v) => faDigits(Math.round(v * 100)) + '٪');
  bindRange('#set-rate', 'speechRate', '#rate-val', (v) => faDigits(Number(v).toFixed(2)));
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
      text.textContent = online ? 'آنلاین' : 'آفلاین';
    }
  };
  updateOnline();
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);

  const installRow = container.querySelector('#install-row');
  const installBtn = container.querySelector('#install-btn');
  if (store.installPrompt) {
    installRow.hidden = false;
    installBtn.addEventListener('click', async () => {
      store.installPrompt.prompt();
      const choice = await store.installPrompt.userChoice;
      if (choice.outcome === 'accepted') toast('برنامه نصب شد');
      store.installPrompt = null;
      installRow.hidden = true;
    });
  }

  container.querySelector('#onboarding-again-btn').addEventListener('click', async () => {
    await updateSetting('onboardingSignals', '');
    await updateSetting('onboardingDone', false);
    startOnboarding({ index: 0 }).catch((err) => console.error(err));
  });

  return () => {
    window.removeEventListener('online', updateOnline);
    window.removeEventListener('offline', updateOnline);
  };
}
