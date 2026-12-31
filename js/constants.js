export const STATE_KEY = 'maoxuan_rike_suite_v2';
export const LEGACY_KEY = 'maoxuan_full_state_v1';
export const GH_CFG_KEY = 'maoxuan_gh_sync_cfg_v1';
export const CORPUS_URL = './data/maoxuan_corpus_387.json.gz';
export const BOOKS_INDEX_URL = './data/books.json';

export const SRS_INTERVALS = [1, 3, 7, 15, 30, 60];

export const RIKE_ITEM_LABELS = ['早睡', '健身', '读书', '持诵', '行善', '奋斗', '反省'];

export const THEMES = [
  { id: 'paper', label: '温润纸感', icon: 'sun', metaColor: '#FCF9F3', swatch: '#FCF9F3' },
  { id: 'sage', label: '护眼松烟', icon: 'leaf', metaColor: '#F1F6F3', swatch: '#E5EEE8' },
  { id: 'dark', label: '深夜墨黑', icon: 'moon', metaColor: '#1A1E1D', swatch: '#1F2423' }
];

export const STRICT_ROLE =
  '【角色要求】请你保持尖锐、务实、不客套、不唱高调。如果我的理解或复盘停留在表面口号或自欺欺人，请直接指出。\n\n';

export const STRATEGY_KEYWORDS = [
  '战略', '持久战', '燎原', '阶级', '红色政权', '井冈山',
  '策略', '时局', '战役', '谈判', '愚公', '形势', '打退', '自卫战争'
];

export const VOLUME_LIST = [
  '全部',
  '第一卷',
  '第二卷',
  '第三卷',
  '第四卷',
  '第五卷',
  '第六卷（静火版）',
  '第七卷（静火版）'
];

export const DEFAULT_PLEDGE = `一个人最悲哀的事，莫过于该努力的时候不去努力，等到无法挽回的时候才追悔莫及。我决心彻底告别过去，活出全新生命！
为此我必须说到做到，做事有始有终，凡事一旦决定，立即行动绝不迟疑。
为此我必须节制上网、远离一切消耗心神的诱因，戒除熬夜、拖延、懒散等旧习；坚持早睡早起、锻炼身体、精读经典、日行一善、努力奋斗、每日反省。
我要关怀父母、心怀感恩、乐于助人；树立清晰目标，不逃避困难，勇敢承担责任，做到今日事今日毕。
每天进步一点点，日日新、又日新。我不再是过去的自己，我已拥有全新的生命！`;

export const CRITICAL_QUESTIONS = [
  {
    id: 'source',
    short: '查来源/利益',
    title: '1. 观点的来源是哪里？',
    hint: '对方有真实专业资质吗？发表此观点有无潜在利益冲突（卖课、带货、流量、立场）？',
    starter: '【查来源与利益】提出者是否具备该领域真实资质？背后是否存在利益或立场驱动？'
  },
  {
    id: 'extreme',
    short: '是否太极端',
    title: '2. 观点是合理的还是极端的？',
    hint: '不寻常的主张需要不寻常的证据；警惕“用简单方法轻松解决复杂问题”的夸张许诺。',
    starter: '【防极端许诺】这个结论是否过于绝对或过度简化？不寻常的主张是否有同等分量的证据？'
  },
  {
    id: 'evidence',
    short: '证据够硬吗',
    title: '3. 证据是什么？',
    hint: '警惕轶事证据、个案证词和幸存者偏差——少数人的经历不能直接推广为普遍规律。',
    starter: '【核证据·防轶事】这里依赖的是系统证据还是少数个案/轶事证词？是否存在反例？'
  },
  {
    id: 'bias',
    short: '有无偏差',
    title: '4. 结论是否被偏差污染？',
    hint: '警惕情感偏差（恐慌/焦虑/迎合欲望）和证实性偏差（只记符合信念的例子、忽略反证）。',
    starter: '【查认知偏差】这一说法（或我的第一直觉）是否掺杂了情感偏差或证实性偏差？'
  },
  {
    id: 'fallacy',
    short: '防逻辑谬误',
    title: '5. 推理是否避免了常见谬误？',
    hint: '警惕用互相打架的“常识”替代证据，以及“相关-因果谬误”（同时发生≠互为因果）。',
    starter: '【查逻辑谬误】这里是否把相关性误当成了因果，或用未经检验的“常识”替代了严密论证？'
  },
  {
    id: 'multi',
    short: '多元视角',
    title: '6. 是否需要多元化视角？',
    hint: '复杂行为与社会问题很难用单一维度解释，试试从心理、经济、社会、历史交叉审视。',
    starter: '【换多元视角】如果跳出当前单一维度，分别从心理、经济、社会或历史视角看会怎样？'
  }
];
