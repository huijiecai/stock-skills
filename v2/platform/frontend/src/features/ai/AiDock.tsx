import {
  ArrowRightOutlined, BlockOutlined, DownOutlined, FormOutlined, FullscreenExitOutlined, FullscreenOutlined,
  HistoryOutlined, InboxOutlined, MinusOutlined, PushpinOutlined, RobotOutlined, SafetyOutlined, SendOutlined, StopOutlined,
} from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { aiApi, systemsApi } from '../../api/endpoints'
import type { StreamEvent } from '../../api/endpoints'
import type { Conversation, Proposal } from '../../api/types'
import { ChatTurnView, PendingTurnView } from './chat/ChatTurnView'
import { ProposalDrawer } from './chat/ProposalDrawer'
import { buildTurns, type PendingTurn } from './chat/turns'
import { useStickToBottom } from './chat/useStickToBottom'

type InputPhase = 'idle' | 'submitting' | 'streaming' | 'stopping' | 'error'

const RECT_KEY = 'platform.aiDock.rect'
const MAX_KEY = 'platform.aiDock.maximized'

function readRect() {
  try {
    const raw = localStorage.getItem(RECT_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { x: number; y: number; w: number; h: number }
    if ([value.x, value.y, value.w, value.h].every(Number.isFinite)) return value
  } catch { /* ignore corrupt layout */ }
  return null
}

export function AiDock({ systemId, systemName, open, onClose, onApplied, onArchived, floating, onToggleFloat, width = 392, onWidthChange, embedded = false, controlledConversationId, onConversationChange, hideChrome = false, conversationTitle, theme }: {
  systemId: string
  systemName: string
  open: boolean
  onClose: () => void
  onApplied: () => void
  onArchived?: () => void
  floating?: boolean
  onToggleFloat?: () => void
  width?: number
  onWidthChange?: (width: number) => void
  embedded?: boolean
  controlledConversationId?: string | null
  onConversationChange?: (id: string | null) => void
  hideChrome?: boolean
  conversationTitle?: string
  theme?: 'mist' | 'night'
}) {
  const qc = useQueryClient()
  const storageKey = `platform.aiConversation.${systemId}`
  const [internalConversationId, setInternalConversationId] = useState<string | null>(() => localStorage.getItem(storageKey))
  const conversationId = controlledConversationId !== undefined ? controlledConversationId : internalConversationId
  const setConversationId = (id: string | null) => {
    setInternalConversationId(id)
    onConversationChange?.(id)
  }
  const [text, setText] = useState('')
  const [phase, setPhase] = useState<InputPhase>('idle')
  const [pendingTurn, setPendingTurn] = useState<PendingTurn | null>(null)
  const [error, setError] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const [permission, setPermission] = useState<'ask' | 'auto' | 'full'>(() => {
    const saved = localStorage.getItem('platform.aiPermission')
    return saved === 'auto' || saved === 'full' ? saved : 'ask'
  })
  const [mentions, setMentions] = useState<{ id: string; name: string }[]>([])
  const [mentionOpen, setMentionOpen] = useState(false)
  const [savedModel, setModel] = useState(() => localStorage.getItem('platform.aiModel'))
  const [controlMenu, setControlMenu] = useState<'model' | 'permission' | null>(null)
  const [permissionConfirm, setPermissionConfirm] = useState(false)
  const [maximized, setMaximized] = useState(() => localStorage.getItem(MAX_KEY) === 'true')
  const [rect, setRect] = useState(() => readRect() ?? {
    x: Math.max(16, window.innerWidth - 424), y: 84,
    w: 400, h: Math.min(700, window.innerHeight - 104),
  })
  const [drawer, setDrawer] = useState<Proposal | null>(null)
  const [drawerError, setDrawerError] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const busy = phase !== 'idle' && phase !== 'error'
  useEffect(() => () => abortRef.current?.abort(), [])

  const conversation = useQuery({
    queryKey: ['ai-conversation', conversationId],
    queryFn: () => aiApi.conversation(conversationId!),
    enabled: Boolean(conversationId),
  })
  const models = useQuery({ queryKey: ['ai-models'], queryFn: () => aiApi.models(), staleTime: 60_000 })
  const model = savedModel && (!models.data || models.data.models.includes(savedModel))
    ? savedModel : models.data?.default || 'deepseek-chat'
  useEffect(() => { if (savedModel) localStorage.setItem('platform.aiModel', savedModel) }, [savedModel])
  const draft = useQuery({ queryKey: ['draft', systemId], queryFn: () => systemsApi.draft(systemId), enabled: Boolean(systemId) })
  const conversations = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: () => aiApi.listConversations(),
    enabled: showHistory,
  })
  const turns = buildTurns(conversation.data?.messages ?? [], conversation.data?.proposals ?? [])
  const scroll = useStickToBottom<HTMLDivElement>(
    `${conversation.data?.messages.length ?? 0}:${pendingTurn?.streamText.length ?? 0}:${pendingTurn?.steps.length ?? 0}`,
  )

  useEffect(() => {
    localStorage.setItem(RECT_KEY, JSON.stringify(rect))
  }, [rect])
  useEffect(() => {
    localStorage.setItem(MAX_KEY, String(maximized))
  }, [maximized])
  useEffect(() => {
    scroll.reset()
  }, [conversationId, open]) // eslint-disable-line react-hooks/exhaustive-deps

  function resetConversation() {
    if (busy) return
    localStorage.removeItem(storageKey)
    setConversationId(null); setText(''); setPendingTurn(null); setPhase('idle'); setError('')
    setDrawer(null); setDrawerError('')
    setMentions([]); setMentionOpen(false); setShowHistory(false)
    qc.removeQueries({ queryKey: ['ai-conversation'] })
  }

  async function ensureConversation(signal: AbortSignal): Promise<string> {
    if (conversationId) {
      try { await aiApi.conversation(conversationId); return conversationId }
      catch { localStorage.removeItem(storageKey); setConversationId(null) }
    }
    const conv = await aiApi.createConversation('', systemId)
    if (signal.aborted) return conv.id
    localStorage.setItem(storageKey, conv.id)
    qc.setQueryData<Conversation[]>(['ai-conversations'], list => [conv, ...(list ?? []).filter(item => item.id !== conv.id)])
    setConversationId(conv.id)
    qc.invalidateQueries({ queryKey: ['ai-conversations'] })
    return conv.id
  }

  async function sendMessage(message: string) {
    const value = message.trim()
    if (!value || busy) return
    const controller = new AbortController()
    abortRef.current = controller
    setError(''); setPhase('submitting'); setText('')
    setPendingTurn({ id: `pending-${Date.now()}`, text: value, streamText: '', steps: [], status: 'submitting' })
    scroll.toBottom()
    try {
      const convId = await ensureConversation(controller.signal)
      controller.signal.throwIfAborted()
      const parts: { type: string; text?: string; refType?: string; refId?: string; label?: string }[] = [
        { type: 'reference', refType: 'system', refId: systemId, label: systemName },
        ...mentions.map(mention => ({ type: 'reference', refType: 'stage', refId: mention.id, label: mention.name })),
        { type: 'text', text: value },
      ]
      let finalProposal: Proposal | null = null
      await aiApi.sendStream(convId, parts, (event: StreamEvent) => {
        if (event.type === 'status') {
          setPendingTurn(prev => prev && {
            ...prev,
            steps: [
              ...prev.steps.map(step => step.status === 'running' ? { ...step, status: 'done' as const } : step),
              { stage: event.stage, label: event.label, status: 'running' },
            ],
          })
        } else if (event.type === 'delta') {
          setPhase('streaming')
          setPendingTurn(prev => prev && {
            ...prev,
            status: 'streaming',
            streamText: prev.streamText + event.text,
            steps: prev.steps.map(step => step.status === 'running' ? { ...step, status: 'done' as const } : step),
          })
        } else if (event.type === 'final') {
          finalProposal = event.proposal
          setPendingTurn(prev => prev && {
            ...prev,
            steps: prev.steps.map(step => ({ ...step, status: 'done' as const })),
          })
        }
      }, controller.signal, model || undefined)
      const autoConfirm = finalProposal as Proposal | null
      const canAutoApply = autoConfirm && (permission === 'full'
        || (permission === 'auto' && autoConfirm.actionType === 'patch_system_draft'))
      if (canAutoApply && !controller.signal.aborted) {
        try {
          const result = await aiApi.confirm(autoConfirm.id, autoConfirm.lockRevision)
          await qc.invalidateQueries({ queryKey: ['systems'] })
          await qc.invalidateQueries({ queryKey: ['draft', systemId] })
          if (result.archived) onArchived?.()
          else onApplied()
        }
        catch (err) { setError((err as Error).message) }
      }
      await qc.invalidateQueries({ queryKey: ['ai-conversation'] })
      await qc.invalidateQueries({ queryKey: ['ai-conversations'] })
      setPendingTurn(null); setMentions([]); setMentionOpen(false)
      setPhase('idle')
    } catch (err) {
      if (controller.signal.aborted) {
        setPendingTurn(prev => prev && { ...prev, status: 'stopped' })
        setPhase('idle')
      } else {
        setPendingTurn(prev => prev && {
          ...prev,
          status: 'error',
          error: (err as Error).message,
          steps: prev.steps.map((step, index) => ({
            ...step, status: index === prev.steps.length - 1 ? 'error' as const : 'done' as const,
          })),
        })
        setPhase('error')
        setError((err as Error).message)
        setText(value)
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  function stop() {
    if (phase !== 'submitting' && phase !== 'streaming') return
    setPhase('stopping')
    abortRef.current?.abort()
  }

  async function retry(value: string) {
    if (busy) return
    await sendMessage(value)
  }

  const apply = useMutation({
    mutationFn: (proposal: Proposal) => aiApi.confirm(proposal.id, proposal.lockRevision),
    onSuccess: async (result) => {
      setDrawer(null); setDrawerError('')
      await qc.invalidateQueries({ queryKey: ['ai-conversation'] })
      await qc.invalidateQueries({ queryKey: ['systems'] })
      if (result.archived) onArchived?.()
      else onApplied()
    },
    onError: (err: Error) => setDrawerError(err.message),
  })
  const reject = useMutation({
    mutationFn: (proposal: Proposal) => aiApi.reject(proposal.id, proposal.lockRevision),
    onSuccess: async () => {
      setDrawer(null); setDrawerError('')
      await qc.invalidateQueries({ queryKey: ['ai-conversation'] })
    },
    onError: (err: Error) => setDrawerError(err.message),
  })

  function startFloatDrag(event: React.PointerEvent<HTMLElement>) {
    if (!floating || maximized || (event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    const start = { x: event.clientX, y: event.clientY, left: rect.x, top: rect.y }
    const onMove = (e: PointerEvent) => setRect(prev => ({
      ...prev,
      x: Math.max(4, Math.min(window.innerWidth - 120, start.left + e.clientX - start.x)),
      y: Math.max(64, Math.min(window.innerHeight - 80, start.top + e.clientY - start.y)),
    }))
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.style.cursor = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    document.body.style.cursor = 'move'
  }

  function startFloatResize(event: React.PointerEvent<HTMLElement>) {
    if (!floating || maximized) return
    event.preventDefault(); event.stopPropagation()
    const start = { x: event.clientX, y: event.clientY, w: rect.w, h: rect.h }
    const onMove = (e: PointerEvent) => setRect(prev => ({
      ...prev,
      w: Math.max(360, Math.min(window.innerWidth - 24, start.w + e.clientX - start.x)),
      h: Math.max(420, Math.min(window.innerHeight - 76, start.h + e.clientY - start.y)),
    }))
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    document.body.style.cursor = 'nwse-resize'
  }

  function startDockResize(event: React.PointerEvent<HTMLElement>) {
    if (floating || !onWidthChange) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width
    const onMove = (e: PointerEvent) => onWidthChange(Math.max(340, Math.min(620, startWidth + startX - e.clientX)))
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    document.body.style.cursor = 'col-resize'
  }

  const floatingStyle: React.CSSProperties | undefined = floating
    ? maximized
      ? { top: 76, left: 16, right: 16, width: 'auto', height: 'calc(100vh - 96px)' }
      : {
        top: `clamp(6px, ${rect.y}px, calc(100dvh - min(${rect.h}px, 100dvh - 12px) - 6px))`,
        left: `clamp(6px, ${rect.x}px, calc(100vw - min(${rect.w}px, 100vw - 12px) - 6px))`,
        right: 'auto', width: rect.w, height: rect.h,
      }
    : undefined

  if (!open) return null
  const systemConversations = (conversations.data ?? []).filter(c => c.contextSystemId === systemId)

  return (
    <aside className={`ai-panel ${floating ? 'floating' : ''} ${floating && maximized ? 'maximized' : ''} ${embedded ? 'embedded' : ''}`}
      style={floatingStyle} aria-label="AI 协作">
      {!floating && onWidthChange && <div className="ai-dock-resizer" onPointerDown={startDockResize} role="separator" aria-label="调整 AI 面板宽度" />}
      {floating && !maximized && <div className="ai-float-resize" onPointerDown={startFloatResize} aria-label="调整浮窗大小" role="separator" />}
      {!hideChrome && (embedded ? (
        <header className="ai-head embedded-head">
          <span className="ai-mark"><RobotOutlined /></span>
          <div className="ai-title"><b>AI 助手</b><span>只写草稿</span></div>
          <div className="ai-head-actions">
            <button onClick={() => setShowHistory(v => !v)} title="历史对话" aria-label="历史对话"><HistoryOutlined /></button>
            <button onClick={resetConversation} title="新建对话" aria-label="新建对话"><FormOutlined aria-hidden="true" /></button>
          </div>
        </header>
      ) : (
      <header className="ai-head" onPointerDown={startFloatDrag} style={{ cursor: floating && !maximized ? 'move' : undefined }}>
        <span className="ai-mark"><RobotOutlined /></span>
        <div className="ai-title"><b>{conversationTitle || 'AI 对话'}</b><span>{systemName}</span></div>
        <div className="ai-head-actions">
          <button onClick={() => setShowHistory(v => !v)} title="历史对话" aria-label="历史对话"><HistoryOutlined /></button>
          <button disabled={busy} onClick={resetConversation} title="新建对话" aria-label="新建对话"><FormOutlined aria-hidden="true" /></button>
          {onToggleFloat && (
            <button className="ai-float-button" onClick={onToggleFloat}
              title={floating ? '停靠到右侧' : '转为浮窗'} aria-label={floating ? '停靠到右侧' : '转为浮窗'}>
              {floating ? <PushpinOutlined /> : <BlockOutlined />}
            </button>
          )}
          {onToggleFloat && (
            <button className="ai-max-button" onClick={() => {
              const next = !floating || !maximized
              if (!floating) {
                localStorage.setItem(MAX_KEY, String(next))
                onToggleFloat()
              }
              setMaximized(next)
            }} title={floating && maximized ? '还原大小' : '放大'} aria-label={floating && maximized ? '还原大小' : '放大'}>
              {floating && maximized ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            </button>
          )}
          <button onClick={onClose} title="收起 AI" aria-label="收起 AI"><MinusOutlined /></button>
        </div>
      </header>
      ))}

      {showHistory && <button className="ai-history-scrim" onClick={() => setShowHistory(false)} aria-label="关闭历史对话" />}
      {showHistory && (
        <div className="ai-history-popover">
          <div className="ai-history-label">历史对话<button className="ai-history-close" onClick={() => setShowHistory(false)} aria-label="关闭历史对话">×</button></div>
          {systemConversations.length === 0 && <p className="muted" style={{ fontSize: 10 }}>这个系统还没有历史对话</p>}
          {systemConversations.map(c => (
            <div className="ai-history-item" key={c.id}>
              <button disabled={busy} className={`ai-history-row ${c.id === conversationId ? 'active' : ''}`}
                onClick={() => {
                  localStorage.setItem(storageKey, c.id)
                  setConversationId(c.id); setPendingTurn(null); setPhase('idle'); setError('')
                  setDrawer(null); setShowHistory(false); setText(''); setMentions([]); setMentionOpen(false)
                }}>
                <span>{c.title || '未命名对话'}</span>
                <small>{c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleDateString('zh-CN') : '空白'}</small>
              </button>
              <button className="ai-history-archive" title="归档对话" aria-label={`归档 ${c.title || '未命名对话'}`}
                onClick={async event => {
                  event.stopPropagation()
                  await aiApi.archiveConversation(c.id)
                  await qc.invalidateQueries({ queryKey: ['ai-conversations'] })
                  if (c.id === conversationId) resetConversation()
                }}><InboxOutlined aria-hidden="true" /></button>
            </div>
          ))}
        </div>
      )}

      <div className="ai-body" ref={scroll.ref} onScroll={scroll.onScroll} aria-live="polite">
        {!conversationId && !pendingTurn && (
          <div className="ai-empty">
            <div className="ai-empty-head"><h3>今天想推演什么？</h3></div>
            <p>梳理判断条件、检查策略漏洞，或为当前草稿提出修改。</p>
            {['梳理当前系统的判断流程',
              '检查入场和退出条件是否冲突',
              '帮我完善盘前筛选规则'].map(example => (
              <button key={example} className="ai-starter" onClick={() => setText(example)}>
                <span>{example}</span><ArrowRightOutlined />
              </button>
            ))}
          </div>
        )}
        {turns.map(turn => (
          <ChatTurnView key={turn.id} turn={turn} onOpenProposal={p => { setDrawer(p); setDrawerError('') }} onRetry={retry} />
        ))}
        {pendingTurn && <PendingTurnView turn={pendingTurn} onRetry={() => void retry(pendingTurn.text)} />}
        {!scroll.following && (
          <button type="button" className="chat-bottom" onClick={scroll.toBottom}>回到底部 ↓</button>
        )}
      </div>

      <div className="ai-composer">
        {mentions.length > 0 && <div className="ai-composer-chips">{mentions.map(mention => <span key={mention.id}>@{mention.name}<button onClick={() => setMentions(items => items.filter(item => item.id !== mention.id))}>×</button></span>)}</div>}
        {mentionOpen && <div className="ai-mention-pop"><span>引用阶段</span>{draft.data?.content.stages.length ? draft.data.content.stages.map(stage => (
          <button key={stage.stage_id} onClick={() => {
            setMentions(items => items.some(item => item.id === stage.stage_id) ? items : [...items, { id: stage.stage_id, name: stage.name }])
            setText(value => `${value.replace(/@$/, '')}@${stage.name} `)
            setMentionOpen(false)
          }}>{stage.name}</button>
        )) : <small>当前系统还没有阶段</small>}</div>}
        <textarea value={text} onChange={e => { setText(e.target.value); if (e.target.value.endsWith('@')) setMentionOpen(true) }} rows={3}
          aria-label="给 AI 的消息"
          placeholder="例如：把盘前阶段的策略改成先看板块排名"
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              void sendMessage(text)
            }
          }} />
        <div className="ai-composer-foot">
          <button className="ai-plus" title="引用阶段" aria-label="引用阶段" aria-expanded={mentionOpen} onClick={() => setMentionOpen(v => !v)}>@</button>
          <div className="ai-control-wrap">
            <button className="ai-control" onClick={() => setControlMenu(controlMenu === 'permission' ? null : 'permission')} aria-label="设置权限" aria-expanded={controlMenu === 'permission'}>
              <SafetyOutlined /><b>{permission === 'ask' ? '每次请求' : permission === 'auto' ? '自动' : '完全控制'}</b><DownOutlined />
            </button>
            <button className="ai-control ai-model-control" onClick={() => setControlMenu(controlMenu === 'model' ? null : 'model')} aria-label="选择模型" aria-expanded={controlMenu === 'model'}>
              <span>模型</span><b>{model}</b><DownOutlined />
            </button>
            {controlMenu && <button className="ai-control-scrim" onClick={() => setControlMenu(null)} aria-label="关闭选项" />}
            {controlMenu === 'model' && <div className="ai-control-menu">
              <span className="ai-control-menu-label">模型</span>
              {(models.data?.models ?? [model]).map(name => <button key={name} className={name === model ? 'on' : ''} onClick={() => { setModel(name); setControlMenu(null) }}><span>{name}</span><small>{name.includes('flash') ? '低延迟' : name.includes('reason') ? '深度推理' : '通用'}</small></button>)}
            </div>}
            {controlMenu === 'permission' && <div className="ai-control-menu permission">
              <span className="ai-control-menu-label">对话权限</span>
              <button className={permission === 'ask' ? 'on' : ''} onClick={() => { setPermission('ask'); localStorage.setItem('platform.aiPermission','ask'); setControlMenu(null) }}><span>每次请求</span><small>AI 每次修改前都等待你的确认</small></button>
              <button className={permission === 'auto' ? 'on' : ''} onClick={() => { setPermission('auto'); localStorage.setItem('platform.aiPermission','auto'); setControlMenu(null) }}><span>自动</span><small>AI 自动处理草稿修改，创建和归档仍会请求确认</small></button>
              <button className={permission === 'full' ? 'on' : ''} onClick={() => { setControlMenu(null); setPermissionConfirm(true) }}><span>完全控制</span><small>AI 可以直接执行所有已支持的操作</small></button>
            </div>}
          </div>
          <span className="ai-composer-hint">
            {phase === 'submitting' ? '已发送，等待模型…'
              : phase === 'streaming' ? '正在生成…'
                : phase === 'stopping' ? '正在停止…'
                  : error ? <span style={{ color: 'var(--up)' }}>{error}</span>
                    : ''}
          </span>
          {busy ? (
            <button className="ai-send stop" onClick={stop} disabled={phase === 'stopping'}>
              <StopOutlined /> {phase === 'stopping' ? '停止中' : '停止'}
            </button>
          ) : (
            <button className="ai-send" onClick={() => void sendMessage(text)} disabled={!text.trim()}>
              <SendOutlined /> 发送
            </button>
          )}
        </div>
          {permissionConfirm && <div className="ai-permission-confirm">
            <b>启用完全控制？</b>
            <p>AI 将直接应用草稿、创建和归档操作。你可以随时切回每次请求。</p>
            <div><button onClick={() => setPermissionConfirm(false)}>取消</button><button onClick={() => { setPermission('full'); localStorage.setItem('platform.aiPermission','full'); setPermissionConfirm(false) }}>启用</button></div>
          </div>}

      </div>

      {drawer && (
        <ProposalDrawer proposal={drawer} theme={theme} onClose={() => { setDrawer(null); setDrawerError('') }}
          onApply={() => apply.mutate(drawer)} onReject={() => reject.mutate(drawer)}
          busy={apply.isPending || reject.isPending} error={drawerError} />
      )}
    </aside>
  )
}
