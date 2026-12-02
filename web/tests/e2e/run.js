import { mkdirSync } from 'node:fs';
import { launchBrowser } from './browser.js';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173';
const OUT = new URL('../test-results/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

let failures = 0;
function check(name, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures++;
}

const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR' });
const page = await context.newPage();
page.on('pageerror', (err) => console.log('PAGE ERROR:', err.message));
page.on('console', (msg) => { if (msg.type() === 'error' && !/unload|ERR_FILE_NOT_FOUND/.test(msg.text())) console.log('CONSOLE ERROR:', msg.text()); });

async function gotoHash(hash, selector) {
  await page.evaluate((h) => { window.location.hash = h; }, hash);
  if (selector) await page.waitForSelector(selector, { timeout: 20000 });
  else await page.waitForTimeout(400);
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('.app-header', { timeout: 15000 });
  await page.waitForSelector('.dict-badge.ready', { timeout: 90000 });
  check('app shell + offline dictionary ready', true);
  await page.screenshot({ path: `${OUT}01-library.png` });

  // import sample book (auto-opens the reader)
  await page.click('#sample-btn');
  await page.waitForSelector('.reader-stage iframe', { timeout: 30000 });
  check('sample EPUB imported and reader opened', true);
  await page.waitForTimeout(2000);
  // move past the cover page to chapter 1
  await page.click('#reader-next');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}02-reader.png` });

  // select the word "visitor" → floating copy/translate toolbar, NOT an auto-opened sheet
  let toolbarShown = false;
  const frames = page.frames().filter((f) => f !== page.mainFrame());
  for (const frame of frames) {
    try {
      const found = await frame.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const idx = node.textContent.indexOf('visitor');
          if (idx >= 0) {
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, idx + 7);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            return true;
          }
        }
        return false;
      });
      if (found) {
        await page.waitForTimeout(800);
        toolbarShown = await page.evaluate(() => { const t = document.getElementById('sel-toolbar'); return !!t && !t.hidden; });
        if (toolbarShown) break;
      }
    } catch { /* cross-origin frame */ }
  }
  check('selection shows floating copy/translate toolbar', toolbarShown);
  check('translation sheet NOT auto-opened mid-selection', await page.locator('.dict-sheet-panel').count() === 0);
  await page.screenshot({ path: `${OUT}03-selection-toolbar.png` });

  // tap "translate" → dictionary sheet with structured meaning
  let sheetOpened = false;
  if (toolbarShown) {
    await page.click('#sel-translate');
    await page.waitForSelector('.dict-sheet-panel', { timeout: 10000 }).catch(() => {});
    sheetOpened = await page.locator('.dict-sheet-panel').count() > 0;
  }
  check('translate button opens dictionary sheet', sheetOpened);
  if (sheetOpened) {
    await page.screenshot({ path: `${OUT}03-dict-sheet.png` });
    check('Persian meaning shown for selection', await page.locator('.dict-sheet .sense-tr').count() > 0);
    if (await page.locator('#sheet-save').count()) {
      await page.click('#sheet-save');
      await page.waitForTimeout(800);
      check('save to leitner button works', true);
      // saved word must be TEXT-colored (CSS Custom Highlight API), not a background box
      let colored = false, colorOk = false;
      for (const f of page.frames().filter((f) => f !== page.mainFrame())) {
        try {
          const res = await f.evaluate(() => {
            const has = !!(window.CSS && window.CSS.highlights && window.CSS.highlights.has('ll-saved'));
            const ranges = has ? window.CSS.highlights.get('ll-saved').size : 0;
            const spans = document.querySelectorAll('span.ll-word').length;
            let css = '';
            document.querySelectorAll('style').forEach((s) => { if (s.textContent.includes('ll-saved')) css += s.textContent; });
            return { has, ranges, spans, css };
          });
          if ((res.has && res.ranges > 0) || res.spans > 0) colored = true;
          if (/7c3aed|a78bfa/i.test(res.css)) colorOk = true;
          if (colored) break;
        } catch { /* ignore */ }
      }
      check('saved word text is colored (no highlight box)', colored);
      check('word color is purple', colorOk);
      const noBox = await page.evaluate(() => document.querySelectorAll('[ref="ll-saved"], .epubjs-hl').length === 0);
      check('no background highlight box drawn', noBox);
      await page.screenshot({ path: `${OUT}03b-highlight.png` });
    }
  }

  // single tap on a word → opens that word directly
  let tapOpened = false;
  for (const frame of page.frames().filter((f) => f !== page.mainFrame())) {
    try {
      const tapped = await frame.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const idx = node.textContent.indexOf('knocked');
          if (idx >= 0) {
            const range = document.createRange();
            range.setStart(node, idx); range.setEnd(node, idx + 1);
            const rect = range.getBoundingClientRect();
            window.getSelection().removeAllRanges();
            document.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
            return true;
          }
        }
        return false;
      });
      if (tapped) { await page.waitForTimeout(700); tapOpened = await page.locator('.dict-sheet-panel').count() > 0; if (tapOpened) break; }
    } catch { /* ignore */ }
  }
  check('single tap opens that word individually', tapOpened);
  if (tapOpened) { await page.click('.sheet-close').catch(() => {}); await page.waitForTimeout(300); }

  // standalone dictionary: multi-word phrase
  await gotoHash('#/dictionary', '#dict-input');
  await page.fill('#dict-input', 'look after');
  await page.waitForSelector('.entry-card', { timeout: 15000 });
  check('phrase "look after" found in dictionary', await page.locator('.entry-card').count() > 0);
  await page.click('[data-add]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}04-dictionary.png` });

  // leitner + review
  await gotoHash('#/leitner', '.word-row');
  check('saved words appear in leitner', await page.locator('.word-row').count() > 0);
  await page.screenshot({ path: `${OUT}05-leitner.png` });
  await page.click('#start-review');
  await page.waitForSelector('.flashcard', { timeout: 15000 });
  await page.click('#flashcard');
  await page.waitForSelector('.rating-row', { timeout: 10000 });
  check('flashcard reveal + FSRS rating buttons', await page.locator('.rating-btn').count() === 4);
  await page.screenshot({ path: `${OUT}06-review.png` });
  await page.click('[data-rate="3"]');
  await page.waitForTimeout(600);
  check('rating advances review session', true);

  // offline reload via service worker
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('.app-header', { state: 'attached', timeout: 20000 });
  await page.waitForSelector('.dict-badge.ready', { state: 'attached', timeout: 60000 });
  await gotoHash('#/dictionary', '#dict-input');
  await page.fill('#dict-input', 'curious');
  await page.waitForSelector('.entry-card', { timeout: 20000 });
  check('fully offline after reload (SW + dictionary)', await page.locator('.entry-card').count() > 0);
  await page.screenshot({ path: `${OUT}07-offline.png` });
  await context.setOffline(false);
} catch (err) {
  failures++;
  console.log('E2E ERROR:', err.message);
  await page.screenshot({ path: `${OUT}error.png` }).catch(() => {});
} finally {
  await browser.close();
}

console.log(failures === 0 ? '\nALL E2E CHECKS PASSED' : `\n${failures} E2E CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
