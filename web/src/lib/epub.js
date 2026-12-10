import JSZip from 'jszip';

function localName(el) {
  return el.localName || el.nodeName.split(':').pop();
}

function firstByLocal(root, name) {
  const all = root.getElementsByTagName('*');
  for (const el of all) if (localName(el) === name) return el;
  return null;
}

function allByLocal(root, name) {
  const out = [];
  const all = root.getElementsByTagName('*');
  for (const el of all) if (localName(el) === name) out.push(el);
  return out;
}

function joinPath(base, href) {
  const decoded = decodeURIComponent(href);
  const stack = base ? base.split('/') : [];
  for (const part of decoded.split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

function mimeFromHref(href) {
  const ext = href.split('.').pop().toLowerCase();
  return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[ext] || 'image/jpeg';
}

// محدودیت‌ها برای جلوگیری از پر شدن حافظه با فایل‌های دستکاری‌شده (zip bomb)
export const EPUB_LIMITS = {
  maxFileBytes: 200 * 1024 * 1024, // حجم فشردهٔ فایل
  maxTotalUncompressedBytes: 1024 * 1024 * 1024, // مجموع حجم بازشده
  maxEntries: 20000,
  maxXmlBytes: 4 * 1024 * 1024, // container.xml و OPF
  maxCoverBytes: 15 * 1024 * 1024,
};

function entrySize(entry) {
  // JSZip حجم بازشده را از سرآیند zip می‌خواند
  const size = entry?._data?.uncompressedSize;
  return Number.isFinite(size) ? size : null;
}

async function readLimited(entry, type, maxBytes, label) {
  const declared = entrySize(entry);
  if (declared != null && declared > maxBytes) throw new Error(`فایل EPUB معتبر نیست (${label} بیش از حد بزرگ است).`);
  const data = await entry.async(type);
  const actual = typeof data === 'string' ? data.length : data.byteLength;
  if (actual > maxBytes) throw new Error(`فایل EPUB معتبر نیست (${label} بیش از حد بزرگ است).`);
  return data;
}

export async function parseEpub(file) {
  if (Number.isFinite(file?.size) && file.size > EPUB_LIMITS.maxFileBytes) {
    throw new Error('حجم فایل EPUB بیش از حد مجاز (۲۰۰ مگابایت) است.');
  }
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('فایل EPUB معتبر نیست (ساختار zip خوانده نشد).');
  }
  const entries = Object.values(zip.files);
  if (entries.length > EPUB_LIMITS.maxEntries) throw new Error('فایل EPUB معتبر نیست (تعداد فایل‌های داخلی بیش از حد است).');
  const totalSize = entries.reduce((sum, e) => sum + (entrySize(e) || 0), 0);
  if (totalSize > EPUB_LIMITS.maxTotalUncompressedBytes) throw new Error('فایل EPUB معتبر نیست (حجم بازشده بیش از حد است).');
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('فایل EPUB معتبر نیست (container.xml یافت نشد).');
  const containerDoc = new DOMParser().parseFromString(await readLimited(containerFile, 'text', EPUB_LIMITS.maxXmlBytes, 'container.xml'), 'application/xml');
  const rootfile = firstByLocal(containerDoc, 'rootfile');
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) throw new Error('فایل EPUB معتبر نیست (مسیر OPF یافت نشد).');
  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error('فایل EPUB معتبر نیست (فایل OPF یافت نشد).');
  const opf = new DOMParser().parseFromString(await readLimited(opfFile, 'text', EPUB_LIMITS.maxXmlBytes, 'فایل OPF'), 'application/xml');

  const title = firstByLocal(opf, 'title')?.textContent?.trim() || file.name.replace(/\.epub$/i, '');
  const creator = firstByLocal(opf, 'creator')?.textContent?.trim() || '';
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

  const items = allByLocal(opf, 'item');
  let coverHref = null;
  const metaCover = allByLocal(opf, 'meta').find((m) => m.getAttribute('name') === 'cover');
  if (metaCover) {
    const id = metaCover.getAttribute('content');
    const item = items.find((it) => it.getAttribute('id') === id);
    if (item) coverHref = item.getAttribute('href');
  }
  if (!coverHref) {
    const item = items.find((it) => (it.getAttribute('properties') || '').split(/\s+/).includes('cover-image'));
    if (item) coverHref = item.getAttribute('href');
  }
  if (!coverHref) {
    const item = items.find((it) => /cover/i.test(it.getAttribute('id') || '') && /image/.test(it.getAttribute('media-type') || ''));
    if (item) coverHref = item.getAttribute('href');
  }

  let coverBlob = null;
  if (coverHref) {
    const path = joinPath(opfDir, coverHref);
    const coverFile = zip.file(path) || zip.file(coverHref);
    if (coverFile) {
      // جلد خیلی بزرگ رد نمی‌شود؛ فقط بدون جلد وارد می‌شود
      const declared = entrySize(coverFile);
      if (declared == null || declared <= EPUB_LIMITS.maxCoverBytes) {
        const data = await coverFile.async('uint8array');
        if (data.byteLength <= EPUB_LIMITS.maxCoverBytes) coverBlob = new Blob([data], { type: mimeFromHref(coverHref) });
      }
    }
  }

  return { title, author: creator, coverBlob };
}

export async function importEpubFile(file, addBook, metadata = {}) {
  if (!/\.epub$/i.test(file.name) && file.type !== 'application/epub+zip') {
    throw new Error('فقط فایل‌های EPUB پشتیبانی می‌شوند.');
  }
  const { title, author, coverBlob } = await parseEpub(file);
  const now = Date.now();
  const id = await addBook(
    {
      title,
      author,
      fileName: file.name,
      fileSize: file.size,
      addedAt: now,
      lastReadAt: 0,
      lastCfi: '',
      progress: 0,
      locations: '',
      difficultyStatus: 'pending',
      difficultyEstimate: null,
      cefrEstimateStatus: 'pending',
      cefrAnalysisVersion: null,
      readingLevelEstimate: null,
      ...metadata,
    },
    file,
    coverBlob,
  );
  return id;
}
