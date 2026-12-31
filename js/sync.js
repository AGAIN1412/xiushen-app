import { GH_CFG_KEY } from './constants.js';
import { icon } from './icons.js';
import {
  todayStr,
  nowStamp,
  utf8ToBase64,
  base64ToUtf8,
  copyText,
  closeModal,
  toast
} from './utils.js';
import { showConfirm, showPrompt } from './dialog.js';
import {
  getState,
  replaceState,
  defaultState,
  defaultRikeConfig,
  saveState,
  getCorpus,
  getCorpusMap,
  requestRenderAll
} from './state.js';
import { buildReadingMarkdown, buildRikeMarkdown } from './export.js';

let ghSyncTimer = null;
let ghSyncInFlight = false;
let ghHasPendingChanges = false;
let ghLastAttemptTs = 0;

let syncHooks = {
  openSettingsModal: () => {}
};

export function registerSyncHooks(hooks) {
  syncHooks = Object.assign(syncHooks, hooks || {});
}

export function defaultGhConfig() {
  return {
    owner: '',
    repo: 'study-notes-data',
    branch: 'main',
    path: 'data.json',
    token: '',
    autoSync: true,
    lastSha: '',
    lastSyncAt: ''
  };
}

let ghCfg = (() => {
  try {
    const raw = localStorage.getItem(GH_CFG_KEY);
    return raw ? Object.assign(defaultGhConfig(), JSON.parse(raw)) : defaultGhConfig();
  } catch {
    return defaultGhConfig();
  }
})();

export function getGhCfg() {
  return ghCfg;
}

export function hasPendingSyncChanges() {
  return ghHasPendingChanges;
}

export function saveGhCfg() {
  try {
    localStorage.setItem(GH_CFG_KEY, JSON.stringify(ghCfg));
  } catch {}
}

export function isGhConfigured() {
  return !!(ghCfg.owner && ghCfg.repo && ghCfg.token);
}

export function updateSyncUI(status, detail) {
  const pill = document.getElementById('topSyncPill');
  const badge = document.getElementById('ghStatusBadge');
  const lastTxt = document.getElementById('ghLastSyncTxt');
  if (!pill) return;

  pill.className = 'sync-pill ' + status;
  const tShort = ghCfg.lastSyncAt ? ghCfg.lastSyncAt.slice(11, 16) : '';
  if (!isGhConfigured()) {
    pill.innerHTML = `${icon('cloud', 'ic-sm')}<span>未连云</span>`;
    if (badge) {
      badge.textContent = '未配置';
      badge.className = 'badge b-amber';
    }
    if (lastTxt) lastTxt.textContent = '尚未配置 GitHub 仓库';
    return;
  }
  if (status === 'syncing') {
    pill.innerHTML = `${icon('refresh', 'ic-sm')}<span>同步中…</span>`;
    if (badge) {
      badge.textContent = '同步中…';
      badge.className = 'badge b-blue';
    }
  } else if (status === 'synced') {
    pill.innerHTML = `${icon('cloud-check', 'ic-sm')}<span>${tShort ? '已同步 ' + tShort : '已同步'}</span>`;
    if (badge) {
      badge.textContent = '已连接 · 双向同步';
      badge.className = 'badge b-green';
    }
    if (lastTxt) lastTxt.textContent = ghCfg.lastSyncAt ? `上次同步：${ghCfg.lastSyncAt}` : '同步正常';
  } else if (status === 'pending') {
    pill.innerHTML = `${icon('cloud', 'ic-sm')}<span>待同步…</span>`;
    if (badge) {
      badge.textContent = '有本地变更待同步';
      badge.className = 'badge b-amber';
    }
  } else if (status === 'error') {
    pill.innerHTML = `${icon('alert', 'ic-sm')}<span>同步异常</span>`;
    if (badge) {
      badge.textContent = detail || '同步失败';
      badge.className = 'badge b-red';
    }
    if (lastTxt) lastTxt.textContent = detail || '请检查网络或 Token 权限';
  } else {
    pill.innerHTML = `${icon('cloud', 'ic-sm')}<span>${tShort || '云同步'}</span>`;
    if (badge) {
      badge.textContent = '已配置';
      badge.className = 'badge b-green';
    }
    if (lastTxt) lastTxt.textContent = ghCfg.lastSyncAt ? `上次同步：${ghCfg.lastSyncAt}` : '准备就绪';
  }
}

export function onSyncPillClick() {
  if (!isGhConfigured()) {
    syncHooks.openSettingsModal();
    return;
  }
  syncWithGitHub('manual');
}

export function scheduleCloudSync() {
  if (!isGhConfigured() || !ghCfg.autoSync) return;
  ghHasPendingChanges = true;
  updateSyncUI('pending');
  clearTimeout(ghSyncTimer);
  ghSyncTimer = setTimeout(() => {
    syncWithGitHub('auto');
  }, 3800);
}

// 安全红线：剥离仅本机保存的密钥与设备偏好，绝不上传至 GitHub
export function buildCloudPayload(s) {
  const clone = JSON.parse(JSON.stringify(s));
  if (clone.settings) clone.settings.key = '';
  delete clone.sidebarCollapsed;
  delete clone.fontSize;
  delete clone.theme;
  delete clone.readPositions;
  return clone;
}

// 结构化无冲突双向合并：notes 按文章 -> 轮次 -> 批注 ID；分类按 updatedAt 防止移出复活；rike 按日期合并
export function mergeStates(localS, remoteS) {
  if (!remoteS || typeof remoteS !== 'object') return localS;
  const base = defaultState();
  const out = JSON.parse(JSON.stringify(localS));
  const localTs = Number(localS._updatedAt || 0);
  const remoteTs = Number(remoteS._updatedAt || 0);

  // 1. Tombstone union
  const delSet = new Set([...(localS.deletedIds || []), ...(remoteS.deletedIds || [])]);
  out.deletedIds = Array.from(delSet).slice(-2000);

  // 2. Activity dates union
  out.activityDates = Array.from(
    new Set([...(localS.activityDates || []), ...(remoteS.activityDates || [])])
  ).sort();

  // 3. Custom categories merge by ID (timestamp-aware so removals don't resurrect!)
  const catMap = new Map();
  (remoteS.categories || []).forEach((c) => {
    if (c && c.id && !delSet.has(c.id)) {
      catMap.set(c.id, {
        id: c.id,
        name: c.name,
        articleIds: [...(c.articleIds || [])],
        updatedAt: Number(c.updatedAt || 0)
      });
    }
  });
  (localS.categories || []).forEach((c) => {
    if (!c || !c.id || delSet.has(c.id)) return;
    const lcTs = Number(c.updatedAt || 0);
    if (!catMap.has(c.id)) {
      catMap.set(c.id, {
        id: c.id,
        name: c.name,
        articleIds: [...(c.articleIds || [])],
        updatedAt: lcTs
      });
    } else {
      const ex = catMap.get(c.id);
      const rcTs = Number(ex.updatedAt || 0);
      if (lcTs > 0 || rcTs > 0) {
        if (lcTs >= rcTs) {
          ex.name = c.name;
          ex.articleIds = [...(c.articleIds || [])];
          ex.updatedAt = lcTs;
        }
      } else {
        // Legacy categories without updatedAt: union for backward compatibility
        if (localTs >= remoteTs) ex.name = c.name;
        ex.articleIds = Array.from(new Set([...(ex.articleIds || []), ...(c.articleIds || [])]));
      }
    }
  });
  out.categories = Array.from(catMap.values());
  if (!out.categories.length) out.categories = base.categories;

  // 4. Notes merge by article ID -> round -> item ID (preserves SRS review fields!)
  const mergedNotes = {};
  const allArtIds = new Set([
    ...Object.keys(remoteS.notes || {}),
    ...Object.keys(localS.notes || {})
  ]);
  const statusRank = { todo: 0, reading: 1, done: 2 };
  allArtIds.forEach((artId) => {
    const ln = (localS.notes || {})[artId];
    const rn = (remoteS.notes || {})[artId];
    if (ln && !rn) {
      const cp = JSON.parse(JSON.stringify(ln));
      (cp.rounds || []).forEach((rd) => {
        rd.items = (rd.items || []).filter((it) => !delSet.has(it.id));
      });
      cp.practices = (cp.practices || []).filter((p) => !delSet.has(p.id));
      mergedNotes[artId] = cp;
      return;
    }
    if (rn && !ln) {
      const cp = JSON.parse(JSON.stringify(rn));
      (cp.rounds || []).forEach((rd) => {
        rd.items = (rd.items || []).filter((it) => !delSet.has(it.id));
      });
      cp.practices = (cp.practices || []).filter((p) => !delSet.has(p.id));
      mergedNotes[artId] = cp;
      return;
    }
    const lArtTs = Number(ln.updatedAt || localTs);
    const rArtTs = Number(rn.updatedAt || remoteTs);
    const preferLocal = lArtTs >= rArtTs;
    const pickStr = (a, b) => {
      if (preferLocal) return a && a.trim() ? a : b || '';
      return b && b.trim() ? b : a || '';
    };
    const srsSrc = preferLocal ? ln : rn;
    const srsAlt = preferLocal ? rn : ln;

    const mNote = {
      status: (statusRank[ln.status] || 0) >= (statusRank[rn.status] || 0) ? ln.status : rn.status,
      type: preferLocal ? ln.type || rn.type : rn.type || ln.type,
      move: pickStr(ln.move, rn.move),
      triggerQ: pickStr(ln.triggerQ, rn.triggerQ),
      beads: pickStr(ln.beads, rn.beads),
      updatedAt: Math.max(lArtTs, rArtTs),
      practices: [],
      rounds: []
    };
    if (srsSrc.reviewLevel !== undefined || srsAlt.reviewLevel !== undefined) {
      mNote.reviewLevel =
        srsSrc.reviewLevel !== undefined ? srsSrc.reviewLevel : srsAlt.reviewLevel;
    }
    if (srsSrc.nextReviewDate || srsAlt.nextReviewDate) {
      mNote.nextReviewDate = srsSrc.nextReviewDate || srsAlt.nextReviewDate;
    }
    if (srsSrc.lastReviewDate || srsAlt.lastReviewDate) {
      mNote.lastReviewDate = srsSrc.lastReviewDate || srsAlt.lastReviewDate;
    }

    // Merge practices by ID
    const pMap = new Map();
    [...(rn.practices || []), ...(ln.practices || [])].forEach((p) => {
      if (p && p.id && !delSet.has(p.id)) pMap.set(p.id, p);
    });
    mNote.practices = Array.from(pMap.values()).sort((a, b) =>
      String(b.id).localeCompare(String(a.id))
    );

    // Merge rounds by round number (respecting rd_{artId}_{round} tombstones!)
    const rMap = new Map();
    (rn.rounds || []).forEach((r) => {
      if (!delSet.has(`rd_${artId}_${r.round}`)) rMap.set(r.round, { r });
    });
    (ln.rounds || []).forEach((l) => {
      if (delSet.has(`rd_${artId}_${l.round}`)) return;
      if (rMap.has(l.round)) rMap.get(l.round).l = l;
      else rMap.set(l.round, { l });
    });
    Array.from(rMap.keys())
      .sort((a, b) => a - b)
      .forEach((rNum) => {
        const { l, r } = rMap.get(rNum);
        if (l && !r) {
          const cp = JSON.parse(JSON.stringify(l));
          cp.items = (cp.items || []).filter((it) => !delSet.has(it.id));
          mNote.rounds.push(cp);
        } else if (r && !l) {
          const cp = JSON.parse(JSON.stringify(r));
          cp.items = (cp.items || []).filter((it) => !delSet.has(it.id));
          mNote.rounds.push(cp);
        } else {
          const lRTs = Number(l.updatedAt || lArtTs);
          const rRTs = Number(r.updatedAt || rArtTs);
          const pLocR = lRTs >= rRTs;
          const pickR = (a, b) =>
            pLocR ? (a && a.trim() ? a : b || '') : b && b.trim() ? b : a || '';
          const itemMap = new Map();
          (r.items || []).forEach((it) => {
            if (it && it.id && !delSet.has(it.id)) {
              itemMap.set(it.id, JSON.parse(JSON.stringify(it)));
            }
          });
          (l.items || []).forEach((it) => {
            if (!it || !it.id || delSet.has(it.id)) return;
            if (!itemMap.has(it.id)) {
              itemMap.set(it.id, JSON.parse(JSON.stringify(it)));
            } else {
              const ex = itemMap.get(it.id);
              const liTs = Number(it.updatedAt || lRTs);
              const riTs = Number(ex.updatedAt || rRTs);
              if (liTs >= riTs) itemMap.set(it.id, JSON.parse(JSON.stringify(it)));
            }
          });
          const items = Array.from(itemMap.values()).sort((a, b) =>
            String(b.id).localeCompare(String(a.id))
          );
          mNote.rounds.push({
            round: rNum,
            date: l.date || r.date || todayStr(),
            bg: pickR(l.bg, r.bg),
            guess: pickR(l.guess, r.guess),
            groupNotes: pickR(l.groupNotes, r.groupNotes),
            sealed: pLocR ? !!l.sealed : !!r.sealed,
            updatedAt: Math.max(lRTs, rRTs),
            items
          });
        }
      });
    if (!mNote.rounds.length) {
      mNote.rounds = [{ round: 1, date: todayStr(), bg: '', guess: '', items: [], groupNotes: '', sealed: false }];
    }
    mergedNotes[artId] = mNote;
  });
  out.notes = mergedNotes;

  // 5. Rike merge: config by updatedAt, days by YYYY-MM-DD (including minimalMode & tasks), months by YYYY-MM
  const lRk = localS.rike || { config: defaultRikeConfig(), days: {}, months: {} };
  const rRk = remoteS.rike || { config: defaultRikeConfig(), days: {}, months: {} };
  const lCfgTs = Number(lRk.config?.updatedAt || 0);
  const rCfgTs = Number(rRk.config?.updatedAt || 0);
  const mergedConfig = Object.assign(
    defaultRikeConfig(),
    rCfgTs > lCfgTs ? rRk.config || {} : lRk.config || {}
  );

  const mergedDays = {};
  const allDates = new Set([...Object.keys(rRk.days || {}), ...Object.keys(lRk.days || {})]);
  allDates.forEach((d) => {
    const ld = (lRk.days || {})[d];
    const rd = (rRk.days || {})[d];
    if (ld && !rd) mergedDays[d] = ld;
    else if (rd && !ld) mergedDays[d] = rd;
    else {
      const ldt = Number(ld.updatedAt || localTs);
      const rdt = Number(rd.updatedAt || remoteTs);
      mergedDays[d] = ldt >= rdt ? ld : rd;
    }
  });

  const mergedMonths = Object.assign({}, rRk.months || {}, lRk.months || {});
  if (remoteTs > localTs) {
    Object.keys(rRk.months || {}).forEach((ym) => {
      if (rRk.months[ym]) mergedMonths[ym] = rRk.months[ym];
    });
  }
  out.rike = { config: mergedConfig, days: mergedDays, months: mergedMonths };

  // Keep local-only UI preferences & AI API key untouched
  out.fontSize = localS.fontSize || 17;
  out.theme = localS.theme || 'paper';
  out.noteDisplayMode = localS.noteDisplayMode || 'margin';
  out.sidebarCollapsed = !!localS.sidebarCollapsed;
  out.readPositions = localS.readPositions || {};
  out.settings = Object.assign({}, remoteS.settings || {}, localS.settings || {});
  if (localS.settings && localS.settings.key) out.settings.key = localS.settings.key;
  out._updatedAt = Math.max(localTs, remoteTs);
  return out;
}

function ghHeaders() {
  return {
    Authorization: `Bearer ${ghCfg.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
}

function ghContentUrl(filePath) {
  const cleanPath = String(filePath || ghCfg.path || 'data.json')
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `https://api.github.com/repos/${encodeURIComponent(ghCfg.owner)}/${encodeURIComponent(ghCfg.repo)}/contents/${cleanPath}`;
}

async function ghGetFile(filePath) {
  const branch = encodeURIComponent(ghCfg.branch || 'main');
  const res = await fetch(`${ghContentUrl(filePath)}?ref=${branch}&_t=${Date.now()}`, {
    method: 'GET',
    headers: ghHeaders(),
    cache: 'no-store'
  });
  if (res.status === 404) return { exists: false, sha: '', content: '' };
  if (!res.ok) {
    const errObj = await res.json().catch(() => ({}));
    throw new Error(`HTTP ${res.status}: ${errObj.message || res.statusText}`);
  }
  const data = await res.json();
  if (!data.content && data.sha) {
    const blobUrl = `https://api.github.com/repos/${encodeURIComponent(ghCfg.owner)}/${encodeURIComponent(ghCfg.repo)}/git/blobs/${encodeURIComponent(data.sha)}`;
    const blobRes = await fetch(blobUrl, { method: 'GET', headers: ghHeaders(), cache: 'no-store' });
    if (!blobRes.ok) {
      throw new Error(`HTTP ${blobRes.status}: 无法读取大文件内容`);
    }
    const blobData = await blobRes.json();
    return { exists: true, sha: data.sha || '', content: base64ToUtf8(blobData.content || '') };
  }
  return { exists: true, sha: data.sha || '', content: base64ToUtf8(data.content || '') };
}

async function ghPutFile(filePath, textContent, sha, commitMsg) {
  const body = {
    message: commitMsg || `sync: ${new Date().toISOString()}`,
    content: utf8ToBase64(textContent),
    branch: ghCfg.branch || 'main'
  };
  if (sha) body.sha = sha;
  const res = await fetch(ghContentUrl(filePath), {
    method: 'PUT',
    headers: ghHeaders(),
    body: JSON.stringify(body)
  });
  if (res.status === 409) return { conflict: true };
  if (!res.ok) {
    const errObj = await res.json().catch(() => ({}));
    throw new Error(`HTTP ${res.status}: ${errObj.message || res.statusText}`);
  }
  const data = await res.json();
  return { conflict: false, sha: data.content?.sha || '' };
}

export function friendlyGhError(raw) {
  if (raw.includes('401')) return 'Token 无效或已过期（401）';
  if (raw.includes('403')) return 'Token 权限不足，请检查 Contents: Read and write（403）';
  if (raw.includes('404')) return '找不到仓库或未授权该仓库（404）';
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return '无法连接 GitHub API，请检查网络';
  }
  return raw;
}

export async function syncWithGitHub(mode = 'auto', retryCount = 0) {
  if (!isGhConfigured()) return false;
  if (ghSyncInFlight) return false;
  if (!navigator.onLine) {
    updateSyncUI('pending');
    if (mode === 'manual') toast('当前离线，已保存在本机，连网后将自动同步');
    return false;
  }

  ghSyncInFlight = true;
  ghLastAttemptTs = Date.now();
  clearTimeout(ghSyncTimer);
  updateSyncUI('syncing');

  try {
    const remote = await ghGetFile(ghCfg.path || 'data.json');
    let remoteObj = null;
    if (remote.exists && remote.content.trim()) {
      try {
        remoteObj = JSON.parse(remote.content);
      } catch {
        remoteObj = null;
      }
    }

    const currentState = getState();
    const beforeLocalStr = JSON.stringify(buildCloudPayload(currentState));
    const merged = remoteObj ? mergeStates(currentState, remoteObj) : currentState;
    const mergedCloudPayload = buildCloudPayload(merged);
    const mergedCloudStr = JSON.stringify(mergedCloudPayload, null, 2);
    const remoteNormStr = remoteObj ? JSON.stringify(buildCloudPayload(remoteObj), null, 2) : '';

    const afterLocalStr = JSON.stringify(mergedCloudPayload);
    if (afterLocalStr !== beforeLocalStr) {
      const corpus = getCorpus();
      const corpusMap = getCorpusMap();
      if (!corpusMap[merged.activeId] && corpus.length) merged.activeId = corpus[0].id;
      replaceState(merged);
      saveState(true);
      requestRenderAll();
    }

    const needPush = !remote.exists || mergedCloudStr !== remoteNormStr;
    if (needPush) {
      const putRes = await ghPutFile(
        ghCfg.path || 'data.json',
        mergedCloudStr,
        remote.sha,
        `sync(修身工作台): ${nowStamp()}`
      );
      if (putRes.conflict) {
        ghSyncInFlight = false;
        if (retryCount < 2) return await syncWithGitHub(mode, retryCount + 1);
        throw new Error('并发冲突，请稍后重试');
      }
      ghCfg.lastSha = putRes.sha || remote.sha;
    } else {
      ghCfg.lastSha = remote.sha;
    }

    ghHasPendingChanges = false;
    ghCfg.lastSyncAt = nowStamp();
    saveGhCfg();
    updateSyncUI('synced');
    if (mode === 'manual') toast(`双向同步成功（${ghCfg.lastSyncAt.slice(11, 16)}）`);
    return true;
  } catch (e) {
    const msg = friendlyGhError(e.message || String(e));
    updateSyncUI('error', msg);
    if (mode === 'manual') toast(msg);
    return false;
  } finally {
    ghSyncInFlight = false;
  }
}

function readGhInputsToCfg() {
  ghCfg.owner = document.getElementById('ghOwner').value.trim();
  ghCfg.repo = document.getElementById('ghRepo').value.trim() || 'study-notes-data';
  ghCfg.branch = document.getElementById('ghBranch').value.trim() || 'main';
  ghCfg.path = document.getElementById('ghPath').value.trim() || 'data.json';
  ghCfg.token = document.getElementById('ghToken').value.trim();
  ghCfg.autoSync = document.getElementById('ghAutoSync').checked;
  saveGhCfg();
}

export function populateGhInputs() {
  document.getElementById('ghOwner').value = ghCfg.owner || '';
  document.getElementById('ghRepo').value = ghCfg.repo || 'study-notes-data';
  document.getElementById('ghBranch').value = ghCfg.branch || 'main';
  document.getElementById('ghPath').value = ghCfg.path || 'data.json';
  document.getElementById('ghToken').value = ghCfg.token || '';
  document.getElementById('ghAutoSync').checked = ghCfg.autoSync !== false;
}

export async function testGitHubConnection() {
  readGhInputsToCfg();
  if (!isGhConfigured()) {
    toast('请先填好 GitHub 用户名、仓库名和 Token');
    return;
  }
  updateSyncUI('syncing');
  try {
    const r = await ghGetFile(ghCfg.path || 'data.json');
    updateSyncUI('idle');
    toast(
      r.exists
        ? '连接成功！已检测到云端 data.json，可立即同步'
        : '仓库连接成功！首次同步将自动创建 data.json'
    );
  } catch (e) {
    const msg = friendlyGhError(e.message || String(e));
    updateSyncUI('error', msg);
    toast(msg);
  }
}

export async function saveAndSyncGitHub() {
  readGhInputsToCfg();
  if (!isGhConfigured()) {
    toast('请填写 GitHub 用户名、仓库名和 Token');
    return;
  }
  const ok = await syncWithGitHub('manual');
  if (ok) closeModal('settingsModal');
}

export async function pushMarkdownToGitHub() {
  readGhInputsToCfg();
  if (!isGhConfigured()) {
    toast('请先配置 GitHub 同步信息');
    return;
  }
  toast('正在推送两份 Markdown 档案到私有仓库…');
  try {
    const f1 = '毛选精读档案.md';
    const r1 = await ghGetFile(f1);
    await ghPutFile(f1, buildReadingMarkdown(), r1.sha, `docs: 更新毛选精读档案 ${todayStr()}`);

    const f2 = '修身日课档案.md';
    const r2 = await ghGetFile(f2);
    await ghPutFile(f2, buildRikeMarkdown(), r2.sha, `docs: 更新修身日课档案 ${todayStr()}`);

    toast('两份 Markdown 档案已同步至 GitHub 仓库');
  } catch (e) {
    toast('推送 Markdown 失败：' + friendlyGhError(e.message || String(e)));
  }
}

export function copySyncTransferCode() {
  readGhInputsToCfg();
  if (!isGhConfigured()) {
    toast('请先填好 GitHub 同步配置再复制口令');
    return;
  }
  const pack = {
    o: ghCfg.owner,
    r: ghCfg.repo,
    b: ghCfg.branch,
    p: ghCfg.path,
    t: ghCfg.token,
    a: ghCfg.autoSync
  };
  const code = 'XS_GHCFG_' + utf8ToBase64(JSON.stringify(pack));
  copyText(code);
  toast('已复制配置口令！发给手机后在设置里点「粘贴口令秒配」');
}

export async function pasteSyncTransferCode() {
  const raw = await showPrompt({
    title: '粘贴同步配置口令',
    label: '请粘贴从电脑端复制的 XS_GHCFG_... 配置口令',
    placeholder: 'XS_GHCFG_...',
    multiline: true,
    confirmText: '导入并同步'
  });
  if (!raw || !raw.trim()) return;
  try {
    const s = raw.trim();
    if (!s.startsWith('XS_GHCFG_')) throw new Error('口令格式不对');
    const pack = JSON.parse(base64ToUtf8(s.slice(9)));
    if (!pack.o || !pack.r || !pack.t) throw new Error('口令缺少必要字段');
    ghCfg.owner = pack.o;
    ghCfg.repo = pack.r;
    ghCfg.branch = pack.b || 'main';
    ghCfg.path = pack.p || 'data.json';
    ghCfg.token = pack.t;
    ghCfg.autoSync = pack.a !== false;
    saveGhCfg();
    populateGhInputs();
    toast('口令解析成功，正在首次拉取云端数据…');
    await syncWithGitHub('manual');
  } catch {
    toast('无效的配置口令，请重新从电脑端复制');
  }
}

export async function clearGitHubConfig() {
  const ok = await showConfirm({
    title: '断开本机云同步',
    message: '确定断开本机的 GitHub 云同步配置吗？\n不会删除本地或云端已保存的任何数据。',
    confirmText: '断开同步',
    danger: true
  });
  if (!ok) return;
  ghCfg = defaultGhConfig();
  saveGhCfg();
  populateGhInputs();
  updateSyncUI('idle');
  toast('已断开本机云同步');
}

export function initSyncListeners() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isGhConfigured() && ghCfg.autoSync) {
      if (Date.now() - ghLastAttemptTs > 15000) syncWithGitHub('auto');
    }
  });
  window.addEventListener('online', () => {
    if (isGhConfigured() && ghCfg.autoSync) syncWithGitHub('auto');
  });
}
