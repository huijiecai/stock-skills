import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Empty, Input, Select, Space, Typography, message } from 'antd'
import { useEffect, useState } from 'react'
import { systemsApi } from '../../../api/endpoints'
import type { Draft } from '../../../api/types'

/** 策略开发：左侧选阶段，右侧编辑策略指令正文；保存只写入工作草稿。 */
export function StrategyTab({ systemId, draft, onError }: {
  systemId: string
  draft?: Draft
  onError: (e: Error) => void
}) {
  const qc = useQueryClient()
  const stages = draft?.content.stages ?? []
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const stage = stages.find((s) => s.stage_id === selectedId) ?? stages[0]

  const [text, setText] = useState('')
  useEffect(() => { setText(stage?.strategy_text ?? '') }, [stage?.stage_id])

  const save = useMutation({
    mutationFn: () => systemsApi.patchDraft(systemId, draft!.lockRevision, {
      ops: stage
        ? [{ op: 'update', stage_id: stage.stage_id, fields: { strategy_text: text } }]
        : [],
      summary: `编辑阶段「${stage?.name}」策略`,
    }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      message.success(result.changed
        ? `已保存为修订 v${result.revisionNo}（草稿）`
        : '内容没有变化，草稿保持原修订')
    },
    onError,
  })

  if (stages.length === 0) {
    return <div style={{ padding: 24 }}>
      <Empty description="还没有阶段：先在「阶段编排」创建第一个阶段，再回来写策略指令" />
    </div>
  }

  return (
    <Space direction="vertical" className="workspace-content" style={{ width: '100%' }} size={12}>
      <Card size="small" title="选择阶段">
        <Select style={{ width: 280 }} value={stage?.stage_id}
          onChange={setSelectedId}
          options={stages.map((s) => ({ value: s.stage_id, label: `${s.name}（${s.code}）` }))} />
      </Card>
      <Card size="small" title={`策略指令 · ${stage?.name}（${stage?.code}）`}
        extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>
          写清楚：观察什么、满足什么条件做什么、失效/退出条件
        </Typography.Text>}>
        <Input.TextArea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={16}
          style={{ fontFamily: 'inherit' }} />
        <Space style={{ marginTop: 12 }}>
          <Button type="primary" loading={save.isPending}
            disabled={!draft || text === stage?.strategy_text}
            onClick={() => save.mutate()}>
            保存草稿
          </Button>
          <Button disabled={!draft || text === stage?.strategy_text}
            onClick={() => setText(stage?.strategy_text ?? '')}>放弃修改</Button>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            保存只更新工作草稿；整套确认后在「发布版本」发布
          </Typography.Text>
        </Space>
      </Card>
    </Space>
  )
}
