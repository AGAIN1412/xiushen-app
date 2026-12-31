import { VOLUME_LIST, CRITICAL_QUESTIONS } from './constants.js';
import { icon } from './icons.js';
import { todayStr, esc, openModal, closeModal, toast } from './utils.js';
import { showConfirm, showPrompt } from './dialog.js';
import {
  getState,
  saveState,
  markDeletedId,
  unmarkDeletedId,
  getBooks,
  getBookById,
  getArticlesByBook,
  searchFullText,
  getCorpus,
  getCorpusMap,
  getArtNote,
  curArt,
  curNote,
  curRound,
  makeRound,
  sealedCount,
  totalAnnoCount,
  getArticleCategories,
  markDateActive,
  getStudyMinutesForDate,
  getBeadLines,
  getCurrentView,
  requestRenderAll
} from './state.js';
import { openSwitchBrainModal } from './ai.js';

let activeSelection = null;
let pendingQuote = null;
let selDebounceTimer = null;
let scrollSaveTimer = null;
let scrollSyncTimer = null;
let sentenceMode = false;
let focusMode = false;
let reciteBlind = false;
let sentencePickerState = null;

let tTotal = 900;
let tLeft = 900;
let tId = null;
let tEndTs = 0;
let lastIsMobileViewport = window.innerWidth <= 820;
let lastPopDragTs = 0;
let activePopFilterItemId = null;
let activePopOriginItemId = null;
let noteFeedFilter = 'all'; // 'all' | 'thought' | 'red' | 'blue' | 'yellow' | 'none'

function formatNoteTime() {
  const now = new Date();
  return `${todayStr().slice(5)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function findNoteItem(id) {
  for (const rd of curNote().rounds || []) {
    const found = (rd.items || []).find((x) => x.id === id);
    if (found) return found;
  }
  return null;
}

function clampPopoverInViewport(pop) {
  if (!pop || !pop.classList.contains('show')) return;
  const rect = pop.getBoundingClientRect();
  const pw = pop.offsetWidth || rect.width || 360;
  const ph = pop.offsetHeight || rect.height || 180;
  const left = Math.max(12, Math.min(window.innerWidth - pw - 12, rect.left));
  const maxTop = Math.max(12, window.innerHeight - Math.min(ph, window.innerHeight - 24) - 12);
  const top = Math.max(12, Math.min(maxTop, rect.top));
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
}

function positionPopover(pop, anchorRect, preferLeft) {
  const pw = pop.offsetWidth || Math.min(400, window.innerWidth - 24);
  const ph = pop.offsetHeight || 200;
  const left = Math.max(12, Math.min(window.innerWidth - pw - 12, preferLeft));
  let top = anchorRect.bottom + 8;
  if (top + ph > window.innerHeight - 12) top = Math.max(60, anchorRect.top - ph - 8);
  top = Math.max(12, Math.min(window.innerHeight - Math.min(ph, 120) - 12, top));
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
}

const isTouchDevice = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

// ==================== FOCUS MODE, DRAWERS & LAYOUT ====================
export function isFocusMode() {
  return focusMode;
}

export function toggleFocusMode(forceVal) {
  const next = typeof forceVal === 'boolean' ? forceVal : !focusMode;
  focusMode = next;
  document.body.classList.toggle('focus-reading', focusMode);
  const btn = document.getElementById('btnFocusMode');
  if (btn) {
    btn.classList.toggle('active-toggle', focusMode);
    btn.innerHTML = focusMode
      ? `${icon('minimize', 'ic-sm')}<span>退出专注 (Esc)</span>`
      : `${icon('maximize', 'ic-sm')}<span>专注</span>`;
  }
  if (focusMode) {
    closeMobileDrawers();
    toast('已进入专注阅读模式（按 Esc 或 F 退出）', { duration: 1800 });
  }
}

export function isReciteBlind() {
  return reciteBlind;
}

export function toggleReciteBlind(forceVal) {
  const next = typeof forceVal === 'boolean' ? forceVal : !reciteBlind;
  reciteBlind = next;
  const center = document.querySelector('.pane-center');
  if (center) center.classList.toggle('recite-blind', reciteBlind);
  const btn = document.getElementById('btnReciteBlind');
  if (btn) {
    btn.classList.toggle('active-toggle', reciteBlind);
    btn.innerHTML = reciteBlind
      ? `${icon('eye', 'ic-sm')}<span>已合卷·展文</span>`
      : `${icon('eye-off', 'ic-sm')}<span>合卷遮文</span>`;
  }
  if (reciteBlind) {
    hideSelToolbar();
    hideFnPopover();
    hideNotePopover();
    toast('已合卷遮住原文，请凭记忆写扎记或自答（按 Esc 展开）', { duration: 2000 });
  }
}

export function jumpOutlinePara(pIdx) {
  if (reciteBlind) toggleReciteBlind(false);
  if (window.innerWidth <= 960) closeMobileDrawers();
  scrollToPara(pIdx);
}

export function openImgLightbox(src, caption) {
  const bd = document.getElementById('imgLightbox');
  const img = document.getElementById('imgLightboxImg');
  const cap = document.getElementById('imgLightboxCap');
  const stage = document.getElementById('imgLightboxStage');
  const btn = document.getElementById('btnImgZoom');
  if (!bd || !img) return;
  img.src = src;
  img.alt = caption || '原书插图';
  if (cap) cap.textContent = caption || '';
  if (stage) {
    stage.classList.remove('zoomed');
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }
  if (btn) btn.textContent = '放大 2×';
  bd.classList.add('open');
}

export function toggleImgLightboxZoom() {
  const stage = document.getElementById('imgLightboxStage');
  const btn = document.getElementById('btnImgZoom');
  if (!stage) return;
  const isZoomed = stage.classList.toggle('zoomed');
  if (btn) btn.textContent = isZoomed ? '还原 1×' : '放大 2×';
  if (!isZoomed) {
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }
}

export function closeImgLightbox() {
  document.getElementById('imgLightbox')?.classList.remove('open');
}

export function openMobileDrawer(side) {
  closeMobileDrawers();
  const el = document.getElementById(side === 'left' ? 'paneLeft' : 'paneRight');
  if (el) el.classList.add('mob-open');
  document.getElementById('mobBackdrop')?.classList.add('show');
}

export function closeMobileDrawers() {
  document.getElementById('paneLeft')?.classList.remove('mob-open');
  document.getElementById('paneRight')?.classList.remove('mob-open');
  document.getElementById('mobBackdrop')?.classList.remove('show');
}

export function toggleSidebar() {
  const state = getState();
  state.sidebarCollapsed = !state.sidebarCollapsed;
  applyFontAndSidebar();
  saveState(true);
}

export function adjustFont(delta) {
  const state = getState();
  state.fontSize = Math.max(14, Math.min(24, (state.fontSize || 17) + delta));
  applyFontAndSidebar();
  saveState(true);
  toast(`正文字号：${state.fontSize}px`, { duration: 1100 });
}

export function adjustNoteFont(delta) {
  const state = getState();
  state.noteFontSize = Math.max(12, Math.min(20, (state.noteFontSize || 14) + delta));
  applyFontAndSidebar();
  saveState(true);
  toast(`批注字号：${state.noteFontSize}px`, { duration: 1100 });
}

export function adjustPaneInputFont(delta) {
  const state = getState();
  state.paneInputFontSize = Math.max(12, Math.min(22, (state.paneInputFontSize || 14) + delta));
  applyFontAndSidebar();
  saveState(true);
  toast(`右侧框内字体：${state.paneInputFontSize}px`, { duration: 1100 });
}

const PANE_MIN_LEFT = 190;
const PANE_MAX_LEFT = 460;
const PANE_MIN_RIGHT = 280;
const PANE_MAX_RIGHT = 640;
const PANE_MIN_CENTER = 360;

function applyPaneWidths() {
  const ws = document.getElementById('workspaceGrid');
  if (!ws) return;
  const state = getState();
  const wsW = ws.clientWidth || Math.min(window.innerWidth, 1600);
  const collapsed = !!state.sidebarCollapsed;
  const defLeft = window.innerWidth <= 1180 ? 235 : 268;
  const defRight = window.innerWidth <= 1180 ? 340 : 390;

  let leftW = Number(state.paneLeftW) || 0;
  let rightW = Number(state.paneRightW) || 0;

  if (window.innerWidth > 960 && wsW > 0) {
    const resizerBudget = collapsed ? 6 : 12;
    const effRight = rightW || defRight;
    if (leftW) {
      const maxL = Math.max(PANE_MIN_LEFT, Math.min(PANE_MAX_LEFT, wsW - effRight - resizerBudget - PANE_MIN_CENTER));
      leftW = Math.max(PANE_MIN_LEFT, Math.min(maxL, Math.round(leftW)));
    }
    const effLeft = collapsed ? 0 : leftW || defLeft;
    if (rightW) {
      const maxR = Math.max(PANE_MIN_RIGHT, Math.min(PANE_MAX_RIGHT, wsW - effLeft - resizerBudget - PANE_MIN_CENTER));
      rightW = Math.max(PANE_MIN_RIGHT, Math.min(maxR, Math.round(rightW)));
    }
  }

  if (leftW) ws.style.setProperty('--left-w', leftW + 'px');
  else ws.style.removeProperty('--left-w');
  if (rightW) ws.style.setProperty('--right-w', rightW + 'px');
  else ws.style.removeProperty('--right-w');
}

export function applyFontAndSidebar() {
  const state = getState();
  const bodyFs = state.fontSize || 17;
  const noteFs = state.noteFontSize || 14;
  const paneFs = state.paneInputFontSize || 14;
  document.documentElement.style.setProperty('--reader-fs', bodyFs + 'px');
  document.documentElement.style.setProperty('--note-fs', noteFs + 'px');
  document.documentElement.style.setProperty('--pane-input-fs', paneFs + 'px');
  const bfsEl = document.getElementById('cfgReaderFsVal');
  if (bfsEl) bfsEl.textContent = `${bodyFs}px`;
  const nfsEl = document.getElementById('cfgNoteFsVal');
  if (nfsEl) nfsEl.textContent = `${noteFs}px`;
  const pfsEl = document.getElementById('cfgPaneInputFsVal');
  if (pfsEl) pfsEl.textContent = `${paneFs}px`;
  document
    .getElementById('workspaceGrid')
    ?.classList.toggle('sidebar-collapsed', !!state.sidebarCollapsed);
  applyPaneWidths();
}

// ==================== READING PROGRESS & SCROLL MEMORY ====================
export function updateReadProgress() {
  const scroller = document.getElementById('readerScroll');
  const bar = document.getElementById('readProgressBar');
  if (!scroller || !bar) return;
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / maxScroll)) : 0;
  bar.style.width = `${(ratio * 100).toFixed(1)}%`;

  const art = curArt();
  if (!art) return;
  const rounded = Number(ratio.toFixed(4));
  clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => {
    const state = getState();
    if (!state.readPositions || typeof state.readPositions !== 'object') {
      state.readPositions = {};
    }
    state.readPositions[art.id] = rounded;
    saveState(true);
  }, 350);

  // Sync meaningful reading progress (>= 2%) across devices (debounced so scrolling never spams cloud)
  clearTimeout(scrollSyncTimer);
  scrollSyncTimer = setTimeout(() => {
    const state = getState();
    if (!state.readProgress || typeof state.readProgress !== 'object') state.readProgress = {};
    if (!state.bookLastArt || typeof state.bookLastArt !== 'object') state.bookLastArt = {};
    const prevRatio = Number(state.readProgress[art.id]?.ratio || 0);
    if (rounded >= 0.02 || prevRatio >= 0.02) {
      if (Math.abs(rounded - prevRatio) >= 0.015) {
        const now = Date.now();
        state.readProgress[art.id] = { ratio: rounded, updatedAt: now };
        if (art.bookId) state.bookLastArt[art.bookId] = { artId: art.id, updatedAt: now };
        saveState(false);
      }
    }
  }, 1500);
}

export function restoreReadPosition(artId) {
  const scroller = document.getElementById('readerScroll');
  if (!scroller) return;
  const state = getState();
  const synced = Number((state.readProgress || {})[artId]?.ratio || 0);
  const local = Number((state.readPositions || {})[artId] || 0);
  const saved = local > 0.01 ? local : synced;
  requestAnimationFrame(() => {
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = saved > 0.01 && maxScroll > 0 ? Math.round(saved * maxScroll) : 0;
    const bar = document.getElementById('readProgressBar');
    if (bar) bar.style.width = `${(Math.min(1, saved) * 100).toFixed(1)}%`;
  });
}

// ==================== BOOK SHELF, CATALOG & CUSTOM CATEGORIES ====================
function shortenVolLabel(v, bookId) {
  if (v === '全部') return bookId === 'maoxuan' ? '全七卷' : '全书';
  if (v.includes('（静火版）')) return v.replace('（静火版）', '');
  const m = v.match(/^(第[一二三四五六七八九十]+章)\s*(.*)$/);
  if (m) return m[1];
  if (v === '序言与导读') return '序言';
  if (v === '附录与后记') return '附录';
  return v.length > 6 ? v.slice(0, 6) : v;
}

export function renderBookShelf() {
  const shelf = document.getElementById('bookShelf');
  if (!shelf) return;
  const books = getBooks();
  const state = getState();
  if (!books.some((b) => b.id === state.activeBookId) && books.length) {
    state.activeBookId = books[0].id;
  }
  const allLbl = document.getElementById('cmAllLabel');
  if (allLbl) allLbl.textContent = `书籍书库 (${books.length})`;

  shelf.innerHTML = books
    .map((b) => {
      const arts = getArticlesByBook(b.id);
      const doneCnt = arts.filter((a) => sealedCount(a.id) > 0).length;
      const isActive = state.activeBookId === b.id;
      return `
      <button type="button" class="book-tab ${isActive ? 'active' : ''}" onclick="selectBook('${b.id}')" title="${esc(b.title)}${b.subtitle ? ' · ' + esc(b.subtitle) : ''}">
        <span class="book-tab-title">《${esc(b.title)}》</span>
        <span class="book-tab-meta">${esc(b.category || '经典')} · ${arts.length}篇${doneCnt ? ` · ${doneCnt}圈` : ''}</span>
      </button>
    `;
    })
    .join('');
}

export function selectBook(bookId) {
  const state = getState();
  const book = getBookById(bookId);
  if (!book) return;
  state.activeBookId = book.id;
  state.volFilter = '全部';
  state.catalogMode = 'all';
  saveState(true);
  renderCatalogHeaderState();
  renderBookShelf();
  buildVolChips();
  renderCatalog();
}

export function buildVolChips() {
  const state = getState();
  const book = getBookById(state.activeBookId);
  const vols = (book && book.volumes && book.volumes.length) ? book.volumes : VOLUME_LIST;
  if (!vols.includes(state.volFilter)) {
    state.volFilter = '全部';
  }
  const el = document.getElementById('volChips');
  if (!el) return;
  el.innerHTML = vols
    .map(
      (v) => `
    <button class="v-chip ${state.volFilter === v ? 'active' : ''}" title="${esc(v)}" onclick="setVolFilter('${v}')">${esc(shortenVolLabel(v, book?.id))}</button>
  `
    )
    .join('');
}

export function setCatalogMode(mode) {
  getState().catalogMode = mode;
  saveState(true);
  renderCatalogHeaderState();
  renderCatalog();
}

export function renderCatalogHeaderState() {
  const isCustom = getState().catalogMode === 'custom';
  document.getElementById('cmCustom').classList.toggle('active', isCustom);
  document.getElementById('cmAll').classList.toggle('active', !isCustom);
  document.getElementById('customCatBar').style.display = isCustom ? 'flex' : 'none';
  const shelf = document.getElementById('bookShelf');
  if (shelf) shelf.style.display = isCustom ? 'none' : 'grid';
  document.getElementById('volChips').style.display = isCustom ? 'none' : 'flex';
  renderBookShelf();
  buildVolChips();
}

export function setVolFilter(v) {
  getState().volFilter = v;
  buildVolChips();
  saveState(true);
  renderCatalog();
}

export function renderCatalog() {
  const state = getState();
  const corpus = getCorpus();
  const corpusMap = getCorpusMap();
  if (!corpus.length) return;

  const q = (document.getElementById('catSearch').value || '').trim().toLowerCase();
  const activeId = curArt().id;
  const box = document.getElementById('catalogList');

  const renderItem = (a, showBookTag = false) => {
    const cnt = sealedCount(a.id);
    const annos = totalAnnoCount(a.id);
    const n = state.notes[a.id];
    const badge =
      cnt > 0
        ? `${cnt}圈`
        : n && n.status === 'reading'
          ? '在读'
          : '';
    const metaBase = showBookTag
      ? `${a.bookShort || '经典'} · ${a.v}`
      : a.bookId === 'maoxuan' && a.d
        ? a.d.slice(0, 5)
        : a.p || a.v;
    return `
      <div class="cat-item ${a.id === activeId ? 'active' : ''}" onclick="selectArticle('${a.id}')">
        <div style="min-width:0;">
          <div class="cat-item-title">${esc(a.t)}</div>
          <div class="cat-item-sub">${esc(metaBase)}${annos ? ` · ${annos}批` : ''}</div>
        </div>
        ${badge ? `<span class="cat-badges">${badge}</span>` : ''}
      </div>
    `;
  };

  if (q) {
    const hits = corpus.filter((a) => {
      const n = state.notes[a.id];
      const cats = getArticleCategories(a.id)
        .map((c) => c.name)
        .join(' ');
      return (
        a.t.toLowerCase().includes(q) ||
        (a.bookTitle || '').toLowerCase().includes(q) ||
        (a.bookShort || '').toLowerCase().includes(q) ||
        (a.v || '').toLowerCase().includes(q) ||
        cats.toLowerCase().includes(q) ||
        (n &&
          ((n.move || '').toLowerCase().includes(q) ||
            (n.triggerQ || '').toLowerCase().includes(q)))
      );
    });
    const ftsHits = q.length >= 2 ? searchFullText(q, 20) : [];
    let outHtml = '';
    if (hits.length) {
      outHtml +=
        `<div class="cat-group-row"><span class="cat-group">篇名与招式命中（${hits.length} 篇）</span></div>` +
        hits.slice(0, 60).map((a) => renderItem(a, true)).join('');
    }
    if (ftsHits.length) {
      outHtml +=
        `<div class="cat-group-row"><span class="cat-group">正文段落命中（前 ${ftsHits.length} 篇 · 点即直达）</span></div>` +
        ftsHits
          .map(
            (h) => `
          <div class="cat-item ${h.art.id === activeId ? 'active' : ''}" onclick="selectArticleAtPara('${h.art.id}', ${h.paraIdx})">
            <div style="min-width:0;">
              <div class="cat-item-title">${esc(h.art.t)}</div>
              <div class="cat-item-sub">${esc(h.art.bookShort || '经典')} · 第${h.paraIdx + 1}段</div>
              <div class="cat-fts-snip">${esc(h.prefix)}<mark class="fts-mark">${esc(h.match)}</mark>${esc(h.suffix)}</div>
            </div>
          </div>
        `
          )
          .join('');
    }
    box.innerHTML =
      outHtml || '<div class="muted" style="text-align:center; padding:18px;">未找到匹配篇目或正文</div>';
    return;
  }

  if (state.catalogMode === 'custom') {
    const totalAssigned = new Set(state.categories.flatMap((c) => c.articleIds || [])).size;
    document.getElementById('customCatSummary').textContent =
      `${state.categories.length} 个书单 · ${totalAssigned} 篇`;

    let html = state.categories
      .map((cat) => {
        const arts = (cat.articleIds || []).map((id) => corpusMap[id]).filter(Boolean);
        return `
        <div class="cat-group-row">
          <span class="cat-group">${esc(cat.name)}（${arts.length}）</span>
        </div>
        ${arts.length ? arts.map((a) => renderItem(a, true)).join('') : '<div class="muted" style="padding:4px 10px 8px; font-size:11.5px;">暂无文章，在「书籍书库」打开任意篇点「归入分类」即可添加</div>'}
      `;
      })
      .join('');

    const assignedSet = new Set(state.categories.flatMap((c) => c.articleIds || []));
    const uncatTouched = Object.keys(state.notes)
      .filter((id) => !assignedSet.has(id) && corpusMap[id])
      .filter((id) => state.notes[id].status !== 'todo' || totalAnnoCount(id) > 0)
      .map((id) => corpusMap[id]);
    if (uncatTouched.length) {
      html +=
        `<div class="cat-group-row"><span class="cat-group">未归类 · 已批注/在读（${uncatTouched.length}）</span></div>` +
        uncatTouched.map((a) => renderItem(a, true)).join('');
    }
    if (!state.categories.length && !uncatTouched.length) {
      html =
        '<div class="muted" style="text-align:center; padding:22px;">还没有自定义书单，点上方「管理书单」创建</div>';
    }
    box.innerHTML = html;
  } else {
    const bookArts = getArticlesByBook(state.activeBookId);
    const filtered =
      state.volFilter === '全部' ? bookArts : bookArts.filter((a) => a.v === state.volFilter);
    const groups = {};
    filtered.forEach((a) => {
      const key =
        state.volFilter === '全部'
          ? a.p && a.p !== a.v
            ? `${a.v} · ${a.p}`
            : a.v
          : a.p || a.v;
      if (!groups[key]) groups[key] = [];
      groups[key].push(a);
    });

    // Show "Continue last read" banner if this book has a synced/local last-read article different from current
    let resumeHtml = '';
    const lastRec = (state.bookLastArt || {})[state.activeBookId];
    const lastArt = lastRec && corpusMap[lastRec.artId];
    if (lastArt && lastArt.bookId === state.activeBookId && lastArt.id !== activeId) {
      const prog = Number(
        (state.readProgress || {})[lastArt.id]?.ratio ?? (state.readPositions || {})[lastArt.id] ?? 0
      );
      const pct = Math.round(prog * 100);
      resumeHtml = `
        <div class="resume-book-bar" onclick="selectArticle('${lastArt.id}', true)" title="续读《${esc(lastArt.t)}》">
          <div class="resume-book-main">
            <div class="resume-book-lbl">继续上次阅读</div>
            <div class="resume-book-title">《${esc(lastArt.t)}》</div>
          </div>
          <span class="resume-book-pct">${pct > 0 ? pct + '%' : '续读 →'}</span>
        </div>
      `;
    }

    box.innerHTML =
      resumeHtml +
      Object.keys(groups)
        .map(
          (k) =>
            `<div class="cat-group-row"><span class="cat-group">${esc(k)}（${groups[k].length}）</span></div>` +
            groups[k].map((a) => renderItem(a, false)).join('')
        )
        .join('');
  }
}

export function openCatManagerModal() {
  renderCatMgrList();
  document.getElementById('newCatName').value = '';
  openModal('catMgrModal');
}

function renderCatMgrList() {
  const categories = getState().categories;
  const el = document.getElementById('catMgrList');
  if (!categories.length) {
    el.innerHTML = '<div class="muted" style="text-align:center; padding:16px;">暂无自定义分类</div>';
    return;
  }
  el.innerHTML = categories
    .map(
      (c) => `
    <div class="cat-check-item">
      <div>
        <strong style="font-size:13.5px;">${esc(c.name)}</strong>
        <span class="muted"> · ${(c.articleIds || []).length} 篇文章</span>
      </div>
      <div class="flex">
        <button class="btn btn-xs" onclick="renameCustomCat('${c.id}')">改名</button>
        <button class="btn btn-xs btn-ghost" onclick="deleteCustomCat('${c.id}')">删除</button>
      </div>
    </div>
  `
    )
    .join('');
}

export function createCustomCat() {
  const name = document.getElementById('newCatName').value.trim();
  if (!name) {
    toast('请输入分类名称');
    return;
  }
  getState().categories.push({
    id: 'cat_' + Date.now(),
    name,
    articleIds: [],
    updatedAt: Date.now()
  });
  document.getElementById('newCatName').value = '';
  saveState();
  renderCatMgrList();
  renderCatalog();
  renderReader();
  toast(`已新建分类「${name}」`);
}

export async function renameCustomCat(cid) {
  const c = getState().categories.find((x) => x.id === cid);
  if (!c) return;
  const nn = await showPrompt({
    title: '修改分类名称',
    label: '新名称',
    value: c.name,
    confirmText: '保存'
  });
  if (!nn || !nn.trim()) return;
  c.name = nn.trim();
  c.updatedAt = Date.now();
  saveState();
  renderCatMgrList();
  renderCatalog();
  renderReader();
  toast('分类名称已更新');
}

export async function deleteCustomCat(cid) {
  const state = getState();
  const idx = state.categories.findIndex((x) => x.id === cid);
  if (idx === -1) return;
  const c = state.categories[idx];
  const ok = await showConfirm({
    title: '删除自定义分类',
    message: `确定删除分类「${c.name}」吗？\n不会删除文章里的任何划线和批注笔记。`,
    confirmText: '删除分类',
    danger: true
  });
  if (!ok) return;
  const snapshot = JSON.parse(JSON.stringify(c));
  state.categories.splice(idx, 1);
  markDeletedId(cid);
  saveState();
  renderCatMgrList();
  renderCatalog();
  renderReader();
  toast(`已删除分类「${snapshot.name}」`, {
    actionLabel: '撤销',
    onAction: () => {
      unmarkDeletedId(snapshot.id);
      getState().categories.splice(Math.min(idx, getState().categories.length), 0, snapshot);
      saveState();
      renderCatMgrList();
      renderCatalog();
      renderReader();
      toast('已恢复分类');
    }
  });
}

export function openAssignCatModal() {
  const a = curArt();
  document.getElementById('assignCatTitle').textContent = `为《${a.t}》设置分类`;
  document.getElementById('quickNewCatName').value = '';
  renderAssignCatList();
  openModal('assignCatModal');
}

function renderAssignCatList() {
  const artId = curArt().id;
  const categories = getState().categories;
  const el = document.getElementById('assignCatList');
  if (!categories.length) {
    el.innerHTML =
      '<div class="muted" style="text-align:center; padding:12px;">还没有分类，在下方输入名字即可新建并归入。</div>';
    return;
  }
  el.innerHTML = categories
    .map((c) => {
      const checked = (c.articleIds || []).includes(artId);
      return `
      <label class="cat-check-item" style="cursor:pointer;">
        <span class="flex">
          <input type="checkbox" ${checked ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--red);" onchange="toggleArticleInCat('${c.id}', this.checked)" />
          <strong style="font-size:13.5px;">${esc(c.name)}</strong>
        </span>
        <span class="muted">${(c.articleIds || []).length} 篇</span>
      </label>
    `;
    })
    .join('');
}

export function toggleArticleInCat(catId, isIn) {
  const c = getState().categories.find((x) => x.id === catId);
  if (!c) return;
  const artId = curArt().id;
  if (!c.articleIds) c.articleIds = [];
  if (isIn) {
    if (!c.articleIds.includes(artId)) c.articleIds.push(artId);
  } else {
    c.articleIds = c.articleIds.filter((x) => x !== artId);
  }
  c.updatedAt = Date.now();
  saveState();
  renderAssignCatList();
  renderCatalog();
  renderReader();
}

export function quickCreateAndAssignCat() {
  const name = document.getElementById('quickNewCatName').value.trim();
  if (!name) {
    toast('请输入新分类名');
    return;
  }
  getState().categories.push({
    id: 'cat_' + Date.now(),
    name,
    articleIds: [curArt().id],
    updatedAt: Date.now()
  });
  document.getElementById('quickNewCatName').value = '';
  saveState();
  renderAssignCatList();
  renderCatalog();
  renderReader();
  toast(`已新建「${name}」并归入本文`);
}

export async function selectArticle(id, skipConfirm = false) {
  const state = getState();
  const corpusMap = getCorpusMap();
  const cur = curArt();
  const cn = state.notes[cur.id];
  if (!skipConfirm && id !== cur.id && cn && cn.status === 'reading') {
    const ok = await showConfirm({
      title: '专一攻读提醒',
      message: `《${cur.t}》正在攻读中尚未封存。“一篇未毕，不换下篇”——确定先切换去读《${corpusMap[id].t}》吗？`,
      confirmText: '切换篇目',
      cancelText: '继续攻读本篇'
    });
    if (!ok) return;
  }
  state.activeId = id;
  if (corpusMap[id]?.bookId) {
    const bid = corpusMap[id].bookId;
    state.activeBookId = bid;
    if (!state.bookLastArt || typeof state.bookLastArt !== 'object') state.bookLastArt = {};
    state.bookLastArt[bid] = { artId: id, updatedAt: Date.now() };
  }
  const nextNote = getArtNote(id, false);
  state.activeRoundIdx = nextNote ? nextNote.rounds.length - 1 : 0;
  noteFeedFilter = 'all';
  if (reciteBlind) toggleReciteBlind(false);
  const gInp = document.getElementById('s1GuessInput');
  if (gInp) gInp.value = '';
  const pInp = document.getElementById('pracEv');
  if (pInp) pInp.value = '';
  const outBox = document.getElementById('s1OutlineBox');
  if (outBox) outBox.open = false;
  const pracDet = document.getElementById('pracDetails');
  if (pracDet) pracDet.open = false;
  clearPendingQuote();
  hideSelToolbar();
  hideFnPopover();
  hideNotePopover();
  closeMobileDrawers();
  saveState(false);
  requestRenderAll();
  restoreReadPosition(id);
}

export async function selectArticleAtPara(id, paraIdx) {
  await selectArticle(id, true);
  requestAnimationFrame(() => {
    setTimeout(() => scrollToPara(paraIdx), 40);
  });
}

// ==================== PRECISION OFFSET HIGHLIGHTING & SENTENCE MODE ====================
export function parseFootnoteMap(notesArr) {
  const map = {};
  (notesArr || []).forEach((line) => {
    const mStar = line.match(/^[*＊]\s*(.*)/);
    if (mStar) {
      map['*'] = mStar[1];
      return;
    }
    const mNum = line.match(/^〔(\d+)〕\s*(.*)/);
    if (mNum) {
      map[mNum[1]] = mNum[2];
    }
  });
  return map;
}

function formatTextWithHighlightsAndFootnotes(rawText, paraHighlights) {
  const len = rawText.length;
  const marks = new Array(len).fill(null);
  // Render older items first so newer/shorter items sit cleanly on top
  const ordered = (paraHighlights || []).slice().reverse();
  ordered.forEach((h) => {
    if (!h.quote) return;
    const hlColor = h.color || 'none';
    let start = -1;
    let end = -1;
    if (
      typeof h.startOffset === 'number' &&
      typeof h.endOffset === 'number' &&
      h.startOffset >= 0 &&
      h.endOffset <= len &&
      rawText.slice(h.startOffset, h.endOffset) === h.quote
    ) {
      start = h.startOffset;
      end = h.endOffset;
    } else {
      const idx = rawText.indexOf(h.quote);
      if (idx !== -1) {
        start = idx;
        end = idx + h.quote.length;
      }
    }
    if (start !== -1 && end > start) {
      for (let i = start; i < end; i++) {
        marks[i] = { color: hlColor, id: h.id };
      }
    }
  });

  let html = '';
  let i = 0;
  while (i < len) {
    const m = marks[i];
    let j = i + 1;
    while (j < len && marks[j]?.id === m?.id && marks[j]?.color === m?.color) j++;
    const escapedChunk = esc(rawText.slice(i, j)).replace(
      /〔(\d+)〕/g,
      (_, num) =>
        `<span class="fn-ref" data-fn="${num}" onclick="showFnPopover(event, '${num}')">${num}</span>`
    );
    html += m
      ? `<mark class="hl hl-${m.color}" onclick="onMarkClick(event, '${m.id}')">${escapedChunk}</mark>`
      : escapedChunk;
    i = j;
  }
  return html;
}

function computeRawOffsetsFromSelection(paraTextEl, range, rawPara) {
  try {
    // Walk DOM inside paraTextEl to convert Range endpoints to rawPara string offsets
    // (footnote spans `<span class="fn-ref">1</span>` correspond to `〔1〕` in rawPara)
    let rawPos = 0;
    let startOffset = -1;
    let endOffset = -1;

    const walk = (node) => {
      if (node.nodeType === 1 && node.classList?.contains('fn-ref')) {
        const fnRaw = `〔${node.dataset.fn || node.textContent}〕`;
        if (node === range.startContainer || node.contains(range.startContainer)) {
          if (startOffset === -1) startOffset = rawPos;
        }
        rawPos += fnRaw.length;
        if (node === range.endContainer || node.contains(range.endContainer)) {
          endOffset = rawPos;
        }
        return;
      }
      if (node.nodeType === 3) {
        const txt = node.nodeValue || '';
        if (node === range.startContainer) {
          startOffset = rawPos + range.startOffset;
        }
        if (node === range.endContainer) {
          endOffset = rawPos + range.endOffset;
        }
        rawPos += txt.length;
        return;
      }
      for (let i = 0; i < node.childNodes.length; i++) {
        if (node === range.startContainer && i === range.startOffset && startOffset === -1) {
          startOffset = rawPos;
        }
        walk(node.childNodes[i]);
        if (node === range.endContainer && i + 1 === range.endOffset) {
          endOffset = rawPos;
        }
      }
    };

    walk(paraTextEl);
    if (startOffset >= 0 && endOffset > startOffset && endOffset <= rawPara.length) {
      const exact = rawPara.slice(startOffset, endOffset).trim();
      if (exact.length >= 2) {
        const trimLead = rawPara.slice(startOffset, endOffset).indexOf(exact);
        const s = startOffset + trimLead;
        return { text: exact, startOffset: s, endOffset: s + exact.length };
      }
    }
  } catch {}
  return null;
}

export function toggleSentenceMode(forceVal) {
  sentenceMode = typeof forceVal === 'boolean' ? forceVal : !sentenceMode;
  document.getElementById('articleCanvas')?.classList.toggle('sentence-mode', sentenceMode);
  document.getElementById('btnSentenceMode')?.classList.toggle('active-toggle', sentenceMode);
  document.getElementById('mobSentenceBtn')?.classList.toggle('active-toggle', sentenceMode);
  if (sentenceMode) {
    hideSelToolbar();
    toast('已开启逐句勾选模式：轻点任意段落即可选句高亮');
  } else {
    toast('已关闭逐句勾选模式');
  }
}

export function splitParagraphSentences(cleanText) {
  const regex = /[^。！？；?!;]+[。！？；?!;]*(?:[”’」』）)]|〔\d+〕)*/g;
  const result = [];
  let match;
  while ((match = regex.exec(cleanText)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lead = raw.indexOf(trimmed);
    const startOffset = match.index + lead;
    result.push({
      text: trimmed,
      startOffset,
      endOffset: startOffset + trimmed.length
    });
  }
  if (!result.length && cleanText.trim()) {
    result.push({ text: cleanText.trim(), startOffset: 0, endOffset: cleanText.trim().length });
  }
  return result;
}

export function onParagraphClick(ev, paraIdx) {
  if (!sentenceMode) return;
  if (ev.target.closest('button, .fn-ref, mark.hl, .margin-col, .inline-notes, .is-figure')) return;
  if ((curArt()?.b?.[paraIdx] || '').startsWith('![')) return;
  openSentencePicker(paraIdx);
}

export function openSentencePicker(paraIdx) {
  const raw = curArt().b[paraIdx].replace(/^(## |> )/, '');
  const sentences = splitParagraphSentences(raw);
  sentencePickerState = {
    paraIdx,
    raw,
    sentences,
    selected: new Set(sentences.length === 1 ? [0] : [])
  };
  document.getElementById('sentenceModalTitle').textContent = `第 ${paraIdx + 1} 段 · 逐句勾选高亮`;
  document.getElementById('sentNoteInput').value = '';
  document.getElementById('sentColorSelect').value = 'red';
  renderSentencePickerList();
  openModal('sentenceModal');
}

function renderSentencePickerList() {
  if (!sentencePickerState) return;
  const box = document.getElementById('sentenceListBox');
  box.innerHTML = sentencePickerState.sentences
    .map(
      (s, i) => `
      <button type="button" class="sent-chip ${sentencePickerState.selected.has(i) ? 'selected' : ''}" onclick="toggleSentenceSelection(${i})">
        ${esc(s.text)}
      </button>
    `
    )
    .join('');
}

export function toggleSentenceSelection(idx) {
  if (!sentencePickerState) return;
  if (sentencePickerState.selected.has(idx)) sentencePickerState.selected.delete(idx);
  else sentencePickerState.selected.add(idx);
  renderSentencePickerList();
}

export function confirmSentenceHighlight() {
  if (!sentencePickerState) return;
  const pickedIdxs = Array.from(sentencePickerState.selected).sort((a, b) => a - b);
  const noteText = document.getElementById('sentNoteInput').value.trim();
  const color = document.getElementById('sentColorSelect').value;

  if (!pickedIdxs.length && !noteText) {
    toast('请至少轻点选择 1 个句子，或写下批注内容');
    return;
  }

  const n = curNote();
  const r = curRound();
  const timeStr = formatNoteTime();
  const baseTs = Date.now();

  if (!pickedIdxs.length) {
    r.items.unshift({
      id: 'an_' + baseTs,
      time: timeStr,
      date: todayStr(),
      updatedAt: baseTs,
      paraIdx: sentencePickerState.paraIdx,
      quote: '',
      color,
      text: noteText
    });
  } else {
    // Group contiguous selected sentences into clean spans
    const groups = [];
    let curGroup = [pickedIdxs[0]];
    for (let i = 1; i < pickedIdxs.length; i++) {
      if (pickedIdxs[i] === pickedIdxs[i - 1] + 1) {
        curGroup.push(pickedIdxs[i]);
      } else {
        groups.push(curGroup);
        curGroup = [pickedIdxs[i]];
      }
    }
    groups.push(curGroup);

    groups.forEach((g, gi) => {
      const first = sentencePickerState.sentences[g[0]];
      const last = sentencePickerState.sentences[g[g.length - 1]];
      const quote = sentencePickerState.raw.slice(first.startOffset, last.endOffset);
      const ts = baseTs + gi;
      r.items.unshift({
        id: 'an_' + ts,
        time: timeStr,
        date: todayStr(),
        updatedAt: ts,
        paraIdx: sentencePickerState.paraIdx,
        quote,
        startOffset: first.startOffset,
        endOffset: last.endOffset,
        color,
        text: gi === 0 ? noteText : ''
      });
    });
  }

  n.updatedAt = Date.now();
  if (n.status === 'todo') n.status = 'reading';
  expandNoteCat(color);
  markDateActive();
  closeModal('sentenceModal');
  sentencePickerState = null;
  saveState();
  requestRenderAll();
  toast('已保存逐句高亮与批注');
}

function getAdjacentArticles(artId) {
  const state = getState();
  const corpusMap = getCorpusMap();
  const cur = corpusMap[artId];
  const bookArts = cur?.bookId ? getArticlesByBook(cur.bookId) : getCorpus();
  let list = [];
  if (state.catalogMode === 'custom') {
    const cat = state.categories.find((c) => (c.articleIds || []).includes(artId));
    if (cat) {
      list = (cat.articleIds || []).map((id) => corpusMap[id]).filter(Boolean);
    }
  } else if (state.volFilter && state.volFilter !== '全部') {
    list = bookArts.filter((a) => a.v === state.volFilter);
  }
  if (!list.length || !list.some((a) => a.id === artId)) {
    list = bookArts;
  }
  const idx = list.findIndex((a) => a.id === artId);
  return {
    prevArt: idx > 0 ? list[idx - 1] : null,
    nextArt: idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null
  };
}

// ==================== READER RENDERING ====================
function renderColorDots(itemId, curColor, popParaIdx) {
  const cur = curColor || 'none';
  const opts = [
    ['red', '要害（红 · 核心论断）'],
    ['blue', '质疑（蓝 · 批驳划界）'],
    ['yellow', '切己（黄 · 照镜联想）'],
    ['none', '释义（灰 · 概念扫障）']
  ];
  const pArg = typeof popParaIdx === 'number' ? popParaIdx : -1;
  return `<span class="c-dots" title="点击随时切换标记分类">${opts
    .map(
      ([c, lbl]) =>
        `<button type="button" class="c-dot cd-${c} ${cur === c ? 'active' : ''}" title="换为：${lbl}" onclick="event.stopPropagation(); changeNoteColor('${itemId}', '${c}', ${pArg})"></button>`
    )
    .join('')}</span>`;
}

export function changeNoteColor(id, newColor, popParaIdx) {
  const target = findNoteItem(id);
  if (!target) return;
  const nowTs = Date.now();
  target.color = newColor;
  target.updatedAt = nowTs;
  curNote().updatedAt = nowTs;
  saveState();
  renderReader();
  renderRightPane();
  if (
    typeof popParaIdx === 'number' &&
    popParaIdx >= 0 &&
    document.getElementById('notePopover').classList.contains('show')
  ) {
    refreshNotePopoverContent(popParaIdx);
  }
  const names = {
    red: '要害（红）',
    blue: '质疑（蓝）',
    yellow: '切己（黄）',
    none: '释义（灰 · 虚线下划线）'
  };
  toast(`已切换分类：${names[newColor] || newColor}`);
}

export function setNoteDisplayMode(mode) {
  getState().noteDisplayMode = mode;
  saveState(true);
  hideNotePopover();
  renderReader();
  const tips = {
    bubble: '气泡模式：正文纯净连贯，点击段右徽标或高亮文字原地查看',
    margin: '旁批模式：仿古籍/Docs 边栏左右对照',
    below: '段下模式：批注直接展开在对应段落下方'
  };
  toast(tips[mode] || '已切换批注显示方式');
}

export function renderReader() {
  const a = curArt();
  if (!a) return;
  const state = getState();
  const n = getArtNote(a.id, false);
  const prefMode = state.noteDisplayMode || 'margin';
  const mode = window.innerWidth <= 820 && prefMode === 'margin' ? 'bubble' : prefMode;
  document
    .querySelectorAll('#noteModeSeg button')
    .forEach((b) => b.classList.toggle('active', b.dataset.nm === mode));
  const fnMap = parseFootnoteMap(a.n);

  const headings = [];
  a.b.forEach((p, idx) => {
    if (p.startsWith('## ')) headings.push({ idx, text: p.slice(3) });
  });
  const sj = document.getElementById('sectionJump');
  if (headings.length > 0) {
    sj.style.display = 'inline-block';
    sj.innerHTML =
      `<option value="">章节跳转（${headings.length} 节）</option>` +
      headings.map((h) => `<option value="p-${h.idx}">${esc(h.text.slice(0, 24))}</option>`).join('');
  } else {
    sj.style.display = 'none';
  }

  const byPara = {};
  if (n && n.rounds) {
    n.rounds.forEach((rd, rIdx) => {
      (rd.items || []).forEach((it) => {
        if (typeof it.paraIdx === 'number' && it.paraIdx >= 0) {
          if (!byPara[it.paraIdx]) byPara[it.paraIdx] = [];
          byPara[it.paraIdx].push({ ...it, roundNum: rd.round, rIdx });
        }
      });
    });
  }

  const titleStar = fnMap['*']
    ? `<span class="fn-ref" onclick="showFnPopover(event, '*')" title="点击查看原书题解">题解</span>`
    : '';
  const artCats = getArticleCategories(a.id);
  const catBadgesHtml = artCats
    .map(
      (c) =>
        `<span class="badge b-purple" style="cursor:pointer;" onclick="openAssignCatModal()">${esc(c.name)}</span>`
    )
    .join('');

  const canvas = document.getElementById('articleCanvas');
  canvas.classList.toggle('mode-margin', mode === 'margin');
  canvas.classList.toggle('sentence-mode', sentenceMode);
  const paneCenter = document.querySelector('.pane-center');
  if (paneCenter) paneCenter.classList.toggle('mode-margin', mode === 'margin');

  const rdDot = (rIdx) => `<span class="rd-dot ${rIdx === 0 ? 'r1' : rIdx === 1 ? 'r2' : 'r3'}"></span>`;

  const bodyHtml = a.b
    .map((raw, idx) => {
      const pNotes = byPara[idx] || [];
      const textNotes = pNotes.filter((x) => x.text && x.text.trim());
      let kindCls = 'para-text';
      let cleanText = raw;

      if (raw.startsWith('## ')) {
        cleanText = raw.slice(3);
        return `<div class="para-wrap is-heading" id="p-${idx}" data-pidx="${idx}">
        <div class="para-heading">${formatTextWithHighlightsAndFootnotes(cleanText, pNotes)}</div>
      </div>`;
      }
      const imgMatch = raw.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) {
        const [, imgAlt, imgUrl] = imgMatch;
        const safeUrl = esc(imgUrl);
        const safeAlt = esc(imgAlt || '原书插图');
        return `<div class="para-wrap is-figure" id="p-${idx}" data-pidx="${idx}">
        <figure class="para-figure">
          <img src="${safeUrl}" alt="${safeAlt}" loading="lazy" onclick="openImgLightbox('${safeUrl}', '${safeAlt}')" />
          <figcaption>${safeAlt} · 点击放大</figcaption>
        </figure>
      </div>`;
      }
      if (raw.startsWith('> ')) {
        kindCls = 'para-quote';
        cleanText = raw.slice(2);
      }
      const innerHtml = formatTextWithHighlightsAndFootnotes(cleanText, pNotes);

      const hasRed = pNotes.some((x) => x.color === 'red');
      const showBubbleBadge = mode === 'bubble' && pNotes.length > 0;
      const inlineBubbleHtml = showBubbleBadge
        ? `<button type="button" class="para-note-inline ${hasRed ? 'has-red' : ''}" title="查看本段 ${pNotes.length} 条划线/批注" onclick="showNotePopover(event, ${idx})">${icon('message', 'ic-sm')}<span>${pNotes.length}</span></button>`
        : '';

      const actHtml = `<div class="para-act">
      <button class="para-act-btn" title="给这一段写眉批" onclick="annotateParagraph(${idx})">${icon('pen', 'ic-sm')}</button>
    </div>`;

      if (mode === 'margin') {
        const marginHtml = pNotes.length
          ? `<div class="margin-col has-items">${pNotes
              .map((it) => {
                const cCls = 'c-' + (it.color || 'none');
                const isHlOnly = !(it.text && it.text.trim());
                return `<div class="margin-card ${cCls} ${isHlOnly ? 'hl-only' : ''}" onclick="focusNoteItem('${it.id}')">
              <div class="between" style="margin-bottom:4px; gap:4px;">
                <span class="flex" style="font-size:11px; color:var(--ink-3); font-weight:600; gap:4px;">${rdDot(it.rIdx)}第${it.roundNum}读</span>
                ${renderColorDots(it.id, it.color)}
              </div>
              ${it.quote ? `<div class="margin-card-quote">「${esc(it.quote.slice(0, 26))}${it.quote.length > 26 ? '…' : ''}」</div>` : ''}
              <div style="white-space:pre-wrap;">${isHlOnly ? `<span class="muted" style="cursor:pointer;" onclick="event.stopPropagation(); editNoteText('${it.id}')">（仅划线，点此补写眉批…）</span>` : esc(it.text)}</div>
              <div class="flex" style="justify-content:flex-end; margin-top:4px; gap:2px;">
                <button class="btn btn-xs btn-ghost" style="padding:1px 5px;" onclick="event.stopPropagation(); editNoteText('${it.id}')">改</button>
                <button class="btn btn-xs btn-ghost" style="padding:1px 5px;" onclick="event.stopPropagation(); deleteNoteItem('${it.id}', ${it.rIdx})">删</button>
              </div>
            </div>`;
              })
              .join('')}</div>`
          : '<div class="margin-col"></div>';

        return `
        <div class="para-wrap" id="p-${idx}" data-pidx="${idx}" onclick="onParagraphClick(event, ${idx})">
          <div class="para-main">
            ${actHtml}
            <div class="${kindCls}" data-pidx="${idx}">${innerHtml}</div>
          </div>
          ${marginHtml}
        </div>
      `;
      }

      const inlineNotesHtml =
        mode === 'below' && textNotes.length
          ? `<div class="inline-notes">${textNotes
              .map((it) => {
                const cCls = 'c-' + (it.color || 'none');
                return `<div class="inline-note ${cCls}">
            <div style="flex:1; min-width:0;">
              <div class="between" style="margin-bottom:3px;">
                <span class="inline-note-quote flex" style="margin-bottom:0; gap:4px;">${rdDot(it.rIdx)}${it.quote ? `第${it.roundNum}读 批「${esc(it.quote.slice(0, 32))}${it.quote.length > 32 ? '…' : ''}」` : `第${it.roundNum}读 段落眉批`}</span>
                ${renderColorDots(it.id, it.color)}
              </div>
              <div>${esc(it.text)}</div>
            </div>
            <div class="flex" style="gap:2px;">
              <button class="btn btn-xs btn-ghost" onclick="editNoteText('${it.id}')">改</button>
              <button class="btn btn-xs btn-ghost" onclick="deleteNoteItem('${it.id}', ${it.rIdx})">删</button>
            </div>
          </div>`;
              })
              .join('')}</div>`
          : '';

      return `
      <div class="para-wrap" id="p-${idx}" data-pidx="${idx}" onclick="onParagraphClick(event, ${idx})">
        ${actHtml}
        <div class="${kindCls}" data-pidx="${idx}">${innerHtml}${inlineBubbleHtml}</div>
        ${inlineNotesHtml}
      </div>
    `;
    })
    .join('');

  const endnotesHtml =
    a.n && a.n.length
      ? `<div class="endnotes-box">
        <details>
          <summary>${icon('book', 'ic-sm')} 原书文末注释（共 ${a.n.length} 条 · 正文中点击蓝色角标也可原地弹窗查看）</summary>
          <div style="margin-top:10px;">${a.n.map((line) => `<div class="endnotes-item">${esc(line)}</div>`).join('')}</div>
        </details>
      </div>`
      : '';

  const { prevArt, nextArt } = getAdjacentArticles(a.id);
  const pagerHtml =
    prevArt || nextArt
      ? `<nav class="art-pager" aria-label="相邻篇目导航">
        ${
          prevArt
            ? `<button type="button" class="art-pager-btn" onclick="selectArticle('${prevArt.id}')">
              <span class="art-pager-dir">${icon('chevron-left', 'ic-sm')}上一篇</span>
              <span class="art-pager-title">《${esc(prevArt.t)}》</span>
            </button>`
            : '<div></div>'
        }
        ${
          nextArt
            ? `<button type="button" class="art-pager-btn next" onclick="selectArticle('${nextArt.id}')">
              <span class="art-pager-dir">下一篇${icon('chevron-right', 'ic-sm')}</span>
              <span class="art-pager-title">《${esc(nextArt.t)}》</span>
            </button>`
            : '<div></div>'
        }
      </nav>`
      : '';

  const charCount = (a.b || []).reduce((sum, raw) => {
    if (!raw || /^!\[[^\]]*\]\([^)]+\)$/.test(raw)) return sum;
    return sum + raw.replace(/^(## |> )/, '').replace(/〔\d+〕/g, '').replace(/\s+/g, '').length;
  }, 0);
  const estMins = Math.max(1, Math.round(charCount / 420));

  canvas.innerHTML = `
    <div class="sentence-mode-hint">
      <span>${icon('list-checks', 'ic-sm')} 逐句勾选模式已开启：轻点任意段落即可按句高亮写眉批，避免与系统复制菜单冲突</span>
      <button class="btn btn-xs" onclick="toggleSentenceMode(false)">退出逐句</button>
    </div>
    <div class="art-header">
      <h1 class="art-title">${esc(a.t)}${titleStar}</h1>
      ${a.d ? `<div class="art-date">（${esc(a.d)}）</div>` : ''}
      <div class="art-meta-bar">
        ${a.bookTitle ? `<span class="badge b-blue">《${esc(a.bookTitle)}》</span>` : ''}
        <span class="badge b-amber">${esc(a.v)}</span>
        ${a.p && a.p !== a.v ? `<span class="badge b-green">${esc(a.p)}</span>` : ''}
        <span class="badge b-red">已画圈 ${sealedCount(a.id)} 轮</span>
        <span class="badge b-muted">约 ${estMins} 分钟 · ${charCount.toLocaleString()} 字</span>
        ${catBadgesHtml}
      </div>
    </div>
    ${bodyHtml}
    ${endnotesHtml}
    ${pagerHtml}
  `;
}

// ==================== POPOVERS & TEXT SELECTION ====================
export function refreshNotePopoverContent(paraIdx, focusItemId) {
  if (focusItemId !== undefined) {
    activePopFilterItemId = focusItemId || null;
  }
  const a = curArt();
  const n = getArtNote(a.id, false);
  const allItems = [];
  if (n && n.rounds) {
    n.rounds.forEach((rd, rIdx) => {
      (rd.items || []).forEach((it) => {
        if (it.paraIdx === paraIdx) allItems.push({ ...it, roundNum: rd.round, rIdx });
      });
    });
  }
  if (!allItems.length) {
    hideNotePopover();
    return false;
  }

  let items = allItems;
  const isSingle = !!activePopFilterItemId;
  if (isSingle) {
    const matched = allItems.filter((it) => it.id === activePopFilterItemId);
    if (!matched.length) {
      hideNotePopover();
      return false;
    }
    items = matched;
  }

  document.getElementById('notePopTitle').textContent = isSingle
    ? `划词批注 · 第 ${paraIdx + 1} 段`
    : `第 ${paraIdx + 1} 段批注（${allItems.length} 条）`;
  document.getElementById('notePopAddBtn').onclick = () => {
    hideNotePopover();
    annotateParagraph(paraIdx);
  };

  let toggleBtnHtml = '';
  if (isSingle && allItems.length > 1) {
    toggleBtnHtml = `<div style="margin-top:8px; text-align:center;">
      <button type="button" class="btn btn-xs btn-soft" style="width:100%; justify-content:center;" onclick="event.stopPropagation(); refreshNotePopoverContent(${paraIdx}, null)">查看本段全部批注（${allItems.length} 条）</button>
    </div>`;
  } else if (
    !isSingle &&
    activePopOriginItemId &&
    allItems.length > 1 &&
    allItems.some((x) => x.id === activePopOriginItemId)
  ) {
    toggleBtnHtml = `<div style="margin-top:8px; text-align:center;">
      <button type="button" class="btn btn-xs" style="width:100%; justify-content:center;" onclick="event.stopPropagation(); refreshNotePopoverContent(${paraIdx}, '${activePopOriginItemId}')">收起，只看当前划词</button>
    </div>`;
  }

  document.getElementById('notePopBody').innerHTML =
    items
      .map(
        (it) => `
    <div class="note-pop-item c-${it.color || 'none'}">
      <div class="between" style="margin-bottom:4px;">
        <span class="muted">第${it.roundNum}读 · ${esc(it.time)}</span>
        ${renderColorDots(it.id, it.color, paraIdx)}
      </div>
      ${it.quote ? `<div class="margin-card-quote">“${esc(it.quote)}”</div>` : ''}
      <div style="white-space:pre-wrap;">${it.text ? esc(it.text) : '<span class="muted">（仅划线，点“改文字”可补写眉批）</span>'}</div>
      <div class="flex" style="justify-content:flex-end; margin-top:5px; gap:3px;">
        <button class="btn btn-xs btn-ghost" onclick="event.stopPropagation(); hideNotePopover(); editNoteText('${it.id}');">改文字</button>
        <button class="btn btn-xs btn-ghost" onclick="event.stopPropagation(); hideNotePopover(); focusNoteItem('${it.id}', true);">右侧定位</button>
        <button class="btn btn-xs btn-ghost" onclick="event.stopPropagation(); deleteNoteItem('${it.id}', ${it.rIdx}); refreshNotePopoverContent(${paraIdx});">删</button>
      </div>
    </div>
  `
      )
      .join('') + toggleBtnHtml;

  clampPopoverInViewport(document.getElementById('notePopover'));
  return true;
}

export function showNotePopover(ev, paraIdx, focusItemId = null) {
  ev.stopPropagation();
  hideFnPopover();
  activePopOriginItemId = focusItemId || null;
  if (!refreshNotePopoverContent(paraIdx, focusItemId)) return;

  const pop = document.getElementById('notePopover');
  pop.classList.add('show');
  const rect = ev.target.getBoundingClientRect();
  const pw = pop.offsetWidth || Math.min(390, window.innerWidth - 24);
  positionPopover(pop, rect, focusItemId ? rect.left : rect.left - pw + 40);
}

export function hideNotePopover() {
  activePopFilterItemId = null;
  activePopOriginItemId = null;
  document.getElementById('notePopover')?.classList.remove('show');
}

export function jumpToSection(elId) {
  if (!elId) return;
  const target = document.getElementById(elId);
  if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function showFnPopover(ev, key) {
  ev.stopPropagation();
  const a = curArt();
  const fnMap = parseFootnoteMap(a.n);
  const text = fnMap[key];
  if (!text) {
    toast('未找到对应注释');
    return;
  }
  const pop = document.getElementById('fnPopover');
  document.getElementById('fnPopTitle').textContent =
    key === '*' ? `《${a.t}》原书题解` : `原书注释 〔${key}〕`;
  document.getElementById('fnPopBody').textContent = text;
  pop.classList.add('show');
  const rect = ev.target.getBoundingClientRect();
  positionPopover(pop, rect, rect.left);
}

export function hideFnPopover() {
  document.getElementById('fnPopover')?.classList.remove('show');
}

export function onMarkClick(ev, id) {
  ev.stopPropagation();
  const paraWrap = ev.target.closest('.para-wrap');
  if (paraWrap) showNotePopover(ev, parseInt(paraWrap.dataset.pidx, 10), id);
  focusNoteItem(id);
}

function checkTextSelection() {
  if (sentenceMode) {
    hideSelToolbar();
    return;
  }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) {
    hideSelToolbar();
    return;
  }
  const txt = sel.toString().trim();
  if (txt.length < 2) {
    hideSelToolbar();
    return;
  }
  const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
  const paraWrap = anchorEl?.closest?.('.para-wrap');
  if (!paraWrap) {
    hideSelToolbar();
    return;
  }

  const paraIdx = parseInt(paraWrap.dataset.pidx, 10);
  const rawPara = curArt().b[paraIdx].replace(/^(## |> )/, '');
  const paraTextEl = paraWrap.querySelector('.para-text, .para-quote, .para-heading');
  const range = sel.getRangeAt(0);
  const exactRange = paraTextEl ? computeRawOffsetsFromSelection(paraTextEl, range, rawPara) : null;

  if (exactRange) {
    activeSelection = {
      paraIdx,
      text: exactRange.text,
      startOffset: exactRange.startOffset,
      endOffset: exactRange.endOffset
    };
  } else {
    let cleanSel = txt.replace(/\n+/g, '');
    if (!rawPara.includes(cleanSel)) cleanSel = cleanSel.replace(/\s+/g, '');
    const idx = rawPara.indexOf(cleanSel);
    activeSelection = {
      paraIdx,
      text: cleanSel,
      startOffset: idx >= 0 ? idx : undefined,
      endOffset: idx >= 0 ? idx + cleanSel.length : undefined
    };
  }

  const rect = range.getBoundingClientRect();
  const bar = document.getElementById('selToolbar');
  const touchMode = isTouchDevice() && window.innerWidth <= 820;
  bar.classList.toggle('touch-dock', touchMode);
  if (!touchMode) {
    bar.style.left =
      Math.max(175, Math.min(window.innerWidth - 175, rect.left + rect.width / 2)) + 'px';
    bar.style.top = Math.max(70, rect.top) + 'px';
  }
  bar.classList.add('show');
}

export function hideSelToolbar() {
  document.getElementById('selToolbar')?.classList.remove('show');
}

export function quickHighlight(color) {
  if (!activeSelection) return;
  const n = curNote();
  const r = curRound();
  const nowTs = Date.now();
  const item = {
    id: 'an_' + nowTs,
    time: formatNoteTime(),
    date: todayStr(),
    updatedAt: nowTs,
    paraIdx: activeSelection.paraIdx,
    quote: activeSelection.text,
    color,
    text: ''
  };
  if (typeof activeSelection.startOffset === 'number') {
    item.startOffset = activeSelection.startOffset;
    item.endOffset = activeSelection.endOffset;
  }
  r.items.unshift(item);
  n.updatedAt = nowTs;
  if (n.status === 'todo') n.status = 'reading';
  expandNoteCat(color);
  markDateActive();
  window.getSelection().removeAllRanges();
  hideSelToolbar();
  saveState();
  requestRenderAll();
  toast({ red: '已标为要害', blue: '已标为质疑', yellow: '已标为切己', none: '已标为释义' }[color] || '已划线');
}

export function highlightAndAnnotate(presetColor) {
  if (!activeSelection) return;
  setPendingQuote(
    activeSelection.paraIdx,
    activeSelection.text,
    activeSelection.startOffset,
    activeSelection.endOffset
  );
  if (presetColor) {
    const sel = document.getElementById('inColor');
    if (sel) sel.value = presetColor;
  }
  onInColorChange();
  window.getSelection().removeAllRanges();
  hideSelToolbar();
  if (focusMode) toggleFocusMode(false);
  expandStepCard('s2');
  if (window.innerWidth <= 960) openMobileDrawer('right');
  setTimeout(() => {
    const box = document.getElementById('inNote');
    box.focus();
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 120);
}

export function annotateParagraph(paraIdx) {
  const raw = curArt().b[paraIdx].replace(/^(## |> )/, '');
  setPendingQuote(paraIdx, '');
  document.getElementById('pendingQuoteTxt').textContent =
    `批注第 ${paraIdx + 1} 段：「${raw.slice(0, 26)}${raw.length > 26 ? '…' : ''}」`;
  if (focusMode) toggleFocusMode(false);
  expandStepCard('s2');
  if (window.innerWidth <= 960) openMobileDrawer('right');
  setTimeout(() => document.getElementById('inNote').focus(), 120);
}

function setPendingQuote(paraIdx, quote, startOffset, endOffset) {
  pendingQuote = { paraIdx, quote, startOffset, endOffset };
  document.getElementById('pendingQuoteBar').style.display = 'flex';
  document.getElementById('pendingQuoteTxt').textContent = quote
    ? `批注划线：「${quote.slice(0, 32)}${quote.length > 32 ? '…' : ''}」`
    : `关联第 ${paraIdx + 1} 段`;
}

export function clearPendingQuote() {
  pendingQuote = null;
  const bar = document.getElementById('pendingQuoteBar');
  if (bar) bar.style.display = 'none';
}

export function askAiOnSelection() {
  if (!activeSelection) return;
  const txt = activeSelection.text;
  window.getSelection().removeAllRanges();
  hideSelToolbar();
  openSwitchBrainModal(txt);
}

export function onInColorChange() {
  const bar = document.getElementById('ctChipBar');
  const sel = document.getElementById('inColor');
  if (!bar || !sel) return;
  const isDoubt = sel.value === 'blue';
  bar.style.display = isDoubt ? 'flex' : 'none';
  if (isDoubt && !bar.dataset.ready) {
    bar.dataset.ready = '1';
    bar.innerHTML =
      `<span class="ct-chip-lbl">${icon('shield', 'ic-sm')}审辨6问</span>` +
      CRITICAL_QUESTIONS.map(
        (q) =>
          `<button type="button" class="ct-chip-btn" title="${esc(q.title + ' — ' + q.hint)}" onclick="insertCriticalStarter('${q.id}')">${esc(q.short)}</button>`
      ).join('');
  }
}

export function insertCriticalStarter(qId) {
  const q = CRITICAL_QUESTIONS.find((x) => x.id === qId);
  const box = document.getElementById('inNote');
  if (!q || !box) return;
  const cur = box.value.trim();
  box.value = cur ? `${cur}\n${q.starter}` : q.starter;
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
  autoGrowTextarea(box, 56, 200);
}

export function toggleStepCard(stepKey, forceCollapsed) {
  const state = getState();
  if (!state.collapsedSteps || typeof state.collapsedSteps !== 'object') {
    state.collapsedSteps = {};
  }
  const next = typeof forceCollapsed === 'boolean' ? forceCollapsed : !state.collapsedSteps[stepKey];
  state.collapsedSteps[stepKey] = next;
  updateStepSummaries();
  applyStepCollapsedUI();
  if (!next) autoGrowRightTextareas();
  saveState(true);
}

function expandStepCard(stepKey) {
  const state = getState();
  if (state.collapsedSteps && state.collapsedSteps[stepKey]) {
    toggleStepCard(stepKey, false);
  }
}

function applyStepCollapsedUI() {
  const collapsed = getState().collapsedSteps || {};
  [
    ['s1', 'stepCard1'],
    ['s2', 'stepCard2'],
    ['s3', 'stepCard3'],
    ['s4', 'stepCard4']
  ].forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const isCollapsed = !!collapsed[k];
    el.classList.toggle('collapsed', isCollapsed);
    const btn = el.querySelector('.step-toggle');
    if (btn) btn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
  });
}

function updateStepSummaries(nArg, rArg, gItemsArg, allRoundItemsArg) {
  const n = nArg || (curArt() ? curNote() : null);
  const r = rArg || (n ? curRound() : null);
  if (!n || !r) return;
  const gItems = gItemsArg || getGuessItemsView(r);
  const allRoundItems = allRoundItemsArg || r.items || [];

  const s1Parts = [];
  if (gItems.length) s1Parts.push(`${gItems.length} 问`);
  if ((r.bg || '').trim()) s1Parts.push('已填坐标');
  const sum1 = document.getElementById('stepSum1');
  if (sum1) sum1.textContent = s1Parts.join(' · ');

  const sum2 = document.getElementById('stepSum2');
  if (sum2) sum2.textContent = allRoundItems.length ? `${allRoundItems.length} 条` : '';

  const sum3 = document.getElementById('stepSum3');
  if (sum3) sum3.textContent = (r.groupNotes || '').trim() ? '已记' : '';

  const sum4 = document.getElementById('stepSum4');
  if (sum4) {
    sum4.textContent = r.sealed ? '已画圈' : (n.move || '').trim() ? '待画圈' : '';
  }
}

const NOTE_CAT_META = [
  { key: 'red', label: '要害', sub: '核心论断' },
  { key: 'blue', label: '质疑', sub: '批驳划界' },
  { key: 'yellow', label: '切己', sub: '照镜联想' },
  { key: 'none', label: '释义', sub: '概念扫障' }
];

function normalizeNoteCat(color) {
  return color === 'red' || color === 'blue' || color === 'yellow' ? color : 'none';
}

function updateNoteFoldAllBtn() {
  const btn = document.getElementById('anFoldAllBtn');
  if (!btn) return;
  const groups = Array.from(document.querySelectorAll('#anFeed .an-group[data-cat]'));
  const allCollapsed = groups.length > 0 && groups.every((g) => g.classList.contains('collapsed'));
  btn.textContent = allCollapsed ? '全展开' : '全收起';
}

export function toggleNoteCat(catKey, forceCollapsed) {
  const key = normalizeNoteCat(catKey);
  const state = getState();
  if (!state.collapsedNoteCats || typeof state.collapsedNoteCats !== 'object') {
    state.collapsedNoteCats = {};
  }
  const next = typeof forceCollapsed === 'boolean' ? forceCollapsed : !state.collapsedNoteCats[key];
  state.collapsedNoteCats[key] = next;
  const grp = document.querySelector(`#anFeed .an-group[data-cat="${key}"]`);
  if (grp) {
    grp.classList.toggle('collapsed', next);
    const head = grp.querySelector('.an-group-head');
    if (head) head.setAttribute('aria-expanded', next ? 'false' : 'true');
  }
  updateNoteFoldAllBtn();
  saveState(true);
}

export function toggleAllNoteCats() {
  const groups = Array.from(document.querySelectorAll('#anFeed .an-group[data-cat]'));
  if (!groups.length) return;
  const state = getState();
  if (!state.collapsedNoteCats || typeof state.collapsedNoteCats !== 'object') {
    state.collapsedNoteCats = {};
  }
  const nextCollapsed = !groups.every((g) => g.classList.contains('collapsed'));
  groups.forEach((g) => {
    const k = g.dataset.cat;
    state.collapsedNoteCats[k] = nextCollapsed;
    g.classList.toggle('collapsed', nextCollapsed);
    const head = g.querySelector('.an-group-head');
    if (head) head.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
  });
  updateNoteFoldAllBtn();
  saveState(true);
}

function expandNoteCat(color) {
  const key = normalizeNoteCat(color);
  const state = getState();
  if (state.collapsedNoteCats && state.collapsedNoteCats[key]) {
    toggleNoteCat(key, false);
  }
}

export function setNoteFeedFilter(f) {
  noteFeedFilter = f || 'all';
  if (noteFeedFilter === 'red' || noteFeedFilter === 'blue' || noteFeedFilter === 'yellow' || noteFeedFilter === 'none') {
    expandNoteCat(noteFeedFilter);
  }
  renderRightPane();
}

function autoGrowTextarea(el, minH = 56, maxH = 240) {
  if (!el) return;
  if (!el.value.trim()) {
    el.style.height = minH + 'px';
    return;
  }
  el.style.height = 'auto';
  el.style.height = Math.min(maxH, Math.max(minH, el.scrollHeight + 2)) + 'px';
}

const DEFAULT_PRAC_TAGS = ['管用 · 跑通了', '部分有效 · 需微调', '失灵 · 踩到边界'];

function autoGrowRightTextareas() {
  autoGrowTextarea(document.getElementById('s1Bg'), 72, 180);
  autoGrowTextarea(document.getElementById('s1GuessInput'), 40, 120);
  autoGrowTextarea(document.getElementById('s3Notes'), 76, 260);
  autoGrowTextarea(document.getElementById('s4Move'), 76, 260);
  autoGrowTextarea(document.getElementById('s4Trigger'), 56, 180);
  autoGrowTextarea(document.getElementById('s4Beads'), 40, 140);
  autoGrowTextarea(document.getElementById('pracEv'), 56, 220);
}

function getGuessItemsView(r) {
  if (Array.isArray(r.guessItems)) return r.guessItems;
  const raw = (r.guess || '').trim();
  if (!raw) return [];
  return raw
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:\d+[.、)）]|[-•*])\s*/, '').trim())
    .filter(Boolean)
    .map((text, idx) => ({
      id: `q_legacy_${r.round || 1}_${idx}`,
      text,
      done: false,
      updatedAt: Number(r.updatedAt || 0)
    }));
}

function ensureMutableGuessItems(r) {
  if (!Array.isArray(r.guessItems)) {
    r.guessItems = getGuessItemsView(r);
  }
  return r.guessItems;
}

function syncGuessTextFromItems(r) {
  const arr = Array.isArray(r.guessItems) ? r.guessItems : [];
  r.guess = arr
    .map(
      (it, i) =>
        `${i + 1}. ${it.text}${it.answer && it.answer.trim() ? `\n   答：${it.answer.trim()}` : ''}`
    )
    .join('\n');
}

export function onGuessInput() {
  autoGrowTextarea(document.getElementById('s1GuessInput'), 40, 120);
}

export function addGuessItem() {
  const inp = document.getElementById('s1GuessInput');
  const txt = (inp?.value || '').trim();
  if (!txt) {
    toast('请输入 1 个读前想搞懂的问题');
    inp?.focus();
    return;
  }
  const n = curNote();
  const r = curRound();
  const items = ensureMutableGuessItems(r);
  const nowTs = Date.now();
  items.push({ id: 'q_' + nowTs, text: txt, answer: '', done: false, updatedAt: nowTs });
  syncGuessTextFromItems(r);
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  if (n.status === 'todo') n.status = 'reading';
  if (inp) {
    inp.value = '';
    autoGrowTextarea(inp, 40, 120);
  }
  saveState();
  renderRightPane();
}

export async function answerGuessItem(qid) {
  const n = curNote();
  const r = curRound();
  const items = ensureMutableGuessItems(r);
  const target = items.find((x) => x.id === qid);
  if (!target) return;
  const nv = await showPrompt({
    title: '读后作答（SQ3R 复述闭环）',
    label: `问：${target.text}`,
    value: target.answer || '',
    placeholder: '合上原文，用自己的话简答这个问题…（Ctrl+Enter 保存，填完自动勾选）',
    multiline: true,
    confirmText: '保存回答'
  });
  if (nv === null) return;
  const clean = nv.trim();
  const nowTs = Date.now();
  target.answer = clean;
  if (clean) target.done = true;
  target.updatedAt = nowTs;
  syncGuessTextFromItems(r);
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  if (n.status === 'todo' && clean) n.status = 'reading';
  markDateActive();
  saveState();
  renderRightPane();
  toast(clean ? '已记下你的读后作答' : '已清空该题回答');
}

export function toggleGuessItem(qid, checked) {
  const n = curNote();
  const r = curRound();
  const items = ensureMutableGuessItems(r);
  const target = items.find((x) => x.id === qid);
  if (!target) return;
  const nowTs = Date.now();
  target.done = !!checked;
  target.updatedAt = nowTs;
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  saveState();
  renderRightPane();
}

export async function editGuessItem(qid) {
  const n = curNote();
  const r = curRound();
  const items = ensureMutableGuessItems(r);
  const target = items.find((x) => x.id === qid);
  if (!target) return;
  const nv = await showPrompt({
    title: '修改读前立问',
    label: '问题内容',
    value: target.text || '',
    placeholder: '写下想搞懂的问题…（Ctrl+Enter 保存）',
    multiline: true,
    confirmText: '保存修改'
  });
  if (nv === null) return;
  const clean = nv.trim();
  if (!clean) {
    toast('问题不能为空');
    return;
  }
  const nowTs = Date.now();
  target.text = clean;
  target.updatedAt = nowTs;
  syncGuessTextFromItems(r);
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  saveState();
  renderRightPane();
  toast('问题已更新');
}

export function deleteGuessItem(qid) {
  const state = getState();
  const artId = curArt().id;
  const rIdx = state.activeRoundIdx;
  const n = curNote();
  const r = curRound();
  const items = ensureMutableGuessItems(r);
  const pos = items.findIndex((x) => x.id === qid);
  if (pos === -1) return;
  const removed = JSON.parse(JSON.stringify(items[pos]));
  items.splice(pos, 1);
  markDeletedId(qid);
  syncGuessTextFromItems(r);
  const nowTs = Date.now();
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  saveState();
  renderRightPane();
  toast('已删除立问', {
    actionLabel: '撤销',
    onAction: () => {
      const targetNote = getArtNote(artId, true);
      const targetRd = targetNote.rounds[rIdx];
      if (!targetRd) return;
      unmarkDeletedId(removed.id);
      const arr = ensureMutableGuessItems(targetRd);
      arr.splice(Math.min(pos, arr.length), 0, removed);
      syncGuessTextFromItems(targetRd);
      targetRd.updatedAt = Date.now();
      targetNote.updatedAt = Date.now();
      saveState();
      renderRightPane();
      toast('已恢复立问');
    }
  });
}

function renderPracResOptions(selectedVal) {
  const sel = document.getElementById('pracRes');
  if (!sel) return;
  const custom = Array.isArray(getState().customPracTags) ? getState().customPracTags : [];
  const allTags = [...DEFAULT_PRAC_TAGS, ...custom.filter((t) => t && !DEFAULT_PRAC_TAGS.includes(t))];
  const curVal = selectedVal || (sel.value && sel.value !== '__custom__' ? sel.value : DEFAULT_PRAC_TAGS[0]);
  sel.innerHTML =
    allTags.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('') +
    '<option value="__custom__">＋ 添加自定义状态…</option>';
  sel.value = allTags.includes(curVal) ? curVal : DEFAULT_PRAC_TAGS[0];
}

function pracBadgeClass(res) {
  if (!res) return 'b-green';
  if (res.includes('失灵') || res.includes('踩')) return 'b-red';
  if (res.includes('部分') || res.includes('微调')) return 'b-amber';
  if (res.includes('管用') || res.includes('跑通')) return 'b-green';
  return 'b-blue';
}

export function onPracEvInput() {
  autoGrowTextarea(document.getElementById('pracEv'), 56, 220);
}

export async function onPracResChange(sel) {
  if (!sel || sel.value !== '__custom__') return;
  const tag = await showPrompt({
    title: '新增实修状态标签',
    label: '自定义状态（可重复选用，支持跨设备同步）',
    value: '',
    placeholder: '如：顿悟 · 照见习气 / 待二次验证 / 反面教训',
    confirmText: '添加标签'
  });
  const clean = (tag || '').trim();
  if (!clean) {
    renderPracResOptions(DEFAULT_PRAC_TAGS[0]);
    return;
  }
  const state = getState();
  if (!Array.isArray(state.customPracTags)) state.customPracTags = [];
  if (!DEFAULT_PRAC_TAGS.includes(clean) && !state.customPracTags.includes(clean)) {
    state.customPracTags.push(clean);
    saveState();
  }
  renderPracResOptions(clean);
  toast(`已添加状态「${clean}」`);
}

// ==================== RIGHT PANE: 4-STEP WORKBENCH ====================
export function renderRightPane() {
  updateClock();
  const a = curArt();
  if (!a) return;
  const state = getState();
  const n = getArtNote(a.id, false);
  const rounds = n ? n.rounds : [makeRound(1)];
  const rIdx = Math.min(state.activeRoundIdx, rounds.length - 1);
  const r = rounds[rIdx];

  const cls = (i) => (i === 0 ? 'r1' : i === 1 ? 'r2' : 'r3');
  const canDelRound = rounds.length > 1;
  document.getElementById('roundBar').innerHTML = rounds
    .map(
      (rd, i) => `
    <div class="r-pill-wrap ${i === rIdx ? 'active ' + cls(i) : ''}">
      <button type="button" class="r-pill-main" title="第 ${rd.round} 读 · ${esc(rd.date || '')}" onclick="switchRound(${i})">
        <span class="rd-dot ${cls(i)}"></span>第${rd.round}读${rd.sealed ? ' · 已圈' : ''}
      </button>
      ${
        canDelRound
          ? `<button type="button" class="r-pill-del" title="删除第 ${rd.round} 读" aria-label="删除第 ${rd.round} 读" onclick="event.stopPropagation(); deleteRound(${i})">${icon('x', 'ic-sm')}</button>`
          : ''
      }
    </div>
  `
    )
    .join('');

  const sealBtn = document.getElementById('btnSealArticle');
  if (sealBtn) {
    sealBtn.className = r.sealed ? 'btn btn-xs btn-soft' : 'btn btn-xs btn-green';
    sealBtn.innerHTML = r.sealed
      ? `${icon('rotate-ccw', 'ic-sm')}<span>已画圈 · 撤销</span>`
      : `${icon('check-circle', 'ic-sm')}<span>封存画圈</span>`;
  }

  const fnMap = parseFootnoteMap(a.n);
  document.getElementById('btnEditorial').style.display = fnMap['*'] ? 'inline-flex' : 'none';

  // SQ3R Survey: render article ## headings outline when available
  const outlineBox = document.getElementById('s1OutlineBox');
  const outlineTitle = document.getElementById('s1OutlineTitle');
  const outlineList = document.getElementById('s1OutlineList');
  if (outlineBox && outlineList) {
    const headings = [];
    (a.b || []).forEach((p, idx) => {
      if (p.startsWith('## ')) headings.push({ idx, text: p.slice(3).trim() });
    });
    if (headings.length) {
      outlineBox.style.display = 'block';
      if (outlineTitle) outlineTitle.textContent = `鸟瞰全篇小节骨架（${headings.length} 节 · 点击跳转）`;
      outlineList.innerHTML = headings
        .map(
          (h, i) =>
            `<button type="button" class="s1-outline-item" onclick="jumpOutlinePara(${h.idx})"><span class="s1-outline-idx">${i + 1}.</span><span>${esc(h.text)}</span></button>`
        )
        .join('');
    } else {
      outlineBox.style.display = 'none';
      outlineBox.open = false;
      outlineList.innerHTML = '';
    }
  }

  const isMaoxuan = !a.bookId || a.bookId === 'maoxuan';
  const bgLbl = document.getElementById('s1BgLbl');
  const bgIn = document.getElementById('s1Bg');
  if (bgLbl) {
    bgLbl.innerHTML = isMaoxuan
      ? '历史坐标 <small>（何时写 / 当时死局 / 反驳谁）</small>'
      : '核心痛点与破误区 <small>（针对什么困境 / 破除什么执念）</small>';
  }
  if (bgIn) {
    bgIn.placeholder = isMaoxuan
      ? '可点「原书题解」或「AI背景」快速填入…'
      : '这篇直指什么现实困境、破除了哪种常见误区？（可点「AI背景」提炼）';
  }
  bgIn.value = r.bg || '';
  const guessLbl = document.getElementById('s1GuessLbl');
  if (guessLbl) {
    guessLbl.innerHTML = '读前立问 <small>（先提 1–3 个想搞懂的问题，带着问题读）</small>';
  }
  const guessListEl = document.getElementById('s1GuessList');
  if (guessListEl) {
    const gItems = getGuessItemsView(r);
    if (!gItems.length) {
      guessListEl.style.display = 'none';
      guessListEl.innerHTML = '';
    } else {
      guessListEl.style.display = 'flex';
      guessListEl.innerHTML = gItems
        .map(
          (q) => `
        <div class="guess-item ${q.done ? 'done' : ''}">
          <div class="guess-item-top">
            <label class="guess-item-main">
              <input type="checkbox" ${q.done ? 'checked' : ''} onchange="toggleGuessItem('${q.id}', this.checked)" />
              <span class="guess-item-text">${esc(q.text)}</span>
            </label>
            <span class="flex" style="gap:2px; flex-shrink:0;">
              <button type="button" class="btn btn-xs btn-ghost" style="color:var(--green);" onclick="answerGuessItem('${q.id}')">${q.answer && q.answer.trim() ? '改答' : '答'}</button>
              <button type="button" class="btn btn-xs btn-ghost" onclick="editGuessItem('${q.id}')">改</button>
              <button type="button" class="btn btn-xs btn-ghost" onclick="deleteGuessItem('${q.id}')">删</button>
            </span>
          </div>
          ${q.answer && q.answer.trim() ? `<div class="guess-item-ans" onclick="answerGuessItem('${q.id}')" title="点击修改回答">答：${esc(q.answer)}</div>` : ''}
        </div>
      `
        )
        .join('');
    }
  }

  const mobCntEl = document.getElementById('mobNoteCnt');
  const allRoundItems = r.items || [];
  if (mobCntEl) mobCntEl.textContent = allRoundItems.length ? `(${allRoundItems.length})` : '';
  onInColorChange();

  const filterBar = document.getElementById('anFilterBar');
  const feed = document.getElementById('anFeed');
  if (!allRoundItems.length) {
    if (filterBar) filterBar.style.display = 'none';
    feed.innerHTML =
      '<div class="muted" style="text-align:center; padding:10px; background:var(--bg); border-radius:7px;">划选原文即可标要害 / 质疑 / 切己 / 释义，手机端也可点「逐句」按句标记。</div>';
  } else {
    const counts = {
      all: allRoundItems.length,
      thought: allRoundItems.filter((x) => x.color && x.color !== 'none').length,
      red: allRoundItems.filter((x) => x.color === 'red').length,
      blue: allRoundItems.filter((x) => x.color === 'blue').length,
      yellow: allRoundItems.filter((x) => x.color === 'yellow').length,
      none: allRoundItems.filter((x) => !x.color || x.color === 'none').length
    };
    const pills = [
      ['all', `全部 ${counts.all}`],
      ...(counts.none > 0 ? [['thought', `仅思考 ${counts.thought}`]] : []),
      ...(counts.red > 0 ? [['red', `要害 ${counts.red}`]] : []),
      ...(counts.blue > 0 ? [['blue', `质疑 ${counts.blue}`]] : []),
      ...(counts.yellow > 0 ? [['yellow', `切己 ${counts.yellow}`]] : []),
      ...(counts.none > 0 ? [['none', `释义 ${counts.none}`]] : [])
    ];
    if (!pills.some(([k]) => k === noteFeedFilter)) noteFeedFilter = 'all';

    const visibleItems = allRoundItems.filter((it) => {
      if (noteFeedFilter === 'all') return true;
      if (noteFeedFilter === 'thought') return it.color && it.color !== 'none';
      if (noteFeedFilter === 'none') return !it.color || it.color === 'none';
      return it.color === noteFeedFilter;
    });

    const catBuckets = { red: [], blue: [], yellow: [], none: [] };
    visibleItems.forEach((it) => {
      catBuckets[normalizeNoteCat(it.color)].push(it);
    });
    const activeGroups = NOTE_CAT_META.filter((m) => catBuckets[m.key].length > 0);
    const collapsedCats = getState().collapsedNoteCats || {};
    const allGroupsCollapsed =
      activeGroups.length > 0 && activeGroups.every((m) => !!collapsedCats[m.key]);

    if (filterBar) {
      filterBar.style.display = pills.length > 1 ? 'flex' : 'none';
      filterBar.innerHTML =
        pills
          .map(
            ([k, lbl]) =>
              `<button type="button" class="an-filter-chip ${noteFeedFilter === k ? 'active' : ''}" onclick="setNoteFeedFilter('${k}')">${lbl}</button>`
          )
          .join('') +
        (activeGroups.length >= 2
          ? `<button type="button" class="an-fold-all-btn" id="anFoldAllBtn" onclick="toggleAllNoteCats()">${allGroupsCollapsed ? '全展开' : '全收起'}</button>`
          : '');
    }

    const renderItemCard = (it) => {
      const cCls = it.color && it.color !== 'none' ? 'c-' + it.color : 'c-none';
      return `
        <div class="an-item ${cCls}" id="note-${it.id}">
          <div class="between" style="margin-bottom:5px;">
            <div class="flex" style="gap:5px;">
              ${renderColorDots(it.id, it.color)}
              <span class="muted">${esc(it.time)}${it.paraIdx >= 0 ? ' · 第' + (it.paraIdx + 1) + '段' : ''}</span>
            </div>
            <div class="flex" style="gap:2px;">
              ${it.paraIdx >= 0 ? `<button class="btn btn-xs btn-ghost" onclick="scrollToPara(${it.paraIdx})">定位</button>` : ''}
              <button class="btn btn-xs btn-ghost" onclick="editNoteText('${it.id}')">改</button>
              <button class="btn btn-xs btn-ghost" onclick="deleteNoteItem('${it.id}', ${rIdx})">删</button>
            </div>
          </div>
          ${it.quote ? `<div class="an-quote" onclick="scrollToPara(${it.paraIdx})" title="点击定位原文">“${esc(it.quote)}”</div>` : ''}
          ${it.text ? `<div class="an-text">${esc(it.text)}</div>` : '<div class="muted" style="font-style:italic;">（仅划线，点“改”可补写眉批）</div>'}
        </div>
      `;
    };

    feed.innerHTML = activeGroups.length
      ? activeGroups
          .map((meta) => {
            const list = catBuckets[meta.key];
            const isCollapsed = !!collapsedCats[meta.key];
            return `
        <div class="an-group g-${meta.key} ${isCollapsed ? 'collapsed' : ''}" data-cat="${meta.key}">
          <button type="button" class="an-group-head" aria-expanded="${isCollapsed ? 'false' : 'true'}" onclick="toggleNoteCat('${meta.key}')" title="点击收起或展开「${meta.label}」">
            <span class="an-group-dot d-${meta.key}"></span>
            <span class="an-group-title">${meta.label}</span>
            <span class="an-group-sub">${meta.sub}</span>
            <span class="an-group-meta">
              <span class="an-group-cnt">${list.length} 条</span>
              <span class="an-group-chev">${icon('chevron-right', 'ic-sm')}</span>
            </span>
          </button>
          <div class="an-group-body">${list.map(renderItemCard).join('')}</div>
        </div>
      `;
          })
          .join('')
      : '<div class="muted" style="text-align:center; padding:10px; background:var(--bg); border-radius:7px;">当前筛选下暂无批注</div>';
  }

  const prevBox = document.getElementById('prevRoundsBox');
  const prevs = rounds.slice(0, rIdx);
  if (prevs.length) {
    prevBox.style.display = 'block';
    document.getElementById('prevRoundsList').innerHTML = prevs
      .map(
        (pr, i) => `
      <div class="prev-round-card">
        <strong class="flex" style="gap:5px;"><span class="rd-dot ${cls(i)}"></span>第 ${pr.round} 读（${pr.date}）</strong>
        ${pr.guess ? `<div class="muted" style="white-space:pre-wrap;">立问：${esc(pr.guess)}</div>` : ''}
        ${(pr.items || []).map((x) => `<div style="margin-top:3px;">• ${x.quote ? '「' + esc(x.quote.slice(0, 22)) + '」' : ''}${esc(x.text)}</div>`).join('')}
      </div>
    `
      )
      .join('');
  } else {
    prevBox.style.display = 'none';
  }

  const beads = getBeadLines(a.id);
  document.getElementById('s3BeadInfo').textContent = beads.length
    ? `已自动挂载 ${beads.length} 篇已读索引，发给 AI 时将自动带入原文划线并跨篇串珠`
    : '封存首篇后，后续篇目将自动挂载已读索引供 AI 真实串珠';
  document.getElementById('s3Notes').value = r.groupNotes || '';

  document.getElementById('s4Move').value = n ? n.move || '' : '';
  document.getElementById('s4Trigger').value = n ? n.triggerQ || '' : '';
  document.getElementById('s4Beads').value = n ? n.beads || '' : '';
  applyStepCollapsedUI();
  updateStepSummaries(n, r, getGuessItemsView(r), allRoundItems);
  autoGrowRightTextareas();

  renderPracResOptions();
  const pracs = n && n.practices ? n.practices : [];
  document.getElementById('pracCnt').textContent = pracs.length;
  document.getElementById('pracList').innerHTML = pracs.length
    ? pracs
        .map(
          (p) => `
        <div class="prac-item">
          <div class="between" style="gap:6px;">
            <span class="badge ${pracBadgeClass(p.result)}">${esc(p.date)} · ${esc(p.result)}</span>
            <span class="flex" style="gap:2px;">
              <button type="button" class="btn btn-xs btn-ghost" onclick="editPractice('${p.id}')">改</button>
              <button type="button" class="btn btn-xs btn-ghost" onclick="deletePractice('${p.id}')">删</button>
            </span>
          </div>
          <div class="prac-item-text">${esc(p.event)}</div>
        </div>
      `
        )
        .join('')
    : '<div class="muted">遇事用上再随缘补记，可随时添加多条实修记录。</div>';
}

export function scrollToPara(pIdx) {
  const el = document.getElementById('p-' + pIdx);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1200);
}

export function focusNoteItem(id, openDrawerOnMobile = false) {
  expandStepCard('s2');
  const target = findNoteItem(id);
  if (target) expandNoteCat(target.color);
  let el = document.getElementById('note-' + id);
  if (!el && noteFeedFilter !== 'all') {
    noteFeedFilter = 'all';
    renderRightPane();
    if (target) expandNoteCat(target.color);
    el = document.getElementById('note-' + id);
  }
  if (openDrawerOnMobile && window.innerWidth <= 820) {
    openMobileDrawer('right');
  }
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.boxShadow = '0 0 0 2px var(--red)';
    setTimeout(() => {
      el.style.boxShadow = '';
    }, 1200);
  }
}

export function saveRoundField(field, val) {
  const n = curNote();
  const r = curRound();
  const nowTs = Date.now();
  r[field] = val;
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  if (n.status === 'todo' && val.trim()) n.status = 'reading';
  if (field === 'bg') autoGrowTextarea(document.getElementById('s1Bg'), 72, 180);
  else if (field === 'groupNotes') autoGrowTextarea(document.getElementById('s3Notes'), 76, 260);
  saveState();
}

export function saveArtField(field, val) {
  const n = curNote();
  n[field] = val;
  n.updatedAt = Date.now();
  if (field === 'move') autoGrowTextarea(document.getElementById('s4Move'), 76, 260);
  else if (field === 'triggerQ') autoGrowTextarea(document.getElementById('s4Trigger'), 56, 180);
  else if (field === 'beads') autoGrowTextarea(document.getElementById('s4Beads'), 40, 140);
  saveState();
}

export function switchRound(idx) {
  getState().activeRoundIdx = idx;
  noteFeedFilter = 'all';
  const gInp = document.getElementById('s1GuessInput');
  if (gInp) gInp.value = '';
  saveState(true);
  renderRightPane();
}

export function startNewRound() {
  const state = getState();
  const artId = curArt().id;
  const n = curNote();
  const nextNum = n.rounds.length + 1;
  unmarkDeletedId(`rd_${artId}_${nextNum}`);
  const nr = makeRound(nextNum);
  nr.bg = n.rounds[n.rounds.length - 1]?.bg || '';
  nr.updatedAt = Date.now();
  n.rounds.push(nr);
  state.activeRoundIdx = n.rounds.length - 1;
  n.status = 'reading';
  n.updatedAt = Date.now();
  saveState();
  requestRenderAll();
  toast(`已开启《${curArt().t}》第 ${nextNum} 读`);
}

export async function deleteRound(idx) {
  const state = getState();
  const artId = curArt().id;
  const n = curNote();
  if (!n.rounds || n.rounds.length <= 1) {
    toast('至少保留 1 轮阅读记录');
    return;
  }
  const target = n.rounds[idx];
  if (!target) return;

  const hasContent =
    !!(target.guess && target.guess.trim()) ||
    !!(target.groupNotes && target.groupNotes.trim()) ||
    (target.items && target.items.length > 0) ||
    !!target.sealed;

  if (hasContent) {
    const ok = await showConfirm({
      title: `删除第 ${target.round} 读`,
      message: `第 ${target.round} 读包含 ${(target.items || []).length} 条划线/批注或笔记内容，确定删除这一轮吗？（删除后 5 秒内可撤销）`,
      confirmText: '删除该轮',
      danger: true
    });
    if (!ok) return;
  }

  const prevRoundsSnap = JSON.parse(JSON.stringify(n.rounds));
  const prevRoundIdx = state.activeRoundIdx;
  const prevStatus = n.status;
  const removedItemIds = [
    ...(target.items || []).map((it) => it.id),
    ...(target.guessItems || []).map((q) => q.id)
  ].filter(Boolean);
  const lastOldRoundNum = n.rounds[n.rounds.length - 1].round;

  n.rounds.splice(idx, 1);
  // Keep round numbers clean 1..N and tombstone the dropped highest slot + removed items
  n.rounds.forEach((rd, i) => {
    rd.round = i + 1;
    rd.updatedAt = Date.now();
  });
  markDeletedId(`rd_${artId}_${lastOldRoundNum}`);
  removedItemIds.forEach((id) => markDeletedId(id));

  state.activeRoundIdx = Math.max(0, Math.min(state.activeRoundIdx, n.rounds.length - 1));
  const anySealed = n.rounds.some((rd) => rd.sealed);
  const anyTouched = n.rounds.some(
    (rd) => (rd.items && rd.items.length) || (rd.bg || '').trim() || (rd.guess || '').trim() || (rd.groupNotes || '').trim()
  );
  n.status = anySealed ? 'done' : anyTouched || (n.move || '').trim() ? 'reading' : 'todo';
  n.updatedAt = Date.now();
  saveState();
  requestRenderAll();

  toast(`已删除第 ${target.round} 读`, {
    actionLabel: '撤销',
    onAction: () => {
      const targetNote = getArtNote(artId, true);
      unmarkDeletedId(`rd_${artId}_${lastOldRoundNum}`);
      removedItemIds.forEach((id) => unmarkDeletedId(id));
      targetNote.rounds = prevRoundsSnap;
      targetNote.status = prevStatus;
      targetNote.updatedAt = Date.now();
      getState().activeRoundIdx = Math.min(prevRoundIdx, targetNote.rounds.length - 1);
      saveState();
      requestRenderAll();
      toast(`已恢复第 ${target.round} 读`);
    }
  });
}

export function fillEditorialNote() {
  const fnMap = parseFootnoteMap(curArt().n);
  if (!fnMap['*']) return;
  const n = curNote();
  const r = curRound();
  const nowTs = Date.now();
  r.bg = fnMap['*'];
  r.updatedAt = nowTs;
  n.updatedAt = nowTs;
  if (n.status === 'todo') n.status = 'reading';
  expandStepCard('s1');
  saveState();
  renderRightPane();
  toast('已一键填入原书题解');
}

export function submitNote() {
  const text = document.getElementById('inNote').value.trim();
  const color = document.getElementById('inColor').value;
  if (!text && !pendingQuote) {
    toast('写几句批注或先划一句原文吧');
    return;
  }
  const n = curNote();
  const r = curRound();
  const nowTs = Date.now();
  const item = {
    id: 'an_' + nowTs,
    time: formatNoteTime(),
    date: todayStr(),
    updatedAt: nowTs,
    paraIdx: pendingQuote ? pendingQuote.paraIdx : -1,
    quote: pendingQuote ? pendingQuote.quote : '',
    color: color || 'red',
    text
  };
  if (pendingQuote && typeof pendingQuote.startOffset === 'number') {
    item.startOffset = pendingQuote.startOffset;
    item.endOffset = pendingQuote.endOffset;
  }
  r.items.unshift(item);
  n.updatedAt = nowTs;
  if (n.status === 'todo') n.status = 'reading';
  expandNoteCat(item.color);
  markDateActive();
  document.getElementById('inNote').value = '';
  clearPendingQuote();
  saveState();
  requestRenderAll();
  toast('批注已留痕');
}

export async function editNoteText(id) {
  const target = findNoteItem(id);
  if (!target) return;
  const nv = await showPrompt({
    title: '修改 / 补写眉批',
    label: target.quote ? `原文：「${target.quote.slice(0, 42)}${target.quote.length > 42 ? '…' : ''}」` : '眉批内容',
    value: target.text || '',
    placeholder: '写下你的思考与现实联想…（Ctrl+Enter 保存）',
    multiline: true,
    confirmText: '保存修改'
  });
  if (nv === null) return;
  const nowTs = Date.now();
  target.text = nv.trim();
  target.updatedAt = nowTs;
  curNote().updatedAt = nowTs;
  saveState();
  requestRenderAll();
  toast('批注已更新');
}

export function deleteNoteItem(id, rIdx) {
  const state = getState();
  const artId = curArt().id;
  const n = curNote();
  const targetRIdx = typeof rIdx === 'number' ? rIdx : state.activeRoundIdx;
  const rd = n.rounds[targetRIdx];
  if (!rd) return;
  const pos = (rd.items || []).findIndex((x) => x.id === id);
  if (pos === -1) return;
  const removed = JSON.parse(JSON.stringify(rd.items[pos]));
  rd.items.splice(pos, 1);
  markDeletedId(id);
  n.updatedAt = Date.now();
  saveState();
  requestRenderAll();
  toast('已删除批注', {
    actionLabel: '撤销',
    onAction: () => {
      const targetNote = getArtNote(artId, true);
      const targetRd = targetNote.rounds[targetRIdx];
      if (!targetRd) return;
      unmarkDeletedId(removed.id);
      targetRd.items.splice(Math.min(pos, targetRd.items.length), 0, removed);
      targetNote.updatedAt = Date.now();
      saveState();
      requestRenderAll();
      toast('已恢复批注');
    }
  });
}

export function sealCurrentArticle() {
  const state = getState();
  const n = curNote();
  const r = curRound();
  const nowTs = Date.now();

  if (r.sealed) {
    r.sealed = false;
    r.updatedAt = nowTs;
    n.status = n.rounds.some((rd) => rd.sealed) ? 'done' : 'reading';
    n.updatedAt = nowTs;
    saveState();
    requestRenderAll();
    toast(`已撤销《${curArt().t}》第 ${r.round} 读画圈状态`);
    return;
  }

  if (!n.move.trim() || !n.triggerQ.trim()) {
    toast('封存画圈前，请先写好「合卷扎记」和「遇时知用」');
    return;
  }
  r.sealed = true;
  r.updatedAt = nowTs;
  n.status = 'done';
  if (!n.nextReviewDate) {
    n.reviewLevel = Number(n.reviewLevel || 0);
    n.nextReviewDate = todayStr();
  }
  n.updatedAt = nowTs;
  markDateActive();
  state.doneSinceLastCluster = (state.doneSinceLastCluster || 0) + 1;
  saveState();
  requestRenderAll();
  toast(`《${curArt().t}》第 ${r.round} 读已封存画圈`);
}

export function addPractice() {
  const evEl = document.getElementById('pracEv');
  const selEl = document.getElementById('pracRes');
  const ev = (evEl?.value || '').trim();
  const res = selEl && selEl.value !== '__custom__' ? selEl.value : DEFAULT_PRAC_TAGS[0];
  if (!ev) {
    toast('请写下现实应用情况');
    evEl?.focus();
    return;
  }
  const n = curNote();
  const nowTs = Date.now();
  n.practices.unshift({
    id: 'pr_' + nowTs,
    date: todayStr(),
    event: ev,
    result: res,
    updatedAt: nowTs
  });
  n.updatedAt = nowTs;
  markDateActive();
  if (evEl) {
    evEl.value = '';
    autoGrowTextarea(evEl, 56, 220);
  }
  const det = document.getElementById('pracDetails');
  if (det) det.open = true;
  saveState();
  renderRightPane();
  toast('已添加至无字之书');
}

export async function editPractice(pid) {
  const n = curNote();
  const target = (n.practices || []).find((x) => x.id === pid);
  if (!target) return;
  const nv = await showPrompt({
    title: '修改无字之书实修记录',
    label: `${target.date || ''} · ${target.result || ''}`,
    value: target.event || '',
    placeholder: '写下现实应用经过与体悟…（Ctrl+Enter 保存）',
    multiline: true,
    confirmText: '保存修改'
  });
  if (nv === null) return;
  const clean = nv.trim();
  if (!clean) {
    toast('内容不能为空');
    return;
  }
  const nowTs = Date.now();
  target.event = clean;
  target.updatedAt = nowTs;
  n.updatedAt = nowTs;
  saveState();
  renderRightPane();
  toast('实修记录已更新');
}

export function deletePractice(pid) {
  const artId = curArt().id;
  const n = curNote();
  const pos = (n.practices || []).findIndex((x) => x.id === pid);
  if (pos === -1) return;
  const removed = JSON.parse(JSON.stringify(n.practices[pos]));
  n.practices.splice(pos, 1);
  markDeletedId(pid);
  n.updatedAt = Date.now();
  saveState();
  renderRightPane();
  toast('已删除实修记录', {
    actionLabel: '撤销',
    onAction: () => {
      const targetNote = getArtNote(artId, true);
      unmarkDeletedId(removed.id);
      targetNote.practices.splice(Math.min(pos, targetNote.practices.length), 0, removed);
      targetNote.updatedAt = Date.now();
      saveState();
      renderRightPane();
      toast('已恢复实修记录');
    }
  });
}

// ==================== STUDY TIMER (WALL-CLOCK ACCURATE) ====================
export function setTimer(sec, btn) {
  clearInterval(tId);
  tId = null;
  tEndTs = 0;
  tTotal = sec;
  tLeft = sec;
  document.querySelectorAll('#timerModeSeg button').forEach((b) => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const tBtn = document.getElementById('tBtn');
  if (tBtn) tBtn.innerHTML = icon('play', 'ic-sm');
  updateClock();
}

export function updateClock() {
  const el = document.getElementById('tDisplay');
  if (el) {
    el.textContent = `${String(Math.floor(tLeft / 60)).padStart(2, '0')}:${String(tLeft % 60).padStart(2, '0')}`;
  }
  const minsBadge = document.getElementById('tTodayMins');
  if (minsBadge) {
    const mins = getStudyMinutesForDate(todayStr());
    minsBadge.style.display = mins > 0 ? 'inline-flex' : 'none';
    if (mins > 0) minsBadge.textContent = `今日 ${mins}分`;
  }
}

export function recordStudyTimerCompletion(minsOverride) {
  const mins = Math.max(1, Number(minsOverride) || Math.round(tTotal / 60));
  const state = getState();
  if (!Array.isArray(state.studySessions)) state.studySessions = [];
  const today = todayStr();
  state.studySessions.push({
    id: `tm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    date: today,
    mins
  });
  markDateActive(today);
  saveState();
  updateClock();
  const totalToday = getStudyMinutesForDate(today);
  toast(`本段 ${mins} 分钟攻读完成！今日已累计 ${totalToday} 分钟`);
}

function tickTimer() {
  if (!tId || !tEndTs) return;
  tLeft = Math.max(0, Math.ceil((tEndTs - Date.now()) / 1000));
  updateClock();
  if (tLeft <= 0) {
    clearInterval(tId);
    tId = null;
    tEndTs = 0;
    const btn = document.getElementById('tBtn');
    if (btn) btn.innerHTML = icon('play', 'ic-sm');
    playChime();
    recordStudyTimerCompletion();
  }
}

export function toggleTimer() {
  const btn = document.getElementById('tBtn');
  if (tId) {
    tLeft = Math.max(0, Math.ceil((tEndTs - Date.now()) / 1000));
    clearInterval(tId);
    tId = null;
    tEndTs = 0;
    updateClock();
    btn.innerHTML = icon('play', 'ic-sm');
  } else {
    if (tLeft <= 0) tLeft = tTotal;
    tEndTs = Date.now() + tLeft * 1000;
    btn.innerHTML = icon('pause', 'ic-sm');
    tId = setInterval(tickTimer, 500);
  }
}

export function resetTimer() {
  clearInterval(tId);
  tId = null;
  tEndTs = 0;
  tLeft = tTotal;
  const tBtn = document.getElementById('tBtn');
  if (tBtn) tBtn.innerHTML = icon('play', 'ic-sm');
  updateClock();
}

function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.2);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.2 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.2 + 0.8);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.2);
      o.stop(ctx.currentTime + i * 0.2 + 0.85);
    });
  } catch {}
}

function makePopoverDraggable(popId, handleId) {
  const pop = document.getElementById(popId);
  const handle = document.getElementById(handleId);
  if (!pop || !handle) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let activePointerId = null;

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button')) return;
    const rect = pop.getBoundingClientRect();
    dragging = true;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    pop.classList.add('pop-dragging');
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {}
    e.preventDefault();
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const maxLeft = Math.max(8, window.innerWidth - pop.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - Math.min(pop.offsetHeight, 64) - 8);
    const nextLeft = Math.max(8, Math.min(maxLeft, origLeft + dx));
    const nextTop = Math.max(8, Math.min(maxTop, origTop + dy));
    pop.style.left = Math.round(nextLeft) + 'px';
    pop.style.top = Math.round(nextTop) + 'px';
  });

  const endDrag = (e) => {
    if (!dragging || (e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    pop.classList.remove('pop-dragging');
    lastPopDragTs = Date.now();
    try {
      if (e.pointerId !== undefined) handle.releasePointerCapture(e.pointerId);
    } catch {}
  };

  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
}

function initPaneResizers() {
  const ws = document.getElementById('workspaceGrid');
  if (!ws) return;

  const bindResizer = (elId, side) => {
    const handle = document.getElementById(elId);
    if (!handle) return;

    let dragging = false;
    let pointerId = null;
    let startX = 0;
    let startW = 0;
    let otherW = 0;
    let wsW = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth <= 960) return;
      if (e.button !== undefined && e.button !== 0) return;
      const state = getState();
      if (side === 'left' && state.sidebarCollapsed) return;

      const leftPane = document.getElementById('paneLeft');
      const rightPane = document.getElementById('paneRight');
      wsW = ws.clientWidth || window.innerWidth;
      startX = e.clientX;
      startW = side === 'left' ? leftPane.getBoundingClientRect().width : rightPane.getBoundingClientRect().width;
      otherW =
        side === 'left'
          ? rightPane.getBoundingClientRect().width
          : state.sidebarCollapsed
            ? 0
            : leftPane.getBoundingClientRect().width;

      dragging = true;
      pointerId = e.pointerId;
      handle.classList.add('dragging');
      document.body.classList.add('pane-resizing');
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {}
      e.preventDefault();
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const state = getState();
      const resizerBudget = state.sidebarCollapsed ? 6 : 12;

      if (side === 'left') {
        const maxL = Math.max(PANE_MIN_LEFT, Math.min(PANE_MAX_LEFT, wsW - otherW - resizerBudget - PANE_MIN_CENTER));
        const nextW = Math.round(Math.max(PANE_MIN_LEFT, Math.min(maxL, startW + dx)));
        ws.style.setProperty('--left-w', nextW + 'px');
        state.paneLeftW = nextW;
      } else {
        const maxR = Math.max(PANE_MIN_RIGHT, Math.min(PANE_MAX_RIGHT, wsW - otherW - resizerBudget - PANE_MIN_CENTER));
        const nextW = Math.round(Math.max(PANE_MIN_RIGHT, Math.min(maxR, startW - dx)));
        ws.style.setProperty('--right-w', nextW + 'px');
        state.paneRightW = nextW;
      }
    });

    const finishDrag = (e) => {
      if (!dragging || (e.pointerId !== undefined && e.pointerId !== pointerId)) return;
      dragging = false;
      pointerId = null;
      handle.classList.remove('dragging');
      document.body.classList.remove('pane-resizing');
      try {
        if (e.pointerId !== undefined) handle.releasePointerCapture(e.pointerId);
      } catch {}
      saveState(true);
    };

    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('pointercancel', finishDrag);

    handle.addEventListener('dblclick', () => {
      const state = getState();
      if (side === 'left') {
        delete state.paneLeftW;
        toast('已恢复左侧目录默认宽度', { duration: 1200 });
      } else {
        delete state.paneRightW;
        toast('已恢复右侧工作台默认宽度', { duration: 1200 });
      }
      applyPaneWidths();
      saveState(true);
    });
  };

  bindResizer('resizerLeft', 'left');
  bindResizer('resizerRight', 'right');
}

// ==================== DOM LISTENERS ====================
export function initStudyListeners() {
  makePopoverDraggable('fnPopover', 'fnPopHead');
  makePopoverDraggable('notePopover', 'notePopHead');
  initPaneResizers();

  document.addEventListener('click', (e) => {
    if (Date.now() - lastPopDragTs < 180) return;
    // If an in-popover button re-rendered and detached itself, ignore as outside-click
    if (!e.target || !e.target.isConnected) return;
    const pop = document.getElementById('fnPopover');
    if (
      pop?.classList.contains('show') &&
      !pop.contains(e.target) &&
      !e.target.classList.contains('fn-ref')
    ) {
      hideFnPopover();
    }
    const np = document.getElementById('notePopover');
    if (
      np?.classList.contains('show') &&
      !np.contains(e.target) &&
      !e.target.closest('.para-note-inline') &&
      !e.target.closest('mark.hl')
    ) {
      hideNotePopover();
    }
  });

  const readerScroll = document.getElementById('readerScroll');
  readerScroll?.addEventListener('mouseup', () => setTimeout(checkTextSelection, 10));
  readerScroll?.addEventListener('touchend', () => setTimeout(checkTextSelection, 180));
  readerScroll?.addEventListener('scroll', updateReadProgress, { passive: true });

  document.addEventListener('selectionchange', () => {
    if (getCurrentView() !== 'study') return;
    clearTimeout(selDebounceTimer);
    selDebounceTimer = setTimeout(checkTextSelection, 240);
  });

  window.addEventListener('resize', () => {
    const isMob = window.innerWidth <= 820;
    if (isMob !== lastIsMobileViewport) {
      lastIsMobileViewport = isMob;
      if (getCurrentView() === 'study') renderReader();
    }
    if (window.innerWidth > 960) applyPaneWidths();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && tId) tickTimer();
  });

  document.getElementById('s1GuessInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      addGuessItem();
    }
  });
  document.getElementById('inNote')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submitNote();
  });
  document.getElementById('newCatName')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createCustomCat();
    }
  });
  document.getElementById('quickNewCatName')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      quickCreateAndAssignCat();
    }
  });
  document.getElementById('pracEv')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      addPractice();
    }
  });
}
