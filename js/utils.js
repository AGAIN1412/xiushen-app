import { THEMES } from './constants.js';
import { icon } from './icons.js';

function formatLocalDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayStr() {
  return formatLocalDate(new Date());
}

export function offsetStr(n, baseDateStr) {
  let d;
  if (baseDateStr) {
    const [y, m, day] = baseDateStr.split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = new Date();
  }
  d.setDate(d.getDate() + n);
  return formatLocalDate(d);
}

export function nowStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

let toastTimer = null;
export function toast(msg, opts = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  const { actionLabel, onAction, duration } = opts || {};
  el.innerHTML = '';

  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = actionLabel;
    btn.onclick = () => {
      el.classList.remove('show');
      clearTimeout(toastTimer);
      onAction();
    };
    el.appendChild(btn);
  }

  el.classList.add('show');
  clearTimeout(toastTimer);
  const wait = duration || (actionLabel ? 5200 : 2400);
  toastTimer = setTimeout(() => el.classList.remove('show'), wait);
}

function fallbackCopy(t) {
  const ta = document.createElement('textarea');
  ta.value = t;
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    toast('已复制到剪贴板');
  } catch {
    toast('请手动复制');
  }
  document.body.removeChild(ta);
}

export function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(t)
      .then(() => toast('已复制到剪贴板'))
      .catch(() => fallbackCopy(t));
  } else {
    fallbackCopy(t);
  }
}

export function downloadFile(name, content, mime) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function openModal(id) {
  document.getElementById(id)?.classList.add('open');
}

export function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

export function bindModalBackdrops() {
  document.querySelectorAll('.backdrop').forEach((b) => {
    b.addEventListener('click', (e) => {
      if (e.target === b && b.id !== 'sysDialogBackdrop') {
        b.classList.remove('open');
      }
    });
  });
}

export function applyTheme(themeId) {
  const valid = THEMES.find((t) => t.id === themeId) || THEMES[0];
  document.documentElement.dataset.theme = valid.id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', valid.metaColor);

  const btn = document.getElementById('btnThemeCycle');
  if (btn) {
    btn.innerHTML = icon(valid.icon);
    btn.title = `当前主题：${valid.label}（点击切换）`;
  }
  document.querySelectorAll('.theme-swatch').forEach((sw) => {
    sw.classList.toggle('active', sw.dataset.themeVal === valid.id);
  });
  return valid;
}
