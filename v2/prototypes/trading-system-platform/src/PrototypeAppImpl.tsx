import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { AIWorkspace, type AIAttentionItem, type AISystemDraft, type AIWorkspaceLaunch } from './AIWorkspace'
import { RunConsole, type TrialMode, type TrialRunSnapshot } from './RunConsole'
import { RunRecordsPanel, verdictText, historicalRunIds, type CompareResult, type StageRunRecord } from './RunRecords'
import { AccountsPage, createInitialAccounts, createInitialRunPlans, MarketResearchPage, positionRiskNotes, type Account, type AccountRunPlan, type AccountRunPlanRelease, type AccountTab } from './PlatformDomains'
import { ObjectIconPicker, stageIcons, systemIcons, type ObjectIcon } from './ObjectIconPicker'
import {
  ArrowDownOutlined, ArrowLeftOutlined, ArrowRightOutlined, ArrowUpOutlined, BellOutlined, CheckCircleFilled, ClockCircleOutlined,
  CloseOutlined, CloudServerOutlined, CodeOutlined, DeleteOutlined, EditOutlined, ExclamationCircleOutlined,
  FileTextOutlined, FolderOpenOutlined, HistoryOutlined, HomeOutlined, InfoCircleOutlined,
  MessageOutlined, PlayCircleOutlined, PlusOutlined,
  PoweroffOutlined, SaveOutlined, SearchOutlined, SafetyCertificateOutlined,
  SettingOutlined, StockOutlined, WalletOutlined,
} from '@ant-design/icons'

export type Language = 'zh' | 'en'
export type StageRuntimeParameter = {
  id: string
  label: string
  type: 'security' | 'sector' | 'select' | 'text' | 'date'
  required: boolean
  placeholder: string
  help?: string
  options?: string[]
  defaultValue?: string
}

type PlatformView = 'overview' | 'systems' | 'accounts' | 'market' | 'activity'
type SystemTab = 'overview' | 'strategy' | 'stages' | 'runs' | 'decisions' | 'versions'
type TriggerKind = 'time' | 'event' | 'condition'
type StageTrigger =
  | { id: string; kind: 'time'; time: string; repeat: string }
  | { id: string; kind: 'event'; sourceStageId: string; eventType: 'stage_completed' }
  | { id: string; kind: 'condition'; expression: string }
type StageOutput = { id: string; key: string; label: string; type: '结构化结果' | '文件' | '交易指令' | '阶段结果'; schemaVersion?: string }
type StageInput = { id: string; sourceStageId: string; sourceOutputId: string; required: boolean }
type Stage = {
  id: string
  code?: string
  name: string
  description: string
  prompt: string
  publishedPrompt?: string
  editStatus?: '已发布' | '未发布修改' | '尚未定义'
  codeLocked: boolean
  autoEnabled: boolean
  triggers: StageTrigger[]
  inputs: StageInput[]
  outputs: StageOutput[]
  runtimeParameters?: StageRuntimeParameter[]
  color: string
  icon: ObjectIcon
  lastRun: string
  lastRunState: '成功' | '等待' | '从未运行' | '运行中'
}
type StageDefinitionSnapshot = Omit<Stage, 'editStatus' | 'publishedPrompt' | 'lastRun' | 'lastRunState' | 'codeLocked'>
type ReleaseSnapshot = {
  id: string
  version: string
  createdAt: string
  systemName: string
  summary: string
  rules: string[]
  stages: StageDefinitionSnapshot[]
}
type TradingSystem = {
  id: string
  code?: string
  codeLocked: boolean
  name: string
  summary: string
  lifecycle: 'active' | 'archived'
  version: string
  updated: string
  color: string
  icon: ObjectIcon
  globalRules: string[]
  stages: Stage[]
  releases: ReleaseSnapshot[]
  structureDraft?: boolean
  removedStageCount?: number
  identityDraft?: boolean
}

type SystemIdentityDraft = Pick<TradingSystem, 'name' | 'summary' | 'icon' | 'code'>

const hasDraftChanges = (system: TradingSystem) => Boolean(system.identityDraft || system.structureDraft || system.removedStageCount) || system.stages.some(stage => stage.editStatus !== '已发布')
const draftChangeCount = (system: TradingSystem) => (system.identityDraft ? 1 : 0) + (system.structureDraft ? 1 : 0) + (system.removedStageCount ?? 0) + system.stages.filter(stage => stage.editStatus !== '已发布').length
const directoryStatus = (system: TradingSystem) => system.lifecycle === 'archived' ? '已归档' : system.releases.length === 0 ? '仅草稿' : hasDraftChanges(system) ? '有修改' : '已发布'
const makeOutput = (stageId: string, key: string, label: string, type: StageOutput['type']): StageOutput => ({ id: `${stageId}-output-${key}`, key, label, type, schemaVersion: type === '结构化结果' || type === '交易指令' ? 'v1' : undefined })
const snapshotStage = (stage: Stage, usePublishedPrompt = true): StageDefinitionSnapshot => ({ id: stage.id, code: stage.code, name: stage.name, description: stage.description, prompt: usePublishedPrompt ? stage.publishedPrompt ?? stage.prompt : stage.prompt, autoEnabled: stage.autoEnabled, triggers: stage.triggers.map(trigger => ({ ...trigger })), inputs: stage.inputs.map(input => ({ ...input })), outputs: stage.outputs.map(output => ({ ...output })), runtimeParameters: stage.runtimeParameters?.map(parameter => ({ ...parameter })), color: stage.color, icon: stage.icon })
const makeRelease = (system: Omit<TradingSystem, 'releases'>, version: string, createdAt: string, usePublishedPrompt = true): ReleaseSnapshot => ({ id: `release-${system.id}-${version}`, version, createdAt, systemName: system.name, summary: system.summary, rules: [...system.globalRules], stages: system.stages.map(stage => snapshotStage(stage, usePublishedPrompt)) })

const seedSystemDrafts: Array<Omit<TradingSystem, 'releases'>> = [
  {
    id: 'trend', code: 'TREND', codeLocked: true, name: '趋势跟随系统', summary: '捕捉中期趋势，严格执行退出纪律', lifecycle: 'active', version: 'v1.4', updated: '今天 09:30', color: '#2457d6', icon: systemIcons.trend,
    globalRules: ['单笔风险不超过组合净值的 0.8%', '组合回撤达到 8% 时暂停新增仓位', '所有真实订单必须经过人工确认'],
    stages: [
      {
        id: 'context', code: 'SCN', name: '市场环境扫描', description: '建立当天的市场背景和风险上下文',
        prompt: '先查询市场和资讯，识别当前环境。列出支持判断的事实、相互矛盾的信号，以及今天需要重点观察的风险。',
        editStatus: '已发布', codeLocked: true, autoEnabled: true,
        triggers: [{ id: 'context-time', kind: 'time', time: '08:00', repeat: '每个交易日' }],
        inputs: [], outputs: [makeOutput('context', 'environment', '环境判断', '结构化结果'), makeOutput('context', 'risk_note', '风险说明', '阶段结果')], runtimeParameters: [],
        color: '#2457d6', icon: stageIcons.scan, lastRun: '今天 08:04', lastRunState: '成功',
      },
      {
        id: 'signal', code: 'SIG', name: '候选信号生成', description: '在盘中动态寻找满足条件的交易机会',
        prompt: '先查询各板块涨停数量；若有板块达到 5 个，再查询该板块的领涨标的，并检查成交额是否达到阈值。最后输出候选标的、入场依据和还缺少的证据。',
        editStatus: '已发布', codeLocked: true, autoEnabled: true,
        triggers: [{ id: 'signal-time', kind: 'time', time: '09:30', repeat: '每个交易日' }, { id: 'signal-event', kind: 'event', sourceStageId: 'context', eventType: 'stage_completed' }],
        inputs: [{ id: 'signal-input-context', sourceStageId: 'context', sourceOutputId: 'context-output-environment', required: true }],
        outputs: [makeOutput('signal', 'candidates', '候选标的', '结构化结果'), makeOutput('signal', 'entry_basis', '入场依据', '交易指令')],
        runtimeParameters: [{ id: 'operator_note', label: '本次还有什么需要特别关注？', type: 'text', required: false, placeholder: '没有可留空；例如：重点检查已有持仓中的弱势股', help: '阶段作者提示：这里只补充本次特殊要求，不会修改阶段策略。' }],
        color: '#0f9f9b', icon: stageIcons.signal, lastRun: '今天 09:32', lastRunState: '等待',
      },
      {
        id: 'review', code: 'RVW', name: '运行结果复核', description: '比较策略判断与实际结果，形成下一版改进',
        prompt: '对比本次运行中的判断、交易指令与实际成交结果，找出偏差，区分数据问题、规则问题和执行问题，并提出下一版可验证的改进建议。',
        publishedPrompt: '汇总本次运行的判断、交易指令与成交结果，列出需要人工复核的执行偏差。',
        editStatus: '未发布修改', codeLocked: true, autoEnabled: true,
        triggers: [{ id: 'review-time', kind: 'time', time: '16:00', repeat: '每个交易日' }],
        inputs: [{ id: 'review-input-signal', sourceStageId: 'signal', sourceOutputId: 'signal-output-candidates', required: true }],
        outputs: [makeOutput('review', 'review_report', '运行复核', '文件'), makeOutput('review', 'improvements', '改进建议', '结构化结果')], runtimeParameters: [],
        color: '#d97706', icon: stageIcons.review, lastRun: '昨天 16:18', lastRunState: '成功',
      },
    ],
  },
  {
    id: 'rotation', code: 'ROT', codeLocked: false, name: '行业轮动系统', summary: '基于相对强弱和资金流向的行业配置', lifecycle: 'active', version: '尚未发布', updated: '昨天 18:42', color: '#0f9f9b', icon: systemIcons.rotation,
    globalRules: ['组合最多持有 6 个行业', '单行业权重不超过 25%', '证据不足时只输出观察名单'],
    stages: [{ id: 'scan', code: 'SCN', name: '行业强弱扫描', description: '建立行业相对强弱排序', prompt: '比较行业相对强弱和资金变化，输出排序、数据区间和异常值。', editStatus: '未发布修改', codeLocked: false, autoEnabled: true, triggers: [{ id: 'scan-time', kind: 'time', time: '08:30', repeat: '每周一' }], inputs: [], outputs: [makeOutput('scan', 'ranking', '行业排序', '结构化结果')], runtimeParameters: [], color: '#0f9f9b', icon: stageIcons.scan, lastRun: '尚未运行', lastRunState: '从未运行' }],
  },
  {
    id: 'mean', code: 'ARB', codeLocked: false, name: '低波动套利系统', summary: '关注价差回归与组合风险边界', lifecycle: 'archived', version: 'v2.1', updated: '8 月 30 日', color: '#d97706', icon: systemIcons.arbitrage,
    globalRules: ['价差收敛前不得扩大仓位', '单一套利对风险不超过 0.5%'],
    stages: [{ id: 'spread', code: 'SPD', name: '价差机会扫描', description: '持续观察相关标的的价格关系', prompt: '发现满足价差和风险约束的机会后，输出机会说明和退出条件。', editStatus: '已发布', codeLocked: false, autoEnabled: true, triggers: [{ id: 'spread-condition', kind: 'condition', expression: '价差超过 1.5%' }], inputs: [], outputs: [makeOutput('spread', 'opportunity', '套利机会', '结构化结果')], runtimeParameters: [], color: '#d97706', icon: stageIcons.signal, lastRun: '尚未运行', lastRunState: '从未运行' }],
  },
]

// v1.3 快照保留当时的旧版信号策略：没有阈值分支，也没有"缺少证据"要求，用于试跑时的版本对照。
const trendV13Release = (() => {
  const release = makeRelease(seedSystemDrafts[0], 'v1.3', '2026-08-18')
  return { ...release, stages: release.stages.map(stage => stage.id === 'signal' ? { ...stage, prompt: '查询各板块涨停数量，找出领涨板块的代表性标的，并检查成交额。输出候选标的和入场依据。' } : stage) }
})()

const seedSystems: TradingSystem[] = seedSystemDrafts.map(system => ({
  ...system,
  releases: system.id === 'trend'
    ? [makeRelease(system, 'v1.4', '2026-09-01'), trendV13Release]
    : system.id === 'mean' ? [makeRelease(system, 'v2.1', '2026-08-10')] : [],
}))

const platformNav: Array<{ id: PlatformView; zh: string; en: string; icon: typeof HomeOutlined }> = [
  { id: 'overview', zh: 'AI 工作台', en: 'AI Workspace', icon: MessageOutlined },
  { id: 'systems', zh: '交易系统', en: 'Systems', icon: FolderOpenOutlined },
  { id: 'accounts', zh: '账户', en: 'Accounts', icon: WalletOutlined },
  { id: 'market', zh: '行情研究', en: 'Research', icon: StockOutlined },
  { id: 'activity', zh: '活动中心', en: 'Activity', icon: BellOutlined },
]
const workspaceTabs: Array<{ id: SystemTab; zh: string; en: string; icon: typeof HomeOutlined }> = [
  { id: 'overview', zh: '系统概览', en: 'Overview', icon: HomeOutlined },
  { id: 'strategy', zh: '策略开发', en: 'Strategy', icon: CodeOutlined },
  { id: 'stages', zh: '阶段编排', en: 'Stages', icon: ClockCircleOutlined },
  { id: 'runs', zh: '策略试跑', en: 'Trials', icon: PlayCircleOutlined },
  { id: 'decisions', zh: '运行记录', en: 'Runs', icon: FileTextOutlined },
  { id: 'versions', zh: '发布版本', en: 'Releases', icon: SettingOutlined },
]

function RiseMark() {
  return <svg viewBox="0 0 28 28" aria-hidden="true"><path d="M4 20.5 11.2 13l4.4 4.3L24 8.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M17.7 8.5H24v6.3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function Header({ view, language, onNavigate, onLanguage, attention = [] }: { view: PlatformView; language: Language; onNavigate: (view: PlatformView) => void; onLanguage: (language: Language) => void; attention?: Array<{ title: string; meta: string; view: PlatformView }> }) {
  const tr = (zh: string, en: string) => language === 'zh' ? zh : en
  const [panel, setPanel] = useState<'search' | 'notifications' | null>(null)
  const [query, setQuery] = useState('')
  const searchItems: Array<{ label: string; meta: string; view: PlatformView }> = [
    { label: tr('趋势跟随系统', 'Trend following system'), meta: tr('交易系统 · v1.4', 'System · v1.4'), view: 'systems' },
    { label: tr('趋势主账户', 'Primary trend account'), meta: tr('模拟账户 · 3 个持仓', 'Paper account · 3 positions'), view: 'accounts' },
    { label: tr('贵州茅台 600519', 'Kweichow Moutai 600519'), meta: tr('行情研究 · 已自选', 'Research · Watched'), view: 'market' },
  ]
  const visibleSearchItems = searchItems.filter(item => `${item.label}${item.meta}`.toLowerCase().includes(query.trim().toLowerCase()))
  const navigateFromPanel = (next: PlatformView) => { setPanel(null); setQuery(''); onNavigate(next) }
  return <header className="platform-header"><div className="header-inner">
    <button className="brand" onClick={() => onNavigate('overview')} aria-label={tr('返回 AI 工作台', 'Back to AI workspace')}><span className="brand-mark"><RiseMark /></span><span><strong>{tr('验法', 'Method')}</strong><small>{tr('交易系统经营平台', 'Trading System Platform')}</small></span></button>
    <nav className="main-nav" aria-label={tr('产品主导航', 'Primary navigation')}>{platformNav.map(item => <button key={item.id} className={`nav-item ${view === item.id ? 'active' : ''}`} onClick={() => onNavigate(item.id)}><item.icon />{language === 'zh' ? item.zh : item.en}</button>)}</nav>
    <div className="header-actions"><div className="language-switch" aria-label={tr('界面语言', 'Interface language')}><button className={language === 'zh' ? 'selected' : ''} onClick={() => onLanguage('zh')}>中</button><button className={language === 'en' ? 'selected' : ''} onClick={() => onLanguage('en')}>EN</button></div><button className="icon-button" aria-label={tr('搜索', 'Search')} aria-expanded={panel === 'search'} onClick={() => setPanel(current => current === 'search' ? null : 'search')}><SearchOutlined /></button><button className="icon-button notification-button" aria-label={tr('通知', 'Notifications')} aria-expanded={panel === 'notifications'} onClick={() => setPanel(current => current === 'notifications' ? null : 'notifications')}><BellOutlined /><i data-count={attention.length} className={attention.length ? 'has-items' : ''} /></button><span className="header-divider" /><span className="avatar">CA</span></div>
  </div>{panel && <div className="header-popover" role="dialog" aria-label={panel === 'search' ? tr('全局搜索', 'Global search') : tr('通知中心', 'Notifications')}>
    {panel === 'search' ? <><label className="header-search-field"><SearchOutlined /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder={tr('搜索系统、账户或标的', 'Search systems, accounts or instruments')} /></label><div className="header-result-list">{visibleSearchItems.map(item => <button key={item.label} onClick={() => navigateFromPanel(item.view)}><span><b>{item.label}</b><small>{item.meta}</small></span><ArrowRightOutlined /></button>)}{visibleSearchItems.length === 0 && <span className="header-empty">{tr('没有匹配结果', 'No matching results')}</span>}</div></> : <><div className="header-popover-title"><b>{tr('待处理', 'Needs attention')}</b><span>{attention.length}</span></div><div className="header-result-list">{attention.slice(0, 4).map(item => <button key={item.title} onClick={() => navigateFromPanel(item.view)}><span><b>{item.title}</b><small>{item.meta}</small></span><ArrowRightOutlined /></button>)}{attention.length === 0 && <span className="header-empty">{tr('当前没有待处理事项', 'Nothing needs attention')}</span>}</div><button className="header-all-activity" onClick={() => navigateFromPanel('activity')}>{tr('查看全部活动', 'View all activity')}<ArrowRightOutlined /></button></>}
  </div>}</header>
}

function StatusTag({ status }: { status: string }) {
  const tone = status === '已发布' || status === '成功' ? 'good' : status === '有修改' || status === '等待' ? 'waiting' : status === '已归档' ? 'paused' : 'draft'
  return <span className={`status-tag status-${tone}`}><span className="status-dot" />{status}</span>
}

function Directory({ systems, onEnter, onCreate }: { systems: TradingSystem[]; onEnter: (id: string) => void; onCreate: () => void }) {
  const [filter, setFilter] = useState<'全部' | '已发布' | '有修改' | '仅草稿' | '已归档'>('全部')
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const visible = systems.filter(system => (filter === '全部' || directoryStatus(system) === filter) && (!normalizedQuery || `${system.name}${system.code ?? ''}${system.summary}`.toLowerCase().includes(normalizedQuery)))
  return <main className="page-shell"><div className="page-intro"><div><div className="eyebrow">交易系统</div><h1>你的交易系统目录</h1><p>每套系统拥有独立的策略、运行、证据和版本履历。</p></div><button className="primary-button" onClick={onCreate}><PlusOutlined />新建交易系统</button></div><div className="directory-toolbar"><label className="search-box"><SearchOutlined /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索交易系统" aria-label="搜索交易系统" /></label><div className="filter-tabs">{(['全部', '已发布', '有修改', '仅草稿', '已归档'] as const).map(item => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}<span>{item === '全部' ? systems.length : systems.filter(system => directoryStatus(system) === item).length}</span></button>)}</div></div><section className="panel directory-panel"><div className="directory-head"><span>交易系统</span><span>定义状态</span><span>版本</span><span>最近活动</span><span /></div>{visible.map(system => { const Icon = system.icon; const status = directoryStatus(system); return <button key={system.id} className="system-row" onClick={() => onEnter(system.id)}><span className="system-icon" style={{ background: `${system.color}12`, color: system.color }}><Icon /></span><span className="system-main"><strong>{system.name}</strong><small>{system.summary}</small></span><span><StatusTag status={status} /></span><span className="system-version"><b>{system.version}</b><small>{system.releases.length ? '当前发布版' : '工作草稿'}</small></span><span className="system-validation"><b>{system.updated}</b><small>最近活动</small></span><span className="row-arrow"><ArrowRightOutlined /></span></button>})}{visible.length === 0 && <div className="empty-state">没有匹配的交易系统</div>}</section></main>
}

function SystemBar({ system, language, onBack, onAI, onRun, onEdit }: { system: TradingSystem; language: Language; onBack: () => void; onAI: () => void; onRun: () => void; onEdit: () => void }) {
  const Icon = system.icon
  const tr = (zh: string, en: string) => language === 'zh' ? zh : en
  return <section className="system-context-bar"><button className="system-back-button" onClick={onBack} aria-label={tr('返回交易系统目录', 'Back to systems')}><ArrowLeftOutlined /></button><span className="system-context-icon" style={{ background: `${system.color}12`, color: system.color }}><Icon /></span><div className="system-context-name"><h1>{system.name}{system.code && <i aria-hidden="true" className="system-code-chip" title={tr('系统短名 · 首次运行后冻结，用于运行编号', 'System code · frozen after first run, used in run IDs')}>{system.code}</i>}</h1><small>{tr('交易系统工作区', 'System workspace')}</small></div><button className="icon-button system-edit-button" onClick={onEdit} aria-label={tr('编辑系统信息', 'Edit system details')} title={tr('编辑系统信息', 'Edit system details')}><EditOutlined /></button><StatusTag status={directoryStatus(system)} /><span className="system-context-fact"><small>{tr('发布版', 'Release')}</small><b>{system.version}</b></span>{hasDraftChanges(system) && <span className="system-context-draft"><i />{tr('草稿有修改', 'Draft changed')}</span>}<span className="system-context-fact optional"><small>{tr('最近运行', 'Last run')}</small><b>{system.updated}</b></span><div className="system-context-actions"><button className="secondary-button compact" onClick={onAI}><MessageOutlined />{tr('AI 工作台', 'AI Workspace')}</button><button className="primary-button compact" onClick={onRun}><PlayCircleOutlined />{tr('试跑整套系统', 'Run entire system')}</button></div></section>
}

function Overview({ system, latestCompare, onTab }: { system: TradingSystem; latestCompare: CompareResult | null; onTab: (tab: SystemTab) => void }) {
  const changes = draftChangeCount(system)
  const ranStages = system.stages.filter(stage => stage.lastRunState !== '从未运行').length
  return <section className="workspace-content"><div className="content-heading"><div><div className="eyebrow">系统概览</div><h2>从策略草稿到可追溯运行</h2><p className="content-lead">知道策略现在是什么、刚刚怎么运行、哪里值得修改。</p></div><button className="secondary-button" onClick={() => onTab('strategy')}><CodeOutlined />进入策略开发</button></div><div className="loop-grid">{[['strategy', '开发', `${system.stages.length} 个阶段`, CodeOutlined], ['runs', '试跑', '冻结上下文检查判断', PlayCircleOutlined], ['decisions', '证据', '阶段运行独立留档', FileTextOutlined], ['versions', '发布', '整套系统形成版本', SafetyCertificateOutlined]].map(([tab, label, note, Icon], index) => <button key={String(tab)} className={`loop-card ${index === 0 ? 'active' : ''}`} onClick={() => onTab(tab as SystemTab)}><span className="loop-icon"><Icon /></span><span><b>{String(label)}</b><small>{String(note)}</small></span><ArrowRightOutlined /></button>)}</div>{system.stages.length === 0 ? <div className="panel overview-empty-guide"><div><h2>先创建第一个阶段</h2><p>阶段是你方法里可以独立运行、独立保存的一段工作，例如盘前环境扫描、候选信号确认或收盘复核。创建阶段后，再在策略开发里编写判断指令。</p></div><button className="primary-button" onClick={() => onTab('stages')}><PlusOutlined />去阶段编排创建阶段</button></div> : <div className="workspace-columns"><div className="panel readiness-panel"><div className="panel-heading"><div><h2>开发状态</h2><span>来自当前草稿、运行与对比的真实状态</span></div><span className="readiness-score">{changes}<small>项修改</small></span></div><div className="readiness-list"><div><span>未发布修改</span><b>{changes} 项</b><i><em style={{ width: `${Math.min(100, changes * 20)}%` }} /></i></div><div><span>阶段已运行</span><b>{ranStages} / {system.stages.length}</b><i><em style={{ width: `${system.stages.length ? (ranStages / system.stages.length) * 100 : 0}%` }} /></i></div><div><span>最近同条件对比</span><b>{latestCompare ? verdictText(latestCompare) : '尚未进行'}</b><i><em style={{ width: latestCompare ? '100%' : '0%' }} /></i></div></div></div><div className="panel discipline-panel"><div className="panel-heading"><div><h2>交易纪律</h2><span>AI 无法绕过的硬规则</span></div><SafetyCertificateOutlined /></div>{system.globalRules.map(rule => <div className="discipline-line" key={rule}><CheckCircleFilled />{rule}</div>)}</div></div>}</section>
}

function Strategy({ system, activeStageId, onStage, onSave, onRun, onAdd, onVersions }: { system: TradingSystem; activeStageId: string; onStage: (id: string) => void; onSave: (id: string, prompt: string) => void; onRun: (id: string) => void; onAdd: () => void; onVersions: () => void }) {
  const stage = system.stages.find(item => item.id === activeStageId) ?? system.stages[0]
  const [draft, setDraft] = useState(stage?.prompt ?? '')
  const [saved, setSaved] = useState(true)
  // 停靠 AI 栏应用提案后，阶段草稿会在不重新挂载的情况下更新；编辑器没有本地未保存修改时同步刷新。
  useEffect(() => {
    if (!stage || !saved) return
    setDraft(stage.prompt === '待在策略开发中定义' ? '' : stage.prompt)
  }, [stage?.id, stage?.prompt, saved])
  if (!stage) return <section className="workspace-content"><div className="stage-empty"><CodeOutlined /><strong>还没有阶段</strong><p>先创建一个阶段，再开始编写策略。</p><button className="primary-button" onClick={onAdd}><PlusOutlined />添加第一个阶段</button></div></section>
  const select = (id: string) => {
    const next = system.stages.find(item => item.id === id)
    if (!next) return
    if (!saved && !window.confirm('当前阶段有未保存修改，仍要切换阶段吗？')) return
    onStage(id)
    setDraft(next.prompt === '待在策略开发中定义' ? '' : next.prompt)
    setSaved(true)
  }
  return <section className="workspace-content strategy-content"><div className="content-heading"><div><div className="eyebrow">策略开发</div><h2>把判断过程写成可执行策略</h2><p className="content-lead">可以直接编辑，也可以让 AI 带着当前阶段、纪律规则和最近运行生成可审核的修改提案。</p></div><div className="heading-actions"><span className="version-state"><span className="status-dot" />{saved ? '当前内容已保存' : '有未保存修改'}</span><button className="secondary-button" onClick={() => onRun(stage.id)}><PlayCircleOutlined />试跑当前阶段</button><button className="primary-button" disabled={saved} onClick={() => { onSave(stage.id, draft.trim() || '待在策略开发中定义'); setSaved(true) }}><SaveOutlined />保存草稿</button></div></div><div className="draft-version-banner"><div><span>当前发布版</span><strong>{system.version}</strong></div><ArrowRightOutlined /><div><span>工作草稿</span><strong>包含 {draftChangeCount(system)} 项未发布修改</strong></div><button className="secondary-button" onClick={onVersions}>检查并发布下一版</button></div><div className="studio-layout"><aside className="studio-stage-list"><div className="studio-list-head"><span>阶段指令</span><small>{system.stages.length} 个阶段 · 同属系统草稿</small></div>{system.stages.map((item, index) => <button key={item.id} className={`studio-stage-item ${item.id === stage.id ? 'selected' : ''}`} onClick={() => select(item.id)}><span className="stage-number">{String(index + 1).padStart(2, '0')}</span><span><b>{item.name}</b><small>{item.editStatus} · 最近运行 {item.lastRunState}</small></span>{item.id === stage.id && <ArrowRightOutlined />}</button>)}<button className="studio-add-stage" onClick={onAdd}><PlusOutlined />添加阶段</button></aside><div className="prompt-editor-panel"><div className="editor-toolbar"><div><b>{stage.name}</b><span>策略指令 · {stage.editStatus}</span></div><span className="editor-runtime"><CloudServerOutlined />运行时动态取数</span></div><div className="editor-hint"><InfoCircleOutlined /><span>描述判断过程即可；AI 会按上下文动态调用平台工具。需要修改建议时，打开右上角的“AI 工作台”。</span></div><textarea className="main-prompt-editor" value={draft} onChange={event => { setDraft(event.target.value); setSaved(false) }} /><div className="editor-footer"><div className="editor-chips"><span>运行上下文自动注入</span><span>平台工具可用</span><span>输出：{stage.outputs.map(output => output.label).join('、')}</span></div><span>{draft.length} 字</span></div><div className="editor-example"><span className="example-label">策略结构</span><p><b>观察：</b>先查询基础事实。<br /><b>分支：</b>满足阈值后扩大查询。<br /><b>证据：</b>结论附带来源和时点。<br /><b>结束：</b>条件不满足时输出无信号。</p></div></div></div></section>
}

function TriggerLine({ stage, stages }: { stage: Stage; stages: Stage[] }) {
  if (!stage.autoEnabled || stage.triggers.length === 0) return <span className="stage-trigger muted-text"><PoweroffOutlined />自动运行未开启 · 可随时运行</span>
  return <span className="stage-trigger"><ClockCircleOutlined />自动运行 · {stage.triggers.map(trigger => trigger.kind === 'time' ? `${trigger.time} ${trigger.repeat}` : trigger.kind === 'event' ? `事件：${stages.find(item => item.id === trigger.sourceStageId)?.name ?? '已删除阶段'}完成` : `条件：${trigger.expression}`).join(' / ')}</span>
}

function Stages({ system, onAdd, onRun, onConfigure, onMove }: { system: TradingSystem; onAdd: () => void; onRun: (id: string) => void; onConfigure: (id: string) => void; onMove: (id: string, direction: -1 | 1) => void }) {
  const chainSummary = system.stages.length === 0 ? '尚未建立运行链路' : system.stages.length === 1 ? system.stages[0].name : `${system.stages[0].name} → ${system.stages.at(-1)?.name}`
  return <section className="workspace-content stages-page"><div className="section-title-row stages-heading"><div><div className="eyebrow">阶段编排</div><h2>把判断过程排成一条可验证链路</h2><p>v0.1 使用可排序的线性链路；输入契约负责承接上游结果，自动触发只回答何时开始。</p></div><button className="primary-button" onClick={onAdd}><PlusOutlined />新建阶段</button></div><div className="orchestration-summary"><div><span>当前链路</span><b>{system.stages.length} 个阶段</b><small>{chainSummary}</small></div><div><span>自动触发</span><b>{system.stages.filter(stage => stage.autoEnabled).length} / {system.stages.length}</b><small>发布后按规则运行</small></div><div><span>输入引用</span><b>{system.stages.reduce((sum, stage) => sum + stage.inputs.length, 0)} 条</b><small>全部使用稳定输出身份</small></div><div><span>草稿状态</span><b>{draftChangeCount(system)} 项修改</b><small>发布前仍可调整</small></div></div>{Boolean(system.removedStageCount) && <div className="orchestration-draft-note"><DeleteOutlined /><span>工作草稿已移除 {system.removedStageCount} 个阶段；当前发布版本、历史运行与运行产物仍然保留。</span></div>}<div className="orchestration-board" aria-label="阶段编排流程">{system.stages.map((stage, index) => { const Icon = stage.icon; const inputLabels = stage.inputs.map(input => { const source = system.stages.find(item => item.id === input.sourceStageId); const output = source?.outputs.find(item => item.id === input.sourceOutputId); return source && output ? `${source.name} / ${output.label}${input.required ? '（必需）' : ''}` : '引用已失效' }); const previous = system.stages[index - 1]; const next = system.stages[index + 1]; const blockUp = !previous || stage.inputs.some(input => input.sourceStageId === previous.id); const blockDown = !next || next.inputs.some(input => input.sourceStageId === stage.id); return <div className="orchestration-node-wrap" key={stage.id}><article className={`orchestration-node tone-${index % 3}`}><div className="orchestration-node-head"><span className="orchestration-index">{String(index + 1).padStart(2, '0')}</span><span className="orchestration-kind" style={{ color: stage.color }}><Icon />阶段定义</span><StatusTag status={stage.editStatus ?? '尚未定义'} /></div><div className="orchestration-order-actions"><button disabled={blockUp} onClick={() => onMove(stage.id, -1)} aria-label={`上移${stage.name}`} title={blockUp && previous ? '该阶段依赖上一阶段，不能上移' : '上移阶段'}><ArrowUpOutlined /></button><button disabled={blockDown} onClick={() => onMove(stage.id, 1)} aria-label={`下移${stage.name}`} title={blockDown && next ? '下一阶段依赖当前阶段，不能下移' : '下移阶段'}><ArrowDownOutlined /></button></div><h3>{stage.name}</h3><p>{stage.description}</p><div className="orchestration-trigger"><TriggerLine stage={stage} stages={system.stages} /></div><div className="orchestration-inputs"><span>输入契约</span><b>{inputLabels.length ? inputLabels.join('、') : '无上游输入'}</b></div><div className="orchestration-facts"><div><span>输出</span><b>{stage.outputs.map(output => `${output.label} · ${output.key}`).join('、')}</b></div><div><span>运行前补充</span><b>{stage.runtimeParameters?.length ? `${stage.runtimeParameters.length} 项` : '不需要'}</b></div><div><span>最近运行</span><b>{stage.lastRunState} · {stage.lastRun}</b></div></div><div className="orchestration-actions"><button className="text-button" onClick={() => onConfigure(stage.id)}><EditOutlined />编辑阶段</button><button className="primary-button compact" onClick={() => onRun(stage.id)}><PlayCircleOutlined />运行此阶段</button></div></article>{index < system.stages.length - 1 && <div className="orchestration-connector" aria-hidden="true"><ArrowRightOutlined /><span>顺序传递</span></div>}</div>})}<button className="orchestration-add" onClick={onAdd}><PlusOutlined /><b>添加下一个阶段</b><small>接入新的判断步骤</small></button></div></section>
}

function Versions({ system, accounts, latestCompare, onPublish, onAccounts: navigateToAccounts, onCreatePlan }: { system: TradingSystem; accounts: Account[]; latestCompare: CompareResult | null; onPublish: (version: string) => void; onAccounts: (accountId?: string) => void; onCreatePlan: (plan: AccountRunPlan) => void }) {
  const hasDraft = hasDraftChanges(system)
  const match = system.version.match(/^v(\d+)\.(\d+)$/)
  const next = match ? `v${match[1]}.${Number(match[2]) + 1}` : 'v0.1'
  const [showReview, setShowReview] = useState(false)
  const [selectedRelease, setSelectedRelease] = useState<ReleaseSnapshot | null>(null)
  const [showPlan, setShowPlan] = useState(false)
  const [planAccount, setPlanAccount] = useState(accounts[0]?.id ?? '')
  const [planPermission, setPlanPermission] = useState('提交订单建议')
  const [riskPolicy, setRiskPolicy] = useState('账户默认风控')
  const [planCreated, setPlanCreated] = useState(false)
  const undefinedStages = system.stages.filter(stage => stage.prompt === '待在策略开发中定义' || !stage.outputs.length)
  const canPublish = hasDraft && system.stages.length > 0 && undefinedStages.length === 0
  const currentRelease = system.releases[0]
  const planAccountName = accounts.find(account => account.id === planAccount)?.name ?? '未选择账户'
  const onAccounts = () => {
    setPlanCreated(false)
    setShowPlan(true)
  }

  if (showPlan && currentRelease) return <section className="workspace-content"><div className="content-heading"><div><div className="eyebrow">运行计划</div><h2>让发布版本在指定账户中运行</h2><p className="content-lead">运行计划只引用不可变发布版本，并单独约束账户权限、触发方式和账户级风控。</p></div><button className="secondary-button" onClick={() => setShowPlan(false)}><ArrowLeftOutlined />返回发布版本</button></div><div className="deployment-section"><div className="deployment-heading"><div><span className="eyebrow">绑定关系</span><h2>{system.name} · {currentRelease.version}</h2><p>系统草稿后续变化不会影响这条计划；升级版本时需要显式切换。</p></div>{planCreated && <span className="plan-created" role="status"><CheckCircleFilled />运行计划已创建</span>}</div><div className="deployment-builder"><div><span>发布版本</span><strong>{currentRelease.version}</strong><small>{currentRelease.stages.length} 阶段 · 不可变</small></div><label>目标账户<select aria-label="目标账户" value={planAccount} disabled={planCreated} onChange={event => setPlanAccount(event.target.value)}>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><label>账户权限<select aria-label="账户权限" value={planPermission} disabled={planCreated} onChange={event => setPlanPermission(event.target.value)}><option>只读观察</option><option>提交订单建议</option></select></label><label>账户级风控<select aria-label="账户级风控" value={riskPolicy} disabled={planCreated} onChange={event => setRiskPolicy(event.target.value)}><option>账户默认风控</option><option>严格回撤保护</option></select></label><button className="primary-button" disabled={planCreated || !planAccount} onClick={() => { const planId = `plan-${system.id}-${currentRelease.id}-${planAccount}-${Date.now()}`; const plan: AccountRunPlan = { id: planId, accountId: planAccount, systemId: system.id, releaseId: currentRelease.id, system: system.name, version: currentRelease.version, lastRun: '尚未运行', nextRun: '等待下一次触发', permission: planPermission as AccountRunPlan['permission'], riskPolicy, effect: '尚未产生账户影响', status: 'running', revisions: [{ id: `${planId}-r1`, number: 1, at: '刚刚', action: '创建计划', summary: `绑定${planAccountName}并开始运行`, changes: [{ label: '发布版本', from: '未绑定', to: currentRelease.version }, { label: '账户权限', from: '未设置', to: planPermission }, { label: '账户级风控', from: '未设置', to: riskPolicy }] }] }; onCreatePlan(plan); setPlanCreated(true) }}><SafetyCertificateOutlined />确认创建</button></div><div className="deployment-boundary"><div><CheckCircleFilled /><span><b>系统权限边界</b><small>{planPermission === '只读观察' ? '只读取账户快照，不产生订单建议。' : '可以产生订单建议，但不能绕过用户确认和账户级风控。'}</small></span></div><div><CheckCircleFilled /><span><b>账户写入边界</b><small>只有成交会写入账本与持仓；计划本身不直接改动账户。</small></span></div><div><CheckCircleFilled /><span><b>版本升级边界</b><small>新版本发布后不会自动替换当前绑定版本。</small></span></div></div>{planCreated && <div className="deployment-receipt"><span><CheckCircleFilled /></span><div><b>{system.name} {currentRelease.version} 已绑定到{planAccountName}</b><p>{planPermission} · {riskPolicy} · 等待下一次自动触发</p></div><button className="secondary-button" onClick={() => navigateToAccounts(planAccount)}>前往账户查看</button></div>}</div></section>
  return <section className="workspace-content"><div className="content-heading"><div><div className="eyebrow">发布版本</div><h2>发布的是整套系统快照</h2><p className="content-lead">阶段顺序、策略、输入输出、触发规则和纪律一次冻结，发布后不可修改。</p></div><button className="primary-button" disabled={!canPublish} onClick={() => setShowReview(true)}><SafetyCertificateOutlined />检查并发布 {next}</button></div>{latestCompare && <div className="validation-banner"><span className="validation-score">✓</span><div><strong>最近同条件对比 · {latestCompare.other.strategy}</strong><p>{latestCompare.note}</p></div><span className="validation-date">{latestCompare.id}</span></div>}{!canPublish && hasDraft && <div className="publish-blocker"><ExclamationCircleOutlined /><span><b>发布前检查未通过</b><small>{system.stages.length === 0 ? '至少建立一个阶段' : `${undefinedStages.map(stage => stage.name).join('、')} 尚未完成策略或输出定义`}</small></span></div>}<div className="version-list">{system.releases.map((release, index) => <div className={`version-row ${index === 0 ? 'current' : ''}`} key={release.id}><span className="version-number">{release.version}</span><span><b>{index === 0 ? '当前发布版' : '历史发布版'}</b><small>{release.stages.length} 个阶段 · {release.rules.length} 条纪律 · 不可变快照</small></span><span>{release.createdAt}</span>{index === 0 ? <button className="text-button" onClick={onAccounts}>创建运行计划</button> : <button className="text-button" onClick={() => setSelectedRelease(release)}>查看详情</button>}</div>)}{system.releases.length === 0 && <div className="version-empty"><SafetyCertificateOutlined /><span><b>还没有发布版本</b><small>完成至少一个阶段后，首个发布版将是 v0.1。</small></span></div>}</div>{showReview && <div className="modal-backdrop" onMouseDown={() => setShowReview(false)}><div className="modal publish-review-modal" role="dialog" aria-modal="true" aria-labelledby="publish-review-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={() => setShowReview(false)} aria-label="关闭发布审查">×</button><div className="eyebrow">发布审查</div><h2 id="publish-review-title">确认整套系统快照 · {next}</h2><p>确认后会创建新的不可变发布版本；当前工作草稿继续基于这个版本演进。</p><div className="publish-review-summary"><div><span>基线</span><b>{system.releases[0]?.version ?? '首次发布'}</b></div><ArrowRightOutlined /><div><span>新版本</span><b>{next}</b></div><div><span>冻结内容</span><b>{system.stages.length} 阶段 · {system.globalRules.length} 纪律</b></div></div><div className="publish-change-list"><div><CheckCircleFilled /><span><b>系统身份</b><small>{system.identityDraft ? '名称、简介或图标有修改' : '与基线一致'}</small></span></div><div><CheckCircleFilled /><span><b>阶段结构</b><small>{system.structureDraft || system.removedStageCount ? `顺序或成员已调整${system.removedStageCount ? `，移除 ${system.removedStageCount} 个阶段` : ''}` : '与基线一致'}</small></span></div>{system.stages.map((stage, index) => <div key={stage.id}><CheckCircleFilled /><span><b>{String(index + 1).padStart(2, '0')} · {stage.name}</b><small>{stage.editStatus} · {stage.inputs.length} 项输入 · {stage.outputs.length} 项输出 · {stage.triggers.length} 条触发</small></span></div>)}</div><div className="publish-review-note"><SafetyCertificateOutlined /><span>发布只创建快照，不启动运行计划，也不会写入任何账户。</span></div><div className="modal-actions"><button className="secondary-button" onClick={() => setShowReview(false)}>返回检查</button><button className="primary-button" onClick={() => { onPublish(next); setShowReview(false) }}><SafetyCertificateOutlined />确认发布 {next}</button></div></div></div>}{selectedRelease && <div className="modal-backdrop" onMouseDown={() => setSelectedRelease(null)}><div className="modal release-detail-modal" role="dialog" aria-modal="true" aria-labelledby="release-detail-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={() => setSelectedRelease(null)} aria-label="关闭版本详情">×</button><div className="eyebrow">不可变快照</div><h2 id="release-detail-title">{selectedRelease.version} · {selectedRelease.systemName}</h2><p>{selectedRelease.createdAt} 发布，历史运行始终引用这个快照。</p><div className="release-stage-list">{selectedRelease.stages.map((stage, index) => <div key={stage.id}><span>{String(index + 1).padStart(2, '0')}</span><div><b>{stage.name}</b><small>{stage.inputs.length} 项输入 · {stage.outputs.length} 项输出 · {stage.triggers.length} 条触发</small></div></div>)}</div><div className="modal-actions"><button className="primary-button" onClick={() => setSelectedRelease(null)}>完成</button></div></div></div>}</section>
}

function AddStageModal({ existingStages, onClose, onCreate }: { existingStages: Stage[]; onClose: () => void; onCreate: (stage: Stage) => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const codeValue = code.trim().toUpperCase()
  const codeValid = /^[A-Z][A-Z0-9]{1,5}$/.test(codeValue)
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState<ObjectIcon>(() => stageIcons.scan)
  const [auto, setAuto] = useState(false)
  const [triggers, setTriggers] = useState<StageTrigger[]>([])
  const [outputs, setOutputs] = useState<StageOutput[]>([makeOutput(`stage-${Date.now()}`, 'result', '阶段结论', '结构化结果')])
  const [inputs, setInputs] = useState<StageInput[]>([])
  const [needsInput, setNeedsInput] = useState(false)
  const [question, setQuestion] = useState('')
  const [hint, setHint] = useState('')
  const [required, setRequired] = useState(false)
  const upstreamOutputs = existingStages.flatMap(stage => stage.outputs.map(output => ({ stage, output })))
  const outputKeys = outputs.map(output => output.key.trim())
  const outputsValid = outputs.length > 0 && outputs.every(output => output.label.trim() && /^[a-z][a-z0-9_]{1,31}$/.test(output.key)) && new Set(outputKeys).size === outputKeys.length
  const canCreate = Boolean(codeValid && !existingStages.some(stage => stage.code === codeValue) && name.trim() && description.trim() && outputsValid && (!auto || (triggers.length && triggers.every(isTriggerComplete))) && (!needsInput || question.trim()))
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal stage-editor-modal stage-create-modal" role="dialog" aria-modal="true" aria-labelledby="add-stage-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">阶段编排</div><h2 id="add-stage-title">建立一个阶段</h2><p>先定义阶段身份和运行契约，再到策略开发中编写指令。</p><div className="stage-editor-identity"><label>阶段名称<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="例如：盘中风险检查" /></label><label className={code.trim() && (!codeValid || existingStages.some(stage => stage.code === codeValue)) ? 'code-field invalid' : 'code-field'}>阶段短名<input value={codeValue} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="SIG" aria-label="阶段英文短名" list="stage-code-options" /><small>{existingStages.some(stage => stage.code === codeValue) ? '短名已被当前系统使用或退役' : code.trim() && !codeValid ? '2–6 位大写字母开头，可含数字' : '进入运行编号 · 首跑前可改'}</small></label><label className="span-2">阶段说明<textarea value={description} onChange={event => setDescription(event.target.value)} placeholder="这个阶段负责判断什么？" /></label></div><datalist id="stage-code-options"><option value="SCN" /><option value="SIG" /><option value="RVW" /><option value="RSK" /></datalist><ObjectIconPicker label="阶段图标" value={icon} onChange={next => setIcon(() => next)} /><div className="form-section"><div className="form-label-row"><span className="form-label">自动运行</span><label className="switch-label"><input type="checkbox" aria-label="开启自动运行" checked={auto} onChange={event => { const enabled = event.target.checked; setAuto(enabled); if (enabled && triggers.length === 0) setTriggers([createTrigger('time', existingStages)]) }} /><span className="switch" /><b>{auto ? '已开启' : '未开启'}</b></label></div><p className="form-helper">触发规则只决定发布后的自动开始时机，不代表上游输入依赖。</p>{auto && <TriggerRulesEditor triggers={triggers} stageOptions={existingStages} onChange={setTriggers} />}</div><InputContractsEditor inputs={inputs} upstreamOutputs={upstreamOutputs} onChange={setInputs} /><div className="form-section"><div className="form-label-row"><span className="form-label">输出契约</span><button className="text-button" onClick={() => setOutputs(current => [...current, makeOutput(`stage-${Date.now()}`, `result_${current.length + 1}`, '', '结构化结果')])}><PlusOutlined />添加输出</button></div><p className="form-helper">稳定短键供下游引用；展示名可以继续修改。</p><div className="stage-output-list">{outputs.map((output, index) => <div className="output-row output-contract-row" key={output.id}><input aria-label={`输出名称 ${index + 1}`} value={output.label} placeholder="展示名" onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} /><input aria-label={`输出短键 ${index + 1}`} value={output.key} placeholder="result_key" onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, key: event.target.value.toLowerCase() } : item))} /><select aria-label={`输出类型 ${index + 1}`} value={output.type} onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, type: event.target.value as StageOutput['type'], schemaVersion: event.target.value === '结构化结果' || event.target.value === '交易指令' ? item.schemaVersion ?? 'v1' : undefined } : item))}>{outputTypes.map(type => <option key={type}>{type}</option>)}</select><button className="remove-output" aria-label={`删除输出 ${index + 1}`} title="删除输出" onClick={() => setOutputs(current => current.filter((_, itemIndex) => itemIndex !== index))}><DeleteOutlined /></button></div>)}</div>{!outputsValid && <span className="form-error" role="alert">至少一个输出；短键需唯一并使用小写字母、数字或下划线</span>}</div><div className="form-section"><div className="form-label-row"><span className="form-label">运行前补充</span><label className="switch-label"><input type="checkbox" aria-label="开启运行前补充" checked={needsInput} onChange={event => setNeedsInput(event.target.checked)} /><span className="switch" /><b>{needsInput ? '需要填写' : '不需要'}</b></label></div><p className="form-helper">默认不填写。只有这个阶段每次运行可能缺少关键信息时才开启。</p>{needsInput && <div className="runtime-input-authoring"><label>向运行者提问<input value={question} onChange={event => setQuestion(event.target.value)} /></label><label>填写提示<input value={hint} onChange={event => setHint(event.target.value)} /></label><label className="runtime-required-check"><input type="checkbox" checked={required} onChange={event => setRequired(event.target.checked)} />运行前必须回答</label></div>}</div><div className="stage-editor-actions stage-create-actions"><span className="stage-create-note"><InfoCircleOutlined />建立后可在“策略开发”编写判断指令</span><div><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!canCreate} onClick={() => { const id = `stage-${Date.now()}`; onCreate({ id, code: codeValue, codeLocked: false, name: name.trim(), description: description.trim(), prompt: '待在策略开发中定义', editStatus: '尚未定义', autoEnabled: auto, triggers: auto ? triggers : [], inputs, outputs: outputs.map(output => ({ ...output, id: `${id}-output-${output.key}`, label: output.label.trim(), key: output.key.trim() })), runtimeParameters: needsInput ? [{ id: 'operator_input', label: question.trim(), type: 'text', required, placeholder: hint.trim() || '请补充本次信息' }] : [], color: '#2457d6', icon, lastRun: '尚未运行', lastRunState: '从未运行' }) }}><PlusOutlined />建立阶段</button></div></div></div></div>
}

const outputTypes: StageOutput['type'][] = ['结构化结果', '文件', '交易指令', '阶段结果']

function createTrigger(kind: TriggerKind = 'time', stageOptions: Stage[] = []): StageTrigger {
  const id = `trigger-${Date.now()}-${Math.random().toString(16).slice(2)}`
  if (kind === 'event') return { id, kind, sourceStageId: stageOptions.at(-1)?.id ?? '', eventType: 'stage_completed' }
  if (kind === 'condition') return { id, kind, expression: '满足策略条件时' }
  return { id, kind, time: '09:30', repeat: '每个交易日' }
}

function isTriggerComplete(trigger: StageTrigger) {
  return trigger.kind === 'time' ? Boolean(trigger.time && trigger.repeat) : trigger.kind === 'event' ? Boolean(trigger.sourceStageId) : Boolean(trigger.expression.trim())
}

function TriggerRulesEditor({ triggers, stageOptions, onChange }: { triggers: StageTrigger[]; stageOptions: Stage[]; onChange: (triggers: StageTrigger[]) => void }) {
  const update = (index: number, next: StageTrigger) => onChange(triggers.map((trigger, itemIndex) => itemIndex === index ? next : trigger))
  return <div className="stage-rule-list">{triggers.map((trigger, index) => <div className="stage-rule-row" key={trigger.id}><select aria-label={`触发类型 ${index + 1}`} value={trigger.kind} onChange={event => update(index, { ...createTrigger(event.target.value as TriggerKind, stageOptions), id: trigger.id })}><option value="time">定时</option><option value="event">阶段完成事件</option><option value="condition">受控条件</option></select>{trigger.kind === 'time' ? <><input aria-label={`触发时间 ${index + 1}`} type="time" value={trigger.time} onChange={event => update(index, { ...trigger, time: event.target.value })} /><select aria-label={`重复规则 ${index + 1}`} value={trigger.repeat} onChange={event => update(index, { ...trigger, repeat: event.target.value })}><option>每个交易日</option><option>每周一</option><option>自定义日历</option></select></> : trigger.kind === 'event' ? <select className="stage-rule-value" aria-label={`来源阶段 ${index + 1}`} value={trigger.sourceStageId} onChange={event => update(index, { ...trigger, sourceStageId: event.target.value })}><option value="">选择来源阶段</option>{stageOptions.map(stage => <option key={stage.id} value={stage.id}>{stage.name}完成</option>)}</select> : <input className="stage-rule-value" aria-label={`条件内容 ${index + 1}`} value={trigger.expression} onChange={event => update(index, { ...trigger, expression: event.target.value })} />}<button className="remove-output" aria-label={`删除触发规则 ${index + 1}`} title="删除触发规则" onClick={() => onChange(triggers.filter((_, itemIndex) => itemIndex !== index))}><DeleteOutlined /></button></div>)}<button className="inline-add-button" onClick={() => onChange([...triggers, createTrigger('time', stageOptions)])}><PlusOutlined />添加触发规则</button>{triggers.length === 0 && <span className="form-error">自动运行至少需要一条触发规则</span>}</div>
}

function InputContractsEditor({ inputs, upstreamOutputs, onChange }: { inputs: StageInput[]; upstreamOutputs: Array<{ stage: Stage; output: StageOutput }>; onChange: (inputs: StageInput[]) => void }) {
  const toggle = (stage: Stage, output: StageOutput) => {
    const existing = inputs.find(input => input.sourceOutputId === output.id)
    onChange(existing ? inputs.filter(input => input.id !== existing.id) : [...inputs, { id: `input-${Date.now()}-${output.id}`, sourceStageId: stage.id, sourceOutputId: output.id, required: true }])
  }
  return <div className="form-section input-contract-section"><div className="form-label-row"><span className="form-label">上游输入契约</span><span>{inputs.length} 项</span></div><p className="form-helper">只引用排在当前阶段之前的稳定输出；这与自动触发相互独立。</p>{upstreamOutputs.length ? <div className="input-contract-options">{upstreamOutputs.map(({ stage, output }) => { const selected = inputs.find(input => input.sourceOutputId === output.id); return <div key={output.id} className={selected ? 'selected' : ''}><label><input type="checkbox" checked={Boolean(selected)} onChange={() => toggle(stage, output)} /><span><b>{stage.name} / {output.label}</b><small>{output.key} · {output.type}</small></span></label>{selected && <label className="input-required-toggle"><input type="checkbox" checked={selected.required} onChange={event => onChange(inputs.map(input => input.id === selected.id ? { ...input, required: event.target.checked } : input))} />必需</label>}</div>})}</div> : <div className="input-contract-empty">这是首个阶段，没有可引用的上游输出。</div>}</div>
}

function EditStageModal({ stage, siblingStages, onClose, onSave, onDelete }: { stage: Stage; siblingStages: Stage[]; onClose: () => void; onSave: (stage: Stage) => void; onDelete: () => void }) {
  const firstParameter = stage.runtimeParameters?.[0]
  const stageIndex = siblingStages.findIndex(item => item.id === stage.id)
  const upstreamStages = siblingStages.slice(0, Math.max(0, stageIndex))
  const upstreamOutputs = upstreamStages.flatMap(item => item.outputs.map(output => ({ stage: item, output })))
  const [name, setName] = useState(stage.name)
  const [code, setCode] = useState(stage.code ?? '')
  const [description, setDescription] = useState(stage.description)
  const [icon, setIcon] = useState<ObjectIcon>(() => stage.icon)
  const [auto, setAuto] = useState(stage.autoEnabled)
  const [triggers, setTriggers] = useState(stage.triggers)
  const [inputs, setInputs] = useState(stage.inputs)
  const [outputs, setOutputs] = useState(stage.outputs)
  const [needsInput, setNeedsInput] = useState(Boolean(firstParameter))
  const [question, setQuestion] = useState(firstParameter?.label ?? '')
  const [hint, setHint] = useState(firstParameter?.placeholder ?? '')
  const [required, setRequired] = useState(firstParameter?.required ?? false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const codeValue = code.trim().toUpperCase()
  const codeValid = /^[A-Z][A-Z0-9]{1,5}$/.test(codeValue) && !siblingStages.some(item => item.id !== stage.id && item.code === codeValue)
  const outputKeys = outputs.map(output => output.key.trim())
  const outputsValid = outputs.length > 0 && outputs.every(output => output.label.trim() && /^[a-z][a-z0-9_]{1,31}$/.test(output.key)) && new Set(outputKeys).size === outputKeys.length
  const referencedOutputIds = new Set(siblingStages.flatMap(item => item.inputs.filter(input => input.sourceStageId === stage.id).map(input => input.sourceOutputId)))
  const removedReferencedOutput = stage.outputs.some(output => referencedOutputIds.has(output.id) && !outputs.some(item => item.id === output.id))
  const dependentStages = siblingStages.filter(item => item.id !== stage.id && (item.inputs.some(input => input.sourceStageId === stage.id) || item.triggers.some(trigger => trigger.kind === 'event' && trigger.sourceStageId === stage.id)))
  const canSave = Boolean(codeValid && name.trim() && description.trim() && outputsValid && !removedReferencedOutput && (!auto || (triggers.length && triggers.every(isTriggerComplete))) && (!needsInput || question.trim()))

  if (confirmDelete) return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal stage-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-stage-title" onMouseDown={event => event.stopPropagation()}><div className="delete-dialog-icon"><ExclamationCircleOutlined /></div><h2 id="delete-stage-title">从工作草稿中删除“{stage.name}”？</h2><p>这个阶段会从当前编排中移除。当前发布版本、已有阶段运行和运行产物不会被删除。</p>{dependentStages.length > 0 && <div className="dependency-warning"><ExclamationCircleOutlined /><span><b>还会清理 {dependentStages.length} 个下游引用</b>{dependentStages.map(item => item.name).join('、')} 中引用该阶段的输入契约或事件触发会一并移除。</span></div>}<div className="delete-scope"><b>会删除</b><span>工作草稿中的阶段定义及其未发布配置</span><b>会保留</b><span>发布版本、历史运行、证据与账户事实</span></div><div className="modal-actions"><button className="secondary-button" onClick={() => setConfirmDelete(false)}>返回编辑</button><button className="danger-button" onClick={onDelete}><DeleteOutlined />确认删除阶段</button></div></div></div>

  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal stage-editor-modal" role="dialog" aria-modal="true" aria-labelledby="edit-stage-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">阶段编排</div><h2 id="edit-stage-title">编辑阶段</h2><p>阶段身份、输入契约、触发器和输出分别保存；判断逻辑仍在“策略开发”中编辑。</p><div className="stage-editor-identity"><label>阶段名称<input autoFocus value={name} onChange={event => setName(event.target.value)} /></label><label className={`code-field ${stage.codeLocked ? 'readonly' : ''} ${!codeValid ? 'invalid' : ''}`}>阶段短名<input value={codeValue} readOnly={stage.codeLocked} disabled={stage.codeLocked} onChange={event => setCode(event.target.value.toUpperCase())} aria-label="阶段英文短名" /><small>{stage.codeLocked ? '已产生运行 · 永久冻结' : codeValid ? '首跑前可以修改' : '短名格式错误或已被占用'}</small></label><label className="span-2">阶段说明<textarea value={description} onChange={event => setDescription(event.target.value)} /></label></div><ObjectIconPicker label="阶段图标" value={icon} onChange={next => setIcon(() => next)} /><div className="form-section"><div className="form-label-row"><span className="form-label">自动运行</span><label className="switch-label"><input type="checkbox" checked={auto} onChange={event => { const enabled = event.target.checked; setAuto(enabled); if (enabled && triggers.length === 0) setTriggers([createTrigger('time', upstreamStages)]) }} /><span className="switch" /><b>{auto ? '已开启' : '未开启'}</b></label></div><p className="form-helper">规则只在发布版本的运行计划中生效；直接运行阶段不受影响。</p>{auto && <TriggerRulesEditor triggers={triggers} stageOptions={upstreamStages} onChange={setTriggers} />}</div><InputContractsEditor inputs={inputs} upstreamOutputs={upstreamOutputs} onChange={setInputs} /><div className="form-section"><div className="form-label-row"><span className="form-label">输出契约</span><button className="text-button" onClick={() => setOutputs(current => [...current, { ...makeOutput(stage.id, `result_${current.length + 1}`, '', '结构化结果'), id: `new-output-${Date.now()}` }])}><PlusOutlined />添加输出</button></div><p className="form-helper">已保存输出的短键保持不变；下游通过内部身份引用，不依赖展示名。</p><div className="stage-output-list">{outputs.map((output, index) => { const isNew = output.id.startsWith('new-output-'); return <div className="output-row output-contract-row" key={output.id}><input aria-label={`输出名称 ${index + 1}`} value={output.label} onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} /><input aria-label={`输出短键 ${index + 1}`} value={output.key} readOnly={!isNew} className={!isNew ? 'readonly-contract-key' : ''} onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, key: event.target.value.toLowerCase() } : item))} /><select aria-label={`输出类型 ${index + 1}`} value={output.type} onChange={event => setOutputs(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, type: event.target.value as StageOutput['type'], schemaVersion: event.target.value === '结构化结果' || event.target.value === '交易指令' ? item.schemaVersion ?? 'v1' : undefined } : item))}>{outputTypes.map(type => <option key={type}>{type}</option>)}</select><button className="remove-output" aria-label={`删除输出 ${index + 1}`} title="删除输出" onClick={() => setOutputs(current => current.filter((_, itemIndex) => itemIndex !== index))}><DeleteOutlined /></button></div>})}</div>{!outputsValid && <span className="form-error">至少一个输出；短键需唯一并使用小写字母、数字或下划线</span>}{removedReferencedOutput && <span className="form-error">不能删除仍被下游输入契约引用的输出</span>}</div><div className="form-section"><div className="form-label-row"><span className="form-label">运行前补充</span><label className="switch-label"><input type="checkbox" checked={needsInput} onChange={event => setNeedsInput(event.target.checked)} /><span className="switch" /><b>{needsInput ? '需要填写' : '不需要'}</b></label></div>{needsInput && <div className="runtime-input-authoring"><label>向运行者提问<input value={question} onChange={event => setQuestion(event.target.value)} /></label><label>填写提示<input value={hint} onChange={event => setHint(event.target.value)} /></label><label className="runtime-required-check"><input type="checkbox" checked={required} onChange={event => setRequired(event.target.checked)} />运行前必须回答</label></div>}</div><div className="stage-editor-actions"><button className="danger-text-button" onClick={() => setConfirmDelete(true)}><DeleteOutlined />删除阶段</button><div><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!canSave} onClick={() => onSave({ ...stage, code: codeValue, name: name.trim(), description: description.trim(), icon, autoEnabled: auto, triggers, inputs, outputs: outputs.map(output => ({ ...output, id: output.id.startsWith('new-output-') ? `${stage.id}-output-${output.key}` : output.id, label: output.label.trim(), key: output.key.trim() })), runtimeParameters: needsInput ? [{ ...(firstParameter ?? { id: `operator-input-${Date.now()}`, type: 'text' as const }), label: question.trim(), required, placeholder: hint.trim() || '请补充本次信息' }] : [], editStatus: '未发布修改' })}><SaveOutlined />保存阶段</button></div></div></div></div>
}

function CreateSystemModal({ existingCodes, onClose, onCreate }: { existingCodes: string[]; onClose: () => void; onCreate: (draft: SystemIdentityDraft) => void }) {
  const [code, setCode] = useState('')
  const codeValue = code.trim().toUpperCase()
  const codeValid = /^[A-Z][A-Z0-9]{1,5}$/.test(codeValue)
  const codeAvailable = codeValid && !existingCodes.includes(codeValue)
  const [name, setName] = useState('')
  const [summary, setSummary] = useState('')
  const [icon, setIcon] = useState<ObjectIcon>(() => systemIcons.general)
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal system-editor-modal" role="dialog" aria-modal="true" aria-labelledby="create-system-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">新建对象</div><h2 id="create-system-title">创建一套交易系统</h2><p>先建立系统身份，再进入策略开发。</p><div className="system-identity-fields"><label>系统名称<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="例如：趋势突破系统" /></label><label className={code.trim() && !codeAvailable ? 'code-field invalid' : 'code-field'}>英文短名<input value={codeValue} onChange={event => setCode(event.target.value.toUpperCase())} placeholder="TBK" aria-label="系统英文短名" /><small>{existingCodes.includes(codeValue) ? '短名已被使用或退役，不能复用' : code.trim() && !codeValid ? '2–6 位大写字母开头，可含数字' : '全局唯一 · 首跑前可改'}</small></label><label className="span-2">系统简介<textarea value={summary} onChange={event => setSummary(event.target.value)} placeholder="概括这套系统解决什么判断问题" /></label></div><ObjectIconPicker label="系统图标" value={icon} onChange={next => setIcon(() => next)} /><div className="modal-actions"><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!name.trim() || !codeAvailable} onClick={() => onCreate({ name: name.trim(), code: codeValue, summary: summary.trim() || '尚未定义方法，等待开始开发', icon })}>创建系统</button></div></div></div>
}

function EditSystemModal({ system, siblingSystems, onClose, onSave }: { system: TradingSystem; siblingSystems: TradingSystem[]; onClose: () => void; onSave: (draft: SystemIdentityDraft) => void }) {
  const [name, setName] = useState(system.name)
  const [code, setCode] = useState(system.code ?? '')
  const [summary, setSummary] = useState(system.summary)
  const [icon, setIcon] = useState<ObjectIcon>(() => system.icon)
  const codeValue = code.trim().toUpperCase()
  const codeValid = /^[A-Z][A-Z0-9]{1,5}$/.test(codeValue) && !siblingSystems.some(item => item.id !== system.id && item.code === codeValue)
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal system-editor-modal" role="dialog" aria-modal="true" aria-labelledby="edit-system-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">系统身份</div><h2 id="edit-system-title">编辑交易系统</h2><p>名称、简介和图标会进入当前工作草稿，发布后形成新的系统版本。</p><div className="system-identity-fields"><label>系统名称<input autoFocus value={name} onChange={event => setName(event.target.value)} /></label><label className={`code-field ${system.codeLocked ? 'readonly' : ''} ${!codeValid ? 'invalid' : ''}`}>英文短名<input value={codeValue} readOnly={system.codeLocked} disabled={system.codeLocked} onChange={event => setCode(event.target.value.toUpperCase())} aria-label="系统英文短名" /><small>{system.codeLocked ? '已产生运行 · 永久冻结' : codeValid ? '首跑前可以修改' : '短名格式错误或已被占用'}</small></label><label className="span-2">系统简介<textarea value={summary} onChange={event => setSummary(event.target.value)} /></label></div><ObjectIconPicker label="系统图标" value={icon} onChange={next => setIcon(() => next)} /><div className="modal-actions"><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!name.trim() || !summary.trim() || !codeValid} onClick={() => onSave({ name: name.trim(), code: codeValue, summary: summary.trim(), icon })}><SaveOutlined />保存系统信息</button></div></div></div>
}

type ActivityTarget = { kind: 'system'; systemId: string; tab: SystemTab } | { kind: 'account'; accountId: string; tab: Extract<AccountTab, 'orders' | 'positions' | 'plans'> }
type ActivityItem = { key: string; tag: string; title: string; detail: string; action: string; target: ActivityTarget }

// 平台首页与活动中心共用同一份待办聚合：订单建议、持仓风险、暂停计划和待发布草稿都来自真实状态。
function buildAttentionItems(systems: TradingSystem[], runPlans: AccountRunPlan[], waitingProposals: number): ActivityItem[] {
  const attention: ActivityItem[] = []
  if (waitingProposals > 0) attention.push({ key: 'proposals', tag: '订单建议', title: `${waitingProposals} 笔订单建议等待确认`, detail: '系统建议只有你确认后才会生成订单；拒绝不会影响账户。', action: '去账户处理', target: { kind: 'account', accountId: 'paper-a', tab: 'orders' } })
  positionRiskNotes.forEach(note => attention.push({ key: `risk-${note.instrument}`, tag: '风险提示', title: `${note.instrument}持仓${note.note}`, detail: `${note.accountName} · ${note.detail}，接近策略退出条件。`, action: '查看持仓', target: { kind: 'account', accountId: note.accountId, tab: 'positions' } }))
  runPlans.filter(plan => plan.status === 'paused').forEach(plan => attention.push({ key: `plan-${plan.id}`, tag: '运行计划', title: `${plan.system} 运行计划已暂停`, detail: '计划不会再自动触发；可以恢复，也可以在账户中退役。', action: '管理计划', target: { kind: 'account', accountId: plan.accountId, tab: 'plans' } }))
  systems.filter(system => system.lifecycle === 'active' && hasDraftChanges(system)).forEach(system => attention.push({ key: `draft-${system.id}`, tag: '待发布草稿', title: `${system.name} 有 ${draftChangeCount(system)} 项未发布修改`, detail: `当前发布版 ${system.version}；检查整套差异后再发布。`, action: '去发布', target: { kind: 'system', systemId: system.id, tab: 'versions' } }))
  return attention
}

function ActivityPage({ attention, trialRuns, latestCompares, onOpenTarget }: { attention: ActivityItem[]; trialRuns: Record<string, TrialRunSnapshot[]>; latestCompares: Record<string, CompareResult>; onOpenTarget: (target: ActivityTarget) => void }) {
  const results: ActivityItem[] = []
  Object.entries(latestCompares).forEach(([systemId, result]) => results.push({ key: `cmp-${systemId}`, tag: '验证实验', title: `${result.base.strategy} vs ${result.other.strategy}`, detail: `${verdictText(result)} · ${result.id}`, action: '打开运行记录', target: { kind: 'system', systemId, tab: 'decisions' } }))
  Object.entries(trialRuns).forEach(([systemId, snapshots]) => { const snapshot = snapshots[0]; if (snapshot) results.push({ key: `trial-${systemId}`, tag: '最近试跑', title: snapshot.target, detail: `${snapshot.sessionLabel} · ${snapshot.stageRuns.length} 条阶段运行 · ${snapshot.time}`, action: '打开运行记录', target: { kind: 'system', systemId, tab: 'decisions' } }) })
  return <main className="page-shell">
    <div className="page-intro"><div><div className="eyebrow">活动中心</div><h1>待确认与异常集中在这里</h1><p>只聚合需要处理的事件和最近结果；执行仍回到对应交易系统、阶段运行或账户。</p></div></div>
    <div className="activity-columns">
      <section className="panel activity-panel" aria-label="需要处理">
        <div className="activity-panel-head"><h2>需要处理</h2><span>{attention.length} 项</span></div>
        {attention.length === 0 ? <div className="activity-empty"><CheckCircleFilled /><b>当前没有待处理事项</b><span>运行失败、风险拦截和建议确认会出现在这里。</span></div> : attention.map(item => <button key={item.key} className="activity-item" onClick={() => onOpenTarget(item.target)}><span className="activity-tag">{item.tag}</span><span className="activity-copy"><b>{item.title}</b><small>{item.detail}</small></span><span className="activity-action">{item.action}<ArrowRightOutlined /></span></button>)}
      </section>
      <section className="panel activity-panel" aria-label="最近结果">
        <div className="activity-panel-head"><h2>最近结果</h2><span>{results.length} 项</span></div>
        {results.length === 0 ? <div className="activity-empty"><HistoryOutlined /><b>还没有最近结果</b><span>完成一次试跑或同条件对比后，结果会出现在这里。</span></div> : results.map(item => <button key={item.key} className="activity-item" onClick={() => onOpenTarget(item.target)}><span className="activity-tag">{item.tag}</span><span className="activity-copy"><b>{item.title}</b><small>{item.detail}</small></span><span className="activity-action">{item.action}<ArrowRightOutlined /></span></button>)}
      </section>
    </div>
  </main>
}

function Workspace({ system, accounts, activeTab, activeStageId, trialRuns, latestCompare, language, rightInset = 0, existingRunIds = [], compareReruns = [], onTab, onBack, onStage, onUpdate, onAdd, onConfigure, onMove, onPublish, onTrialCompleted, onCompare, onRerunCreated, onAccounts, onCreatePlan, onAIDock, onEditSystem }: { system: TradingSystem; accounts: Account[]; activeTab: SystemTab; activeStageId: string; trialRuns: TrialRunSnapshot[]; latestCompare: CompareResult | null; language: Language; rightInset?: number; existingRunIds?: string[]; compareReruns?: StageRunRecord[]; onTab: (tab: SystemTab) => void; onBack: () => void; onStage: (id: string) => void; onUpdate: (stageId: string, prompt: string) => void; onAdd: () => void; onConfigure: (id: string) => void; onMove: (id: string, direction: -1 | 1) => void; onPublish: (version: string) => void; onTrialCompleted: (snapshot: TrialRunSnapshot) => void; onCompare: (result: CompareResult) => void; onRerunCreated?: (run: StageRunRecord) => void; onAccounts: (accountId?: string) => void; onCreatePlan: (plan: AccountRunPlan) => void; onAIDock: () => void; onEditSystem: () => void }) {
  const [mode, setMode] = useState<TrialMode>('stage')
  const bodyRef = useRef<HTMLDivElement>(null)
  const scroll = useRef<Partial<Record<SystemTab, number>>>({})
  const changeTab = (next: SystemTab) => { if (next === activeTab) return; scroll.current[activeTab] = bodyRef.current?.scrollTop ?? 0; onTab(next) }
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = scroll.current[activeTab] ?? 0 }, [activeTab])
  const runStage = (id: string) => { onStage(id); setMode('stage'); changeTab('runs') }
  const runSystem = () => { setMode('system'); changeTab('runs') }
  return <main className="workspace-shell workspace-shell-v3" style={rightInset ? { paddingRight: rightInset } : undefined}><SystemBar system={system} language={language} onBack={onBack} onAI={onAIDock} onRun={runSystem} onEdit={onEditSystem} /><nav className="workspace-tabs" aria-label={language === 'zh' ? '交易系统内部导航' : 'System navigation'}>{workspaceTabs.map(item => <button key={item.id} className={activeTab === item.id ? 'active' : ''} onClick={() => changeTab(item.id)}><item.icon />{language === 'zh' ? item.zh : item.en}</button>)}</nav><div className="workspace-tab-body" ref={bodyRef}>
    {activeTab === 'overview' && <Overview system={system} latestCompare={latestCompare} onTab={changeTab} />}
    {activeTab === 'strategy' && <Strategy system={system} activeStageId={activeStageId} onStage={onStage} onSave={onUpdate} onRun={runStage} onAdd={onAdd} onVersions={() => changeTab('versions')} />}
    {activeTab === 'stages' && <Stages system={system} onAdd={onAdd} onRun={runStage} onConfigure={onConfigure} onMove={onMove} />}
    {activeTab === 'runs' && <RunConsole systemId={system.id} systemCode={system.code ?? 'SYS'} releaseId={system.releases[0]?.id} systemVersion={system.version} hasDraft={hasDraftChanges(system)} accounts={accounts} stages={system.stages.map(stage => ({ ...stage, runtimeParameters: stage.runtimeParameters ?? [], publishedPrompt: system.releases[0]?.stages.find(snapshot => snapshot.id === stage.id)?.prompt, previousPrompt: system.releases[1]?.stages.find(snapshot => snapshot.id === stage.id)?.prompt }))} activeStageId={activeStageId} onSelectStage={onStage} mode={mode} onModeChange={setMode} onOpenStrategy={() => changeTab('strategy')} onOpenRecords={() => changeTab('decisions')} onOpenStages={() => changeTab('stages')} onCompleted={onTrialCompleted} language={language} existingRunIds={existingRunIds} />}
    {activeTab === 'decisions' && <RunRecordsPanel trialRuns={trialRuns} extraRuns={compareReruns} systemCode={system.code ?? 'SYS'} systemVersion={system.version} hasDraft={hasDraftChanges(system)} onCompare={onCompare} onRerunCreated={onRerunCreated} language={language} />}
    {activeTab === 'versions' && <Versions system={system} accounts={accounts} latestCompare={latestCompare} onPublish={onPublish} onAccounts={onAccounts} onCreatePlan={onCreatePlan} />}
  </div></main>
}

export function PrototypeApp() {
  const [language, setLanguage] = useState<Language>('zh')
  const [view, setView] = useState<PlatformView>('overview')
  const [systems, setSystems] = useState(seedSystems)
  const [systemId, setSystemId] = useState<string | null>(null)
  const [tab, setTab] = useState<SystemTab>('overview')
  const [stageId, setStageId] = useState('signal')
  const [createSystemOpen, setCreateSystemOpen] = useState(false)
  const [editSystemOpen, setEditSystemOpen] = useState(false)
  const [createStageOpen, setCreateStageOpen] = useState(false)
  const [editingStageId, setEditingStageId] = useState<string | null>(null)
  const [aiLaunch, setAiLaunch] = useState<AIWorkspaceLaunch | null>(null)
  const [aiDockOpen, setAiDockOpen] = useState(false)
  const [aiDockWidth, setAiDockWidth] = useState(400)
  const [accounts, setAccounts] = useState<Account[]>(createInitialAccounts)
  const [runPlans, setRunPlans] = useState<AccountRunPlan[]>(createInitialRunPlans)
  const [trialRuns, setTrialRuns] = useState<Record<string, TrialRunSnapshot[]>>({})
  const [latestCompares, setLatestCompares] = useState<Record<string, CompareResult>>({})
  const [compareReruns, setCompareReruns] = useState<Record<string, StageRunRecord[]>>({})
  const [accountFocusId, setAccountFocusId] = useState<string | null>(null)
  const [accountFocusTab, setAccountFocusTab] = useState<AccountTab | null>(null)
  const [accountNotice, setAccountNotice] = useState<{ title: string; detail: string } | null>(null)
  const [waitingProposals, setWaitingProposals] = useState(1)
  const activeSystem = useMemo(() => systems.find(system => system.id === systemId), [systems, systemId])
  const attentionItems = useMemo(() => buildAttentionItems(systems, runPlans, waitingProposals), [systems, runPlans, waitingProposals])
  const runIdPoolFor = (targetSystemId: string): string[] => [...(trialRuns[targetSystemId]?.flatMap(snapshot => snapshot.stageRuns.map(run => run.id)) ?? []), ...(compareReruns[targetSystemId]?.map(run => run.id) ?? []), ...historicalRunIds]
  const releaseOptions = useMemo<Record<string, AccountRunPlanRelease[]>>(() => Object.fromEntries(systems.map(system => [system.id, system.releases.map(release => ({ id: release.id, version: release.version, createdAt: release.createdAt }))])), [systems])
  const editingStage = activeSystem?.stages.find(stage => stage.id === editingStageId)
  const navigate = (next: PlatformView) => { setView(next); setSystemId(null); setTab('overview'); setEditingStageId(null); setEditSystemOpen(false); setAccountFocusId(null); setAccountFocusTab(null); setAccountNotice(null); setAiDockOpen(false) }
  const openAccounts = (accountId?: string, tab?: AccountTab) => { navigate('accounts'); setAccountFocusId(accountId ?? null); setAccountFocusTab(tab ?? null) }
  const openActivityTarget = (target: ActivityTarget) => target.kind === 'system' ? enter(target.systemId, target.tab) : openAccounts(target.accountId, target.tab)
  const enter = (id: string, tab: SystemTab = 'overview') => { const system = systems.find(item => item.id === id); setView('systems'); setSystemId(id); setTab(tab); setEditingStageId(null); setEditSystemOpen(false); if (system?.stages[0]) setStageId(system.stages[0].id) }
  const update = (targetSystemId: string, targetStageId: string, prompt: string) => setSystems(current => current.map(system => system.id === targetSystemId ? { ...system, updated: '刚刚', stages: system.stages.map(stage => stage.id === targetStageId ? { ...stage, prompt, editStatus: '未发布修改' as const } : stage) } : system))
  const createFromAI = (draft: AISystemDraft) => {
    const id = `system-${Date.now()}`
    const stages: Stage[] = draft.stages.map((stage, index) => { const stageId = `stage-${Date.now()}-${index}`; return { id: stageId, code: ['SCN', 'SIG', 'RVW'][index] ?? `SG${index + 1}`, codeLocked: false, name: stage.name, description: '由 AI 访谈生成，等待继续校准', prompt: stage.prompt, editStatus: '尚未定义', autoEnabled: false, triggers: [], inputs: [], outputs: [makeOutput(stageId, 'result', '阶段结论', '结构化结果')], runtimeParameters: [], color: index % 2 ? '#0f9f9b' : '#2457d6', icon: stage.icon ?? (index % 2 ? stageIcons.decision : stageIcons.scan), lastRun: '尚未运行', lastRunState: '从未运行' } })
    setSystems(current => [...current, { id, code: draft.code, codeLocked: false, name: draft.name, summary: draft.summary, lifecycle: 'active', version: '尚未发布', updated: '刚刚', color: '#2457d6', icon: draft.icon ?? systemIcons.general, globalRules: ['所有订单必须经过人工确认'], stages, releases: [], structureDraft: true }])
    return id
  }
  const moveStage = (targetSystemId: string, targetStageId: string, direction: -1 | 1) => setSystems(current => current.map(system => {
    if (system.id !== targetSystemId) return system
    const index = system.stages.findIndex(stage => stage.id === targetStageId)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= system.stages.length) return system
    const stage = system.stages[index]
    const crossed = system.stages[nextIndex]
    if (direction === -1 && stage.inputs.some(input => input.sourceStageId === crossed.id)) return system
    if (direction === 1 && crossed.inputs.some(input => input.sourceStageId === stage.id)) return system
    const stages = [...system.stages]
    ;[stages[index], stages[nextIndex]] = [stages[nextIndex], stages[index]]
    return { ...system, stages, structureDraft: true, updated: '刚刚' }
  }))
  const publishSystem = (targetSystemId: string, version: string) => setSystems(current => current.map(system => {
    if (system.id !== targetSystemId) return system
    const { releases: _releases, ...releaseSource } = system
    const release = makeRelease(releaseSource, version, '2026-09-03', false)
    return { ...system, version, updated: '刚刚发布', releases: [release, ...system.releases], identityDraft: false, structureDraft: false, removedStageCount: 0, stages: system.stages.map(stage => ({ ...stage, publishedPrompt: stage.prompt, editStatus: '已发布' as const })) }
  }))
  const recordTrial = (targetSystemId: string, snapshot: TrialRunSnapshot) => setSystems(current => current.map(system => system.id === targetSystemId ? { ...system, codeLocked: true, updated: '刚刚', stages: system.stages.map(stage => snapshot.stageRuns.some(run => run.stageId === stage.id) ? { ...stage, codeLocked: true, lastRun: '刚刚', lastRunState: '成功' as const } : stage) } : system))
  // 系统内唯一 AI 入口是系统栏“AI 工作台”（地点：恢复最近会话）；阶段提案动作由停靠栏内的建议卡发起，不自动创建。
  const requestStageProposal = (targetSystemId: string, targetStageId: string) => { setAiLaunch({ key: Date.now(), type: 'stage', systemId: targetSystemId, stageId: targetStageId }); setAiDockOpen(true) }
  const openAIDock = () => setAiDockOpen(true)
  const openSystemWithAI = (targetSystemId: string) => { enter(targetSystemId); setAiDockOpen(true) }
  const openAttentionFromAI = (item: AIAttentionItem) => { const full = attentionItems.find(entry => entry.key === item.key); if (full) openActivityTarget(full.target) }
  const aiDocked = Boolean(activeSystem) && aiDockOpen
  const stageProposalHint = aiDocked && activeSystem ? { systemId: activeSystem.id, stageId, stageName: activeSystem.stages.find(stage => stage.id === stageId)?.name ?? '当前阶段' } : null
  const dockResizeRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const startDockResize = (event: ReactMouseEvent) => {
    event.preventDefault()
    dockResizeRef.current = { startX: event.clientX, startWidth: aiDockWidth }
    document.body.classList.add('ai-dock-resizing')
    const onMove = (moveEvent: MouseEvent) => {
      const current = dockResizeRef.current
      if (!current) return
      const maxWidth = Math.max(360, window.innerWidth - 560)
      setAiDockWidth(Math.min(maxWidth, Math.max(320, current.startWidth + (current.startX - moveEvent.clientX))))
    }
    const onUp = () => {
      dockResizeRef.current = null
      document.body.classList.remove('ai-dock-resizing')
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }
  return <div className="prototype-app"><Header view={view} language={language} onNavigate={navigate} onLanguage={setLanguage} attention={attentionItems.map(item => ({ title: item.title, meta: `${item.tag} · ${item.detail}`, view: item.target.kind === 'account' ? 'accounts' : 'systems' }))} />
    <div className={aiDocked ? 'ai-dock-host open' : 'ai-page-host'} style={aiDocked ? { width: aiDockWidth } : undefined} {...(aiDocked ? { role: 'complementary', 'aria-label': 'AI 停靠栏' } : {})}>
      {aiDocked && <>
        <div className="ai-dock-resizer" role="separator" aria-orientation="vertical" aria-label="调整 AI 栏宽度" title="拖动调整宽度，双击复位" onMouseDown={startDockResize} onDoubleClick={() => setAiDockWidth(400)} />
        <div className="ai-dock-bar"><b>AI 工作台</b><span>{activeSystem?.name ?? ''}</span><button className="icon-button" aria-label="收起 AI 栏" title="收起 AI 栏" onClick={() => setAiDockOpen(false)}><CloseOutlined /></button></div>
      </>}
      <AIWorkspace docked={aiDocked} systems={systems} accounts={accounts} launch={aiLaunch} hidden={aiDocked ? false : Boolean(activeSystem) || view !== 'overview'} stageProposalHint={stageProposalHint} attentionItems={!aiDocked && !activeSystem && view === 'overview' ? attentionItems.map(({ key, tag, title, detail }) => ({ key, tag, title, detail })) : []} onOpenAttention={openAttentionFromAI} onOpenSystemAI={openSystemWithAI} onRequestStageProposal={requestStageProposal} onCreateSystem={createFromAI} onApplyStage={update} onOpenStrategy={(targetSystemId, targetStageId) => { setView('systems'); setSystemId(targetSystemId); setStageId(targetStageId); setTab('strategy') }} onRunStage={(targetSystemId, targetStageId) => { setView('systems'); setSystemId(targetSystemId); setStageId(targetStageId); setTab('runs') }} />
    </div>
    {activeSystem ? <Workspace system={activeSystem} accounts={accounts} activeTab={tab} activeStageId={stageId} trialRuns={trialRuns[activeSystem.id] ?? []} latestCompare={latestCompares[activeSystem.id] ?? null} language={language} rightInset={aiDocked ? aiDockWidth : 0} existingRunIds={runIdPoolFor(activeSystem.id)} compareReruns={compareReruns[activeSystem.id] ?? []} onTab={setTab} onBack={() => navigate('systems')} onStage={setStageId} onUpdate={(targetStageId, prompt) => update(activeSystem.id, targetStageId, prompt)} onAdd={() => setCreateStageOpen(true)} onConfigure={setEditingStageId} onMove={(targetStageId, direction) => moveStage(activeSystem.id, targetStageId, direction)} onPublish={version => publishSystem(activeSystem.id, version)} onTrialCompleted={snapshot => { setTrialRuns(current => ({ ...current, [activeSystem.id]: [snapshot, ...(current[activeSystem.id] ?? [])] })); recordTrial(activeSystem.id, snapshot) }} onCompare={result => setLatestCompares(current => ({ ...current, [activeSystem.id]: result }))} onRerunCreated={rerun => setCompareReruns(current => ({ ...current, [activeSystem.id]: [rerun, ...(current[activeSystem.id] ?? [])] }))} onAccounts={openAccounts} onCreatePlan={plan => { const existing = runPlans.find(item => item.status !== 'retired' && item.systemId === plan.systemId && item.accountId === plan.accountId); if (existing) { openAccounts(existing.accountId, 'plans'); setAccountNotice({ title: '已有运行计划', detail: `${plan.system} 在此账户已有未退役的运行计划，未重复创建；可以在这里编辑、暂停或切换版本。` }); return } setRunPlans(current => [plan, ...current]) }} onAIDock={openAIDock} onEditSystem={() => setEditSystemOpen(true)} /> : view === 'systems' ? <Directory systems={systems} onEnter={enter} onCreate={() => setCreateSystemOpen(true)} /> : view === 'activity' ? <ActivityPage attention={attentionItems} trialRuns={trialRuns} latestCompares={latestCompares} onOpenTarget={openActivityTarget} /> : null}
    <AccountsPage hidden={Boolean(activeSystem) || view !== 'accounts'} accounts={accounts} plans={runPlans} releaseOptions={releaseOptions} onCreateAccount={account => setAccounts(current => [...current, account])} onUpdatePlan={plan => setRunPlans(current => current.map(item => item.id === plan.id ? plan : item))} focusAccountId={accountFocusId} focusTab={accountFocusTab} initialNotice={accountNotice} onWaitingProposalsChange={setWaitingProposals} onAskAI={account => { setAiLaunch({ key: Date.now(), type: 'account', account }); setView('overview') }} />
    <MarketResearchPage hidden={Boolean(activeSystem) || view !== 'market'} onOpenAccounts={openAccounts} />
    {createSystemOpen && <CreateSystemModal existingCodes={systems.map(system => system.code ?? '')} onClose={() => setCreateSystemOpen(false)} onCreate={draft => { const id = `system-${Date.now()}`; setSystems(current => [...current, { id, ...draft, codeLocked: false, lifecycle: 'active', version: '尚未发布', updated: '刚刚', color: '#2457d6', globalRules: ['真实订单必须经过人工确认'], stages: [], releases: [], structureDraft: true }]); setCreateSystemOpen(false); enter(id, 'overview') }} />}
    {activeSystem && editSystemOpen && <EditSystemModal system={activeSystem} siblingSystems={systems} onClose={() => setEditSystemOpen(false)} onSave={draft => { setSystems(current => current.map(system => system.id === activeSystem.id ? { ...system, ...draft, identityDraft: true, updated: '刚刚' } : system)); setEditSystemOpen(false) }} />}
    {createStageOpen && activeSystem && <AddStageModal existingStages={activeSystem.stages} onClose={() => setCreateStageOpen(false)} onCreate={stage => { setSystems(current => current.map(system => system.id === activeSystem.id ? { ...system, structureDraft: true, updated: '刚刚', stages: [...system.stages, stage] } : system)); setCreateStageOpen(false); setStageId(stage.id); setTab('strategy') }} />}
    {activeSystem && editingStage && <EditStageModal key={editingStage.id} stage={editingStage} siblingStages={activeSystem.stages} onClose={() => setEditingStageId(null)} onSave={nextStage => { setSystems(current => current.map(system => system.id === activeSystem.id ? { ...system, updated: '刚刚', stages: system.stages.map(stage => stage.id === nextStage.id ? nextStage : stage) } : system)); setEditingStageId(null) }} onDelete={() => { const nextStageId = activeSystem.stages.find(stage => stage.id !== editingStage.id)?.id ?? ''; setSystems(current => current.map(system => system.id === activeSystem.id ? { ...system, structureDraft: true, updated: '刚刚', removedStageCount: (system.removedStageCount ?? 0) + 1, stages: system.stages.filter(stage => stage.id !== editingStage.id).map(stage => { const inputs = stage.inputs.filter(input => input.sourceStageId !== editingStage.id); const triggers = stage.triggers.filter(trigger => trigger.kind !== 'event' || trigger.sourceStageId !== editingStage.id); return inputs.length === stage.inputs.length && triggers.length === stage.triggers.length ? stage : { ...stage, inputs, triggers, autoEnabled: triggers.length > 0 && stage.autoEnabled, editStatus: '未发布修改' as const } }) } : system)); if (stageId === editingStage.id) setStageId(nextStageId); setEditingStageId(null) }} />}
  </div>
}
