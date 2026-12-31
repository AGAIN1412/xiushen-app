import { STRICT_ROLE, DEFAULT_PLEDGE, RIKE_ITEM_LABELS } from './constants.js';
import { icon } from './icons.js';
import { todayStr, offsetStr, esc, copyText, openModal, closeModal, toast } from './utils.js';
import {
  getState,
  saveState,
  markDeletedId,
  unmarkDeletedId,
  getCorpusMap,
  markDateActive,
  rikeDayCount,
  getRikeDay,
  getStudyMinutesForDate,
  getDueReviewArticles,
  requestRenderTopStats,
  requestSwitchView
} from './state.js';
import { formatRikeDiaryText } from './export.js';
import { openAiModal } from './ai.js';
import { startScenarioQuiz } from './hub.js';

let lastKnownToday = todayStr();
let rikeSelectedDate = lastKnownToday;
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-11
let autoSaveFlashTimer = null;

const CHECKLIST_META = {
  fit: {
    field: 'fitItems',
    listId: 'rkFitList',
    inputId: 'rkFitInput',
    chkId: 'rkC2',
    chkField: 'c2',
    cardId: 'sItem2',
    max: 8,
    maxTip: '每日健身子项最多添加 8 项'
  },
  read: {
    field: 'readItems',
    listId: 'rkReadList',
    inputId: 'rkReadInput',
    chkId: 'rkC3',
    chkField: 'c3',
    cardId: 'sItem3',
    max: 8,
    maxTip: '每日读书子项最多添加 8 项'
  },
  mit: {
    field: 'tasks',
    listId: 'rkMitList',
    inputId: 'rkMitInput',
    chkId: 'rkC6',
    chkField: 'c6',
    cardId: 'sItem6',
    max: 3,
    maxTip: '每日主线任务最多聚焦 3 件，少即是多'
  }
};

function flashAutoSaved() {
  const pill = document.getElementById('rkAutoSavePill');
  if (!pill) return;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  pill.classList.add('saved');
  pill.innerHTML = `${icon('check', 'ic-sm')}<span>已自动保存 ${hm}</span>`;
  clearTimeout(autoSaveFlashTimer);
  autoSaveFlashTimer = setTimeout(() => {
    pill.classList.remove('saved');
  }, 2000);
}

export function renderRikeView() {
  const state = getState();
  const cfg = state.rike.config;
  const d = getRikeDay(rikeSelectedDate);

  const validDays = Object.keys(state.rike.days).filter((k) => {
    const rec = state.rike.days[k];
    const sc = rikeDayCount(rec);
    return sc >= 4 || (rec && rec.minimalMode && sc >= 1);
  }).length;

  let stageTxt = '筑基期（0–70天）';
  let stagePct = Math.min(100, Math.round((validDays / 70) * 100));
  if (validDays >= 360) {
    stageTxt = '巩固保任期（360天+）';
    stagePct = 100;
  } else if (validDays >= 70) {
    stageTxt = '小成阶段（70–360天）';
    stagePct = Math.min(100, Math.round(((validDays - 70) / 290) * 100));
  }

  document.getElementById('rkStageBadge').textContent = `已实修 ${validDays} 天 · ${stageTxt}`;
  document.getElementById('rkModeBadge').textContent =
    cfg.mode === 'biexing' ? '别行版 · 计数持诵' : '通行版 · 重生誓言';
  document.getElementById('rkBeliefText').textContent = `核心信念：${cfg.belief}`;
  document.getElementById('rkStageFill').style.width = Math.max(3, stagePct) + '%';
  document.getElementById('rkStageProgressTxt').textContent =
    `累计扎实落实 ${validDays} 天日课（70天筑基 → 360天小成 → 巩固保任）`;

  const dueArts = getDueReviewArticles();
  const dueBar = document.getElementById('rkDueBar');
  if (dueBar) {
    dueBar.classList.toggle('show', dueArts.length > 0);
    const txt = document.getElementById('rkDueTxt');
    if (txt && dueArts.length) {
      txt.textContent = `今日到期精读间隔重复抽考：${dueArts.length} 篇（建议趁间隙 2 分钟闭卷过一遍）`;
    }
  }

  // Display standards (customized inside #rikeStdModal)
  document.getElementById('rkPremiseStdTxt').textContent = cfg.premise;
  for (let i = 1; i <= 7; i++) {
    const el = document.getElementById('rkStd' + i);
    if (el) el.textContent = (i === 7 ? '' : '标准：') + (cfg['s' + i] || '');
  }
  const minStdEl = document.getElementById('rkMinimalStdTxt');
  if (minStdEl) minStdEl.textContent = cfg.minimalStd || '';
  renderFixedRulePills(cfg, d);
  document.getElementById('pledgeBodyText').textContent = cfg.pledge;

  const isBie = cfg.mode === 'biexing';
  document.getElementById('rkTitle4').textContent = isBie
    ? '四、持诵【静心持诵】'
    : '四、持诵【宣读重生誓言】';
  document.getElementById('btnTogglePledge').style.display = isBie ? 'none' : 'inline-flex';
  document.getElementById('chantCounterWrap').style.display = isBie ? 'flex' : 'none';
  if (isBie) document.getElementById('pledgeReaderWrap').style.display = 'none';

  document.getElementById('rkDatePicker').value = rikeSelectedDate;
  const todayBtn = document.getElementById('rkTodayBtn');
  if (todayBtn) todayBtn.style.display = rikeSelectedDate === todayStr() ? 'none' : 'inline-flex';
  document.getElementById('rkPremiseChk').checked = !!d.premise;
  document.getElementById('rkPremiseNote').value = d.premiseNote || '';
  document.getElementById('rkPremiseBar').classList.toggle('checked', !!d.premise);

  const minBtn = document.getElementById('rkMinimalBtn');
  const minBanner = document.getElementById('rkMinimalBanner');
  if (minBtn) minBtn.classList.toggle('active', !!d.minimalMode);
  if (minBanner) minBanner.classList.toggle('show', !!d.minimalMode);

  for (let i = 1; i <= 7; i++) {
    const chk = !!d['c' + i];
    document.getElementById('rkC' + i).checked = chk;
    document.getElementById('sItem' + i).classList.toggle('done', chk);
  }
  document.getElementById('rkSleepTime').value = d.sleepTime || '';
  document.getElementById('rkWakeTime').value = d.wakeTime || '';
  for (let i = 1; i <= 6; i++) {
    document.getElementById('rkN' + i).value = d['n' + i] || '';
  }
  document.getElementById('rkChantNum').value = d.chantNum || '';

  syncStatusPills(d.status || '清净稳固 · 落实到位');
  document.getElementById('rkGain').value = d.gain || '';
  document.getElementById('rkFlaw').value = d.flaw || '';
  document.getElementById('rkThanks').value = d.thanks || '';
  document.getElementById('rkTomorrow').value = d.tomorrow || '';

  const score = rikeDayCount(d);
  const badge = document.getElementById('rkTodayScoreBadge');
  badge.textContent = `${rikeSelectedDate === todayStr() ? '今日' : rikeSelectedDate.slice(5)} ${score} / 7${d.minimalMode ? ' · 保底' : ''}`;
  badge.className = 'badge ' + (d.minimalMode ? 'b-blue' : 'b-green');
  updateRikeDayProgress(score, !!d.minimalMode);

  document.getElementById('rkGoalsDisplay').innerHTML = `
    <div><strong>• 短期目标：</strong>${esc(cfg.goalShort)}</div>
    <div><strong>• 1–3年目标：</strong>${esc(cfg.goalMid)}</div>
    <div><strong>• 长期愿景：</strong>${esc(cfg.goalLong)}</div>
  `;

  renderRikeChecklist('fit', d);
  renderRikeChecklist('read', d);
  renderRikeChecklist('mit', d);
  renderYesterdayPlanBanner(d);
  renderRikeCalendar();
  renderRikeDiagnostics();
}

export function getSelectedRikeDate() {
  return rikeSelectedDate;
}

export function checkMidnightRollover(overrideToday) {
  const nowToday = overrideToday || todayStr();
  if (nowToday === lastKnownToday) return false;
  const wasOnOldToday = rikeSelectedDate === lastKnownToday;
  lastKnownToday = nowToday;
  if (wasOnOldToday) {
    rikeSelectedDate = nowToday;
    const parts = nowToday.split('-');
    calYear = parseInt(parts[0], 10);
    calMonth = parseInt(parts[1], 10) - 1;
    renderRikeView();
    requestRenderTopStats();
    toast(`新的一天开始了，已自动切至今日日课（${nowToday.slice(5)}）`, { duration: 2800 });
    return true;
  }
  renderRikeCalendar();
  requestRenderTopStats();
  return true;
}

function renderYesterdayPlanBanner(dayObj) {
  const bar = document.getElementById('rkYesterdayPlanBar');
  const txtEl = document.getElementById('rkYesterdayPlanTxt');
  if (!bar || !txtEl) return;
  const d = dayObj || getRikeDay(rikeSelectedDate);
  if (d.prevPlanDismissed) {
    bar.style.display = 'none';
    return;
  }
  const prevDate = offsetStr(-1, rikeSelectedDate);
  const prevPlan = (getState().rike.days[prevDate]?.tomorrow || '').trim();
  if (!prevPlan) {
    bar.style.display = 'none';
    return;
  }
  const parts = prevPlan
    .split(/[；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const existingTexts = new Set((d.tasks || []).map((t) => t.text.trim()));
  const allAdopted = parts.length > 0 && parts.every((p) => existingTexts.has(p));
  if (allAdopted) {
    bar.style.display = 'none';
    return;
  }
  txtEl.textContent = prevPlan;
  bar.style.display = 'flex';
}

export function adoptYesterdayPlan() {
  const prevDate = offsetStr(-1, rikeSelectedDate);
  const prevPlan = (getState().rike.days[prevDate]?.tomorrow || '').trim();
  if (!prevPlan) return;
  const d = getRikeDay(rikeSelectedDate);
  const existing = new Set((d.tasks || []).map((t) => t.text.trim()));
  const parts = prevPlan
    .split(/[；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const now = Date.now();
  let added = 0;
  for (const text of parts) {
    if (d.tasks.length >= 3) break;
    if (existing.has(text)) continue;
    d.tasks.push({
      id: `mit_${now}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      done: false,
      updatedAt: now
    });
    existing.add(text);
    added++;
  }
  if (!added) {
    toast('今日 3 条主线已满或已包含昨日计划');
    return;
  }
  d.prevPlanDismissed = true;
  d.fieldTs.prevPlanDismissed = now;
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  saveState();
  flashAutoSaved();
  renderRikeChecklist('mit', d);
  renderYesterdayPlanBanner(d);
  toast(`已将 ${added} 条昨日计划加入今日主线`);
}

export function dismissYesterdayPlan() {
  const d = getRikeDay(rikeSelectedDate);
  const now = Date.now();
  d.prevPlanDismissed = true;
  d.fieldTs.prevPlanDismissed = now;
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  saveState();
  renderYesterdayPlanBanner(d);
}

export function startDueReviewFromRike() {
  requestSwitchView('hub');
  startScenarioQuiz('due');
}

// ==================== UNIFIED CHECKLISTS FOR FITNESS, READING & MIT ====================
function renderRikeChecklist(kind, dayObj) {
  const meta = CHECKLIST_META[kind];
  if (!meta) return;
  const d = dayObj || getRikeDay(rikeSelectedDate);
  const items = d[meta.field] || [];
  const listEl = document.getElementById(meta.listId);
  if (!listEl) return;

  if (kind === 'mit') {
    const rollBtn = document.getElementById('rkMitRolloverBtn');
    const unfinished = items.filter((t) => !t.done).length;
    if (rollBtn) rollBtn.style.display = unfinished > 0 ? 'inline-flex' : 'none';
  } else if (kind === 'fit' || kind === 'read') {
    const copyBtn = document.getElementById(kind === 'fit' ? 'rkCopyPrevFitBtn' : 'rkCopyPrevReadBtn');
    if (copyBtn) {
      const prevDate = offsetStr(-1, rikeSelectedDate);
      const prevItems = (getState().rike.days[prevDate] || {})[meta.field] || [];
      copyBtn.style.display = !items.length && prevItems.length > 0 ? 'inline-flex' : 'none';
    }
  }

  if (!items.length) {
    listEl.style.display = 'none';
    listEl.innerHTML = '';
  } else {
    listEl.style.display = 'flex';
    listEl.innerHTML = items
      .map(
        (t) => `
      <div class="mit-row ${t.done ? 'done' : ''}">
        <input type="checkbox" ${t.done ? 'checked' : ''} onchange="toggleRikeCheckItem('${kind}', '${t.id}')" />
        <span class="mit-text">${esc(t.text)}</span>
        <button type="button" class="btn btn-xs btn-ghost" title="删除此项" onclick="deleteRikeCheckItem('${kind}', '${t.id}')">${icon('x', 'ic-sm')}</button>
      </div>
    `
      )
      .join('');
  }
}

export function copyYesterdayChecklist(kind) {
  const meta = CHECKLIST_META[kind];
  if (!meta) return;
  const prevDate = offsetStr(-1, rikeSelectedDate);
  const prevItems = (getState().rike.days[prevDate] || {})[meta.field] || [];
  if (!prevItems.length) {
    toast('昨日暂无可沿用的条目');
    return;
  }
  const d = getRikeDay(rikeSelectedDate);
  const existing = new Set((d[meta.field] || []).map((x) => x.text.trim()));
  const now = Date.now();
  let added = 0;
  for (const it of prevItems) {
    if (d[meta.field].length >= meta.max) break;
    const txt = (it.text || '').trim();
    if (!txt || existing.has(txt)) continue;
    d[meta.field].push({
      id: `${kind}_${now}_${Math.random().toString(36).slice(2, 6)}`,
      text: txt,
      done: false,
      updatedAt: now
    });
    existing.add(txt);
    added++;
  }
  if (!added) {
    toast('今日已包含昨日全部条目');
    return;
  }
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  saveState();
  flashAutoSaved();
  renderRikeChecklist(kind, d);
  toast(`已沿用昨日 ${added} 项`);
}

function parseFixedRules(raw) {
  return String(raw || '')
    .split(/[；;、\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderFixedRulePills(cfg, dayObj) {
  const wrap = document.getElementById('rkFixedRulesPills');
  if (!wrap) return;
  const rules = parseFixedRules(cfg.fixedRules);
  if (!rules.length) {
    wrap.innerHTML = '<span class="muted">可在「日课标准与目标」中添加固定自省项</span>';
    return;
  }
  const map = dayObj.fixedChecked || {};
  wrap.innerHTML = rules
    .map((rule, idx) => {
      const ok = !!map[rule];
      return `<button type="button" class="fixed-rule-pill ${ok ? 'checked' : ''}" onclick="toggleFixedRule(${idx})">${ok ? '✓' : '○'} ${esc(rule)}</button>`;
    })
    .join('');
}

export function toggleFixedRule(idx) {
  const state = getState();
  const rules = parseFixedRules(state.rike.config.fixedRules);
  const rule = rules[idx];
  if (!rule) return;
  const d = getRikeDay(rikeSelectedDate);
  if (!d.fixedChecked || typeof d.fixedChecked !== 'object') d.fixedChecked = {};
  const now = Date.now();
  d.fixedChecked[rule] = !d.fixedChecked[rule];
  d.fieldTs['fx_' + rule] = now;
  d.updatedAt = now;
  state.rike.days[rikeSelectedDate] = d;
  if (d.fixedChecked[rule]) markDateActive(rikeSelectedDate);
  saveState();
  flashAutoSaved();
  renderFixedRulePills(state.rike.config, d);
}

function syncStatusPills(val) {
  const hidden = document.getElementById('rkStatusSel');
  if (hidden) hidden.value = val;
  document.querySelectorAll('#rkStatusPills .status-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.val === val);
  });
}

export function setRikeStatus(val) {
  syncStatusPills(val);
  saveRikeDay(false);
}

export function addRikeCheckItem(kind) {
  const meta = CHECKLIST_META[kind];
  if (!meta) return;
  const input = document.getElementById(meta.inputId);
  const text = (input?.value || '').trim();
  if (!text) return;
  const d = getRikeDay(rikeSelectedDate);
  const list = d[meta.field];
  if (list.length >= meta.max) {
    toast(meta.maxTip);
    return;
  }
  const now = Date.now();
  list.push({
    id: `${kind}_${now}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    done: false,
    updatedAt: now
  });
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  input.value = '';
  saveState();
  flashAutoSaved();
  renderRikeChecklist(kind, d);
}

export function toggleRikeCheckItem(kind, itemId) {
  const meta = CHECKLIST_META[kind];
  if (!meta) return;
  const d = getRikeDay(rikeSelectedDate);
  const list = d[meta.field] || [];
  const t = list.find((x) => x.id === itemId);
  if (!t) return;
  const now = Date.now();
  t.done = !t.done;
  t.updatedAt = now;

  if (list.length > 0 && list.every((x) => x.done)) {
    d[meta.chkField] = true;
    d.fieldTs[meta.chkField] = now;
    const chkEl = document.getElementById(meta.chkId);
    if (chkEl) chkEl.checked = true;
    document.getElementById(meta.cardId)?.classList.add('done');
  }
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  if (rikeDayCount(d) > 0 || d.premise) markDateActive(rikeSelectedDate);

  const sc = rikeDayCount(d);
  const badge = document.getElementById('rkTodayScoreBadge');
  if (badge) {
    badge.textContent = `${rikeSelectedDate === todayStr() ? '今日' : rikeSelectedDate.slice(5)} ${sc} / 7${d.minimalMode ? ' · 保底' : ''}`;
  }
  updateRikeDayProgress(sc, !!d.minimalMode);

  saveState();
  flashAutoSaved();
  renderRikeChecklist(kind, d);
  requestRenderTopStats();
  renderRikeCalendar();
  renderRikeDiagnostics();
}

export function deleteRikeCheckItem(kind, itemId) {
  const meta = CHECKLIST_META[kind];
  if (!meta) return;
  const targetDate = rikeSelectedDate;
  const d = getRikeDay(targetDate);
  const list = d[meta.field] || [];
  const pos = list.findIndex((x) => x.id === itemId);
  if (pos === -1) return;
  const removed = JSON.parse(JSON.stringify(list[pos]));
  list.splice(pos, 1);
  markDeletedId(itemId);
  d.updatedAt = Date.now();
  getState().rike.days[targetDate] = d;
  saveState();
  flashAutoSaved();
  renderRikeChecklist(kind, d);
  toast(`已删除「${removed.text.slice(0, 18)}${removed.text.length > 18 ? '…' : ''}」`, {
    actionLabel: '撤销',
    onAction: () => {
      unmarkDeletedId(removed.id);
      const td = getRikeDay(targetDate);
      const curList = td[meta.field] || [];
      if (!curList.some((x) => x.id === removed.id)) {
        removed.updatedAt = Date.now();
        curList.splice(Math.min(pos, curList.length), 0, removed);
        td[meta.field] = curList;
        td.updatedAt = Date.now();
        getState().rike.days[targetDate] = td;
        saveState();
        if (rikeSelectedDate === targetDate) renderRikeChecklist(kind, td);
        toast('已恢复该子项');
      }
    }
  });
}

export function rolloverUnfinishedTasks() {
  const d = getRikeDay(rikeSelectedDate);
  const unfinished = (d.tasks || []).filter((t) => !t.done);
  if (!unfinished.length) {
    toast('今日主线任务已全部完成');
    return;
  }
  const nextDate = offsetStr(1, rikeSelectedDate);
  const nextDay = getRikeDay(nextDate);
  const existingTexts = new Set((nextDay.tasks || []).map((t) => t.text));
  let added = 0;
  unfinished.forEach((t, idx) => {
    if (!existingTexts.has(t.text) && nextDay.tasks.length < 3) {
      const now = Date.now();
      nextDay.tasks.push({
        id: `mit_${now}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        text: t.text,
        done: false,
        updatedAt: now
      });
      existingTexts.add(t.text);
      added++;
    }
  });
  if (!added) {
    toast(`${nextDate} 的 3 条主线已满或已包含这些任务`);
    return;
  }
  nextDay.updatedAt = Date.now();
  getState().rike.days[nextDate] = nextDay;
  saveState();
  toast(`已将 ${added} 条未完成主线任务顺延至 ${nextDate}`);
}

export function toggleMinimalMode() {
  const d = getRikeDay(rikeSelectedDate);
  const now = Date.now();
  d.minimalMode = !d.minimalMode;
  d.fieldTs.minimalMode = now;
  d.updatedAt = now;
  getState().rike.days[rikeSelectedDate] = d;
  if (d.minimalMode) markDateActive(rikeSelectedDate);
  saveState();
  flashAutoSaved();
  renderRikeView();
  requestRenderTopStats();
  toast(
    d.minimalMode
      ? '已开启极忙保底版：今日降量守底线，绝不断链'
      : '已切回标准日课模式'
  );
}

function updateRikeDayProgress(score, isMinimal) {
  const fill = document.getElementById('rkDayProgFill');
  if (!fill) return;
  const pct = Math.max(0, Math.min(100, Math.round((score / 7) * 100)));
  fill.style.width = `${pct}%`;
  fill.classList.toggle('full', score >= 7);
  fill.classList.toggle('minimal', !!isMinimal && score < 7);
}

// ==================== DAY CRUD & PLEDGE / SYNC ====================
export function selectRikeDate(dStr) {
  if (!dStr) return;
  rikeSelectedDate = dStr;
  const parts = dStr.split('-');
  calYear = parseInt(parts[0], 10);
  calMonth = parseInt(parts[1], 10) - 1;
  renderRikeView();
}

export function shiftRikeDate(delta) {
  selectRikeDate(offsetStr(delta, rikeSelectedDate));
}

export function saveRikeDay(showMsg) {
  const state = getState();
  const prev = getRikeDay(rikeSelectedDate);
  const now = Date.now();
  const nextFieldTs = Object.assign({}, prev.fieldTs || {});
  const obj = {
    premise: document.getElementById('rkPremiseChk').checked,
    premiseNote: document.getElementById('rkPremiseNote').value.trim(),
    minimalMode: !!prev.minimalMode,
    prevPlanDismissed: !!prev.prevPlanDismissed,
    fitItems: prev.fitItems || [],
    readItems: prev.readItems || [],
    tasks: prev.tasks || [],
    fixedChecked: prev.fixedChecked || {},
    c1: document.getElementById('rkC1').checked,
    sleepTime: document.getElementById('rkSleepTime').value,
    wakeTime: document.getElementById('rkWakeTime').value,
    n1: document.getElementById('rkN1').value.trim(),
    c2: document.getElementById('rkC2').checked,
    n2: document.getElementById('rkN2').value.trim(),
    c3: document.getElementById('rkC3').checked,
    n3: document.getElementById('rkN3').value.trim(),
    c4: document.getElementById('rkC4').checked,
    chantNum: document.getElementById('rkChantNum').value.trim(),
    n4: document.getElementById('rkN4').value.trim(),
    c5: document.getElementById('rkC5').checked,
    n5: document.getElementById('rkN5').value.trim(),
    c6: document.getElementById('rkC6').checked,
    n6: document.getElementById('rkN6').value.trim(),
    c7: document.getElementById('rkC7').checked,
    status: document.getElementById('rkStatusSel').value,
    gain: document.getElementById('rkGain').value.trim(),
    flaw: document.getElementById('rkFlaw').value.trim(),
    thanks: document.getElementById('rkThanks').value.trim(),
    tomorrow: document.getElementById('rkTomorrow').value.trim(),
    fieldTs: nextFieldTs,
    updatedAt: now
  };
  [
    'premise', 'premiseNote', 'c1', 'sleepTime', 'wakeTime', 'n1',
    'c2', 'n2', 'c3', 'n3', 'c4', 'chantNum', 'n4', 'c5', 'n5',
    'c6', 'n6', 'c7', 'status', 'gain', 'flaw', 'thanks', 'tomorrow'
  ].forEach((k) => {
    if (obj[k] !== prev[k]) nextFieldTs[k] = now;
  });

  state.rike.days[rikeSelectedDate] = obj;
  if (rikeDayCount(obj) > 0 || obj.premise || obj.minimalMode) markDateActive(rikeSelectedDate);

  document.getElementById('rkPremiseBar').classList.toggle('checked', obj.premise);
  for (let i = 1; i <= 7; i++) {
    document.getElementById('sItem' + i).classList.toggle('done', obj['c' + i]);
  }
  const sc = rikeDayCount(obj);
  updateRikeDayProgress(sc, !!obj.minimalMode);
  const badge = document.getElementById('rkTodayScoreBadge');
  badge.textContent = `${rikeSelectedDate === todayStr() ? '今日' : rikeSelectedDate.slice(5)} ${sc} / 7${obj.minimalMode ? ' · 保底' : ''}`;

  saveState();
  flashAutoSaved();
  requestRenderTopStats();
  renderRikeCalendar();
  renderRikeDiagnostics();
  if (showMsg) toast(`${rikeSelectedDate} 日课日记已保存（完成 ${sc}/7 项）`);
}

export function togglePledgeReader() {
  const el = document.getElementById('pledgeReaderWrap');
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

export function markPledgeRead() {
  document.getElementById('rkC4').checked = true;
  if (!document.getElementById('rkN4').value.trim()) {
    document.getElementById('rkN4').value = '早起诚敬宣读《生命重生誓言》一遍';
  }
  document.getElementById('pledgeReaderWrap').style.display = 'none';
  saveRikeDay(false);
  toast('已完成今日立志宣读');
}

export function addChantCount(delta) {
  const el = document.getElementById('rkChantNum');
  const v = (parseInt(el.value, 10) || 0) + delta;
  el.value = v;
  document.getElementById('rkC4').checked = true;
  saveRikeDay(false);
}

export function syncReadingToRike() {
  const state = getState();
  const corpusMap = getCorpusMap();
  const targetDate = rikeSelectedDate;
  const touchedToday = [];
  Object.keys(state.notes).forEach((id) => {
    const n = state.notes[id];
    const art = corpusMap[id];
    if (!art) return;
    let cnt = 0;
    (n.rounds || []).forEach((rd) => {
      (rd.items || []).forEach((it) => {
        if (
          (it.date && it.date === targetDate) ||
          (it.time && it.time.startsWith(targetDate.slice(5)))
        ) {
          cnt++;
        }
      });
    });
    if (cnt > 0) {
      const bk = art.bookShort ? `${art.bookShort}·` : '';
      touchedToday.push(`《${bk}${art.t}》（${cnt}条批注）`);
    }
  });

  const studyMins = getStudyMinutesForDate(targetDate);
  if (!touchedToday.length && studyMins <= 0) {
    toast(`在读书板块尚未查到 ${targetDate} 的精读批注或计时记录，你也可以手动添加条目`);
    return;
  }
  const parts = [];
  if (studyMins > 0) parts.push(`专注计时 ${studyMins} 分钟`);
  if (touchedToday.length) parts.push(touchedToday.join('、'));
  const summary = `精读：${parts.join(' · ')}`;
  const d = getRikeDay(targetDate);
  const now = Date.now();
  const existing = (d.readItems || []).find(
    (x) => x.text.startsWith('精读：') || x.text.startsWith('精读《毛选》：')
  );
  if (existing) {
    existing.text = summary;
    existing.done = true;
    existing.updatedAt = now;
  } else if (d.readItems.length < 8) {
    d.readItems.unshift({
      id: `read_sync_${now}`,
      text: summary,
      done: true,
      updatedAt: now
    });
  }
  state.rike.days[targetDate] = d;
  document.getElementById('rkN3').value = summary;
  document.getElementById('rkC3').checked = true;
  saveRikeDay(false);
  renderRikeChecklist('read', d);
  toast(`已同步：${summary}`);
}

// ==================== CALENDAR & 30-DAY WEAKEST-LINK DIAGNOSTICS ====================
export function shiftCalMonth(delta) {
  calMonth += delta;
  if (calMonth < 0) {
    calMonth = 11;
    calYear--;
  }
  if (calMonth > 11) {
    calMonth = 0;
    calYear++;
  }
  renderRikeCalendar();
}

export function renderRikeCalendar() {
  const state = getState();
  const ym = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  document.getElementById('calMonthLabel').textContent = `${calYear}年${calMonth + 1}月`;
  document.getElementById('rkMonthSumTitle').textContent = ym;
  document.getElementById('rkMonthSummary').value = (state.rike.months || {})[ym] || '';

  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const wds = ['日', '一', '二', '三', '四', '五', '六'];

  let fullDays = 0;
  let activeDays = 0;
  let minDays = 0;
  let html = wds.map((w) => `<div class="cal-wd">${w}</div>`).join('');
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty"></div>';

  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${ym}-${String(day).padStart(2, '0')}`;
    const rec = state.rike.days[ds];
    const sc = rikeDayCount(rec);
    const isWarn = rec && rec.status && rec.status.includes('失守');
    const isMin = !!(rec && rec.minimalMode);
    let lvl = '';
    if (isWarn) {
      lvl = 'lvl-warn';
    } else if (sc >= 7) {
      lvl = 'lvl-full';
      fullDays++;
      activeDays++;
    } else if (isMin && sc >= 1) {
      lvl = 'lvl-min';
      minDays++;
      activeDays++;
    } else if (sc >= 5) {
      lvl = 'lvl-good';
      activeDays++;
    } else if (sc >= 1) {
      lvl = 'lvl-part';
      activeDays++;
    }

    const selCls = ds === rikeSelectedDate ? 'selected' : '';
    const subDot = isMin && sc < 7 ? '保' : sc > 0 ? `${sc}/7` : '';
    const doneNames = rec
      ? RIKE_ITEM_LABELS.filter((_, idx) => !!rec['c' + (idx + 1)]).join('、')
      : '';
    const tipParts = [
      `${ds} · 完成 ${sc}/7${isMin ? '（保底版）' : ''}`,
      rec && rec.status ? `状态：${rec.status}` : '',
      doneNames ? `已落实：${doneNames}` : '',
      rec && rec.gain ? `收获：${rec.gain.slice(0, 36)}${rec.gain.length > 36 ? '…' : ''}` : ''
    ].filter(Boolean);
    html += `<div class="cal-day ${lvl} ${selCls}" onclick="selectRikeDate('${ds}')" onmouseenter="previewCalDay('${ds}')" onmouseleave="previewCalDay()" title="${esc(tipParts.join('\n'))}">
      <span>${day}</span>
      ${subDot ? `<span class="cal-dot">${subDot}</span>` : ''}
    </div>`;
  }
  document.getElementById('calGrid').innerHTML = html;
  previewCalDay(rikeSelectedDate);
  document.getElementById('rkMonthStatsTxt').textContent =
    `本月打卡 ${activeDays} 天 · 满 7 项 ${fullDays} 天${minDays ? ` · 保底 ${minDays} 天` : ''}`;
}

export function previewCalDay(dStr) {
  const el = document.getElementById('calPreviewStrip');
  if (!el) return;
  const ds = dStr || rikeSelectedDate;
  const rec = getState().rike.days[ds];
  const sc = rikeDayCount(rec);
  if (!rec || (sc === 0 && !rec.gain && !rec.flaw && !rec.premise)) {
    el.innerHTML = `<div class="cal-preview-head"><span>${esc(ds)}</span><span class="muted">暂无打卡记录</span></div>`;
    return;
  }
  const st = rec.status || '清净稳固 · 落实到位';
  const dotColor = st.includes('失守')
    ? 'var(--red)'
    : st.includes('起伏')
      ? 'var(--amber)'
      : st.includes('尚可')
        ? 'var(--blue)'
        : 'var(--green)';
  const shortSt = st.split('·')[0].trim();
  const snippet = (rec.gain || rec.flaw || rec.n3 || rec.n6 || '').trim();
  el.innerHTML = `
    <div class="cal-preview-head">
      <span class="flex" style="gap:5px;">
        <span class="st-dot" style="background:${dotColor};"></span>
        <span>${esc(ds)} · ${esc(shortSt)}</span>
      </span>
      <span class="muted">${sc}/7${rec.minimalMode ? ' · 保底' : ''}</span>
    </div>
    ${snippet ? `<div class="cal-preview-gain">${esc(snippet)}</div>` : ''}
  `;
}

export function renderRikeDiagnostics() {
  const listEl = document.getElementById('rkDiagList');
  const summaryEl = document.getElementById('rkDiagSummary');
  if (!listEl || !summaryEl) return;

  const daysMap = getState().rike.days || {};
  const cutoff = offsetStr(-29);
  const today = todayStr();
  const recentKeys = Object.keys(daysMap).filter((k) => {
    if (k < cutoff || k > today) return false;
    const rec = daysMap[k];
    return rikeDayCount(rec) > 0 || rec?.premise || rec?.minimalMode;
  });

  if (!recentKeys.length) {
    summaryEl.textContent = '开始记录日课后，自动统计近 30 天各单项落实率并定位短板。';
    listEl.innerHTML = '';
    return;
  }

  const total = recentKeys.length;
  const stats = RIKE_ITEM_LABELS.map((label, idx) => {
    const key = 'c' + (idx + 1);
    const doneCnt = recentKeys.filter((d) => !!daysMap[d]?.[key]).length;
    const pct = Math.round((doneCnt / total) * 100);
    return { label, doneCnt, pct };
  });

  const weakest = stats.reduce((min, cur) => (cur.pct < min.pct ? cur : min), stats[0]);
  summaryEl.innerHTML = `近 30 天实修 <strong>${total}</strong> 天 · ${
    weakest.pct < 80
      ? `薄弱短板：<strong style="color:var(--red-dark);">${weakest.label}（${weakest.pct}%）</strong>`
      : '<strong style="color:var(--green);">七项全线稳固（均 ≥ 80%）</strong>'
  }`;

  listEl.innerHTML = stats
    .map((s) => {
      const cls = s.pct < 50 ? 'weak' : s.pct < 80 ? 'mid' : '';
      return `
      <div class="diag-row ${cls}">
        <span class="diag-label">${s.label}</span>
        <div class="diag-track"><div class="diag-fill" style="width:${s.pct}%;"></div></div>
        <span class="diag-pct">${s.pct}%</span>
      </div>
    `;
    })
    .join('');
}

export function saveMonthlySummary() {
  const state = getState();
  const ym = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  if (!state.rike.months) state.rike.months = {};
  state.rike.months[ym] = document.getElementById('rkMonthSummary').value.trim();
  saveState();
  toast(`${ym} 月末反思总结已保存`);
}

export function openRikeStdModal() {
  const c = getState().rike.config;
  document.getElementById('rsBelief').value = c.belief;
  document.getElementById('rsMode').value = c.mode;
  document.getElementById('rsPremise').value = c.premise;
  for (let i = 1; i <= 7; i++) {
    const el = document.getElementById('rs' + i);
    if (el) el.value = c['s' + i] || '';
  }
  const minEl = document.getElementById('rsMinimalStd');
  if (minEl) minEl.value = c.minimalStd || '';
  document.getElementById('rsFixed').value = c.fixedRules;
  document.getElementById('rsGoalShort').value = c.goalShort;
  document.getElementById('rsGoalMid').value = c.goalMid;
  document.getElementById('rsGoalLong').value = c.goalLong;
  document.getElementById('rsPledge').value = c.pledge;
  openModal('rikeStdModal');
}

export function saveRikeStd() {
  const c = getState().rike.config;
  c.belief = document.getElementById('rsBelief').value.trim() || '彻底告别过去，活出全新生命';
  c.mode = document.getElementById('rsMode').value;
  c.premise = document.getElementById('rsPremise').value.trim();
  for (let i = 1; i <= 7; i++) {
    const el = document.getElementById('rs' + i);
    if (el) c['s' + i] = el.value.trim();
  }
  const minEl = document.getElementById('rsMinimalStd');
  if (minEl) c.minimalStd = minEl.value.trim();
  c.fixedRules = document.getElementById('rsFixed').value.trim();
  c.goalShort = document.getElementById('rsGoalShort').value.trim();
  c.goalMid = document.getElementById('rsGoalMid').value.trim();
  c.goalLong = document.getElementById('rsGoalLong').value.trim();
  c.pledge = document.getElementById('rsPledge').value.trim() || DEFAULT_PLEDGE;
  c.updatedAt = Date.now();
  saveState();
  closeModal('rikeStdModal');
  renderRikeView();
  toast('《日课标准》与奋斗蓝图已更新');
}

export function copyTodayRikeDiary() {
  saveRikeDay(false);
  copyText(formatRikeDiaryText(rikeSelectedDate));
}

export function askRikeReviewAI() {
  saveRikeDay(false);
  const diary = formatRikeDiaryText(rikeSelectedDate);
  const prompt =
    STRICT_ROLE +
    `这是我今天的《修身七部曲》日课日记（参考“整体迁移、以楔除楔、扶正为本”的系统修身逻辑）：
${diary}

请帮我做一次 200 字以内的简明点评：
1. 从“生态系统/整体合力”角度，指出我今天哪条薄弱环节最容易拖垮整体状态？
2. 针对我的【不足】，给出明天 1 个极具体、不可能失败的“微习惯”改进动作。`;
  openAiModal({
    title: `AI 日课复盘（${rikeSelectedDate}）`,
    prompt,
    pasteLabel: '把 AI 给出的明天改进小动作贴回来，追加进「明日计划」：',
    onApply: (txt) => {
      const el = document.getElementById('rkTomorrow');
      el.value = (el.value ? el.value + '；' : '') + txt.trim();
      saveRikeDay(false);
      toast('已追加至明日计划');
    }
  });
}

export function initRikeListeners() {
  [
    ['rkFitInput', 'fit'],
    ['rkReadInput', 'read'],
    ['rkMitInput', 'mit']
  ].forEach(([id, kind]) => {
    document.getElementById(id)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addRikeCheckItem(kind);
      }
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkMidnightRollover();
  });
  window.addEventListener('focus', () => checkMidnightRollover());
}
