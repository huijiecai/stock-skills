import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExclamationCircleOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { Button, Input, Modal, Space, Typography, message } from 'antd'
import { useState } from 'react'
import { systemsApi } from '../../../api/endpoints'
import type { Draft } from '../../../api/types'

/** 发布版本：结构对齐原型 Versions 页——版本列表（version-row）+ 修订历史 + 整套发布。 */
export function ReleasesTab({ systemId, draft, onError, stageCount }: {
  systemId: string
  draft?: Draft
  onError: (e: Error) => void
  stageCount?: number
}) {
  const qc = useQueryClient()
  const [releaseTarget, setReleaseTarget] = useState<string | null>(null)

  const revisions = useQuery({ queryKey: ['revisions', systemId], queryFn: () => systemsApi.revisions(systemId) })
  const releases = useQuery({ queryKey: ['releases', systemId], queryFn: () => systemsApi.releases(systemId) })

  const restore = useMutation({
    mutationFn: (revisionId: string) => systemsApi.restore(systemId, revisionId, draft!.lockRevision),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      message.success(`已以修订 v${result.restoredFrom} 的内容创建新修订 v${result.revisionNo}`)
    },
    onError,
  })

  const release = useMutation({
    mutationFn: (payload: Record<string, string>) => systemsApi.createRelease(systemId, payload),
    onSuccess: (rel) => {
      qc.invalidateQueries({ queryKey: ['releases', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      message.success(`已发布 v${rel.version}（不可变版本）`)
      setReleaseTarget(null)
    },
    onError,
  })

  const currentRevisionId = draft?.revisionId
  const currentReleased = revisions.data?.find((r) => r.id === currentRevisionId)?.releasedVersion
  const stages = stageCount ?? draft?.content.stages.length ?? 0
  const nextVersion = releases.data?.length ? `v${(releases.data[0].version ?? 0) + 1}` : 'v1'
  const canPublish = stages > 0 && !currentReleased
  const hasDraftChanges = (draft?.revisionNo ?? 0) > 0 && !currentReleased

  return (
    <section className="workspace-content">
      <div className="content-heading">
        <div>
          <div className="eyebrow">发布版本</div>
          <h2>发布的是整套系统快照</h2>
          <p className="content-lead">
            阶段顺序、策略、输入输出、触发规则一次冻结，发布后不可修改；只有发布版本能被部署到账户。
          </p>
        </div>
        <button className="primary-button" disabled={!canPublish}
          onClick={() => setReleaseTarget(currentRevisionId ?? null)}>
          <SafetyCertificateOutlined />检查并发布 {nextVersion}
        </button>
      </div>

      {!canPublish && hasDraftChanges && stages === 0 && (
        <div className="publish-blocker">
          <ExclamationCircleOutlined />
          <span>
            <b>发布前检查未通过</b>
            <small>至少建立一个阶段，才能发布整套系统</small>
          </span>
        </div>
      )}
      {currentReleased && (
        <div className="publish-blocker">
          <ExclamationCircleOutlined />
          <span>
            <b>当前草稿修订已发布为 v{currentReleased}</b>
            <small>内容没有变化时不能重复发布；修改草稿后会生成新修订，再发布下一版</small>
          </span>
        </div>
      )}

      <div className="version-list">
        {(releases.data ?? []).map((r, index) => (
          <div className={`version-row ${index === 0 ? 'current' : ''}`} key={r.id}>
            <span className="version-number">v{r.version}</span>
            <span>
              <b>{index === 0 ? '当前发布版' : '历史发布版'}</b>
              <small>{r.problemStatement || '整套系统不可变快照'}</small>
            </span>
            <span>{new Date(r.publishedAt).toLocaleDateString('zh-CN')}</span>
            <span>{index === 0 ? '运行计划（M4）' : `修订 v${r.revisionNo}`}</span>
          </div>
        ))}
        {(releases.data?.length ?? 0) === 0 && (
          <div className="version-row">
            <span className="version-number">—</span>
            <span>
              <b>还没有发布版本</b>
              <small>完成至少一个阶段后，发布第一个不可变快照。</small>
            </span>
            <span />
            <span />
          </div>
        )}
      </div>

      <div className="content-heading" style={{ marginTop: 28 }}>
        <div>
          <div className="eyebrow">修订历史</div>
          <h2 style={{ fontSize: 20 }}>每次实际内容的保存都是一条不可变修订</h2>
        </div>
      </div>
      <div className="version-list">
        {(revisions.data ?? []).map((r) => (
          <div className={`version-row ${r.id === currentRevisionId ? 'current' : ''}`} key={r.id}>
            <span className="version-number">v{r.revisionNo}</span>
            <span>
              <b>{changeSourceLabel(r.changeSource)}{r.id === currentRevisionId ? ' · 当前草稿' : ''}</b>
              <small>{new Date(r.createdAt).toLocaleString('zh-CN')}{r.releasedVersion ? ` · 已发布 v${r.releasedVersion}` : ''}</small>
            </span>
            <span />
            <span>
              {r.id !== currentRevisionId && (
                <button className="text-button" disabled={restore.isPending}
                  onClick={() => restore.mutate(r.id)}>
                  以此内容创建新修订
                </button>
              )}
            </span>
          </div>
        ))}
      </div>

      <Modal title="发布整套系统" open={releaseTarget !== null}
        onCancel={() => setReleaseTarget(null)} footer={null}>
        <ReleaseForm submitting={release.isPending} onFinish={(v) => release.mutate(v)} />
      </Modal>
    </section>
  )
}

function ReleaseForm({ submitting, onFinish }: {
  submitting: boolean
  onFinish: (v: Record<string, string>) => void
}) {
  const [fields, setFields] = useState<Record<string, string>>({})
  const set = (k: string) => (e: React.ChangeEvent<HTMLTextAreaElement>) =>
    setFields((f) => ({ ...f, [k]: e.target.value }))
  const items: [string, string, (e: React.ChangeEvent<HTMLTextAreaElement>) => void][] = [
    ['problem_statement', '本次要解决的问题（必填）', set('problem_statement')],
    ['expected_impact', '预期影响', set('expected_impact')],
    ['known_side_effects', '已知副作用', set('known_side_effects')],
    ['validation_plan', '验证计划', set('validation_plan')],
    ['rollback_condition', '回滚条件', set('rollback_condition')],
    ['release_notes', '发布说明', set('release_notes')],
  ]
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {items.map(([key, label, onChange]) => (
        <div key={key}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{label}</Typography.Text>
          <Input.TextArea rows={2} onChange={onChange} />
        </div>
      ))}
      <Button type="primary" loading={submitting}
        disabled={!fields.problem_statement?.trim()}
        onClick={() => onFinish(fields)}>
        确认发布（不可变）
      </Button>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        这些发布意图会与版本一起永久冻结；回退旧内容会先创建新修订再发布。
      </Typography.Paragraph>
    </Space>
  )
}

function changeSourceLabel(source: string): string {
  const map: Record<string, string> = {
    create: '创建', edit: '编辑', stage_add: '新增阶段', stage_update: '修改阶段',
    stage_remove: '移除阶段', stage_reorder: '调整顺序', restore: '回退', ai_apply: 'AI 提案应用',
  }
  return map[source] ?? source
}
