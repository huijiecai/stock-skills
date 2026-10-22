import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Language, StageRuntimeParameter } from './PrototypeApp'
import {
  ArrowRightOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CodeOutlined,
  DatabaseOutlined,
  EditOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  MessageOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  WalletOutlined,
} from '@ant-design/icons'

export type TrialMode = 'stage' | 'system'
export type TrialStageSnapshot = {
  id: string
  stageId: string
  stageName: string
  scheduledAt: string
  startedAt: string
  duration: string
  headline: string
  outputNames: string[]
  artifactNames: string[]
  modelCalls: number
  toolCalls: number
  runtimeInputs: string
}
export type TrialRunSnapshot = {
  id: string
  systemId: string
  strategySnapshotId: string
  strategySnapshotKind: 'draft_revision' | 'release'
  contextSnapshotId: string
  modelConfigId: string
  toolsetVersion: string
  accountSnapshotId?: string
  mode: TrialMode
  sessionId: string
  sessionLabel: string
  sessionType: string
  tradingDate: string
  time: string
  startedAt: string
  duration: string
  strategy: string
  target: string
  targetType: string
  contextSource: string
  contextId: string
  marketAt: string
  account: string
  accountMode: string
  upstream: string
  overrides: string
  headline: string
  stageNames: string[]
  outputNames: string[]
  modelCalls: number
  toolCalls: number
  runtimeInputs: string
  stageRuns: TrialStageSnapshot[]
}

type StrategySource = 'draft' | 'release' | 'previous'
type ContextSource = 'current' | 'history'
type RunState = 'idle' | 'running' | 'completed' | 'stale'
type OverrideKey = 'cash' | 'position' | 'upstream'
type StageOption = {
  id: string
  code?: string
  name: string
  description: string
  prompt: string
  publishedPrompt?: string
  previousPrompt?: string
  editStatus?: string
  outputs: Array<{ label: string }>
  runtimeParameters: StageRuntimeParameter[]
  lastRun: string
}

type RunConsoleProps = {
  systemId: string
  systemCode: string
  releaseId?: string
  systemVersion: string
  hasDraft: boolean
  accounts: Array<{ id: string; name: string; equity: string; positionCount: number }>
  stages: StageOption[]
  activeStageId: string
  onSelectStage: (id: string) => void
  mode: TrialMode
  onModeChange: (mode: TrialMode) => void
  onOpenStrategy: () => void
  onOpenRecords: () => void
  onOpenStages?: () => void
  onCompleted: (snapshot: TrialRunSnapshot) => void
  language: Language
  existingRunIds?: string[]
}

const historyRuns = [
  { systemCode: 'TREND', id: 'TREND-260829-SIG-001', label: '8 月 29 日 09:30', tradingDate: '2026-08-29', stageId: 'signal', stage: '候选信号生成', version: 'v1.3', account: '趋势主账户', detail: '运行前完整上下文与上游文件已封存' },
  { systemCode: 'TREND', id: 'TREND-260828-RVW-001', label: '8 月 28 日 16:00', tradingDate: '2026-08-28', stageId: 'review', stage: '运行结果复核', version: 'v1.4', account: '趋势主账户', detail: '包含持仓、成交与 6 份盘中产物' },
  { systemCode: 'TREND', id: 'TREND-260821-SCN-001', label: '8 月 21 日 08:00', tradingDate: '2026-08-21', stageId: 'context', stage: '市场环境扫描', version: 'v1.3', account: '不使用账户', detail: '极端波动日盘前上下文' },
]

const historySessions = [
  { systemCode: 'TREND', id: 'TS-20260829-TREND-V14-A', label: '8 月 29 日 · 趋势主账户', tradingDate: '2026-08-29', account: '趋势主账户', detail: '包含 3 个阶段各自封存的行情、账户和文件输入' },
  { systemCode: 'TREND', id: 'TS-20260821-TREND-V14-A', label: '8 月 21 日 · 趋势主账户', tradingDate: '2026-08-21', account: '趋势主账户', detail: '组合回撤接近上限，3 个阶段输入完整' },
  { systemCode: 'TREND', id: 'TS-20260812-TREND-V13-NOACC', label: '8 月 12 日 · 无账户', tradingDate: '2026-08-12', account: '不使用账户', detail: '缩量震荡，包含 2 个阶段输入和全部上游文件' },
]

const modeMeta: Record<TrialMode, { title: string; english: string; detail: string }> = {
  stage: { title: '当前阶段', english: 'Current Stage', detail: '只运行选中的一个阶段' },
  system: { title: '整套系统', english: 'Entire System', detail: '阶段完成后立即运行下一阶段，直到全部完成' },
}
const modeMetaEn: Record<TrialMode, { title: string; english: string; detail: string }> = {
  stage: { title: 'Current stage', english: 'Current Stage', detail: 'Run only the selected stage' },
  system: { title: 'Entire system', english: 'Entire System', detail: 'Run every stage immediately in sequence' },
}

export function artifactsFor(stageId: string) {
  if (stageId === 'context') return ['盘前市场全景.md', '板块强弱排名.xlsx', '风险事件清单.json', '重点标的研究包.pdf', '证据索引.json']
  if (stageId === 'review') return ['运行复核报告.md', '偏差明细.xlsx', '改进建议.json']
  return ['候选标的清单.xlsx', '信号证据包.json', '订单建议.json']
}

export function RunConsole({ systemId, systemCode, releaseId, systemVersion, hasDraft, accounts, stages, activeStageId, onSelectStage, mode, onModeChange, onOpenStrategy, onOpenRecords, onOpenStages, onCompleted, language, existingRunIds = [] }: RunConsoleProps) {
  const [strategySource, setStrategySource] = useState<StrategySource>(hasDraft ? 'draft' : 'release')
  const [contextSource, setContextSource] = useState<ContextSource>('current')
  const [historyRunId, setHistoryRunId] = useState(historyRuns[0]?.id ?? '')
  const [historySessionId, setHistorySessionId] = useState(historySessions[0]?.id ?? '')
  const [accountSource, setAccountSource] = useState('none')
  const [showOverrides, setShowOverrides] = useState(false)
  const [overrides, setOverrides] = useState<Record<OverrideKey, boolean>>({ cash: false, position: false, upstream: false })
  const [cash, setCash] = useState('300,000')
  const [position, setPosition] = useState('贵州茅台 100 股')
  const [upstream, setUpstream] = useState('保持基础上下文中的结果')
  const [runState, setRunState] = useState<RunState>('idle')
  const [progress, setProgress] = useState(0)
  const [runtimeValues, setRuntimeValues] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState(false)

  const selectedStageIndex = Math.max(0, stages.findIndex(stage => stage.id === activeStageId))
  const selectedStage = stages[selectedStageIndex] ?? stages[0]
  const accountOptions = useMemo<Record<string, { name: string; detail: string }>>(() => ({
    none: { name: '不使用账户', detail: '策略看不到资金、持仓和历史成交' },
    ...Object.fromEntries(accounts.map(account => [account.id, { name: account.name, detail: `复制只读快照 · 权益 ${account.equity} · ${account.positionCount ? `${account.positionCount} 个持仓` : '无持仓'}` }])),
  }), [accounts])
  const previousVersion = useMemo(() => {
    const match = systemVersion.match(/^v(\d+)\.(\d+)$/)
    return match && Number(match[2]) > 1 ? `v${match[1]}.${Number(match[2]) - 1}` : null
  }, [systemVersion])
  const systemHistoryRuns = historyRuns.filter(run => run.systemCode === systemCode)
  const systemHistorySessions = historySessions.filter(session => session.systemCode === systemCode)
  const compatibleHistoryRuns = systemHistoryRuns.filter(run => run.stageId === selectedStage?.id)
  const historyRun = compatibleHistoryRuns.find(run => run.id === historyRunId) ?? compatibleHistoryRuns[0]
  const historySession = systemHistorySessions.find(item => item.id === historySessionId) ?? systemHistorySessions[0]
  const accountOption = accountOptions[accountSource] ?? accountOptions.none
  const overrideCount = Object.values(overrides).filter(Boolean).length
  const changedStageCount = stages.filter(stage => stage.editStatus === '未发布修改').length
  const selectedStageChanged = selectedStage?.editStatus === '未发布修改'
  const includedStages = mode === 'stage' ? (selectedStage ? [selectedStage] : []) : stages
  const modeLabel = (language === 'zh' ? modeMeta : modeMetaEn)[mode]
  const localizedModeMeta = language === 'zh' ? modeMeta : modeMetaEn
  const tr = (zh: string, en: string) => language === 'zh' ? zh : en
  const targetLabel = mode === 'stage' ? selectedStage?.name ?? tr('未选择阶段', 'No stage selected') : `${modeLabel.title} · ${stages.length} ${tr('个阶段', 'stages')}`
  const draftDetail = mode === 'stage'
    ? selectedStageChanged ? `本阶段有未发布修改 · 基于 ${systemVersion}` : `本阶段与发布版 ${systemVersion} 一致`
    : `${changedStageCount} 个阶段有未发布修改 · 基于 ${systemVersion}`
  const strategyLabel = strategySource === 'draft' ? `当前工作草稿 · ${mode === 'stage' ? selectedStageChanged ? '本阶段有修改' : '本阶段未修改' : `${changedStageCount} 处修改`}` : strategySource === 'release' ? `发布版 ${systemVersion}` : `上一发布版 ${previousVersion}`
  const promptPreview = strategySource === 'draft'
    ? selectedStage?.prompt
    : strategySource === 'previous'
      ? selectedStage?.previousPrompt ?? selectedStage?.publishedPrompt ?? selectedStage?.prompt
      : selectedStage?.publishedPrompt ?? selectedStage?.prompt
  const contextLabel = contextSource === 'current'
    ? tr('当前数据 · 点击运行时冻结', 'Current data · frozen when the run starts')
    : mode === 'stage' ? historyRun ? `${historyRun.label} · ${historyRun.stage}` : '没有该阶段的兼容历史记录' : historySession ? `${historySession.label} · ${tr('历史交易会话', 'historical trading session')}` : tr('没有可复现的历史交易会话', 'No historical session available')
  const accountLabel = contextSource === 'history' ? (mode === 'stage' ? historyRun?.account ?? '不使用账户' : historySession?.account ?? '不使用账户') : accountOption.name
  const upstreamLabel = useMemo(() => {
    if (mode === 'system') return '本次前一阶段的新输出'
    if (selectedStageIndex === 0) return '无前序阶段'
    if (contextSource === 'history') return `随历史运行加载「${stages[selectedStageIndex - 1]?.name}」输出`
    return `${stages[selectedStageIndex - 1]?.name} · 最近成功输出`
  }, [contextSource, mode, selectedStageIndex, stages])
  const parameterStages = includedStages.filter(stage => stage.runtimeParameters.length > 0)
  const parameterKey = (stageId: string, parameterId: string) => `${stageId}:${parameterId}`
  const parameterValue = (stageId: string, parameter: StageRuntimeParameter) => runtimeValues[parameterKey(stageId, parameter.id)] ?? parameter.defaultValue ?? ''
  const runtimeInputSummary = includedStages.flatMap(stage => stage.runtimeParameters.map(parameter => {
    const value = parameterValue(stage.id, parameter)
    return value ? `${stage.name} / ${parameter.label}: ${value}` : null
  })).filter(Boolean).join('；') || tr('无额外任务参数', 'No additional task parameters')
  const missingRequired = includedStages.some(stage => stage.runtimeParameters.some(parameter => parameter.required && !parameterValue(stage.id, parameter).trim()))
  const invalidateResult = () => {
    if (runState === 'completed') setRunState('stale')
  }
  const changeConfig = (change: () => void) => {
    if (runState === 'running') return
    change()
    invalidateResult()
  }
  const selectMode = (nextMode: TrialMode) => changeConfig(() => {
    onModeChange(nextMode)
    setContextSource('current')
  })
  const toggleOverride = (key: OverrideKey) => changeConfig(() => setOverrides(current => ({ ...current, [key]: !current[key] })))
  const clearOverrides = () => changeConfig(() => {
    setOverrides({ cash: false, position: false, upstream: false })
    setShowOverrides(false)
  })
  const editConfig = () => {
    if (runState === 'running') return
    setEditing(true)
    if (runState === 'completed') setRunState('stale')
  }
  const focusSection = (id: string) => {
    if (runState !== 'idle' && !editing) editConfig()
    window.setTimeout(() => {
      const el = document.getElementById(id)
      if (!el) return
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      el.classList.add('flash')
      window.setTimeout(() => el.classList.remove('flash'), 900)
    }, runState === 'idle' || editing ? 0 : 80)
  }

  const startRun = () => {
    if (!selectedStage || runState === 'running' || (contextSource === 'history' && ((mode === 'stage' && !historyRun) || (mode === 'system' && !historySession)))) return
    setEditing(false)
    setRunState('running')
    setProgress(1)
    window.setTimeout(() => setProgress(2), 420)
    window.setTimeout(() => setProgress(3), 850)
    window.setTimeout(() => {
      const tradingDate = contextSource === 'history' ? (mode === 'stage' ? historyRun!.tradingDate : historySession!.tradingDate) : '2026-09-01'
      const compactDate = tradingDate.replaceAll('-', '').slice(2)
      // 与历史记录、对比重跑共用同一个编号池：按 系统短名-日期-阶段短名 扫描最大流水号后 +1，多次分配互不撞号。
      const allocatedIds = [...existingRunIds]
      const allocate = (stageCode: string) => {
        const prefix = `${systemCode}-${compactDate}-${stageCode}-`
        const max = allocatedIds.reduce((acc, id) => id.startsWith(prefix) ? Math.max(acc, Number(id.slice(prefix.length)) || 0) : acc, 0)
        const id = `${prefix}${String(max + 1).padStart(3, '0')}`
        allocatedIds.push(id)
        return id
      }
      const contextSnapshotId = contextSource === 'history' ? `CTX-${mode === 'stage' ? historyRun!.id : historySession!.id}` : `CTX-${systemCode}-${compactDate}-RUN`
      const strategySnapshotId = strategySource === 'draft' ? `draft-${systemId}-revision-current` : strategySource === 'release' ? releaseId ?? `release-${systemId}-missing` : `release-${systemId}-${previousVersion}`
      const stageRuns = includedStages.map((stage, index): TrialStageSnapshot => {
        const id = allocate(stage.code ?? 'STG')
        return {
        id,
        stageId: stage.id,
        stageName: stage.name,
        scheduledAt: mode === 'system' ? `顺序 ${index + 1}` : '立即',
        startedAt: `2026-09-01 10:42:${String(8 + index * 7).padStart(2, '0')}`,
        duration: `${6 + index * 3}.${index + 2} 秒`,
        headline: getStageConclusion(stage.id),
        outputNames: stage.outputs.map(output => output.label),
        artifactNames: artifactsFor(stage.id),
        modelCalls: 1,
        toolCalls: stage.id === 'context' ? 7 : stage.id === 'signal' ? 8 : 4,
        runtimeInputs: stage.runtimeParameters.map(parameter => `${parameter.label}: ${parameterValue(stage.id, parameter) || '未填写'}`).join('；') || '无',
      }})
      const sessionSequence = Number(stageRuns[0]?.id.split('-').at(-1)) ?? 1
      const sessionId = `TB-${systemCode}-${compactDate}-${String(sessionSequence).padStart(3, '0')}-${mode.toUpperCase()}`
      setRunState('completed')
      requestAnimationFrame(() => document.getElementById('trial-result-panel')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
      onCompleted({
        id: stageRuns[0]?.id ?? `${systemCode}-${compactDate}-STG-000`,
        systemId,
        strategySnapshotId,
        strategySnapshotKind: strategySource === 'draft' ? 'draft_revision' : 'release',
        contextSnapshotId,
        modelConfigId: 'model-config-deepseek-v3-20260901',
        toolsetVersion: 'astock-toolset-v1',
        accountSnapshotId: accountSource === 'none' && contextSource === 'current' ? undefined : `account-snapshot-${contextSource === 'history' ? 'historical' : accountSource}-${compactDate}`,
        mode,
        sessionId,
        sessionLabel: mode === 'stage' ? `${selectedStage.name} · 开发试跑` : '整套系统试跑 · 立即串行',
        sessionType: '开发会话',
        tradingDate,
        time: '刚刚',
        startedAt: stageRuns[0]?.startedAt ?? '2026-09-01 10:42:08',
        duration: stageRuns.length === 1 ? stageRuns[0].duration : `${stageRuns.length * 7}.8 秒`,
        strategy: strategyLabel,
        target: targetLabel,
        targetType: mode === 'stage' ? '单个阶段' : `${stageRuns.length} 个独立阶段运行`,
        contextSource: contextLabel,
        contextId: contextSnapshotId,
        marketAt: contextSource === 'history' ? (mode === 'stage' ? historyRun!.label : historySession!.label) : '2026-09-01 10:42:08',
        account: accountLabel,
        accountMode: contextSource === 'history' ? '随历史上下文只读加载' : accountOption.detail,
        upstream: upstreamLabel,
        overrides: overrideCount ? `${overrideCount} 项局部覆盖` : '无',
        headline: mode === 'stage' ? stageRuns[0].headline : `${stageRuns.length} 个阶段均完成，产物传递正常`,
        stageNames: stageRuns.map(run => run.stageName),
        outputNames: stageRuns.flatMap(run => run.outputNames),
        modelCalls: stageRuns.reduce((sum, run) => sum + run.modelCalls, 0),
        toolCalls: stageRuns.reduce((sum, run) => sum + run.toolCalls, 0),
        runtimeInputs: runtimeInputSummary,
        stageRuns,
      })
    }, 1280)
  }

  if (stages.length === 0) return <section className="workspace-content trial-workspace-v2">
    <div className="content-heading trial-heading-v2">
      <div><div className="eyebrow">{tr('策略试跑', 'Trials')}</div><h2>{tr('还没有可以试跑的阶段', 'No stages to run yet')}</h2><p className="content-lead">{tr('试跑针对具体阶段；先在阶段编排里创建阶段并编写策略。', 'Trials run concrete stages. Create a stage first.')}</p></div>
      <span className="trial-safety-badge"><SafetyCertificateOutlined />{tr('账户零写入', 'No account writes')}</span>
    </div>
    <div className="stage-empty"><PlayCircleOutlined /><strong>这套系统还没有阶段</strong><p>先创建阶段并写好策略指令，再回来试跑。</p><button className="primary-button" onClick={onOpenStages}><PlusOutlined />去阶段编排创建阶段</button></div>
  </section>

  return <section className="workspace-content trial-workspace-v2">
    <div className="content-heading trial-heading-v2">
      <div><div className="eyebrow">{tr('策略试跑', 'Trials')}</div><h2>{tr('先选试跑范围，再选择测试输入', 'Choose the run scope, then choose test input')}</h2><p className="content-lead">{tr('使用冻结输入检查策略结果，不会修改用户账户。', 'Check strategy results with frozen inputs without changing the user account.')}</p></div>
      <span className="trial-safety-badge"><SafetyCertificateOutlined />{tr('账户零写入', 'No account writes')}</span>
    </div>

    {(runState === 'idle' || editing) && <>
    <div className="trial-run-bar" id="trial-sec-scope">
      <span className="run-bar-label">{tr('试跑范围', 'Scope')}</span>
      <div className="run-bar-seg" aria-label={tr('试跑范围', 'Run scope')}>
        <button className={mode === 'stage' ? 'on' : ''} disabled={runState === 'running'} onClick={() => selectMode('stage')}>{localizedModeMeta.stage.title}</button>
        <button className={mode === 'system' ? 'on' : ''} disabled={runState === 'running'} onClick={() => selectMode('system')}>{localizedModeMeta.system.title}<span className="trial-scope-help" title={tr('定时、事件和条件触发只在发布版本的自动运行中生效。', 'Time, event and condition triggers apply only to automatic runs of published versions.')} aria-label={tr('查看自动触发规则', 'About automatic triggers')}><InfoCircleOutlined /></span></button>
      </div>
      <div className="run-bar-track">
        {stages.map((stage, index) => <span className="run-bar-node-wrap" key={stage.id}>
          <button className={`run-bar-node ${mode === 'stage' && stage.id === selectedStage?.id ? 'on' : ''}`} disabled={runState === 'running' || mode !== 'stage'} title={`${mode !== 'stage' ? tr('整套模式下按 01→02→03 顺序立即执行，无需选择', 'Stages run in order in entire-system mode') + ' · ' : ''}${tr('最近运行', 'Last run')}：${stage.lastRun}`} onClick={() => changeConfig(() => onSelectStage(stage.id))}>
            <span className="no">{String(index + 1).padStart(2, '0')}</span>{stage.name}{stage.code && <em className="stage-code-chip" title={tr('阶段短名 · 用于运行编号', 'Stage code · used in run IDs')}>{stage.code}</em>}
            <em className={strategySource === 'draft' && stage.editStatus === '未发布修改' ? 'rb-badge draft' : 'rb-badge same'}>{strategySource === 'draft' ? (stage.editStatus === '未发布修改' ? '草稿已改' : '与草稿一致') : strategySource === 'release' ? `与 ${systemVersion} 一致` : `与 ${previousVersion} 一致`}</em>
          </button>
          {index < stages.length - 1 && <span className="run-bar-arrow">→</span>}
        </span>)}
      </div>
    </div>

    <div className="trial-workbench-grid">
      <div className="trial-config-stack">
        <section className="panel trial-config-panel" id="trial-sec-snapshot">
          <div className="trial-section-title"><span>A</span><div><h3>策略快照</h3><p>所有阶段都使用同一次冻结的草稿或发布版本</p></div></div>
          <div className="trial-source-switch">
            <SourceButton selected={strategySource === 'draft'} disabled={!hasDraft || runState === 'running'} icon={<CodeOutlined />} title="当前工作草稿" detail={hasDraft ? draftDetail : '当前没有未发布修改'} onClick={() => changeConfig(() => setStrategySource('draft'))} />
            <SourceButton selected={strategySource === 'release'} disabled={!releaseId || runState === 'running'} icon={<SafetyCertificateOutlined />} title={releaseId ? `发布版 ${systemVersion}` : '还没有发布版本'} detail={releaseId ? '不可变的正式快照' : '首次发布后才可选择'} onClick={() => changeConfig(() => setStrategySource('release'))} />
            {previousVersion && <SourceButton selected={strategySource === 'previous'} disabled={runState === 'running'} icon={<HistoryOutlined />} title={`上一发布版 ${previousVersion}`} detail="更早的不可变快照，用于版本对照" onClick={() => changeConfig(() => setStrategySource('previous'))} />}
          </div>
          <div className="trial-strategy-preview">
            <div className="trial-strategy-preview-head"><span><MessageOutlined />执行策略</span><button onClick={onOpenStrategy}><EditOutlined />查看修改</button></div>
            {mode === 'stage' ? <><strong>{selectedStage?.name}</strong><p>{promptPreview}</p></> : <div className="trial-system-strategy"><strong>本次冻结同一份系统策略快照</strong><div>{stages.map((stage, index) => <span key={stage.id}><i>{index + 1}</i>{stage.name}{strategySource === 'draft' && stage.editStatus === '未发布修改' && <em>已修改</em>}</span>)}</div></div>}
          </div>
        </section>

        {parameterStages.length > 0 && <section className="panel trial-config-panel trial-parameter-panel" id="trial-sec-params">
          <div className="trial-section-title"><span>B</span><div><h3>{tr('运行前补充', 'Run input')}</h3><p>{tr('只显示阶段作者明确要求或允许补充的内容', 'Only fields explicitly defined by the stage author appear here')}</p></div></div>
          <div className="runtime-parameter-note"><InfoCircleOutlined /><p>{mode === 'stage' ? tr('填写内容只作用于本次运行，并随输入上下文一起保存；没有配置补充项的阶段会直接运行。', 'Values apply only to this run and are preserved with its input context. Stages without configured fields run directly.') : tr('每项补充只交给对应阶段；没有配置补充项的阶段会直接运行。', 'Each value is delivered only to its stage; stages without configured fields run directly.')}</p></div>
          <div className="runtime-parameter-groups">{parameterStages.map(stage => <section key={stage.id}><div className="runtime-parameter-stage"><b>{stage.name}</b><small>{stage.runtimeParameters.length} {tr('项运行前补充', 'run input fields')}</small></div><div className="runtime-parameter-grid">{stage.runtimeParameters.map(parameter => <label key={parameter.id}><span>{parameter.label}{parameter.required && <em>{tr('必填', 'Required')}</em>}</span>{parameter.help && <small className="runtime-parameter-help">{parameter.help}</small>}{parameter.type === 'select' ? <select value={parameterValue(stage.id, parameter)} disabled={runState === 'running'} onChange={event => changeConfig(() => setRuntimeValues(current => ({ ...current, [parameterKey(stage.id, parameter.id)]: event.target.value })))}><option value="">{parameter.placeholder}</option>{parameter.options?.map(option => <option key={option}>{option}</option>)}</select> : <><input type={parameter.type === 'date' ? 'date' : 'text'} list={parameter.type === 'security' ? `security-options-${stage.id}` : parameter.type === 'sector' ? `sector-options-${stage.id}` : undefined} value={parameterValue(stage.id, parameter)} disabled={runState === 'running'} placeholder={parameter.placeholder} onChange={event => changeConfig(() => setRuntimeValues(current => ({ ...current, [parameterKey(stage.id, parameter.id)]: event.target.value })))} />{parameter.type === 'security' && <datalist id={`security-options-${stage.id}`}><option value="600519 贵州茅台" /><option value="000001 平安银行" /><option value="300750 宁德时代" /></datalist>}{parameter.type === 'sector' && <datalist id={`sector-options-${stage.id}`}><option value="人工智能" /><option value="半导体" /><option value="消费电子" /></datalist>}</>}</label>)}</div></section>)}</div>
        </section>}

        <section className="panel trial-config-panel" id="trial-sec-input">
          <div className="trial-section-title"><span>{parameterStages.length > 0 ? 'C' : 'B'}</span><div><h3>{tr('测试输入', 'Test input')}</h3><p>{tr('选择现在的数据，或复现过去某次执行保存的完整上下文', 'Use current data or reproduce the complete context preserved by a past execution')}</p></div></div>
          <div className="trial-context-tabs">
            <button className={contextSource === 'current' ? 'selected' : ''} disabled={runState === 'running'} onClick={() => changeConfig(() => setContextSource('current'))}><DatabaseOutlined /><span><b>从当前数据生成</b><small>点击运行时重新构建并冻结</small></span></button>
            <button className={contextSource === 'history' ? 'selected' : ''} disabled={runState === 'running' || (mode === 'stage' ? compatibleHistoryRuns.length === 0 : systemHistorySessions.length === 0)} onClick={() => changeConfig(() => setContextSource('history'))}><HistoryOutlined /><span><b>{mode === 'stage' ? '复现历史阶段运行' : '复现历史交易会话'}</b><small>{mode === 'stage' ? compatibleHistoryRuns.length ? '只显示与当前阶段兼容的冻结输入' : '当前阶段还没有历史运行' : systemHistorySessions.length ? '加载各阶段当时分别封存的输入' : '这套系统还没有历史交易会话'}</small></span></button>
          </div>

          {mode === 'stage' && contextSource === 'history' && <div className="history-context-list">{compatibleHistoryRuns.map(run => <button className={historyRun?.id === run.id ? 'selected' : ''} key={run.id} disabled={runState === 'running'} onClick={() => changeConfig(() => setHistoryRunId(run.id))}><span className="history-radio" /><span><b>{run.label} · {run.stage}</b><small>{run.id} · {run.version} · {run.account} · {run.detail}</small></span>{historyRun?.id === run.id && <CheckCircleFilled />}</button>)}</div>}

          {mode === 'system' && contextSource === 'history' && <div className="replay-date-list">{systemHistorySessions.map(item => <button className={historySessionId === item.id ? 'selected' : ''} key={item.id} disabled={runState === 'running'} onClick={() => changeConfig(() => setHistorySessionId(item.id))}><span><b>{item.label}</b><small>{item.id} · {item.detail}</small></span><time>{item.tradingDate}</time>{historySessionId === item.id && <CheckCircleFilled />}</button>)}</div>}

          {contextSource === 'current' && <div className="current-context-sheet">
            <div className="context-fact"><ClockCircleOutlined /><span><small>行情与资讯</small><b>开始试跑时统一冻结</b></span><em>当前</em></div>
            <div className="context-fact"><ThunderboltOutlined /><span><small>阶段间输入</small><b>{upstreamLabel}</b></span><em>{mode === 'system' ? '本次传递' : '明确引用'}</em></div>
          </div>}

          {contextSource === 'current' && <label className="context-account-field standalone"><WalletOutlined /><span><small>账户初始状态</small><select value={accountSource} disabled={runState === 'running'} onChange={event => changeConfig(() => setAccountSource(event.target.value))}>{Object.entries(accountOptions).map(([id, option]) => <option key={id} value={id}>{id === 'none' ? option.name : `复制“${option.name}”状态`}</option>)}</select><i>{accountOption.detail}</i></span></label>}

          <div className="trial-override-block">
            <div className="trial-override-summary"><div><SettingOutlined /><span><b>测试变量覆盖</b><small>{overrideCount ? `已覆盖 ${overrideCount} 项，其他内容保持基线上下文原样` : '从已选基线出发，只修改想控制的变量'}</small></span></div><button disabled={runState === 'running'} onClick={() => setShowOverrides(value => !value)}>{showOverrides ? '收起' : overrideCount ? '继续编辑' : '添加覆盖'}</button></div>
            {showOverrides && <div className="trial-overrides">
              <OverrideField checked={overrides.cash} label="可用现金" onToggle={() => toggleOverride('cash')}><input value={cash} disabled={!overrides.cash || runState === 'running'} onChange={event => { setCash(event.target.value); invalidateResult() }} /></OverrideField>
              <OverrideField checked={overrides.position} label="当前持仓" onToggle={() => toggleOverride('position')}><input value={position} disabled={!overrides.position || runState === 'running'} onChange={event => { setPosition(event.target.value); invalidateResult() }} /></OverrideField>
              <OverrideField checked={overrides.upstream} label="前序阶段结果" onToggle={() => toggleOverride('upstream')}><select value={upstream} disabled={!overrides.upstream || runState === 'running'} onChange={event => { setUpstream(event.target.value); invalidateResult() }}><option>保持基础上下文中的结果</option><option>改为：市场环境偏弱</option><option>设为空结果</option></select></OverrideField>
              {overrideCount > 0 && <button className="trial-clear-overrides" onClick={clearOverrides}>清除全部覆盖</button>}
            </div>}
          </div>
        </section>
      </div>

      <aside className="trial-launch-panel">
        <div className="trial-launch-title"><span>本次试跑</span><b>{runState === 'running' ? '正在执行' : runState === 'completed' ? '执行完成' : '配置已就绪'}</b></div>
        <div className="trial-run-route"><span className="route-source">{strategySource === 'draft' ? '草稿' : systemVersion}</span><i /><span>{modeLabel.title}</span></div>
        <dl>
          <RunCheck label={tr('试跑范围', 'Run scope')} value={modeLabel.title} onClick={() => focusSection('trial-sec-scope')} />
          <RunCheck label={tr('运行阶段', 'Stages')} value={mode === 'stage' ? selectedStage?.name ?? '' : tr(`${stages.length} 个独立阶段运行`, `${stages.length} independent stage runs`)} onClick={() => focusSection('trial-sec-scope')} />
          <RunCheck label={tr('执行方式', 'Execution')} value={mode === 'system' ? tr('立即顺序执行', 'Immediate sequence') : tr('立即运行', 'Run now')} onClick={() => focusSection('trial-sec-scope')} />
          <RunCheck label={tr('任务参数', 'Run parameters')} value={runtimeInputSummary} tone={missingRequired ? 'changed' : ''} onClick={() => focusSection(parameterStages.length ? 'trial-sec-params' : 'trial-sec-snapshot')} />
          <RunCheck label={tr('基础上下文', 'Context')} value={contextLabel} onClick={() => focusSection('trial-sec-input')} />
          <RunCheck label={tr('账户输入', 'Account input')} value={accountLabel} onClick={() => focusSection('trial-sec-input')} />
          <RunCheck label={tr('变量覆盖', 'Overrides')} value={overrideCount ? tr(`${overrideCount} 项`, `${overrideCount} items`) : tr('无', 'None')} tone={overrideCount ? 'changed' : ''} onClick={() => focusSection('trial-sec-input')} />
        </dl>
        <div className="trial-output-contract"><span>将创建</span><div><b>{includedStages.length} 条阶段运行</b><b>{includedStages.reduce((count, stage) => count + artifactsFor(stage.id).length, 0)} 份产物文件</b></div></div>
        <div className="trial-no-write"><InfoCircleOutlined /><span><b>不会修改用户账户</b><small>判断、文件和订单建议只保存在阶段运行中。</small></span></div>
        {missingRequired && <div className="trial-required-warning">{tr('请先填写必填任务参数', 'Complete required run parameters')}</div>}
        <button className={`trial-run-button ${runState === 'running' ? 'running' : ''}`} disabled={runState === 'running' || !selectedStage || missingRequired} onClick={startRun}>{runState === 'running' ? <LoadingOutlined spin /> : <PlayCircleOutlined />}{runState === 'running' ? tr('正在试跑', 'Running') : runState === 'completed' ? tr('用当前配置再跑一次', 'Run again') : mode === 'stage' ? tr('开始当前阶段试跑', 'Run current stage') : tr('开始整套系统试跑', 'Run entire system')}<ArrowRightOutlined /></button>
        <small className="trial-run-hint">每个阶段各自保存输入、模型对话、工具调用和全部产物</small>
      </aside>
    </div>

    </>}
    {runState !== 'idle' && !editing && <div className="trial-config-strip">
      <b>{tr('本次配置', 'Run config')}：{targetLabel} · {strategyLabel} · {overrideCount ? tr(`${overrideCount} 项覆盖`, `${overrideCount} overrides`) : tr('无覆盖', 'no overrides')}</b>
      <button className="secondary-button" disabled={runState === 'running'} onClick={editConfig}>{runState === 'running' ? tr('正在执行…', 'Running…') : tr('修改配置', 'Edit config')}</button>
    </div>}

    {runState !== 'idle' && <RunResult state={runState} progress={progress} mode={mode} targetLabel={targetLabel} strategyLabel={strategyLabel} stages={includedStages} onOpenStrategy={onOpenStrategy} onOpenRecords={onOpenRecords} onRerun={startRun} />}
  </section>
}

function SourceButton({ selected, disabled, icon, title, detail, onClick }: { selected: boolean; disabled?: boolean; icon: ReactNode; title: string; detail: string; onClick: () => void }) {
  return <button className={`trial-source-button ${selected ? 'selected' : ''}`} disabled={disabled} onClick={onClick}>{icon}<span><b>{title}</b><small>{detail}</small></span>{selected && <CheckCircleFilled />}</button>
}

function OverrideField({ checked, label, onToggle, children }: { checked: boolean; label: string; onToggle: () => void; children: ReactNode }) {
  return <label className={`trial-override-field ${checked ? 'active' : ''}`}><input type="checkbox" checked={checked} onChange={onToggle} /><span className="override-checkbox">{checked && <CheckCircleFilled />}</span><b>{label}</b>{children}</label>
}

function RunCheck({ label, value, tone = '', onClick }: { label: string; value: string; tone?: string; onClick: () => void }) {
  return <button type="button" className="ck-btn" onClick={onClick}><dt>{label}</dt><dd className={tone}>{value}</dd></button>
}

function RunResult({ state, progress, mode, targetLabel, strategyLabel, stages, onOpenStrategy, onOpenRecords, onRerun }: { state: RunState; progress: number; mode: TrialMode; targetLabel: string; strategyLabel: string; stages: StageOption[]; onOpenStrategy: () => void; onOpenRecords: () => void; onRerun: () => void }) {
  const isDone = state === 'completed'
  const isStale = state === 'stale'
  const settled = isDone || isStale
  const artifactCount = stages.reduce((count, stage) => count + artifactsFor(stage.id).length, 0)
  const steps = [
    { title: '冻结运行前上下文', detail: '行情、账户副本和已有文件已封存' },
    { title: mode === 'stage' ? `执行「${stages[0]?.name}」` : '立即顺序执行各阶段', detail: `${stages.length} 条阶段运行分别保存，不合并成整套运行` },
    { title: '封存阶段运行', detail: `保存完整轨迹与 ${artifactCount} 份产物文件` },
  ]
  return <section id="trial-result-panel" role="status" aria-live="polite" className={`trial-runtime-panel ${settled ? 'completed' : 'running'} ${isStale ? 'stale' : ''}`}>
    {isStale && <div className="trial-stale-tip"><p>配置已变更 · 此结果已过期</p><button className="primary-button" onClick={onRerun}>重新运行</button></div>}
    <div className="trial-runtime-head"><div><span>{isDone ? <CheckCircleFilled /> : isStale ? <HistoryOutlined /> : <LoadingOutlined spin />}{isDone ? '试跑完成' : isStale ? '结果已过期' : `正在执行 ${progress}/3`}</span><h3>{targetLabel}</h3><p>{settled ? `${stages.length} 条阶段运行 · ${strategyLabel} · 账户零写入` : '执行完成后会自动呈现结果'}</p></div></div>
    <div className="trial-progress-line"><i style={{ width: `${settled ? 100 : (progress / 3) * 100}%` }} /></div>
    <div className="trial-runtime-steps">{steps.map((step, index) => { const active = index + 1 === progress && !settled; const done = settled || index + 1 < progress; return <div className={`${done ? 'done' : active ? 'active' : ''}`} key={step.title}><span>{done ? <CheckCircleFilled /> : active ? <LoadingOutlined spin /> : index + 1}</span><section><b>{step.title}</b><small>{step.detail}</small></section></div> })}</div>
    {settled && <div className="trial-result-grid">
      <article className="trial-conclusion"><span>本次摘要</span><h3>{mode === 'stage' ? getStageConclusion(stages[0]?.id) : `${stages.length} 个阶段均完成，阶段间产物传递正常`}</h3><p>这里只显示短摘要，全部分析文档、结构化输出与证据在各自阶段运行里查看。</p><div><b>{stages.length} 条阶段运行</b><b>{artifactCount} 份产物</b><b>账户零写入</b></div></article>
      <article><span>独立记录</span><div className="trial-result-metric"><strong>{stages.length}</strong><small>阶段运行</small></div><div className="trial-result-metric"><strong>{stages.length}</strong><small>模型调用</small></div></article>
      <article><span>产物文件</span><ul>{stages.flatMap(stage => artifactsFor(stage.id)).slice(0, 3).map(name => <li key={name}>{name}</li>)}</ul><small>其余 {Math.max(0, artifactCount - 3)} 份文件也已归入对应阶段运行。</small></article>
      <article className="trial-next-action"><span>下一步</span><strong>打开这次运行的完整证据</strong><p>输入上下文、执行轨迹和全部产物都已封存在运行记录里。</p><button className="primary-button" onClick={onOpenRecords}>打开运行记录 <ArrowRightOutlined /></button><button className="text-button" onClick={onOpenStrategy}>继续修改策略</button><button className="text-button" onClick={onRerun}>用当前配置再跑一次</button></article>
    </div>}
  </section>
}

export function getStageConclusion(stageId?: string) {
  if (stageId === 'context') return '市场环境偏强，但量能确认仍不足'
  if (stageId === 'review') return '发现 1 项执行偏差，形成 2 条改进建议'
  if (stageId === 'signal') return '找到 4 个候选标的，形成 1 条订单建议'
  return '阶段执行完成，全部输出已封存'
}
