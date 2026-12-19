// نمایش فشرده و مدیریت‌شدهٔ معنی‌ها: هر حس یک ردیف (نقش دستوری + معنیِ پیوسته)،
// با امکان باز کردن معنی‌های بیشتر. به‌جای فهرست‌های بلندِ گلوله‌ای.
import { escapeHtml } from './ui.js';
import { faDigits } from '../lib/text.js';
import { englishDictionaryLookup } from '../lib/dictionary.js';

function senseRow(s) {
  const pos = (s.g || []).slice(0, 3).map((g) => `<span class="pos-tag">${escapeHtml(g)}</span>`).join('');
  // حس‌های فارسی «tr» دارند و تعریف‌های انگلیسی «def».
  const isEnglish = !s.tr?.length && !!s.def;
  const text = isEnglish ? s.def : (s.tr || []).join('، ');
  const dir = isEnglish ? ' dir="ltr"' : '';
  return `<div class="sense-row">${pos ? `<span class="sense-pos">${pos}</span>` : ''}<span class="sense-tr"${dir}>${escapeHtml(text)}</span></div>`;
}

export function sensesHtml(senses, { limit = 3 } = {}) {
  if (!senses || !senses.length) return '';
  const head = senses.slice(0, limit).map(senseRow).join('');
  if (senses.length <= limit) return `<div class="senses">${head}</div>`;
  const rest = senses.slice(limit).map(senseRow).join('');
  const n = senses.length - limit;
  return `<div class="senses">${head}<button class="more-senses" type="button">+ ${faDigits(n)} معنی دیگر</button><div class="extra-senses" hidden>${rest}</div></div>`;
}

export function bindSenseExpanders(root) {
  root.querySelectorAll('.more-senses').forEach((btn) => {
    btn.addEventListener('click', () => {
      const extra = btn.nextElementSibling;
      if (extra) extra.hidden = false;
      btn.remove();
    });
  });
}

// معنیِ ذخیره‌شده (رشتهٔ فشرده) برای فلش‌کارت و جزئیات واژه.
export function meaningHtml(meaning) {
  const m = String(meaning || '').trim();
  if (!m) return '<p class="muted meaning-compact">معنی ثبت نشده</p>';
  return `<p class="meaning-compact">${escapeHtml(m)}</p>`;
}

/**
 * بلوک بازشدنی «تعریف انگلیسی». دیکشنری انگلیسی تنبل بارگذاری می‌شود، پس محتوا
 * فقط بار اولی که کاربر بلوک را باز می‌کند دانلود و نمایش داده می‌شود.
 */
export function englishDefinitionHtml(term) {
  return `<details class="en-def" data-en-term="${escapeHtml(term)}">
    <summary>تعریف انگلیسی</summary>
    <div class="en-def-body"></div>
  </details>`;
}

export function bindEnglishDefinitions(root) {
  root.querySelectorAll('details.en-def').forEach((details) => {
    if (details.dataset.bound) return;
    details.dataset.bound = '1';
    details.addEventListener('toggle', async () => {
      if (!details.open || details.dataset.loaded === 'done') return;
      const body = details.querySelector('.en-def-body');
      body.innerHTML = '<span class="en-def-hint">در حال آماده‌سازی…</span>';
      try {
        const lookup = await englishDictionaryLookup(details.dataset.enTerm);
        const all = lookup.entries.filter((entry) => entry.senses?.length);
        // در عبارت‌های چنده‌واژه‌ای، تعریف حرف‌های تنها («a»، «the») فقط شلوغی است.
        const entries = (all.length > 1 ? all.filter((entry) => entry.term.length > 1) : all).slice(0, 2);
        body.innerHTML = entries.length
          ? entries.map((entry) => {
            const label = entries.length > 1
              ? `<span class="en-def-term" dir="ltr">${escapeHtml(entry.display || entry.term)}</span>`
              : '';
            return `${label}${sensesHtml(entry.senses, { limit: 3 })}`;
          }).join('')
          : '<span class="en-def-hint">تعریف انگلیسی پیدا نشد.</span>';
        // متنی که کاربر دید روی کارت واژه ذخیره می‌شود
        details.dataset.definition = englishDefinitionSummary(entries[0]);
        details.dataset.loaded = 'done';
      } catch (err) {
        // شکست موقت (مثلاً آفلاین‌بودن بار اول) نباید بلوک را برای همیشه قفل کند
        body.innerHTML = `<span class="en-def-hint">${escapeHtml(err?.message || 'خطا در دریافت تعریف انگلیسی')}</span>`;
      }
    });
  });
}

/** خلاصهٔ یک‌خطی تعریف انگلیسی برای ذخیره روی کارت واژه. */
export function englishDefinitionSummary(entry, limit = 2) {
  if (!entry?.senses?.length) return '';
  const seen = new Set();
  const parts = [];
  for (const sense of entry.senses) {
    const definition = String(sense.def || '').trim();
    if (!definition || seen.has(definition)) continue;
    seen.add(definition);
    parts.push(definition);
    if (parts.length >= limit) break;
  }
  return parts.join(' · ');
}

export function idiomDetailsHtml(entry) {
  if (entry?.kind !== 'idiom') return '';
  const literalLabel = entry.literalApprox ? 'ترجمهٔ واژه‌به‌واژهٔ تقریبی:' : 'ترجمهٔ تحت‌اللفظی:';
  return `<div class="idiom-details">
    <div><b>${literalLabel}</b> ${escapeHtml(entry.literal || '—')}</div>
    ${entry.note ? `<div class="idiom-note">${escapeHtml(entry.note)}</div>` : ''}
  </div>`;
}

export function entryHeadHtml(entry) {
  const pron = entry.pron ? `<span class="entry-pron" dir="ltr">/${escapeHtml(entry.pron)}/</span>` : '';
  const kind = entry.kind === 'idiom'
    ? '<span class="phrase-tag idiom-tag">اصطلاح</span>'
    : entry.kind === 'phrase' ? '<span class="phrase-tag">عبارت</span>' : '';
  const via = entry.via ? `<span class="via-tag">در متن: ${escapeHtml(entry.via)}</span>` : '';
  return `<div class="entry-head-line"><span class="entry-term" dir="ltr">${escapeHtml(entry.display || entry.term)}</span>${pron}${kind}${via}</div>`;
}
