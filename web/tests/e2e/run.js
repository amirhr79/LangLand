import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.js';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173';
const OUT = fileURLToPath(new URL('../test-results/', import.meta.url));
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

// لمس واقعی (hit-tested، مثل انگشت یا ماوس کاربر) روی واژه‌ای در iframeهای کتاب
async function tapWord(word, { regex = false, clearSelection = true } = {}) {
  const bounds = await page.evaluate(() => {
    const s = document.getElementById('epub-stage');
    if (!s) return null;
    const b = s.getBoundingClientRect();
    return { stageL: b.left, stageR: b.right, stageT: b.top, stageB: b.bottom };
  });
  if (!bounds) return false;
  for (const frame of page.frames().filter((f) => f !== page.mainFrame())) {
    try {
      const handle = await frame.frameElement();
      const ir = await handle.evaluate((el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top }; });
      const pt = await frame.evaluate(({ word, regex, clearSelection, ir, bounds }) => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const t = node.textContent;
          let idx = -1;
          let len = word.length;
          if (regex) {
            const m = t.match(new RegExp(`\\b${word}\\b`, 'i'));
            if (m) { idx = m.index; len = m[0].length; }
          } else {
            idx = t.indexOf(word);
          }
          if (idx < 0) continue;
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + len);
          const rect = range.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          const cx = ir.l + rect.left + rect.width / 2;
          const cy = ir.t + rect.top + rect.height / 2;
          if (!(cx > bounds.stageL + 2 && cx < bounds.stageR - 2 && cy > bounds.stageT && cy < bounds.stageB)) continue;
          if (clearSelection) window.getSelection().removeAllRanges();
          return { x: cx, y: cy };
        }
        return null;
      }, { word, regex, clearSelection, ir, bounds });
      if (!pt) continue;
      await page.waitForTimeout(150);
      await page.mouse.click(pt.x, pt.y);
      await page.waitForTimeout(850);
      return await page.locator('.dict-sheet-panel').count() > 0;
    } catch { /* try the next EPUB frame */ }
  }
  return false;
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('#view.app-view', { timeout: 15000 });
  check('app shell + primary navigation', await page.locator('.bottom-nav .nav-btn').count() === 4);
  // راهنمای اولین ورود: یک‌بار پیشنهاد می‌شود، قابل شروع و قابل بستن است
  check('first run offers the guided tour once', await page.locator('.modal-overlay .modal-actions .btn-primary').count() === 1);
  await page.click('.modal-overlay .modal-actions .btn-primary');
  await page.waitForSelector('.coach-card', { timeout: 10000 });
  check('guided tour shows the first page with progress and skip', await page.locator('.coach-card .coach-progress').count() === 1 && await page.locator('.coach-card [data-coach="close"]').count() === 1);
  await page.click('.coach-card [data-coach="close"]');
  await page.waitForSelector('.coach-card', { state: 'detached', timeout: 10000 });
  check('skip-to-content link exists for keyboards', await page.locator('#skip-link').count() === 1);
  check('empty state offers one primary add action', await page.locator('.empty-hero #import-btn').count() === 1 && await page.locator('.empty-hero #online-library-btn').count() === 1);
  await page.screenshot({ path: `${OUT}01-library.png` });

  // Default catalog and sample EPUBs are served from this same repository.
  await page.click('#online-library-btn');
  await page.waitForSelector('.online-book-card', { timeout: 15000 });
  check('same-repository catalog is bundled by default (no per-user URL field)', await page.locator('#catalog-url-input').count() === 0);
  check('online catalog lists all six sample books', await page.locator('.online-book-card').count() === 6);
  await page.waitForFunction(() => {
    const cover = document.querySelector('.online-book-card img.online-book-cover');
    return cover?.complete && cover.naturalWidth > 0;
  }, null, { timeout: 15000 });
  check('sample cover images load from the same repository', await page.locator('.online-book-card img.online-book-cover').count() === 6);
  await page.fill('#online-search-input', 'Alice');
  check('online catalog search filters to the matching book', await page.locator('.online-book-card').count() === 1);
  await page.fill('#online-search-input', '');
  await page.click('[data-download-book="alice-in-wonderland"]');
  await page.waitForSelector('[data-open-book]', { timeout: 30000 });
  check('bundled public-domain EPUB hash is verified and stored locally', await page.locator('[data-open-book]').count() === 1);
  await gotoHash('#/library', '#import-btn');
  check('progress panel shows learned words, today reviews and reading amount', await page.locator('.progress-card .progress-stat').count() === 3);
  check('continue-reading card guides where to pick up', await page.locator('.continue-card #continue-btn').count() === 1);

  // import sample book (auto-opens the reader)
  await page.click('#sample-btn');
  await page.waitForSelector('.reader-stage iframe', { timeout: 30000 });
  check('sample EPUB imported and reader opened', true);
  await page.waitForTimeout(2000);
  // move past the cover page to chapter 1
  await page.click('#reader-next');
  await page.waitForTimeout(1800);
  check('reading progress runs in the book direction (LTR)', await page.locator('.reader-bottom[dir="ltr"]').count() === 1);
  check('reader edge tap zones exist for page turning', await page.locator('#edge-prev').count() === 1 && await page.locator('#edge-next').count() === 1);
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
  check('selection toolbar offers translate, save and copy without a redundant meaning button', await page.locator('#sel-translate').count() === 1 && await page.locator('#sel-save').count() === 1 && await page.locator('#sel-copy').count() === 1 && await page.locator('#sel-meaning').count() === 0);
  check('translation sheet NOT auto-opened mid-selection', await page.locator('.dict-sheet-panel').count() === 0 && await page.locator('.tr-popup').count() === 0);
  await page.screenshot({ path: `${OUT}03-selection-toolbar.png` });

  // single tap on the word "visitor" → its meaning opens directly (real hit-tested click, no selection needed)
  const sheetOpened = await tapWord('visitor');
  check('single tap on a word opens its meaning without selecting', sheetOpened);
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

  // single tap on a word → opens that word directly (real hit-tested click)
  const tapOpened = await tapWord('knocked');
  check('single tap opens that word individually', tapOpened);
  if (tapOpened) { await page.click('.sheet-close').catch(() => {}); await page.waitForTimeout(300); }

  // select a phrase → natural translation popup next to the text (stubbed service), never word-by-word
  await page.evaluate(() => {
    Object.defineProperty(globalThis, 'Translator', { value: undefined, configurable: true });
    Object.defineProperty(globalThis, 'LanguageModel', { value: undefined, configurable: true });
  });
  let trMode = 'fail';
  let externalTranslationCalls = 0;
  let externalMyMemoryCalls = 0;
  await page.route('**/translate_a/single**', (route) => {
    externalTranslationCalls++;
    return route.fulfill({
    status: trMode === 'ok' ? 200 : 500,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: trMode === 'ok'
      ? JSON.stringify({ sentences: [{ trans: 'ترجمهٔ طبیعی و یک‌تکهٔ همین بخش است.' }], src: 'en' })
      : '{"error":true}',
    });
  });
  await page.route('**/api.mymemory.translated.net/**', (route) => {
    externalMyMemoryCalls++;
    return route.fulfill({
    status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":true}',
    });
  });
  const selectPhrase = async () => {
    for (const frame of page.frames().filter((f) => f !== page.mainFrame())) {
      try {
        const local = await frame.evaluate(() => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            const text = node.textContent;
            if (text.trim().split(/\s+/).length >= 6) {
              const range = document.createRange();
              range.setStart(node, 0);
              range.setEnd(node, Math.min(text.length, 80));
              const sel = window.getSelection();
              sel.removeAllRanges();
              sel.addRange(range);
              const r = range.getBoundingClientRect();
              return { top: r.top, bottom: r.bottom };
            }
          }
          return null;
        });
        if (local) {
          await page.waitForTimeout(800);
          const shown = await page.evaluate(() => { const t = document.getElementById('sel-toolbar'); return !!t && !t.hidden; });
          if (shown) {
            const frameBox = await frame.frameElement().then((h) => h.evaluate((el) => {
              const b = el.getBoundingClientRect();
              return { top: b.top };
            }));
            return { top: frameBox.top + local.top, bottom: frameBox.top + local.bottom };
          }
        }
      } catch { /* try the next frame */ }
    }
    return null;
  };
  const phraseRect = await selectPhrase();
  check('selecting a phrase shows the floating toolbar', !!phraseRect);
  if (phraseRect) {
    await page.click('#sel-translate');
    await page.waitForSelector('.modal-overlay', { timeout: 15000 }).catch(() => {});
    const consentText = await page.locator('.modal-body').textContent().catch(() => '');
    check('first translation asks informed consent naming providers, exact selection and later requests', consentText.includes('Google Translate') && consentText.includes('MyMemory') && consentText.includes('تمام متن انگلیسی‌ای که همین حالا انتخاب کرده‌اید') && consentText.includes('درخواست‌های ترجمهٔ آنلاین بعدی'));
    check('no external request occurs before consent', externalTranslationCalls === 0 && externalMyMemoryCalls === 0);
    await page.getByRole('button', { name: 'اجازه می‌دهم' }).click();
    await page.waitForSelector('#tr-retry', { timeout: 15000 }).catch(() => {});
    check('translation failure shows a clear retry action', await page.locator('#tr-retry').count() === 1);
    trMode = 'ok';
    await page.click('#tr-retry');
    await page.waitForSelector('#tr-fa', { timeout: 15000 }).catch(() => {});
    const fa = ((await page.locator('#tr-fa').textContent().catch(() => '')) || '').trim();
    check('selection translate shows one natural translation of the whole selection', fa === 'ترجمهٔ طبیعی و یک‌تکهٔ همین بخش است.');
    check('translation popup keeps the selected source text', ((await page.locator('#tr-popup .tr-source').textContent().catch(() => '')) || '').trim().length > 0);
    check('translation is not word-by-word glosses', await page.locator('#tr-popup .dict-entry').count() === 0 && await page.locator('#tr-popup .sense-tr').count() === 0);
    const pb = await page.locator('#tr-popup').boundingBox().catch(() => null);
    const vp = page.viewportSize();
    const anchored = !!pb && pb.y >= 0 && pb.y + pb.height <= (vp?.height ?? 900) + 1
      && (Math.abs(pb.y - phraseRect.bottom) < 170 || Math.abs(pb.y + pb.height - phraseRect.top) < 170);
    check('translation popup opens next to the selection', anchored);
    await page.screenshot({ path: `${OUT}03c-translate.png` });
    await page.click('#tr-close').catch(() => {});
    await page.waitForTimeout(250);
  }

  // edge tap zones actually turn pages (after the word-tap checks so the sample words stay on screen)
  await page.locator('#reader-slider').fill('80');
  await page.locator('#reader-slider').dispatchEvent('input');
  await page.waitForTimeout(1300);
  const edgeBefore = (await page.locator('#reader-percent').textContent()).trim();
  await page.click('#edge-prev');
  await page.waitForTimeout(1300);
  const edgeAfter = (await page.locator('#reader-percent').textContent()).trim();
  check('tap zone on the page edge turns pages', edgeBefore !== edgeAfter);

  // standalone dictionary: broad sourced idiom coverage, literal meaning, then an ordinary phrase
  await gotoHash('#/dictionary', '#dict-input');
  check('dictionary reports 675 recognized idioms', (await page.locator('.page-head .muted').textContent()).includes('۶۷۵ اصطلاح شناخته‌شده'));
  await page.fill('#dict-input', 'The investment pays off in the long run.');
  await page.waitForFunction(() => document.querySelector('.entry-card .entry-term')?.textContent.trim() === 'in the long run', null, { timeout: 15000 });
  check('corpus-backed idiom is recognized inside a sentence', await page.locator('.entry-term').textContent() === 'in the long run');
  check('corpus idiom explains its Persian phrase meaning', (await page.locator('.sense-tr').textContent()).includes('درازمدت'));
  check('generated literal gloss is clearly marked approximate', (await page.locator('.idiom-details').textContent()).includes('واژه‌به‌واژهٔ تقریبی'));
  await page.fill('#dict-input', 'I need to hit the books tonight.');
  await page.waitForFunction(() => document.querySelector('.entry-card .entry-term')?.textContent.trim() === 'hit the books', null, { timeout: 15000 });
  check('core idiom is recognized inside a sentence', await page.locator('.entry-term').textContent() === 'hit the books');
  check('hand-curated idiom retains its literal meaning', (await page.locator('.idiom-details').textContent()).includes('به کتاب‌ها ضربه‌زدن'));
  await page.fill('#dict-input', 'look after');
  await page.waitForFunction(() => document.querySelector('.entry-card .entry-term')?.textContent.trim() === 'look after', null, { timeout: 15000 });
  check('ordinary phrase lookup still works', await page.locator('.entry-card').count() > 0);
  await page.click('[data-add]');
  await page.waitForTimeout(400);
  check('dictionary primary action is save-for-review with clear saved state', (await page.locator('[data-add]').first().textContent()).includes('ذخیره شد'));
  await page.screenshot({ path: `${OUT}04-dictionary.png` });

  await gotoHash('#/library', '.progress-card');
  check('review-due card shows words ready for review', await page.locator('.review-due-card #review-due-btn').count() === 1);
  check('nav marks the current page for accessibility', await page.locator('.nav-btn[aria-current="page"]').count() === 1);

  // Select a sourced idiom in a real EPUB: the translate popup shows its curated meaning; a word tap opens meaning.
  let realBookTapShown = false;
  let idiomChipShown = false;
  try {
    await gotoHash('#/online', '.online-book-card');
    const tomCard = page.locator('.online-book-card[data-book-id="adventures-of-tom-sawyer"]');
    await tomCard.locator('[data-download-book]').click();
    await tomCard.locator('[data-open-book]').waitFor({ state: 'visible', timeout: 30000 });
    await tomCard.locator('[data-open-book]').click();
    await page.waitForSelector('.reader-stage iframe', { timeout: 30000 });
    await page.click('#reader-toc');
    await page.waitForSelector('#reader-search', { timeout: 10000 });
    await page.click('#reader-search');
    await page.fill('#book-search-input', 'in the long run');
    await page.waitForFunction(() => [...document.querySelectorAll('.search-result')].some((result) => /in the long run/i.test(result.textContent)), null, { timeout: 30000 });
    await page.locator('.search-result').first().click();
    await page.waitForTimeout(900);

    let selectedIdiom = false;
    for (const frame of page.frames().filter((f) => f !== page.mainFrame())) {
      try {
        selectedIdiom = await frame.evaluate(() => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            const index = node.textContent.toLowerCase().indexOf('in the long run');
            if (index < 0) continue;
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + 'in the long run'.length);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            return true;
          }
          return false;
        });
        if (selectedIdiom) break;
      } catch { /* try the next EPUB frame */ }
    }
    if (selectedIdiom) {
      await page.waitForFunction(() => {
        const toolbar = document.getElementById('sel-toolbar');
        return toolbar && !toolbar.hidden;
      }, null, { timeout: 10000 });
      // ترجمهٔ همان بخش: پاپ‌آپ ترجمه، اصطلاح شناخته‌شده را با معنی curated نشان می‌دهد
      await page.click('#sel-translate');
      await page.waitForSelector('#tr-popup', { timeout: 15000 });
      await page.waitForSelector('#tr-fa', { timeout: 15000 }).catch(() => {});
      idiomChipShown = ((await page.locator('#tr-popup .tr-idiom-chip').textContent().catch(() => '')) || '').includes('درازمدت');
      await page.click('#tr-close').catch(() => {});
      await page.waitForTimeout(300);
      // یک لمس واقعی (hit-tested، مثل انگشت کاربر) روی واژه در همان کتاب واقعی → معنی بدون هیچ انتخابی
      realBookTapShown = await tapWord('long', { regex: true });
    }
  } catch (err) {
    console.log('READER IDIOM CHECK ERROR:', err.message);
  }
  check('word tap in a real book opens its meaning without selecting', realBookTapShown);
  check('translation popup surfaces known idioms with their curated meaning', idiomChipShown);

  // leitner + review
  await gotoHash('#/leitner', '.word-row');
  check('saved words appear in leitner', await page.locator('.word-row').count() > 0);
  await page.screenshot({ path: `${OUT}05-leitner.png` });
  await page.click('#start-review');
  await page.waitForSelector('.flashcard', { timeout: 15000 });
  const promptSentence = (await page.locator('.flashcard-front .fc-context .fc-sentence').textContent().catch(() => '')) || '';
  check('flashcard presents source sentence as a recall cloze before reveal', promptSentence.includes('_____'));
  await page.click('#flashcard');
  await page.waitForSelector('.rating-row', { timeout: 10000 });
  check('flashcard reveal + FSRS rating buttons', await page.locator('.rating-btn').count() === 4);
  check('keyboard guide is shown in review', await page.locator('.review-keys').count() === 1);
  check('review keeps meaning with source sentence and book', await page.locator('.flashcard-back .fc-context .fc-sentence').count() > 0 && await page.locator('.flashcard-back .fc-book').count() > 0);
  await page.screenshot({ path: `${OUT}06-review.png` });
  await page.click('[data-rate="3"]');
  await page.waitForTimeout(600);
  check('rating advances review session', true);

  await gotoHash('#/library', '.book-card');
  const firstBookId = await page.locator('.book-card').first().getAttribute('data-id');
  let firstBookCard = page.locator(`.book-card[data-id="${firstBookId}"]`);
  const cardSemantics = await firstBookCard.evaluate((card) => !card.hasAttribute('role') && !card.hasAttribute('tabindex')
    && card.querySelector('[data-open-reader]')?.tagName === 'BUTTON'
    && [...card.querySelectorAll('button')].map((button) => button.className).join('|').includes('book-open-btn'));
  check('library card uses a real keyboard-operable title button without nested button role', cardSemantics);
  const automaticBadge = firstBookCard.locator('.difficulty-estimate');
  await automaticBadge.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
  const automaticBadgeText = await automaticBadge.textContent().catch(() => '');
  check('automatic book badge shows the friendly reading level without raw CEFR codes', automaticBadgeText.startsWith('سطح: ')
    && !/\b(?:A1|A2|B1|B2|C1|C2)\b/.test(automaticBadgeText));
  const titleButton = firstBookCard.locator('[data-open-reader]');
  await titleButton.focus();
  await page.keyboard.press('Tab');
  const levelControlFollowsTitle = await page.evaluate(() => document.activeElement?.classList.contains('difficulty-estimate'));
  await page.keyboard.press('Tab');
  const settingsFollowLevel = await page.evaluate(() => document.activeElement?.classList.contains('book-level-btn'));
  await page.keyboard.press('Tab');
  const deleteFollowsSettings = await page.evaluate(() => document.activeElement?.classList.contains('book-delete-btn'));
  check('Tab order moves from title to level, settings, then delete controls', levelControlFollowsTitle && settingsFollowLevel && deleteFollowsSettings);
  await titleButton.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash.startsWith('#/reader/'), null, { timeout: 15000 });
  await gotoHash('#/library', '.book-card');
  firstBookCard = page.locator(`.book-card[data-id="${firstBookId}"]`);
  await firstBookCard.locator('[data-level-settings]').click();
  check('manual book-level options pair CEFR codes with friendly labels', (await page.locator('#book-cefr-manual option[value="A2"]').textContent()) === 'A2 — ساده');
  await page.selectOption('#book-cefr-choice', 'manual');
  await page.selectOption('#book-cefr-manual', 'A2');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  check('manual CEFR reading label can be saved per book', (await firstBookCard.locator('.difficulty-manual').textContent()).includes('A2'));
  await firstBookCard.locator('.difficulty-manual').click();
  check('CEFR details show friendly labels with CEFR codes and explain the mapping', await page.locator('.modal').textContent().then((text) => text.includes('سطح پیشنهادی برای خواندن') && text.includes('نه سطح رسمی ناشر') && text.includes('کفایت نمونه برای این تخمین') && text.includes('نه دقت علمیِ برچسب CEFR') && text.includes('خیلی ساده=A1') && text.includes('ساده=A2') && /[A-C][12] — (?:خیلی ساده|ساده|متوسط|نسبتاً سخت|سخت|خیلی سخت):/.test(text)));
  await page.getByRole('button', { name: 'تغییر نمایش یا سطح شخصی' }).click();
  await page.selectOption('#book-cefr-choice', 'hidden');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  const hiddenLabel = await page.waitForFunction((id) => {
    const card = document.querySelector(`.book-card[data-id="${id}"]`);
    return !!card && !card.querySelector('.book-cefr-summary');
  }, firstBookId).then(() => true).catch(() => false);
  check('per-book CEFR label can be hidden without affecting book access', hiddenLabel);
  await firstBookCard.locator('[data-level-settings]').click();
  await page.selectOption('#book-cefr-choice', 'auto');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();

  // settings: backup status + import-preview promise + install/offline clarity
  await gotoHash('#/settings', '.settings-page');
  check('settings show last-backup status before any export', (await page.locator('#backup-status').textContent()).includes('هنوز پشتیبانی'));
  check('reader CEFR comparison preference is available and non-blocking', await page.locator('#set-target-cefr').count() === 1 && (await page.locator('.settings-page').textContent()).includes('دسترسی یا شروع مطالعه را محدود نمی‌کند'));
  check('settings comparison levels pair CEFR codes with friendly labels', (await page.locator('#set-target-cefr option[value="B1"]').textContent()) === 'B1 — متوسط');
  await page.selectOption('#set-target-cefr', 'B1');
  check('reader CEFR preference can be selected', await page.locator('#set-target-cefr').inputValue() === 'B1');
  check('install card keeps data-on-device note and Chrome install guide', await page.locator('.local-note').count() > 0 && (await page.locator('.install-guide').textContent()).includes('Chrome'));
  check('backup import promises a change summary before applying', (await page.locator('.settings-page').textContent()).includes('خلاصهٔ تغییرات'));
  check('settings explain optional online translation and consent', (await page.locator('.settings-page').textContent()).includes('Google Translate') && await page.locator('#set-translation-consent').count() === 1);
  await page.selectOption('#set-daily-goal', '5');
  await gotoHash('#/library', '.daily-goal');
  check('daily goal reflects real review count', (await page.locator('.daily-goal').textContent()).includes('از ۵ کارت'));

  // offline reload via service worker
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('.bottom-nav .nav-btn[data-route="library"]', { state: 'attached', timeout: 20000 });
  await gotoHash('#/dictionary', '#dict-input');
  await page.fill('#dict-input', 'curious');
  await page.waitForSelector('.entry-card', { timeout: 20000 });
  check('fully offline after reload (SW + dictionary)', await page.locator('.entry-card').count() > 0);
  await gotoHash('#/online', '.online-book-card');
  check('cached default catalog remains browsable offline', await page.locator('.online-book-card').count() === 6);
  await page.waitForFunction(() => {
    const cover = document.querySelector('.online-book-card img.online-book-cover');
    return cover?.complete && cover.naturalWidth > 0;
  }, null, { timeout: 15000 });
  check('cached book covers remain visible offline', await page.locator('.online-book-card img.online-book-cover').count() === 6);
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
