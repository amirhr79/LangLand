// نمایش فشرده و مدیریت‌شدهٔ معنی‌ها: هر حس یک ردیف (نقش دستوری + معنیِ پیوسته)،
// با امکان باز کردن معنی‌های بیشتر. به‌جای فهرست‌های بلندِ گلوله‌ای.
import { escapeHtml } from './ui.js';
import { faDigits } from '../lib/text.js';

function senseRow(s) {
  const pos = (s.g || []).slice(0, 3).map((g) => `<span class="pos-tag">${escapeHtml(g)}</span>`).join('');
  const tr = (s.tr || []).join('، ');
  return `<div class="sense-row">${pos ? `<span class="sense-pos">${pos}</span>` : ''}<span class="sense-tr">${escapeHtml(tr)}</span></div>`;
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
