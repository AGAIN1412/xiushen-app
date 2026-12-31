import { SRS_INTERVALS, CRITICAL_QUESTIONS } from './constants.js';
import { icon } from './icons.js';
import { todayStr, esc, toast } from './utils.js';
import { showPrompt } from './dialog.js';
import {
  getState,
  saveState,
  markDeletedId,
  unmarkDeletedId,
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
let hubNotesColorFilter = 'all';
let hubNotesShowAll = false;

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
  const latestRound = note.rounds[note.rounds.length - 1];
  const latestItem = latestRound?.items?.[0];
  const answeredQA = (latestRound?.guessItems || []).filter((q) => q && q.answer && q.answer.trim());
  const curLvl = Number(note.reviewLevel || 0);
  const nextIfKnown = SRS_INTERVALS[Math.min(curLvl, SRS_INTERVALS.length - 1)];

  z.innerHTML = `
    <div class="flashcard">
      <div class="muted">间隔重复抽考 · 第 ${quizI + 1} / ${quizQ.length} 题 · 当前熟练度 Lv.${curLvl}</div>
      <div class="fc-q" style="white-space:pre-wrap;">${esc(note.triggerQ || `请闭卷回想《${art.t}》的合卷扎记是什么？`)}</div>
      ${
        !quizRev
          ? `
        <div class="muted" style="margin-bottom:14px;">先别偷看！闭眼想 10 秒：这对应哪本书哪一篇？破局招式是什么？</div>
        <button class="btn btn-primary" onclick="revealQuizAnswer()">翻开对照扎记</button>
      `
          : `
        <div class="fc-ans">
          <p><strong>对应篇目：</strong>${art.bookTitle ? `《${esc(art.bookTitle)}》· ` : ''}《${esc(art.t)}》（${esc(art.d || art.v)} · 已画圈 ${sealedCount(art.id)} 轮）</p>
          <p style="white-space:pre-wrap;"><strong>合卷扎记：</strong>${esc(note.move || '（未填）')}</p>
          ${note.beads ? `<p style="white-space:pre-wrap;"><strong>跨篇串珠：</strong>${esc(note.beads)}</p>` : ''}
          ${
            answeredQA.length
              ? `<p style="white-space:pre-wrap;"><strong>读前立问自答：</strong>\n${answeredQA.map((q) => `问：${esc(q.text)}\n答：${esc(q.answer)}`).join('\n')}</p>`
              : ''
          }
          ${latestItem ? `<p style="white-space:pre-wrap;"><strong>当时批注：</strong>${latestItem.quote ? '「' + esc(latestItem.quote) + '」' : ''}${esc(latestItem.text)}</p>` : ''}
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
  renderCriticalHub();
  renderHubNotesWall();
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
        <td style="white-space:pre-wrap;">${note.move ? esc(note.move) : '<span class="muted">待封存扎记</span>'}</td>
        <td style="white-space:pre-wrap;">${note.triggerQ ? esc(note.triggerQ) : '<span class="muted">待写遇时知用</span>'}</td>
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

// ==================== 遇事审辨 · 批判性思维六问检验卡 ====================
export function renderCriticalHub() {
  const grid = document.getElementById('ctCheckGrid');
  if (grid && !grid.dataset.ready) {
    grid.dataset.ready = '1';
    grid.innerHTML = CRITICAL_QUESTIONS.map(
      (q) => `
      <div class="ct-q-card" id="ctCard_${q.id}">
        <label class="ct-q-lbl">
          <input type="checkbox" id="ctChk_${q.id}" onchange="toggleCriticalFlag('${q.id}', this.checked)" />
          <div>
            <div class="ct-q-title">${esc(q.title)}</div>
            <div class="ct-q-hint">${esc(q.hint)}</div>
          </div>
        </label>
        <div class="ct-q-note">
          <input type="text" id="ctNote_${q.id}" placeholder="写一句你发现的疑点（选填）…" />
        </div>
      </div>
    `
    ).join('');
  }

  const state = getState();
  const logs = Array.isArray(state.ctLogs) ? state.ctLogs : [];
  const badge = document.getElementById('ctLogCountBadge');
  if (badge) {
    badge.style.display = logs.length ? 'inline-flex' : 'none';
    badge.textContent = `${logs.length} 条档案`;
  }
  const wrap = document.getElementById('ctHistoryWrap');
  const listEl = document.getElementById('ctHistoryList');
  if (!wrap || !listEl) return;
  if (!logs.length) {
    wrap.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }
  wrap.style.display = 'block';
  listEl.innerHTML = logs
    .map((item) => {
      const tagsHtml = (item.flags || [])
        .map((f) => `<span class="badge b-blue">${esc(f.short)}${f.note ? '：' + esc(f.note.slice(0, 18)) + (f.note.length > 18 ? '…' : '') : ''}</span>`)
        .join('');
      return `
      <div class="ct-log-item">
        <div class="between" style="gap:6px;">
          <span class="muted">${esc(item.date || '')}</span>
          <span class="flex" style="gap:3px;">
            <button type="button" class="btn btn-xs btn-ghost" onclick="editCriticalRecord('${item.id}')">改结论</button>
            <button type="button" class="btn btn-xs btn-ghost" onclick="deleteCriticalRecord('${item.id}')">删</button>
          </span>
        </div>
        <div class="ct-log-claim">「${esc(item.claim || '')}」</div>
        ${tagsHtml ? `<div class="flex" style="gap:4px; margin-top:4px;">${tagsHtml}</div>` : ''}
        ${item.verdict ? `<div class="ct-log-verdict">${esc(item.verdict)}</div>` : ''}
      </div>
    `;
    })
    .join('');
}

export function toggleCriticalFlag(qId, checked) {
  const card = document.getElementById('ctCard_' + qId);
  if (card) card.classList.toggle('flagged', !!checked);
  if (checked) {
    setTimeout(() => document.getElementById('ctNote_' + qId)?.focus(), 20);
  }
}

export function collectCriticalDraft() {
  const claim = (document.getElementById('ctClaimInput')?.value || '').trim();
  const verdict = (document.getElementById('ctVerdictInput')?.value || '').trim();
  const flags = [];
  CRITICAL_QUESTIONS.forEach((q) => {
    const chk = document.getElementById('ctChk_' + q.id);
    if (chk && chk.checked) {
      const note = (document.getElementById('ctNote_' + q.id)?.value || '').trim();
      flags.push({ id: q.id, short: q.short, title: q.title, note });
    }
  });
  return { claim, verdict, flags };
}

export function resetCriticalForm() {
  const claimEl = document.getElementById('ctClaimInput');
  const verdictEl = document.getElementById('ctVerdictInput');
  if (claimEl) claimEl.value = '';
  if (verdictEl) verdictEl.value = '';
  CRITICAL_QUESTIONS.forEach((q) => {
    const chk = document.getElementById('ctChk_' + q.id);
    const note = document.getElementById('ctNote_' + q.id);
    const card = document.getElementById('ctCard_' + q.id);
    if (chk) chk.checked = false;
    if (note) note.value = '';
    if (card) card.classList.remove('flagged');
  });
}

export function saveCriticalRecord() {
  const { claim, verdict, flags } = collectCriticalDraft();
  if (!claim) {
    toast('请先粘贴或写下待审辨的观点');
    document.getElementById('ctClaimInput')?.focus();
    return;
  }
  const state = getState();
  if (!Array.isArray(state.ctLogs)) state.ctLogs = [];
  const nowTs = Date.now();
  state.ctLogs.unshift({
    id: 'ct_' + nowTs,
    date: todayStr(),
    claim,
    flags,
    verdict,
    updatedAt: nowTs
  });
  resetCriticalForm();
  saveState();
  renderCriticalHub();
  toast('已存入审辨档案');
}

export async function editCriticalRecord(id) {
  const state = getState();
  const target = (state.ctLogs || []).find((x) => x.id === id);
  if (!target) return;
  const nv = await showPrompt({
    title: '修改审辨结论',
    label: `观点：「${(target.claim || '').slice(0, 40)}${(target.claim || '').length > 40 ? '…' : ''}」`,
    value: target.verdict || '',
    placeholder: '写下你的冷静判断或 AI 拆解要点…（Ctrl+Enter 保存）',
    multiline: true,
    confirmText: '保存结论'
  });
  if (nv === null) return;
  target.verdict = nv.trim();
  target.updatedAt = Date.now();
  saveState();
  renderCriticalHub();
  toast('审辨结论已更新');
}

export function deleteCriticalRecord(id) {
  const state = getState();
  if (!Array.isArray(state.ctLogs)) return;
  const pos = state.ctLogs.findIndex((x) => x.id === id);
  if (pos === -1) return;
  const removed = JSON.parse(JSON.stringify(state.ctLogs[pos]));
  state.ctLogs.splice(pos, 1);
  markDeletedId(id);
  saveState();
  renderCriticalHub();
  toast('已删除审辨记录', {
    actionLabel: '撤销',
    onAction: () => {
      const s = getState();
      if (!Array.isArray(s.ctLogs)) s.ctLogs = [];
      unmarkDeletedId(removed.id);
      s.ctLogs.splice(Math.min(pos, s.ctLogs.length), 0, removed);
      saveState();
      renderCriticalHub();
      toast('已恢复审辨记录');
    }
  });
}

// ==================== 全库眉批聚合库（跨书按四色筛选与直跳） ====================
export function setHubNotesFilter(colorKey) {
  hubNotesColorFilter = colorKey || 'all';
  hubNotesShowAll = false;
  renderHubNotesWall();
}

export function expandAllHubNotes() {
  hubNotesShowAll = true;
  renderHubNotesWall();
}

export function renderHubNotesWall() {
  const state = getState();
  const corpusMap = getCorpusMap();
  const allNotes = [];

  Object.keys(state.notes || {}).forEach((artId) => {
    const n = state.notes[artId];
    const art = corpusMap[artId];
    if (!n || !art) return;
    (n.rounds || []).forEach((rd) => {
      (rd.items || []).forEach((it) => {
        if (!it || (!(it.text || '').trim() && !(it.quote || '').trim())) return;
        allNotes.push({
          artId,
          artTitle: art.t,
          bookShort: art.bookShort || '经典',
          round: rd.round || 1,
          paraIdx: typeof it.paraIdx === 'number' ? it.paraIdx : -1,
          color: it.color || 'none',
          quote: it.quote || '',
          text: it.text || '',
          time: it.time || rd.date || '',
          sortKey: Number(it.updatedAt || 0) || Number(String(it.id || '').replace(/\D+/g, '')) || 0
        });
      });
    });
  });

  allNotes.sort((a, b) => b.sortKey - a.sortKey);

  const badge = document.getElementById('hubNotesTotalBadge');
  if (badge) {
    badge.style.display = allNotes.length ? 'inline-flex' : 'none';
    badge.textContent = `${allNotes.length} 条`;
  }

  const filterBar = document.getElementById('hubNotesFilterBar');
  const listEl = document.getElementById('hubNotesList');
  if (!filterBar || !listEl) return;

  const counts = {
    all: allNotes.length,
    thought: allNotes.filter((x) => x.color !== 'none').length,
    red: allNotes.filter((x) => x.color === 'red').length,
    blue: allNotes.filter((x) => x.color === 'blue').length,
    yellow: allNotes.filter((x) => x.color === 'yellow').length,
    none: allNotes.filter((x) => x.color === 'none').length
  };
  const pills = [
    ['all', `全部 ${counts.all}`],
    ...(counts.none > 0 ? [['thought', `仅思考 ${counts.thought}`]] : []),
    ['red', `要害 ${counts.red}`],
    ['blue', `质疑 ${counts.blue}`],
    ['yellow', `切己 ${counts.yellow}`],
    ['none', `释义 ${counts.none}`]
  ];
  if (!pills.some(([k]) => k === hubNotesColorFilter)) hubNotesColorFilter = 'all';
  filterBar.innerHTML = pills
    .map(
      ([k, lbl]) =>
        `<button type="button" class="an-filter-chip ${hubNotesColorFilter === k ? 'active' : ''}" onclick="setHubNotesFilter('${k}')">${lbl}</button>`
    )
    .join('');

  const q = (document.getElementById('hubNotesSearch')?.value || '').trim().toLowerCase();
  const filtered = allNotes.filter((it) => {
    if (hubNotesColorFilter === 'thought' && it.color === 'none') return false;
    else if (hubNotesColorFilter !== 'all' && hubNotesColorFilter !== 'thought' && it.color !== hubNotesColorFilter) {
      return false;
    }
    if (!q) return true;
    return [it.artTitle, it.bookShort, it.quote, it.text].some((s) => s.toLowerCase().includes(q));
  });

  if (!filtered.length) {
    listEl.innerHTML =
      '<div class="muted" style="grid-column:1/-1; text-align:center; padding:18px; background:var(--bg); border-radius:8px;">当前筛选下暂无眉批，去「原文精读」划词留痕后这里会自动汇聚。</div>';
    return;
  }

  const cMap = { red: ['要害', 'b-red'], blue: ['质疑', 'b-blue'], yellow: ['切己', 'b-amber'], none: ['释义', 'b-muted'] };
  const limit = hubNotesShowAll ? filtered.length : 40;
  const shown = filtered.slice(0, limit);
  listEl.innerHTML =
    shown
      .map((it) => {
        const [cLbl, bCls] = cMap[it.color] || cMap.none;
        const jumpCall =
          it.paraIdx >= 0
            ? `selectArticleAtPara('${it.artId}', ${it.paraIdx})`
            : `jumpArticle('${it.artId}')`;
        return `
      <div class="hub-note-card c-${it.color}">
        <div class="between" style="gap:6px;">
          <span class="flex" style="gap:5px; min-width:0;">
            <span class="badge ${bCls}">${cLbl}</span>
            <strong style="font-family:var(--serif); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(it.bookShort)}·《${esc(it.artTitle)}》</strong>
          </span>
          <button type="button" class="btn btn-xs btn-ghost" onclick="switchView('study'); ${jumpCall};">原文 →</button>
        </div>
        ${it.quote ? `<div class="hub-note-quote">“${esc(it.quote)}”</div>` : ''}
        ${it.text ? `<div class="hub-note-body">${esc(it.text)}</div>` : '<div class="muted">（仅划线）</div>'}
        <div class="muted" style="font-size:11px;">第${it.round}读${it.paraIdx >= 0 ? ' · 第' + (it.paraIdx + 1) + '段' : ''}${it.time ? ' · ' + esc(it.time) : ''}</div>
      </div>
    `;
      })
      .join('') +
    (filtered.length > limit
      ? `<div style="grid-column:1/-1; text-align:center; padding-top:4px;"><button type="button" class="btn btn-sm" onclick="expandAllHubNotes()">展开其余 ${filtered.length - limit} 条眉批</button></div>`
      : '');
}
