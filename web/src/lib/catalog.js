import { parseEpub } from './epub.js';
import { addBook } from './db.js';

export const CATALOG_PROTOCOL = 'langland-catalog';
export const BOOK_PROTOCOL = 'langland-book';
export const PROTOCOL_VERSION = 1;
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 256 * 1024;
export const MAX_EPUB_BYTES = 100 * 1024 * 1024;

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;
const CEFR_CODES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const BUILD_CATALOG_URL = String(import.meta.env?.VITE_LANG_LAND_CATALOG_URL || '').trim();

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requiredText(value, field, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`مقدار «${field}» در فهرست کتابخانه معتبر نیست.`);
  }
  return value.trim();
}

function optionalText(value, field, max = 3000) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || value.length > max) {
    throw new Error(`مقدار «${field}» در فهرست کتابخانه معتبر نیست.`);
  }
  return value.trim();
}

function validateId(value, field = 'id') {
  if (typeof value !== 'string' || !ID_RE.test(value) || value.length > 100) {
    throw new Error(`شناسهٔ «${field}» معتبر نیست.`);
  }
  return value;
}

function validateStringList(value, field, { required = false, maxItems = 30, maxLength = 120 } = {}) {
  if (value == null && !required) return [];
  if (!Array.isArray(value) || value.length > maxItems || (required && value.length === 0)) {
    throw new Error(`فهرست «${field}» معتبر نیست.`);
  }
  return value.map((item) => requiredText(item, field, maxLength));
}

function validateHttpsUrl(value, field) {
  let url;
  try { url = new URL(requiredText(value, field, 2048)); } catch {
    throw new Error(`نشانی «${field}» باید یک URL معتبر HTTPS باشد.`);
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`نشانی «${field}» باید یک URL معتبر HTTPS باشد.`);
  }
  return url.href;
}

export function validateCatalogUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch {
    throw new Error('نشانی مخزن باید یک URL معتبر و کامل باشد.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('نشانی مخزن باید HTTP(S) باشد و نام کاربری، گذرواژه، query یا fragment نداشته باشد.');
  }
  return url.href;
}

function decodePathSegment(segment) {
  try { return decodeURIComponent(segment); } catch {
    throw new Error('مسیر فایل در فهرست مخزن معتبر نیست.');
  }
}

export function validateRelativePath(value, field = 'path') {
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || value !== value.trim()) {
    throw new Error(`مسیر «${field}» معتبر نیست.`);
  }
  if (value.startsWith('/') || value.startsWith('\\') || value.includes('\\') || value.includes('?') || value.includes('#')) {
    throw new Error(`مسیر «${field}» باید نسبی و بدون بخش‌های اضافه باشد.`);
  }
  const segments = value.split('/');
  if (segments.some((segment) => {
    if (!segment) return true;
    const decoded = decodePathSegment(segment);
    return decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(decoded);
  })) {
    throw new Error(`مسیر «${field}» باید نسبی و بدون پیمایش به بیرون از مخزن باشد.`);
  }
  return value;
}

export function resolveCatalogPath(baseUrl, relativePath) {
  const safePath = validateRelativePath(relativePath);
  const base = new URL(validateCatalogUrl(baseUrl));
  const resolved = new URL(safePath, base);
  if (resolved.origin !== base.origin || !resolved.pathname.startsWith(base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1))) {
    throw new Error('مسیر فایل از ریشهٔ مخزن خارج می‌شود.');
  }
  return resolved.href;
}

function validateLicense(value, field = 'license') {
  if (!isRecord(value)) throw new Error(`اطلاعات مجوز «${field}» الزامی است.`);
  return {
    id: requiredText(value.id, `${field}.id`, 100),
    name: requiredText(value.name, `${field}.name`, 200),
    url: validateHttpsUrl(value.url, `${field}.url`),
    attribution: requiredText(value.attribution, `${field}.attribution`, 1000),
  };
}

function validateBookSummary(value, index) {
  const field = `books[${index}]`;
  if (!isRecord(value)) throw new Error(`رکورد ${field} معتبر نیست.`);
  const book = {
    id: validateId(value.id, `${field}.id`),
    manifest: validateRelativePath(value.manifest, `${field}.manifest`),
    title: requiredText(value.title, `${field}.title`, 240),
    authors: validateStringList(value.authors, `${field}.authors`, { required: true, maxItems: 12, maxLength: 160 }),
    language: requiredText(value.language, `${field}.language`, 35),
    description: optionalText(value.description, `${field}.description`, 3000),
    size: Number(value.size),
    sourceUrl: validateHttpsUrl(value.sourceUrl, `${field}.sourceUrl`),
    tags: validateStringList(value.tags, `${field}.tags`, { maxItems: 20, maxLength: 60 }),
    license: validateLicense(value.license, `${field}.license`),
  };
  if (!Number.isSafeInteger(book.size) || book.size < 1 || book.size > MAX_EPUB_BYTES) {
    throw new Error(`اندازهٔ کتاب «${book.id}» در فهرست معتبر نیست.`);
  }
  if (value.cefrLevel != null && value.cefrLevel !== '') {
    const code = String(value.cefrLevel).toUpperCase();
    if (!CEFR_CODES.includes(code)) {
      throw new Error(`سطح «${field}.cefrLevel» باید یکی از A1 تا C2 باشد.`);
    }
    book.cefrLevel = code;
  }
  if (value.cover != null && value.cover !== '') book.cover = validateRelativePath(value.cover, `${field}.cover`);
  return book;
}

export function validateCatalog(value) {
  if (!isRecord(value) || value.protocol !== CATALOG_PROTOCOL || value.version !== PROTOCOL_VERSION) {
    throw new Error('قالب مخزن پشتیبانی نمی‌شود؛ انتظار می‌رفت langland-catalog نسخهٔ ۱ باشد.');
  }
  if (!Array.isArray(value.books) || value.books.length > 5000) {
    throw new Error('فهرست کتاب‌های مخزن معتبر نیست.');
  }
  const books = value.books.map(validateBookSummary);
  const ids = new Set();
  for (const book of books) {
    if (ids.has(book.id)) throw new Error(`شناسهٔ کتاب «${book.id}» بیش از یک بار ثبت شده است.`);
    ids.add(book.id);
  }
  return {
    protocol: CATALOG_PROTOCOL,
    version: PROTOCOL_VERSION,
    catalogId: validateId(value.catalogId, 'catalogId'),
    name: requiredText(value.name, 'name', 200),
    updatedAt: requiredText(value.updatedAt, 'updatedAt', 80),
    books,
  };
}

export function validateBookManifest(value, expectedId) {
  if (!isRecord(value) || value.protocol !== BOOK_PROTOCOL || value.version !== PROTOCOL_VERSION) {
    throw new Error('قالب مشخصات کتاب پشتیبانی نمی‌شود؛ انتظار می‌رفت langland-book نسخهٔ ۱ باشد.');
  }
  const id = validateId(value.id);
  if (expectedId && id !== expectedId) throw new Error('شناسهٔ مشخصات با شناسهٔ کتاب در فهرست مخزن یکسان نیست.');
  if (!isRecord(value.content) || value.content.format !== 'epub') {
    throw new Error('فایل کتاب باید در قالب EPUB ثبت شده باشد.');
  }
  const size = Number(value.content.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_EPUB_BYTES) {
    throw new Error(`اندازهٔ EPUB باید کمتر از ${Math.round(MAX_EPUB_BYTES / 1024 / 1024)} مگابایت باشد.`);
  }
  const sha256 = requiredText(value.content.sha256, 'content.sha256', 64).toLowerCase();
  if (!SHA256_RE.test(sha256)) throw new Error('مقدار SHA-256 فایل EPUB معتبر نیست.');
  const manifest = {
    protocol: BOOK_PROTOCOL,
    version: PROTOCOL_VERSION,
    id,
    title: requiredText(value.title, 'title', 240),
    authors: validateStringList(value.authors, 'authors', { required: true, maxItems: 12, maxLength: 160 }),
    language: requiredText(value.language, 'language', 35),
    description: optionalText(value.description, 'description', 3000),
    content: {
      format: 'epub',
      path: validateRelativePath(value.content.path, 'content.path'),
      size,
      sha256,
    },
    license: validateLicense(value.license),
    sourceUrl: validateHttpsUrl(value.sourceUrl, 'sourceUrl'),
  };
  if (value.cover != null) {
    if (!isRecord(value.cover)) throw new Error('اطلاعات جلد کتاب معتبر نیست.');
    manifest.cover = {
      path: validateRelativePath(value.cover.path, 'cover.path'),
    };
    if (value.cover.sha256 != null) {
      const coverHash = requiredText(value.cover.sha256, 'cover.sha256', 64).toLowerCase();
      if (!SHA256_RE.test(coverHash)) throw new Error('مقدار SHA-256 جلد معتبر نیست.');
      manifest.cover.sha256 = coverHash;
    }
  }
  return manifest;
}

// One build-time endpoint is shared by every installation of the app. It is not a secret;
// the catalog is public, but end users never need to enter or manage this URL themselves.
export function getCatalogUrl() {
  if (BUILD_CATALOG_URL) return BUILD_CATALOG_URL;
  const baseUri = globalThis.document?.baseURI || globalThis.location?.href;
  if (!baseUri) return '';
  return new URL('./catalog/v1/catalog.json', baseUri).href;
}

function ensureSameOriginResponse(response, requestedUrl) {
  if (response.url && new URL(response.url).origin !== new URL(requestedUrl).origin) {
    throw new Error('مخزن برای بارگذاری فایل به یک دامنهٔ دیگر هدایت شد؛ این مخزن پذیرفته نمی‌شود.');
  }
}

async function readBytesLimited(response, maxBytes, tooLargeMessage) {
  if (!response.body?.getReader) {
    const blob = await response.blob();
    if (blob.size > maxBytes) throw new Error(tooLargeMessage);
    return new Uint8Array(await blob.arrayBuffer());
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(tooLargeMessage);
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function fetchJson(url, maxBytes, signal) {
  const response = await fetch(url, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`خواندن مخزن ناموفق بود (HTTP ${response.status}).`);
  ensureSameOriginResponse(response, url);
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes) throw new Error('فایل مشخصات مخزن بیش از اندازه بزرگ است.');
  const bytes = await readBytesLimited(response, maxBytes, 'فایل مشخصات مخزن بیش از اندازه بزرگ است.');
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch {
    throw new Error('فایل JSON مخزن معتبر نیست.');
  }
}

export async function fetchCatalog(url, { signal } = {}) {
  const catalogUrl = validateCatalogUrl(url);
  const data = await fetchJson(catalogUrl, MAX_CATALOG_BYTES, signal);
  return { url: catalogUrl, catalog: validateCatalog(data) };
}

export async function fetchBookManifest(catalogUrl, book, { signal } = {}) {
  const manifestUrl = resolveCatalogPath(catalogUrl, book.manifest);
  const data = await fetchJson(manifestUrl, MAX_MANIFEST_BYTES, signal);
  return { manifestUrl, manifest: validateBookManifest(data, book.id) };
}

async function sha256Hex(blob) {
  if (!globalThis.crypto?.subtle) throw new Error('مرورگر امن برای بررسی سلامت فایل لازم است (HTTPS).');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function downloadCatalogEpub(catalogUrl, book, catalog, { signal } = {}) {
  const { manifestUrl, manifest } = await fetchBookManifest(catalogUrl, book, { signal });
  const summaryMatches = book.title === manifest.title
    && book.language === manifest.language
    && book.size === manifest.content.size
    && book.sourceUrl === manifest.sourceUrl
    && book.license.id === manifest.license.id
    && book.license.name === manifest.license.name
    && book.license.url === manifest.license.url
    && book.license.attribution === manifest.license.attribution
    && book.authors.join('\n') === manifest.authors.join('\n');
  if (!summaryMatches) throw new Error('خلاصهٔ کتاب در فهرست با manifest آن یکسان نیست.');
  const epubUrl = resolveCatalogPath(manifestUrl, manifest.content.path);
  const response = await fetch(epubUrl, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/epub+zip, application/zip, application/octet-stream' },
  });
  if (!response.ok) throw new Error(`دریافت کتاب ناموفق بود (HTTP ${response.status}).`);
  ensureSameOriginResponse(response, epubUrl);
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_EPUB_BYTES) throw new Error('حجم فایل کتاب از سقف مجاز بیشتر است.');
  const bytes = await readBytesLimited(response, MAX_EPUB_BYTES, 'حجم فایل کتاب از سقف مجاز بیشتر است.');
  const epub = new Blob([bytes], { type: 'application/epub+zip' });
  if (epub.size !== manifest.content.size) throw new Error('حجم EPUB با مشخصات ثبت‌شده در مخزن مطابقت ندارد.');
  const actualHash = await sha256Hex(epub);
  if (actualHash !== manifest.content.sha256) throw new Error('بررسی صحت فایل EPUB ناموفق بود؛ فایل با مخزن هم‌خوانی ندارد.');

  const file = new File([epub], `${manifest.id}.epub`, { type: 'application/epub+zip' });
  const epubMetadata = await parseEpub(file);
  const addedAt = Date.now();
  const localId = await addBook({
    title: manifest.title || epubMetadata.title,
    author: manifest.authors.join(', ') || epubMetadata.author,
    description: manifest.description,
    language: manifest.language,
    fileName: file.name,
    fileSize: file.size,
    addedAt,
    lastReadAt: 0,
    lastCfi: '',
    progress: 0,
    locations: '',
    difficultyStatus: 'pending',
    difficultyEstimate: null,
    onlineSource: {
      catalogId: catalog.catalogId,
      bookId: manifest.id,
      catalogName: catalog.name,
      manifestUrl,
      sha256: manifest.content.sha256,
      license: manifest.license,
    },
  }, file, epubMetadata.coverBlob);
  return localId;
}
