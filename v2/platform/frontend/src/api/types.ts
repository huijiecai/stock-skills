/** M1 领域类型（与后端封套 data 对应）。 */

export interface SystemSummary {
  id: string
  name: string
  code: string
  iconKey: string
  description: string
  objective?: string
  revisionNo: number
  latestReleaseVersion: number | null
  stageCount: number
  unpublishedChanges: number
  lastActivityAt: string | null
  archivedAt: string | null
  lockRevision?: number
}

export interface RevisionSummary {
  id: string
  revisionNo: number
  changeSource: string
  changeSummary: { note?: string; source?: string; [key: string]: unknown } | null
  name: string
  releasedVersion: number | null
  createdAt: string
}

export interface RevisionDetail extends RevisionSummary {
  content: SystemContent
}

export interface StageContent {
  stage_id: string
  code: string
  name: string
  icon_key: string
  description: string
  position: number
  strategy_text: string
  permissions?: { buy: 'confirm' | 'auto'; sell: 'confirm' | 'auto' }
  outputs: { output_key: string; name: string; artifact_type: string }[]
  inputs: { input_key: string; source_stage_code: string; source_output_key: string; required: boolean }[]
  triggers: Record<string, unknown>[]
  run_fields: Record<string, unknown>[]
  rules: Record<string, unknown>[]
}

export interface SystemContent {
  name: string
  code: string
  icon_key: string
  description: string
  objective: string
  applicability: string
  materials: { label: string; source_kind: string; text_hash: string }[]
  stages: StageContent[]
}

export interface Draft {
  draftId: string
  lockRevision: number
  revisionId: string
  revisionNo: number
  content: SystemContent
}

export interface StageOp {
  op: 'add' | 'update' | 'remove' | 'reorder'
  stage?: Partial<StageContent>
  stage_id?: string
  fields?: Partial<Pick<StageContent, 'name' | 'code' | 'icon_key' | 'description' | 'strategy_text'>>
    & { outputs?: StageContent['outputs']; inputs?: StageContent['inputs']
         triggers?: StageContent['triggers']; run_fields?: StageContent['run_fields'] }
  stage_ids?: string[]
  position?: number
}

export interface Conversation {
  id: string
  title: string
  contextSystemId: string | null
  lastMessageAt: string | null
}

export interface MessagePart { type: string; text?: string; refType?: string; refId?: string; label?: string; proposalId?: string }

export interface Message {
  id: string
  seq: number
  role: 'user' | 'assistant'
  parts: { items: MessagePart[] }
  createdAt: string
}

export interface ProposalPreview {
  kind?: 'patch' | 'createSystem' | 'deleteSystem'
  strategyChanges?: { stageCode: string; stageName?: string; before: string; after: string }[]
  permissionsChanges?: { stageCode: string; stageName?: string; before: Record<string, string>; after: Record<string, string> }[]
  systemFields?: Record<string, [unknown, unknown]>
  system?: {
    name: string
    code: string
    description: string
    objective: string
    applicability: string
  }
  stages?: { code: string; name: string; strategyText: string }[]
  stageChanges?: { added: { code: string; name: string }[]; removed: { code: string; name: string }[] }
}

export interface Proposal {
  id: string
  status: 'ready' | 'applied' | 'rejected' | 'conflict' | 'failed' | 'expired'
  summary: string
  sourceMessageId?: string
  actionType?: 'patch_system_draft' | 'create_system'
  targetSystemId?: string | null
  baseRevisionId?: string
  preview: ProposalPreview
  lockRevision: number
}
