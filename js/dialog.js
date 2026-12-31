import { esc } from './utils.js';

let activeResolver = null;

function ensureDialogDom() {
  let backdrop = document.getElementById('sysDialogBackdrop');
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = 'sysDialogBackdrop';
  backdrop.className = 'backdrop';
  backdrop.innerHTML = `
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="sysDialogTitle">
      <div class="modal-head">
        <div class="modal-title" id="sysDialogTitle"></div>
        <button type="button" class="btn btn-xs btn-ghost" id="sysDialogClose">✕</button>
      </div>
      <div id="sysDialogBody"></div>
      <div class="dialog-actions" id="sysDialogActions"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) finishDialog(null);
  });
  document.getElementById('sysDialogClose').addEventListener('click', () => finishDialog(null));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop.classList.contains('open')) {
      finishDialog(null);
    }
  });
  return backdrop;
}

function finishDialog(val) {
  const backdrop = document.getElementById('sysDialogBackdrop');
  if (backdrop) backdrop.classList.remove('open');
  if (activeResolver) {
    const r = activeResolver;
    activeResolver = null;
    r(val);
  }
}

export function showConfirm({
  title = '请确认',
  message = '',
  confirmText = '确定',
  cancelText = '取消',
  danger = false
} = {}) {
  const backdrop = ensureDialogDom();
  if (activeResolver) finishDialog(false);

  document.getElementById('sysDialogTitle').textContent = title;
  document.getElementById('sysDialogBody').innerHTML = `<div class="dialog-msg">${esc(message)}</div>`;
  const actions = document.getElementById('sysDialogActions');
  actions.innerHTML = `
    <button type="button" class="btn" id="sysDlgCancel">${esc(cancelText)}</button>
    <button type="button" class="btn ${danger ? 'btn-primary' : 'btn-green'}" id="sysDlgOk">${esc(confirmText)}</button>
  `;

  backdrop.classList.add('open');
  const okBtn = document.getElementById('sysDlgOk');
  const cancelBtn = document.getElementById('sysDlgCancel');
  setTimeout(() => okBtn?.focus(), 30);

  return new Promise((resolve) => {
    activeResolver = (v) => resolve(v === true);
    cancelBtn.onclick = () => finishDialog(false);
    okBtn.onclick = () => finishDialog(true);
  });
}

export function showPrompt({
  title = '输入内容',
  label = '',
  value = '',
  placeholder = '',
  multiline = false,
  confirmText = '保存',
  cancelText = '取消'
} = {}) {
  const backdrop = ensureDialogDom();
  if (activeResolver) finishDialog(null);

  document.getElementById('sysDialogTitle').textContent = title;
  document.getElementById('sysDialogBody').innerHTML = `
    <div class="field">
      ${label ? `<label>${esc(label)}</label>` : ''}
      ${
        multiline
          ? `<textarea id="sysDlgInput" rows="4" placeholder="${esc(placeholder)}"></textarea>`
          : `<input type="text" id="sysDlgInput" placeholder="${esc(placeholder)}" />`
      }
    </div>
  `;
  const inputEl = document.getElementById('sysDlgInput');
  inputEl.value = value || '';

  const actions = document.getElementById('sysDialogActions');
  actions.innerHTML = `
    <button type="button" class="btn" id="sysDlgCancel">${esc(cancelText)}</button>
    <button type="button" class="btn btn-primary" id="sysDlgOk">${esc(confirmText)}</button>
  `;

  backdrop.classList.add('open');
  setTimeout(() => {
    inputEl.focus();
    if (!multiline) inputEl.select();
  }, 40);

  return new Promise((resolve) => {
    activeResolver = resolve;
    const submit = () => finishDialog(inputEl.value);
    document.getElementById('sysDlgCancel').onclick = () => finishDialog(null);
    document.getElementById('sysDlgOk').onclick = submit;
    inputEl.addEventListener('keydown', (e) => {
      if (multiline) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
  });
}
