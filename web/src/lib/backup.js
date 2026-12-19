import { listWords, listBooks, listWordFolders, listWordFolderMemberships, importWordFolders, ensureGeneralWordFolder, importWords, loadSettings, setSetting, updateBook } from './db.js';
import { normalizeTerm } from './text.js';
import { State } from './fsrs.js';
import { mergeContexts } from './wordMerge.js';

export async function exportBackup() {
  const words = await listWords();
  const books = await listBooks();
  const settings = await loadSettings();
  const folders = await listWordFolders();
  const memberships = await listWordFolderMemberships();
  const foldersByWord = new Map();
  for (const membership of memberships) {
    const ids = foldersByWord.get(Number(membership.wordId)) || [];
    ids.push(membership.folderId);
    foldersByWord.set(Number(membership.wordId), ids);
  }
  const titles = new Map(books.map((b) => [b.id, b.title]));
  const fileNames = new Map(books.map((b) => [b.id, b.fileName || '']));
  const data = {
    app: 'langland',
    version: 3,
    preferences: {
      dailyReviewGoal: settings.dailyReviewGoal,
      targetCefrLevel: settings.targetCefrLevel || 'unset',
      bookLevelPreferences: books.filter((book) => ['manual', 'hidden'].includes(book.cefrLevelChoice)).map((book) => ({
        title: book.title || '',
        fileName: book.fileName || '',
        fileSize: Number(book.fileSize) || 0,
        choice: book.cefrLevelChoice,
        manualLevel: book.cefrLevelChoice === 'manual' ? book.manualCefrLevel || '' : '',
      })),
    },
    exportedAt: new Date().toISOString(),
    folders,
    words: words.map((w) => ({
      term: w.term,
      folderIds: foldersByWord.get(Number(w.id)) || [],
      meaning: w.meaning,
      definitionEn: w.definitionEn || '',
      sentence: w.sentence,
      bookTitle: w.bookTitle || (w.bookId ? titles.get(w.bookId) ?? null : null),
      chapter: w.chapter || null,
      contexts: Array.isArray(w.contexts) ? w.contexts.slice(-20).map((context) => ({
        bookTitle: context.bookTitle || null,
        bookFileName: context.bookFileName || fileNames.get(context.bookId) || null,
        chapter: context.chapter || null,
        sentence: context.sentence || '',
        cfi: context.cfi || null,
      })) : [],
      createdAt: w.createdAt,
      card: {
        state: w.state === State.New ? 1 : w.state,
        step: w.step ?? null,
        stability: w.stability ?? null,
        difficulty: w.difficulty ?? null,
        due: w.due,
        lastReview: w.lastReview ?? null,
        reps: w.reps ?? 0,
        lapses: w.lapses ?? 0,
      },
    })),
  };
  return JSON.stringify(data, null, 2);
}

const SUPPORTED_VERSION = 3;
const MAX_TEXT = 20000;
// بازهٔ معقول برای زمان‌ها (میلی‌ثانیه از ۱۹۷۰): ۲۰۰۰ تا ۲۲۰۰ میلادی
const MIN_TIME = Date.UTC(2000, 0, 1);
const MAX_TIME = Date.UTC(2200, 0, 1);

function finiteNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function timestamp(v) {
  let n = finiteNumber(v);
  if (n == null && typeof v === 'string') {
    const parsed = Date.parse(v);
    n = Number.isFinite(parsed) ? parsed : null;
  }
  if (n == null || n < MIN_TIME || n > MAX_TIME) return null;
  return Math.round(n);
}

function nonNegInt(v, fallback = 0) {
  const n = finiteNumber(v);
  return n != null && n >= 0 ? Math.floor(n) : fallback;
}

function text(v) {
  return typeof v === 'string' ? v.slice(0, MAX_TEXT) : '';
}

const CEFR_CODES = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
function validatedBookLevelPreferences(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-500).filter((item) => item && typeof item === 'object'
    && ['manual', 'hidden'].includes(item.choice)
    && typeof item.title === 'string' && item.title.trim()
    && typeof item.fileName === 'string'
    && (item.choice !== 'manual' || CEFR_CODES.has(item.manualLevel)))
    .map((item) => ({
      title: item.title.slice(0, 1000),
      fileName: item.fileName.slice(0, 1000),
      fileSize: Number.isFinite(Number(item.fileSize)) && Number(item.fileSize) >= 0 ? Number(item.fileSize) : 0,
      choice: item.choice,
      manualLevel: item.choice === 'manual' ? item.manualLevel : '',
    }));
}

// خلاصهٔ تغییراتِ بازیابی پیش از اعمال — خالص و بدون دسترسی به دیتابیس.
// خروجی: { ok:false, error } یا { ok:true, total, addCount, skipCount, withMeaning, withSentence, withBook, sampleTerms, exportedAt }
export function previewImportData(jsonStr, { words: existingWords = [], books: existingBooks = [] } = {}) {
  let data;
  try {
    data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
  } catch {
    return { ok: false, error: 'فایل JSON معتبر نیست.' };
  }
  if (!data || data.app !== 'langland') {
    return { ok: false, error: 'فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).' };
  }
  if (!Array.isArray(data.words)) return { ok: false, error: 'فایل پشتیبان معتبر نیست.' };

  const existingKeys = new Set(existingWords.map((w) => w.lookupKey ?? normalizeTerm(w.term)));
  let addCount = 0;
  let skipCount = 0;
  let withMeaning = 0;
  let withSentence = 0;
  let withBook = 0;
  const sampleTerms = [];
  for (const item of data.words) {
    if (!item || typeof item !== 'object') continue;
    const term = String(item.term ?? '').trim();
    if (!term) continue;
    const key = normalizeTerm(term);
    if (existingKeys.has(key)) { skipCount++; continue; }
    existingKeys.add(key);
    addCount++;
    if (String(item.meaning ?? '').trim()) withMeaning++;
    if (String(item.sentence ?? '').trim()) withSentence++;
    if (item.bookTitle) withBook++;
    if (sampleTerms.length < 5) sampleTerms.push(term);
  }
  const rawGoal = Number(data.preferences?.dailyReviewGoal);
  const dailyReviewGoal = [0, 5, 10, 20, 30].includes(rawGoal) ? rawGoal : null;
  const targetCefrLevel = ['unset', ...CEFR_CODES].includes(data.preferences?.targetCefrLevel) ? data.preferences.targetCefrLevel : null;
  const bookLevelPreferenceCount = validatedBookLevelPreferences(data.preferences?.bookLevelPreferences).length;
  return { ok: true, total: data.words.length, addCount, skipCount, withMeaning, withSentence, withBook, sampleTerms, dailyReviewGoal, targetCefrLevel, bookLevelPreferenceCount, exportedAt: data.exportedAt ?? null };
}

/**
 * فایل پشتیبان را پیش از هر نوشتنی کامل اعتبارسنجی و نرمال می‌کند.
 * خروجی: { records, rejected, reset }
 *  - rejected: ردیف‌هایی که واژهٔ معتبر نداشتند
 *  - reset: کارت‌هایی که داده‌های زمان‌بندی‌شان نامعتبر بود و به «جدید» برگشتند
 */
export function parseBackup(jsonStr, books = [], now = Date.now()) {
  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch {
    throw new Error('فایل JSON معتبر نیست.');
  }
  if (!data || typeof data !== 'object' || data.app !== 'langland') {
    throw new Error('فایل پشتیبان معتبر نیست (مربوط به زبان‌لند نیست).');
  }
  const version = data.version == null ? 1 : Number(data.version);
  if (!Number.isInteger(version) || version < 1) throw new Error('نسخهٔ فایل پشتیبان معتبر نیست.');
  if (version > SUPPORTED_VERSION) throw new Error('این فایل پشتیبان با نسخهٔ جدیدتری از برنامه ساخته شده است.');
  if (!Array.isArray(data.words)) throw new Error('فایل پشتیبان معتبر نیست.');

  const records = [];
  let rejected = 0;
  let reset = 0;
  for (const item of data.words) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) { rejected++; continue; }
    const term = typeof item.term === 'string' ? item.term.trim().slice(0, 300) : '';
    const key = term ? normalizeTerm(term) : '';
    if (!key) { rejected++; continue; }

    let bookId = 0;
    if (typeof item.bookTitle === 'string' && item.bookTitle) {
      const book = books.find((b) => b.title === item.bookTitle);
      if (book) bookId = book.id;
    }

    const card = item.card && typeof item.card === 'object' ? item.card : {};
    const createdAt = timestamp(item.createdAt) ?? now;
    const lastReview = timestamp(card.lastReview);
    const rawState = finiteNumber(card.state);
    const stability = finiteNumber(card.stability);
    const difficulty = finiteNumber(card.difficulty);
    const due = timestamp(card.due);

    const base = {
      bookId,
      term,
      folderIds: Array.isArray(item.folderIds) ? [...new Set(item.folderIds.filter((id) => typeof id === 'string').slice(0, 100))] : [],
      preserveUnfiled: version >= 3 && Array.isArray(item.folderIds) && item.folderIds.length === 0,
      lookupKey: key,
      meaning: text(item.meaning),
      definitionEn: text(item.definitionEn),
      sentence: text(item.sentence),
      chapter: text(item.chapter),
      contexts: mergeContexts(Array.isArray(item.contexts) && item.contexts.length
        ? item.contexts.slice(-20).filter((context) => context && typeof context === 'object').map((context) => ({
          bookId: books.find((candidate) => context.bookFileName && candidate.fileName === context.bookFileName)?.id
            ?? books.find((candidate) => candidate.title === context.bookTitle)?.id ?? 0,
          bookTitle: text(context.bookTitle),
          bookFileName: text(context.bookFileName),
          chapter: text(context.chapter),
          sentence: text(context.sentence),
          cfi: typeof context.cfi === 'string' ? context.cfi.slice(0, MAX_TEXT) : null,
        }))
        : (item.sentence || item.bookTitle ? [{
          bookId, bookTitle: text(item.bookTitle), chapter: text(item.chapter), sentence: text(item.sentence),
          cfi: typeof item.cfi === 'string' ? item.cfi.slice(0, MAX_TEXT) : null,
        }] : [])),
      cfi: typeof item.cfi === 'string' ? item.cfi : null,
      createdAt,
      elapsedDays: 0,
      scheduledDays: 0,
    };

    const reviewed = lastReview != null;
    const validScheduling = reviewed
      && [State.Learning, State.Review, State.Relearning].includes(rawState)
      && stability != null && stability > 0
      && difficulty != null && difficulty >= 1 && difficulty <= 10
      && due != null;

    if (validScheduling) {
      records.push({
        ...base,
        state: rawState,
        step: nonNegInt(card.step, 0),
        stability,
        difficulty,
        due,
        lastReview,
        reps: nonNegInt(card.reps, 0),
        lapses: nonNegInt(card.lapses, 0),
      });
    } else {
      // کارت مرورنشده، یا داده‌های زمان‌بندی نامعتبر → کارت جدید (واژه حفظ می‌شود)
      if (reviewed) reset++;
      records.push({
        ...base,
        state: State.New,
        step: 0,
        stability: null,
        difficulty: null,
        due: reviewed ? now : (due ?? createdAt),
        lastReview: null,
        reps: 0,
        lapses: 0,
      });
    }
  }
  const rawGoal = Number(data.preferences?.dailyReviewGoal);
  const preferences = {
    dailyReviewGoal: [0, 5, 10, 20, 30].includes(rawGoal) ? rawGoal : null,
    targetCefrLevel: ['unset', ...CEFR_CODES].includes(data.preferences?.targetCefrLevel) ? data.preferences.targetCefrLevel : null,
    bookLevelPreferences: validatedBookLevelPreferences(data.preferences?.bookLevelPreferences),
  };
  return { records, rejected, reset, preferences, folders: Array.isArray(data.folders) ? data.folders.slice(0, 1000) : [], version };
}

/**
 * بازیابی پشتیبان: ابتدا کل فایل اعتبارسنجی می‌شود، سپس همه در یک تراکنش نوشته می‌شوند.
 * خروجی: { added, merged, skipped, rejected, reset }
 */
export async function importBackup(jsonStr) {
  const books = await listBooks();
  const { records, rejected, reset, preferences, folders, version } = parseBackup(jsonStr, books);
  const aliases = await importWordFolders(folders);
  await ensureGeneralWordFolder();
  for (const record of records) {
    record.folderIds = record.folderIds.map((id) => aliases.get(id) || id).filter(Boolean);
    if (!record.folderIds.length && version < 3) record.folderIds = ['system:general'];
  }
  const result = await importWords(records);
  // رضایت ترجمه به‌صورت محلی و آگاهانه مدیریت می‌شود و از فایل دیگری منتقل نمی‌شود.
  if (preferences.dailyReviewGoal != null) await setSetting('dailyReviewGoal', preferences.dailyReviewGoal);
  if (preferences.targetCefrLevel != null) await setSetting('targetCefrLevel', preferences.targetCefrLevel);
  for (const preference of preferences.bookLevelPreferences) {
    const sameFile = preference.fileName ? books.filter((book) => book.title === preference.title
      && book.fileName === preference.fileName && (!preference.fileSize || Number(book.fileSize) === preference.fileSize)) : [];
    const byTitle = sameFile.length ? sameFile : books.filter((book) => book.title === preference.title
      && (!preference.fileSize || Number(book.fileSize) === preference.fileSize));
    if (byTitle.length === 1) {
      await updateBook(byTitle[0].id, { cefrLevelChoice: preference.choice, manualCefrLevel: preference.manualLevel });
    }
  }
  return { ...result, rejected, reset };
}

export function downloadJson(filename, jsonStr) {
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
