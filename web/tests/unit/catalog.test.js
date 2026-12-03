import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCatalogUrl,
  validateBookManifest,
  validateCatalog,
  validateCatalogUrl,
  validateRelativePath,
  resolveCatalogPath,
} from '../../src/lib/catalog.js';

const license = {
  id: 'CC-BY-4.0',
  name: 'Creative Commons Attribution 4.0 International',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: '© Example Author. Used under CC BY 4.0.',
};

function sampleCatalog() {
  return {
    protocol: 'langland-catalog',
    version: 1,
    catalogId: 'community',
    name: 'LangLand Community Library',
    updatedAt: '2026-12-02T00:00:00Z',
    books: [{
      id: 'example-book',
      manifest: 'books/example-book/manifest.json',
      title: 'Example Book',
      authors: ['Example Author'],
      language: 'en',
      description: 'A short sample.',
      size: 1234,
      sourceUrl: 'https://example.org/example-book',
      cover: 'books/example-book/cover.jpg',
      tags: ['fiction'],
      license,
    }],
  };
}

function sampleManifest() {
  return {
    protocol: 'langland-book',
    version: 1,
    id: 'example-book',
    title: 'Example Book',
    authors: ['Example Author'],
    language: 'en',
    description: 'A short sample.',
    content: {
      format: 'epub',
      path: 'book.epub',
      size: 1234,
      sha256: 'a'.repeat(64),
    },
    cover: { path: 'cover.jpg' },
    license,
    sourceUrl: 'https://example.org/example-book',
  };
}

test('validates a v1 catalog and preserves normalized book metadata', () => {
  const catalog = validateCatalog(sampleCatalog());
  assert.equal(catalog.catalogId, 'community');
  assert.equal(catalog.books[0].id, 'example-book');
  assert.equal(catalog.books[0].license.id, 'CC-BY-4.0');
});

test('rejects unknown catalog versions and duplicate book ids', () => {
  const unsupported = sampleCatalog();
  unsupported.version = 2;
  assert.throws(() => validateCatalog(unsupported), /نسخهٔ ۱/);

  const duplicate = sampleCatalog();
  duplicate.books.push({ ...duplicate.books[0] });
  assert.throws(() => validateCatalog(duplicate), /بیش از یک بار/);
});

test('rejects absolute, traversal, encoded traversal, and malformed asset paths', () => {
  for (const path of [
    'https://evil.example/book.epub',
    '/books/book.epub',
    '../book.epub',
    'books/%2e%2e/book.epub',
    'books/%2Fescape.epub',
    'books\\book.epub',
    'books/book.epub?token=x',
  ]) {
    assert.throws(() => validateRelativePath(path), undefined, path);
  }

  const catalog = sampleCatalog();
  catalog.books[0].manifest = 'https://evil.example/manifest.json';
  assert.throws(() => validateCatalog(catalog), /مسیر/);
});

test('resolves relative assets inside the catalog directory only', () => {
  const catalogUrl = 'https://raw.githubusercontent.com/owner/library/main/v1/catalog.json';
  assert.equal(
    resolveCatalogPath(catalogUrl, 'books/example-book/manifest.json'),
    'https://raw.githubusercontent.com/owner/library/main/v1/books/example-book/manifest.json',
  );
  assert.throws(() => resolveCatalogPath(catalogUrl, '../../outside.json'), /نسبی/);
});

test('uses the same-repository bundled catalog by default, relative to the deployment base path', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { baseURI: 'https://amirhr79.github.io/LangLand/' },
  });
  try {
    assert.equal(getCatalogUrl(), 'https://amirhr79.github.io/LangLand/catalog/v1/catalog.json');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  }
});

test('catalog URL requires an absolute HTTP(S) URL without credentials or query parameters', () => {
  assert.equal(validateCatalogUrl('https://example.org/v1/catalog.json'), 'https://example.org/v1/catalog.json');
  for (const url of ['file:///tmp/catalog.json', 'https://user:pass@example.org/catalog.json', 'https://example.org/catalog.json?token=secret', '/catalog.json']) {
    assert.throws(() => validateCatalogUrl(url));
  }
});

test('validates manifest id, epub size, hash, license, and source URL', () => {
  const manifest = validateBookManifest(sampleManifest(), 'example-book');
  assert.equal(manifest.content.size, 1234);
  assert.equal(manifest.content.sha256, 'a'.repeat(64));
  assert.equal(manifest.content.path, 'book.epub');

  const wrongId = sampleManifest();
  wrongId.id = 'another-book';
  assert.throws(() => validateBookManifest(wrongId, 'example-book'), /یکسان نیست/);

  const badHash = sampleManifest();
  badHash.content.sha256 = 'not-a-hash';
  assert.throws(() => validateBookManifest(badHash), /SHA-256/);

  const tooLarge = sampleManifest();
  tooLarge.content.size = 100 * 1024 * 1024 + 1;
  assert.throws(() => validateBookManifest(tooLarge), /100 مگابایت/);
});
