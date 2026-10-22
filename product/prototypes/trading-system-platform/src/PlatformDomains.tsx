import { useEffect, useMemo, useState } from 'react'
import {
  AlertOutlined,
  ArrowRightOutlined,
  BankOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileTextOutlined,
  HistoryOutlined,
  LineChartOutlined,
  MessageOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
  StockOutlined,
  StopOutlined,
  SwapOutlined,
  ThunderboltOutlined,
  WalletOutlined,
} from '@ant-design/icons'

// Read model for the account list and dashboard. Money and counts are derived from the ledger in the real domain model.
export type Account = {
  id: string
  name: string
  type: '模拟账户'
  status: '正常' | '空仓'
  equity: string
  cash: string
  pnl: string
  pnlPct: string
  cumulative: string
  drawdown: string
  exposure: string
  positionCount: number
  planCount: number
}

const seedAccounts: Account[] = [
  { id: 'paper-a', name: '趋势主账户', type: '模拟账户', status: '正常', equity: '¥1,126,840', cash: '¥326,420', pnl: '+¥8,260', pnlPct: '+0.74%', cumulative: '+12.68%', drawdown: '-4.20%', exposure: '71.0%', positionCount: 3, planCount: 2 },
  { id: 'paper-b', name: '策略观察账户', type: '模拟账户', status: '空仓', equity: '¥500,000', cash: '¥500,000', pnl: '¥0', pnlPct: '0.00%', cumulative: '0.00%', drawdown: '0.00%', exposure: '0.0%', positionCount: 0, planCount: 0 },
]

export const createInitialAccounts = (): Account[] => seedAccounts.map(account => ({ ...account }))

const positions = [
  { accountId: 'paper-a', code: '600519', name: '贵州茅台', quantity: '100 股', marketValue: '¥148,600', weight: '13.2%', cost: '1,421.60', price: '1,486.00', pnl: '+¥6,440', pnlPct: '+4.53%', watched: true, risk: '正常', sources: [{ label: '趋势跟随系统 · v1.4', quantity: '80 股', run: 'TREND-260901-SIG-001' }, { label: '用户操作', quantity: '20 股', run: '8 月 26 日 10:18' }] },
  { accountId: 'paper-a', code: '300750', name: '宁德时代', quantity: '500 股', marketValue: '¥100,840', weight: '8.9%', cost: '196.20', price: '201.68', pnl: '+¥2,740', pnlPct: '+2.79%', watched: false, risk: '正常', sources: [{ label: '用户操作', quantity: '500 股', run: '昨天 14:28' }] },
  { accountId: 'paper-a', code: '000001', name: '平安银行', quantity: '1,000 股', marketValue: '¥11,530', weight: '1.0%', cost: '12.45', price: '11.53', pnl: '-¥920', pnlPct: '-7.39%', watched: true, risk: '接近退出线', sources: [{ label: '趋势跟随系统 · v1.3', quantity: '600 股', run: 'TREND-260824-SIG-001' }, { label: '趋势跟随系统 · v1.4', quantity: '400 股', run: 'TREND-260901-SIG-001' }] },
]

type Position = (typeof positions)[number]
export type AccountTab = 'overview' | 'positions' | 'orders' | 'plans' | 'ledger'
type OrderSegment = 'proposals' | 'orders' | 'fills'

// Read model for cross-page risk reminders. Derived from position risk flags in the real domain model.
export const positionRiskNotes = [{ accountName: '趋势主账户', accountId: 'paper-a', instrument: '平安银行', detail: '当前亏损 -7.39%', note: '接近退出线' }]

export type AccountRunPlan = {
  id: string
  accountId: string
  systemId: string
  releaseId: string
  system: string
  version: string
  lastRun: string
  nextRun: string
  permission: '只读观察' | '提交订单建议'
  riskPolicy: string
  effect: string
  status: 'running' | 'paused' | 'retired'
  revisions: AccountRunPlanRevision[]
}

export type AccountRunPlanRelease = {
  id: string
  version: string
  createdAt: string
}

export type AccountRunPlanRevision = {
  id: string
  number: number
  at: string
  action: '创建计划' | '修改配置' | '切换版本' | '暂停计划' | '恢复计划' | '退役计划'
  summary: string
  changes: Array<{ label: string; from: string; to: string }>
}

type OrderProposal = {
  id: string
  accountId: string
  time: string
  instrument: string
  action: string
  status: '等待确认' | '已拒绝'
  source: string
  run: string
}

type AccountOrder = {
  id: string
  accountId: string
  time: string
  instrument: string
  action: string
  status: '风控排队' | '已提交' | '已成交'
  source: string
  run: string
}

const seedOrderProposals: OrderProposal[] = [
  { id: 'proposal-bank', accountId: 'paper-a', time: '今天 09:33', instrument: '平安银行', action: '卖出 300 股', status: '等待确认', source: '趋势跟随系统 · v1.4', run: 'TREND-260901-SIG-001' },
]

const seedOrders: AccountOrder[] = [
  { id: 'order-moutai', accountId: 'paper-a', time: '今天 09:34', instrument: '贵州茅台', action: '买入 100 股', status: '已成交', source: '趋势跟随系统 · v1.4', run: 'TREND-260901-SIG-001' },
  { id: 'order-ningde', accountId: 'paper-a', time: '昨天 14:28', instrument: '宁德时代', action: '买入 500 股', status: '已成交', source: '用户操作', run: '用户操作' },
]

const fills = [
  { id: 'fill-moutai', accountId: 'paper-a', time: '今天 09:34:12', instrument: '贵州茅台', action: '买入 100 股', price: '1,421.60', amount: '¥142,160', source: '趋势跟随系统 · v1.4', run: 'TREND-260901-SIG-001' },
  { id: 'fill-ningde', accountId: 'paper-a', time: '昨天 14:28:36', instrument: '宁德时代', action: '买入 500 股', price: '196.20', amount: '¥98,100', source: '用户操作', run: '用户操作' },
  { id: 'fill-bank', accountId: 'paper-a', time: '8 月 29 日 10:16', instrument: '平安银行', action: '卖出 500 股', price: '11.82', amount: '¥5,910', source: '趋势跟随系统 · v1.3', run: 'TREND-260829-SIG-001' },
]

const seedRunPlans: AccountRunPlan[] = [
  {
    id: 'trend-main', accountId: 'paper-a', systemId: 'trend', releaseId: 'release-trend-v1.4', system: '趋势跟随系统', version: 'v1.4', lastRun: '今天 10:05', nextRun: '今天 16:00', permission: '提交订单建议', riskPolicy: '账户默认风控', effect: '产生 1 笔待确认建议', status: 'running',
    revisions: [
      { id: 'trend-main-r2', number: 2, at: '9 月 1 日 08:40', action: '切换版本', summary: '后续运行切换到 v1.4', changes: [{ label: '发布版本', from: 'v1.3', to: 'v1.4' }] },
      { id: 'trend-main-r1', number: 1, at: '8 月 18 日 16:26', action: '创建计划', summary: '绑定趋势主账户并开始运行', changes: [{ label: '发布版本', from: '未绑定', to: 'v1.3' }, { label: '账户权限', from: '未设置', to: '提交订单建议' }] },
    ],
  },
  {
    id: 'arbitrage-watch', accountId: 'paper-a', systemId: 'mean', releaseId: 'release-mean-v2.1', system: '低波动套利系统', version: 'v2.1', lastRun: '昨天 15:10', nextRun: '下一交易日 15:10', permission: '只读观察', riskPolicy: '严格回撤保护', effect: '最近运行未改变账户', status: 'paused',
    revisions: [
      { id: 'arbitrage-watch-r2', number: 2, at: '昨天 15:18', action: '暂停计划', summary: '用户主动暂停后续触发', changes: [{ label: '运行状态', from: '运行中', to: '已暂停' }] },
      { id: 'arbitrage-watch-r1', number: 1, at: '8 月 10 日 12:04', action: '创建计划', summary: '以只读权限开始观察', changes: [{ label: '发布版本', from: '未绑定', to: 'v2.1' }] },
    ],
  },
]

export const createInitialRunPlans = (): AccountRunPlan[] => seedRunPlans.map(plan => ({
  ...plan,
  revisions: plan.revisions.map(revision => ({ ...revision, changes: revision.changes.map(change => ({ ...change })) })),
}))

const ledgerEntries = [
  { id: 'ledger-1', accountId: 'paper-a', time: '今天 09:34', type: '证券买入', amount: '-¥142,160', balance: '¥326,420', source: '成交 #F20260901-093412' },
  { id: 'ledger-2', accountId: 'paper-a', time: '昨天 14:28', type: '证券买入', amount: '-¥98,100', balance: '¥468,580', source: '成交 #F20260831-142836' },
  { id: 'ledger-3', accountId: 'paper-a', time: '8 月 30 日', type: '初始资金调整', amount: '+¥25,000', balance: '¥566,680', source: '用户操作' },
]

const accountTabs: Array<{ id: AccountTab; label: string }> = [
  { id: 'overview', label: '概览' },
  { id: 'positions', label: '持仓' },
  { id: 'orders', label: '订单与成交' },
  { id: 'plans', label: '运行计划' },
  { id: 'ledger', label: '账户流水' },
]

function EquityChart({ empty = false }: { empty?: boolean }) {
  const equityPath = empty ? 'M0 94 L540 94' : 'M0 118 C35 113 54 94 88 99 S137 112 175 81 S235 64 270 75 S330 53 372 61 S432 39 474 46 S516 21 540 28'
  const drawdownPath = empty ? 'M0 136 L540 136' : 'M0 136 C72 132 104 146 160 131 S246 143 300 126 S405 142 540 121'
  return <div className="account-chart-wrap">
    <div className="account-chart-head"><div><span>账户净值</span><b>{empty ? '无波动' : '+12.68%'}</b></div><div className="chart-legend"><span><i className="equity" />净值</span><span><i className="drawdown" />回撤</span></div></div>
    <svg className="account-equity-chart" viewBox="0 0 540 160" role="img" aria-label="近三个月账户净值与回撤曲线" preserveAspectRatio="none">
      <line x1="0" y1="34" x2="540" y2="34" /><line x1="0" y1="84" x2="540" y2="84" /><line x1="0" y1="134" x2="540" y2="134" />
      <path className="drawdown-line" d={drawdownPath} /><path className="equity-line" d={equityPath} />
      {!empty && <circle cx="540" cy="28" r="4" />}
    </svg>
    <div className="account-chart-axis"><span>6 月</span><span>7 月</span><span>8 月</span><span>今天</span></div>
  </div>
}

function PositionTable({ rows, compact = false, onInspect }: { rows: Position[]; compact?: boolean; onInspect: (position: Position) => void }) {
  if (rows.length === 0) return <div className="domain-empty"><StockOutlined /><b>当前没有持仓</b><span>成交后会自动形成持仓记录</span></div>
  return <div className={`account-position-table ${compact ? 'compact' : ''}`}>
    <div className="account-position-row head"><span>标的</span><span>市值 / 权重</span><span>持仓</span><span>成本 / 现价</span><span>浮动盈亏</span><span>来源</span><span>风险</span></div>
    {rows.map(item => <div className="account-position-row" key={item.code}>
      <span><b>{item.name}</b><small>{item.code}{item.watched && <em><StarFilled />自选</em>}</small></span>
      <span><b>{item.marketValue}</b><small>{item.weight}</small></span>
      <span>{item.quantity}</span>
      <span>{item.cost}<small>{item.price}</small></span>
      <span className={item.pnl.startsWith('+') ? 'positive' : 'negative'}><b>{item.pnl}</b><small>{item.pnlPct}</small></span>
      <button className="position-source-link" onClick={() => onInspect(item)}>{item.sources.length} 个来源<ArrowRightOutlined /></button>
      <span><i className={`position-risk ${item.risk === '正常' ? 'healthy' : 'warning'}`}>{item.risk}</i></span>
    </div>)}
  </div>
}

type RunPlanDraft = { releaseId: string; permission: AccountRunPlan['permission']; riskPolicy: string }

function RunPlanEditor({ plan, accountName, releases, onClose, onSave, onRetire, onHistory }: { plan: AccountRunPlan; accountName: string; releases: AccountRunPlanRelease[]; onClose: () => void; onSave: (draft: RunPlanDraft) => void; onRetire: () => void; onHistory: () => void }) {
  const [releaseId, setReleaseId] = useState(plan.releaseId)
  const [permission, setPermission] = useState(plan.permission)
  const [riskPolicy, setRiskPolicy] = useState(plan.riskPolicy)
  const [confirmation, setConfirmation] = useState<'version' | 'retire' | null>(null)
  const currentRevision = plan.revisions[0]?.number ?? 1
  const selectedRelease = releases.find(release => release.id === releaseId)
  const versionChanged = releaseId !== plan.releaseId
  const changed = versionChanged || permission !== plan.permission || riskPolicy !== plan.riskPolicy
  const submit = () => versionChanged ? setConfirmation('version') : onSave({ releaseId, permission, riskPolicy })

  return <>
    <div className="account-drawer-backdrop" onMouseDown={onClose}><aside className="account-drawer plan-editor-drawer" role="dialog" aria-modal="true" aria-labelledby="plan-editor-title" onMouseDown={event => event.stopPropagation()}>
      <header><div><span className="eyebrow">运行计划 · 修订 {currentRevision}</span><h2 id="plan-editor-title">编辑{plan.system}</h2><p>只调整后续运行配置，不改写发布快照和历史运行。</p></div><button className="icon-button" onClick={onClose} aria-label="关闭运行计划编辑"><CloseOutlined /></button></header>
      <div className="plan-editor-body">
        <section className="plan-identity-strip"><div><span>计划身份</span><b>{plan.id}</b></div><div><span>目标账户</span><b>{accountName}</b></div><div><span>当前状态</span><b>{plan.status === 'running' ? '运行中' : plan.status === 'paused' ? '已暂停' : '已退役'}</b></div></section>
        <section className="plan-edit-section"><div className="plan-edit-heading"><div><h3>版本绑定</h3><p>切换后只影响下一次及后续运行。</p></div><button className="text-button" onClick={onHistory}><HistoryOutlined />修订历史</button></div><label>发布版本<select aria-label="计划发布版本" value={releaseId} onChange={event => setReleaseId(event.target.value)}>{releases.map(release => <option key={release.id} value={release.id}>{release.version} · {release.createdAt}</option>)}</select></label>{versionChanged && <div className="plan-version-change"><SwapOutlined /><span><b>{plan.version} → {selectedRelease?.version}</b><small>原版本及其历史运行保持可追溯，不会被覆盖。</small></span></div>}</section>
        <section className="plan-edit-section"><div className="plan-edit-heading"><div><h3>账户操作边界</h3><p>权限与风控属于计划，不写入交易系统定义。</p></div></div><label>账户权限<select aria-label="编辑账户权限" value={permission} onChange={event => setPermission(event.target.value as AccountRunPlan['permission'])}><option>只读观察</option><option>提交订单建议</option></select></label><label>账户级风控<select aria-label="编辑账户级风控" value={riskPolicy} onChange={event => setRiskPolicy(event.target.value)}><option>账户默认风控</option><option>严格回撤保护</option></select></label></section>
        <section className="plan-danger-zone"><div><StopOutlined /><span><b>退役运行计划</b><small>永久停止未来触发，保留全部修订、运行与账户归因。</small></span></div><button className="danger-text-button" onClick={() => setConfirmation('retire')}>退役计划</button></section>
      </div>
      <footer><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!changed} onClick={submit}>{versionChanged ? <SwapOutlined /> : <EditOutlined />}{versionChanged ? '审查版本切换' : '保存新修订'}</button></footer>
    </aside></div>
    {confirmation === 'version' && <div className="modal-backdrop plan-confirm-backdrop" onMouseDown={() => setConfirmation(null)}><div className="modal plan-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="switch-plan-version-title" onMouseDown={event => event.stopPropagation()}><div className="delete-dialog-icon"><SwapOutlined /></div><h2 id="switch-plan-version-title">确认切换到 {selectedRelease?.version}？</h2><p>计划将生成一条新修订。已发生的运行继续引用 {plan.version}，不会重新计算或改写账户事实。</p><div className="plan-confirm-scope"><span>当前修订<b>{plan.version}</b></span><ArrowRightOutlined /><span>新修订<b>{selectedRelease?.version}</b></span></div><div className="modal-actions"><button className="secondary-button" onClick={() => setConfirmation(null)}>返回编辑</button><button className="primary-button" onClick={() => onSave({ releaseId, permission, riskPolicy })}><SwapOutlined />确认切换版本</button></div></div></div>}
    {confirmation === 'retire' && <div className="modal-backdrop plan-confirm-backdrop" onMouseDown={() => setConfirmation(null)}><div className="modal plan-retire-modal" role="dialog" aria-modal="true" aria-labelledby="retire-plan-title" onMouseDown={event => event.stopPropagation()}><div className="delete-dialog-icon"><ExclamationCircleOutlined /></div><h2 id="retire-plan-title">确认退役“{plan.system}”？</h2><p>退役不可恢复，计划不会再接受任何自动触发。发布版本、历史运行、订单来源和账户账本全部保留。</p><div className="delete-scope"><b>停止</b><span>未来自动触发、暂停与恢复、配置和版本修改</span><b>保留</b><span>稳定计划身份、修订历史、运行证据与账户归因</span></div><div className="modal-actions"><button className="secondary-button" onClick={() => setConfirmation(null)}>返回编辑</button><button className="danger-button" onClick={onRetire}><StopOutlined />确认退役计划</button></div></div></div>}
  </>
}

function RunPlanHistory({ plan, onClose, onEdit }: { plan: AccountRunPlan; onClose: () => void; onEdit: () => void }) {
  return <div className="account-drawer-backdrop" onMouseDown={onClose}><aside className="account-drawer plan-history-drawer" role="dialog" aria-modal="true" aria-labelledby="plan-history-title" onMouseDown={event => event.stopPropagation()}><header><div><span className="eyebrow">不可变审计记录</span><h2 id="plan-history-title">{plan.system}修订历史</h2><p>{plan.id} · 当前 {plan.version}</p></div><button className="icon-button" onClick={onClose} aria-label="关闭修订历史"><CloseOutlined /></button></header><div className="plan-history-summary"><span className={`plan-state ${plan.status}`}><i />{plan.status === 'running' ? '运行中' : plan.status === 'paused' ? '已暂停' : '已退役'}</span><b>当前修订 {plan.revisions[0]?.number ?? 1}</b><small>{plan.revisions.length} 条不可变记录</small></div><div className="plan-revision-list">{plan.revisions.map(revision => <article key={revision.id}><span className="revision-rail"><i /></span><div className="revision-content"><header><span>修订 {revision.number}</span><time>{revision.at}</time></header><h3>{revision.action}</h3><p>{revision.summary}</p>{revision.changes.length > 0 && <dl>{revision.changes.map(change => <div key={`${revision.id}-${change.label}`}><dt>{change.label}</dt><dd><span>{change.from}</span><ArrowRightOutlined /><b>{change.to}</b></dd></div>)}</dl>}</div></article>)}</div>{plan.status !== 'retired' && <footer><button className="primary-button" onClick={onEdit}><EditOutlined />编辑当前计划</button></footer>}</aside></div>
}

function RunPlanList({ accountId, plans: allPlans, compact = false, onToggle, onEdit, onHistory }: { accountId: string; plans: AccountRunPlan[]; compact?: boolean; onToggle: (plan: AccountRunPlan) => void; onEdit: (plan: AccountRunPlan) => void; onHistory: (plan: AccountRunPlan) => void }) {
  const plans = allPlans.filter(plan => plan.accountId === accountId)
  if (plans.length === 0) return <div className="domain-empty"><ClockCircleOutlined /><b>还没有运行计划</b><span>请从交易系统的发布版本创建</span></div>
  return <div className={`run-plan-list ${compact ? 'compact' : ''}`}>{plans.map(plan => {
    const running = plan.status === 'running'
    const statusLabel = running ? '运行中' : plan.status === 'paused' ? '已暂停' : '已退役'
    return <article className={`run-plan-row ${plan.status}`} key={plan.id}>
      <span className="run-plan-icon"><ThunderboltOutlined /></span>
      <div className="run-plan-main"><span><i className={plan.status}>{statusLabel}</i>{plan.version}<em>修订 {plan.revisions[0]?.number ?? 1}</em></span><h3>{plan.system}</h3><p>{plan.status === 'retired' ? '计划已停止，历史运行与账户归因继续保留' : plan.effect}</p></div>
      {!compact && <dl><div><dt>最近运行</dt><dd>{plan.lastRun}</dd></div><div><dt>下次运行</dt><dd>{running ? plan.nextRun : plan.status === 'paused' ? '已暂停' : '不再触发'}</dd></div><div><dt>账户权限</dt><dd>{plan.permission}</dd></div><div><dt>账户级风控</dt><dd>{plan.riskPolicy}</dd></div></dl>}
      <div className="run-plan-actions">{compact ? <button className="secondary-button compact" onClick={() => plan.status === 'retired' ? onHistory(plan) : onEdit(plan)}>{plan.status === 'retired' ? <HistoryOutlined /> : <EditOutlined />}{plan.status === 'retired' ? '历史' : '管理'}</button> : <><button className="icon-button" title="修订历史" aria-label={`查看${plan.system}修订历史`} onClick={() => onHistory(plan)}><HistoryOutlined /></button>{plan.status !== 'retired' && <><button className="secondary-button compact" onClick={() => onEdit(plan)}><EditOutlined />编辑</button><button className="secondary-button compact" onClick={() => onToggle(plan)}>{running ? <PauseCircleOutlined /> : <PlayCircleOutlined />}{running ? '暂停' : '恢复'}</button></>}</>}</div>
    </article>
  })}</div>
}

export function AccountsPage({ onAskAI, accounts, plans, releaseOptions, onCreateAccount, onUpdatePlan, focusAccountId, focusTab = null, initialNotice = null, onWaitingProposalsChange, hidden = false }: { onAskAI: (account: Account) => void; accounts: Account[]; plans: AccountRunPlan[]; releaseOptions: Record<string, AccountRunPlanRelease[]>; onCreateAccount: (account: Account) => void; onUpdatePlan: (plan: AccountRunPlan) => void; focusAccountId?: string | null; focusTab?: AccountTab | null; initialNotice?: { title: string; detail: string } | null; onWaitingProposalsChange?: (count: number) => void; hidden?: boolean }) {
  const [activeId, setActiveId] = useState(seedAccounts[0].id)
  const [showCreate, setShowCreate] = useState(false)
  const [showTicket, setShowTicket] = useState(false)
  const [activeTab, setActiveTab] = useState<AccountTab>('overview')
  const [orderSegment, setOrderSegment] = useState<OrderSegment>('proposals')
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null)
  const [historyPlanId, setHistoryPlanId] = useState<string | null>(null)
  const [orderProposals, setOrderProposals] = useState(seedOrderProposals)
  const [accountOrders, setAccountOrders] = useState<AccountOrder[]>(seedOrders)
  const [createName, setCreateName] = useState(`模拟账户 ${seedAccounts.length + 1}`)
  const [createCapital, setCreateCapital] = useState('1,000,000')
  const [ticketInstrument, setTicketInstrument] = useState('600519 贵州茅台')
  const [ticketDirection, setTicketDirection] = useState<'买入' | '卖出'>('买入')
  const [ticketType, setTicketType] = useState<'限价单' | '市价单'>('限价单')
  const [ticketQuantity, setTicketQuantity] = useState('100')
  const [ticketLimit, setTicketLimit] = useState('1,486.00')
  const [ticketReceipt, setTicketReceipt] = useState<string | null>(null)
  const [planNotice, setPlanNotice] = useState<{ title: string; detail: string } | null>(initialNotice)
  const allPlans = plans
  const active = accounts.find(account => account.id === activeId) ?? accounts[0]
  const activePlanCount = allPlans.filter(plan => plan.accountId === active.id).length
  const activeRetiredPlanCount = allPlans.filter(plan => plan.accountId === active.id && plan.status === 'retired').length
  const editingPlan = allPlans.find(plan => plan.id === editingPlanId) ?? null
  const historyPlan = allPlans.find(plan => plan.id === historyPlanId) ?? null
  const activePositions = positions.filter(position => position.accountId === active.id)
  const visibleProposals = orderProposals.filter(proposal => proposal.accountId === active.id)
  const visibleOrders = accountOrders.filter(order => order.accountId === active.id)
  const visibleFills = fills.filter(fill => fill.accountId === active.id)
  const visibleLedger = ledgerEntries.filter(entry => entry.accountId === active.id)
  const capitalValue = Number(createCapital.replaceAll(',', ''))
  const quantityValue = Number(ticketQuantity.replaceAll(',', ''))
  const priceValue = Number(ticketLimit.replaceAll(',', ''))
  const estimatedAmount = ticketType === '市价单' ? 0 : quantityValue * priceValue
  const availableCash = Number(active.cash.replace(/[¥,]/g, ''))
  const remainingCash = Math.max(0, availableCash + (ticketDirection === '买入' ? -estimatedAmount : estimatedAmount))
  const insufficientCash = ticketDirection === '买入' && ticketType === '限价单' && estimatedAmount > availableCash
  const waitingProposalCount = visibleProposals.filter(proposal => proposal.status === '等待确认').length

  useEffect(() => {
    if (focusAccountId && accounts.some(account => account.id === focusAccountId)) {
      setActiveId(focusAccountId)
      setActiveTab(focusTab ?? 'plans')
    }
  }, [accounts, focusAccountId, focusTab])

  useEffect(() => {
    if (initialNotice) setPlanNotice(initialNotice)
  }, [initialNotice])

  useEffect(() => {
    onWaitingProposalsChange?.(orderProposals.filter(proposal => proposal.status === '等待确认').length)
  }, [orderProposals, onWaitingProposalsChange])

  const accountPlanCount = (accountId: string) => allPlans.filter(plan => plan.accountId === accountId).length
  const activeForAI = { ...active, planCount: activePlanCount }

  const revisePlan = (plan: AccountRunPlan, patch: Partial<AccountRunPlan>, action: AccountRunPlanRevision['action'], summary: string, changes: AccountRunPlanRevision['changes']) => {
    const number = (plan.revisions[0]?.number ?? 0) + 1
    onUpdatePlan({ ...plan, ...patch, revisions: [{ id: `${plan.id}-r${number}-${Date.now()}`, number, at: '刚刚', action, summary, changes }, ...plan.revisions] })
    setPlanNotice({ title: '运行计划已生成新修订', detail: `${plan.system} · ${summary}` })
  }

  const togglePlan = (plan: AccountRunPlan) => {
    if (plan.status === 'retired') return
    const resume = plan.status === 'paused'
    revisePlan(plan, { status: resume ? 'running' : 'paused' }, resume ? '恢复计划' : '暂停计划', resume ? '已恢复后续自动触发' : '已暂停后续自动触发', [{ label: '运行状态', from: resume ? '已暂停' : '运行中', to: resume ? '运行中' : '已暂停' }])
  }

  const savePlan = (plan: AccountRunPlan, draft: RunPlanDraft) => {
    const releases = releaseOptions[plan.systemId] ?? []
    const release = releases.find(item => item.id === draft.releaseId)
    const nextVersion = release?.version ?? plan.version
    const changes: AccountRunPlanRevision['changes'] = []
    if (nextVersion !== plan.version) changes.push({ label: '发布版本', from: plan.version, to: nextVersion })
    if (draft.permission !== plan.permission) changes.push({ label: '账户权限', from: plan.permission, to: draft.permission })
    if (draft.riskPolicy !== plan.riskPolicy) changes.push({ label: '账户级风控', from: plan.riskPolicy, to: draft.riskPolicy })
    if (changes.length === 0) return
    const switched = nextVersion !== plan.version
    revisePlan(plan, { releaseId: draft.releaseId, version: nextVersion, permission: draft.permission, riskPolicy: draft.riskPolicy }, switched ? '切换版本' : '修改配置', switched ? `后续运行已切换到 ${nextVersion}` : '账户权限与风控配置已更新', changes)
    setEditingPlanId(null)
  }

  const retirePlan = (plan: AccountRunPlan) => {
    revisePlan(plan, { status: 'retired' }, '退役计划', '已永久停止未来触发', [{ label: '运行状态', from: plan.status === 'running' ? '运行中' : '已暂停', to: '已退役' }])
    setEditingPlanId(null)
  }

  const createAccount = () => {
    if (!createName.trim() || !Number.isFinite(capitalValue) || capitalValue <= 0) return
    const formattedCapital = `¥${capitalValue.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    const next: Account = { id: `paper-${Date.now()}`, name: createName.trim(), type: '模拟账户', status: '空仓', equity: formattedCapital, cash: formattedCapital, pnl: '¥0', pnlPct: '0.00%', cumulative: '0.00%', drawdown: '0.00%', exposure: '0.0%', positionCount: 0, planCount: 0 }
    onCreateAccount(next)
    setActiveId(next.id)
    setShowCreate(false)
    setCreateName(`模拟账户 ${accounts.length + 2}`)
    setCreateCapital('1,000,000')
  }

  const submitTicket = () => {
    if (!ticketInstrument.trim() || !Number.isFinite(quantityValue) || quantityValue <= 0 || (ticketType === '限价单' && (!Number.isFinite(priceValue) || priceValue <= 0))) return
    const instrument = ticketInstrument.trim().replace(/^\d{6}\s*/, '') || ticketInstrument.trim()
    const action = `${ticketDirection} ${quantityValue.toLocaleString('zh-CN')} 股`
    setAccountOrders(current => [{ id: `order-${Date.now()}`, accountId: active.id, time: '刚刚', instrument, action, status: '风控排队', source: '用户操作', run: '用户操作' }, ...current])
    setShowTicket(false)
    setTicketReceipt(`${instrument} · ${action}`)
    setActiveTab('orders')
    setOrderSegment('orders')
  }

  const decideProposal = (proposal: OrderProposal, decision: 'confirm' | 'reject') => {
    if (decision === 'reject') {
      setOrderProposals(current => current.map(item => item.id === proposal.id ? { ...item, status: '已拒绝' } : item))
      return
    }
    setOrderProposals(current => current.filter(item => item.id !== proposal.id))
    setAccountOrders(current => [{ id: `order-${Date.now()}`, accountId: proposal.accountId, time: '刚刚', instrument: proposal.instrument, action: proposal.action, status: '风控排队', source: proposal.source, run: proposal.run }, ...current])
    setTicketReceipt(`${proposal.instrument} · ${proposal.action}`)
    setOrderSegment('orders')
  }

  return <main className="page-shell account-page account-page-v2" hidden={hidden}>
    <div className="account-page-head"><div><div className="eyebrow">账户</div><h1>账户工作台</h1></div><button className="primary-button" onClick={() => setShowCreate(true)}><PlusOutlined />新建模拟账户</button></div>
    <div className="account-layout">
      <aside className="account-list panel"><div className="account-list-head"><div><h2>我的账户</h2><span>{accounts.length} 个模拟账户</span></div><WalletOutlined /></div>{accounts.map(account => <button key={account.id} className={account.id === active.id ? 'selected' : ''} aria-current={account.id === active.id ? 'page' : undefined} onClick={() => { setActiveId(account.id); setSelectedPosition(null); setTicketReceipt(null); setPlanNotice(null) }}><span className="account-list-icon"><BankOutlined /></span><span className="account-list-copy"><b>{account.name}</b><small>{accountPlanCount(account.id) ? `${accountPlanCount(account.id)} 个运行计划` : '无运行计划'}</small><em className={account.status === '正常' ? 'healthy' : 'quiet'}><i />{account.status}</em></span><span className="account-list-value"><strong>{account.equity}</strong><em className={account.pnlPct.startsWith('+') ? 'positive' : ''}>{account.pnlPct}</em></span></button>)}</aside>
      <section className="account-detail">
        <header className="account-title-band"><div className="account-identity"><span className="account-identity-icon"><BankOutlined /></span><div><span className="account-type">{active.type}</span><span className="account-health"><i />{active.status}</span><h2>{active.name}</h2><small>数据截至 10:20:36 · CNY</small></div></div><div className="account-head-actions"><button className="secondary-button" onClick={() => onAskAI(activeForAI)}><MessageOutlined />与 AI 分析</button><button className="primary-button" onClick={() => setShowTicket(true)}><SwapOutlined />模拟下单</button></div></header>
        <div className="account-metrics"><div className="primary"><span>账户权益</span><strong>{active.equity}</strong><small>昨日 {active.id === 'paper-a' ? '¥1,118,580' : active.equity}</small></div><div><span>今日盈亏</span><strong className={active.pnl.startsWith('+') ? 'positive' : ''}>{active.pnl}</strong><small>{active.pnlPct}</small></div><div><span>累计收益</span><strong className={active.cumulative.startsWith('+') ? 'positive' : ''}>{active.cumulative}</strong><small>建账以来</small></div><div><span>当前仓位</span><strong>{active.exposure}</strong><small>{active.positionCount} 个标的</small></div><div><span>最大回撤</span><strong className={active.drawdown.startsWith('-') ? 'negative' : ''}>{active.drawdown}</strong><small>纪律上限 -8.00%</small></div><div><span>可用资金</span><strong>{active.cash}</strong><small>未冻结</small></div></div>
        {ticketReceipt && <div className="account-order-receipt" role="status" aria-live="polite"><CheckCircleFilled /><span><b>订单已进入账户风控队列</b><small>{ticketReceipt} · 风控通过后提交至模拟撮合</small></span><button className="icon-button" aria-label="关闭订单回执" onClick={() => setTicketReceipt(null)}><CloseOutlined /></button></div>}
        {planNotice && <div className="account-order-receipt plan-change-receipt" role="status" aria-live="polite"><HistoryOutlined /><span><b>{planNotice.title}</b><small>{planNotice.detail}</small></span><button className="icon-button" aria-label="关闭计划回执" onClick={() => setPlanNotice(null)}><CloseOutlined /></button></div>}
        <div className={`account-attention ${active.id === 'paper-a' ? 'has-items' : 'clear'}`}>
          <span className="attention-label">今日需处理{active.id === 'paper-a' && <b>{waitingProposalCount + 1}</b>}</span>
          {active.id === 'paper-a' ? <>
            {waitingProposalCount > 0 && <button onClick={() => { setActiveTab('orders'); setOrderSegment('proposals') }}><AlertOutlined /><span><b>{waitingProposalCount} 笔订单建议待确认</b><small>平安银行 · 卖出 300 股</small></span><ArrowRightOutlined /></button>}
            <button onClick={() => setActiveTab('positions')}><ExclamationCircleOutlined /><span><b>1 个持仓接近退出线</b><small>平安银行 · 当前亏损 -7.39%</small></span><ArrowRightOutlined /></button>
          </> : <span className="attention-clear"><CheckCircleFilled />当前没有待确认建议或风险预警</span>}
        </div>
        <nav className="account-tabs" role="tablist" aria-label="账户视图">{accountTabs.map(tab => <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'selected' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}{tab.id === 'positions' && <span>{active.positionCount}</span>}{tab.id === 'plans' && <span>{activePlanCount}</span>}</button>)}</nav>
        <div className="account-tab-body">
          {activeTab === 'overview' && <>
            <div className="account-overview-grid"><section className="panel account-chart-panel"><div className="account-section-head"><div><h3>收益与回撤</h3><p>近三个月 · 按每日收盘账户快照</p></div><LineChartOutlined /></div><EquityChart empty={active.id !== 'paper-a'} /></section><aside className="panel account-risk-panel"><div className="account-section-head"><div><h3>风险与敞口</h3><p>当前账户状态</p></div><span className="risk-state"><i />正常</span></div><div className="risk-meter-list"><div><span><b>总仓位</b><em>{active.exposure}</em></span><i><b style={{ width: active.exposure }} /></i><small>纪律上限 85%</small></div><div><span><b>单一标的最高权重</b><em>{active.id === 'paper-a' ? '13.2%' : '0.0%'}</em></span><i><b style={{ width: active.id === 'paper-a' ? '44%' : '0%' }} /></i><small>纪律上限 30%</small></div><div><span><b>最大回撤</b><em>{active.drawdown}</em></span><i><b className="warning" style={{ width: active.id === 'paper-a' ? '52.5%' : '0%' }} /></i><small>暂停新增仓位线 8%</small></div></div></aside></div>
            <section className="panel account-section"><div className="account-section-head"><div><h3>当前持仓</h3><p>聚合持仓，来源按成交批次追溯</p></div><button className="text-button" onClick={() => setActiveTab('positions')}>查看全部 <ArrowRightOutlined /></button></div><PositionTable rows={activePositions} compact onInspect={setSelectedPosition} /></section>
            <div className="account-bottom-grid"><section className="panel account-section"><div className="account-section-head"><div><h3>运行计划</h3><p>发布版本与账户的连接</p></div><button className="text-button" onClick={() => setActiveTab('plans')}>管理计划 <ArrowRightOutlined /></button></div><RunPlanList accountId={active.id} plans={allPlans} compact onToggle={togglePlan} onEdit={plan => setEditingPlanId(plan.id)} onHistory={plan => setHistoryPlanId(plan.id)} /></section><section className="panel account-section account-events"><div className="account-section-head"><div><h3>最近账户事件</h3><p>建议、订单、成交和计划状态</p></div><FileTextOutlined /></div>{active.id === 'paper-a' ? <div className="account-event-list"><div><i className="pending" /><span><b>订单建议等待确认</b><small>09:33 · 趋势跟随系统 v1.4</small></span></div><div><i className="filled" /><span><b>贵州茅台买入成交</b><small>09:34 · 关联运行 TREND-260901-SIG-001</small></span></div><div><i /><span><b>盘前环境扫描完成</b><small>08:04 · 未影响账户</small></span></div></div> : <div className="domain-empty"><FileTextOutlined /><b>还没有账户事件</b></div>}</section></div>
          </>}
          {activeTab === 'positions' && <section className="panel account-section"><div className="account-section-head"><div><h3>当前持仓</h3><p>持仓只能由成交和合法账本变更形成，不能直接编辑</p></div><span className="section-count">{active.positionCount} 个标的</span></div><PositionTable rows={activePositions} onInspect={setSelectedPosition} /></section>}
          {activeTab === 'orders' && <section className="panel account-section"><div className="account-section-head"><div><h3>交易流水</h3><p>建议等待人确认，订单接受风控与撮合，成交才写入账本</p></div><div className="account-segmented"><button className={orderSegment === 'proposals' ? 'selected' : ''} onClick={() => setOrderSegment('proposals')}>订单建议 {visibleProposals.length}</button><button className={orderSegment === 'orders' ? 'selected' : ''} onClick={() => setOrderSegment('orders')}>订单 {visibleOrders.length}</button><button className={orderSegment === 'fills' ? 'selected' : ''} onClick={() => setOrderSegment('fills')}>成交 {visibleFills.length}</button></div></div>
            {orderSegment === 'proposals' && <div className="account-ledger-table proposal-view"><div className="account-ledger-row head"><span>生成时间</span><span>标的</span><span>建议</span><span>状态</span><span>证据来源</span><span>操作</span></div>{visibleProposals.map(proposal => <div className="account-ledger-row" key={proposal.id}><span>{proposal.time}</span><b>{proposal.instrument}</b><span>{proposal.action}</span><em className={proposal.status === '等待确认' ? 'pending' : 'quiet'}>{proposal.status}</em><span>{proposal.source}<small>{proposal.run}</small></span>{proposal.status === '等待确认' ? <span className="proposal-actions"><button onClick={() => decideProposal(proposal, 'reject')}>拒绝</button><button className="confirm" onClick={() => decideProposal(proposal, 'confirm')}>确认生成订单</button></span> : <span className="proposal-closed">不影响账户</span>}</div>)}{visibleProposals.length === 0 && <div className="domain-empty"><CheckCircleFilled /><b>没有待处理的订单建议</b><span>系统产生的新建议会在这里等待确认</span></div>}</div>}
            {orderSegment === 'orders' && <div className="account-ledger-table order-view"><div className="account-ledger-row head"><span>时间</span><span>标的</span><span>订单</span><span>状态</span><span>来源</span><span>关联运行</span></div>{visibleOrders.map(order => <div className="account-ledger-row" key={order.id}><span>{order.time}</span><b>{order.instrument}</b><span>{order.action}</span><em className={order.status === '已成交' ? 'filled' : 'pending'}>{order.status}</em><span>{order.source}</span><span className="run-reference">{order.run}</span></div>)}{visibleOrders.length === 0 && <div className="domain-empty"><SwapOutlined /><b>这个账户还没有订单</b><span>确认建议或手动下单后会在这里显示</span></div>}</div>}
            {orderSegment === 'fills' && <div className="account-ledger-table fill-view"><div className="account-ledger-row head"><span>时间</span><span>标的</span><span>成交</span><span>成交价</span><span>成交金额</span><span>来源 / 运行</span></div>{visibleFills.map(fill => <div className="account-ledger-row" key={fill.id}><span>{fill.time}</span><b>{fill.instrument}</b><span>{fill.action}</span><span>{fill.price}</span><strong>{fill.amount}</strong><span>{fill.source}<small>{fill.run}</small></span></div>)}{visibleFills.length === 0 && <div className="domain-empty"><FileTextOutlined /><b>这个账户还没有成交</b><span>成交后才会同步写入流水和持仓</span></div>}</div>}
          </section>}
          {activeTab === 'plans' && <section className="panel account-section"><div className="account-section-head"><div><h3>运行计划</h3><p>只有已发布版本可以通过运行计划影响模拟账户</p></div><span className="section-count">{activePlanCount - activeRetiredPlanCount} 个有效{activeRetiredPlanCount ? ` · ${activeRetiredPlanCount} 个退役` : ''}</span></div><RunPlanList accountId={active.id} plans={allPlans} onToggle={togglePlan} onEdit={plan => setEditingPlanId(plan.id)} onHistory={plan => setHistoryPlanId(plan.id)} /></section>}
          {activeTab === 'ledger' && <section className="panel account-section"><div className="account-section-head"><div><h3>账户流水</h3><p>资金和证券变化的确定性账本</p></div><SafetyCertificateOutlined /></div><div className="account-cash-ledger"><div className="account-cash-row head"><span>时间</span><span>账本事件</span><span>变动金额</span><span>变动后可用资金</span><span>事实来源</span></div>{visibleLedger.map(entry => <div className="account-cash-row" key={entry.id}><span>{entry.time}</span><b>{entry.type}</b><strong className={entry.amount.startsWith('+') ? 'positive' : ''}>{entry.amount}</strong><span>{entry.balance}</span><span className="ledger-source">{entry.source}</span></div>)}{visibleLedger.length === 0 && <div className="domain-empty">这个账户还没有流水</div>}</div></section>}
        </div>
      </section>
    </div>
    {editingPlan && <RunPlanEditor key={`${editingPlan.id}-${editingPlan.revisions[0]?.number}`} plan={editingPlan} accountName={accounts.find(account => account.id === editingPlan.accountId)?.name ?? editingPlan.accountId} releases={releaseOptions[editingPlan.systemId] ?? [{ id: editingPlan.releaseId, version: editingPlan.version, createdAt: '当前绑定' }]} onClose={() => setEditingPlanId(null)} onSave={draft => savePlan(editingPlan, draft)} onRetire={() => retirePlan(editingPlan)} onHistory={() => { setEditingPlanId(null); setHistoryPlanId(editingPlan.id) }} />}
    {historyPlan && <RunPlanHistory plan={historyPlan} onClose={() => setHistoryPlanId(null)} onEdit={() => { setHistoryPlanId(null); if (historyPlan.status !== 'retired') setEditingPlanId(historyPlan.id) }} />}
    {showTicket && <div className="account-drawer-backdrop" onMouseDown={() => setShowTicket(false)}><aside className="account-drawer order-ticket-drawer" role="dialog" aria-modal="true" aria-labelledby="order-ticket-title" onMouseDown={event => event.stopPropagation()}><header><div><span className="eyebrow">用户操作</span><h2 id="order-ticket-title">提交模拟订单</h2><p>{active.name} · 可用资金 {active.cash}</p></div><button className="icon-button" onClick={() => setShowTicket(false)} aria-label="关闭模拟下单"><CloseOutlined /></button></header><div className="drawer-form"><label>标的<input value={ticketInstrument} onChange={event => setTicketInstrument(event.target.value)} /></label><div><label>方向<select value={ticketDirection} onChange={event => setTicketDirection(event.target.value as '买入' | '卖出')}><option>买入</option><option>卖出</option></select></label><label>订单类型<select value={ticketType} onChange={event => setTicketType(event.target.value as '限价单' | '市价单')}><option>限价单</option><option>市价单</option></select></label></div><div><label>数量<input inputMode="numeric" value={ticketQuantity} onChange={event => setTicketQuantity(event.target.value)} /></label><label>限价<input inputMode="decimal" value={ticketLimit} disabled={ticketType === '市价单'} onChange={event => setTicketLimit(event.target.value)} /></label></div></div><section className="order-impact"><h3>预计账户影响</h3><dl><div><dt>{ticketDirection === '买入' ? '预计占用资金' : '预计回笼资金'}</dt><dd>{ticketType === '市价单' ? '撮合后确定' : `¥${Number.isFinite(estimatedAmount) ? estimatedAmount.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : '0'}`}</dd></div><div><dt>成交后预计可用资金</dt><dd>{ticketType === '市价单' ? '撮合后确定' : `¥${remainingCash.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`}</dd></div><div><dt>提交后状态</dt><dd>进入风控队列</dd></div></dl></section><section className="order-risk-check"><h3>提交前检查</h3><span><CheckCircleFilled />模拟账户，未连接真实券商</span><span><CheckCircleFilled />订单先通过账户级风险检查</span>{insufficientCash && <span className="warning"><ExclamationCircleOutlined />预计占用资金超过当前可用资金</span>}</section><footer><button className="secondary-button" onClick={() => setShowTicket(false)}>取消</button><button className="primary-button" disabled={!ticketInstrument.trim() || quantityValue <= 0 || (ticketType === '限价单' && priceValue <= 0) || insufficientCash} onClick={submitTicket}><SafetyCertificateOutlined />提交至风控队列</button></footer></aside></div>}
    {selectedPosition && <div className="account-drawer-backdrop" onMouseDown={() => setSelectedPosition(null)}><aside className="account-drawer position-source-drawer" role="dialog" aria-modal="true" aria-labelledby="position-source-title" onMouseDown={event => event.stopPropagation()}><header><div><span className="eyebrow">持仓来源</span><h2 id="position-source-title">{selectedPosition.name}</h2><p>{selectedPosition.code} · 聚合持仓 {selectedPosition.quantity}</p></div><button className="icon-button" onClick={() => setSelectedPosition(null)} aria-label="关闭持仓来源"><CloseOutlined /></button></header><div className="position-source-summary"><div><span>当前市值</span><b>{selectedPosition.marketValue}</b></div><div><span>浮动盈亏</span><b className={selectedPosition.pnl.startsWith('+') ? 'positive' : 'negative'}>{selectedPosition.pnl}</b></div><div><span>账户权重</span><b>{selectedPosition.weight}</b></div></div><section className="source-lot-section"><h3>来源批次</h3>{selectedPosition.sources.map((source, index) => <div className="source-lot" key={`${source.label}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><div><b>{source.label}</b><small>{source.run}</small></div><strong>{source.quantity}</strong></div>)}</section><div className="source-boundary-note"><SafetyCertificateOutlined /><p>持仓是成交后的聚合事实。查看来源不会改变持仓，任何调整都必须通过新订单和成交完成。</p></div></aside></div>}
    {showCreate && <div className="modal-backdrop" onMouseDown={() => setShowCreate(false)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-account-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={() => setShowCreate(false)} aria-label="关闭创建账户">×</button><div className="eyebrow">模拟账户</div><h2 id="create-account-title">创建独立模拟账本</h2><p>账户不会绑定任何交易系统。创建后可以手动交易，也可以从发布版本建立运行计划。</p><label>账户名称<input value={createName} onChange={event => setCreateName(event.target.value)} /></label><label>初始资金<input inputMode="decimal" value={createCapital} onChange={event => setCreateCapital(event.target.value)} /></label><div className="modal-actions"><button className="secondary-button" onClick={() => setShowCreate(false)}>取消</button><button className="primary-button" disabled={!createName.trim() || !Number.isFinite(capitalValue) || capitalValue <= 0} onClick={createAccount}>创建账户</button></div></div></div>}
  </main>
}

type Instrument = { code: string; name: string; price: string; change: string; watched: boolean; held?: string; note: string }
const seedInstruments: Instrument[] = [
  { code: '600519', name: '贵州茅台', price: '1,486.00', change: '+1.24%', watched: true, held: '趋势主账户 · 100 股', note: '高端白酒，观察量价是否继续修复' },
  { code: '000001', name: '平安银行', price: '11.53', change: '-0.43%', watched: true, held: '趋势主账户 · 1,000 股', note: '等待银行板块强弱确认' },
  { code: '300750', name: '宁德时代', price: '201.68', change: '+2.06%', watched: false, held: '趋势主账户 · 500 股', note: '动力电池景气跟踪' },
  { code: '601318', name: '中国平安', price: '54.22', change: '+0.18%', watched: true, note: '保险板块观察标的' },
]

export function MarketResearchPage({ onOpenAccounts, hidden = false }: { onOpenAccounts: () => void; hidden?: boolean }) {
  const [instruments, setInstruments] = useState(seedInstruments)
  const [query, setQuery] = useState('')
  const [activeCode, setActiveCode] = useState(seedInstruments[0].code)
  const [showNoteHistory, setShowNoteHistory] = useState(false)
  const visible = useMemo(() => instruments.filter(item => {
    const keyword = query.trim()
    return keyword ? `${item.code}${item.name}`.includes(keyword) : item.watched
  }), [instruments, query])
  const active = instruments.find(item => item.code === activeCode) ?? instruments[0]
  const toggleWatch = (code: string) => setInstruments(current => current.map(item => item.code === code ? { ...item, watched: !item.watched } : item))
  const updateNote = (note: string) => setInstruments(current => current.map(item => item.code === active.code ? { ...item, note } : item))

  return <main className="page-shell market-page" hidden={hidden}>
    <div className="page-intro"><div><div className="eyebrow">行情研究</div><h1>研究标的，不混入账户账本</h1><p>行情、自选和研究资料属于用户研究空间；持仓状态只从账户读取并作为标签展示。</p></div><div className="market-search"><SearchOutlined /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索股票、代码或板块" /></div></div>
    <div className="market-strip"><div><span>上证指数</span><b>4,012.36</b><em>+0.42%</em></div><div><span>深证成指</span><b>13,128.44</b><em>+0.76%</em></div><div><span>创业板指</span><b>2,918.30</b><em>+1.12%</em></div><div><span>全市场成交额</span><b>¥1.62 万亿</b><small>截至 10:12</small></div></div>
    <div className="research-layout">
      <section className="panel watchlist-panel"><div className="panel-heading"><div><h2>我的自选</h2><span>用户主动维护的单一关注列表</span></div><span className="section-count">{instruments.filter(item => item.watched).length} 个标的</span></div><div className="instrument-row head"><span>标的</span><span>最新价</span><span>涨跌幅</span><span>关系</span><span /></div>{visible.map(item => <button className={`instrument-row ${active.code === item.code ? 'selected' : ''}`} key={item.code} onClick={() => { setActiveCode(item.code); setShowNoteHistory(false) }}><span><b>{item.name}</b><small>{item.code}</small></span><span>{item.price}</span><em className={item.change.startsWith('+') ? 'positive' : 'negative'}>{item.change}</em><span className="relation-tags">{item.watched && <i><StarFilled />自选</i>}{item.held && <i className="held"><WalletOutlined />持仓</i>}</span><ArrowRightOutlined /></button>)}</section>
      <aside className="instrument-detail panel"><div className="instrument-detail-head"><div><span>{active.code}</span><h2>{active.name}</h2></div><button className={`watch-button ${active.watched ? 'active' : ''}`} onClick={() => toggleWatch(active.code)}>{active.watched ? <StarFilled /> : <StarOutlined />}{active.watched ? '已自选' : '加入自选'}</button></div><div className="instrument-price"><strong>{active.price}</strong><em className={active.change.startsWith('+') ? 'positive' : 'negative'}>{active.change}</em><small>数据截至 10:12:08</small></div><div className="instrument-facts"><div><span>今开</span><b>1,472.20</b></div><div><span>最高</span><b>1,491.80</b></div><div><span>最低</span><b>1,468.00</b></div><div><span>成交额</span><b>31.8 亿</b></div></div>{active.held && <div className="holding-reference"><WalletOutlined /><div><b>账户持仓</b><p>{active.held}</p></div><button onClick={onOpenAccounts}>查看账户 <ArrowRightOutlined /></button></div>}<div className="research-note"><div><b>研究备注</b><span>自动保存</span><button aria-expanded={showNoteHistory} onClick={() => setShowNoteHistory(value => !value)}><EyeOutlined />{showNoteHistory ? '收起历史' : '历史'}</button></div><textarea aria-label={`${active.name}研究备注`} value={active.note} onChange={event => updateNote(event.target.value)} />{showNoteHistory && <div className="research-note-history" role="region" aria-label="研究备注历史"><time>2026-08-28 15:40</time><p>关注量价修复是否能延续到下一个交易周。</p><small>历史版本只读，不覆盖当前备注</small></div>}</div><div className="domain-rule"><CheckCircleFilled /><span><b>这里不会出现“候选股池”</b><small>某次策略产生的候选结果保留在对应运行记录中，可明确加入自选。</small></span></div></aside>
    </div>
  </main>
}
