/** 领域 API 封装。 */
import { api, idemKey } from './client'
import type {
  Conversation, Draft, Message, Proposal, RevisionDetail, RevisionSummary, SystemSummary, StageOp,
} from './types'

interface PatchResult { changed: boolean; revisionId: string; revisionNo: number; lockRevision: number }
interface ConversationBundle { conversation: Conversation; messages: Message[]; proposals: Proposal[] }
interface SendResult { userMessage: Message; assistantMessage: Message; proposal: Proposal | null }
interface ModelsResult { models: string[]; default: string }
interface ConfirmResult { status: string; revisionNo?: number; revisionId?: string; systemId?: string; archived?: boolean }
export type StreamEvent =
  | { type: 'status'; stage: string; label: string }
  | { type: 'user'; message: Message }
  | { type: 'delta'; text: string }
  | { type: 'final'; userMessage: Message; assistantMessage: Message; proposal: Proposal | null }
  | { type: 'error'; message: string }

export const authApi = {
  async login(email: string, password: string) {
    await api.post('/api/v1/auth/login', { email, password })
  },
  async register(email: string, password: string, displayName: string) {
    await api.post('/api/v1/auth/register', { email, password, display_name: displayName })
  },
  async me(): Promise<{ user: { id: string; email: string; displayName: string } }> {
    return (await api.get<{ user: { id: string; email: string; displayName: string } }>(
      '/api/v1/auth/me')).data
  },
  async logout() {
    await api.post('/api/v1/auth/logout')
  },
}

export const systemsApi = {
  async list(status: 'active' | 'archived' | 'all' = 'active'): Promise<SystemSummary[]> {
    return (await api.get<{ systems: SystemSummary[] }>(
      `/api/v1/systems?status=${status}`)).data.systems
  },
  async setArchived(systemId: string, archived: boolean,
                    rootLockRevision: number): Promise<SystemSummary> {
    return (await api.patch<{ system: SystemSummary }>(
      `/api/v1/systems/${systemId}`, { archived }, rootLockRevision)).data.system
  },
  async create(payload: { name: string; code: string; icon_key?: string; description?: string }): Promise<SystemSummary> {
    return (await api.post<{ system: SystemSummary }>('/api/v1/systems', payload, idemKey())).data.system
  },
  async codeAvailable(code: string, excludeSystemId?: string): Promise<boolean> {
    const exclude = excludeSystemId ? `&exclude_system_id=${excludeSystemId}` : ''
    return (await api.get<{ available: boolean }>(
      `/api/v1/systems/code-available?code=${encodeURIComponent(code)}${exclude}`)).data.available
  },
  async get(systemId: string): Promise<SystemSummary> {
    return (await api.get<{ system: SystemSummary }>(`/api/v1/systems/${systemId}`)).data.system
  },
  async draft(systemId: string): Promise<Draft> {
    return (await api.get<{ draft: Draft }>(`/api/v1/systems/${systemId}/draft`)).data.draft
  },
  async revisions(systemId: string): Promise<RevisionSummary[]> {
    return (await api.get<{ revisions: RevisionSummary[] }>(`/api/v1/systems/${systemId}/revisions`)).data.revisions
  },
  async restore(systemId: string, revisionId: string, lockRevision: number) {
    return (await api.post<{ result: { changed: boolean; revisionId: string; revisionNo: number; lockRevision: number } }>(
      `/api/v1/systems/${systemId}/draft:restore`, { revision_id: revisionId }, idemKey(), lockRevision)).data.result
  },
  async revision(revisionId: string): Promise<RevisionDetail> {
    return (await api.get<{ revision: RevisionDetail }>(`/api/v1/system-revisions/${revisionId}`)).data.revision
  },
  async patchDraft(systemId: string, lockRevision: number,
                   payload: { ops?: StageOp[]; system?: Record<string, string>; summary?: string }): Promise<PatchResult> {
    return (await api.patch<{ result: PatchResult }>(
      `/api/v1/systems/${systemId}/draft`, payload, lockRevision)).data.result
  },
}

export const aiApi = {
  async models(): Promise<ModelsResult> {
    return (await api.get<ModelsResult>('/api/v1/ai/models')).data
  },
  async listConversations(): Promise<Conversation[]> {
    return (await api.get<{ conversations: Conversation[] }>('/api/v1/ai/conversations'))
      .data.conversations
  },
  async archiveConversation(id: string): Promise<void> {
    await api.post(`/api/v1/ai/conversations/${id}:archive`, {})
  },
  async createConversation(title = '', systemId?: string): Promise<Conversation> {
    return (await api.post<{ conversation: Conversation }>('/api/v1/ai/conversations',
      { title, system_id: systemId }, idemKey())).data.conversation
  },
  async conversation(id: string): Promise<ConversationBundle> {
    return (await api.get<ConversationBundle>(`/api/v1/ai/conversations/${id}`)).data
  },
  async send(conversationId: string,
             parts: { type: string; text?: string; refType?: string; refId?: string; label?: string }[]): Promise<SendResult> {
    return (await api.post<SendResult>(
      `/api/v1/ai/conversations/${conversationId}/messages`, { parts }, idemKey())).data
  },
  async sendStream(conversationId: string,
                   parts: { type: string; text?: string; refType?: string; refId?: string; label?: string }[],
                   onEvent: (event: StreamEvent) => void,
                   signal?: AbortSignal,
                   model?: string): Promise<void> {
    const response = await fetch(
      `/api/v1/ai/conversations/${conversationId}/messages:stream`,
      {
        method: 'POST', credentials: 'include', signal,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey() },
        body: JSON.stringify({ parts, ...(model ? { model } : {}) }),
      },
    )
    if (!response.ok || !response.body) {
      const payload = await response.json().catch(() => null)
      throw new Error(payload?.error?.message ?? '流式请求失败')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        let event = 'message'
        let data = ''
        for (const line of block.split('\n')) {
          if (line.startsWith('event: ')) event = line.slice(7).trim()
          if (line.startsWith('data: ')) data += line.slice(6)
        }
        if (!data) continue
        let payload: unknown
        try { payload = JSON.parse(data) } catch { continue }
        if (event === 'error') {
          throw new Error((payload as { message?: string })?.message ?? '模型请求失败')
        }
        onEvent({ type: event, ...(payload as object) } as StreamEvent)
      }
    }
  },
  async confirm(proposalId: string, lockRevision: number): Promise<ConfirmResult> {
    return (await api.post<{ result: ConfirmResult }>(
      `/api/v1/action-proposals/${proposalId}:confirm`, {}, idemKey(), lockRevision)).data.result
  },
  async reject(proposalId: string, lockRevision: number): Promise<ConfirmResult> {
    return (await api.post<{ result: ConfirmResult }>(
      `/api/v1/action-proposals/${proposalId}:reject`, {}, undefined, lockRevision)).data.result
  },
}
