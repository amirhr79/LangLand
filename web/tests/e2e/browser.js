import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { createRequire } from 'node:module';
import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';

const require = createRequire(import.meta.url);
const LIB_DIR = '/tmp/chromium-libs';

function ensureLibs() {
  if (existsSync(`${LIB_DIR}/lib/libnss3.so`)) return;
  const tarPath = new URL('../../node_modules/@sparticuz/chromium/bin/al2023.tar.br', import.meta.url).pathname;
  const buf = brotliDecompressSync(readFileSync(tarPath));
  let off = 0;
  while (off + 512 <= buf.length) {
    const name = buf.toString('utf8', off, off + 100).replace(/\0.*$/, '');
    if (!name) break;
    const size = parseInt(buf.toString('utf8', off + 124, off + 136).replace(/\0.*$/, '').trim() || '0', 8);
    const type = buf.toString('utf8', off + 156, off + 157);
    if (type === '0' || type === '\0') {
      const out = `${LIB_DIR}/${name}`;
      mkdirSync(out.substring(0, out.lastIndexOf('/')), { recursive: true });
      writeFileSync(out, buf.subarray(off + 512, off + 512 + size));
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
}

export async function launchBrowser() {
  ensureLibs();
  const executablePath = await chromium.executablePath();
  const env = { ...process.env, LD_LIBRARY_PATH: `${LIB_DIR}/lib:${process.env.LD_LIBRARY_PATH || ''}` };
  return pw.launch({
    executablePath,
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage'],
    headless: true,
    env,
  });
}
