import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ObjectIconPicker, stageIcons, systemIcons, type ObjectIcon } from './ObjectIconPicker'
import {
  ArrowRightOutlined, CheckCircleFilled, CheckOutlined, CloseOutlined, CodeOutlined,
  EditOutlined, FileTextOutlined, FolderOpenOutlined, HistoryOutlined, LineChartOutlined, MessageOutlined,
  PlayCircleOutlined, PlusOutlined, SafetyCertificateOutlined, SendOutlined,
  ThunderboltOutlined, WalletOutlined,
} from '@ant-design/icons'

export type AIWorkspaceStage = {
  id: string
  name: string
  prompt: string
  editStatus?: string
  lastRun: string
  icon?: ObjectIcon
}

export type AIWorkspaceSystem = {
  id: string
  name: string
  summary: string
  status?: string
  lifecycle?: 'active' | 'archived'
  version: string
  stages: AIWorkspaceStage[]
  icon?: ObjectIcon
}

export type AIAccountContext = {
  id: string
  name: string
  equity: string
  cash: string
  pnl: string
  pnlPct: string
  drawdown: string
  positionCount: number
}

export type AIWorkspaceLaunch =
  | { key: number; type: 'stage'; systemId: string; stageId: string }
  | { key: number; type: 'account'; account: AIAccountContext }

export type AISystemDraft = {
  code: string
  name: string
  summary: string
  icon?: ObjectIcon
  stages: Array<{ name: string; prompt: string; icon?: ObjectIcon }>
}

type WorkspaceMode = 'home' | 'create' | 'modify' | 'analyze'
type ReferenceType = 'system' | 'stage' | 'run' | 'account' | 'artifact'
type ContextReference = { id: string; type: ReferenceType; label: string; meta: string; icon?: ObjectIcon }
type ChatMessage = { id: string; role: 'assistant' | 'user'; content: string }
type ConversationRecord = {
  id: string
  title: string
  meta: string
  mode: WorkspaceMode
  systemId?: string
  stageId?: string
  references?: ContextReference[]
  analysisReference?: ContextReference
  workState?: { proposal?: string; applied?: boolean }
  messages: ChatMessage[]
}
type CommandOption = { mode: Exclude<WorkspaceMode, 'home'>; command: string; description: string }
type ComposerPart =
  | { kind: 'text'; value: string }
  | { kind: 'reference'; reference: ContextReference }
  | { kind: 'command'; command: CommandOption }
type ComposerToken = Exclude<ComposerPart, { kind: 'text' }>

const commandOptions: CommandOption[] = [
  { mode: 'create', command: '/创建交易系统', description: '从想法生成一套可编辑的系统草稿' },
  { mode: 'modify', command: '/修改策略', description: '结合规则与历史证据生成修改提案' },
  { mode: 'analyze', command: '/分析运行', description: '解释阶段运行、账户和持仓结果' },
]

const typeLabels: Record<ReferenceType, string> = {
  system: '交易系统', stage: '阶段', run: '阶段运行', account: '账户', artifact: '运行产物',
}

const defaultDraft: AISystemDraft = {
  code: 'EVREV',
  name: '事件反转系统',
  summary: '跟踪事件冲击后的价格修复，在证据不足时保持观察。',
  icon: systemIcons.event,
  stages: [
    { name: '事件扫描', prompt: '查询公告与异动，识别有明确事实依据的事件冲击；记录来源、时间和不确定项。', icon: stageIcons.scan },
    { name: '反转确认', prompt: '检查价格、成交量和板块相对表现；条件不满足时输出无信号并结束。', icon: stageIcons.decision },
    { name: '风险复核', prompt: '结合账户敞口和退出纪律生成建议；任何订单都必须等待人工确认。', icon: stageIcons.risk },
  ],
}

export type AIAttentionItem = { key: string; tag: string; title: string; detail: string }

const welcomeMessage: ChatMessage = { id: 'welcome', role: 'assistant', content: '上午好。我已经连接你的交易系统、运行证据和账户快照。你可以直接问，也可以用 / 发起动作、用 @ 指定对象。' }

const initialConversationHistory: ConversationRecord[] = [
  { id: 'today-review', title: '今天的系统复核', meta: '刚刚 · 跨系统讨论', mode: 'home', messages: [welcomeMessage] },
  { id: 'signal-review', title: '候选信号误报复盘', meta: '昨天 · 趋势跟随系统 / 候选信号生成', mode: 'modify', systemId: 'trend', stageId: 'signal', references: [{ id: 'trend', type: 'system', label: '趋势跟随系统', meta: 'v1.4' }, { id: 'trend:signal', type: 'stage', label: '候选信号生成', meta: '已发布' }, { id: 'run-0930', type: 'run', label: '运行 TREND-260901-SIG-001', meta: '不可变证据' }], messages: [
    { id: 'signal-user', role: 'user', content: '分析最近一次候选信号运行，为什么查了这么多无关标的？' },
    { id: 'signal-assistant', role: 'assistant', content: '我对照了候选信号生成阶段和运行记录。前置条件不足时没有明确结束分支，导致工具调用增加；右侧保留了可验证的修改提案。' },
  ] },
  { id: 'account-review', title: '模拟账户持仓分析', meta: '8 月 30 日 · 模拟账户 / 趋势跟随', mode: 'analyze', references: [{ id: 'paper-a', type: 'account', label: '趋势主账户', meta: '账户快照 10:20' }], analysisReference: { id: 'paper-a', type: 'account', label: '趋势主账户', meta: '账户快照 10:20' }, messages: [
    { id: 'account-user', role: 'user', content: '看看模拟账户的新能源持仓，是否需要调整？' },
    { id: 'account-assistant', role: 'assistant', content: '组合回撤仍低于纪律线。我会区分账户事实、策略信号和人工判断，当前不建议直接修改账户。' },
  ] },
  { id: 'new-system', title: '事件反转系统草稿', meta: '8 月 28 日 · 事件反转系统', mode: 'create', messages: [
    { id: 'new-system-user', role: 'user', content: '把事件冲击后的价格修复整理成一套系统。' },
    { id: 'new-system-assistant', role: 'assistant', content: '我已经拆出事件扫描、反转确认和风险复核三个阶段，草稿仍需你确认后才会写入目录。' },
  ] },
]

const emptyAccountContext: AIAccountContext = { id: '', name: '未选择账户', equity: '¥0', cash: '¥0', pnl: '¥0', pnlPct: '0.00%', drawdown: '0.00%', positionCount: 0 }

function referenceIcon(type: ReferenceType, customIcon?: ObjectIcon) {
  if (customIcon) {
    const Icon = customIcon
    return <Icon />
  }
  if (type === 'system') return <FolderOpenOutlined />
  if (type === 'stage') return <CodeOutlined />
  if (type === 'run') return <LineChartOutlined />
  if (type === 'account') return <WalletOutlined />
  return <FileTextOutlined />
}

function ReferenceChip({ reference, onRemove, compact = false }: { reference: ContextReference; onRemove?: () => void; compact?: boolean }) {
  const label = compact && reference.type === 'stage' ? reference.label.split(' / ').at(-1) ?? reference.label : reference.label
  return <span className={`ai-reference ref-${reference.type}`} title={`${typeLabels[reference.type]} · ${reference.meta}`}>
    {referenceIcon(reference.type, reference.icon)}<span>{label}</span>{onRemove && <button onClick={onRemove} aria-label={`移除 ${reference.label}`}><CloseOutlined /></button>}
  </span>
}

function composerPartLabel(part: ComposerToken) {
  if (part.kind === 'command') return part.command.command
  if (part.reference.type === 'stage') return part.reference.label.split(' / ').at(-1) ?? part.reference.label
  return part.reference.label
}

function ComposerEditor({ parts, placeholder, refreshKey, onPartsChange, onKeyDown, onRemove }: { parts: ComposerPart[]; placeholder: string; refreshKey: number; onPartsChange: (parts: ComposerPart[]) => void; onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void; onRemove: (part: ComposerToken) => void }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const renderedRefreshRef = useRef(refreshKey)
  const structureKey = parts.map(part => part.kind === 'text' ? 'text' : `${part.kind}:${part.kind === 'command' ? part.command.command : part.reference.id}`).join('|')
  const renderParts = () => {
    const editor = editorRef.current
    if (!editor) return
    const shouldRestoreFocus = document.activeElement === editor || renderedRefreshRef.current !== refreshKey
    editor.replaceChildren()
    parts.forEach(part => {
      if (part.kind === 'text') {
        editor.appendChild(document.createTextNode(part.value))
        return
      }
      const token = document.createElement('span')
      token.className = part.kind === 'command' ? 'composer-rich-token composer-rich-command' : `composer-rich-token ref-${part.reference.type}`
      token.setAttribute('contenteditable', 'false')
      token.dataset.tokenId = part.kind === 'command' ? part.command.command : part.reference.id
      token.title = part.kind === 'command' ? part.command.description : `${typeLabels[part.reference.type]} · ${part.reference.meta}`
      const marker = document.createElement('span')
      marker.className = 'composer-rich-marker'
      marker.textContent = part.kind === 'command' ? '/' : '@'
      const label = document.createElement('span')
      label.textContent = composerPartLabel(part)
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.setAttribute('aria-label', `移除 ${composerPartLabel(part)}`)
      remove.textContent = '×'
      remove.addEventListener('mousedown', event => event.preventDefault())
      remove.addEventListener('click', event => {
        event.stopPropagation()
        onRemove(part)
      })
      token.append(marker, label, remove)
      editor.appendChild(token)
    })
    editor.dataset.hasContent = parts.some(part => part.kind !== 'text' || Boolean(part.value)) ? 'true' : 'false'
    renderedRefreshRef.current = refreshKey
    if (!shouldRestoreFocus) return
    editor.focus()
    const selection = window.getSelection()
    if (selection) {
      const range = document.createRange()
      const lastNode = editor.lastChild
      if (lastNode?.nodeType === Node.TEXT_NODE) {
        range.setStart(lastNode, lastNode.textContent?.length ?? 0)
      } else {
        range.selectNodeContents(editor)
        range.collapse(false)
      }
      selection.removeAllRanges()
      selection.addRange(range)
    }
  }
  useEffect(() => {
    renderParts()
  // Structure changes insert or remove an indivisible token. Text edits are left to the browser so the caret is not reset.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureKey, refreshKey])
  const readParts = (root: HTMLDivElement) => Array.from(root.childNodes).map(node => {
    if (node.nodeType === Node.TEXT_NODE) return { kind: 'text' as const, value: node.textContent ?? '' }
    const tokenId = (node as HTMLElement).dataset.tokenId
    const existing = parts.find(part => part.kind !== 'text' && (part.kind === 'command' ? part.command.command : part.reference.id) === tokenId)
    return existing ?? { kind: 'text' as const, value: node.textContent ?? '' }
  })
  const handleInput = (event: FormEvent<HTMLDivElement>) => {
    event.currentTarget.dataset.hasContent = event.currentTarget.textContent ? 'true' : 'false'
    onPartsChange(readParts(event.currentTarget))
  }
  return <div ref={editorRef} className="composer-rich-editor" contentEditable role="textbox" aria-multiline="true" aria-label="向 AI 提问" data-placeholder={placeholder} onInput={handleInput} onKeyDown={onKeyDown} />
}

function WorkbenchHome({ systems, accounts, attentionItems, onStart, onOpenAttention, onOpenSystemAI }: { systems: AIWorkspaceSystem[]; accounts: AIAccountContext[]; attentionItems: AIAttentionItem[]; onStart: (mode: Exclude<WorkspaceMode, 'home'>) => void; onOpenAttention: (item: AIAttentionItem) => void; onOpenSystemAI: (systemId: string) => void }) {
  const severity = (tag: string) => tag === '订单建议' ? 'high' : tag === '风险提示' || tag === '运行计划' ? 'medium' : 'quiet'
  return <div className="ai-canvas-body ai-home-canvas">
    <div className="ai-canvas-title"><div><span>今日工作面板</span><h2>先处理有证据的问题</h2></div><span className="ai-live-state"><i />实时聚合</span></div>
    <div className="ai-focus-list">
      {attentionItems.length === 0 && <div className="ai-home-clear"><CheckCircleFilled />当前没有待处理的建议、风险或草稿</div>}
      {attentionItems.map(item => <button key={item.key} onClick={() => onOpenAttention(item)}><span className={`focus-severity ${severity(item.tag)}`}>{item.tag}</span><div><b>{item.title}</b><p>{item.detail}</p></div><ArrowRightOutlined /></button>)}
      <button onClick={() => onStart('create')}><span className="focus-severity quiet">草稿</span><div><b>把一个新想法整理成系统</b><p>AI 会先生成阶段、指令和硬规则提案，确认后才写入目录。</p></div><ArrowRightOutlined /></button>
    </div>
    <div className="ai-home-systems"><div className="proposal-section-head"><b>继续改进</b><span>进入系统工作区，在右侧 AI 栏完成修改与验证</span></div>{systems.filter(system => system.lifecycle !== 'archived').map(system => { const Icon = system.icon ?? FolderOpenOutlined; return <button key={system.id} className="ai-home-system-row" aria-label={`进入${system.name}工作区`} onClick={() => onOpenSystemAI(system.id)}><Icon /><span className="ai-home-system-copy"><b>{system.name}</b><small>{system.version} · {system.status ?? '定义可用'}</small></span><ArrowRightOutlined /></button> })}</div>
    <div className="ai-source-strip">
      <div><FolderOpenOutlined /><span><b>{systems.length} 套系统</b><small>结构化对象</small></span></div>
      <div><WalletOutlined /><span><b>{accounts.length} 个账户</b><small>最新快照</small></span></div>
      <div><ThunderboltOutlined /><span><b>{attentionItems.length} 项待处理</b><small>建议 · 风险 · 草稿</small></span></div>
      <div><SafetyCertificateOutlined /><span><b>纪律规则生效</b><small>写操作需确认</small></span></div>
    </div>
  </div>
}

function CreateSystemCanvas({ onCreate, onOpenSystem }: { onCreate: (draft: AISystemDraft) => string; onOpenSystem?: (systemId: string) => void }) {
  const [draft, setDraft] = useState(defaultDraft)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const updateStage = (index: number, value: string) => setDraft(current => ({ ...current, stages: current.stages.map((stage, stageIndex) => stageIndex === index ? { ...stage, name: value } : stage) }))
  const updateStageIcon = (index: number, icon: ObjectIcon) => setDraft(current => ({ ...current, stages: current.stages.map((stage, stageIndex) => stageIndex === index ? { ...stage, icon } : stage) }))
  return <div className="ai-canvas-body">
    <div className="ai-canvas-title"><div><span>创建提案</span><h2>新交易系统草稿</h2></div><span className="proposal-state">等待确认</span></div>
    {createdId ? <div className="ai-receipt"><CheckCircleFilled /><div><b>已创建“{draft.name}”</b><p>系统身份和 {draft.stages.length} 个阶段已写入交易系统目录，策略内容仍是未发布草稿。</p><small>操作回执 · {createdId}</small></div></div> : <>
      <div className="proposal-scope"><SafetyCertificateOutlined /><span><b>本次将写入</b><small>1 套交易系统 · {draft.stages.length} 个阶段 · 1 条硬规则</small></span></div>
      <div className="ai-form-grid">
        <label>系统名称<input value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
        <label>系统短名<input aria-label="AI 系统短名" value={draft.code} onChange={event => setDraft(current => ({ ...current, code: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) }))} /></label>
        <label>方法摘要<input value={draft.summary} onChange={event => setDraft(current => ({ ...current, summary: event.target.value }))} /></label>
      </div>
      <ObjectIconPicker kind="system" label="系统图标" value={draft.icon ?? systemIcons.general} onChange={icon => setDraft(current => ({ ...current, icon }))} />
      <div className="ai-stage-proposal"><div className="proposal-section-head"><b>阶段结构</b><span>可在确认前编辑</span></div>{draft.stages.map((stage, index) => <div className="ai-stage-line" key={`${stage.name}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><input aria-label={`阶段 ${index + 1} 名称`} value={stage.name} onChange={event => updateStage(index, event.target.value)} /><ObjectIconPicker kind="stage" label={`阶段 ${index + 1} 图标`} value={stage.icon ?? stageIcons.scan} onChange={icon => updateStageIcon(index, icon)} compact /><p>{stage.prompt}</p></div>)}</div>
      <div className="proposal-rule"><SafetyCertificateOutlined /><span><b>硬规则</b><small>所有订单必须经过人工确认，AI 无权绕过。</small></span></div>
      <div className="ai-canvas-actions"><span className="canvas-action-hint">需要调整时直接在左侧继续描述</span><button className="primary-button" disabled={!draft.name.trim() || !/^[A-Z][A-Z0-9]{1,5}$/.test(draft.code)} onClick={() => setCreatedId(onCreate(draft))}><CheckOutlined />确认创建到系统目录</button></div>
    </>}
    {createdId && <div className="ai-canvas-actions"><span className="canvas-action-hint">可以继续对话调整，或进入系统开始开发</span>{onOpenSystem && <button className="primary-button" onClick={() => onOpenSystem(createdId)}><ArrowRightOutlined />进入系统工作区</button>}</div>}
  </div>
}

function stageEvidence(stage?: AIWorkspaceStage) {
  if (stage?.id === 'context') return { title: '环境结论缺少矛盾信号的退出规则', detail: '最近 3 次环境扫描中，有 2 次在证据相互冲突时仍给出单向结论。建议明确不确定态和停止条件。', deviation: '结论偏差 2 次', calls: '引用 4 条工具记录' }
  if (stage?.id === 'review') return { title: '复核结论没有区分策略与执行偏差', detail: '最近的复核把订单滑点和策略选股问题合并描述，导致改进项无法映射到确定责任边界。', deviation: '归因混淆 1 次', calls: '引用 2 条成交记录' }
  if (stage?.id === 'signal') return { title: '当前指令没有声明“条件不满足时如何结束”', detail: '最近 3 次运行中，模型在前置条件不足时继续查询了 7 个无关标的。纪律规则没有被突破，但工具调用增加了 31%。', deviation: '运行偏差 2 次', calls: '引用 3 条工具记录' }
  return { title: '这份建议尚缺少同阶段历史证据', detail: '当前提案只依据阶段职责和策略正文生成。应用前应先运行一次，建立可引用的阶段证据。', deviation: '暂无历史偏差', calls: '仅引用当前草稿' }
}

function ModifyStrategyCanvas({ system, stage, revisionRequest, savedState, onStateChange, onApply, onOpen, onRun }: { system?: AIWorkspaceSystem; stage?: AIWorkspaceStage; revisionRequest: string; savedState?: ConversationRecord['workState']; onStateChange: (state: NonNullable<ConversationRecord['workState']>) => void; onApply: (systemId: string, stageId: string, prompt: string) => void; onOpen: (systemId: string, stageId: string) => void; onRun: (systemId: string, stageId: string) => void }) {
  const [originalPrompt] = useState(stage?.prompt ?? '')
  const initialProposal = `${originalPrompt}\n\n如果前置条件不满足，立即输出“无信号”及原因，不再继续查询；每个候选必须附带数据时间、判断阈值和证据来源。`
  const [proposal, setProposal] = useState(savedState?.proposal ?? initialProposal)
  const [applied, setApplied] = useState(savedState?.applied ?? false)
  const evidence = stageEvidence(stage)
  const changeProposal = (value: string) => { setProposal(value); setApplied(false); onStateChange({ proposal: value, applied: false }) }
  useEffect(() => {
    if (!revisionRequest) return
    const next = `${initialProposal}\n\n补充约束：${revisionRequest}`
    setProposal(next)
    setApplied(false)
    onStateChange({ proposal: next, applied: false })
  }, [revisionRequest])
  if (!system || !stage) return <div className="ai-canvas-body ai-empty-canvas"><CodeOutlined /><h2>先引用一个阶段</h2><p>在输入框中键入 @，选择要修改的阶段。</p></div>
  return <div className="ai-canvas-body">
    <div className="ai-canvas-title"><div><span>修改提案</span><h2>{stage.name}</h2></div><span className={applied ? 'proposal-state applied' : 'proposal-state'}>{applied ? '已应用' : '等待确认'}</span></div>
    <div className="proposal-progress" aria-label="策略修改进度"><span className="done"><i>1</i>讨论目标</span><span className="done"><i>2</i>生成提案</span><span className={applied ? 'done' : 'current'}><i>3</i>应用草稿</span><span className={applied ? 'current' : ''}><i>4</i>运行验证</span></div>
    <div className="proposal-context-row"><ReferenceChip reference={{ id: system.id, type: 'system', label: system.name, meta: system.version, icon: system.icon }} /><ReferenceChip reference={{ id: stage.id, type: 'stage', label: stage.name, meta: stage.editStatus ?? '工作草稿', icon: stage.icon }} />{stage.lastRun !== '尚未运行' && <ReferenceChip reference={{ id: `run-${stage.id}`, type: 'run', label: `最近运行 · ${stage.lastRun}`, meta: '不可变证据' }} />}</div>
    <div className="evidence-summary"><span>证据结论</span><b>{evidence.title}</b><p>{evidence.detail}</p><div><span><i className="evidence-dot orange" />{evidence.deviation}</span><span><i className="evidence-dot blue" />{evidence.calls}</span><span><i className="evidence-dot green" />硬规则无冲突</span></div></div>
    <div className="prompt-diff"><div><span className="diff-label old">修改前草稿</span><p>{originalPrompt}</p></div><div className="proposal-editor"><div><span className="diff-label new">建议改为</span><span>{proposal.length} 字 · 可编辑</span></div><textarea aria-label="建议策略指令" value={proposal} onChange={event => changeProposal(event.target.value)} /></div></div>
    <div className="proposal-checks"><span><CheckCircleFilled />增加无信号分支</span><span><CheckCircleFilled />要求证据时点</span><span><CheckCircleFilled />可用历史运行回放验证</span></div>
    {applied && <div className="inline-receipt" role="status"><CheckCircleFilled /><span><b>修改已写入工作草稿</b><small>发布版本没有变化，可以先运行验证再决定是否发布。</small></span></div>}
    <div className="ai-canvas-actions">{applied ? <><button className="secondary-button" onClick={() => onOpen(system.id, stage.id)}><EditOutlined />查看阶段</button><button className="primary-button" onClick={() => onRun(system.id, stage.id)}><PlayCircleOutlined />运行一次验证</button></> : <><button className="secondary-button" onClick={() => onOpen(system.id, stage.id)}><EditOutlined />手工编辑</button><button className="primary-button" disabled={!proposal.trim()} onClick={() => { onApply(system.id, stage.id, proposal.trim()); setApplied(true); onStateChange({ proposal: proposal.trim(), applied: true }) }}><CheckOutlined />应用到工作草稿</button></>}</div>
  </div>
}

function AnalyzeCanvas({ account }: { account: AIAccountContext }) {
  return <div className="ai-canvas-body">
    <div className="ai-canvas-title"><div><span>只读分析</span><h2>{account.name}</h2></div><span className="ai-read-badge">无需确认</span></div>
    <div className="analysis-snapshot"><div><span>账户权益</span><b>{account.equity}</b><small>快照 2026-09-03 10:20</small></div><div><span>最大回撤</span><b className="warning-value">{account.drawdown}</b><small>纪律上限 -8.0%</small></div><div><span>可用资金</span><b>{account.cash}</b><small>未冻结</small></div></div>
    {account.positionCount > 0 ? <div className="analysis-table"><div className="analysis-head"><span>持仓</span><span>来源</span><span>浮动收益</span><span>判断</span></div><div><b>贵州茅台</b><span>2 个来源批次</span><em className="positive">+4.53%</em><span>未触发纪律</span></div><div><b>宁德时代</b><span>用户操作</span><em className="positive">+2.79%</em><span>证据无异常</span></div><div><b>平安银行</b><span>趋势跟随 v1.3 / v1.4</span><em className="negative">-7.39%</em><span>接近退出线</span></div></div> : <div className="ai-empty-analysis"><WalletOutlined /><b>账户当前空仓</b><p>没有持仓风险需要解释，可以继续分析资金使用或创建运行计划。</p></div>}
    <div className="analysis-conclusion"><ThunderboltOutlined /><div><b>AI 判断</b><p>{account.positionCount > 0 ? '当前没有触发组合级纪律。平安银行持仓接近退出线，应先检查对应运行证据和来源批次；不建议绕过订单流程直接修改持仓。' : '账户没有持仓、订单和运行计划，当前风险敞口为零。任何后续账户动作仍需通过运行计划或用户确认的模拟订单完成。'}</p></div></div>
    <div className="proposal-context-row"><ReferenceChip reference={{ id: account.id, type: 'account', label: account.name, meta: '10:20 账户快照' }} />{account.positionCount > 0 && <><ReferenceChip reference={{ id: 'run-0930', type: 'run', label: '运行 TREND-260901-SIG-001', meta: '不可变证据' }} /><ReferenceChip reference={{ id: 'report', type: 'artifact', label: '盘中信号报告.md', meta: '运行产物' }} /></>}</div>
  </div>
}

function EvidenceObjectCanvas({ reference }: { reference: ContextReference }) {
  const isRun = reference.type === 'run'
  return <div className="ai-canvas-body">
    <div className="ai-canvas-title"><div><span>{isRun ? '阶段运行分析' : '运行产物分析'}</span><h2>{reference.label}</h2></div><span className="ai-read-badge">不可变证据</span></div>
    <div className="evidence-object-summary">
      <div><span>对象类型</span><b>{isRun ? '阶段运行' : '运行产物'}</b></div>
      <div><span>来源</span><b>{reference.meta}</b></div>
      <div><span>分析权限</span><b>只读</b></div>
    </div>
    <div className="analysis-conclusion"><ThunderboltOutlined /><div><b>AI 判断</b><p>{isRun ? '这次运行使用了冻结的策略和输入上下文。当前需要先核对工具调用是否支持最终结论，再决定是否生成策略修改提案；分析本身不会改变原记录。' : '这份产物属于特定阶段运行，只能结合创建它的策略快照和输入上下文解释。任何修订会形成新的工作草稿，不会覆盖原文件。'}</p></div></div>
    <div className="proposal-context-row"><ReferenceChip reference={reference} /></div>
  </div>
}

function ConversationHistory({ conversations, activeId, onSelect, onNew }: { conversations: ConversationRecord[]; activeId: string; onSelect: (conversation: ConversationRecord) => void; onNew: () => void }) {
  return <aside className="ai-history" aria-label="对话历史">
    <div className="ai-history-head"><div><span className="eyebrow">会话</span><h2>对话历史</h2></div><button className="icon-button" aria-label="新建会话" title="新建会话" onClick={onNew}><PlusOutlined /></button></div>
    <div className="ai-history-list">
      {conversations.map(conversation => <button key={conversation.id} className={`ai-history-item ${conversation.id === activeId ? 'active' : ''}`} aria-current={conversation.id === activeId ? 'page' : undefined} onClick={() => onSelect(conversation)}>
        <span className="ai-history-item-icon"><MessageOutlined /></span>
        <span className="ai-history-item-copy"><b>{conversation.title}</b><small>{conversation.meta}</small></span>
      </button>)}
      {conversations.length === 0 && <p className="ai-history-empty">还没有历史会话</p>}
    </div>
    <div className="ai-history-foot"><span><i className="healthy" />上下文会随会话保存</span></div>
  </aside>
}

export function AIWorkspace({ systems, accounts, launch, hidden = false, docked = false, stageProposalHint = null, attentionItems = [], onCreateSystem, onApplyStage, onOpenStrategy, onRunStage, onRequestStageProposal, onOpenAttention, onOpenSystemAI }: { systems: AIWorkspaceSystem[]; accounts: AIAccountContext[]; launch: AIWorkspaceLaunch | null; hidden?: boolean; docked?: boolean; stageProposalHint?: { systemId: string; stageId: string; stageName: string } | null; attentionItems?: AIAttentionItem[]; onCreateSystem: (draft: AISystemDraft) => string; onApplyStage: (systemId: string, stageId: string, prompt: string) => void; onOpenStrategy: (systemId: string, stageId: string) => void; onRunStage: (systemId: string, stageId: string) => void; onRequestStageProposal?: (systemId: string, stageId: string) => void; onOpenAttention?: (item: AIAttentionItem) => void; onOpenSystemAI?: (systemId: string) => void }) {
  const [mode, setMode] = useState<WorkspaceMode>('home')
  const [composerParts, setComposerParts] = useState<ComposerPart[]>([{ kind: 'text', value: '' }])
  const [composerRefresh, setComposerRefresh] = useState(0)
  const [menu, setMenu] = useState<'command' | 'reference' | null>(null)
  const [selectedCommand, setSelectedCommand] = useState<CommandOption | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [target, setTarget] = useState<{ systemId: string; stageId: string }>(() => ({ systemId: systems[0]?.id ?? '', stageId: systems[0]?.stages[2]?.id ?? systems[0]?.stages[0]?.id ?? '' }))
  const [analysisAccount, setAnalysisAccount] = useState<AIAccountContext>(() => accounts[0] ?? emptyAccountContext)
  const [analysisReference, setAnalysisReference] = useState<ContextReference>(() => ({ id: accounts[0]?.id ?? '', type: 'account', label: accounts[0]?.name ?? '未选择账户', meta: '账户快照 10:20' }))
  const [conversationHistory, setConversationHistory] = useState<ConversationRecord[]>(initialConversationHistory)
  const [activeConversationId, setActiveConversationId] = useState(initialConversationHistory[0].id)
  const [messages, setMessages] = useState<ChatMessage[]>(initialConversationHistory[0].messages)
  const [revisionRequest, setRevisionRequest] = useState('')
  const allReferences = useMemo<ContextReference[]>(() => [
    ...systems.map(system => ({ id: system.id, type: 'system' as const, label: system.name, meta: `${system.version} · ${system.status ?? '定义可用'}`, icon: system.icon })),
    ...systems.flatMap(system => system.stages.map(stage => ({ id: `${system.id}:${stage.id}`, type: 'stage' as const, label: `${system.name} / ${stage.name}`, meta: `${stage.editStatus ?? '草稿'} · 最近运行 ${stage.lastRun}`, icon: stage.icon }))),
    { id: 'run-0930', type: 'run', label: '运行 TREND-260901-SIG-001', meta: '候选信号生成 · 已完成' },
    ...accounts.map(account => ({ id: account.id, type: 'account' as const, label: account.name, meta: `模拟账户 · ${account.positionCount} 个持仓 · 快照 10:20` })),
    { id: 'artifact-signal', type: 'artifact', label: '盘中信号报告.md', meta: '运行 TREND-260901-SIG-001' },
  ], [accounts, systems])
  const targetSystem = systems.find(system => system.id === target.systemId) ?? systems[0]
  const targetStage = targetSystem?.stages.find(stage => stage.id === target.stageId) ?? targetSystem?.stages[0]
  const activeConversation = conversationHistory.find(conversation => conversation.id === activeConversationId)
  const composerText = composerParts.filter(part => part.kind === 'text').map(part => part.value).join('')
  const serializeComposer = (parts: ComposerPart[]) => parts.map(part => part.kind === 'text' ? part.value : part.kind === 'command' ? part.command.command : `@${part.reference.label}`).join('')
  const clearComposer = () => setComposerParts([{ kind: 'text', value: '' }])
  const contextParts = (items: ContextReference[]): ComposerPart[] => items.flatMap(reference => [{ kind: 'reference' as const, reference }, { kind: 'text' as const, value: '' }])

  useEffect(() => {
    setConversationHistory(current => current.map(conversation => {
      if (conversation.id !== activeConversationId) return conversation
      const firstUserMessage = messages.find(message => message.role === 'user')
      const wasUntitled = conversation.title === '未命名对话'
      const title = wasUntitled && firstUserMessage ? firstUserMessage.content.replace(/\s+/g, ' ').slice(0, 22) : conversation.title
      const meta = firstUserMessage && wasUntitled ? '刚刚 · 跨系统讨论' : conversation.meta
      const references = composerParts.filter((part): part is Extract<ComposerPart, { kind: 'reference' }> => part.kind === 'reference').map(part => part.reference)
      return { ...conversation, title, meta, messages, mode, references, analysisReference: mode === 'analyze' ? analysisReference : conversation.analysisReference, systemId: mode === 'modify' ? target.systemId || conversation.systemId : conversation.systemId, stageId: mode === 'modify' ? target.stageId || conversation.stageId : conversation.stageId }
    }))
  }, [activeConversationId, analysisReference, composerParts, messages, mode, target])

  const openConversation = (conversation: ConversationRecord) => {
    setActiveConversationId(conversation.id)
    setMessages(conversation.messages)
    setMode(conversation.mode)
    if (conversation.systemId) setTarget({ systemId: conversation.systemId, stageId: conversation.stageId ?? '' })
    setComposerParts(conversation.references?.length ? contextParts(conversation.references) : [{ kind: 'text', value: '' }])
    if (conversation.analysisReference) {
      setAnalysisReference(conversation.analysisReference)
      if (conversation.analysisReference.type === 'account') setAnalysisAccount(accounts.find(account => account.id === conversation.analysisReference?.id) ?? accounts[0] ?? emptyAccountContext)
    }
    setMenu(null)
    setSelectedCommand(null)
    setRevisionRequest('')
  }

  const newConversation = () => {
    const id = `conversation-${Date.now()}`
    const conversation: ConversationRecord = { id, title: '未命名对话', meta: '刚刚 · 新对话', mode: 'home', messages: [{ id: `welcome-${id}`, role: 'assistant', content: '新对话已开始。直接描述问题，或使用 / 和 @。' }] }
    setConversationHistory(current => [conversation, ...current])
    setActiveConversationId(id)
    setMode('home')
    setSelectedCommand(null)
    clearComposer()
    setMenu(null)
    setMessages(conversation.messages)
    setRevisionRequest('')
  }

  useEffect(() => {
    if (!launch) return
    if (launch.type === 'account') {
      const id = `account-${launch.account.id}-${launch.key}`
      const launchMessages: ChatMessage[] = [{ id: `launch-${launch.key}`, role: 'assistant', content: `已带入“${launch.account.name}”的最新账户快照、持仓来源、订单成交和运行计划。右侧先给出只读分析，不会直接改变账户。` }]
      const reference: ContextReference = { id: launch.account.id, type: 'account', label: launch.account.name, meta: '账户快照 10:20' }
      const conversation: ConversationRecord = { id, title: `${launch.account.name}分析`, meta: `刚刚 · ${launch.account.name}`, mode: 'analyze', references: [reference], analysisReference: reference, messages: launchMessages }
      setAnalysisAccount(launch.account)
      setAnalysisReference(reference)
      setMode('analyze')
      setRevisionRequest('')
      setSelectedCommand(null)
      setMenu(null)
      setComposerParts(contextParts([reference]))
      setConversationHistory(current => [conversation, ...current])
      setActiveConversationId(id)
      setMessages(launchMessages)
      return
    }
    setTarget({ systemId: launch.systemId, stageId: launch.stageId })
    setMode('modify')
    const system = systems.find(item => item.id === launch.systemId)
    const stage = system?.stages.find(item => item.id === launch.stageId)
    if (system && stage) {
      const id = `stage-${system.id}-${stage.id}-${launch.key}`
      const launchMessages: ChatMessage[] = [{ id: `launch-${launch.key}`, role: 'assistant', content: `已带入“${stage.name}”的当前草稿、发布版本、纪律规则和最近运行。右侧已经生成一份可编辑的修改提案；确认后只写入工作草稿。` }]
      const references: ContextReference[] = [
        { id: system.id, type: 'system', label: system.name, meta: system.version, icon: system.icon },
        { id: `${system.id}:${stage.id}`, type: 'stage', label: stage.name, meta: stage.editStatus ?? '工作草稿', icon: stage.icon },
      ]
      const conversation: ConversationRecord = { id, title: `${stage.name}优化`, meta: `刚刚 · ${system.name} / ${stage.name}`, mode: 'modify', systemId: system.id, stageId: stage.id, references, messages: launchMessages }
      setComposerParts(contextParts(references))
      setRevisionRequest('')
      setConversationHistory(current => [conversation, ...current])
      setActiveConversationId(id)
      setMessages(launchMessages)
    }
  }, [launch])

  const startMode = (next: Exclude<WorkspaceMode, 'home'>, request = '', display = '') => {
    setMode(next)
    setMenu(null)
    clearComposer()
    setSelectedCommand(null)
    if (next === 'modify' && targetSystem && targetStage) setComposerParts(contextParts([
      { id: targetSystem.id, type: 'system', label: targetSystem.name, meta: targetSystem.version, icon: targetSystem.icon },
      { id: `${targetSystem.id}:${targetStage.id}`, type: 'stage', label: targetStage.name, meta: targetStage.editStatus ?? '工作草稿', icon: targetStage.icon },
      { id: 'run-0930', type: 'run', label: '运行 TREND-260901-SIG-001', meta: '不可变证据' },
    ]))
    if (next === 'modify') setRevisionRequest(request)
    if (next === 'analyze') {
      const reference: ContextReference = { id: analysisAccount.id, type: 'account', label: analysisAccount.name, meta: '快照 10:20' }
      setAnalysisReference(reference)
      setComposerParts(contextParts([reference]))
    }
    if (next === 'create') clearComposer()
    const option = commandOptions.find(item => item.mode === next)
    if (option) {
      const messageId = Date.now()
      setMessages(current => [...current, { id: `command-${messageId}`, role: 'user', content: display || `${option.command}${request ? ` ${request}` : ''}` }, { id: `reply-${messageId}`, role: 'assistant', content: next === 'create' ? '我根据你的交易偏好整理了一份系统草稿。右侧可以逐项修改，确认后才会写入系统目录。' : next === 'modify' ? '我对照了当前草稿、发布版本和最近运行。主要问题不是信号条件，而是缺少明确的结束分支。' : '我读取了账户最新快照和订单来源。当前只做解释，不会修改账户或策略。' }])
    }
  }

  const selectCommand = (command: CommandOption) => {
    setSelectedCommand(command)
    setMenu(null)
    setComposerParts(current => {
      const next = [...current]
      const last = next.at(-1)
      if (last?.kind === 'text') last.value = last.value.replace(/\/$/, '')
      return [...next.filter(part => part.kind !== 'command'), { kind: 'command', command }, { kind: 'text', value: '' }]
    })
  }

  const addReference = (reference: ContextReference) => {
    if (composerParts.some(item => item.kind === 'reference' && item.reference.id === reference.id)) {
      setMenu(null)
      setComposerParts(current => current.map((part, index) => index === current.length - 1 && part.kind === 'text' ? { ...part, value: part.value.replace(/@$/, '') } : part))
      return
    }
    if (reference.type === 'stage') {
      const [systemId, stageId] = reference.id.split(':')
      setTarget({ systemId, stageId })
      setRevisionRequest('')
      if (!selectedCommand) setMode('modify')
    }
    if (!selectedCommand && (reference.type === 'account' || reference.type === 'run' || reference.type === 'artifact')) {
      setMode('analyze')
      setAnalysisReference(reference)
    }
    if (reference.type === 'account') setAnalysisAccount(accounts.find(account => account.id === reference.id) ?? analysisAccount)
    setMenu(null)
    setComposerParts(current => {
      const next = [...current]
      const last = next.at(-1)
      if (last?.kind === 'text') last.value = last.value.replace(/@$/, '')
      if (next.some(part => part.kind === 'reference' && part.reference.id === reference.id)) return next
      return [...next, { kind: 'reference', reference }, { kind: 'text', value: '' }]
    })
  }

  const send = () => {
    const value = composerText.trim()
    const display = serializeComposer(composerParts).trim()
    if (selectedCommand) {
      startMode(selectedCommand.mode, value, display)
      return
    }
    if (!value && !display) return
    const command = commandOptions.find(option => value.startsWith(option.command))
    if (command) startMode(command.mode, value.slice(command.command.length).trim())
    else {
      if (mode === 'modify' && value) setRevisionRequest(value)
      setMessages(current => [...current, { id: `user-${Date.now()}`, role: 'user', content: display }, { id: `assistant-${Date.now()}`, role: 'assistant', content: mode === 'home' ? '我会先查相关系统、运行和账户证据。你也可以用 @ 明确指定对象，避免分析错上下文。' : mode === 'modify' ? '我已经把这条补充要求更新到右侧提案。你可以继续编辑，确认后再写入工作草稿。' : '我已经把这个补充要求纳入右侧工作内容。确认前不会写入任何系统对象。' }])
    }
    clearComposer()
    setMenu(null)
  }

  const appendTrigger = (trigger: '@' | '/') => {
    setComposerParts(current => {
      const next = [...current]
      const last = next.at(-1)
      if (last?.kind === 'text') last.value += trigger
      else next.push({ kind: 'text', value: trigger })
      return next
    })
    setComposerRefresh(current => current + 1)
    setMenu(trigger === '@' ? 'reference' : 'command')
  }

  const removeComposerPart = (part: ComposerToken) => {
    setComposerParts(current => current.filter(item => {
      if (item.kind === 'text') return true
      if (item.kind === 'command') return part.kind !== 'command' || item.command.command !== part.command.command
      return part.kind !== 'reference' || item.reference.id !== part.reference.id
    }))
    if (part.kind === 'command') setSelectedCommand(null)
  }

  return <main className={`ai-workspace ${docked ? 'ai-docked' : ''}`} hidden={hidden}>
    {!docked && <div className="ai-workspace-head"><div><span className="eyebrow">AI 工作台</span><h1>和你的全部交易系统一起工作</h1></div><div className="ai-head-facts"><span><i className="healthy" />{systems.length} 套系统</span><span>{accounts.length} 个账户</span><span>{attentionItems.length ? `${attentionItems.length} 项待处理` : '暂无待处理'}</span></div></div>}
    <div className="ai-workbench-shell">
      <div className={`ai-history-wrap ${docked && historyOpen ? 'open' : ''}`}>
        <ConversationHistory conversations={conversationHistory} activeId={activeConversationId} onSelect={conversation => { openConversation(conversation); setHistoryOpen(false) }} onNew={() => { newConversation(); setHistoryOpen(false) }} />
      </div>
      <section className="ai-conversation" aria-label="AI 对话">
        <div className="conversation-head"><div><span className="assistant-mark"><ThunderboltOutlined /></span><span><b>交易系统助手</b><small>可读取全部对象，写入前必须确认</small></span></div>{docked && <button className="icon-button" aria-label="会话列表" title="会话列表" onClick={() => setHistoryOpen(value => !value)}><HistoryOutlined /></button>}<button className="icon-button" aria-label="新对话" title="新对话" onClick={newConversation}><PlusOutlined /></button></div>
        {docked && stageProposalHint && onRequestStageProposal && !(mode === 'modify' && target.systemId === stageProposalHint.systemId && target.stageId === stageProposalHint.stageId) && <div className="dock-suggestion-row"><button className="dock-proposal-chip" onClick={() => onRequestStageProposal(stageProposalHint.systemId, stageProposalHint.stageId)}><CodeOutlined />为「{stageProposalHint.stageName}」生成修改提案</button></div>}
        <div className="conversation-stream" aria-live="polite">
          {messages.map(message => <div key={message.id} className={`chat-message ${message.role}`}><span>{message.role === 'assistant' ? <ThunderboltOutlined /> : 'CA'}</span><div>{message.content}</div></div>)}
          {mode === 'home' && <div className="conversation-starters"><button onClick={() => startMode('analyze')}><LineChartOutlined /><span><b>解释账户表现</b><small>关联持仓、来源和阶段运行</small></span></button><button onClick={() => startMode('create')}><FolderOpenOutlined /><span><b>创建交易系统</b><small>先讨论，再确认写入草稿</small></span></button></div>}
        </div>
        <div className="ai-composer-wrap">
          {menu && <div className="composer-menu" role="menu" aria-label={menu === 'command' ? '动作菜单' : '引用菜单'}><div className="composer-menu-title">{menu === 'command' ? '发起动作' : '引用交易对象'}</div>{menu === 'command' ? commandOptions.map(option => <button key={option.command} role="menuitem" onClick={() => selectCommand(option)}><span className="menu-command">{option.command}</span><small>{option.description}</small></button>) : allReferences.map(reference => <button key={`${reference.type}-${reference.id}`} role="menuitem" onClick={() => addReference(reference)}>{referenceIcon(reference.type, reference.icon)}<span><b>{reference.label}</b><small>{typeLabels[reference.type]} · {reference.meta}</small></span></button>)}</div>}
          <div className="ai-composer">
            <div className="composer-rich-wrap" aria-label="当前输入上下文"><ComposerEditor parts={composerParts} refreshKey={composerRefresh} placeholder={selectedCommand ? '补充这次动作的要求，按回车发送' : '问任何交易系统问题，输入 @ 引用对象，输入 / 发起动作'} onPartsChange={next => { setComposerParts(next); const last = next.at(-1); setMenu(last?.kind === 'text' && last.value.endsWith('/') ? 'command' : last?.kind === 'text' && last.value.endsWith('@') ? 'reference' : null) }} onRemove={removeComposerPart} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }} /></div>
            <div className="composer-toolbar"><span><button onClick={() => appendTrigger('@')} aria-label="引用对象">@</button><button onClick={() => appendTrigger('/')} aria-label="选择动作">/</button></span><button className="send-button" onClick={send} aria-label="发送"><SendOutlined /></button></div>
          </div>
          <small className="composer-footnote"><SafetyCertificateOutlined />AI 可以直接读取；创建、修改和交易动作必须由你确认。</small>
        </div>
      </section>
      <section className="ai-work-canvas" aria-label="AI 工作画布">
        <div className="canvas-tabs"><button className={mode === 'home' ? 'active' : ''} onClick={() => setMode('home')}>工作面板</button>{mode !== 'home' && <span className="canvas-tab-current">{mode === 'create' ? '创建系统提案' : mode === 'modify' ? '策略修改提案' : '分析结果'}</span>}<span>结构化结果</span></div>
        {mode === 'home' && (docked
          ? <div className="ai-canvas-body ai-empty-canvas"><MessageOutlined /><h2>停靠中的 AI 工作台</h2><p>直接提问，或用上方建议卡为「{stageProposalHint?.stageName ?? '当前阶段'}」生成修改提案；输入 @ 可引用系统、阶段、运行和账户。</p></div>
          : <WorkbenchHome systems={systems} accounts={accounts} attentionItems={attentionItems} onStart={startMode} onOpenAttention={item => onOpenAttention?.(item)} onOpenSystemAI={id => onOpenSystemAI?.(id)} />)}
        {mode === 'create' && <CreateSystemCanvas onCreate={onCreateSystem} onOpenSystem={onOpenSystemAI ? id => onOpenSystemAI(id) : undefined} />}
        {mode === 'modify' && <ModifyStrategyCanvas key={`${activeConversationId}:${targetSystem?.id}:${targetStage?.id}`} system={targetSystem} stage={targetStage} revisionRequest={revisionRequest} savedState={activeConversation?.workState} onStateChange={workState => setConversationHistory(current => current.map(conversation => conversation.id === activeConversationId ? { ...conversation, workState } : conversation))} onApply={(systemId, stageId, prompt) => { onApplyStage(systemId, stageId, prompt); setMessages(current => [...current, { id: `applied-${Date.now()}`, role: 'assistant', content: `已按你的确认更新“${targetStage?.name ?? '当前阶段'}”工作草稿。发布版本保持不变，下一步可以查看阶段或运行一次验证。` }]) }} onOpen={onOpenStrategy} onRun={onRunStage} />}
        {mode === 'analyze' && (analysisReference.type === 'account' ? <AnalyzeCanvas account={analysisAccount} /> : <EvidenceObjectCanvas reference={analysisReference} />)}
      </section>
    </div>
  </main>
}
