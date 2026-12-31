import { icon } from './icons.js';
import { esc } from './utils.js';
import {
  getState,
  getCorpus,
  searchFullText,
  getArticleCategories,
  sealedCount,
  getDueReviewArticles,
  requestSwitchView
} from './state.js';

let cmdItems = [];
let activeIdx = 0;
let cmdHandlers = {};

export function registerCmdkHandlers(handlers) {
  cmdHandlers = Object.assign(cmdHandlers, handlers || {});
}

export function isCmdkOpen() {
  return !!document.getElementById('cmdkBackdrop')?.classList.contains('open');
}

export function openCmdk() {
  const bd = document.getElementById('cmdkBackdrop');
  const inp = document.getElementById('cmdkInput');
  if (!bd || !inp) return;
  bd.classList.add('open');
  inp.value = '';
  activeIdx = 0;
  renderCmdkList();
  setTimeout(() => inp.focus(), 20);
}

export function closeCmdk() {
  document.getElementById('cmdkBackdrop')?.classList.remove('open');
}

function buildCommands() {
  const dueCnt = getDueReviewArticles().length;
  return [
    {
      id: 'cmd_rike',
      group: '快捷导航与操作',
      icon: 'sun',
      title: '切换至：日课 · 修身七部曲',
      sub: '首页打卡、主线任务与 30 天诊断',
      keywords: 'rike 日课 打卡 首页 七部曲',
      run: () => requestSwitchView('rike')
    },
    {
      id: 'cmd_study',
      group: '快捷导航与操作',
      icon: 'book',
      title: '切换至：读书 · 原文精读',
      sub: '经典书库（《毛选》《走向光明》等）划词精读',
      keywords: 'study 读书 原文 毛选 走向光明 精读 书库',
      run: () => requestSwitchView('study')
    },
    {
      id: 'cmd_hub',
      group: '快捷导航与操作',
      icon: 'layers',
      title: '切换至：读书 · 串珠抽考',
      sub: dueCnt ? `今日到期复考 ${dueCnt} 篇` : '遇事查招与间隔重复复习',
      keywords: 'hub 抽考 串珠 复习 srs',
      run: () => requestSwitchView('hub')
    },
    {
      id: 'cmd_quiz',
      group: '快捷导航与操作',
      icon: 'target',
      title: dueCnt ? `开始今日到期抽考（${dueCnt} 篇）` : '开始场景闭卷抽考',
      sub: '间隔重复记忆飞轮',
      keywords: 'quiz 抽考 复习 到期',
      run: () => cmdHandlers.startDueQuiz?.()
    },
    {
      id: 'cmd_focus',
      group: '快捷导航与操作',
      icon: 'maximize',
      title: '切换专注沉浸阅读模式（F）',
      sub: '隐藏左右两栏，沉浸精读正文',
      keywords: 'focus 专注 沉浸 全屏 阅读',
      run: () => {
        requestSwitchView('study');
        cmdHandlers.toggleFocusMode?.();
      }
    },
    {
      id: 'cmd_sent',
      group: '快捷导航与操作',
      icon: 'list-checks',
      title: '切换「逐句勾选高亮」模式',
      sub: '轻点段落按句标记，适合手机与快速精读',
      keywords: 'sentence 逐句 高亮 划词',
      run: () => {
        requestSwitchView('study');
        cmdHandlers.toggleSentenceMode?.();
      }
    },
    {
      id: 'cmd_blind',
      group: '快捷导航与操作',
      icon: 'eye-off',
      title: '切换「合卷遮文」闭卷复述（SQ3R）',
      sub: '遮住正文，凭记忆作答与写合卷扎记',
      keywords: 'sq3r blind 合卷 遮文 复述 闭卷 recite',
      run: () => {
        requestSwitchView('study');
        cmdHandlers.toggleReciteBlind?.();
      }
    },
    {
      id: 'cmd_critical',
      group: '快捷导航与操作',
      icon: 'shield',
      title: '打开「遇事审辨 · 批判性思维六问」检验卡',
      sub: '拆穿新闻、短视频或建议里的偏见与逻辑谬误',
      keywords: 'critical 批判性思维 审辨 六问 防忽悠 谬误',
      run: () => cmdHandlers.openCriticalHub?.()
    },
    {
      id: 'cmd_theme_paper',
      group: '快捷导航与操作',
      icon: 'sun',
      title: '切换主题：温润纸感（浅色）',
      sub: '默认纸张质感',
      keywords: 'theme 主题 纸感 浅色 light paper',
      run: () => cmdHandlers.setTheme?.('paper')
    },
    {
      id: 'cmd_theme_sage',
      group: '快捷导航与操作',
      icon: 'leaf',
      title: '切换主题：护眼松烟绿',
      sub: '柔和护眼背景',
      keywords: 'theme 主题 护眼 绿 sage',
      run: () => cmdHandlers.setTheme?.('sage')
    },
    {
      id: 'cmd_theme_dark',
      group: '快捷导航与操作',
      icon: 'moon',
      title: '切换主题：深夜墨黑（Dark）',
      sub: '夜间写反省与读书不刺眼',
      keywords: 'theme 主题 深夜 深色 夜间 dark night',
      run: () => cmdHandlers.setTheme?.('dark')
    },
    {
      id: 'cmd_sync',
      group: '快捷导航与操作',
      icon: 'cloud',
      title: '立即双向同步 GitHub 私有仓库',
      sub: '拉取合并并推送最新记录',
      keywords: 'sync 同步 github 云',
      run: () => cmdHandlers.onSyncPillClick?.()
    },
    {
      id: 'cmd_settings',
      group: '快捷导航与操作',
      icon: 'settings',
      title: '打开云同步、备份与 AI 设置',
      sub: '导出 Markdown / JSON 与配置同步',
      keywords: 'settings 设置 备份 导出 ai',
      run: () => cmdHandlers.openSettingsModal?.()
    }
  ];
}

export function renderCmdkList() {
  const q = (document.getElementById('cmdkInput')?.value || '').trim().toLowerCase();
  const state = getState();
  const corpus = getCorpus();
  const listEl = document.getElementById('cmdkList');
  if (!listEl) return;

  const commands = buildCommands().filter(
    (c) =>
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.sub.toLowerCase().includes(q) ||
      c.keywords.toLowerCase().includes(q)
  );

  // Match articles by title, move, triggerQ, beads, category, or volume
  let artHits = [];
  if (q) {
    artHits = corpus
      .map((a) => {
        const n = state.notes[a.id];
        const cats = getArticleCategories(a.id)
          .map((c) => c.name)
          .join(' ');
        const move = n?.move || '';
        const tq = n?.triggerQ || '';
        const beads = n?.beads || '';
        let score = 0;
        if (a.t.toLowerCase().includes(q)) score += 10;
        if (move.toLowerCase().includes(q) || tq.toLowerCase().includes(q)) score += 8;
        if ((a.bookTitle || '').toLowerCase().includes(q) || (a.bookShort || '').toLowerCase().includes(q)) score += 6;
        if (cats.toLowerCase().includes(q) || beads.toLowerCase().includes(q)) score += 5;
        if (a.v.toLowerCase().includes(q) || (a.d || '').toLowerCase().includes(q)) score += 2;
        return score > 0 ? { art: a, note: n, score } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 14);
  } else {
    // When query is empty, show recently touched/sealed articles first
    artHits = Object.keys(state.notes)
      .map((id) => {
        const a = corpus.find((x) => x.id === id);
        return a ? { art: a, note: state.notes[id] } : null;
      })
      .filter((x) => x && (x.note.status !== 'todo' || x.note.move))
      .sort((a, b) => Number(b.note.updatedAt || 0) - Number(a.note.updatedAt || 0))
      .slice(0, 6);
  }

  const artItems = artHits.map(({ art, note }) => {
    const cnt = sealedCount(art.id);
    const subParts = [art.bookShort || '经典', art.v];
    if (cnt) subParts.push(`已圈 ${cnt} 轮`);
    if (note?.move) subParts.push(note.move);
    return {
      id: 'art_' + art.id,
      group: q ? '经典书库篇目与招式匹配' : '最近精读篇目',
      icon: 'file-text',
      title: `《${art.t}》`,
      sub: subParts.join(' · '),
      run: () => cmdHandlers.openArticle?.(art.id)
    };
  });

  // Full-text paragraph search across all 434 articles when query >= 2 chars
  const ftsItems =
    q.length >= 2
      ? searchFullText(q, 12).map((h) => ({
          id: `fts_${h.art.id}_${h.paraIdx}`,
          group: '正文全文命中（点击直达段落）',
          icon: 'search',
          title: `《${h.art.t}》`,
          sub: `${h.art.bookShort || '经典'} · 第${h.paraIdx + 1}段`,
          snippetHtml: `${esc(h.prefix)}<mark class="fts-mark">${esc(h.match)}</mark>${esc(h.suffix)}`,
          run: () => cmdHandlers.openArticleAtPara?.(h.art.id, h.paraIdx)
        }))
      : [];

  cmdItems = [...(q ? artItems : commands.slice(0, 7)), ...ftsItems, ...(q ? commands : artItems)];
  if (!cmdItems.length) {
    listEl.innerHTML =
      '<div class="muted" style="text-align:center; padding:26px;">没有找到匹配的命令、篇目或正文段落</div>';
    return;
  }

  activeIdx = Math.max(0, Math.min(activeIdx, cmdItems.length - 1));
  let lastGroup = '';
  listEl.innerHTML = cmdItems
    .map((item, idx) => {
      let grpHtml = '';
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        grpHtml = `<div class="cmdk-group">${esc(item.group)}</div>`;
      }
      if (item.snippetHtml) {
        return `${grpHtml}
        <div class="cmdk-item has-snip ${idx === activeIdx ? 'active' : ''}" data-cidx="${idx}" onclick="runCmdkItem(${idx})">
          <div class="cmdk-snip-head">
            <div class="cmdk-item-main">
              ${icon(item.icon, 'ic-sm')}
              <span class="cmdk-item-title">${esc(item.title)}</span>
            </div>
            <span class="cmdk-item-sub">${esc(item.sub)}</span>
          </div>
          <div class="cmdk-snip-body">${item.snippetHtml}</div>
        </div>`;
      }
      return `${grpHtml}
      <div class="cmdk-item ${idx === activeIdx ? 'active' : ''}" data-cidx="${idx}" onclick="runCmdkItem(${idx})">
        <div class="cmdk-item-main">
          ${icon(item.icon, 'ic-sm')}
          <span class="cmdk-item-title">${esc(item.title)}</span>
        </div>
        <span class="cmdk-item-sub">${esc(item.sub)}</span>
      </div>`;
    })
    .join('');

  const activeEl = listEl.querySelector('.cmdk-item.active');
  activeEl?.scrollIntoView({ block: 'nearest' });
}

export function runCmdkItem(idx) {
  const item = cmdItems[idx];
  if (!item) return;
  closeCmdk();
  item.run();
}

export function initCmdkListeners() {
  const bd = document.getElementById('cmdkBackdrop');
  const inp = document.getElementById('cmdkInput');
  bd?.addEventListener('click', (e) => {
    if (e.target === bd) closeCmdk();
  });
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdItems.length) {
        activeIdx = (activeIdx + 1) % cmdItems.length;
        renderCmdkList();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdItems.length) {
        activeIdx = (activeIdx - 1 + cmdItems.length) % cmdItems.length;
        renderCmdkList();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCmdkItem(activeIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCmdk();
    }
  });
}
