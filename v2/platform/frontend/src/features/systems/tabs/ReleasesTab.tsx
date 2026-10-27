import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Input, List, Modal, Space, Tag, Typography, message } from 'antd'
import { useState } from 'react'
import { systemsApi } from '../../../api/endpoints'
import type { Draft } from '../../../api/types'

/** 发布版本：草稿修订历史 + 回退 + 整套发布（发布意图随版本冻结）。 */
export function ReleasesTab({ systemId, draft, onError }: {
  systemId: string
  draft?: Draft
  onError: (e: Error) => void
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
    onSuccess: (release) => {
      qc.invalidateQueries({ queryKey: ['releases', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      message.success(`已发布 v${release.version}（不可变版本）`)
      setReleaseTarget(null)
    },
    onError,
  })

  const currentRevisionId = draft?.revisionId
  const currentReleased = revisions.data?.find((r) => r.id === currentRevisionId)?.releasedVersion

  return (
    <Space direction="vertical" className="workspace-content" style={{ width: '100%' }} size={16}>
      <Card size="small" title="整套发布"
        extra={currentReleased
          ? <Tag color="blue">当前草稿修订已发布为 v{currentReleased}（内容未变时不能重复发布）</Tag>
          : <Tag color="orange">当前草稿有未发布修改</Tag>}>
        <Space>
          <Button type="primary"
            onClick={() => setReleaseTarget(currentRevisionId ?? null)}>
            发布整套系统
          </Button>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            发布会冻结整套系统为不可变版本；只有发布版本能被部署到账户（M4）
          </Typography.Text>
        </Space>
      </Card>

      <Card size="small" title="修订历史（每次实际内容的保存都是一条不可变修订）">
        <List
          dataSource={revisions.data ?? []}
          renderItem={(r) => (
            <List.Item actions={[
              r.id !== currentRevisionId && (
                <Button key="restore" size="small"
                  onClick={() => restore.mutate(r.id)}>
                  以此内容创建新修订
                </Button>
              ),
            ]}>
              <Space wrap>
                <Tag>v{r.revisionNo}</Tag>
                {r.releasedVersion && <Tag color="blue">已发布 v{r.releasedVersion}</Tag>}
                <Tag>{changeSourceLabel(r.changeSource)}</Tag>
                <span style={{ fontSize: 12, color: '#888' }}>
                  {new Date(r.createdAt).toLocaleString('zh-CN')}
                </span>
                {r.id === currentRevisionId && <Tag color="green">当前草稿</Tag>}
              </Space>
            </List.Item>
          )}
        />
      </Card>

      <Card size="small" title="发布历史">
        <List
          dataSource={releases.data ?? []}
          locale={{ emptyText: '还没有发布' }}
          renderItem={(r) => (
            <List.Item>
              <Space>
                <Tag color="blue">v{r.version}</Tag>
                <span>修订 v{r.revisionNo}</span>
                {r.problemStatement && <span style={{ color: '#666' }}>{r.problemStatement}</span>}
                <span style={{ fontSize: 12, color: '#888' }}>
                  {new Date(r.publishedAt).toLocaleString('zh-CN')}
                </span>
              </Space>
            </List.Item>
          )}
        />
      </Card>

      <Modal
        title="发布整套系统"
        open={releaseTarget !== null}
        onCancel={() => setReleaseTarget(null)}
        footer={null}
      >
        <ReleaseForm submitting={release.isPending} onFinish={(v) => release.mutate(v)} />
      </Modal>
    </Space>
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
