import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { TrialRunSnapshot, TrialStageSnapshot } from './RunConsole'
import type { Language } from './PrototypeApp'
import {
  ArrowRightOutlined,
  CheckCircleFilled,
  CodeOutlined,
  DownOutlined,
  ExperimentOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  PlayCircleOutlined,
  SafetyCertificateOutlined,
  UpOutlined,
}
from '@ant-design/icons'

type RunSource = '开发试跑' | '生产运行' | '验证实验'
type RecordTab = 'input' | 'trace' | 'output' | 'account'
type TraceKind = '系统' | '模型' | '工具' | '纪律'
type Artifact = {
  id: string
  name: string
  format: string
  kind: string
  size: string
  summary: string
}
export type StageRunRecord = {
  id: string
  time: string
  startedAt: string
  scheduledAt: string
  duration: string
  source: RunSource
  stageId: string
  stageName: string
  sessionId: string
  sessionLabel: string
  sessionType: string
  tradingDate: string
  strategy: string
  trigger: string
  contextSource: string
  contextId: string
  marketAt: string
  account: string
  accountMode: string
  upstream: string
  overrides: string
  runtimeInputs: string
  accountEffect: string
  accountEffectDetail: string
  headline: string
  summary: string
  modelCalls: number
  toolCalls: number
  guardChecks: number
  outputs: Array<{ name: string; type: string; value: string }>
  orders: Array<{ symbol: string; side: string; qty: string; price: string; status: string; at: string }>
  artifacts: Artifact[]
  trace: Array<{ id: string; time: string; kind: TraceKind; title: string; summary: string; detail: string }>
}

const artifactCatalog: Record<string, Artifact[]> = {
  context: [
    { id: 'market-panorama', name: '盘前市场全景.md', format: 'Markdown', kind: '分析文档', size: '186 KB', summary: '市场宽度、成交额、海外市场与主要指数的盘前判断，包含 18 条引用证据。' },
    { id: 'sector-ranking', name: '板块强弱排名.xlsx', format: 'Excel', kind: '数据表', size: '342 KB', summary: '31 个一级行业与 126 个主题板块的强弱、成交额和涨停数量排名。' },
    { id: 'risk-events', name: '风险事件清单.json', format: 'JSON', kind: '结构化数据', size: '48 KB', summary: '今日需要持续跟踪的宏观、公告和个股风险事件，共 23 项。' },
    { id: 'research-pack', name: '重点标的研究包.pdf', format: 'PDF', kind: '研究附件', size: '3.8 MB', summary: '6 个重点标的的公告、新闻与关键价格区间汇总。' },
    { id: 'evidence-index', name: '证据索引.json', format: 'JSON', kind: '证据清单', size: '72 KB', summary: '本阶段所有结论到行情、资讯和工具响应的引用关系。' },
  ],
  signal: [
    { id: 'candidates', name: '候选标的清单.xlsx', format: 'Excel', kind: '数据表', size: '94 KB', summary: '4 个候选标的及板块强度、成交额阈值、失效条件。' },
    { id: 'signal-evidence', name: '信号证据包.json', format: 'JSON', kind: '结构化数据', size: '126 KB', summary: '每个候选信号的工具调用、事实引用与不确定项。' },
    { id: 'order-proposal', name: '订单建议.json', format: 'JSON', kind: '交易建议', size: '18 KB', summary: '买入贵州茅台 100 股，附带价格区间、仓位上限和撤销条件。' },
  ],
  review: [
    { id: 'review-report', name: '运行复核报告.md', format: 'Markdown', kind: '分析文档', size: '214 KB', summary: '逐项比较当日判断、订单建议、成交和收盘结果。' },
    { id: 'deviation', name: '偏差明细.xlsx', format: 'Excel', kind: '数据表', size: '88 KB', summary: '1 项执行偏差与 3 项观察项，按数据、策略和执行分类。' },
    { id: 'improvements', name: '改进建议.json', format: 'JSON', kind: '结构化数据', size: '26 KB', summary: '2 条可进入工作草稿并通过固定案例验证的改进建议。' },
  ],
}

function getArtifacts(stageId: string, prefix: string) {
  const template = artifactCatalog[stageId] ?? artifactCatalog.signal
  return template.map(item => ({ ...item, id: `${prefix}-${item.id}` }))
}

function stageCodeOf(stageId: string) {
  return stageId === 'context' ? 'SCN' : stageId === 'signal' ? 'SIG' : stageId === 'review' ? 'RVW' : 'STG'
}

function runIdTag(tradingDate: string) {
  return tradingDate.replaceAll('-', '').slice(2)
}

function allocateRunId(existingIds: string[], systemCode: string, stageCode: string, tradingDate: string) {
  const prefix = `${systemCode}-${runIdTag(tradingDate)}-${stageCode}-`
  const max = existingIds.reduce((acc, id) => id.startsWith(prefix) ? Math.max(acc, Number(id.slice(prefix.length)) || 0) : acc, 0)
  return `${prefix}${String(max + 1).padStart(3, '0')}`
}

function makeRecord(input: Partial<StageRunRecord> & Pick<StageRunRecord, 'id' | 'stageId' | 'stageName' | 'startedAt' | 'scheduledAt' | 'source' | 'sessionId' | 'sessionLabel' | 'sessionType' | 'tradingDate' | 'headline'>): StageRunRecord {
  const outputs = input.outputs ?? (input.stageId === 'context'
    ? [{ name: '环境判断', type: '结构化结果', value: '偏强，置信度 0.72' }, { name: '风险说明', type: '阶段结果', value: '量能确认不足；高位板块分化' }]
    : input.stageId === 'review'
      ? [{ name: '执行偏差', type: '结构化结果', value: '1 项' }, { name: '改进建议', type: '阶段结果', value: '2 条' }]
      : [{ name: '候选标的', type: '结构化结果', value: '4 个标的' }, { name: '订单建议', type: '交易建议', value: '买入贵州茅台 100 股' }])
  const time = input.time ?? input.startedAt.slice(5, 16).replace('-', ' 月 ').replace(' ', ' 日 ')
  return {
    id: input.id,
    time,
    startedAt: input.startedAt,
    scheduledAt: input.scheduledAt,
    duration: input.duration ?? '38 秒',
    source: input.source,
    stageId: input.stageId,
    stageName: input.stageName,
    sessionId: input.sessionId,
    sessionLabel: input.sessionLabel,
    sessionType: input.sessionType,
    tradingDate: input.tradingDate,
    strategy: input.strategy ?? '发布版 v1.4',
    trigger: input.trigger ?? `自动计划 · ${input.scheduledAt}`,
    contextSource: input.contextSource ?? '运行时实时构建',
    contextId: input.contextId ?? `CTX-${input.id}`,
    marketAt: input.marketAt ?? input.startedAt,
    account: input.account ?? '趋势主账户',
    accountMode: input.accountMode ?? '运行前快照可读',
    upstream: input.upstream ?? (input.stageId === 'context' ? '无前序阶段' : '明确引用同会话前序阶段产物'),
    overrides: input.overrides ?? '不允许覆盖',
    runtimeInputs: input.runtimeInputs ?? '无额外任务参数',
    accountEffect: input.accountEffect ?? '没有账户变化',
    accountEffectDetail: input.accountEffectDetail ?? '账户只作为运行输入；本阶段没有提交订单，账户账本保持不变。',
    headline: input.headline,
    summary: input.summary ?? '本页的结论只是阶段摘要，完整分析内容保存在下方产物文件中。',
    modelCalls: input.modelCalls ?? 1,
    toolCalls: input.toolCalls ?? (input.stageId === 'context' ? 7 : input.stageId === 'signal' ? 8 : 4),
    guardChecks: input.guardChecks ?? 3,
    outputs,
    orders: input.orders ?? [],
    artifacts: input.artifacts ?? getArtifacts(input.stageId, input.id),
    trace: input.trace ?? [
      { id: `${input.id}-trace-1`, time: `${input.scheduledAt}:00.021`, kind: '系统', title: '冻结阶段运行前上下文', summary: `创建 ${input.contextId ?? `CTX-${input.id}`}`, detail: '行情、资讯、账户快照、策略快照和前序产物引用已一起封存。' },
      { id: `${input.id}-trace-2`, time: `${input.scheduledAt}:01.315`, kind: '模型', title: `执行「${input.stageName}」策略`, summary: '模型根据策略动态决定需要查询的数据', detail: '阶段策略、平台工具和输出约定已提交；不展示隐藏推理过程。' },
      { id: `${input.id}-trace-3`, time: `${input.scheduledAt}:04.102`, kind: '工具', title: '按策略调用平台能力', summary: `${input.toolCalls ?? 7} 次工具调用全部成功`, detail: '每次调用的名称、参数、响应、耗时和错误状态均已原样封存。' },
      { id: `${input.id}-trace-4`, time: `${input.scheduledAt}:08.774`, kind: '纪律', title: '检查权限与输出约定', summary: '3 项检查全部通过', detail: '账户权限、订单约束和产物格式检查均通过。' },
    ],
  }
}

const runs: StageRunRecord[] = [
  makeRecord({ id: 'TREND-260901-SIG-001', time: '今天 09:30', stageId: 'signal', stageName: '候选信号生成', startedAt: '2026-09-01 09:30:00', scheduledAt: '09:30', duration: '2 分 46 秒', source: '生产运行', sessionId: 'TS-20260901-TREND-V14-A', sessionLabel: '9 月 1 日 · 趋势主账户', sessionType: '线上交易会话', tradingDate: '2026-09-01', headline: '找到 4 个候选标的，成交 1 条模拟订单', accountEffect: '已写入模拟账户', accountEffectDetail: '生成 1 条模拟订单，经人工确认后成交；资金、持仓和成交记录已更新。', orders: [{ symbol: '贵州茅台', side: '买入', qty: '100 股', price: '1,421.60', status: '全部成交', at: '09:34:12' }] }),
  makeRecord({ id: 'TREND-260901-SCN-001', time: '今天 08:00', stageId: 'context', stageName: '市场环境扫描', startedAt: '2026-09-01 08:00:00', scheduledAt: '08:00', duration: '52 秒', source: '生产运行', sessionId: 'TS-20260901-TREND-V14-A', sessionLabel: '9 月 1 日 · 趋势主账户', sessionType: '线上交易会话', tradingDate: '2026-09-01', headline: '市场环境偏强，但量能确认仍不足', account: '趋势主账户', accountMode: '只读账户快照' }),
  makeRecord({ id: 'TREND-260831-RVW-001', time: '昨天 16:00', stageId: 'review', stageName: '运行结果复核', startedAt: '2026-08-31 16:00:00', scheduledAt: '16:00', duration: '1 分 14 秒', source: '生产运行', sessionId: 'TS-20260831-TREND-V14-A', sessionLabel: '8 月 31 日 · 趋势主账户', sessionType: '线上交易会话', tradingDate: '2026-08-31', headline: '发现 1 项执行偏差，形成 2 条改进建议' }),
  makeRecord({ id: 'TREND-260831-SIG-001', time: '昨天 09:30', stageId: 'signal', stageName: '候选信号生成', startedAt: '2026-08-31 09:30:00', scheduledAt: '09:30', duration: '2 分 12 秒', source: '生产运行', sessionId: 'TS-20260831-TREND-V14-A', sessionLabel: '8 月 31 日 · 趋势主账户', sessionType: '线上交易会话', tradingDate: '2026-08-31', headline: '生成 3 个候选标的，没有提交订单', accountEffectDetail: '信号证据不足，策略只输出观察建议，没有生成订单。' }),
  makeRecord({ id: 'TREND-260831-SCN-001', time: '昨天 08:00', stageId: 'context', stageName: '市场环境扫描', startedAt: '2026-08-31 08:00:00', scheduledAt: '08:00', duration: '48 秒', source: '生产运行', sessionId: 'TS-20260831-TREND-V14-A', sessionLabel: '8 月 31 日 · 趋势主账户', sessionType: '线上交易会话', tradingDate: '2026-08-31', headline: '市场震荡偏弱，保留低仓位观察' }),
  makeRecord({ id: 'TREND-260829-SIG-002', time: '8 月 31 日 17:05', stageId: 'signal', stageName: '候选信号生成', startedAt: '2026-08-31 17:05:10', scheduledAt: '09:30', duration: '8.4 秒', source: '验证实验', sessionId: 'TS-EXP-28-B', sessionLabel: '验证实验 #28 · 草稿组', sessionType: '实验会话', tradingDate: '2026-08-29', headline: '草稿提前识别冲高回落，没有生成订单', strategy: '当前工作草稿 · 候选组', contextSource: '测试案例 CASE-0829', account: '沙盒账户 B', accountMode: '隔离沙盒账户', accountEffect: '仅写入沙盒账户', accountEffectDetail: '实验状态只存在于隔离沙盒账户，不会进入用户模拟账户。' }),
]

// 全量种子运行编号：与试跑分配共用一个 ID 池，保证 系统短名-日期-阶段短名-流水号 全局不撞号。
export const historicalRunIds: string[] = runs.map(run => run.id)

const recordTabs: Array<{ id: RecordTab; label: string; no: string }> = [
  { id: 'input', label: '输入上下文', no: '01' },
  { id: 'trace', label: '执行轨迹', no: '02' },
  { id: 'output', label: '输出与产物', no: '03' },
  { id: 'account', label: '账户影响', no: '04' },
]

function sourceFromTrial(): RunSource {
  return '开发试跑'
}

function buildTrialRecords(snapshot: TrialRunSnapshot): StageRunRecord[] {
  const allocated: string[] = []
  return snapshot.stageRuns.map((stageRun: TrialStageSnapshot) => {
    const id = stageRun.id
    allocated.push(id)
    return makeRecord({
    id,
    time: snapshot.time,
    startedAt: stageRun.startedAt,
    scheduledAt: stageRun.scheduledAt,
    duration: stageRun.duration,
    source: sourceFromTrial(),
    stageId: stageRun.stageId,
    stageName: stageRun.stageName,
    sessionId: snapshot.sessionId,
    sessionLabel: snapshot.sessionLabel,
    sessionType: snapshot.sessionType,
    tradingDate: snapshot.tradingDate,
    strategy: snapshot.strategy,
    trigger: snapshot.mode === 'stage' ? '用户点击开始试跑' : `整套系统试跑 · ${stageRun.scheduledAt}`,
    contextSource: snapshot.contextSource,
    contextId: `${snapshot.contextId}-${stageRun.stageId.toUpperCase()}`,
    marketAt: snapshot.marketAt,
    account: snapshot.account,
    accountMode: snapshot.accountMode,
    upstream: stageRun.stageId === snapshot.stageRuns[0]?.stageId ? snapshot.upstream : `引用 ${allocated[0]} 及同会话已有产物`,
    overrides: snapshot.overrides,
    runtimeInputs: stageRun.runtimeInputs,
    accountEffect: '账户零写入',
    accountEffectDetail: '账户状态只作为冻结输入，所有建议和文件只保存在阶段运行中。',
    headline: stageRun.headline,
    modelCalls: stageRun.modelCalls,
    toolCalls: stageRun.toolCalls,
    outputs: stageRun.outputNames.map(name => ({ name, type: name.includes('建议') || name.includes('依据') ? '交易建议' : '结构化结果', value: name.includes('候选') ? '4 个标的' : '已生成并封存' })),
    artifacts: stageRun.artifactNames.map((name, index) => ({ id: `${id}-artifact-${index}`, name, format: name.split('.').pop()?.toUpperCase() ?? 'FILE', kind: name.includes('报告') || name.includes('全景') ? '分析文档' : '阶段产物', size: `${48 + index * 36} KB`, summary: `由「${stageRun.stageName}」生成，完整内容、来源引用和创建时间已封存。` })),
    })
  })
}

export type CompareWinner = 'base' | 'other' | 'unclear'
export type CompareSideSummary = { label: string; strategy: string; runId: string; headline: string; toolCalls: number; artifactCount: number }
export type CompareResult = {
  id: string
  question: string
  caseName: string
  base: CompareSideSummary
  other: CompareSideSummary
  winner: CompareWinner
  note: string
}

type CompareOption = { value: string; label: string; detail: string }

function previousVersionOf(systemVersion: string) {
  const match = systemVersion.match(/^v(\d+)\.(\d+)$/)
  return match && Number(match[2]) > 1 ? `v${match[1]}.${Number(match[2]) - 1}` : null
}

function compareOptionsFor(baseStrategy: string, systemVersion: string, hasDraft: boolean): CompareOption[] {
  const previous = previousVersionOf(systemVersion)
  return [
    hasDraft && !baseStrategy.includes('草稿') ? { value: 'draft', label: '当前工作草稿', detail: '包含未发布修改' } : null,
    !baseStrategy.includes(systemVersion) ? { value: systemVersion, label: `发布版 ${systemVersion}`, detail: '不可变快照' } : null,
    previous && !baseStrategy.includes(previous) ? { value: previous, label: `发布版 ${previous}`, detail: '更早的不可变快照' } : null,
  ].filter((option): option is CompareOption => option !== null)
}

function compareOutcome(otherValue: string, systemVersion: string): { winner: CompareWinner; note: string; otherHeadline: string; toolDelta: number } {
  if (otherValue === 'draft') return { winner: 'other', note: '草稿在完全相同的输入下减少了无关工具调用，证据组织更完整。', otherHeadline: '输出更谨慎：证据不足的位置改为观察', toolDelta: -3 }
  if (otherValue === systemVersion) return { winner: 'unclear', note: '两版输出方向一致，差异不明显。', otherHeadline: '与基准运行输出一致', toolDelta: 0 }
  return { winner: 'base', note: '更早的版本在同样输入下证据引用不完整；当前版本保持。', otherHeadline: '输出一致 · 证据引用缺失 2 处', toolDelta: 2 }
}

export function verdictText(result: CompareResult) {
  if (result.winner === 'other') return `${result.other.strategy} 在本案例表现更好`
  if (result.winner === 'base') return `${result.base.strategy} 在本案例表现更好`
  return '两版差异不明显'
}

export function RunRecordsPanel({ trialRuns, extraRuns = [], systemCode, systemVersion, hasDraft, onCompare, onRerunCreated, language }: { trialRuns: TrialRunSnapshot[]; extraRuns?: StageRunRecord[]; systemCode: string; systemVersion: string; hasDraft: boolean; onCompare: (result: CompareResult) => void; onRerunCreated?: (run: StageRunRecord) => void; language: Language }) {
  const [compareSetupFor, setCompareSetupFor] = useState<StageRunRecord | null>(null)
  const [activeCompare, setActiveCompare] = useState<CompareResult | null>(null)
  const [comparePair, setComparePair] = useState<CompareResult | null>(null)
  const availableRuns = useMemo(() => {
    const historicalRuns = runs.filter(run => run.id.startsWith(`${systemCode}-`))
    const dynamic = [
      ...extraRuns,
      ...trialRuns.flatMap(buildTrialRecords),
    ]
    const dynamicIds = new Set(dynamic.map(run => run.id))
    return [...dynamic, ...historicalRuns.filter(run => !dynamicIds.has(run.id))]
  }, [trialRuns, extraRuns, systemCode])
  const sessions = useMemo(() => {
    const grouped = new Map<string, StageRunRecord[]>()
    availableRuns.forEach(run => grouped.set(run.sessionId, [...(grouped.get(run.sessionId) ?? []), run]))
    return Array.from(grouped.entries()).map(([id, items]) => ({ id, items: items.sort((a, b) => a.startedAt.localeCompare(b.startedAt)), first: items[0] }))
  }, [availableRuns])
  const [viewMode, setViewMode] = useState<'runs' | 'sessions'>('runs')
  const [selectedId, setSelectedId] = useState(availableRuns[0]?.id ?? '')
  const [selectedSessionId, setSelectedSessionId] = useState(sessions[0]?.id ?? '')
  const [filter, setFilter] = useState<'全部' | RunSource>('全部')
  const [tab, setTab] = useState<RecordTab>('input')
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null)
  const [showRawContext, setShowRawContext] = useState(false)
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null)
  const selected = availableRuns.find(run => run.id === selectedId) ?? availableRuns[0]
  const selectedSession = sessions.find(session => session.id === selectedSessionId) ?? sessions[0]
  const visibleRuns = filter === '全部' ? availableRuns : availableRuns.filter(run => run.source === filter)
  const sessionRuns = selected ? availableRuns.filter(run => run.sessionId === selected.sessionId).sort((a, b) => a.startedAt.localeCompare(b.startedAt)) : []
  const upstreamRun = selected ? sessionRuns[sessionRuns.findIndex(run => run.id === selected.id) - 1] ?? null : null
  const tr = (zh: string, en: string) => language === 'zh' ? zh : en

  const selectRun = (id: string) => {
    setSelectedId(id)
    setExpandedTraceId(null)
    setShowRawContext(false)
    setSelectedArtifactId(null)
  }
  const openRunFromSession = (id: string) => {
    selectRun(id)
    setViewMode('runs')
  }
  const openSessionOfSelected = () => {
    if (!selected) return
    setSelectedSessionId(selected.sessionId)
    setViewMode('sessions')
  }
  const changeFilter = (nextFilter: '全部' | RunSource) => {
    setFilter(nextFilter)
    const nextRuns = nextFilter === '全部' ? availableRuns : availableRuns.filter(run => run.source === nextFilter)
    if (!nextRuns.some(run => run.id === selectedId) && nextRuns[0]) selectRun(nextRuns[0].id)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const tag = (event.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (compareSetupFor || activeCompare) return
      if (viewMode !== 'runs') return
      event.preventDefault()
      const index = visibleRuns.findIndex(run => run.id === selectedId)
      const nextIndex = event.key === 'ArrowDown' ? Math.min(visibleRuns.length - 1, index + 1) : Math.max(0, index - 1)
      if (visibleRuns[nextIndex] && visibleRuns[nextIndex].id !== selectedId) selectRun(visibleRuns[nextIndex].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visibleRuns, selectedId, viewMode, compareSetupFor, activeCompare])

  const startCompare = (base: StageRunRecord, option: CompareOption, question: string) => {
    const outcome = compareOutcome(option.value, systemVersion)
    const compareId = 'CMP-20260901-041'
    const rerunId = allocateRunId(availableRuns.map(run => run.id), systemCode, stageCodeOf(base.stageId), base.tradingDate)
    const rerun = makeRecord({
      id: rerunId,
      time: '刚刚',
      startedAt: '2026-09-01 17:05:12',
      scheduledAt: '立即',
      duration: '9.6 秒',
      source: '验证实验',
      stageId: base.stageId,
      stageName: base.stageName,
      sessionId: compareId,
      sessionLabel: `对比实验 · ${option.label} vs ${base.strategy}`,
      sessionType: '对比实验',
      tradingDate: base.tradingDate,
      strategy: option.label,
      trigger: `用户从 ${base.id} 发起同输入对比`,
      contextSource: base.contextSource,
      contextId: base.contextId,
      marketAt: base.marketAt,
      account: base.account,
      accountMode: `${base.accountMode} · 对比重跑只读`,
      upstream: base.upstream,
      overrides: '与基准运行完全一致，无覆盖',
      runtimeInputs: base.runtimeInputs,
      accountEffect: '没有账户变化',
      accountEffectDetail: '对比重跑只生成判断和产物，不产生用户账户动作。',
      headline: outcome.otherHeadline,
      toolCalls: Math.max(1, base.toolCalls + outcome.toolDelta),
      outputs: base.outputs,
    })
    onRerunCreated?.(rerun)
    const result: CompareResult = {
      id: compareId,
      question: question.trim() || '比较两个策略快照在相同输入下的差异',
      caseName: base.contextSource,
      base: { label: '基准运行', strategy: base.strategy, runId: base.id, headline: base.headline, toolCalls: base.toolCalls, artifactCount: base.artifacts.length },
      other: { label: '同输入重跑', strategy: option.label, runId: rerunId, headline: outcome.otherHeadline, toolCalls: rerun.toolCalls, artifactCount: rerun.artifacts.length },
      winner: outcome.winner,
      note: outcome.note,
    }
    setActiveCompare(result)
    onCompare(result)
    setComparePair(result)
    setCompareSetupFor(null)
  }

  if (!selected || !selectedSession) return <section className="workspace-content run-records-v3">
    <div className="content-heading run-record-heading"><div><div className="eyebrow">{tr('运行记录', 'Run records')}</div><h2>{tr('这套系统还没有阶段运行', 'No stage runs for this system yet')}</h2><p className="content-lead">{tr('完成一次开发试跑，或为发布版本建立运行计划后，记录会出现在这里。', 'Complete a development trial or create a run plan for a release to generate records.')}</p></div><span className="immutable-badge"><SafetyCertificateOutlined />{tr('按交易系统隔离', 'Scoped to this system')}</span></div>
    <div className="run-record-empty"><HistoryOutlined /><b>{tr('暂无可审计记录', 'No auditable records')}</b><span>{tr('其他交易系统的历史不会显示在这里。', 'History from other systems is never shown here.')}</span></div>
  </section>

  return <section className="workspace-content run-records-v3">
    <div className="content-heading run-record-heading"><div><div className="eyebrow">{tr('运行记录', 'Run records')}</div><h2>{tr('一次执行，就是一条阶段运行', 'One execution is one stage run')}</h2><p className="content-lead">{tr('阶段运行是唯一执行记录；交易会话只按交易日、版本和账户组织这些记录。', 'A stage run is the only execution record. Trading sessions only organize runs by day, version and account.')}</p></div><span className="immutable-badge"><SafetyCertificateOutlined />{tr('完成后不可修改', 'Immutable when complete')}</span></div>

    {comparePair && viewMode === 'runs' && <div className="cmp-banner"><b>对比进行中</b><span>{comparePair.base.strategy} vs {comparePair.other.strategy} · {verdictText(comparePair)} · {comparePair.id}</span><button className="cmp-close" aria-label="关闭对比条" onClick={() => setComparePair(null)}>×</button></div>}
    <div className="run-record-toolbar">
      <div className="record-view-switch" aria-label={tr('记录查看方式', 'Record view')}><button className={viewMode === 'runs' ? 'selected' : ''} onClick={() => setViewMode('runs')}><PlayCircleOutlined />{tr('按阶段运行', 'Stage runs')}</button><button className={viewMode === 'sessions' ? 'selected' : ''} onClick={() => setViewMode('sessions')}><HistoryOutlined />{tr('按交易会话', 'Trading sessions')}</button></div>
      {viewMode === 'runs' && <div className="record-filter-bar" aria-label="阶段运行来源">{(['全部', '开发试跑', '生产运行', '验证实验'] as const).map(item => { const count = item === '全部' ? availableRuns.length : availableRuns.filter(run => run.source === item).length; return <button className={filter === item ? 'selected' : ''} disabled={count === 0} key={item} onClick={() => changeFilter(item)}>{item}<span>{count}</span></button> })}</div>}
    </div>

    {viewMode === 'sessions' ? <div className="run-ledger-layout session-ledger-layout">
      <aside className="run-index-panel panel"><div className="run-index-head"><div><h3>交易会话</h3><span>不是运行，只是组织视图</span></div><HistoryOutlined /></div>{sessions.map(session => <button className={session.id === selectedSession.id ? 'selected' : ''} key={session.id} onClick={() => setSelectedSessionId(session.id)}><span className="record-kind-icon kind-session"><HistoryOutlined /></span><span className="record-list-copy"><span>{session.first.sessionType}<time>{session.first.tradingDate}</time></span><b>{session.first.sessionLabel}</b><small>{session.items.length} 条阶段运行</small></span><ArrowRightOutlined /></button>)}</aside>
      <SessionDetail session={selectedSession} onOpenRun={openRunFromSession} />
    </div> : <div className="run-ledger-layout">
      <aside className="run-index-panel panel"><div className="run-index-head"><div><h3>阶段运行索引</h3><span>每一条都可独立审计 · <kbd>↑</kbd><kbd>↓</kbd> 切换</span></div><HistoryOutlined /></div>{visibleRuns.map(run => <button className={run.id === selected.id ? 'selected' : ''} onClick={() => selectRun(run.id)} key={run.id}><span className={`record-kind-icon ${sourceClass(run.source)}`}>{sourceIcon(run.source)}</span><span className="record-list-copy"><span>{run.source}<time>{run.time}</time></span><b>{run.stageName}</b><small>{run.id}</small></span>{comparePair && (comparePair.base.runId === run.id || comparePair.other.runId === run.id) && <span className="pair-chip" title={`对比 ${comparePair.id}`} onClick={event => { event.stopPropagation(); selectRun(comparePair.base.runId === run.id ? comparePair.other.runId : comparePair.base.runId) }}>↔ 对方</span>}<ArrowRightOutlined /></button>)}</aside>

      <div className="run-ledger-detail">
        <div className="panel run-dossier">
          <header className="run-doc-head">
            <div className="doc-line">
              <span className={`record-kind-tag ${sourceClass(selected.source)}`}>{selected.source}</span>
              <h3>{selected.id}</h3>
              <span className="doc-stage">{selected.stageName}</span>
              <strong className="doc-status"><i />{tr('完成', 'Done')}</strong>
              <span className="doc-time">{selected.time} · {tr('耗时', 'took')} {selected.duration}</span>
              <div className="doc-actions"><button className="secondary-button compact" onClick={() => setCompareSetupFor(selected)}><ExperimentOutlined />{tr('对比另一版本', 'Compare another version')}</button></div>
            </div>
            <div className="doc-meta">
              <span>{tr('策略快照', 'Strategy snapshot')} <b>{selected.strategy}</b></span>
              <i />
              <span>{tr('交易会话', 'Session')} <button className="doc-session-link" onClick={openSessionOfSelected}><b>{selected.sessionLabel}</b></button></span>
              <i />
              <span>{tr('触发', 'Trigger')} <b>{selected.trigger}</b></span>
              <span className="doc-lock"><SafetyCertificateOutlined />{tr('记录不可修改', 'Immutable record')}</span>
            </div>
          </header>
          <section className="run-hero">
            <span className="eyebrow">{tr('阶段结论', 'Stage conclusion')}</span>
            <h2>{selected.headline}</h2>
            <p>{selected.summary}</p>
            <div className="hero-row">
              <span className="hero-stat"><b>{selected.modelCalls}</b><span>{tr('模型调用', 'Model calls')}</span></span>
              <i />
              <span className="hero-stat"><b>{selected.toolCalls}</b><span>{tr('工具调用', 'Tool calls')} · {tr('响应封存', 'sealed')}</span></span>
              <i />
              <span className="hero-stat"><b>{selected.artifacts.length}</b><span>{tr('产物文件', 'Artifacts')}</span></span>
              <button className={`hero-account-pill ${selected.accountEffect === '已写入模拟账户' ? 'wrote' : ''}`} onClick={() => setTab('account')}><i />{selected.accountEffect}<ArrowRightOutlined /></button>
            </div>
          </section>
          <nav className="run-detail-tabs" aria-label={tr('阶段运行详情', 'Stage run detail')}>{recordTabs.map(item => <button className={tab === item.id ? 'selected' : ''} key={item.id} onClick={() => setTab(item.id)}><em>{item.no}</em>{item.label}{item.id === 'trace' && <span>{selected.trace.length}</span>}{item.id === 'output' && <span>{selected.outputs.length + selected.artifacts.length}</span>}</button>)}</nav>
          {tab === 'input' && <RunInputContext record={selected} upstreamRun={upstreamRun} showRaw={showRawContext} onToggleRaw={() => setShowRawContext(value => !value)} onSelectRun={selectRun} />}
          {tab === 'trace' && <RunTrace record={selected} expandedId={expandedTraceId} onExpand={id => setExpandedTraceId(current => current === id ? null : id)} />}
          {tab === 'output' && <RunOutputs record={selected} selectedArtifactId={selectedArtifactId} onSelectArtifact={setSelectedArtifactId} />}
          {tab === 'account' && <RunAccountEffect record={selected} />}
        </div>
      </div>
    </div>}

    {compareSetupFor && <CompareSetupModal base={compareSetupFor} systemVersion={systemVersion} hasDraft={hasDraft} onClose={() => setCompareSetupFor(null)} onStart={(option, question) => startCompare(compareSetupFor, option, question)} />}
    {activeCompare && <CompareResultModal result={activeCompare} onClose={() => setActiveCompare(null)} onOpenRun={id => { selectRun(id); setActiveCompare(null) }} />}
  </section>
}

function CompareSetupModal({ base, systemVersion, hasDraft, onClose, onStart }: { base: StageRunRecord; systemVersion: string; hasDraft: boolean; onClose: () => void; onStart: (option: CompareOption, question: string) => void }) {
  const options = compareOptionsFor(base.strategy, systemVersion, hasDraft)
  const [value, setValue] = useState(options[0]?.value ?? '')
  const [question, setQuestion] = useState('')
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-setup-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">版本对比</div><h2 id="compare-setup-title">用另一个版本重跑此案例</h2><p>系统将复用本条记录冻结的输入，让所选版本重跑「{base.stageName}」。两份输入完全相同，差异只能来自策略本身。</p><div className="compare-base-card"><span>基准运行 {base.id}</span><b>{base.strategy} · {base.headline}</b><small>{base.contextSource} · {base.toolCalls} 次工具调用 · {base.artifacts.length} 份产物</small></div><label>和谁比<select value={value} onChange={event => setValue(event.target.value)}>{options.map(option => <option key={option.value} value={option.value}>{option.label} · {option.detail}</option>)}</select></label><label>想验证什么（可选）<input value={question} onChange={event => setQuestion(event.target.value)} placeholder="例如：确认加入无信号分支后，误报是否减少" /></label><div className="compare-note"><InfoCircleOutlined /><span>对比重跑只写入隔离环境，不会修改用户账户；重跑结果会作为一条新的阶段运行保存。</span></div><div className="modal-actions"><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!value} onClick={() => { const option = options.find(item => item.value === value); if (option) onStart(option, question) }}><ExperimentOutlined />开始对比</button></div></div></div>
}

function CompareResultModal({ result, onClose, onOpenRun }: { result: CompareResult; onClose: () => void; onOpenRun: (id: string) => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-result-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="关闭">×</button><div className="eyebrow">对比实验 {result.id}</div><h2 id="compare-result-title">同输入对比完成</h2><p>{result.question} · 案例来源：{result.caseName}</p><div className="compare-columns"><CompareSideCard side={result.base} onOpenRun={onOpenRun} /><CompareSideCard side={result.other} onOpenRun={onOpenRun} highlight={result.winner === 'other'} /></div><div className={`experiment-verdict in-modal ${result.winner === 'unclear' ? 'neutral' : ''}`}>{result.winner === 'unclear' ? <InfoCircleOutlined /> : <CheckCircleFilled />}<div><b>{verdictText(result)}</b><p>{result.note} 该结论链接两侧阶段运行，可逐条打开复核。</p></div></div><div className="modal-actions"><button className="secondary-button" onClick={onClose}>关闭</button><button className="primary-button" onClick={() => onOpenRun(result.other.runId)}>查看重跑记录 <ArrowRightOutlined /></button></div></div></div>
}

function CompareSideCard({ side, onOpenRun, highlight = false }: { side: CompareSideSummary; onOpenRun: (id: string) => void; highlight?: boolean }) {
  return <article className={highlight ? 'compare-side winner' : 'compare-side'}>
    <div className="experiment-branch-title"><span>{side.label}</span><em>{side.strategy}</em></div>
    <strong>{side.headline}</strong>
    <p>{side.toolCalls} 次工具调用 · {side.artifactCount} 份产物</p>
    <button onClick={() => onOpenRun(side.runId)}><FileTextOutlined />{side.runId}</button>
  </article>
}

function sourceClass(source: RunSource) {
  if (source === '生产运行') return 'kind-account'
  if (source === '验证实验') return 'kind-experiment'
  return 'kind-trial'
}

function sourceIcon(source: RunSource) {
  if (source === '生产运行') return <PlayCircleOutlined />
  if (source === '验证实验') return <ExperimentOutlined />
  return <CodeOutlined />
}

function CtxItem({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return <div className="ctx-kv"><span>{label}</span><div>{value}<small>{note}</small></div></div>
}

function SessionDetail({ session, onOpenRun }: { session: { id: string; items: StageRunRecord[]; first: StageRunRecord }; onOpenRun: (id: string) => void }) {
  const artifactCount = session.items.reduce((sum, run) => sum + run.artifacts.length, 0)
  return <div className="session-detail-panel">
    <header className="panel session-identity"><div><span>交易会话</span><h2>{session.first.sessionLabel}</h2><p>{session.id} · {session.first.strategy} · {session.first.sessionType}</p></div><div><strong>{session.items.length}</strong><small>条阶段运行</small><strong>{artifactCount}</strong><small>份产物文件</small></div></header>
    <div className="session-definition-note"><InfoCircleOutlined /><p>这个会话没有被“一次性执行”。下面每个阶段都由自己的时间、事件或用户操作独立触发，只因属于同一交易日、版本和账户而被放在一起。</p></div>
    <section className="panel session-timeline-panel"><div className="record-section-head"><div><h3>{session.first.tradingDate} 运行时间线</h3><p>点击任一阶段，进入它自己的输入、轨迹和产物。</p></div><span>{session.items.length} 条记录</span></div><div className="session-run-timeline">{session.items.map((run, index) => <button key={run.id} onClick={() => onOpenRun(run.id)}><time>{run.scheduledAt}</time><span className="session-timeline-marker"><i />{index < session.items.length - 1 && <em />}</span><div><span>{run.source} · {run.id}</span><b>{run.stageName}</b><p>{run.headline}</p><small>{run.duration} · {run.artifacts.length} 份产物 · {run.accountEffect}</small></div><ArrowRightOutlined /></button>)}</div></section>
  </div>
}

function RunInputContext({ record, upstreamRun, showRaw, onToggleRaw, onSelectRun }: { record: StageRunRecord; upstreamRun: StageRunRecord | null; showRaw: boolean; onToggleRaw: () => void; onSelectRun: (id: string) => void }) {
  return <div className="run-tab-content"><section className="panel input-context-panel">
    <div className="ctx-flow" aria-label="上下文装配"><b>任务</b><i>+</i><b>材料</b><i>+</i><b>规则</b><i>＝</i><span className="frozen">装配冻结 {record.contextId}</span><i>→</i><span>开工后不可改写</span></div>
    <section className="ctx-group"><header><b>任务</b><span>这次要它做什么</span><em>1 项</em></header><div className="single"><CtxItem label="任务参数" value={record.runtimeInputs} note="由用户、触发计划或上游阶段明确提供" /></div></section>
    <section className="ctx-group"><header><b>材料</b><span>它能看到什么</span><em>4 项</em></header><div>
      <CtxItem label="数据来源" value={record.contextSource} note="输入整体取自同一份案例快照，两次运行看到的是同一个世界" />
      <CtxItem label="数据截止" value={record.marketAt} note="只能看到这一刻之前的行情与资讯——防止用未来的数据做当时的判断" />
      <CtxItem label="账户快照" value={record.account} note={`${record.accountMode} · 开工前一瞬的持仓与资金`} />
      {upstreamRun
        ? <CtxItem label="前序阶段产物" value={<button className="ctx-up-link" onClick={() => onSelectRun(upstreamRun.id)}>{upstreamRun.id} ↗</button>} note={`来自「${upstreamRun.stageName}」的输出 · 点击打开那条运行记录`} />
        : <CtxItem label="前序阶段产物" value="无前序阶段" note="本阶段是交易会话的第一个阶段" />}
    </div></section>
    <section className="ctx-group"><header><b>规则</b><span>它按哪套做</span><em>2 项</em></header><div>
      <CtxItem label="执行策略" value={record.strategy} note="提示词与工具说明已随快照保存" />
      <CtxItem label="变量覆盖" value={record.overrides} note="测试时可覆盖个别变量，其余保持原值" />
    </div></section>
    <div className="context-integrity-note"><SafetyCertificateOutlined /><div><b>可以复现本条运行</b><p>平台会按这份装配清单加载完全相同的输入；人工修改任何一项都会形成新的派生编号。对比实验重跑时，复用的正是这份冻结上下文。</p></div><button onClick={onToggleRaw}>{showRaw ? <UpOutlined /> : <EyeOutlined />}{showRaw ? '收起原始上下文' : '查看原始上下文'}</button></div>{showRaw && <pre className="raw-context">{`{
  "stage_run_id": "${record.id}",
  "context_id": "${record.contextId}",
  "market_at": "${record.marketAt}",
  "runtime_inputs": "${record.runtimeInputs}",
  "account": "${record.account}",
  "upstream": "${record.upstream}"
}`}</pre>}</section></div>
}

function RunTrace({ record, expandedId, onExpand }: { record: StageRunRecord; expandedId: string | null; onExpand: (id: string) => void }) {
  return <div className="run-tab-content"><section className="panel trace-ledger-panel"><div className="record-section-head"><div><h3>执行轨迹</h3><p>按顺序保存系统事件、模型消息、工具调用和纪律检查。</p></div><span>{record.trace.length} 个事件</span></div><div className="trace-kind-legend"><span className="system">系统</span><span className="model">模型</span><span className="tool">工具</span><span className="guard">纪律</span></div><div className="trace-event-list">{record.trace.map(event => <button className={expandedId === event.id ? 'expanded' : ''} key={event.id} onClick={() => onExpand(event.id)}><time>{event.time}</time><span className={`trace-kind kind-${event.kind.startsWith('系统') ? 'system' : event.kind.startsWith('模型') ? 'model' : event.kind.startsWith('工具') ? 'tool' : 'guard'}`}>{event.kind}</span><span className="trace-event-copy"><b>{event.title}</b><small>{event.summary}</small>{expandedId === event.id && <p>{event.detail}</p>}</span><span className="trace-event-state"><CheckCircleFilled />成功</span>{expandedId === event.id ? <UpOutlined /> : <DownOutlined />}</button>)}</div></section></div>
}

function artifactIcon(format: string) {
  if (format.toLowerCase().includes('excel') || format.toLowerCase().includes('xlsx')) return <FileExcelOutlined />
  if (format.toLowerCase().includes('pdf')) return <FilePdfOutlined />
  return <FileTextOutlined />
}

function RunOutputs({ record, selectedArtifactId, onSelectArtifact }: { record: StageRunRecord; selectedArtifactId: string | null; onSelectArtifact: (id: string) => void }) {
  const selectedArtifact = record.artifacts.find(item => item.id === selectedArtifactId) ?? record.artifacts[0]
  const [previewOpen, setPreviewOpen] = useState(false)
  return <div className="run-tab-content">
    <section className="panel run-output-panel"><div className="record-section-head"><div><h3>结构化输出</h3><p>供后续阶段或账户动作读取的机器可读结果。</p></div><span>{record.outputs.length} 项</span></div><div className="output-ledger-row head"><span>输出名称</span><span>类型</span><span>值或摘要</span><span>保存位置</span></div>{record.outputs.map(output => <div className="output-ledger-row" key={output.name}><b>{output.name}</b><em>{output.type}</em><span>{output.value}</span><small>{record.id}</small></div>)}</section>
    <section className="panel artifact-browser"><div className="record-section-head"><div><h3>产物文件</h3><p>阶段可以产出任意数量的文档、数据表和证据包。</p></div><span>{record.artifacts.length} 份</span></div><div className="artifact-browser-body"><nav>{record.artifacts.map(artifact => <button className={artifact.id === selectedArtifact.id ? 'selected' : ''} key={artifact.id} onClick={() => { onSelectArtifact(artifact.id); setPreviewOpen(false) }}><span>{artifactIcon(artifact.format)}</span><div><b>{artifact.name}</b><small>{artifact.kind} · {artifact.size}</small></div><ArrowRightOutlined /></button>)}</nav><article><span>{artifactIcon(selectedArtifact.format)}</span><div><small>{selectedArtifact.kind} · {selectedArtifact.format} · {selectedArtifact.size}</small><h3>{selectedArtifact.name}</h3><p>{selectedArtifact.summary}</p><dl><div><dt>所属阶段运行</dt><dd>{record.id}</dd></div><div><dt>创建时间</dt><dd>{record.startedAt}</dd></div><div><dt>证据状态</dt><dd><CheckCircleFilled />来源引用完整</dd></div></dl><button onClick={() => setPreviewOpen(true)}><EyeOutlined />预览文件内容</button></div></article></div></section>
    {previewOpen && <div className="modal-backdrop" onMouseDown={() => setPreviewOpen(false)}><div className="modal artifact-preview-modal" role="dialog" aria-modal="true" aria-labelledby="artifact-preview-title" onMouseDown={event => event.stopPropagation()}><button className="modal-close" aria-label="关闭产物预览" onClick={() => setPreviewOpen(false)}>×</button><div className="eyebrow">只读产物</div><h2 id="artifact-preview-title">{selectedArtifact.name}</h2><p>{record.id} · {selectedArtifact.format} · {selectedArtifact.size}</p><div className="artifact-preview-content"><span>内容摘要</span><p>{selectedArtifact.summary}</p><dl><div><dt>来源策略</dt><dd>{record.strategy}</dd></div><div><dt>输入上下文</dt><dd>{record.contextId}</dd></div><div><dt>不可变状态</dt><dd>原始产物已封存</dd></div></dl></div><div className="modal-actions"><button className="primary-button" onClick={() => setPreviewOpen(false)}>完成</button></div></div></div>}
  </div>
}

function RunAccountEffect({ record }: { record: StageRunRecord }) {
  const wrote = record.accountEffect === '已写入模拟账户'
  const sandbox = record.accountEffect === '仅写入沙盒账户'
  return <div className="run-tab-content"><section className="panel account-effect-panel">
    <div className={`acct-answer ${wrote ? 'wrote' : sandbox ? 'sandbox' : 'none'}`}>
      <b><i />{wrote ? `这次运行动了账户：成交 ${record.orders.length} 条订单` : sandbox ? '这次运行只写进沙盒账户' : '这次运行没有动账户'}</b>
      <p>{wrote
        ? `订单由本阶段生成，经你人工确认后提交成交；资金、持仓和成交记录已更新到「${record.account}」。`
        : sandbox
          ? `试跑和实验的结果只存在于隔离的沙盒账户，你的模拟账户（资金、持仓、账本）保持不变。`
          : '这个阶段只生成判断、建议和文件；账户里的资金和持仓分毫未动。'}</p>
    </div>
    {wrote && record.orders.map(order => <div className="acct-order" key={order.symbol}>
      <span className={`acct-side ${order.side === '买入' ? 'buy' : 'sell'}`}>{order.side}</span>
      <div className="acct-order-copy"><b>{order.symbol} · {order.qty}</b><small>成交价 {order.price} · {order.status} · {order.at}</small></div>
      <span className="acct-order-src">来源 {record.id}</span>
    </div>)}
    <div className="acct-why"><InfoCircleOutlined /><p>{wrote
      ? <>为什么能动账户：这条记录来自<b>发布版 {record.strategy}</b> 的自动运行，只有这类运行可以产生真实订单；开发试跑和对比实验永远不会。</>
      : sandbox
        ? <>为什么不写入你的账户：本条是<b>{record.source}</b>，按平台规则，只有发布版本的自动运行可以产生真实订单。</>
        : <>这个阶段（{record.stageName}）的职责不包含下单：{record.accountEffectDetail}</>}</p></div>
    <div className="acct-proof"><SafetyCertificateOutlined /><p>{wrote
      ? `这笔成交已写进账户账本；账本里的每一笔都能反向找到产生它的阶段运行，从账户页也能回到这条记录。`
      : '账户账本不会为这条记录产生任何条目。'}</p></div>
  </section></div>
}
