import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Drawer, Empty, Form, Input, Popconfirm, Space, Table, Tag, Typography, message } from 'antd'
import { useState } from 'react'
import { systemsApi } from '../../../api/endpoints'
import type { Draft, StageOp } from '../../../api/types'

/** 阶段编排：新建 / 编辑 / 删除 / 排序（删除只写草稿，短码退役不复用）。 */
export function StagesTab({ systemId, draft, onError }: {
  systemId: string
  draft?: Draft
  onError: (e: Error) => void
}) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<{ mode: 'add' } | { mode: 'edit'; stageId: string } | null>(null)

  const stages = [...(draft?.content.stages ?? [])].sort((a, b) => a.position - b.position)

  const apply = useMutation({
    mutationFn: (ops: StageOp[]) => systemsApi.patchDraft(systemId, draft!.lockRevision,
      { ops, summary: '阶段编排' }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      message.success(result.changed ? `已保存为修订 v${result.revisionNo}` : '内容没有变化')
      setEditing(null)
    },
    onError,
  })

  const move = (stageId: string, dir: -1 | 1) => {
    const ids = stages.map((s) => s.stage_id)
    const i = ids.indexOf(stageId)
    const j = i + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    apply.mutate([{ op: 'reorder', stage_ids: ids }])
  }

  return (
    <div style={{ maxWidth: 860 }}>
      <Space style={{ justifyContent: 'space-between', width: '100%', marginBottom: 12 }}>
        <Typography.Text type="secondary">
          阶段从上到下执行；每个阶段始终可以直接运行（运行能力随 M2 开放）。
        </Typography.Text>
        <Button type="primary" onClick={() => setEditing({ mode: 'add' })}>新建阶段</Button>
      </Space>

      {stages.length === 0
        ? <Empty description="还没有阶段。把方法拆成可独立运行的步骤，例如：扫描 → 信号 → 复核" />
        : (
          <Table
            rowKey="stage_id"
            dataSource={stages}
            pagination={false}
            columns={[
              { title: '#', width: 48, render: (_, s) => s.position },
              { title: '短码', width: 90, render: (_, s) => <Tag>{s.code}</Tag> },
              { title: '名称', render: (_, s) => <strong>{s.name}</strong> },
              { title: '说明', render: (_, s) => s.description || '—' },
              {
                title: '操作', width: 260,
                render: (_, s) => (
                  <Space>
                    <Button size="small" onClick={() => setEditing({ mode: 'edit', stageId: s.stage_id })}>
                      编辑
                    </Button>
                    <Button size="small" onClick={() => move(s.stage_id, -1)}>上移</Button>
                    <Button size="small" onClick={() => move(s.stage_id, 1)}>下移</Button>
                    <Popconfirm
                      title="删除阶段？"
                      description="只从当前草稿移除；短码退役不可复用；已发布版本与历史证据不受影响。"
                      okText="删除" cancelText="取消"
                      onConfirm={() => apply.mutate([{ op: 'remove', stage_id: s.stage_id }])}>
                      <Button size="small" danger>删除</Button>
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        )}

      <StageDrawer
        open={editing !== null}
        mode={editing?.mode ?? 'add'}
        stage={editing?.mode === 'edit' ? stages.find((s) => s.stage_id === editing.stageId) : undefined}
        saving={apply.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(values) => {
          const outputs = (values.outputs ?? []).map((o) => ({
            ...o, artifact_type: 'document',
          }))
          if (editing?.mode === 'add') {
            apply.mutate([{ op: 'add', stage: { ...values, outputs } }])
          } else if (editing?.mode === 'edit') {
            apply.mutate([{
              op: 'update',
              stage_id: editing.stageId,
              fields: {
                name: values.name,
                code: values.code,
                description: values.description,
                outputs,
              },
            }])
          }
        }}
      />
    </div>
  )
}

interface StageFormValues {
  code: string
  name: string
  description?: string
  outputs?: { output_key: string; name: string }[]
}

function StageDrawer({ open, mode, stage, saving, onClose, onSubmit }: {
  open: boolean
  mode: 'add' | 'edit'
  stage?: { code: string; name: string; description: string; outputs: { output_key: string; name: string }[] }
  saving: boolean
  onClose: () => void
  onSubmit: (values: StageFormValues) => void
}) {
  const [form] = Form.useForm<StageFormValues>()

  return (
    <Drawer
      title={mode === 'add' ? '新建阶段' : '编辑阶段'}
      open={open}
      onClose={onClose}
      width={460}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" preserve={false}
        initialValues={mode === 'edit' && stage ? {
          code: stage.code, name: stage.name, description: stage.description,
          outputs: stage.outputs,
        } : { outputs: [] }}
        onFinish={(v) => onSubmit(v)}>
        <Form.Item name="code" label="英文短码（首次运行后冻结，退役不可复用）"
          rules={[
            { required: true },
            { pattern: /^[A-Z][A-Z0-9]{1,5}$/, message: '2–6 位，大写字母开头',
              transform: (v: string) => v?.toUpperCase() },
          ]}
          normalize={(v: string) => v?.toUpperCase()}>
          <Input placeholder="SIG" maxLength={6} />
        </Form.Item>
        <Form.Item name="name" label="阶段名称" rules={[{ required: true }]}>
          <Input placeholder="例如：信号" />
        </Form.Item>
        <Form.Item name="description" label="阶段说明">
          <Input.TextArea rows={2} placeholder="这个阶段负责什么" />
        </Form.Item>
        <Form.List name="outputs">
          {(fields, { add, remove }) => (
            <div>
              <Space style={{ justifyContent: 'space-between', width: '100%', marginBottom: 4 }}>
                <Typography.Text type="secondary">输出约定（供更晚的阶段引用）</Typography.Text>
                <Button size="small" type="dashed" onClick={() => add({ output_key: '', name: '' })}>
                  添加输出
                </Button>
              </Space>
              {fields.map((field) => (
                <Space key={field.key} style={{ display: 'flex', marginBottom: 4 }} align="baseline">
                  <Form.Item name={[field.name, 'output_key']} noStyle
                    rules={[{ required: true, pattern: /^[a-z][a-z0-9_]{1,31}$/,
                      message: '小写字母开头' }]}>
                    <Input placeholder="output_key" style={{ width: 160 }} />
                  </Form.Item>
                  <Form.Item name={[field.name, 'name']} noStyle>
                    <Input placeholder="名称" style={{ width: 140 }} />
                  </Form.Item>
                  <Button size="small" type="text" danger onClick={() => remove(field.name)}>删</Button>
                </Space>
              ))}
            </div>
          )}
        </Form.List>
        <Form.Item name="triggers" label="定时触发（可选，cron 表达式；自动触发只在部署后生效）"
          hidden>
          <Input />
        </Form.Item>
        <Space style={{ marginTop: 16 }}>
          <Button type="primary" htmlType="submit" loading={saving}>
            {mode === 'add' ? '创建阶段' : '保存修改'}
          </Button>
          <Button onClick={onClose}>取消</Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 12 }}>
          策略指令在「策略开发」里编辑。运行前补充字段与事件/条件触发随后续里程碑开放。
        </Typography.Paragraph>
      </Form>
    </Drawer>
  )
}
