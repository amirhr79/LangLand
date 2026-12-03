// کارت «شروع سریع» — راهنمای کوتاه کاربر تازه‌وارد که با افزودن کتاب نمونه،
// دیدن معنی یک واژه و ذخیره‌کردن آن کامل می‌شود.
import { tourSteps, isTourComplete } from '../lib/tour.js';
import { importSampleBook } from '../lib/sample.js';
import { store, navigate, updateSetting } from '../lib/store.js';
import { icon } from './icons.js';
import { toast, escapeHtml } from './ui.js';
import { faDigits } from '../lib/text.js';

export function renderQuickStart(host, { books = [], words = [], draw } = {}) {
  const steps = tourSteps({
    bookCount: books.length,
    wordCount: words.length,
    sawMeaning: store.settings.tourSawMeaning,
  });
  const complete = isTourComplete(steps);
  if (store.settings.tourDone && complete) { host.innerHTML = ''; return; }

  host.innerHTML = `
    <section class="tour-card" aria-label="شروع سریع">
      <div class="tour-head">
        <h2>${icon('sparkles', 20)} شروع سریع</h2>
        <p class="muted">یک دقیقه وقت بگذارید تا ببینید زبان‌لند چطور کمک می‌کند: با خواندن کتاب انگلیسی، واژه بسازید و با مرور هوشمند حفظ کنید.</p>
      </div>
      <ol class="tour-steps">
        ${steps.map((s, i) => `
          <li class="tour-step ${s.done ? 'done' : ''}">
            <span class="tour-num">${s.done ? icon('check', 15) : faDigits(i + 1)}</span>
            <div class="tour-step-body">
              <b>${escapeHtml(s.title)}</b>
              <p class="muted small">${escapeHtml(s.desc)}</p>
              ${s.done
                ? '<span class="tour-done-label">' + icon('check', 13) + ' انجام شد</span>'
                : `<button class="btn btn-small btn-primary" data-tour-action="${escapeHtml(s.action)}">${escapeHtml(s.actionLabel)}</button>`}
            </div>
          </li>`).join('')}
      </ol>
      ${complete ? `
        <div class="tour-complete">
          ${icon('star', 22)}
          <div><b>آفرین! راهنما تمام شد.</b>
          <p class="muted small">از این پس هر واژه را با جمله‌اش ذخیره کنید و اجازه دهید زمان‌بندی FSRS مرورها را در وقت درست انجام دهد.</p></div>
        </div>` : ''}
      <div class="tour-foot">
        <p class="muted small">${icon('wifiOff', 14)} همهٔ کتاب‌ها و واژه‌ها فقط روی همین دستگاه می‌مانند؛ با خیال راحت آفلاین ادامه دهید.</p>
        <button class="btn btn-ghost btn-small" data-tour-dismiss>${complete ? 'بستن' : 'فعلاً نه'}</button>
      </div>
    </section>`;

  host.querySelector('[data-tour-dismiss]').addEventListener('click', async () => {
    await updateSetting('tourDone', true);
    draw?.();
  });

  host.querySelectorAll('[data-tour-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.tourAction;
      if (action === 'sample') {
        btn.disabled = true;
        btn.textContent = 'در حال افزودن…';
        try {
          const id = await importSampleBook();
          toast('کتاب نمونه اضافه شد');
          navigate(`#/reader/${id}`);
        } catch (err) {
          toast(err.message || 'خطا در افزودن کتاب نمونه', 'error');
          btn.disabled = false;
          btn.textContent = 'افزودن کتاب نمونه';
        }
      } else if (action === 'open-book') {
        const first = books[0];
        if (first) navigate(`#/reader/${first.id}`);
        else navigate('#/online');
      } else if (action?.startsWith('#')) {
        navigate(action);
      }
    });
  });
}
