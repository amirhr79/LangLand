// تست‌های رابط کاربری با jsdom: دیالوگ تأیید و جلسهٔ مرور
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const key of ['window', 'document', 'Element', 'HTMLElement', 'KeyboardEvent', 'MouseEvent', 'Event', 'Node']) {
  globalThis[key] = key === 'window' ? dom.window : dom.window[key];
}
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);

const { clearDB, wordRecord } = await import('./helpers-db.js');
const { confirmDialog, isDialogOpen } = await import('../../src/components/ui.js');
const { renderReview } = await import('../../src/views/review.js');
const { getDB, addWord } = await import('../../src/lib/db.js');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await tick(10); }
  throw new Error('timeout');
}

beforeEach(async () => { await clearDB(); document.body.innerHTML = ''; });

test('confirmDialog resolves true when confirmed (previously always false)', async () => {
  const p = confirmDialog('حذف شود؟', { danger: true });
  const btn = [...document.querySelectorAll('.modal-actions button')].find((b) => b.textContent === 'حذف');
  btn.click();
  assert.equal(await p, true);
  assert.equal(isDialogOpen(), false);
});

test('confirmDialog resolves false on cancel, close button and Escape', async () => {
  let p = confirmDialog('x');
  [...document.querySelectorAll('.modal-actions button')].find((b) => b.textContent === 'انصراف').click();
  assert.equal(await p, false);
  p = confirmDialog('x');
  document.querySelector('.modal-close').click();
  assert.equal(await p, false);
  p = confirmDialog('x');
  document.querySelector('.modal-overlay').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(await p, false);
});

test('rapid double rating grades only the visible card', async () => {
  const past = Date.now() - 60000;
  const a = await addWord(wordRecord({ term: 'alpha', lookupKey: 'alpha', meaning: 'الف', due: past, createdAt: past }));
  const b = await addWord(wordRecord({ term: 'beta', lookupKey: 'beta', meaning: 'ب', due: past + 1, createdAt: past + 1 }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cleanup = await renderReview(container);

  // نمایش معنی با Space
  document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  const btn = await waitFor(() => container.querySelector('[data-rate="3"]'));
  // دو کلیک پشت سر هم پیش از پایان ذخیره
  btn.click();
  btn.click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true }));
  await tick(200);

  const db = await getDB();
  const reviews = await db.getAll('reviews');
  assert.equal(reviews.length, 1, 'exactly one rating recorded');
  const graded = reviews[0].wordId;
  const other = graded === a.id ? b.id : a.id;
  assert.equal((await db.get('words', other)).reps, 0, 'unseen card was not graded');
  cleanup?.();
});

test('number keys typed while a dialog is open do not grade the card', async () => {
  const past = Date.now() - 60000;
  await addWord(wordRecord({ term: 'gamma', lookupKey: 'gamma', meaning: 'ج', due: past, createdAt: past }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const cleanup = await renderReview(container);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  await waitFor(() => container.querySelector('[data-rate="3"]'));
  const p = confirmDialog('x');
  // کلید از درون دیالوگ
  document.querySelector('.modal-overlay').dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
  // کلید مستقیم روی document در حالی که دیالوگ باز است
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
  await tick(100);
  const db = await getDB();
  assert.equal((await db.getAll('reviews')).length, 0);
  document.querySelector('.modal-close').click();
  await p;
  cleanup?.();
});
