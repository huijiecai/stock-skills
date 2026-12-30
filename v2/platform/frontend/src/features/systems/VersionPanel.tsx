import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { systemsApi } from '../../api/endpoints'
import type { RevisionSummary, StageContent, SystemContent } from '../../api/types'

type StageDiff = {
  code: string
  name: string
  status: 'added' | 'removed' | 'changed'
  fields: string[]
  before?: StageContent
  after?: StageContent
}

export function VersionPanel({ currentRevisionId, currentRevisionNo, currentContent, revisions, loading, archived, onRestore }: {
  currentRevisionId?: string
  currentRevisionNo?: number
  currentContent?: SystemContent
  revisions: RevisionSummary[]
  loading: boolean
  archived: boolean
  onRestore: (revision: RevisionSummary) => void
}) {
  const [selectedId, setSelectedId] = useState<string | undefined>()
  const [compareMode, setCompareMode] = useState<'current' | 'previous'>('current')
  const selected = revisions.find(revision => revision.id === selectedId)
  const previous = selected ? revisions[revisions.indexOf(selected) + 1] : undefined

  useEffect(() => {
    if (selectedId && revisions.some(revision => revision.id === selectedId)) return
    const initial = revisions.find(revision => revision.id !== currentRevisionId) ?? revisions[0]
    setSelectedId(initial?.id)
    setCompareMode(initial?.id === currentRevisionId ? 'previous' : 'current')
  }, [revisions, currentRevisionId, selectedId])

  const selectedDetail = useQuery({
    queryKey: ['revision', selected?.id],
    queryFn: () => systemsApi.revision(selected!.id),
    enabled: Boolean(selected),
  })
  const previousDetail = useQuery({
    queryKey: ['revision', previous?.id],
    queryFn: () => systemsApi.revision(previous!.id),
    enabled: Boolean(previous && compareMode === 'previous'),
  })

  const before = compareMode === 'current'
    ? selectedDetail.data?.content
    : previousDetail.data?.content
  const after = compareMode === 'current'
    ? currentContent
    : selectedDetail.data?.content
  const beforeLabel = compareMode === 'current' ? (selected ? `v${selected.revisionNo}` : '—') : (previous ? `v${previous.revisionNo}` : '—')
  const afterLabel = compareMode === 'current' ? `当前 v${currentRevisionNo ?? '—'}` : (selected ? `v${selected.revisionNo}` : '—')
  const diffs = useMemo(() => diffStages(before, after), [before, after])

  function select(revision: RevisionSummary) {
    setSelectedId(revision.id)
    setCompareMode(revision.id === currentRevisionId ? 'previous' : 'current')
  }

  return (
    <section className="versions-panel">
      <div className="versions-head">
        <div><h2>版本</h2><p>每次保存生成不可变修订；选择一个版本，直接在右侧看阶段差异。</p></div>
        <span className="versions-current">当前草稿 v{currentRevisionNo ?? '—'}</span>
      </div>

      <div className="versions-grid">
        <div className="version-history">
          <div className="version-history-head"><b>版本历史</b><span>{revisions.length} 个修订</span></div>
          {loading && <p className="muted">正在读取版本…</p>}
          <div className="version-list">
            {revisions.map(revision => {
              const current = revision.id === currentRevisionId
              const note = typeof revision.changeSummary?.note === 'string' ? revision.changeSummary.note : ''
              return (
                <button key={revision.id} type="button" className={`version-row ${revision.id === selectedId ? 'selected' : ''} ${current ? 'current' : ''}`}
                  onClick={() => select(revision)}>
                  <span className="version-no">v{revision.revisionNo}</span>
                  <span className="version-copy">
                    <b>{note || sourceLabel(revision.changeSource)}</b>
                    <span>{new Date(revision.createdAt).toLocaleString('zh-CN')} · {sourceLabel(revision.changeSource)}</span>
                  </span>
                  {revision.releasedVersion != null && <span className="version-release">发布 v{revision.releasedVersion}</span>}
                  {current && <span className="version-current-badge">当前</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div className="version-compare">
          <div className="compare-head">
            <div>
              <span className="compare-kicker">阶段差异</span>
              <b>{beforeLabel} <span>→</span> {afterLabel}</b>
            </div>
            <button type="button" className="btn ghost small" disabled={!previous}
              onClick={() => setCompareMode(mode => mode === 'current' ? 'previous' : 'current')}>
              {compareMode === 'current' ? '和上一版对比' : '对照当前'}
            </button>
          </div>
          <div className="compare-body">
            {(selectedDetail.isLoading || (compareMode === 'previous' && previousDetail.isLoading)) && <p className="muted">正在读取版本内容…</p>}
            {!selectedDetail.isLoading && !before && compareMode === 'current' && <p className="muted">选择一个版本查看差异。</p>}
            {before && after && diffs.length === 0 && <p className="muted">这两个版本的阶段定义一致。</p>}
            {diffs.map(diff => <StageDiffCard key={diff.code} diff={diff} />)}
          </div>
          {selected && selected.id !== currentRevisionId && (
            <div className="compare-foot">
              <span>恢复会生成一条新修订，不会删除历史。</span>
              <button type="button" className="btn ghost" disabled={archived} onClick={() => onRestore(selected)}>恢复 v{selected.revisionNo}</button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function StageDiffCard({ diff }: { diff: StageDiff }) {
  return (
    <article className={`stage-diff-card ${diff.status}`}>
      <header>
        <b>{diff.after?.name ?? diff.before?.name ?? '阶段'}</b>
        <span>{diff.status === 'added' ? '新增' : diff.status === 'removed' ? '删除' : diff.fields.join(' · ')}</span>
      </header>
      {diff.status === 'removed' && <p className="stage-diff-removed">这个阶段在这一版之后被删除。</p>}
      {diff.status === 'added' && <p className="stage-diff-added">这个阶段在这一版中新增。</p>}
      {diff.fields.includes('策略指令') && (
        <>
          {diff.before?.strategy_text && <div className="stage-diff-text before"><span>旧策略</span>{diff.before.strategy_text}</div>}
          {diff.after?.strategy_text && <div className="stage-diff-text after"><span>新策略</span>{diff.after.strategy_text}</div>}
        </>
      )}
      {diff.fields.includes('说明') && (
        <div className="stage-diff-meta"><span>说明</span>{diff.before?.description || '—'} → {diff.after?.description || '—'}</div>
      )}
      {diff.fields.includes('权限') && (
        <div className="stage-diff-meta"><span>权限</span>{permissionText(diff.before)} → {permissionText(diff.after)}</div>
      )}
    </article>
  )
}

function permissionText(stage?: StageContent): string {
  if (!stage) return '—'
  return `买入${stage.permissions?.buy === 'auto' ? '自动' : '需确认'} / 卖出${stage.permissions?.sell === 'auto' ? '自动' : '需确认'}`
}

function diffStages(before?: SystemContent, after?: SystemContent): StageDiff[] {
  if (!before || !after) return []
  const beforeMap = new Map(before.stages.map(stage => [stage.code, stage]))
  const afterMap = new Map(after.stages.map(stage => [stage.code, stage]))
  const result: StageDiff[] = []
  for (const code of new Set([...beforeMap.keys(), ...afterMap.keys()])) {
    const oldStage = beforeMap.get(code)
    const newStage = afterMap.get(code)
    if (!oldStage && newStage) {
      result.push({ code, name: newStage.name, status: 'added', fields: ['新增'], after: newStage })
      continue
    }
    if (oldStage && !newStage) {
      result.push({ code, name: oldStage.name, status: 'removed', fields: ['删除'], before: oldStage })
      continue
    }
    if (!oldStage || !newStage) continue
    const fields: string[] = []
    if (oldStage.name !== newStage.name) fields.push('名称')
    if (oldStage.description !== newStage.description) fields.push('说明')
    if (oldStage.strategy_text !== newStage.strategy_text) fields.push('策略指令')
    if (JSON.stringify(oldStage.permissions) !== JSON.stringify(newStage.permissions)) fields.push('权限')
    if (fields.length) result.push({ code, name: newStage.name, status: 'changed', fields, before: oldStage, after: newStage })
  }
  return result
}

function sourceLabel(source: string): string {
  const labels: Record<string, string> = {
    create: '创建', edit: '手动编辑', ai_apply: 'AI 应用', restore: '恢复',
    stage_add: '新增阶段', stage_update: '修改阶段', stage_remove: '删除阶段', stage_reorder: '调整阶段顺序',
  }
  return labels[source] ?? source
}
