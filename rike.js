import { STRICT_ROLE, DEFAULT_PLEDGE } from './constants.js';
import { todayStr, esc, copyText, openModal, closeModal, toast } from './utils.js';
import {
  getState,
  saveState,
  getCorpusMap,
  markDateActive,
  rikeDayCount,
  getRikeDay,
  requestRenderTopStats
} from './state.js';
import { formatRikeDiaryText } from './export.js';
import { openAiModal } from './ai.js';

let rikeSelectedDate = todayStr();
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth(); // 0-11

export function renderRikeView() {
  const state = getState();
  const cfg = state.rike.config;
  const d = getRikeDay(rikeSelectedDate);

  // Stage progress (counted by total recorded days with >= 4 items done)
  const validDays = Object.keys(state.rike.days).filter((k) => rikeDayCount(state.rike.days[k]) >= 4).length;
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

  // Standards hints
  document.getElementById('rkPremiseStdTxt').textContent = cfg.premise;
  for (let i = 1; i <= 6; i++) {
    document.getElementById('rkStd' + i).textContent = '标准：' + cfg['s' + i];
  }
  document.getElementById('rkFixedRulesTxt').textContent = cfg.fixedRules;
  document.getElementById('pledgeBodyText').textContent = cfg.pledge;

  // Toggle 通行版 vs 别行版 for item 4
  const isBie = cfg.mode === 'biexing';
  document.getElementById('rkTitle4').textContent = isBie ? '四、持诵【静心持诵】' : '四、持诵【宣读重生誓言】';
  document.getElementById('btnTogglePledge').style.display = isBie ? 'none' : 'inline-flex';
  document.getElementById('chantCounterWrap').style.display = isBie ? 'flex' : 'none';
  if (isBie) document.getElementById('pledgeReaderWrap').style.display = 'none';

  // Populate day fields
  document.getElementById('rkDatePicker').value = rikeSelectedDate;
  document.getElementById('rkPremiseChk').checked = !!d.premise;
  document.getElementById('rkPremiseNote').value = d.premiseNote || '';
  document.getElementById('rkPremiseBar').classList.toggle('checked', !!d.premise);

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

  document.getElementById('rkStatusSel').value = d.status || '清净稳固 · 落实到位';
  document.getElementById('rkGain').value = d.gain || '';
  document.getElementById('rkFlaw').value = d.flaw || '';
  document.getElementById('rkThanks').value = d.thanks || '';
  document.getElementById('rkTomorrow').value = d.tomorrow || '';

  const score = rikeDayCount(d);
  document.getElementById('rkTodayScoreBadge').textContent = `${rikeSelectedDate === todayStr() ? '今日' : rikeSelectedDate.slice(5)}完成 ${score} / 7`;

  // Goals display
  document.getElementById('rkGoalsDisplay').innerHTML = `
    <div><strong>• 短期目标：</strong>${esc(cfg.goalShort)}</div>
    <div><strong>• 1–3年目标：</strong>${esc(cfg.goalMid)}</div>
    <div><strong>• 长期愿景：</strong>${esc(cfg.goalLong)}</div>
  `;

  renderRikeCalendar();
}

export function selectRikeDate(dStr) {
  if (!dStr) return;
  rikeSelectedDate = dStr;
  const parts = dStr.split('-');
  calYear = parseInt(parts[0], 10);
  calMonth = parseInt(parts[1], 10) - 1;
  renderRikeView();
}

export function saveRikeDay(showMsg) {
  const state = getState();
  const obj = {
    premise: document.getElementById('rkPremiseChk').checked,
    premiseNote: document.getElementById('rkPremiseNote').value.trim(),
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
    updatedAt: Date.now()
  };
  state.rike.days[rikeSelectedDate] = obj;
  if (rikeDayCount(obj) > 0 || obj.premise) markDateActive(rikeSelectedDate);

  // Update visual highlights immediately
  document.getElementById('rkPremiseBar').classList.toggle('checked', obj.premise);
  for (let i = 1; i <= 7; i++) {
    document.getElementById('sItem' + i).classList.toggle('done', obj['c' + i]);
  }
  const sc = rikeDayCount(obj);
  document.getElementById('rkTodayScoreBadge').textContent = `${rikeSelectedDate === todayStr() ? '今日' : rikeSelectedDate.slice(5)}完成 ${sc} / 7`;

  saveState();
  requestRenderTopStats();
  renderRikeCalendar();
  if (showMsg) toast(`💾 ${rikeSelectedDate} 日课日记已保存（完成 ${sc}/7 项）`);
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
  toast('✅ 已完成今日立志宣读！');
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
        if ((it.date && it.date === targetDate) || (it.time && it.time.startsWith(targetDate.slice(5)))) {
          cnt++;
        }
      });
    });
    if (cnt > 0) touchedToday.push(`《${art.t}》（${cnt}条批注）`);
  });

  if (!touchedToday.length) {
    toast(`在读书板块尚未查到 ${targetDate} 的《毛选》批注记录，你也可以直接手动填写`);
    return;
  }
  const summary = `精读《毛选》：${touchedToday.join('、')}`;
  document.getElementById('rkN3').value = summary;
  document.getElementById('rkC3').checked = true;
  saveRikeDay(false);
  toast(`🔄 已同步：${summary}`);
}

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
  let html = wds.map((w) => `<div class="cal-wd">${w}</div>`).join('');
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty"></div>';

  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${ym}-${String(day).padStart(2, '0')}`;
    const rec = state.rike.days[ds];
    const sc = rikeDayCount(rec);
    const isWarn = rec && rec.status && rec.status.includes('失守');
    let lvl = '';
    if (isWarn) lvl = 'lvl-warn';
    else if (sc >= 7) {
      lvl = 'lvl-full';
      fullDays++;
      activeDays++;
    } else if (sc >= 5) {
      lvl = 'lvl-good';
      activeDays++;
    } else if (sc >= 1) {
      lvl = 'lvl-part';
      activeDays++;
    }

    const selCls = ds === rikeSelectedDate ? 'selected' : '';
    html += `<div class="cal-day ${lvl} ${selCls}" onclick="selectRikeDate('${ds}')" title="${ds}：完成 ${sc}/7">
      <span>${day}</span>
      ${sc > 0 ? `<span class="cal-dot">${sc}/7</span>` : ''}
    </div>`;
  }
  document.getElementById('calGrid').innerHTML = html;
  document.getElementById('rkMonthStatsTxt').textContent = `本月已打卡 ${activeDays} 天 · 满 7 项圆满 ${fullDays} 天`;
}

export function saveMonthlySummary() {
  const state = getState();
  const ym = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  if (!state.rike.months) state.rike.months = {};
  state.rike.months[ym] = document.getElementById('rkMonthSummary').value.trim();
  saveState();
  toast(`💾 ${ym} 月末反思总结已保存`);
}

export function openRikeStdModal() {
  const c = getState().rike.config;
  document.getElementById('rsBelief').value = c.belief;
  document.getElementById('rsMode').value = c.mode;
  document.getElementById('rsPremise').value = c.premise;
  for (let i = 1; i <= 6; i++) document.getElementById('rs' + i).value = c['s' + i];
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
  for (let i = 1; i <= 6; i++) c['s' + i] = document.getElementById('rs' + i).value.trim();
  c.fixedRules = document.getElementById('rsFixed').value.trim();
  c.goalShort = document.getElementById('rsGoalShort').value.trim();
  c.goalMid = document.getElementById('rsGoalMid').value.trim();
  c.goalLong = document.getElementById('rsGoalLong').value.trim();
  c.pledge = document.getElementById('rsPledge').value.trim() || DEFAULT_PLEDGE;
  c.updatedAt = Date.now();
  saveState();
  closeModal('rikeStdModal');
  renderRikeView();
  toast('📋 《日课标准》与奋斗蓝图已更新');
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
    title: `✨ AI 日课复盘（${rikeSelectedDate}）`,
    prompt,
    pasteLabel: '把 AI 给出的明天改进小动作贴回来，追加进「明日计划」：',
    onApply: (txt) => {
      const el = document.getElementById('rkTomorrow');
      el.value = (el.value ? el.value + '；' : '') + txt.trim();
      saveRikeDay(true);
    }
  });
}
