import {
  STATE_KEY,
  LEGACY_KEY,
  STRATEGY_KEYWORDS,
  DEFAULT_PLEDGE,
  SRS_INTERVALS
} from './constants.js';
import { todayStr, offsetStr, toast } from './utils.js';

let booksList = [];
let booksMap = {};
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

export function setBooks(list) {
  booksList = Array.isArray(list) ? list : [];
  booksMap = {};
  booksList.forEach((b) => {
    booksMap[b.id] = b;
  });
}

export function getBooks() {
  return booksList;
}

export function getBookById(id) {
  return booksMap[id] || booksList[0] || null;
}

export function setCorpus(list) {
  corpusList = Array.isArray(list) ? list : [];
  corpusMap = {};
  corpusList.forEach((a) => {
    corpusMap[a.id] = a;
  });
}

export function getArticlesByBook(bookId) {
  if (!bookId || bookId === 'all') return corpusList;
  return corpusList.filter((a) => a.bookId === bookId);
}

/**
 * 毫秒级全书离线正文检索（跨全部已载入书籍）。
 * 返回每篇首个命中段落的上下文片段，用于直达段落并高亮定位。
 */
export function searchFullText(query, limit = 16) {
  const q = (query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  const hits = [];
  for (let i = 0; i < corpusList.length; i++) {
    const art = corpusList[i];
    const body = art.b || [];
    for (let pIdx = 0; pIdx < body.length; pIdx++) {
      const raw = body[pIdx];
      if (!raw || raw.startsWith('![')) continue;
      const clean = raw.replace(/^(?:##\s+|>\s+)/, '');
      const pos = clean.toLowerCase().indexOf(q);
      if (pos !== -1) {
        const start = Math.max(0, pos - 16);
        const end = Math.min(clean.length, pos + q.length + 28);
        hits.push({
          art,
          paraIdx: pIdx,
          prefix: (start > 0 ? '…' : '') + clean.slice(start, pos),
          match: clean.slice(pos, pos + q.length),
          suffix: clean.slice(pos + q.length, end) + (end < clean.length ? '…' : '')
        });
        break; // 每篇取首条命中，保持结果覆盖面
      }
    }
    if (hits.length >= limit) break;
  }
  return hits;
}

export function getCorpus() {
  return corpusList;
}

export function getCorpusMap() {
  return corpusMap;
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
    s7: '凡前六条未含的习气，皆归反省落实',
    minimalStd: '允许降量微定投（如 5 分钟阅读 / 10 分钟拉伸），守住底线绝不断链',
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
    minimalMode: false,
    prevPlanDismissed: false,
    fitItems: [],
    readItems: [],
    tasks: [],
    gainItems: [],
    flawItems: [],
    thanksItems: [],
    tomorrowItems: [],
    fixedChecked: {},
    fieldTs: {},
    c1: false,
    sleepTime: '',
    wakeTime: '',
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
    activeBookId: 'maoxuan',
    hubBookFilter: 'all',
    activeRoundIdx: 0,
    catalogMode: 'all', // 'all' (按书籍) | 'custom' (我的书单)
    volFilter: '全部',
    fontSize: 17,
    noteFontSize: 14,
    paneInputFontSize: 14,
    theme: 'paper', // 'paper' | 'sage' | 'dark'
    noteDisplayMode: 'margin', // 'bubble' | 'margin' | 'below'
    v3MarginDefaultApplied: true,
    sidebarCollapsed: false,
    readPositions: {}, // local scroll cache (also hydrated from synced readProgress)
    readProgress: {}, // synced per-article progress: { [artId]: { ratio, updatedAt } }
    bookLastArt: {}, // synced per-book last-read article: { [bookId]: { artId, updatedAt } }
    activityDates: [],
    doneSinceLastCluster: 0,
    settings: {
      mode: 'prompt',
      key: '',
      model: 'gemini-2.5-flash',
      url: 'https://api.openai.com/v1'
    },
    categories: [
      { id: 'cat_1', name: '待精读清单', articleIds: ['mx_021', 'mx_007', 'mx_017', 'mx_018'] },
      { id: 'cat_2', name: '思维与方法论', articleIds: ['mx_017', 'mx_018', 'mx_060'] },
      { id: 'cat_3', name: '战略与破局', articleIds: ['mx_001', 'mx_006', 'mx_027'] }
    ],
    notes: {},
    ctLogs: [],
    studySessions: [],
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
      if (!Array.isArray(merged.ctLogs)) merged.ctLogs = [];
      if (!Array.isArray(merged.studySessions)) merged.studySessions = [];
      if (!Array.isArray(merged.deletedIds)) merged.deletedIds = [];
      if (!merged.readPositions || typeof merged.readPositions !== 'object') merged.readPositions = {};
      if (!merged.readProgress || typeof merged.readProgress !== 'object') merged.readProgress = {};
      if (!merged.bookLastArt || typeof merged.bookLastArt !== 'object') merged.bookLastArt = {};
      if (!merged.theme) merged.theme = 'paper';
      if (!merged.noteFontSize) merged.noteFontSize = 14;
      if (!merged.paneInputFontSize) merged.paneInputFontSize = 14;
      if (!merged.activeBookId) merged.activeBookId = 'maoxuan';
      if (!merged.hubBookFilter) merged.hubBookFilter = 'all';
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

export function unmarkDeletedId(id) {
  if (!id || !Array.isArray(state.deletedIds)) return;
  state.deletedIds = state.deletedIds.filter((x) => x !== id);
}

export function saveState(skipCloud = false) {
  if (!skipCloud) state._updatedAt = Date.now();
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    toast('本地存储空间不足，请导出 JSON 备份');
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
  let cur = dates[0];
  for (let i = 1; i < dates.length; i++) {
    const prevStr = offsetStr(-1, cur);
    if (dates[i] === prevStr) {
      n++;
      cur = prevStr;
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
      const bk = art.bookShort ? `[${art.bookShort}] ` : '';
      const summary = (n.move || '').trim().replace(/\s*\n+\s*/g, ' / ');
      lines.push(`- ${bk}《${art.t}》：${summary || '（已读）'}`);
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

// SRS Spaced-Repetition Helpers (100% backward-compatible with notes lacking SRS fields)
export function getQuizEligibleArticles() {
  return getTouchedArticles().filter(
    ({ note }) => (note.triggerQ || '').trim() || (note.move || '').trim()
  );
}

export function getArticleReviewStatus(note) {
  if (!note || (!((note.triggerQ || '').trim()) && !((note.move || '').trim()))) {
    return { eligible: false, due: false, label: '待封存', cls: 'b-muted', level: 0 };
  }
  const today = todayStr();
  const level = Number(note.reviewLevel || 0);
  const nextDate = note.nextReviewDate || today;
  if (nextDate <= today) {
    return { eligible: true, due: true, label: '今日到期', cls: 'b-red', level, nextDate };
  }
  const diffDays = Math.max(
    1,
    Math.round((new Date(nextDate + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000)
  );
  return {
    eligible: true,
    due: false,
    label: diffDays >= 30 ? `已稳固 · ${diffDays}天后` : `${diffDays}天后复考`,
    cls: level >= 3 ? 'b-green' : 'b-blue',
    level,
    nextDate
  };
}

export function getDueReviewArticles() {
  const today = todayStr();
  return getQuizEligibleArticles()
    .filter(({ note }) => (note.nextReviewDate || today) <= today)
    .sort((a, b) => {
      const da = a.note.nextReviewDate || '0000-00-00';
      const db = b.note.nextReviewDate || '0000-00-00';
      if (da !== db) return da.localeCompare(db);
      return Number(a.note.reviewLevel || 0) - Number(b.note.reviewLevel || 0);
    });
}

export function recordReviewResult(artId, remembered) {
  const note = state.notes[artId];
  if (!note) return null;
  const today = todayStr();
  let nextLevel;
  let intervalDays;
  if (remembered) {
    const curLvl = Number(note.reviewLevel || 0);
    intervalDays = SRS_INTERVALS[Math.min(curLvl, SRS_INTERVALS.length - 1)];
    nextLevel = Math.min(SRS_INTERVALS.length, curLvl + 1);
  } else {
    nextLevel = 0;
    intervalDays = 1;
  }
  note.reviewLevel = nextLevel;
  note.lastReviewDate = today;
  note.nextReviewDate = offsetStr(intervalDays, today);
  note.updatedAt = Date.now();
  markDateActive(today);
  saveState();
  return { nextLevel, intervalDays, nextReviewDate: note.nextReviewDate };
}

export function rikeDayCount(dayObj) {
  if (!dayObj) return 0;
  return [1, 2, 3, 4, 5, 6, 7].filter((i) => !!dayObj['c' + i]).length;
}

export function getStudyMinutesForDate(dateStr) {
  const target = dateStr || todayStr();
  return (state.studySessions || [])
    .filter((s) => s && s.date === target)
    .reduce((sum, s) => sum + Math.max(0, Number(s.mins) || 0), 0);
}

export function getRikeDay(dStr) {
  const raw = state.rike.days[dStr] || {};
  const merged = Object.assign(blankRikeDay(), raw);
  if (!Array.isArray(merged.fitItems)) merged.fitItems = [];
  if (!Array.isArray(merged.readItems)) merged.readItems = [];
  if (!Array.isArray(merged.tasks)) merged.tasks = [];
  if (!Array.isArray(merged.gainItems)) merged.gainItems = [];
  if (!Array.isArray(merged.flawItems)) merged.flawItems = [];
  if (!Array.isArray(merged.thanksItems)) merged.thanksItems = [];
  if (!Array.isArray(merged.tomorrowItems)) merged.tomorrowItems = [];
  if (!merged.fixedChecked || typeof merged.fixedChecked !== 'object') merged.fixedChecked = {};
  if (!merged.fieldTs || typeof merged.fieldTs !== 'object') merged.fieldTs = {};
  return merged;
}
