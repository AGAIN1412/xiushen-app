import { SRS_INTERVALS } from './constants.js';
import { icon } from './icons.js';
import { esc, toast } from './utils.js';
import {
  getState,
  saveState,
  getBooks,
  getCorpusMap,
  getArtNote,
  curRound,
  makeRound,
  sealedCount,
  totalAnnoCount,
  getArticleCategories,
  getTouchedArticles,
  getQuizEligibleArticles,
  getDueReviewArticles,
  getArticleReviewStatus,
  recordReviewResult,
  requestRenderAll,
  requestSwitchView
} from './state.js';

let quizQ = [];
let quizI = 0;
let quizRev = false;
let quizFuzzySet = new Set();

export function renderQuizIdle() {
  const ready = getQuizEligibleArticles();
  const due = getDueReviewArticles();
  const mastered = ready.filter(({ note }) => Number(note.reviewLevel || 0) >= 3);

  const statsEl = document.getElementById('srsStatsRow');
  if (statsEl) {
    statsEl.innerHTML = `
      <span class="badge ${due.length ? 'b-red' : 'b-green'}">今日到期 ${due.length} 篇</span>
      <span class="badge b-blue">可抽考总计 ${ready.length} 篇</span>
      <span class="badge b-green">已稳固 ${mastered.length} 篇</span>
      <span class="muted">间隔节奏：${SRS_INTERVALS.join(' / ')} 天</span>
    `;
  }

  if (quizQ.length) return;
  const z = document.getElementById('quizZone');
  if (!ready.length) {
    z.innerHTML =
      '<div class="muted" style="text-align:center; padding:18px; background:var(--bg); border-radius:9px;">先在「原文精读」里读完并封存第一篇文章，这里就会自动激活间隔重复抽考。</div>';
    return;
  }
  if (due.length) {
    z.innerHTML = `<div class="muted" style="text-align:center; padding:18px; background:var(--bg); border-radius:9px;">今日有 <strong style="color:var(--red-dark);">${due.length}</strong> 篇到期复考（共 ${ready.length} 篇已封存）。点击「开始到期复考」，只看场景问句、闭卷回想篇名和招式。</div>`;
  } else {
    z.innerHTML = `<div class="muted" style="text-align:center; padding:18px; background:var(--green-bg); color:var(--green-ink); border-radius:9px;">今日到期抽考已全部清空（共 ${ready.length} 篇进入长期记忆周期）。如需加练，可点「随机加练」。</div>`;
  }
}

export function startScenarioQuiz(mode = 'due') {
  const ready = getQuizEligibleArticles();
  if (!ready.length) {
    toast('还没有封存的篇目可以抽考哦');
    return;
  }
  let pool;
  if (mode === 'due') {
    const due = getDueReviewArticles();
    if (!due.length) {
      toast('今日暂无到期篇目，已为你开启随机加练');
      pool = [...ready].sort(() => Math.random() - 0.5).slice(0, Math.min(5, ready.length));
    } else {
      pool = due.slice(0, Math.min(8, due.length));
    }
  } else {
    pool = [...ready].sort(() => Math.random() - 0.5).slice(0, Math.min(5, ready.length));
  }
  quizQ = pool;
  quizI = 0;
  quizRev = false;
  quizFuzzySet = new Set();
  renderQuizCard();
}

export function revealQuizAnswer() {
  quizRev = true;
  renderQuizCard();
}

export function markQuizFuzzy() {
  if (quizI < quizQ.length) {
    const cur = quizQ[quizI];
    quizFuzzySet.add(cur.art.id);
    recordReviewResult(cur.art.id, false);
    quizQ.push(cur);
    toast('已记为模糊：本轮末尾再考，且明日优先复考');
  }
  quizI++;
  quizRev = false;
  renderQuizCard();
}

export function markQuizKnown() {
  if (quizI < quizQ.length) {
    const cur = quizQ[quizI];
    // If already marked fuzzy earlier in this same session, keep next review tomorrow (don't over-promote)
    if (!quizFuzzySet.has(cur.art.id)) {
      const res = recordReviewResult(cur.art.id, true);
      if (res) toast(`已记牢 · 下次复考：${res.intervalDays} 天后（${res.nextReviewDate}）`);
    } else {
      toast('本轮补答通过，明日将再次巩固');
    }
  }
  quizI++;
  quizRev = false;
  renderQuizCard();
}

export function renderQuizCard() {
  const z = document.getElementById('quizZone');
  if (!quizQ.length || quizI >= quizQ.length) {
    quizQ = [];
    quizFuzzySet = new Set();
    getState().doneSinceLastCluster = 0;
    saveState();
    requestRenderAll();
    z.innerHTML = `<div class="flashcard" style="background:var(--green-bg); border-color:rgba(39,92,78,0.28);">
      <div class="fc-q" style="color:var(--green); font-size:19px;">本轮间隔重复抽考完成</div>
      <div class="muted" style="margin-bottom:12px;">各篇下次复考日期已按记忆曲线自动排期。卡壳的那篇可点「遇事二读」回到原文画第二圈。</div>
      <div class="flex" style="justify-content:center;">
        <button class="btn btn-green" onclick="startScenarioQuiz('all')">随机加练一轮</button>
      </div>
    </div>`;
    renderQuizIdle();
    return;
  }
  const { art, note } = quizQ[quizI];
  const latestItem = note.rounds[note.rounds.length - 1]?.items?.[0];
  const curLvl = Number(note.reviewLevel || 0);
  const nextIfKnown = SRS_INTERVALS[Math.min(curLvl, SRS_INTERVALS.length - 1)];

  z.innerHTML = `
    <div class="flashcard">
      <div class="muted">间隔重复抽考 · 第 ${quizI + 1} / ${quizQ.length} 题 · 当前熟练度 Lv.${curLvl}</div>
      <div class="fc-q">${esc(note.triggerQ || `请闭卷回想《${art.t}》的一句话招式是什么？`)}</div>
      ${
        !quizRev
          ? `
        <div class="muted" style="margin-bottom:14px;">先别偷看！闭眼想 10 秒：这对应哪本书哪一篇？破局招式是什么？</div>
        <button class="btn btn-primary" onclick="revealQuizAnswer()">翻开对照招式</button>
      `
          : `
        <div class="fc-ans">
          <p><strong>对应篇目：</strong>${art.bookTitle ? `《${esc(art.bookTitle)}》· ` : ''}《${esc(art.t)}》（${esc(art.d || art.v)} · 已画圈 ${sealedCount(art.id)} 轮）</p>
          <p><strong>一句话招式：</strong>${esc(note.move || '（未填）')}</p>
          ${note.beads ? `<p><strong>串珠关联：</strong>${esc(note.beads)}</p>` : ''}
          ${latestItem ? `<p><strong>当时批注：</strong>${latestItem.quote ? '「' + esc(latestItem.quote) + '」' : ''}${esc(latestItem.text)}</p>` : ''}
        </div>
        <div class="flex" style="justify-content:center;">
          <button class="btn btn-amber" onclick="markQuizFuzzy()">${icon('rotate-ccw', 'ic-sm')}模糊（明日复考）</button>
          <button class="btn btn-green" onclick="markQuizKnown()">${icon('check', 'ic-sm')}记牢了（${nextIfKnown}天后复考）</button>
        </div>
      `
      }
    </div>
  `;
}

export function setHubBookFilter(bookId) {
  getState().hubBookFilter = bookId || 'all';
  saveState(true);
  renderHubTable();
}

export function renderHubTable() {
  const state = getState();
  const books = getBooks();
  const allTouched = getTouchedArticles();
  const activeFilter = state.hubBookFilter || 'all';

  const bar = document.getElementById('hubBookBar');
  if (bar && books.length) {
    bar.innerHTML = [
      `<button type="button" class="hub-book-chip ${activeFilter === 'all' ? 'active' : ''}" onclick="setHubBookFilter('all')">全部书籍 (${allTouched.length})</button>`,
      ...books.map((b) => {
        const cnt = allTouched.filter(({ art }) => art.bookId === b.id).length;
        return `<button type="button" class="hub-book-chip ${activeFilter === b.id ? 'active' : ''}" onclick="setHubBookFilter('${b.id}')">《${esc(b.title)}》 (${cnt})</button>`;
      })
    ].join('');
  }

  const q = (document.getElementById('hubSearch').value || '').trim().toLowerCase();
  const list = allTouched.filter(({ art, note }) => {
    if (activeFilter !== 'all' && art.bookId !== activeFilter) return false;
    const cats = getArticleCategories(art.id)
      .map((c) => c.name)
      .join(' ');
    return (
      !q ||
      [art.t, art.bookTitle, art.bookShort, art.v, cats, note.move, note.triggerQ, note.beads].some((v) =>
        (v || '').toLowerCase().includes(q)
      )
    );
  });
  const tb = document.getElementById('hubTableBody');
  if (!list.length) {
    tb.innerHTML =
      '<tr><td colspan="5" style="text-align:center; padding:26px; color:var(--ink-3);">当前筛选下暂无已批注或封存的篇目。</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(({ art, note }) => {
      const cnt = sealedCount(art.id);
      const annos = totalAnnoCount(art.id);
      const srs = getArticleReviewStatus(note);
      const cats = getArticleCategories(art.id)
        .map((c) => `<span class="badge b-purple" style="margin-top:3px;">${esc(c.name)}</span>`)
        .join(' ');
      return `
      <tr>
        <td>
          <strong style="font-family:var(--serif); font-size:14px;">《${esc(art.t)}》</strong>
          <div class="muted" style="margin-top:2px;">${esc(art.bookShort || '')}${art.bookShort ? ' · ' : ''}${esc(art.v)} · ${cnt ? `已画圈 ${cnt} 轮` : '攻读中'}</div>
          <div class="flex" style="margin-top:4px; gap:4px;">
            <span class="badge ${srs.cls}">${esc(srs.label)}</span>
            ${cats}
          </div>
        </td>
        <td>${note.move ? esc(note.move) : '<span class="muted">待封存提炼</span>'}</td>
        <td>${note.triggerQ ? esc(note.triggerQ) : '<span class="muted">待写场景问句</span>'}</td>
        <td>
          <div class="muted">批注 ${annos} 条 · 实修 ${(note.practices || []).length} 次</div>
          ${note.beads ? `<div style="font-size:12px; color:var(--blue); margin-top:3px;">${esc(note.beads)}</div>` : ''}
        </td>
        <td>
          <div class="flex" style="flex-direction:column; align-items:stretch; gap:4px;">
            <button class="btn btn-xs btn-soft" onclick="jumpReRead('${art.id}')">遇事二读</button>
            <button class="btn btn-xs" onclick="jumpArticle('${art.id}')">打开原文</button>
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

export function jumpArticle(id) {
  const state = getState();
  state.activeId = id;
  if (getCorpusMap()[id]?.bookId) state.activeBookId = getCorpusMap()[id].bookId;
  const n = getArtNote(id, false);
  state.activeRoundIdx = n ? n.rounds.length - 1 : 0;
  saveState(true);
  requestSwitchView('study');
  requestRenderAll();
}

export function jumpReRead(id) {
  const state = getState();
  state.activeId = id;
  if (getCorpusMap()[id]?.bookId) state.activeBookId = getCorpusMap()[id].bookId;
  const n = getArtNote(id, true);
  const last = n.rounds[n.rounds.length - 1];
  if (last && last.sealed) {
    const nr = makeRound(n.rounds.length + 1);
    nr.bg = last.bg || '';
    n.rounds.push(nr);
  }
  state.activeRoundIdx = n.rounds.length - 1;
  n.status = 'reading';
  n.updatedAt = Date.now();
  saveState();
  requestSwitchView('study');
  requestRenderAll();
  toast(`已打开《${getCorpusMap()[id].t}》第 ${curRound().round} 读`);
}
