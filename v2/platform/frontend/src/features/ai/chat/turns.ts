import type { Message, Proposal } from '../../../api/types'

export interface ChatTurn {
  id: string
  user: Message
  assistant?: Message
  proposal?: Proposal
  status: 'complete' | 'pending' | 'error' | 'stopped'
}

export interface PendingTurn {
  id: string
  text: string
  streamText: string
  status: 'submitting' | 'streaming' | 'stopping' | 'error' | 'stopped'
  error?: string
  steps: { stage: string; label: string; status: 'running' | 'done' | 'error' }[]
}

/** Group the flat message log into user→assistant turns; proposal follows its assistant message. */
export function buildTurns(messages: Message[] = [], proposals: Proposal[] = []): ChatTurn[] {
  const byUser = new Map<string, Proposal>()
  const byAssistant = new Map<string, Proposal>()
  const unattached = [...proposals].filter(p => p.status === 'ready' || p.status === 'conflict')
  for (const proposal of proposals) {
    if (proposal.sourceMessageId) {
      byAssistant.set(proposal.sourceMessageId, proposal)
      byUser.set(proposal.sourceMessageId, proposal)
      const index = unattached.findIndex(p => p.id === proposal.id)
      if (index >= 0) unattached.splice(index, 1)
    }
  }
  const turns: ChatTurn[] = []
  let current: ChatTurn | null = null
  for (const message of messages) {
    if (message.role === 'user') {
      if (current) turns.push(current)
      const proposal = byUser.get(message.id)
      current = { id: message.id, user: message, status: 'pending', proposal }
      if (proposal) {
        const index = unattached.findIndex(p => p.id === proposal.id)
        if (index >= 0) unattached.splice(index, 1)
      }
      continue
    }
    if (!current) {
      // An assistant-only history can occur after partial imports; keep it addressable.
      const synthetic: Message = {
        id: `synthetic-${message.id}`, seq: message.seq - 0.5, role: 'user',
        parts: { items: [{ type: 'text', text: '（历史回复）' }] }, createdAt: message.createdAt,
      }
      current = { id: synthetic.id, user: synthetic, status: 'complete' }
    }
    current.assistant = message
    current.proposal = current.proposal ?? byAssistant.get(message.id)
      ?? unattached.find(p => p.preview.kind !== 'createSystem')
    if (current.proposal) {
      const index = unattached.findIndex(p => p.id === current!.proposal!.id)
      if (index >= 0) unattached.splice(index, 1)
    }
    current.status = message.parts.items.some(part => part.type === 'text' && part.text?.trim())
      ? 'complete' : 'error'
    turns.push(current)
    current = null
  }
  if (current) turns.push(current)
  return turns
}

/** First text part is the human-readable assistant reply. */
export function assistantText(message?: Message): string {
  if (!message) return ''
  return message.parts.items.filter(p => p.type === 'text' && p.text).map(p => p.text!).join('\n\n')
}

export function userText(message: Message): string {
  return message.parts.items.filter(p => p.type === 'text' && p.text).map(p => p.text!).join('\n\n')
}

export function lastUserText(turns: ChatTurn[]): string {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i]
    if (turn) return userText(turn.user)
  }
  return ''
}
