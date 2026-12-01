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

export async function parseEpub(file) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('فایل EPUB معتبر نیست (ساختار zip خوانده نشد).');
  }
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('فایل EPUB معتبر نیست (container.xml یافت نشد).');
  const containerDoc = new DOMParser().parseFromString(await containerFile.async('text'), 'application/xml');
  const rootfile = firstByLocal(containerDoc, 'rootfile');
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) throw new Error('فایل EPUB معتبر نیست (مسیر OPF یافت نشد).');
  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error('فایل EPUB معتبر نیست (فایل OPF یافت نشد).');
  const opf = new DOMParser().parseFromString(await opfFile.async('text'), 'application/xml');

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
      const data = await coverFile.async('uint8array');
      coverBlob = new Blob([data], { type: mimeFromHref(coverHref) });
    }
  }

  return { title, author: creator, coverBlob };
}

export async function importEpubFile(file, addBook) {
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
    },
    file,
    coverBlob,
  );
  return id;
}
