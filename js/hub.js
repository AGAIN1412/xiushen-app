import { esc, toast } from './utils.js';
import {
  getState,
  saveState,
  getCorpusMap,
  getArtNote,
  curRound,
  makeRound,
  sealedCount,
  totalAnnoCount,
  getArticleCategories,
  getTouchedArticles,
  requestRenderAll,
  requestSwitchView
} from './state.js';

let quizQ = [];
let quizI = 0;
let quizRev = false;

export function renderQuizIdle() {
  if (quizQ.length) return;
  const ready = getTouchedArticles().filter((x) => x.note.triggerQ.trim() || x.note.move.trim());
  document.getElementById('quizZone').innerHTML = ready.length
    ? `<div class="muted" style="text-align:center; padding:16px; background:var(--bg); border-radius:9px;">当前已封存 <strong>${ready.length}</strong> 篇可抽考篇目。点击上方「开始场景抽考」，只看场景问句、闭卷回想篇名和招式！</div>`
    : '<div class="muted" style="text-align:center; padding:16px; background:var(--bg); border-radius:9px;">先在「原文精读」里读完并封存第一篇文章，这里就会自动激活抽考。</div>';
}

export function startScenarioQuiz() {
  const ready = getTouchedArticles().filter((x) => x.note.triggerQ.trim() || x.note.move.trim());
  if (!ready.length) {
    toast('还没有封存的篇目可以抽考哦');
    return;
  }
  quizQ = [...ready].sort(() => Math.random() - 0.5).slice(0, Math.min(5, ready.length));
  quizI = 0;
  quizRev = false;
  renderQuizCard();
}

export function revealQuizAnswer() {
  quizRev = true;
  renderQuizCard();
}

export function markQuizFuzzy() {
  if (quizI < quizQ.length) quizQ.push(quizQ[quizI]);
  quizI++;
  quizRev = false;
  renderQuizCard();
}

export function markQuizKnown() {
  quizI++;
  quizRev = false;
  renderQuizCard();
}

export function renderQuizCard() {
  const z = document.getElementById('quizZone');
  if (!quizQ.length || quizI >= quizQ.length) {
    quizQ = [];
    getState().doneSinceLastCluster = 0;
    saveState();
    requestRenderAll();
    z.innerHTML = `<div class="flashcard" style="background:var(--green-bg); border-color:rgba(39,92,78,0.25);">
      <div class="fc-q" style="color:var(--green); font-size:19px;">🎉 本轮场景抽考完成！</div>
      <div class="muted" style="margin-bottom:12px;">小合拢计数已重置。刚卡壳的那一篇，下次遇事点「⭕ 遇事二读」画第二圈！</div>
      <button class="btn btn-green" onclick="startScenarioQuiz()">再来一轮</button>
    </div>`;
    return;
  }
  const { art, note } = quizQ[quizI];
  const latestItem = note.rounds[note.rounds.length - 1]?.items?.[0];
  z.innerHTML = `
    <div class="flashcard">
      <div class="muted">场景抽考 · 第 ${quizI + 1} / ${quizQ.length} 题</div>
      <div class="fc-q">${esc(note.triggerQ || `请闭卷回想《${art.t}》的一句话招式是什么？`)}</div>
      ${
        !quizRev
          ? `
        <div class="muted" style="margin-bottom:14px;">先别偷看！闭眼想 10 秒：这对应《毛选》哪一篇？破局招式是什么？</div>
        <button class="btn btn-primary" onclick="revealQuizAnswer()">👀 翻开对照招式</button>
      `
          : `
        <div class="fc-ans">
          <p><strong>对应篇目：</strong>《${esc(art.t)}》（${esc(art.d || art.v)} · 已画圈 ${sealedCount(art.id)} 轮）</p>
          <p><strong>一句话招式：</strong>${esc(note.move || '（未填）')}</p>
          ${note.beads ? `<p><strong>串珠关联：</strong>${esc(note.beads)}</p>` : ''}
          ${latestItem ? `<p><strong>当时批注：</strong>${latestItem.quote ? '「' + esc(latestItem.quote) + '」' : ''}${esc(latestItem.text)}</p>` : ''}
        </div>
        <div class="flex" style="justify-content:center;">
          <button class="btn btn-amber" onclick="markQuizFuzzy()">↻ 模糊（放回末尾）</button>
          <button class="btn btn-green" onclick="markQuizKnown()">✓ 记牢了，下一题</button>
        </div>
      `
      }
    </div>
  `;
}

export function renderHubTable() {
  const q = (document.getElementById('hubSearch').value || '').trim().toLowerCase();
  const list = getTouchedArticles().filter(({ art, note }) => {
    const cats = getArticleCategories(art.id)
      .map((c) => c.name)
      .join(' ');
    return !q || [art.t, cats, note.move, note.triggerQ, note.beads].some((v) => (v || '').toLowerCase().includes(q));
  });
  const tb = document.getElementById('hubTableBody');
  if (!list.length) {
    tb.innerHTML =
      '<tr><td colspan="5" style="text-align:center; padding:26px; color:var(--ink-3);">暂无已批注或封存的篇目。</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(({ art, note }) => {
      const cnt = sealedCount(art.id);
      const annos = totalAnnoCount(art.id);
      const cats = getArticleCategories(art.id)
        .map((c) => `<span class="badge b-purple" style="margin-top:3px;">${esc(c.name)}</span>`)
        .join(' ');
      return `
      <tr>
        <td>
          <strong style="font-family:var(--serif); font-size:14px;">《${esc(art.t)}》</strong>
          <div class="muted" style="margin-top:2px;">${esc(art.d || art.v)} · ${cnt ? '⭕'.repeat(Math.min(cnt, 4)) : '攻读中'}</div>
          <div>${cats}</div>
        </td>
        <td>${note.move ? esc(note.move) : '<span class="muted">待封存提炼</span>'}</td>
        <td>${note.triggerQ ? esc(note.triggerQ) : '<span class="muted">待写场景问句</span>'}</td>
        <td>
          <div class="muted">💬 批注 ${annos} 条 · 🌱 实修 ${(note.practices || []).length} 次</div>
          ${note.beads ? `<div style="font-size:12px; color:var(--blue); margin-top:3px;">🔗 ${esc(note.beads)}</div>` : ''}
        </td>
        <td>
          <div class="flex" style="flex-direction:column; align-items:stretch; gap:4px;">
            <button class="btn btn-xs btn-soft" onclick="jumpReRead('${art.id}')">⭕ 遇事二读</button>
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
  const n = getArtNote(id, false);
  state.activeRoundIdx = n ? n.rounds.length - 1 : 0;
  saveState();
  requestSwitchView('study');
  requestRenderAll();
  document.getElementById('readerScroll').scrollTop = 0;
}

export function jumpReRead(id) {
  const state = getState();
  state.activeId = id;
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
  toast(`⭕ 已打开《${getCorpusMap()[id].t}》第 ${curRound().round} 读`);
}
