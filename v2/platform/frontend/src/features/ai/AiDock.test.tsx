import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWrapper } from '../../test/utils'
import { AiDock } from './AiDock'

function archiveCalls(fn: ReturnType<typeof vi.fn>) { return fn.mock.calls.length > 0 }

const conversation = vi.fn()
const createConversation = vi.fn()
const send = vi.fn()
const sendStream = vi.fn()
const confirm = vi.fn()
const reject = vi.fn()
vi.mock('../../api/endpoints', () => ({
  aiApi: {
    conversation: (...args: unknown[]) => conversation(...args),
    createConversation: (...args: unknown[]) => createConversation(...args),
    send: (...args: unknown[]) => send(...args),
    sendStream: (...args: unknown[]) => sendStream(...args),
    confirm: (...args: unknown[]) => confirm(...args),
    reject: (...args: unknown[]) => reject(...args),
  },
}))

beforeEach(() => {
  localStorage.setItem('platform.aiConversation.s1', 'c1')
  conversation.mockReset().mockResolvedValue({
    conversation: { id: 'c1', title: '首板接力', contextSystemId: 's1', lastMessageAt: null },
    messages: [{
      id: 'm1', seq: 1, role: 'assistant', createdAt: '2026-11-20T00:00:00Z',
      parts: { items: [
        { type: 'text', text: '我建议改盘前策略。' },
        { type: 'proposal', proposalId: 'p1' },
      ] },
    }],
    proposals: [{
      id: 'p1', status: 'ready', summary: '改盘前策略', lockRevision: 1,
      preview: { strategyChanges: [{ stageCode: 'PRE', before: '旧策略', after: '新策略' }], systemFields: {} },
    }],
  })
  createConversation.mockReset().mockResolvedValue({ id: 'c2', title: '首板接力', contextSystemId: 's1', lastMessageAt: null })
  send.mockReset().mockResolvedValue({})
  sendStream.mockReset().mockResolvedValue(undefined)
  confirm.mockReset().mockResolvedValue({ status: 'applied', revisionNo: 5 })
  reject.mockReset().mockResolvedValue({ status: 'rejected' })
})

describe('AiDock', () => {
  it('展示提案 diff，确认后调用 confirm 并通知外部', async () => {
    const user = userEvent.setup()
    const applied = vi.fn()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={applied} />,
      { wrapper: renderWrapper() })

    expect(await screen.findByText('修改提案')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /查看变更/ }))
    expect(screen.getByText('旧策略')).toBeInTheDocument()
    expect(screen.getByText('新策略')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '应用修改' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('p1', 1))
    await waitFor(() => expect(applied).toHaveBeenCalled())
  })

  it('输入消息后创建会话并发送系统引用', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    await user.type(screen.getByPlaceholderText(/把盘前阶段的策略/), '把盘前策略改成先看板块排名')
    await user.click(screen.getByRole('button', { name: /发送/ }))
    await waitFor(() => expect(createConversation).toHaveBeenCalledWith('', 's1'))
    await waitFor(() => expect(sendStream).toHaveBeenCalledWith('c2', [
      { type: 'reference', refType: 'system', refId: 's1', label: '首板接力' },
      { type: 'text', text: '把盘前策略改成先看板块排名' },
    ], expect.any(Function), expect.any(AbortSignal), expect.any(String)))
  })

  it('发送中可停止，保留已生成内容并可重试', async () => {
    localStorage.clear()
    let abortSignal: AbortSignal | undefined
    sendStream.mockImplementation((_id: string, _parts: unknown, _cb: unknown, signal: AbortSignal) => new Promise((_resolve, reject) => {
      abortSignal = signal
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    await user.type(screen.getByPlaceholderText(/把盘前阶段的策略/), '改成先看板块排名')
    await user.click(screen.getByRole('button', { name: /发送/ }))
    await waitFor(() => expect(sendStream).toHaveBeenCalled())
    await user.click(await screen.findByRole('button', { name: /停止/ }))
    expect(abortSignal?.aborted).toBe(true)
    expect(await screen.findByText(/已停止生成/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(sendStream).toHaveBeenCalledTimes(2))
  })

  it('新对话清空当前会话和 localStorage', async () => {
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    await screen.findByText('修改提案')
    await user.click(screen.getByRole('button', { name: '新建对话' }))
    await waitFor(() => expect(localStorage.getItem('platform.aiConversation.s1')).toBeNull())
    await waitFor(() => expect(screen.getByPlaceholderText(/把盘前阶段/)).toBeInTheDocument())
  })

  it('提供每次请求、自动和完全控制三种权限档位', async () => {
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    await user.click(screen.getByRole('button', { name: '设置权限' }))
    expect(screen.getAllByText('每次请求').length).toBeGreaterThan(1)
    expect(screen.getByText('自动')).toBeInTheDocument()
    expect(screen.getByText('完全控制')).toBeInTheDocument()
  })

  it('自动模式只自动应用草稿修改', async () => {
    localStorage.clear()
    localStorage.setItem('platform.aiPermission', 'auto')
    sendStream.mockImplementation(async (_id: string, _parts: unknown, onEvent: (event: unknown) => void) => {
      onEvent({ type: 'final', proposal: { id: 'p-auto', lockRevision: 3, actionType: 'patch_system_draft' } })
    })
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    await user.type(screen.getByPlaceholderText(/把盘前阶段的策略/), '调整盘前条件')
    await user.click(screen.getByRole('button', { name: /发送/ }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('p-auto', 3))
  })

  it('归档系统提案确认后回调 onArchived', async () => {
    conversation.mockResolvedValue({
      conversation: { id: 'c1', title: '首板接力', contextSystemId: 's1', lastMessageAt: null },
      messages: [{ id: 'm1', seq: 1, role: 'assistant', createdAt: '2026-11-20T00:00:00Z',
        parts: { items: [{ type: 'proposal', proposalId: 'p2' }] } }],
      proposals: [{ id: 'p2', status: 'ready', summary: '归档系统', lockRevision: 1,
        preview: { kind: 'deleteSystem', system: { name: '首板接力', code: 'FBBL', description: '', objective: '', applicability: '' } } }],
    })
    confirm.mockResolvedValue({ status: 'applied', systemId: 's1', archived: true })
    const user = userEvent.setup()
    const archived = vi.fn()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} onArchived={archived} />,
      { wrapper: renderWrapper() })
    expect(await screen.findByText('修改提案')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /查看变更/ }))
    await user.click(screen.getByRole('button', { name: '应用并归档' }))
    await waitFor(() => expect(archiveCalls(confirm)).toBe(true))
    await waitFor(() => expect(archived).toHaveBeenCalled())
  })

  it('忽略提案调用 reject', async () => {
    const user = userEvent.setup()
    render(<AiDock systemId="s1" systemName="首板接力" open onClose={() => {}} onApplied={() => {}} />,
      { wrapper: renderWrapper() })
    expect(await screen.findByText('修改提案')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /查看变更/ }))
    await user.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(reject).toHaveBeenCalledWith('p1', 1))
  })
})
