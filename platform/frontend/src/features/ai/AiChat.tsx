import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Input, Space, Tag, Typography, message } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { aiApi } from '../../api/endpoints'
import type { Message, Proposal } from '../../api/types'

/** AI 聊天核心（停靠栏与平台级工作台共用同一会话存储）。 */
export function AiChat(props: {
  conversationId: string | null
  onConversationCreated: (id: string) => void
  systemId?: string
  stageOptions?: { id: string; name: string; code: string }[]
  onApplied?: () => void
}) {
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [extraRefs, setExtraRefs] = useState<{ refType: string; refId: string; label: string }[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)

  const conversation = useQuery({
    queryKey: ['ai-conversation', props.conversationId],
    queryFn: () => aiApi.conversation(props.conversationId!),
    enabled: Boolean(props.conversationId),
  })

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [conversation.data?.messages?.length])

  const send = useMutation({
    mutationFn: async (parts: { type: string; text?: string; refType?: string; refId?: string; label?: string }[]) => {
      let convId = props.conversationId
      if (!convId) {
        const conv = await aiApi.createConversation('策略讨论', props.systemId)
        convId = conv.id
        props.onConversationCreated(conv.id)
      }
      return aiApi.send(convId, parts)
    },
    onSuccess: () => {
      setText('')
      setExtraRefs([])
      qc.invalidateQueries({ queryKey: ['ai-conversation', props.conversationId] })
      qc.invalidateQueries({ queryKey: ['ai-conversations'] })
    },
    onError: (e: Error) => message.error(e.message),
  })

  const sendProposalRequest = (stage: { id: string; name: string; code: string }) => {
    send.mutate([
      { type: 'reference', refType: 'stage', refId: stage.id, label: stage.name },
      { type: 'text', text: `请为「${stage.name}」生成修改提案` },
    ])
  }

  const messages = conversation.data?.messages ?? []
  const proposals = conversation.data?.proposals ?? []
  const proposalById = new Map(proposals.map((p: Proposal) => [p.id, p]))
  const hasReadyProposal = proposals.some((p: Proposal) => p.status === 'ready')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
        {!props.conversationId && (
          <div style={{ color: '#888', marginBottom: 12 }}>
            和你的交易系统一起工作。可以直接提问；修改类请求会先生成提案，确认后才写入草稿。
          </div>
        )}
        {/* 建议卡：有可提案阶段且当前无待确认提案时显示（点击才创建提案会话，PRD §25 策略协作） */}
        {(props.stageOptions?.length ?? 0) > 0 && !hasReadyProposal && (
          <Space direction="vertical" style={{ width: '100%', marginBottom: 12 }}>
            {props.stageOptions!.slice(0, 5).map((stage) => (
              <button key={stage.id} className="ai-suggest-card"
                onClick={() => sendProposalRequest(stage)}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>为「{stage.name}」生成修改提案</div>
                <div style={{ color: 'var(--p-soft)', fontSize: 12, marginTop: 2 }}>
                  基于当前策略指令讨论修改（点击创建提案会话）
                </div>
              </button>
            ))}
          </Space>
        )}
        {messages.map((m: Message) => (
          <MessageBubble key={m.id} message={m}
            proposal={m.parts.items
              .filter((p) => p.type === 'proposal')
              .map((p) => proposalById.get(p.proposalId ?? ''))
              .find(Boolean) ?? undefined}
            onApplied={props.onApplied} />
        ))}
        {send.isPending && <div style={{ color: '#aaa' }}>AI 正在思考…</div>}
      </div>

      {extraRefs.length > 0 && (
        <div style={{ padding: '4px 12px 0' }}>
          {extraRefs.map((r) => (
            <Tag key={r.refId} closable onClose={() =>
              setExtraRefs((rs) => rs.filter((x) => x.refId !== r.refId))}>
              @{r.label}
            </Tag>
          ))}
        </div>
      )}
      <div style={{ padding: 12, borderTop: '1px solid #eee' }}>
        <Space.Compact style={{ width: '100%' }}>
          <Button style={{ marginRight: 8 }}
            onClick={() => {
              const stage = props.stageOptions?.[0]
              if (stage) setExtraRefs((rs) =>
                rs.some((x) => x.refId === stage.id)
                  ? rs
                  : [...rs, { refType: 'stage', refId: stage.id, label: stage.name }])
            }}>@</Button>
          <Input.TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="问任何问题；修改类请求会先生成提案"
            autoSize={{ minRows: 1, maxRows: 4 }}
            onPressEnter={(e) => {
              if (!e.shiftKey) {
                e.preventDefault()
                if (text.trim()) send.mutate([
                  ...extraRefs.map((r) => ({ type: 'reference', ...r })),
                  { type: 'text', text },
                ])
              }
            }}
          />
          <Button type="primary" loading={send.isPending} style={{ marginLeft: 8 }}
            onClick={() => text.trim() && send.mutate([
              ...extraRefs.map((r) => ({ type: 'reference', ...r })),
              { type: 'text', text },
            ])}>发送</Button>
        </Space.Compact>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          AI 可以直接读取；创建、修改必须由你确认。
        </Typography.Text>
      </div>
    </div>
  )
}

function MessageBubble({ message: m, proposal, onApplied }: {
  message: Message
  proposal?: Proposal
  onApplied?: () => void
}) {
  const qc = useQueryClient()
  const isUser = m.role === 'user'
  const texts = m.parts.items.filter((p) => p.type === 'text')

  const confirm = useMutation({
    mutationFn: () => aiApi.confirm(proposal!.id, proposal!.lockRevision),
    onSuccess: () => {
      message.success('提案已应用，工作草稿已更新')
      qc.invalidateQueries({ queryKey: ['draft'] })
      qc.invalidateQueries({ queryKey: ['systems'] })
      qc.invalidateQueries({ queryKey: ['ai-conversation'] })
      onApplied?.()
    },
    onError: (e: Error) => message.error(e.message),
  })
  const reject = useMutation({
    mutationFn: () => aiApi.reject(proposal!.id, proposal!.lockRevision),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-conversation'] }),
  })

  return (
    <div style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start',
      marginBottom: 10 }}>
      <div className={`ai-bubble ${isUser ? 'ai-bubble-user' : 'ai-bubble-assistant'}`}>
        {texts.map((t, i) => (
          <div key={i} style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div>
        ))}
        {proposal && <ProposalCard proposal={proposal}
          onConfirm={() => confirm.mutate()} onReject={() => reject.mutate()}
          busy={confirm.isPending || reject.isPending} />}
      </div>
    </div>
  )
}

function ProposalCard({ proposal, onConfirm, onReject, busy }: {
  proposal: Proposal
  onConfirm: () => void
  onReject: () => void
  busy: boolean
}) {
  return (
    <Alert style={{ marginTop: 8 }} type={proposal.status === 'ready' ? 'warning' : 'info'}
      message={<Space><strong>修改提案</strong>
        <Tag>{statusLabel(proposal.status)}</Tag></Space>}
      description={
        <div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{proposal.summary}</div>
          {proposal.preview.strategyChanges.map((c) => (
            <div key={c.stageCode} style={{ marginBottom: 8, fontSize: 12 }}>
              <Tag>{c.stageCode}</Tag>
              {c.before && <div style={{ color: '#c00', textDecoration: 'line-through',
                whiteSpace: 'pre-wrap' }}>{c.before}</div>}
              <div style={{ color: '#060', whiteSpace: 'pre-wrap' }}>{c.after}</div>
            </div>
          ))}
          {Object.entries(proposal.preview.systemFields).map(([k, [before, after]]) => (
            <div key={k} style={{ fontSize: 12, marginBottom: 4 }}>
              <Tag>{k}</Tag>
              <span style={{ color: '#c00' }}>{String(before)}</span>
              {' → '}
              <span style={{ color: '#060' }}>{String(after)}</span>
            </div>
          ))}
          {proposal.status === 'ready' && (
            <Space style={{ marginTop: 8 }}>
              <Button size="small" type="primary" loading={busy} onClick={onConfirm}>
                应用到工作草稿
              </Button>
              <Button size="small" disabled={busy} onClick={onReject}>忽略</Button>
            </Space>
          )}
        </div>
      } />
  )
}

function statusLabel(status: Proposal['status']): string {
  return { ready: '待确认', applied: '已应用', rejected: '已忽略',
    conflict: '基线冲突', failed: '失败', expired: '已过期' }[status]
}
