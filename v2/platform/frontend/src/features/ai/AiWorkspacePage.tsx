import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, List } from 'antd'
import { useState } from 'react'
import { aiApi } from '../../api/endpoints'
import { AiChat } from './AiChat'

/** 平台级 AI 工作台：跨系统入口与默认首页。与停靠栏共享会话存储（前端设计 §8.5）。 */
export function AiWorkspacePage() {
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const conversations = useQuery({ queryKey: ['ai-conversations'], queryFn: () => aiApi.listConversations() })

  const create = useMutation({
    mutationFn: () => aiApi.createConversation('新会话'),
    onSuccess: (conv) => {
      qc.invalidateQueries({ queryKey: ['ai-conversations'] })
      setSelectedId(conv.id)
    },
  })

  return (
    <div className="platform-ai-home" style={{ display: 'flex', height: 'calc(100vh - 56px)' }}>
      <div className="ai-home-rail" style={{ width: 280, borderRight: '1px solid var(--p-line)',
        background: 'var(--p-surface)', overflowY: 'auto', padding: 12 }}>
        <Button block type="default" onClick={() => create.mutate()} style={{ marginBottom: 12 }}>
          新建会话
        </Button>
        <List
          dataSource={conversations.data ?? []}
          locale={{ emptyText: '还没有会话' }}
          renderItem={(conv) => (
            <List.Item
              style={{ cursor: 'pointer', padding: '8px 10px', borderRadius: 6,
                background: conv.id === selectedId ? '#eef3ff' : undefined }}
              onClick={() => setSelectedId(conv.id)}>
              <List.Item.Meta
                title={conv.title || '未命名会话'}
                description={conv.lastMessageAt
                  ? new Date(conv.lastMessageAt).toLocaleString('zh-CN',
                    { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                  : '空会话'}
              />
            </List.Item>
          )}
        />
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {selectedId ? (
          <AiChat conversationId={selectedId} onConversationCreated={setSelectedId} />
        ) : (
          <EmptyWorkspace onStarted={setSelectedId} />
        )}
      </div>
    </div>
  )
}

function EmptyWorkspace({ onStarted }: { onStarted: (id: string) => void }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  return (
    <div style={{ margin: 'auto', width: 'min(520px, calc(100% - 32px))', textAlign: 'center' }}>
      <h2>和你的全部交易系统一起工作</h2>
      <p style={{ color: '#888' }}>
        可以直接提问；引用对象和修改提案在系统内的工作台上更顺手。
      </p>
      <Input.TextArea rows={3} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="问任何交易系统问题…" />
      <Button type="primary" style={{ marginTop: 12 }} loading={pending}
        onClick={async () => {
          if (!text.trim()) return
          setPending(true)
          try {
            const conv = await aiApi.createConversation(text.slice(0, 20))
            await aiApi.send(conv.id, [{ type: 'text', text }])
            onStarted(conv.id)
            setText('')
          } finally {
            setPending(false)
          }
        }}>发送</Button>
    </div>
  )
}
