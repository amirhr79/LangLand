// کارت راهنمای معرفی برنامه — کاربر را قدم‌به‌قدم بین صفحه‌های اصلی می‌برد
// و در پایان مسیر «کتاب ← واژه ← مرور» را با خودش تمرین می‌کند.
import { navigate, store, updateSetting } from '../lib/store.js';
import { listBooks, listWords } from '../lib/db.js';
import { onboardingPlan, onboardingProgress } from '../lib/onboarding.js';
import { icon } from './icons.js';
import { escapeHtml, openModal, toast } from './ui.js';

const PLAN = onboardingPlan();
const FIRST_INDEX = 0;
const LAST_INDEX = PLAN.length - 1;

let card = null;
let index = FIRST_INDEX;
let running = false;
let bookId = null;
let signals = new Set();

function hasSignal(step) {
  return Boolean(step?.signal) && signals.has(step.signal);
}

function needsBook(step) {
  return step?.route === '#/reader' || step?.id === 'practice-open' || step?.id === 'practice-word';
}

// گام «کتابخوان» به کتاب مشخصی نیاز دارد؛ اگر کتابی نباشد کاربر روی کتاب‌های من می‌ماند.
function targetRoute(step) {
  if (step?.route === '#/reader') return bookId ? `#/reader/${bookId}` : '#/library';
  return step?.route || null;
}

async function loadBookState() {
  const books = await listBooks();
  bookId = books[0]?.id ?? null;
  return books.length;
}

// یک نکتهٔ کوتاه فقط وقتی لازم است، نه برای هر گام.
async function stepNote(step) {
  if (needsBook(step) && !bookId) return 'برای این قدم اول یک کتاب لازم است.';
  if (step?.id === 'practice-review') {
    const words = await listWords();
    if (!words.length) return 'هنوز واژه‌ای ذخیره نکرده‌ای؛ اول قدم قبلی را انجام بده.';
  }
  return '';
}

function actionsHtml(step) {
  const prev = index === FIRST_INDEX
    ? ''
    : `<button class="btn btn-ghost btn-small" data-coach="prev">${icon('chevronRight', 16)} قبلی</button>`;
  if (step.kind === 'offer') {
    return `${prev}
      <button class="btn btn-ghost btn-small" data-coach="skip-practice">نه، خودم ادامه می‌دهم</button>
      <button class="btn btn-primary btn-small" data-coach="next">شروع تمرین ${icon('chevronLeft', 16)}</button>`;
  }
  if (step.kind === 'finish') {
    return `${prev}<button class="btn btn-primary btn-small" data-coach="finish">بستن ${icon('check', 16)}</button>`;
  }
  if (step.kind === 'practice' && !hasSignal(step)) {
    return `${prev}
      <button class="btn btn-ghost btn-small" data-coach="next">رد کردن این قدم</button>
      <button class="btn btn-primary btn-small" data-coach="next" disabled>قدم بعدی ${icon('chevronLeft', 16)}</button>`;
  }
  return `${prev}<button class="btn btn-primary btn-small" data-coach="next">بعدی ${icon('chevronLeft', 16)}</button>`;
}

function extraHtml(step) {
  if (needsBook(step) && !bookId) {
    return `<button class="btn btn-primary btn-small" data-coach="sample">${icon('plus', 16)} افزودن کتاب نمونه</button>`;
  }
  return '';
}

function paint(step, note = '') {
  if (!card) {
    card = document.createElement('div');
    card.className = 'coach-card';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'راهنمای برنامه');
    card.tabIndex = -1;
    document.body.appendChild(card);
  }
  syncCardLayout();
  const progress = onboardingProgress(PLAN, index);
  const done = hasSignal(step) && step.kind === 'practice';
  card.innerHTML = `
    <div class="coach-top">
      ${progress ? `<span class="coach-progress">${escapeHtml(progress)}</span>` : '<span></span>'}
      <button class="icon-btn coach-close" type="button" data-coach="close" aria-label="خروج از راهنما" title="خروج از راهنما">${icon('close', 18)}</button>
    </div>
    <div class="coach-main">
      <span class="coach-badge">${icon(step.icon || 'sparkles', 20)}</span>
      <div class="coach-copy">
        <b>${escapeHtml(step.title)}</b>
        <p>${escapeHtml(step.desc)}</p>
        ${done ? `<span class="coach-done">${icon('check', 13)} ${escapeHtml(step.doneLabel || 'انجام شد')}</span>` : ''}
      </div>
    </div>
    ${note ? `<p class="coach-note">${icon('info', 13)} ${escapeHtml(note)}</p>` : ''}
    ${extraHtml(step)}
    <div class="coach-actions">${actionsHtml(step)}</div>`;
  card.querySelectorAll('[data-coach]').forEach((btn) => btn.addEventListener('click', () => {
    handleAction(btn.dataset.coach).catch((err) => console.error(err));
  }));
}

// کارت راهنما روی بدنه است؛ اندازه‌اش با حالت تمام‌صفحهٔ کتاب‌خوان و مرور هم‌اهنگ می‌شود.
function syncCardLayout() {
  card?.classList.toggle('is-fullscreen', document.getElementById('app')?.classList.contains('fullscreen'));
}

async function handleAction(action) {
  if (action === 'close') { await stopOnboarding(); return; }
  if (action === 'finish') { await finishOnboarding(); return; }
  if (action === 'prev') { await goTo(index - 1); return; }
  if (action === 'skip-practice') { await goTo(LAST_INDEX); return; }
  if (action === 'sample') {
    const btn = card?.querySelector('[data-coach="sample"]');
    if (btn) { btn.disabled = true; btn.textContent = 'در حال افزودن…'; }
    try {
      // کتاب نمونه فقط وقتی بارگذاری می‌شود که کاربر بخواهد؛ این‌طور فایل EPUB در گراف اولیه نمی‌آید.
      const { importSampleBook } = await import('../lib/sample.js');
      bookId = await importSampleBook();
      await paintStep(PLAN[index], { focus: true });
    } catch (err) {
      toast(err?.message || 'خطا در افزودن کتاب نمونه', 'error');
      await paintStep(PLAN[index]);
    }
    return;
  }
  await goTo(index + 1);
}

// با رد کردن یک قدم، علامت آن قدم هم ثبت می‌شود تا کاربر گیر نکند.
async function goTo(nextIndex) {
  const clamped = Math.max(FIRST_INDEX, Math.min(nextIndex, LAST_INDEX));
  const leaving = PLAN[index];
  if (clamped > index && leaving?.signal && !hasSignal(leaving)) await markSignal(leaving.signal);
  index = clamped;
  await paintStep(PLAN[index], { focus: true });
}

async function paintStep(step, { focus = false } = {}) {
  const route = targetRoute(step);
  if (route && window.location.hash !== route) navigate(route);
  const note = await stepNote(step);
  paint(step, note);
  await updateSetting('onboardingStep', index);
  if (focus) card?.focus({ preventScroll: true });
}

async function markSignal(name) {
  if (!name || signals.has(name)) return;
  signals.add(name);
  await updateSetting('onboardingSignals', [...signals].join(','));
}

// رویدادهای واقعی برنامه (باز شدن کتاب، ذخیرهٔ واژه، انجام مرور) از این‌جا خبر می‌دهند.
export function noteOnboardingSignal(name) {
  if (!name || signals.has(name)) return;
  signals.add(name);
  updateSetting('onboardingSignals', [...signals].join(',')).catch((err) => console.error(err));
  if (running) {
    const step = PLAN[index];
    if (step?.signal === name) paintStep(step).catch((err) => console.error(err));
  }
}

async function stopOnboarding() {
  running = false;
  window.removeEventListener('hashchange', syncCardLayout);
  card?.remove();
  card = null;
  await updateSetting('onboardingStep', index);
  toast('راهنما بسته شد؛ هر وقت خواستی از تنظیمات دوباره بازش کن');
}

async function finishOnboarding() {
  running = false;
  window.removeEventListener('hashchange', syncCardLayout);
  card?.remove();
  card = null;
  await updateSetting('onboardingDone', true);
  await updateSetting('onboardingStep', 0);
  toast('آفرین! آموزش تمام شد');
}

export async function startOnboarding({ index: startIndex = null } = {}) {
  running = true;
  window.addEventListener('hashchange', syncCardLayout);
  signals = new Set(
    String(store.settings.onboardingSignals || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
  await loadBookState();
  index = startIndex == null
    ? Math.max(FIRST_INDEX, Math.min(Number(store.settings.onboardingStep) || 0, LAST_INDEX))
    : Math.max(FIRST_INDEX, Math.min(startIndex, LAST_INDEX));
  await updateSetting('onboardingDone', false);
  await paintStep(PLAN[index], { focus: true });
}

// یک‌بار در اولین ورود پیشنهاد می‌شود؛ اگر کاربر ببندد، دفعهٔ بعد فقط یادآوری می‌شود.
export async function maybeOfferOnboarding() {
  if (!store.settings.onboardingPrompted) {
    await updateSetting('onboardingPrompted', true);
    openModal({
      title: 'به زبان‌لند خوش آمدی',
      body: `<p class="muted small">در چند قدم کوتاه صفحه‌های اصلی برنامه و مسیر «کتاب ← واژه ← مرور» را نشانت می‌دهم. هر وقت خواستی می‌توانی ردش کنی.</p>`,
      actions: [
        { label: 'بعداً', variant: 'btn-ghost' },
        {
          label: 'شروع راهنما',
          variant: 'btn-primary',
          onClick: (close) => { close(); startOnboarding({ index: 0 }).catch((err) => console.error(err)); },
        },
      ],
    });
    return;
  }
  const lastStep = Number(store.settings.onboardingStep) || 0;
  if (!store.settings.onboardingDone && lastStep > FIRST_INDEX && lastStep <= LAST_INDEX) {
    toast('راهنمای برنامه نیمه‌کاره مانده بود.', 'info', {
      actionLabel: 'ادامه',
      onAction: () => { startOnboarding({ index: lastStep }).catch((err) => console.error(err)); },
    });
  }
}
