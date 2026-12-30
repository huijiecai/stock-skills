import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWrapper } from '../../test/utils'
import { AiCreateSheet } from './AiCreateSheet'

const createConversation = vi.fn()
const send = vi.fn()
const sendStream = vi.fn()
const conversation = vi.fn()
const confirm = vi.fn()
vi.mock('../../api/endpoints', () => ({
  aiApi: {
    createConversation: (...args: unknown[]) => createConversation(...args),
    send: (...args: unknown[]) => send(...args),
    sendStream: (...args: unknown[]) => sendStream(...args),
    conversation: (...args: unknown[]) => conversation(...args),
    confirm: (...args: unknown[]) => confirm(...args),
    reject: vi.fn(),
  },
}))

beforeEach(() => {
  createConversation.mockReset().mockResolvedValue({ id: 'c1', title: 'AI 新建系统', contextSystemId: null, lastMessageAt: null })
  send.mockReset().mockResolvedValue({})
  sendStream.mockReset().mockResolvedValue(undefined)
  conversation.mockReset().mockResolvedValue({
    conversation: { id: 'c1', title: 'AI 新建系统', contextSystemId: null, lastMessageAt: null },
    messages: [{
      id: 'm1', seq: 1, role: 'assistant', createdAt: '2026-11-20T00:00:00Z',
      parts: { items: [{ type: 'proposal', proposalId: 'p1' }] },
    }],
    proposals: [{
      id: 'p1', status: 'ready', summary: '创建首板接力', lockRevision: 1,
      preview: {
        kind: 'createSystem',
        system: { name: '首板接力', code: 'FBBL', description: '盘前定方向', objective: '', applicability: '' },
        stages: [{ code: 'PRE', name: '盘前定方向', strategyText: '看隔夜消息' }],
      },
    }],
  })
  confirm.mockReset().mockResolvedValue({ status: 'applied', systemId: 'sys-new', revisionNo: 1 })
})

describe('AiCreateSheet', () => {
  it('对话创建提案，确认后回调新系统 id', async () => {
    const user = userEvent.setup()
    const created = vi.fn()
    render(<AiCreateSheet open onClose={() => {}} onCreated={created} />, { wrapper: renderWrapper() })

    await user.type(screen.getByPlaceholderText(/描述你要创建的交易系统/), '创建一个首板接力系统')
    await user.click(screen.getByRole('button', { name: /发送/ }))
    await waitFor(() => expect(createConversation).toHaveBeenCalled())
    await waitFor(() => expect(sendStream).toHaveBeenCalledWith('c1', [{ type: 'text', text: '创建一个首板接力系统' }], expect.any(Function)))

    expect(await screen.findByText('创建系统提案')).toBeInTheDocument()
    expect(screen.getByText('首板接力')).toBeInTheDocument()
    expect(screen.getAllByText('盘前定方向').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: /创建这套系统/ }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('p1', 1))
    await waitFor(() => expect(created).toHaveBeenCalledWith('sys-new'))
  })
})
