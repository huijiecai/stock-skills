import { describe, expect, it } from 'vitest'
import type { Message, Proposal } from '../../../api/types'
import { assistantText, buildTurns, lastUserText, userText } from './turns'

const user = (id: string, text: string): Message => ({
  id, seq: Number(id.slice(1)) * 2 - 1, role: 'user', createdAt: '2026-11-21T00:00:00Z',
  parts: { items: [{ type: 'text', text }] },
})
const assistant = (id: string, text: string): Message => ({
  id, seq: Number(id.slice(1)) * 2, role: 'assistant', createdAt: '2026-11-21T00:00:00Z',
  parts: { items: [{ type: 'text', text }] },
})
const proposal = (sourceMessageId?: string): Proposal => ({
  id: 'p1', status: 'ready', summary: '改选板', lockRevision: 2, sourceMessageId,
  preview: { strategyChanges: [{ stageCode: 'PICK', before: '旧', after: '新' }] },
})

describe('buildTurns', () => {
  it('groups user/assistant pairs and attaches the proposal to its assistant message', () => {
    const messages = [user('m1', '第一问'), assistant('m2', '第一答'), user('m3', '第二问'), assistant('m4', '第二答')]
    const turns = buildTurns(messages, [proposal('m4')])
    expect(turns).toHaveLength(2)
    expect(turns[0]?.proposal).toBeUndefined()
    expect(turns[1]?.proposal?.id).toBe('p1')
    expect(turns[1]?.status).toBe('complete')
  })

  it('attaches a proposal whose source is the user message', () => {
    const turns = buildTurns([user('m1', '改选板'), assistant('m2', '提案如下')], [proposal('m1')])
    expect(turns[0]?.proposal?.id).toBe('p1')
  })

  it('keeps a user message without a reply as pending', () => {
    const turns = buildTurns([user('m1', '等待中')], [])
    expect(turns[0]?.status).toBe('pending')
    expect(turns[0]?.assistant).toBeUndefined()
  })

  it('keeps an assistant-only record addressable', () => {
    const turns = buildTurns([assistant('m2', '只有回复')], [])
    expect(turns[0]?.status).toBe('complete')
    expect(assistantText(turns[0]?.assistant)).toBe('只有回复')
  })

  it('exposes text helpers', () => {
    const messages = [user('m1', '第一问'), assistant('m2', '第一答')]
    const turns = buildTurns(messages, [])
    expect(userText(turns[0]!.user)).toBe('第一问')
    expect(assistantText(turns[0]!.assistant)).toBe('第一答')
    expect(lastUserText(turns)).toBe('第一问')
  })
})
