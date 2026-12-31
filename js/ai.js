import { STRICT_ROLE, CRITICAL_QUESTIONS } from './constants.js';
import { copyText, openModal, closeModal, toast, applyTheme } from './utils.js';
import {
  getState,
  saveState,
  curArt,
  curNote,
  curRound,
  markDateActive,
  getBeadLines,
  requestRenderAll
} from './state.js';
import {
  populateGhInputs,
  updateSyncUI,
  getGhCfg,
  hasPendingSyncChanges
} from './sync.js';

let curPrompt = '';
let curApplyCb = null;

async function callDirectAPI(promptText) {
  const { mode, key, model, url } = getState().settings;
  if (mode === 'gemini') {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
      }
    );
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return (await resp.json())?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
  const base = (url || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const resp = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages: [{ role: 'user', content: promptText }]
    })
  });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  return (await resp.json())?.choices?.[0]?.message?.content || '';
}

export function openAiModal({ title, prompt, beadInfo, pasteLabel, onApply }) {
  curPrompt = prompt;
  curApplyCb = onApply || null;
  document.getElementById('aiModalTitle').textContent = title;
  document.getElementById('aiPromptPre').textContent = prompt;
  document.getElementById('aiPasteIn').value = '';
  const bb = document.getElementById('aiBeadBadge');
  if (beadInfo) {
    bb.style.display = 'flex';
    bb.textContent = beadInfo;
  } else {
    bb.style.display = 'none';
  }
  document.getElementById('aiPasteWrap').style.display = onApply ? 'block' : 'none';
  if (pasteLabel) document.getElementById('aiPasteLbl').textContent = pasteLabel;
  const dw = document.getElementById('aiDirectWrap');
  const dout = document.getElementById('aiDirectOut');
  dw.style.display = 'none';
  dout.textContent = '';
  openModal('aiModal');

  const settings = getState().settings;
  if (settings.mode !== 'prompt' && settings.key) {
    dw.style.display = 'block';
    dout.textContent = '正在直连 AI…';
    callDirectAPI(prompt)
      .then((reply) => {
        dout.textContent = reply;
        if (onApply) document.getElementById('aiPasteIn').value = reply;
      })
      .catch((err) => {
        dout.textContent = `直连失败（${err.message}），直接点击下方按钮复制去问 Gemini 即可。`;
      });
  }
}

export function copyCurrentPrompt() {
  copyText(curPrompt);
}

export function applyAiPaste() {
  const v = document.getElementById('aiPasteIn').value.trim();
  if (!v) {
    toast('请先粘贴 AI 回复');
    return;
  }
  if (curApplyCb) curApplyCb(v);
  closeModal('aiModal');
}

export function askBackgroundAI() {
  const a = curArt();
  const bk = a.bookTitle ? `《${a.bookTitle}》` : '经典书库';
  const isMaoxuan = !a.bookId || a.bookId === 'maoxuan';
  const promptBody = isMaoxuan
    ? `我准备精读${bk}中的《${a.t}》（${a.d || a.v}）。请不要剧透结论，只用 200 字以内极简还原：\n1. 何时写、当时面临什么棘手的现实局势/内部问题？\n2. 当时正在争论什么？作者主要在反驳哪种错误倾向或对象？\n3. 读前最容易产生的 1 个现代误读。`
    : `我准备精读${bk}中的《${a.t}》（${a.v}）。请不要剧透全文细节，只用 200 字以内极简提炼：\n1. 这篇主要针对哪种现实困境、心性弱点或常见卡点？\n2. 作者核心在破除哪种错误认知或无效做法？\n3. 读前最容易滑过去或停留在口号的 1 个执行盲区。`;
  openAiModal({
    title: `${isMaoxuan ? '还原坐标' : '提炼痛点与误区'}：《${a.t}》`,
    prompt: STRICT_ROLE + promptBody,
    pasteLabel: isMaoxuan ? '把 AI 还原的背景贴回第①步历史坐标：' : '把 AI 提炼的痛点与误区贴回第①步：',
    onApply: (txt) => {
      const n = curNote();
      const r = curRound();
      const nowTs = Date.now();
      r.bg = txt;
      r.updatedAt = nowTs;
      n.updatedAt = nowTs;
      if (n.status === 'todo' && txt.trim()) n.status = 'reading';
      if (getState().collapsedSteps) getState().collapsedSteps.s1 = false;
      saveState();
      requestRenderAll();
      toast('已写入第①步坐标');
    }
  });
}

export function openSwitchBrainModal(prefill) {
  document.getElementById('swText').value = prefill || '';
  openModal('switchModal');
}

export function runSwitchBrain(mode) {
  const a = curArt();
  const bk = a.bookShort || a.bookTitle || '经典';
  const txt = document.getElementById('swText').value.trim();
  closeModal('switchModal');
  if (mode === 'story') {
    openAiModal({
      title: '2 分钟背景 / 案例换脑',
      prompt: `我读《${bk}·${a.t}》有点犯困卡壳了${txt ? '，尤其是这段：“' + txt + '”' : ''}。请先别讲枯燥理论，用 2 分钟能看完的篇幅，给我讲讲写这篇前后最生动的历史现场、现实案例或人物交锋，帮我换脑接着读。`
    });
  } else {
    openAiModal({
      title: '大白话拆透原文',
      prompt:
        STRICT_ROLE +
        `我读《${bk}·${a.t}》卡在了这段原文：“${txt || '（请填写卡住的段落）'}”。请用大白话帮我把这段话的论证逻辑拆透（200字以内），点出最容易滑过去的字眼和隐含前提。`
    });
  }
}

export function askStudyGroupAI() {
  const a = curArt();
  const bk = a.bookTitle ? `《${a.bookTitle}》` : '经典书库';
  const r = curRound();
  const cLbl = { red: '要害', blue: '质疑', yellow: '切己', none: '释义' };
  const allItems = (r.items || []).slice().reverse();
  const thoughtItems = allItems.filter((it) => it.color && it.color !== 'none');
  const glossaryItems = allItems.filter((it) => !it.color || it.color === 'none');

  const itemsText = thoughtItems
    .map((it, i) => {
      const qPart = it.quote ? `划线原文「${it.quote}」` : '';
      const tPart = it.text ? `我的眉批：${it.text}` : '';
      return `${i + 1}. [${cLbl[it.color]}] ${qPart}${qPart && tPart ? ' → ' : ''}${tPart}`;
    })
    .join('\n');
  const glossaryLine = glossaryItems.length
    ? `\n（另已自查字词概念释义：${glossaryItems.map((it) => it.quote || it.text.slice(0, 12)).filter(Boolean).join('、')}）`
    : '';
  const beadLines = getBeadLines(a.id);
  const beadBlock = beadLines.length
    ? `\n\n【我之前已读过的经典篇目索引（请务必基于此真实串珠）】\n${beadLines.join('\n')}`
    : '';
  const prompt =
    STRICT_ROLE +
    `我正在精读${bk}的《${a.t}》（${a.d || a.v} · 第 ${r.round} 读）。
【读前立问与我的读后自答（SQ3R）】：${r.guess || '（未填）'}
【我在原文里的核心批注（要害 / 质疑 / 切己）】：
${itemsText || '（暂无核心批注，请围绕这篇文章最硬的分析工具与现实痛点向我发问引导）'}${glossaryLine}${beadBlock}

请你充当我的读书小组成员，结合曾国藩“切己体察”、毛主席“辩论划界”、梁启超“卡片串珠”与 SQ3R 问答复述法，帮我做 4 件事（精炼有力，400字内）：
1. 验骨与纠偏：对照我的读前立问、读后自答与核心批注，指出我答准了哪里、抓住了什么真要害，以及哪里漏了关键前提或停留在表面口号。
2. 辩论与审辨六问：顺着我的质疑（或替反对派发声），对照批判性思维六问（来源/立场、是否极端简化、轶事vs证据、情感/证实性偏差、相关≠因果、多元视角）做防忽悠体检，放到现实举 1–2 个会“失灵或走极端”的反例，划清边界。
3. 跨篇串珠：${beadLines.length ? '结合【我已读过的篇目索引】，用 2 句话点出这篇与已读哪篇形成了递进、互补或张力。' : `点出这篇在${bk}体系里的位置，预告下一篇最适合与谁联动。`}
4. 合卷扎记建议：草拟精炼的「合卷扎记（大白话核心招式与要点）」和 1 个「遇时知用（现实触发问句）」。`;
  openAiModal({
    title: `AI 读书小组：《${a.t}》`,
    prompt,
    beadInfo: [
      beadLines.length ? `已挂载 ${beadLines.length} 篇已读索引` : '',
      `核心思考 ${thoughtItems.length} 条`,
      glossaryItems.length ? `已自动过滤纯释义 ${glossaryItems.length} 条` : ''
    ]
      .filter(Boolean)
      .join(' · '),
    pasteLabel: '把 AI 读书小组的纠偏、边界与串珠结论贴回来保存：',
    onApply: (txt) => {
      const n = curNote();
      const rn = curRound();
      const nowTs = Date.now();
      rn.groupNotes = (rn.groupNotes ? rn.groupNotes + '\n\n' : '') + txt;
      rn.updatedAt = nowTs;
      n.updatedAt = nowTs;
      if (getState().collapsedSteps) getState().collapsedSteps.s3 = false;
      markDateActive();
      saveState();
      requestRenderAll();
      toast('小组纪要已保存');
    }
  });
}

export function askClusterAI() {
  const lines = getBeadLines(null);
  if (!lines.length) {
    toast('请先至少封存 1 篇文章');
    return;
  }
  getState().doneSinceLastCluster = 0;
  saveState();
  requestRenderAll();
  openAiModal({
    title: '小合拢综合情境大考',
    prompt:
      STRICT_ROLE +
      `以下是我已精读封存的经典招式清单：\n${lines.join('\n')}\n\n请编造 1 个真实复杂的现代职场/学业/生活两难场景，逼我同时调用至少 2 篇文章的招式破局。先只出题不给答案，等我作答后再犀利点评。`,
    beadInfo: `已载入全部 ${lines.length} 篇已封存招式`
  });
}

export function askCriticalThinkAI() {
  const claim = (document.getElementById('ctClaimInput')?.value || '').trim();
  if (!claim) {
    toast('请先在输入框填好待审辨的观点或新闻');
    document.getElementById('ctClaimInput')?.focus();
    return;
  }
  const flaggedLines = [];
  CRITICAL_QUESTIONS.forEach((q) => {
    const chk = document.getElementById('ctChk_' + q.id);
    if (chk && chk.checked) {
      const note = (document.getElementById('ctNote_' + q.id)?.value || '').trim();
      flaggedLines.push(`- ${q.title}${note ? `（我的疑点：${note}）` : ''}`);
    }
  });
  const prompt =
    STRICT_ROLE +
    `请帮我对下面这个现实中遇到的观点/言论做一次冷静、锋利的「批判性思维六维审辨体检」（400字以内，直击要害，不和稀泥）：

【待审辨的观点/言论】：
${claim}

${flaggedLines.length ? `【我初步怀疑出问题的维度】：\n${flaggedLines.join('\n')}\n\n` : ''}请逐一审视最关键的漏洞，重点回答：
1. 来源与利益：说话人/传播方是否可能有立场或商业利益驱动？
2. 合理还是极端：有没有犯“用简单招式解决复杂问题”或绝对化夸张的毛病？
3. 证据硬不硬：是系统统计/实证，还是情绪化个案/轶事证词？
4. 认知偏差与逻辑谬误：是否利用了情感偏差（恐慌/欲望）、证实性偏差，或混淆了“相关”与“因果”？
5. 多元视角与冷静行动建议：跳出单一视角看，这个观点里**哪几成值得吸取、哪几成必须警惕**？`;

  openAiModal({
    title: '批判性思维六维审辨拆解',
    prompt,
    beadInfo: flaggedLines.length ? `已标记 ${flaggedLines.length} 个可疑维度` : '全六维深度体检',
    pasteLabel: '把 AI 审辨结论贴回「审辨结论」框（再点存入档案即可保存）：',
    onApply: (txt) => {
      const el = document.getElementById('ctVerdictInput');
      if (el) {
        el.value = (el.value.trim() ? el.value.trim() + '\n\n' : '') + txt;
        el.style.height = 'auto';
        el.style.height = Math.min(280, Math.max(64, el.scrollHeight + 2)) + 'px';
      }
      toast('已贴回审辨结论框，点「存入审辨档案」即可归档');
    }
  });
}

export function openSettingsModal() {
  const state = getState();
  const ghCfg = getGhCfg();
  populateGhInputs();
  updateSyncUI(hasPendingSyncChanges() ? 'pending' : ghCfg.lastSyncAt ? 'synced' : 'idle');
  applyTheme(state.theme || 'paper');
  document.getElementById('cfgMode').value = state.settings.mode || 'prompt';
  document.getElementById('cfgKey').value = state.settings.key || '';
  document.getElementById('cfgModel').value = state.settings.model || 'gemini-2.5-flash';
  document.getElementById('cfgUrl').value = state.settings.url || 'https://api.openai.com/v1';
  toggleCfgBox();
  openModal('settingsModal');
}

export function toggleCfgBox() {
  const m = document.getElementById('cfgMode').value;
  document.getElementById('cfgApiBox').style.display = m === 'prompt' ? 'none' : 'block';
  document.getElementById('cfgUrlWrap').style.display = m === 'openai' ? 'block' : 'none';
}

export function saveSettings() {
  getState().settings = {
    mode: document.getElementById('cfgMode').value,
    key: document.getElementById('cfgKey').value.trim(),
    model: document.getElementById('cfgModel').value.trim(),
    url: document.getElementById('cfgUrl').value.trim()
  };
  saveState();
  closeModal('settingsModal');
  toast('AI 设置已保存');
}
