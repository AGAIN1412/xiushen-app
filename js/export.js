import { todayStr, copyText, downloadFile, closeModal, toast } from './utils.js';
import {
  getState,
  replaceState,
  defaultState,
  defaultRikeConfig,
  saveState,
  getTouchedArticles,
  sealedCount,
  rikeDayCount,
  getRikeDay,
  requestRenderAll
} from './state.js';

export function formatRikeDiaryText(dStr) {
  const state = getState();
  const cfg = state.rike.config;
  const d = getRikeDay(dStr);
  const fmtSub = (arr) =>
    arr && arr.length ? arr.map((t) => `    ${t.done ? '[x]' : '[ ]'} ${t.text}`) : [];
  const fitLines = fmtSub(d.fitItems);
  const readLines = fmtSub(d.readItems);
  const taskLines = fmtSub(d.tasks);
  const fixedRules = String(cfg.fixedRules || '')
    .split(/[；;、\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const fixedMap = d.fixedChecked || {};
  const fixedLine = fixedRules.length
    ? fixedRules.map((r) => `${fixedMap[r] ? '[x]' : '[ ]'} ${r}`).join('  ')
    : '';
  return [
    `《修身七部曲》日课日记${d.minimalMode ? '（极忙保底版）' : ''}`,
    `日期：${dStr} ｜ 完成度：${rikeDayCount(d)}/7`,
    `核心信念：${cfg.belief}`,
    `日课前提：${d.premise ? '已守住' : '未勾'} ${d.premiseNote || ''}`.trim(),
    `一、早睡：${d.c1 ? '✓' : '○'} ${d.sleepTime || '-'} 睡 / ${d.wakeTime || '-'} 起 ${d.n1}`,
    `二、健身：${d.c2 ? '✓' : '○'} ${d.n2 || (fitLines.length ? '' : '未记')}`,
    ...fitLines,
    `三、读书：${d.c3 ? '✓' : '○'} ${d.n3 || (readLines.length ? '' : '未记')}`,
    ...readLines,
    `四、持诵：${d.c4 ? '✓' : '○'} ${cfg.mode === 'biexing' && d.chantNum ? d.chantNum + '遍 ' : ''}${d.n4 || '未记'}`,
    `五、行善：${d.c5 ? '✓' : '○'} ${d.n5 || '未记'}`,
    `六、奋斗：${d.c6 ? '✓' : '○'} ${d.n6 || (taskLines.length ? '' : '未记')}`,
    ...taskLines,
    '七、反省：',
    `  (1) 状态：${d.status}`,
    ...(fixedLine ? [`  (固) 自省：${fixedLine}`] : []),
    `  (2) 收获：${d.gain ? d.gain.replace(/\n/g, '\n    ') : '—'}`,
    `  (3) 不足：${d.flaw ? d.flaw.replace(/\n/g, '\n    ') : '—'}`,
    `  (4) 感恩：${d.thanks ? d.thanks.replace(/\n/g, '\n    ') : '—'}`,
    `  (5) 明日计划：${d.tomorrow ? d.tomorrow.replace(/\n/g, '\n    ') : '—'}`
  ].join('\n');
}

export function copyHubMd() {
  const clean = (s) => String(s || '').replace(/\|/g, '｜').replace(/\n/g, ' ');
  const list = getTouchedArticles();
  const lines = [
    '# 经典精读多篇串珠总表',
    '',
    '| 书籍 | 篇名 | 轮次 | 合卷扎记 | 遇时知用 | 跨篇串珠 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...list.map(
      ({ art, note }) =>
        `| ${clean(art.bookShort || '经典')} | 《${clean(art.t)}》 | ${sealedCount(art.id) ? sealedCount(art.id) + '圈' : '攻读中'} | ${clean(note.move)} | ${clean(note.triggerQ)} | ${clean(note.beads)} |`
    )
  ];
  copyText(lines.join('\n'));
}

export function buildReadingMarkdown() {
  const state = getState();
  const clean = (s) => String(s || '').replace(/\|/g, '｜').replace(/\n/g, ' ');
  const list = getTouchedArticles();
  const cLabel = { red: '要害', blue: '质疑', yellow: '切己', none: '释义' };
  return [
    '# 经典精读与批注档案',
    `> 导出日期：${todayStr()} ｜ 已封存篇数：${Object.values(state.notes).filter((n) => n.status === 'done').length} 篇`,
    '',
    '## 一、遇事查招总表',
    '| 书籍 | 篇名 | 轮次 | 合卷扎记 | 遇时知用 | 跨篇串珠 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...(list.length
      ? list.map(
          ({ art, note }) =>
            `| ${clean(art.bookShort || '经典')} | 《${clean(art.t)}》 | ${sealedCount(art.id)}圈 | ${clean(note.move)} | ${clean(note.triggerQ)} | ${clean(note.beads)} |`
        )
      : ['| （暂无） | | | | | |']),
    '',
    '## 二、单篇原文划线与多轮批注详档',
    ...list
      .flatMap(({ art, note }) => [
        `### ${art.bookTitle ? `《${art.bookTitle}》· ` : ''}《${art.t}》（${art.d || art.v}）`,
        `- **合卷扎记**：${note.move ? note.move.replace(/\n/g, '\n  ') : '（未填）'}`,
        `- **遇时知用**：${note.triggerQ ? note.triggerQ.replace(/\n/g, '\n  ') : '（未填）'}`,
        note.beads ? `- **跨篇串珠**：${note.beads.replace(/\n/g, '\n  ')}` : '',
        ...(note.rounds || []).flatMap((r) => [
          `#### 第 ${r.round} 读（${r.date}${r.sealed ? ' · 已画圈' : ''}）`,
          r.bg
            ? `- **${!art.bookId || art.bookId === 'maoxuan' ? '历史坐标' : '核心痛点与破误区'}**：${r.bg.replace(/\n/g, '\n  ')}`
            : '',
          r.guess ? `- **读前立问与自答**：\n  ${r.guess.replace(/\n/g, '\n  ')}` : '',
          ...(r.items && r.items.length
            ? [
                '- **原文划线与眉批**：',
                ...r.items.map(
                  (it) =>
                    `  - [${cLabel[it.color || 'none']}] ${it.quote ? `> 「${it.quote}」 ` : ''}${it.text || ''}`
                )
              ]
            : []),
          r.groupNotes ? `- **AI 读书小组纪要**：\n  ${r.groupNotes.replace(/\n/g, '\n  ')}` : ''
        ]),
        ...(note.practices && note.practices.length
          ? [
              '#### 无字之书',
              ...note.practices.map(
                (p) => `- ${p.date} [${p.result}]：${String(p.event || '').replace(/\n/g, '\n  ')}`
              )
            ]
          : []),
        ''
      ])
      .filter(Boolean),
    ...(Array.isArray(state.ctLogs) && state.ctLogs.length
      ? [
          '',
          '## 三、遇事审辨档案（批判性思维六问）',
          ...state.ctLogs.flatMap((c) => [
            `### ${c.date || ''} · 「${String(c.claim || '').replace(/\n/g, ' ')}」`,
            c.flags && c.flags.length
              ? `- **可疑维度**：${c.flags.map((f) => `${f.short}${f.note ? `（${f.note}）` : ''}`).join('；')}`
              : '',
            c.verdict ? `- **审辨结论**：\n  ${String(c.verdict).replace(/\n/g, '\n  ')}` : '',
            ''
          ]).filter(Boolean)
        ]
      : [])
  ].join('\n');
}

export function exportAllMd() {
  downloadFile(`经典精读批注档案_${todayStr()}.md`, buildReadingMarkdown(), 'text/markdown;charset=utf-8');
  toast('读书 Markdown 已导出');
}

export function buildRikeMarkdown() {
  const state = getState();
  const cfg = state.rike.config;
  const dates = Object.keys(state.rike.days).sort().reverse();
  const months = Object.keys(state.rike.months || {}).sort().reverse();
  return [
    '# 《修身七部曲》日课档案',
    `> 导出日期：${todayStr()} ｜ 核心信念：**${cfg.belief}**`,
    '',
    '## 一、我的日课标准与奋斗蓝图',
    `- **日课前提**：${cfg.premise}`,
    `- **一、早睡**：${cfg.s1}`,
    `- **二、健身**：${cfg.s2}`,
    `- **三、读书**：${cfg.s3}`,
    `- **四、持诵**：${cfg.s4}`,
    `- **五、行善**：${cfg.s5}`,
    `- **六、奋斗**：${cfg.s6}`,
    `- **七、反省**：${cfg.s7 || '凡前六条未含的习气，皆归反省落实'}`,
    `- **七、固定自省**：${cfg.fixedRules}`,
    `- **阶段目标**：短期：${cfg.goalShort} ｜ 中期：${cfg.goalMid} ｜ 长期：${cfg.goalLong}`,
    '',
    '## 二、月末反思总结',
    ...(months.length ? months.map((m) => `### ${m}\n${state.rike.months[m]}\n`) : ['（暂无）']),
    '',
    '## 三、每日日课日记',
    ...(dates.length ? dates.map((d) => '```text\n' + formatRikeDiaryText(d) + '\n```\n') : ['（暂无）'])
  ].join('\n');
}

export function exportRikeMd() {
  downloadFile(`修身七部曲日课档案_${todayStr()}.md`, buildRikeMarkdown(), 'text/markdown;charset=utf-8');
  toast('日课 Markdown 已导出');
}

export function exportJSON() {
  downloadFile(
    `修身时时知非全站备份_${todayStr()}.json`,
    JSON.stringify(getState(), null, 2),
    'application/json;charset=utf-8'
  );
  toast('全站备份已下载');
}

export function importJSON(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = (e) => {
    try {
      const p = JSON.parse(e.target.result);
      if (!p || typeof p.notes !== 'object') throw new Error('invalid');
      const base = defaultState();
      const restored = Object.assign(base, p);
      restored.rike = Object.assign(base.rike, p.rike || {});
      restored.rike.config = Object.assign(defaultRikeConfig(), restored.rike.config || {});
      if (!Array.isArray(restored.categories)) restored.categories = base.categories;
      if (!Array.isArray(restored.ctLogs)) restored.ctLogs = [];
      if (!Array.isArray(restored.studySessions)) restored.studySessions = [];
      if (!Array.isArray(restored.deletedIds)) restored.deletedIds = [];
      if (!restored.readPositions || typeof restored.readPositions !== 'object') {
        restored.readPositions = {};
      }
      replaceState(restored);
      saveState();
      closeModal('settingsModal');
      requestRenderAll();
      toast('全站数据恢复成功');
    } catch {
      toast('无效的备份文件');
    }
  };
  r.readAsText(f);
  ev.target.value = '';
}
