import { CloseOutlined, PlusOutlined, RobotOutlined, SendOutlined } from '@ant-design/icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { aiApi } from '../../api/endpoints'
import type { StreamEvent } from '../../api/endpoints'
import { AiMarkdown } from './AiMarkdown'
import { AiTrace, type AiTraceStep } from './AiTrace'
import type { Proposal } from '../../api/types'

export function AiCreateSheet({ open, onClose, onCreated }: {
  open: boolean
  onClose: () => void
  onCreated: (systemId: string) => void
}) {
  const qc = useQueryClient()
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingUser, setPendingUser] = useState('')
  const [streamText, setStreamText] = useState('')
  const [trace, setTrace] = useState<AiTraceStep[]>([])
  const [error, setError] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const conversation = useQuery({
    queryKey: ['ai-create-conversation', conversationId],
    queryFn: () => aiApi.conversation(conversationId!),
    enabled: Boolean(conversationId),
  })

  if (!open) return null
  const messages = conversation.data?.messages ?? []
  const proposals = conversation.data?.proposals ?? []
  const proposalById = new Map(proposals.map(p => [p.id, p]))

  async function send() {
    const message = text.trim()
    if (!message || busy) return
    setBusy(true); setError(''); setPendingUser(message); setStreamText(''); setTrace([])
    try {
      let convId = conversationId
      if (!convId) {
        const conv = await aiApi.createConversation('AI 新建系统')
        convId = conv.id
        setConversationId(conv.id)
      }
      await aiApi.sendStream(convId, [{ type: 'text', text: message }], (event: StreamEvent) => {
        if (event.type === 'status') {
          setTrace(prev => [
            ...prev.map(step => step.status === 'running' ? { ...step, status: 'done' as const } : step),
            { stage: event.stage, label: event.label, status: 'running' },
          ])
        } else if (event.type === 'delta') {
          setStreamText(prev => prev + event.text)
          setTrace(prev => prev.map(step => step.status === 'running' ? { ...step, status: 'done' as const } : step))
        } else if (event.type === 'final') {
          setTrace(prev => prev.map(step => ({ ...step, status: 'done' as const })))
        }
      })
      setText('')
      await qc.invalidateQueries({ queryKey: ['ai-create-conversation'] })
      setPendingUser(''); setStreamText('')
      setTimeout(() => scrollRef.current?.scrollTo?.({ top: 99999 }), 50)
    } catch (err) {
      setTrace(prev => prev.map((step, index) => ({
        ...step, status: index === prev.length - 1 ? 'error' as const : 'done' as const,
      })))
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function apply(proposal: Proposal) {
    setBusy(true); setError('')
    try {
      const result = await aiApi.confirm(proposal.id, proposal.lockRevision)
      if (result.systemId) {
        await qc.invalidateQueries({ queryKey: ['systems'] })
        onCreated(result.systemId)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally { setBusy(false) }
  }

  async function reject(proposal: Proposal) {
    try { await aiApi.reject(proposal.id, proposal.lockRevision) }
    catch (err) { setError((err as Error).message) }
  }

  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <div className="sheet" onMouseDown={e => e.stopPropagation()} style={{ height: 'min(720px, 88vh)' }}>
        <header className="sheet-head">
          <div><h3>让 AI 帮你建一套系统</h3><p>先描述判断过程，AI 给出系统草稿和阶段提案</p></div>
          <button className="sheet-close" onClick={onClose} aria-label="关闭"><CloseOutlined /></button>
        </header>
        <div ref={scrollRef} className="sheet-body" style={{ display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
          {!conversationId && (
            <div className="ai-start">
              <div className="ai-start-icon"><RobotOutlined /></div>
              <h2>先描述你的判断过程</h2>
              <p>AI 会整理成系统和阶段提案；你确认后才会创建。</p>
              {['创建一个首板接力系统：盘前定方向、盘中盯板块、盘后复盘',
                '做一个趋势跟随系统：收盘选股、次日开盘执行、跌破均线退出',
                '帮我建一个周度行业轮动系统：周末研究、周一调仓'].map(example => (
                <button key={example} className="ai-starter" onClick={() => setText(example)}>{example}</button>
              ))}
            </div>
          )}
          {messages.map(message => {
            const text = message.parts.items.filter(p => p.type === 'text').map(p => p.text).join('\n')
            return (
              <div key={message.id} className={`ai-turn ${message.role}`}>
                <div className="ai-author">{message.role === 'user' ? '你' : 'AI'}</div>
                {text && <div className="ai-bubble"><AiMarkdown text={text} /></div>}
                {message.parts.items.filter(p => p.type === 'proposal').map(p => {
                  const proposal = proposalById.get(p.proposalId ?? '')
                  return proposal ? <CreateProposal key={proposal.id} proposal={proposal} busy={busy}
                    onApply={() => apply(proposal)} onReject={() => reject(proposal)} /> : null
                })}
              </div>
            )
          })}
          <AiTrace steps={trace} active={busy} />
          {streamText && (
            <div className="ai-turn assistant">
              <div className="ai-author">AI</div>
              <div className="ai-bubble"><AiMarkdown text={streamText} /></div>
            </div>
          )}
          {pendingUser && (
            <div className="ai-turn user">
              <div className="ai-author">你</div>
              <div className="ai-bubble"><AiMarkdown text={pendingUser} /></div>
            </div>
          )}
          {error && <p className="ai-error">{error}</p>}
        </div>
        <div className="ai-composer" style={{ borderTopColor: 'var(--line-2)' }}>
          <textarea rows={3} value={text} onChange={e => setText(e.target.value)}
            placeholder="描述你要创建的交易系统…"
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
          <div className="ai-composer-foot">
            <span className="ai-composer-hint">{busy ? '模型请求中…' : 'AI 不会直接写库'}</span>
            <button className="ai-send" onClick={send} disabled={busy || !text.trim()}>
              <SendOutlined /> {busy ? '发送中' : '发送'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function CreateProposal({ proposal, busy, onApply, onReject }: {
  proposal: Proposal; busy: boolean; onApply: () => void; onReject: () => void
}) {
  const system = proposal.preview.system
  const stages = proposal.preview.stages ?? []
  return (
    <div className="ai-proposal">
      <div className="ai-proposal-head">
        <b>创建系统提案</b>
        <span>{proposal.status === 'ready' ? '待确认' : proposal.status}</span>
      </div>
      <div className="ai-proposal-body">
        <div style={{ marginTop: 3 }}>
          <strong style={{ marginLeft: 7, fontSize: 15 }}>{system?.name}</strong>
          {system?.description && <p className="ai-proposal-summary">{system.description}</p>}
        </div>
        {stages.map(stage => (
          <div key={stage.code} className="ai-diff">
            <div className="stage">{stage.name}</div>
            <div className="after">{stage.strategyText}</div>
          </div>
        ))}
      </div>
      {proposal.status === 'ready' && (
        <div className="ai-proposal-actions">
          <button className="btn primary small" disabled={busy} onClick={onApply}><PlusOutlined /> 创建这套系统</button>
          <button className="btn ghost small" disabled={busy} onClick={onReject}>忽略</button>
        </div>
      )}
    </div>
  )
}
