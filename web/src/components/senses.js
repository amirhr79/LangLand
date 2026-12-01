// نمایش ساخت‌یافتهٔ معنی‌ها: نقش دستوری + معنی‌های هر حس + عبارت‌های مرتبط.
import { escapeHtml } from './ui.js';

export function sensesHtml(senses, { max = 12 } = {}) {
  if (!senses || !senses.length) return '';
  return senses.slice(0, max).map((s) => {
    const pos = (s.g || []).map((g) => `<span class="pos-tag">${escapeHtml(g)}</span>`).join('');
    const items = (s.tr || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');
    return `<div class="sense">${pos ? `<div class="sense-pos">${pos}</div>` : ''}<ul class="meaning-list">${items}</ul></div>`;
  }).join('');
}

export function entryHeadHtml(entry) {
  const pron = entry.pron ? `<span class="entry-pron" dir="ltr">/${escapeHtml(entry.pron)}/</span>` : '';
  const kind = entry.kind === 'phrase' ? '<span class="phrase-tag">عبارت</span>' : '';
  const via = entry.via ? `<span class="via-tag">از ${escapeHtml(entry.via)}</span>` : '';
  return `<div class="entry-head-line"><span class="entry-term" dir="ltr">${escapeHtml(entry.display || entry.term)}</span>${pron}${kind}${via}</div>`;
}
