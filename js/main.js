import { THEMES } from './constants.js';
import { hydrateStaticIcons } from './icons.js';
import { loadAllBooks } from './corpus.js';
import { todayStr, copyText, closeModal, bindModalBackdrops, applyTheme, toast } from './utils.js';
import {
  getState,
  saveState,
  setBooks,
  setCorpus,
  getCorpusMap,
  curArt,
  calcStreak,
  rikeDayCount,
  getCurrentView,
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
  askCriticalThinkAI,
  openSettingsModal,
  toggleCfgBox,
  saveSettings
} from './ai.js';
import {
  isFocusMode,
  toggleFocusMode,
  isReciteBlind,
  toggleReciteBlind,
  jumpOutlinePara,
  openImgLightbox,
  toggleImgLightboxZoom,
  closeImgLightbox,
  openMobileDrawer,
  closeMobileDrawers,
  toggleSidebar,
  adjustFont,
  adjustNoteFont,
  adjustPaneInputFont,
  applyFontAndSidebar,
  restoreReadPosition,
  renderBookShelf,
  selectBook,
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
  selectArticleAtPara,
  toggleSentenceMode,
  onParagraphClick,
  toggleSentenceSelection,
  confirmSentenceHighlight,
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
  onInColorChange,
  insertCriticalStarter,
  toggleStepCard,
  toggleNoteCat,
  toggleAllNoteCats,
  setNoteFeedFilter,
  onGuessInput,
  addGuessItem,
  answerGuessItem,
  toggleGuessItem,
  editGuessItem,
  deleteGuessItem,
  renderRightPane,
  scrollToPara,
  focusNoteItem,
  saveRoundField,
  saveArtField,
  switchRound,
  startNewRound,
  deleteRound,
  fillEditorialNote,
  submitNote,
  editNoteText,
  deleteNoteItem,
  sealCurrentArticle,
  onPracEvInput,
  onPracResChange,
  addPractice,
  editPractice,
  deletePractice,
  setTimer,
  updateClock,
  recordStudyTimerCompletion,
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
  setHubBookFilter,
  renderHubTable,
  jumpArticle,
  jumpReRead,
  toggleCriticalFlag,
  saveCriticalRecord,
  editCriticalRecord,
  deleteCriticalRecord,
  resetCriticalForm,
  setHubNotesFilter,
  expandAllHubNotes,
  renderHubNotesWall
} from './hub.js';
import {
  renderRikeView,
  startDueReviewFromRike,
  adoptYesterdayPlan,
  dismissYesterdayPlan,
  addRikeCheckItem,
  copyYesterdayChecklist,
  toggleFixedRule,
  quickAddFixedRule,
  setRikeStatus,
  onReflectFieldInput,
  addReflectFieldItem,
  editReflectFieldItem,
  deleteReflectFieldItem,
  toggleRikeCheckItem,
  deleteRikeCheckItem,
  rolloverUnfinishedTasks,
  selectRikeDate,
  shiftRikeDate,
  previewCalDay,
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
  initRikeListeners
} from './rike.js';
import {
  registerCmdkHandlers,
  isCmdkOpen,
  openCmdk,
  closeCmdk,
  renderCmdkList,
  runCmdkItem,
  initCmdkListeners
} from './cmdk.js';

export function setTheme(themeId) {
  const valid = applyTheme(themeId);
  getState().theme = valid.id;
  saveState(true);
  toast(`已切换主题：${valid.label}`, { duration: 1600 });
}

export function cycleTheme() {
  const cur = getState().theme || 'paper';
  const idx = THEMES.findIndex((t) => t.id === cur);
  const next = THEMES[(idx + 1) % THEMES.length];
  setTheme(next.id);
}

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
  if (getCurrentView() === 'hub') {
    renderHubTable();
    renderQuizIdle();
  }
}

export function switchView(v) {
  setCurrentView(v);
  if (v !== 'study' && isFocusMode()) toggleFocusMode(false);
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
    const a = curArt();
    if (a) restoreReadPosition(a.id);
  }
}

function initGlobalShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Ctrl+K / Cmd+K -> Command Palette
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (isCmdkOpen()) closeCmdk();
      else openCmdk();
      return;
    }

    // Escape -> close palette / modals / exit focus mode
    if (e.key === 'Escape') {
      if (isCmdkOpen()) {
        closeCmdk();
        return;
      }
      const openBackdrop = document.querySelector('.backdrop.open:not(#sysDialogBackdrop)');
      if (openBackdrop) {
        openBackdrop.classList.remove('open');
        return;
      }
      if (isFocusMode()) {
        toggleFocusMode(false);
        return;
      }
      if (isReciteBlind()) {
        toggleReciteBlind(false);
      }
      return;
    }

    // F -> toggle Focus Zen mode when in Study view and not typing
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
    if (
      !typing &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key.toLowerCase() === 'f' &&
      getCurrentView() === 'study' &&
      !document.querySelector('.backdrop.open') &&
      !isCmdkOpen()
    ) {
      e.preventDefault();
      toggleFocusMode();
    }
  });
}

function bindGlobalHandlers() {
  Object.assign(window, {
    todayStr,
    copyText,
    closeModal,
    switchView,
    setTheme,
    cycleTheme,
    // Command Palette
    openCmdk,
    closeCmdk,
    renderCmdkList,
    runCmdkItem,
    // Study & Reader
    toggleFocusMode,
    toggleReciteBlind,
    jumpOutlinePara,
    openImgLightbox,
    toggleImgLightboxZoom,
    closeImgLightbox,
    openMobileDrawer,
    closeMobileDrawers,
    toggleSidebar,
    adjustFont,
    adjustNoteFont,
    adjustPaneInputFont,
    setCatalogMode,
    selectBook,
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
    selectArticleAtPara,
    toggleSentenceMode,
    onParagraphClick,
    toggleSentenceSelection,
    confirmSentenceHighlight,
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
    onInColorChange,
    insertCriticalStarter,
    toggleStepCard,
    toggleNoteCat,
    toggleAllNoteCats,
    setNoteFeedFilter,
    onGuessInput,
    addGuessItem,
    answerGuessItem,
    toggleGuessItem,
    editGuessItem,
    deleteGuessItem,
    scrollToPara,
    focusNoteItem,
    saveRoundField,
    saveArtField,
    switchRound,
    startNewRound,
    deleteRound,
    fillEditorialNote,
    submitNote,
    editNoteText,
    deleteNoteItem,
    sealCurrentArticle,
    onPracEvInput,
    onPracResChange,
    addPractice,
    editPractice,
    deletePractice,
    setTimer,
    recordStudyTimerCompletion,
    toggleTimer,
    resetTimer,
    // Hub
    startScenarioQuiz,
    renderQuizCard,
    revealQuizAnswer,
    markQuizFuzzy,
    markQuizKnown,
    setHubBookFilter,
    renderHubTable,
    jumpArticle,
    jumpReRead,
    toggleCriticalFlag,
    saveCriticalRecord,
    editCriticalRecord,
    deleteCriticalRecord,
    resetCriticalForm,
    setHubNotesFilter,
    expandAllHubNotes,
    renderHubNotesWall,
    // Rike
    startDueReviewFromRike,
    adoptYesterdayPlan,
    dismissYesterdayPlan,
    addRikeCheckItem,
    copyYesterdayChecklist,
    toggleFixedRule,
    quickAddFixedRule,
    setRikeStatus,
    onReflectFieldInput,
    addReflectFieldItem,
    editReflectFieldItem,
    deleteReflectFieldItem,
    toggleRikeCheckItem,
    deleteRikeCheckItem,
    rolloverUnfinishedTasks,
    selectRikeDate,
    shiftRikeDate,
    previewCalDay,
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
    askCriticalThinkAI,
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
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) {
        reloaded = true;
        window.location.reload();
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          });
        })
        .catch(() => {});
    });
  }
}

async function initApp() {
  hydrateStaticIcons();
  applyTheme(getState().theme || 'paper');

  registerAppHooks({
    renderAll,
    renderTopStats,
    switchView
  });
  registerSyncHooks({
    openSettingsModal
  });
  registerCmdkHandlers({
    startDueQuiz: () => {
      switchView('hub');
      startScenarioQuiz('due');
    },
    toggleFocusMode,
    toggleSentenceMode,
    toggleReciteBlind,
    openCriticalHub: () => {
      switchView('hub');
      const card = document.getElementById('ctHubCard');
      if (card) {
        card.open = true;
        setTimeout(() => {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          document.getElementById('ctClaimInput')?.focus();
        }, 40);
      }
    },
    setTheme,
    onSyncPillClick,
    openSettingsModal,
    openArticle: (id) => {
      switchView('study');
      selectArticle(id, true);
    },
    openArticleAtPara: (id, paraIdx) => {
      switchView('study');
      selectArticleAtPara(id, paraIdx);
    }
  });
  setOnStateChanged(scheduleCloudSync);

  bindGlobalHandlers();
  bindModalBackdrops();
  initStudyListeners();
  initRikeListeners();
  initSyncListeners();
  initCmdkListeners();
  initGlobalShortcuts();
  registerServiceWorker();

  try {
    const { books, articles } = await loadAllBooks();
    setBooks(books);
    setCorpus(articles);

    const state = getState();
    const corpusMap = getCorpusMap();
    if (!corpusMap[state.activeId]) {
      const def = articles.find((a) => a.t === '反对自由主义') || articles[0];
      state.activeId = def.id;
    }
    if (corpusMap[state.activeId]?.bookId) {
      state.activeBookId = corpusMap[state.activeId].bookId;
    } else if (books.length) {
      state.activeBookId = books[0].id;
    }

    applyFontAndSidebar();
    renderBookShelf();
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
