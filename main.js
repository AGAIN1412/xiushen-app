import { loadCorpusData } from './corpus.js';
import { todayStr, copyText, closeModal, bindModalBackdrops } from './utils.js';
import {
  getState,
  setCorpus,
  getCorpusMap,
  calcStreak,
  rikeDayCount,
  setCurrentView,
  registerAppHooks,
  setOnStateChanged
} from './state.js';
import {
  copyHubMd,
  exportAllMd,
  exportRikeMd,
  exportJSON,
  importJSON
} from './export.js';
import {
  getGhCfg,
  isGhConfigured,
  updateSyncUI,
  onSyncPillClick,
  scheduleCloudSync,
  syncWithGitHub,
  testGitHubConnection,
  saveAndSyncGitHub,
  pushMarkdownToGitHub,
  copySyncTransferCode,
  pasteSyncTransferCode,
  clearGitHubConfig,
  registerSyncHooks,
  initSyncListeners
} from './sync.js';
import {
  copyCurrentPrompt,
  applyAiPaste,
  askBackgroundAI,
  openSwitchBrainModal,
  runSwitchBrain,
  askStudyGroupAI,
  askClusterAI,
  openSettingsModal,
  toggleCfgBox,
  saveSettings
} from './ai.js';
import {
  openMobileDrawer,
  closeMobileDrawers,
  toggleSidebar,
  adjustFont,
  applyFontAndSidebar,
  buildVolChips,
  setCatalogMode,
  renderCatalogHeaderState,
  setVolFilter,
  renderCatalog,
  openCatManagerModal,
  createCustomCat,
  renameCustomCat,
  deleteCustomCat,
  openAssignCatModal,
  toggleArticleInCat,
  quickCreateAndAssignCat,
  selectArticle,
  changeNoteColor,
  setNoteDisplayMode,
  renderReader,
  refreshNotePopoverContent,
  showNotePopover,
  hideNotePopover,
  jumpToSection,
  showFnPopover,
  hideFnPopover,
  onMarkClick,
  hideSelToolbar,
  quickHighlight,
  highlightAndAnnotate,
  annotateParagraph,
  clearPendingQuote,
  askAiOnSelection,
  renderRightPane,
  scrollToPara,
  focusNoteItem,
  saveRoundField,
  saveArtField,
  toggleArticleType,
  switchRound,
  startNewRound,
  fillEditorialNote,
  submitNote,
  editNoteText,
  deleteNoteItem,
  sealCurrentArticle,
  addPractice,
  deletePractice,
  setTimer,
  updateClock,
  toggleTimer,
  resetTimer,
  initStudyListeners
} from './study.js';
import {
  renderQuizIdle,
  startScenarioQuiz,
  renderQuizCard,
  revealQuizAnswer,
  markQuizFuzzy,
  markQuizKnown,
  renderHubTable,
  jumpArticle,
  jumpReRead
} from './hub.js';
import {
  renderRikeView,
  selectRikeDate,
  saveRikeDay,
  togglePledgeReader,
  markPledgeRead,
  addChantCount,
  syncReadingToRike,
  shiftCalMonth,
  saveMonthlySummary,
  openRikeStdModal,
  saveRikeStd,
  copyTodayRikeDiary,
  askRikeReviewAI
} from './rike.js';

export function renderTopStats() {
  const state = getState();
  const doneCnt = Object.values(state.notes).filter((n) => n.status === 'done').length;
  document.getElementById('topDoneCount').textContent = doneCnt;
  document.getElementById('topStreak').textContent = calcStreak();
  const todayRike = state.rike.days[todayStr()];
  document.getElementById('topRikeScore').textContent = `${rikeDayCount(todayRike)}/7`;
}

export function renderAll() {
  const state = getState();
  renderTopStats();
  const cr = document.getElementById('clusterReminder');
  if ((state.doneSinceLastCluster || 0) >= 3) {
    cr.style.display = 'flex';
    document.getElementById('clusterNum').textContent = state.doneSinceLastCluster;
  } else if (cr) {
    cr.style.display = 'none';
  }

  renderCatalogHeaderState();
  renderCatalog();
  renderReader();
  renderRightPane();
  renderRikeView();
}

export function switchView(v) {
  setCurrentView(v);
  document
    .querySelectorAll('.nav-btn, .mob-nav-btn')
    .forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  document
    .querySelectorAll('.view')
    .forEach((p) => p.classList.toggle('active', p.id === 'view-' + v));
  document.getElementById('btnToggleSide').style.visibility = v === 'study' ? 'visible' : 'hidden';
  const dock = document.getElementById('mobStudyDock');
  if (dock) dock.classList.toggle('show', v === 'study');
  closeMobileDrawers();
  hideSelToolbar();
  hideFnPopover();
  hideNotePopover();
  if (v === 'hub') {
    renderHubTable();
    renderQuizIdle();
  }
  if (v === 'rike') {
    renderRikeView();
  }
  if (v === 'study') {
    renderReader();
    renderRightPane();
  }
}

// 统一桥接 HTML 模板事件处理器到模块化方法
function bindGlobalHandlers() {
  Object.assign(window, {
    todayStr,
    copyText,
    closeModal,
    switchView,
    // Study & Reader
    openMobileDrawer,
    closeMobileDrawers,
    toggleSidebar,
    adjustFont,
    setCatalogMode,
    setVolFilter,
    renderCatalog,
    openCatManagerModal,
    createCustomCat,
    renameCustomCat,
    deleteCustomCat,
    openAssignCatModal,
    toggleArticleInCat,
    quickCreateAndAssignCat,
    selectArticle,
    changeNoteColor,
    setNoteDisplayMode,
    refreshNotePopoverContent,
    showNotePopover,
    hideNotePopover,
    jumpToSection,
    showFnPopover,
    hideFnPopover,
    onMarkClick,
    quickHighlight,
    highlightAndAnnotate,
    annotateParagraph,
    clearPendingQuote,
    askAiOnSelection,
    scrollToPara,
    focusNoteItem,
    saveRoundField,
    saveArtField,
    toggleArticleType,
    switchRound,
    startNewRound,
    fillEditorialNote,
    submitNote,
    editNoteText,
    deleteNoteItem,
    sealCurrentArticle,
    addPractice,
    deletePractice,
    setTimer,
    toggleTimer,
    resetTimer,
    // Hub
    startScenarioQuiz,
    renderQuizCard,
    revealQuizAnswer,
    markQuizFuzzy,
    markQuizKnown,
    renderHubTable,
    jumpArticle,
    jumpReRead,
    // Rike
    selectRikeDate,
    saveRikeDay,
    togglePledgeReader,
    markPledgeRead,
    addChantCount,
    syncReadingToRike,
    shiftCalMonth,
    saveMonthlySummary,
    openRikeStdModal,
    saveRikeStd,
    copyTodayRikeDiary,
    askRikeReviewAI,
    // AI & Settings
    copyCurrentPrompt,
    applyAiPaste,
    askBackgroundAI,
    openSwitchBrainModal,
    runSwitchBrain,
    askStudyGroupAI,
    askClusterAI,
    openSettingsModal,
    toggleCfgBox,
    saveSettings,
    // Export / Import
    copyHubMd,
    exportAllMd,
    exportRikeMd,
    exportJSON,
    importJSON,
    // GitHub Sync
    onSyncPillClick,
    testGitHubConnection,
    saveAndSyncGitHub,
    pushMarkdownToGitHub,
    copySyncTransferCode,
    pasteSyncTransferCode,
    clearGitHubConfig
  });
}

function registerServiceWorker() {
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

async function initApp() {
  registerAppHooks({
    renderAll,
    renderTopStats,
    switchView
  });
  registerSyncHooks({
    openSettingsModal
  });
  setOnStateChanged(scheduleCloudSync);

  bindGlobalHandlers();
  bindModalBackdrops();
  initStudyListeners();
  initSyncListeners();
  registerServiceWorker();

  try {
    const corpus = await loadCorpusData();
    setCorpus(corpus);

    const state = getState();
    const corpusMap = getCorpusMap();
    if (!corpusMap[state.activeId]) {
      const def = corpus.find((a) => a.t === '反对自由主义') || corpus[0];
      state.activeId = def.id;
    }

    applyFontAndSidebar();
    buildVolChips();
    renderAll();
    updateClock();
    document.getElementById('loadingMask')?.classList.add('hide');

    const ghCfg = getGhCfg();
    updateSyncUI(ghCfg.lastSyncAt ? 'synced' : 'idle');
    if (isGhConfigured() && ghCfg.autoSync) {
      setTimeout(() => syncWithGitHub('auto'), 600);
    }
  } catch (err) {
    const sub = document.getElementById('loadingSub');
    if (sub) sub.textContent = '载入失败：' + (err?.message || String(err));
  }
}

initApp();
