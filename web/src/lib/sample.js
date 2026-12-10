import { importEpubFile } from './epub.js';
import { addBook } from './db.js';
import sampleUrl from '../../../sample/The_Lantern_in_the_Forest.epub?url';

// کتاب نمونهٔ داخل مخزن — برای شروع سریع و کاربران تازه‌وارد.
export async function importSampleBook() {
  const res = await fetch(sampleUrl);
  if (!res.ok) throw new Error('دریافت کتاب نمونه ممکن نشد');
  const blob = await res.blob();
  const file = new File([blob], 'The_Lantern_in_the_Forest.epub', { type: 'application/epub+zip' });
  return importEpubFile(file, addBook, { bundledSample: true });
}
