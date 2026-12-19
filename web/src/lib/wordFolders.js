import { createWordFolder, ensureBookWordFolder, ensureGeneralWordFolder, listWordFolders } from './db.js';
import { openModal, escapeHtml } from '../components/ui.js';

export async function chooseWordFolders({ bookId = 0, suggestedTitle = '', selectedIds = [] } = {}) {
  const general = await ensureGeneralWordFolder();
  const suggested = bookId ? await ensureBookWordFolder(bookId, suggestedTitle) : null;
  let folders = await listWordFolders();
  const selected = new Set(selectedIds.length ? selectedIds : [suggested?.id || general.id]);
  const body = document.createElement('div');
  body.className = 'form word-folder-form';
  body.innerHTML = `
    <p class="muted small">واژه می‌تواند در چند پوشه باشد. در مرور کلی هر واژه فقط یک بار می‌آید.</p>
    <div class="word-folder-options" role="group" aria-label="انتخاب پوشه‌ها">
      ${folders.map((folder) => `<label class="word-folder-option"><input type="checkbox" value="${escapeHtml(folder.id)}" ${selected.has(folder.id) ? 'checked' : ''} /><span>${escapeHtml(folder.name)}${folder.id === suggested?.id ? ' · پیشنهاد این کتاب' : ''}</span></label>`).join('')}
    </div>
    <label class="word-folder-new">پوشهٔ تازه
      <span class="word-folder-create-row"><input id="word-folder-new" type="text" maxlength="80" placeholder="مثلاً واژه‌های سفر" /><button type="button" class="btn btn-ghost" id="word-folder-create">ساخت</button></span>
    </label>`;
  body.querySelector('.word-folder-options').addEventListener('change', () => {
    selected.clear();
    for (const input of body.querySelectorAll('.word-folder-option input:checked')) selected.add(input.value);
  });
  body.querySelector('#word-folder-create').addEventListener('click', async () => {
    const input = body.querySelector('#word-folder-new');
    selected.clear();
    for (const checkbox of body.querySelectorAll('.word-folder-option input:checked')) selected.add(checkbox.value);
    const name = input.value.trim();
    if (!name) { input.setCustomValidity('نام پوشه را بنویسید.'); input.reportValidity(); return; }
    input.setCustomValidity('');
    try {
      const folder = await createWordFolder(name);
      folders = await listWordFolders();
      selected.add(folder.id);
      body.querySelector('.word-folder-options').innerHTML = folders.map((item) => `<label class="word-folder-option"><input type="checkbox" value="${escapeHtml(item.id)}" ${selected.has(item.id) ? 'checked' : ''} /><span>${escapeHtml(item.name)}${item.id === suggested?.id ? ' · پیشنهاد این کتاب' : ''}</span></label>`).join('');
      input.value = '';
    } catch (error) { input.setCustomValidity(error.message); input.reportValidity(); }
  });

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
    openModal({
      title: 'افزودن به پوشه‌ها',
      body,
      actions: [
        { label: 'انصراف', variant: 'btn-ghost', onClick: (close) => { finish(null); close(); } },
        { label: 'ادامه', variant: 'btn-primary', onClick: (close) => {
          const ids = [...body.querySelectorAll('.word-folder-option input:checked')].map((input) => input.value);
          finish(ids.length ? ids : [general.id]);
          close();
        } },
      ],
      onClose: () => finish(null),
    });
  });
}
