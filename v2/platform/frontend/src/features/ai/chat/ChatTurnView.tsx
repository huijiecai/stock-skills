import { CheckOutlined, CopyOutlined, ReloadOutlined } from '@ant-design/icons'
import { useState } from 'react'
import type { Proposal } from '../../../api/types'
import { AiMarkdown } from '../AiMarkdown'
import type { ChatTurn, PendingTurn } from './turns'
import { assistantText, userText } from './turns'

export function ChatTurnView({ turn, onOpenProposal, onRetry }: {
  turn: ChatTurn
  onOpenProposal: (proposal: Proposal) => void
  onRetry: (text: string) => void
}) {
  const reply = assistantText(turn.assistant)
  const question = userText(turn.user)
  return (
    <div className="chat-turn" data-turn={turn.id}>
      <div className="chat-row user">
        <div className="chat-author">你</div>
        <div className="chat-bubble"><AiMarkdown text={question} /></div>
        <CopyButton text={question} />
      </div>
      {(reply || turn.proposal || turn.status === 'error') && (
        <div className="chat-row assistant">
          <div className="chat-author">AI</div>
          <div className="chat-bubble">
            {reply && <AiMarkdown text={reply} />}
            {!reply && turn.status === 'error' && <p className="chat-muted">这一轮没有生成可读内容。</p>}
          </div>
        </div>
      )}
      {turn.proposal && (
        <ProposalSummary proposal={turn.proposal} onOpen={() => onOpenProposal(turn.proposal!)} />
      )}
      <div className="chat-turn-actions">
        {reply && <CopyButton text={reply} label="复制回复" />}
        <button type="button" onClick={() => onRetry(question)} title="重试这一轮">
          <ReloadOutlined /> 重试
        </button>
      </div>
    </div>
  )
}

export function PendingTurnView({ turn, onRetry }: { turn: PendingTurn; onRetry?: () => void }) {
  return (
    <div className="chat-turn pending" data-pending-turn={turn.id}>
      <div className="chat-row user">
        <div className="chat-author">你</div>
        <div className="chat-bubble"><AiMarkdown text={turn.text} /></div>
      </div>
      <div className="chat-row assistant">
        <div className="chat-author">AI</div>
        <div className="chat-bubble">
          {turn.streamText
            ? <AiMarkdown text={turn.streamText} />
            : <span className="chat-muted">{turn.status === 'submitting' ? '已发送，等待模型…' : '正在生成…'}</span>}
        </div>
      </div>
      {turn.steps.length > 0 && <ChatProcess steps={turn.steps} running={turn.status === 'streaming' || turn.status === 'submitting'} />}
      {turn.status === 'stopped' && (
        <p className="chat-notice">已停止生成，保留了已生成内容。{onRetry && <button type="button" className="chat-inline-action" onClick={onRetry}>重试</button>}</p>
      )}
      {turn.status === 'error' && (
        <p className="chat-error">{turn.error ?? '生成失败，请重试。'}{onRetry && <button type="button" className="chat-inline-action" onClick={onRetry}>重试</button>}</p>
      )}
    </div>
  )
}

function ProposalSummary({ proposal, onOpen }: { proposal: Proposal; onOpen: () => void }) {
  const status = proposal.status === 'ready' ? '待确认'
    : proposal.status === 'applied' ? '已应用'
      : proposal.status === 'conflict' ? '草稿已更新'
        : proposal.status === 'rejected' ? '已拒绝' : proposal.status
  return (
    <div className={`chat-proposal ${proposal.status}`}>
      <div className="chat-proposal-head">
        <b>修改提案</b>
        <span>{status}</span>
      </div>
      <p>{proposal.summary}</p>
      <button type="button" className="btn primary small" onClick={onOpen}>查看变更 →</button>
    </div>
  )
}

export function ChatProcess({ steps, running }: {
  steps: PendingTurn['steps']
  running: boolean
}) {
  return (
    <details className="chat-process" open={running}>
      <summary>处理过程 <span>{running ? '进行中' : '完成'}</span></summary>
      {steps.map(step => (
        <div className={`chat-process-step ${step.status}`} key={step.stage}>
          <span className="dot" />{step.label}
        </div>
      ))}
    </details>
  )
}

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch { /* clipboard may be unavailable; no false success */ }
  }
  return (
    <button type="button" className="chat-copy" onClick={copy} title={copied ? '已复制' : (label ?? '复制')} aria-label={copied ? '已复制' : (label ?? '复制')}>
      {copied ? <CheckOutlined /> : <CopyOutlined />}
    </button>
  )
}
