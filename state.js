import { STATE_KEY, LEGACY_KEY, STRATEGY_KEYWORDS, DEFAULT_PLEDGE } from './constants.js';
import { todayStr, offsetStr, toast } from './utils.js';

let corpusList = [];
let corpusMap = {};
let currentViewName = 'rike';

let onStateChangedHook = null;
let appHooks = {
  renderAll: () => {},
  renderTopStats: () => {},
  switchView: () => {}
};

export function registerAppHooks(hooks) {
  appHooks = Object.assign(appHooks, hooks || {});
}

export function setOnStateChanged(cb) {
  onStateChangedHook = typeof cb === 'function' ? cb : null;
}

export function requestRenderAll() {
  appHooks.renderAll();
}

export function requestRenderTopStats() {
  appHooks.renderTopStats();
}

export function requestSwitchView(viewName) {
  appHooks.switchView(viewName);
}

export function getCurrentView() {
  return currentViewName;
}

export function setCurrentView(v) {
  currentViewName = v;
}

export function setCorpus(list) {
  corpusList = Array.isArray(list) ? list : [];
  corpusMap = {};
  corpusList.forEach((a) => {
    corpusMap[a.id] = a;
  });
}

export function getCorpus() {
  return corpusList;
}

export function getCorpusMap() {
  return corpusMap;
}

export function getArticleById(id) {
  return corpusMap[id];
}

export function makeRound(num) {
  return {
    round: num,
    date: todayStr(),
    bg: '',
    guess: '',
    items: [],
    groupNotes: '',
    sealed: false
  };
}

export function defaultRikeConfig() {
  return {
    mode: 'tongxing', // 'tongxing' | 'biexing'
    belief: '彻底告别过去，活出全新生命',
    premise: '节制上网，远离一切不良信息，晚间无事断网',
    s1: '每晚 22:30 前入睡，次日 06:00 起床',
    s2: '运动锻炼至少 30 分钟（力量/跑步/快走/养生功法，微汗为宜）',
    s3: '精读《毛选》或经典至少 20–30 分钟并留痕批注',
    s4: '早起诚敬宣读《生命重生誓言》一遍（别行版可切计数）',
    s5: '孝亲感恩，生活中日行一善',
    s6: '专注主业学习/科研工作，洒扫庭除，习劳精进',
    fixedRules: '力戒久视刷屏；节用保身（节劳/节饮食）；谨言慎行，今日事今日毕',
    goalShort: '稳定落实修身七部曲 30 天，主业与体能稳步推进',
    goalMid: '夯实专业能力、体能进阶、精读完《毛选》核心篇目',
    goalLong: '身心康健、人格独立、知行合一、成就踏实有为的人生',
    pledge: DEFAULT_PLEDGE,
    updatedAt: 0
  };
}

export function blankRikeDay() {
  return {
    premise: false,
    premiseNote: '',
    c1: false,
    sleepTime: '22:30',
    wakeTime: '06:00',
    n1: '',
    c2: false,
    n2: '',
    c3: false,
    n3: '',
    c4: false,
    chantNum: '',
    n4: '',
    c5: false,
    n5: '',
    c6: false,
    n6: '',
    c7: false,
    status: '清净稳固 · 落实到位',
    gain: '',
    flaw: '',
    thanks: '',
    tomorrow: ''
  };
}

export function defaultState() {
  return {
    activeId: 'mx_021',
    activeRoundIdx: 0,
    catalogMode: 'custom', // 'custom' | 'all'
    volFilter: '全部',
    fontSize: 17,
    noteDisplayMode: 'margin', // 'bubble' | 'margin' | 'below'
    v3MarginDefaultApplied: true,
    sidebarCollapsed: false,
    activityDates: [],
    doneSinceLastCluster: 0,
    settings: {
      mode: 'prompt',
      key: '',
      model: 'gemini-2.5-flash',
      url: 'https://api.openai.com/v1'
    },
    categories: [
      { id: 'cat_1', name: '📌 待精读清单', articleIds: ['mx_021', 'mx_007', 'mx_017', 'mx_018'] },
      { id: 'cat_2', name: '🧭 思维与方法论', articleIds: ['mx_017', 'mx_018', 'mx_060'] },
      { id: 'cat_3', name: '⚔️ 战略与破局', articleIds: ['mx_001', 'mx_006', 'mx_027'] }
    ],
    notes: {},
    rike: {
      config: defaultRikeConfig(),
      days: {},
      months: {}
    },
    deletedIds: [],
    _updatedAt: 0
  };
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const base = defaultState();
      const merged = Object.assign(base, p);
      merged.rike = Object.assign(base.rike, p.rike || {});
      merged.rike.config = Object.assign(defaultRikeConfig(), merged.rike.config || {});
      if (!Array.isArray(merged.categories)) merged.categories = base.categories;
      if (!Array.isArray(merged.deletedIds)) merged.deletedIds = [];
      if (!p.v3MarginDefaultApplied) {
        merged.noteDisplayMode = 'margin';
        merged.v3MarginDefaultApplied = true;
      }
      return merged;
    }
    // Auto-migrate from v1 if present
    const oldRaw = localStorage.getItem(LEGACY_KEY);
    if (oldRaw) {
      const oldP = JSON.parse(oldRaw);
      const base = defaultState();
      if (oldP.notes) base.notes = oldP.notes;
      if (oldP.activeId) base.activeId = oldP.activeId;
      if (oldP.activityDates) base.activityDates = oldP.activityDates;
      if (oldP.settings) base.settings = Object.assign(base.settings, oldP.settings);
      if (oldP.fontSize) base.fontSize = oldP.fontSize;
      return base;
    }
  } catch {
    // Fallback to clean default state
  }
  return defaultState();
}

let state = loadInitialState();

export function getState() {
  return state;
}

export function replaceState(nextState) {
  state = nextState;
}

export function markDeletedId(id) {
  if (!id) return;
  if (!Array.isArray(state.deletedIds)) state.deletedIds = [];
  if (!state.deletedIds.includes(id)) {
    state.deletedIds.push(id);
    if (state.deletedIds.length > 2000) {
      state.deletedIds = state.deletedIds.slice(-2000);
    }
  }
}

export function saveState(skipCloud = false) {
  if (!skipCloud) state._updatedAt = Date.now();
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    toast('⚠️ 本地存储空间不足，请导出 JSON 备份');
  }
  if (!skipCloud && onStateChangedHook) {
    onStateChangedHook();
  }
}

export function inferType(title) {
  return STRATEGY_KEYWORDS.some((k) => title.includes(k)) ? 'strategy' : 'method';
}

export function getArtNote(id, createIfMissing = true) {
  if (state.notes[id]) return state.notes[id];
  const art = corpusMap[id];
  const blank = {
    status: 'todo',
    type: art ? inferType(art.t) : 'method',
    move: '',
    triggerQ: '',
    beads: '',
    practices: [],
    rounds: [makeRound(1)]
  };
  if (createIfMissing) state.notes[id] = blank;
  return blank;
}

export function curArt() {
  return corpusMap[state.activeId] || corpusList[0];
}

export function curNote() {
  const n = getArtNote(curArt().id, true);
  if (!n.rounds || !n.rounds.length) n.rounds = [makeRound(1)];
  if (state.activeRoundIdx < 0 || state.activeRoundIdx >= n.rounds.length) {
    state.activeRoundIdx = n.rounds.length - 1;
  }
  return n;
}

export function curRound() {
  return curNote().rounds[state.activeRoundIdx];
}

export function sealedCount(id) {
  const n = state.notes[id];
  return n ? (n.rounds || []).filter((r) => r.sealed).length : 0;
}

export function totalAnnoCount(id) {
  const n = state.notes[id];
  return n ? (n.rounds || []).reduce((s, r) => s + (r.items ? r.items.length : 0), 0) : 0;
}

export function getArticleCategories(artId) {
  return state.categories.filter((c) => (c.articleIds || []).includes(artId));
}

export function markDateActive(dateStr) {
  const d = dateStr || todayStr();
  if (!state.activityDates.includes(d)) state.activityDates.push(d);
}

export function calcStreak() {
  const dates = Array.from(new Set(state.activityDates || [])).sort().reverse();
  if (!dates.length) return 0;
  if (dates[0] !== todayStr() && dates[0] !== offsetStr(-1)) return 0;
  let n = 1;
  let d = new Date(dates[0] + 'T00:00:00');
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(d);
    prev.setDate(prev.getDate() - 1);
    if (dates[i] === prev.toISOString().slice(0, 10)) {
      n++;
      d = prev;
    } else {
      break;
    }
  }
  return n;
}

export function getBeadLines(excludeId) {
  const lines = [];
  Object.keys(state.notes).forEach((id) => {
    if (id === excludeId) return;
    const n = state.notes[id];
    const art = corpusMap[id];
    if (!art) return;
    if (n.status === 'done' || (n.move && n.move.trim())) {
      lines.push(`- 《${art.t}》：${(n.move || '').trim() || '（已读）'}`);
    }
  });
  return lines;
}

export function getTouchedArticles() {
  return Object.keys(state.notes)
    .filter((id) => corpusMap[id])
    .map((id) => ({ art: corpusMap[id], note: state.notes[id] }))
    .filter(
      ({ note }) =>
        note.status !== 'todo' ||
        (note.move && note.move.trim()) ||
        (note.rounds || []).some((r) => r.items && r.items.length)
    );
}

export function rikeDayCount(dayObj) {
  if (!dayObj) return 0;
  return [1, 2, 3, 4, 5, 6, 7].filter((i) => !!dayObj['c' + i]).length;
}

export function getRikeDay(dStr) {
  return Object.assign(blankRikeDay(), state.rike.days[dStr] || {});
}
