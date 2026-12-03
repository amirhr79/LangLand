import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import JSZip from 'jszip';
import { validateBookManifest, validateCatalog, validateRelativePath, MAX_EPUB_BYTES } from '../src/lib/catalog.js';

const input = process.argv[2];
if (!input) {
  console.error('Usage: npm run catalog:validate -- /path/to/catalog.json');
  process.exit(2);
}

async function readJson(file, maxBytes) {
  const info = await stat(file);
  if (info.size > maxBytes) throw new Error(`${file}: JSON exceeds the allowed size.`);
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`${file}: invalid JSON.`);
    throw error;
  }
}

async function resolveInside(baseDirectory, relativePath) {
  const safePath = validateRelativePath(relativePath);
  const base = await realpath(baseDirectory);
  const candidate = resolve(base, ...safePath.split('/').map(decodeURIComponent));
  const actual = await realpath(candidate);
  const fromBase = relative(base, actual);
  if (!fromBase || fromBase === '..' || fromBase.startsWith(`..${sep}`) || isAbsolute(fromBase)) {
    throw new Error(`Path escapes the catalog directory: ${relativePath}`);
  }
  return actual;
}

async function checkCover(baseDirectory, cover, label) {
  if (!cover) return;
  const coverPath = typeof cover === 'string' ? cover : cover.path;
  const file = await resolveInside(baseDirectory, coverPath);
  const info = await stat(file);
  if (info.size > 5 * 1024 * 1024) throw new Error(`${label}: cover exceeds 5 MiB.`);
  if (cover.sha256) {
    const digest = createHash('sha256').update(await readFile(file)).digest('hex');
    if (digest.toLowerCase() !== cover.sha256.toLowerCase()) throw new Error(`${label}: cover SHA-256 mismatch.`);
  }
}

async function main() {
  const catalogFile = resolve(input);
  const catalogDirectory = dirname(catalogFile);
  const catalogData = await readJson(catalogFile, 2 * 1024 * 1024);
  const catalog = validateCatalog(catalogData);

  for (const book of catalog.books) {
    const manifestFile = await resolveInside(catalogDirectory, book.manifest);
    const manifestData = await readJson(manifestFile, 256 * 1024);
    const manifest = validateBookManifest(manifestData, book.id);
    if (book.title !== manifest.title || book.language !== manifest.language || book.size !== manifest.content.size || book.sourceUrl !== manifest.sourceUrl || book.license.id !== manifest.license.id || book.license.name !== manifest.license.name || book.license.url !== manifest.license.url || book.license.attribution !== manifest.license.attribution || book.authors.join('\n') !== manifest.authors.join('\n')) {
      throw new Error(`${book.id}: catalog summary does not match its manifest.`);
    }

    const manifestDirectory = dirname(manifestFile);
    const epubFile = await resolveInside(manifestDirectory, manifest.content.path);
    const epubInfo = await stat(epubFile);
    if (epubInfo.size !== manifest.content.size || epubInfo.size > MAX_EPUB_BYTES) {
      throw new Error(`${book.id}: EPUB size does not match the manifest or exceeds the limit.`);
    }
    const epubBytes = await readFile(epubFile);
    const digest = createHash('sha256').update(epubBytes).digest('hex');
    if (digest.toLowerCase() !== manifest.content.sha256) throw new Error(`${book.id}: EPUB SHA-256 mismatch.`);
    const zip = await JSZip.loadAsync(epubBytes);
    if (!zip.file('META-INF/container.xml')) throw new Error(`${book.id}: missing META-INF/container.xml; not a valid EPUB package.`);

    if (Boolean(book.cover) !== Boolean(manifest.cover)) {
      throw new Error(`${book.id}: catalog and manifest cover declarations differ.`);
    }
    if (book.cover) {
      const catalogCover = await resolveInside(catalogDirectory, book.cover);
      const manifestCover = await resolveInside(manifestDirectory, manifest.cover.path);
      if (catalogCover !== manifestCover) throw new Error(`${book.id}: catalog and manifest point to different cover files.`);
    }
    await checkCover(catalogDirectory, book.cover, `${book.id} catalog`);
    await checkCover(manifestDirectory, manifest.cover, `${book.id} manifest`);
    console.log(`OK  ${book.id} — ${book.title}`);
  }

  console.log(`\nCatalog valid: ${catalog.name} (${catalog.books.length} book${catalog.books.length === 1 ? '' : 's'}).`);
}

main().catch((error) => {
  console.error(`Catalog validation failed: ${error.message}`);
  process.exitCode = 1;
});
