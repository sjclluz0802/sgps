/* ── SUPPORTING DOCUMENTS (licenses, proof of work, permits) ────────────────
   - New listing forms (List My Service "ls", List My Business "biz") have a
     file picker; the files are sent with (business) or right after (service)
     the listing.
   - Existing listings: the Documents window lists the files. The owner can
     view, add and remove them; the HOA admin can view them.
   - Photos larger than 1600 px or 1.5 MB are shrunk in the browser before
     upload. Each file can be up to 2 MB, 3 files per listing (checked again
     by the server, config/documents.php). Only the owner and the admin can
     open the files. */

const DOC_MAX_BYTES = 2 * 1024 * 1024;
const DOC_MAX_FILES = 3;
const DOC_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';
const docPickers = {};   // key → [{ file, name }]

function docSizeText(bytes){
  bytes = Number(bytes) || 0;
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
function docIcon(mime){ return String(mime).includes('pdf') ? 'file-text' : 'image'; }

/* Shrinks a large photo (JPG/PNG/WebP) to at most 1600 px and re-saves it as JPG. */
async function prepareDocFile(file){
  const type = String(file.type || '').toLowerCase();
  const isPdf = type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImage = /^image\/(jpeg|png|webp)$/.test(type);
  if(!isPdf && !isImage) return { error: `"${file.name}" must be a JPG, PNG or WebP photo, or a PDF.` };
  if(isPdf){
    if(file.size > DOC_MAX_BYTES) return { error: `"${file.name}" is larger than 2 MB. Please use a smaller PDF or a photo.` };
    const head = await file.slice(0, 5).text().catch(() => '');
    return head === '%PDF-' ? { file } : { error: `"${file.name}" must be a JPG, PNG or WebP photo, or a PDF.` };
  }
  try {
    const img = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => { URL.revokeObjectURL(url); resolve(el); };
      el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      el.src = url;
    });
    const max = 1600;
    const big = Math.max(img.naturalWidth, img.naturalHeight);
    if(big <= max && file.size <= 1.5 * 1024 * 1024) return { file };
    const scale = Math.min(1, max / big);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
    if(!blob) return { error: `"${file.name}" could not be read.` };
    if(blob.size > DOC_MAX_BYTES) return { error: `"${file.name}" is still larger than 2 MB after shrinking.` };
    const name = file.name.replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg';
    return { file: new File([blob], name, { type: 'image/jpeg' }) };
  } catch(err){
    return { error: `"${file.name}" could not be read as a photo.` };
  }
}

/* ── File picker in the new-listing forms ───────────────────────────── */
function renderDocPicker(key){
  const box = document.getElementById(key + '-docs');
  if(!box) return;
  const list = docPickers[key] || (docPickers[key] = []);
  box.innerHTML = `
    ${list.map((d, i) => `
      <div class="doc-chip">
        ${icon(docIcon(d.file.type))}
        <span class="doc-chip-name" title="${escapeHTML(d.file.name)}">${escapeHTML(d.file.name)}</span>
        <span class="doc-chip-size">${docSizeText(d.file.size)}</span>
        <button type="button" class="doc-chip-remove" data-i="${i}" aria-label="Remove ${escapeHTML(d.file.name)}">✕</button>
      </div>`).join('')}
    ${list.length < DOC_MAX_FILES ? `
      <label class="btn btn-outline btn-sm doc-add-btn">
        + ${list.length ? 'Add another file' : 'Choose files'}
        <input type="file" multiple accept="${DOC_ACCEPT}" hidden>
      </label>` : '<span class="field-help">Maximum of 3 files.</span>'}`;
  box.querySelectorAll('.doc-chip-remove').forEach(btn => btn.addEventListener('click', () => {
    list.splice(Number(btn.dataset.i), 1);
    renderDocPicker(key);
  }));
  const input = box.querySelector('input[type=file]');
  if(input) input.addEventListener('change', async () => {
    const chosen = [...input.files];
    input.value = '';
    for(const f of chosen){
      if(list.length >= DOC_MAX_FILES){ showToast('You can attach up to 3 files.'); break; }
      const r = await prepareDocFile(f);
      if(r.error){ showToast(r.error); continue; }
      list.push({ file: r.file });
    }
    box.closest('.form-group')?.classList.remove('doc-missing');
    renderDocPicker(key);
  });
}

function getDocPickerFiles(key){ return (docPickers[key] || []).map(d => d.file); }
function clearDocPicker(key){ docPickers[key] = []; renderDocPicker(key); }

/* Business listings need at least one document. */
function requireDocPicker(key){
  if(getDocPickerFiles(key).length) return true;
  const group = document.getElementById(key + '-docs')?.closest('.form-group');
  if(group){ group.classList.add('doc-missing'); group.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  showToast('Please attach your business permit (photo or PDF).');
  return false;
}

async function uploadListingDocuments(type, listingId, files){
  const form = new FormData();
  form.append('type', type);
  form.append('listing_id', String(listingId));
  files.forEach(f => form.append('documents[]', f, f.name));
  const res = await fetch('api/upload_listing_documents.php', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if(!res.ok || !data.success) throw new Error(data.error || 'The documents could not be uploaded.');
  return data;
}

/* ── Documents window (owner manages, admin views) ──────────────────── */
const docsModal = { type: '', id: 0, name: '', onChange: null };

async function openDocumentsModal(type, listingId, name, onChange = null){
  docsModal.type = type; docsModal.id = Number(listingId); docsModal.name = name; docsModal.onChange = onChange;
  document.getElementById('docs-modal-title').textContent = 'Supporting Documents';
  document.getElementById('docs-modal-sub').textContent = name || '';
  document.getElementById('docs-modal-list').innerHTML = '<div class="sched-note">Loading…</div>';
  document.getElementById('docs-modal-add').hidden = true;
  openModal('docs-modal');
  await refreshDocumentsModal();
}

async function refreshDocumentsModal(){
  const listBox = document.getElementById('docs-modal-list');
  const addBox = document.getElementById('docs-modal-add');
  try {
    const res = await fetch(`api/get_listing_documents.php?type=${encodeURIComponent(docsModal.type)}&listing_id=${encodeURIComponent(docsModal.id)}`);
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.success) throw new Error(data.error || 'Unable to load the documents.');
    const docs = data.documents || [];
    const canEdit = !!data.can_edit;
    listBox.innerHTML = docs.length ? docs.map(d => `
      <div class="doc-row">
        <span class="doc-row-icon">${icon(docIcon(d.mime_type))}</span>
        <div class="doc-row-main">
          <div class="doc-row-name" title="${escapeHTML(d.file_name)}">${escapeHTML(d.file_name)}</div>
          <div class="doc-row-meta">${d.mime_type === 'application/pdf' ? 'PDF' : 'Photo'} · ${docSizeText(d.file_size)} · ${escapeHTML(formatDate(d.created_at, {month:'short', day:'numeric', year:'numeric'}))}</div>
        </div>
        <a class="btn btn-outline btn-sm" href="api/get_listing_document.php?id=${Number(d.id)}" target="_blank" rel="noopener">View</a>
        ${canEdit ? `<button type="button" class="btn btn-outline btn-sm btn-danger-outline doc-remove" data-id="${Number(d.id)}">Remove</button>` : ''}
      </div>`).join('')
      : `<div class="sched-note">${canEdit ? 'No documents yet. Add a license, certificate, permit, or photos of your past work.' : 'The owner has not uploaded any documents.'}</div>`;

    addBox.hidden = !canEdit || docs.length >= (Number(data.max) || DOC_MAX_FILES);
    document.getElementById('docs-modal-help').textContent = canEdit
      ? `JPG, PNG, WebP or PDF · ${docs.length} of ${Number(data.max) || DOC_MAX_FILES} files${data.required ? ' · a business listing needs at least one' : ''}`
      : '';

    listBox.querySelectorAll('.doc-remove').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const r = await postJSON('api/delete_listing_document.php', { id: Number(btn.dataset.id) });
        showToast(r.message);
        await refreshDocumentsModal();
        if(docsModal.onChange) docsModal.onChange();
      } catch(err){ showToast(err.message); }
    }));
  } catch(err){
    listBox.innerHTML = `<div class="sched-note">${escapeHTML(err.message)}</div>`;
    addBox.hidden = true;
  }
}

document.addEventListener('change', async e => {
  if(e.target?.id !== 'docs-modal-input') return;
  const input = e.target;
  const chosen = [...input.files];
  input.value = '';
  const files = [];
  for(const f of chosen){
    const r = await prepareDocFile(f);
    if(r.error){ showToast(r.error); continue; }
    files.push(r.file);
  }
  if(!files.length) return;
  const label = input.closest('label');
  label?.classList.add('is-loading');
  try {
    const data = await uploadListingDocuments(docsModal.type, docsModal.id, files);
    showToast(data.message);
    await refreshDocumentsModal();
    if(docsModal.onChange) docsModal.onChange();
  } catch(err){
    showToast(err.message);
  } finally {
    label?.classList.remove('is-loading');
  }
});

/* Admin tables: "📎 2 documents" opens the Documents window (view only). */
document.addEventListener('click', e => {
  const link = e.target.closest?.('.admin-docs-link');
  if(!link) return;
  openDocumentsModal(link.dataset.docType, Number(link.dataset.docId), link.dataset.docName || '');
});

document.addEventListener('DOMContentLoaded', () => { renderDocPicker('ls'); renderDocPicker('biz'); });
if(document.readyState !== 'loading'){ renderDocPicker('ls'); renderDocPicker('biz'); }
