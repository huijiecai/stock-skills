import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Checkbox, Drawer, Form, Input, Modal, Select, Space, Typography, message } from 'antd'
import type { FormInstance } from 'antd'
import { ArrowDownOutlined, ArrowRightOutlined, ArrowUpOutlined,
  ClockCircleOutlined, DeleteOutlined, EditOutlined, PlusOutlined, PoweroffOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useState } from 'react'
import { systemsApi } from '../../../api/endpoints'
import type { Draft, StageContent, StageOp } from '../../../api/types'
import { STAGE_ICONS, stageIcon } from '../../../shared/systemIcons'
import { StatusTag } from '../../../shared/StatusTag'

/** 阶段编排：结构对齐原型 orchestration 编排板（卡片+连接线+依赖阻挡+汇总条）。
 *  删除只写草稿并级联清理下游引用，短码退役不复用。 */

const ARTIFACT_TYPES = [
  { value: 'document', label: '文档' },
  { value: 'structured', label: '结构化结果' },
  { value: 'table', label: '表格' },
  { value: 'image', label: '图片' },
  { value: 'file', label: '文件' },
]
const TRIGGER_TYPE_LABELS: Record<string, string> = {
  schedule: '定时', event: '阶段事件', condition: '受控条件',
}

interface RefValue { source_stage_code: string; source_output_key: string; required: boolean }
interface TriggerValue {
  trigger_type: string
  schedule_expression?: string
  source_stage_code?: string
  condition_expression?: string
}
interface RunFieldValue { field_key: string; label: string; required: boolean }
interface StageFormValues {
  code: string
  name: string
  description?: string
  icon_key?: string
  refs: RefValue[]
  outputs: { output_key: string; name: string; artifact_type: string }[]
  triggers: TriggerValue[]
  run_fields: RunFieldValue[]
}

export function StagesTab({ systemId, draft, unpublishedChanges, onError }: {
  systemId: string
  draft?: Draft
  unpublishedChanges?: number
  onError: (e: Error) => void
}) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<{ mode: 'add' } | { mode: 'edit'; stageId: string } | null>(null)
  const [removing, setRemoving] = useState<StageContent | null>(null)

  const stages = useMemo(
    () => [...(draft?.content.stages ?? [])].sort((a, b) => a.position - b.position),
    [draft],
  )

  const apply = useMutation({
    mutationFn: (ops: StageOp[]) => systemsApi.patchDraft(systemId, draft!.lockRevision,
      { ops, summary: '阶段编排' }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      message.success(result.changed ? `已保存为修订 v${result.revisionNo}` : '内容没有变化')
      setEditing(null)
      setRemoving(null)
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

  const downstreamRefs = useMemo(() => {
    if (!removing) return []
    return stages
      .filter(s => s.stage_id !== removing.stage_id)
      .map(s => ({
        stage: s,
        inputCount: s.inputs.filter(i => i.source_stage_code === removing.code).length,
        triggerCount: s.triggers.filter(t => t.source_stage_code === removing.code).length,
      }))
      .filter(d => d.inputCount > 0 || d.triggerCount > 0)
  }, [removing, stages])

  const removeWithCleanup = () => {
    if (!removing) return
    const ops: StageOp[] = downstreamRefs.map(({ stage, triggerCount }) => ({
      op: 'update' as const,
      stage_id: stage.stage_id,
      fields: {
        inputs: stage.inputs.filter(i => i.source_stage_code !== removing.code),
        ...(triggerCount
          ? { triggers: stage.triggers.filter(t => t.source_stage_code !== removing.code) }
          : {}),
      },
    }))
    ops.push({ op: 'remove', stage_id: removing.stage_id })
    apply.mutate(ops)
  }

  const editingStage = editing?.mode === 'edit' ? stages.find((s) => s.stage_id === editing.stageId) : undefined
  const upstream = editingStage ? stages.filter(s => s.position < editingStage.position) : stages
  const inputTotal = stages.reduce((sum, s) => sum + s.inputs.length, 0)
  const autoCount = stages.filter(s => s.triggers.length > 0).length
  const chainSummary = stages.length === 0 ? '尚未建立运行链路'
    : stages.length === 1 ? stages[0].name : `${stages[0].name} → ${stages[stages.length - 1].name}`

  return (
    <section className="workspace-content stages-page">
      <div className="section-title-row stages-heading">
        <div>
          <div className="eyebrow">阶段编排</div>
          <h2>把判断过程排成一条可验证链路</h2>
          <p>v0.1 使用可排序的线性链路；输入契约负责承接上游结果，自动触发只回答何时开始。</p>
        </div>
        <button className="primary-button" onClick={() => setEditing({ mode: 'add' })}>
          <PlusOutlined />新建阶段
        </button>
      </div>

      <div className="orchestration-summary">
        <div><span>当前链路</span><b>{stages.length} 个阶段</b><small>{chainSummary}</small></div>
        <div><span>自动触发</span><b>{autoCount} / {stages.length}</b><small>发布后按规则运行</small></div>
        <div><span>输入引用</span><b>{inputTotal} 条</b><small>全部使用稳定输出身份</small></div>
        <div><span>草稿状态</span><b>{unpublishedChanges ?? 0} 项修改</b><small>发布前仍可调整</small></div>
      </div>

      <div className="orchestration-board" aria-label="阶段编排流程">
        {stages.map((stage, index) => {
          const { Icon, color } = stageIcon(stage.icon_key)
          const previous = stages[index - 1]
          const next = stages[index + 1]
          const blockUp = !previous || stage.inputs.some(i => i.source_stage_code === previous.code)
          const blockDown = !next || next.inputs.some(i => i.source_stage_code === stage.code)
          const inputLabels = stage.inputs.map(i => {
            const source = stages.find(s => s.code === i.source_stage_code)
            const output = source?.outputs.find(o => o.output_key === i.source_output_key)
            return `${source?.name ?? i.source_stage_code} / ${output?.name ?? i.source_output_key}${i.required ? '（必需）' : ''}`
          })
          return (
            <div className="orchestration-node-wrap" key={stage.stage_id}>
              <article className={`orchestration-node tone-${index % 3}`}>
                <div className="orchestration-node-head">
                  <span className="orchestration-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="orchestration-kind" style={{ color }}><Icon />{stage.code}</span>
                  <StatusTag status={stage.strategy_text ? '已定义' : '尚未定义'} />
                </div>
                <div className="orchestration-order-actions">
                  <button disabled={blockUp} onClick={() => move(stage.stage_id, -1)}
                    aria-label={`上移${stage.name}`}
                    title={blockUp && previous ? '该阶段依赖上一阶段，不能上移' : '上移阶段'}>
                    <ArrowUpOutlined />
                  </button>
                  <button disabled={blockDown} onClick={() => move(stage.stage_id, 1)}
                    aria-label={`下移${stage.name}`}
                    title={blockDown && next ? '下一阶段依赖当前阶段，不能下移' : '下移阶段'}>
                    <ArrowDownOutlined />
                  </button>
                </div>
                <h3>{stage.name}</h3>
                {stage.description && <p>{stage.description}</p>}
                <div className="orchestration-trigger"><TriggerLine stage={stage} stages={stages} /></div>
                <div className="orchestration-inputs">
                  <span>输入契约</span>
                  <b>{inputLabels.length ? inputLabels.join('、') : '无上游输入'}</b>
                </div>
                <div className="orchestration-facts">
                  <div>
                    <span>输出</span>
                    <b>{stage.outputs.map(o => `${o.name || o.output_key} · ${o.output_key}`).join('、') || '未定义'}</b>
                  </div>
                  <div>
                    <span>运行前补充</span>
                    <b>{stage.run_fields.length ? `${stage.run_fields.length} 项` : '不需要'}</b>
                  </div>
                  <div>
                    <span>最近运行</span>
                    <b>从未运行</b>
                  </div>
                </div>
                <div className="orchestration-actions">
                  <button className="text-button"
                    onClick={() => setEditing({ mode: 'edit', stageId: stage.stage_id })}>
                    <EditOutlined />编辑阶段
                  </button>
                  <button className="danger-text-button" onClick={() => setRemoving(stage)}>
                    <DeleteOutlined />删除
                  </button>
                </div>
              </article>
              {index < stages.length - 1 && (
                <div className="orchestration-connector" aria-hidden="true">
                  <ArrowRightOutlined /><span>顺序传递</span>
                </div>
              )}
            </div>
          )
        })}
        <button className="orchestration-add" onClick={() => setEditing({ mode: 'add' })}>
          <PlusOutlined /><b>添加下一个阶段</b><small>接入新的判断步骤</small>
        </button>
      </div>

      <StageDrawer
        open={editing !== null}
        mode={editing?.mode ?? 'add'}
        stage={editingStage}
        stages={stages}
        upstream={upstream}
        saving={apply.isPending}
        onClose={() => setEditing(null)}
        onDelete={editingStage ? () => {
          setEditing(null)
          setRemoving(editingStage)
        } : undefined}
        onSubmit={(values) => {
          const inputs = (values.refs ?? []).map(r => ({
            input_key: `${r.source_stage_code}_${r.source_output_key}`.toLowerCase(),
            source_stage_code: r.source_stage_code,
            source_output_key: r.source_output_key,
            required: r.required,
          }))
          const payload = {
            code: values.code, name: values.name,
            icon_key: values.icon_key ?? 'stage',
            description: values.description ?? '',
            outputs: values.outputs ?? [],
            inputs,
            triggers: (values.triggers ?? []) as unknown as StageContent['triggers'],
            run_fields: (values.run_fields ?? []) as unknown as StageContent['run_fields'],
          }
          if (editing?.mode === 'add') {
            apply.mutate([{ op: 'add', stage: payload }])
          } else if (editing?.mode === 'edit') {
            apply.mutate([{ op: 'update', stage_id: editing.stageId, fields: payload }])
          }
        }}
      />

      <Modal
        open={removing !== null}
        title={removing ? <>从工作草稿中删除「{removing.name}」？</> : null}
        okText="确认删除" cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={apply.isPending}
        onOk={removeWithCleanup}
        onCancel={() => setRemoving(null)}
      >
        <div style={{ fontSize: 13.5, lineHeight: 1.9 }}>
          {downstreamRefs.length > 0 && (
            <p style={{ margin: 0, color: 'var(--p-orange)' }}>
              还会级联清理 {downstreamRefs.length} 个下游阶段的引用：
              {downstreamRefs.map(d =>
                ` ${d.stage.name}（${d.inputCount} 条输入${d.triggerCount ? `、${d.triggerCount} 条事件触发` : ''}）`)}。
            </p>
          )}
          <p style={{ margin: 0 }}>
            会删除——仅从<b>当前工作草稿</b>移除该阶段；短码退役，不可再次使用。
          </p>
          <p style={{ margin: 0, color: 'var(--p-muted)' }}>
            会保留——已发布版本中的阶段快照、历史运行、运行产物与全部证据。
          </p>
        </div>
      </Modal>
    </section>
  )
}

/** 触发线：三种类型的人类可读描述（对齐原型 stage-trigger 结构：图标+小字）。 */
function TriggerLine({ stage, stages }: { stage: StageContent; stages: StageContent[] }) {
  if (!stage.triggers.length) {
    return <span className="stage-trigger muted-text"><PoweroffOutlined />手动运行 · 每个阶段始终可直接运行</span>
  }
  const parts = stage.triggers.map(t => {
    if (t.trigger_type === 'schedule') return `定时 ${humanCron(String(t.schedule_expression ?? ''))}`
    if (t.trigger_type === 'event') {
      const src = stages.find(s => s.code === t.source_stage_code)
      return `事件 · ${src?.name ?? t.source_stage_code} 完成后`
    }
    return `条件 · ${humanCron(String(t.schedule_expression ?? ''))} 且 ${String(t.condition_expression ?? '')}`
  })
  return <span className="stage-trigger"><ClockCircleOutlined />{parts.join('；')}</span>
}

/** cron 常见形态转人类可读（工作日/每天 HH:MM），其余原样展示；title 里保留原始表达式。 */
const DOW_ZH: Record<string, string> = { '*': '每天', '1-5': '工作日', '0,6': '周末', '6,0': '周末' }
function humanCron(expr: string): string {
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+(.+)$/.exec(expr.trim())
  if (!m) return expr
  const [, minute, hour, dow] = m
  const time = `${String(Number(hour)).padStart(2, '0')}:${String(Number(minute)).padStart(2, '0')}`
  const day = DOW_ZH[dow.trim()] ?? (/^\d$/.test(dow.trim()) ? `每周${'日一二三四五六'[Number(dow)]}` : dow.trim())
  return `${day} ${time}`
}

/** 阶段抽屉：直接复用原型 stage-editor 的结构词汇（identity 栅格 / form-section /
 *  output-row / input-contract-options / stage-rule-row / switch 门控 / 图标删除）。 */
function StageDrawer({ open, mode, stage, stages, upstream, saving, onClose, onDelete, onSubmit }: {
  open: boolean
  mode: 'add' | 'edit'
  stage?: StageContent
  stages: StageContent[]
  upstream: StageContent[]
  saving: boolean
  onClose: () => void
  onDelete?: () => void
  onSubmit: (values: StageFormValues) => void
}) {
  const [form] = Form.useForm<StageFormValues>()
  const iconKey = Form.useWatch('icon_key', form)
  const codeValue = Form.useWatch('code', form) ?? ''
  // 引用勾选不能走 form store：refs 无 Form.Item 注册，setFieldValue 后 useWatch
  // 收不到通知，勾选框会被弹回未选中（真机上表现为"点不动"）。本地 state 直管。
  const [refs, setRefs] = useState<RefValue[]>([])
  const [autoRun, setAutoRun] = useState(false)
  const [needRunFields, setNeedRunFields] = useState(false)

  // 每次打开都回到干净初值（表单实例跨开合复用，不清会残留上次输入）
  useEffect(() => {
    if (open) {
      form.resetFields()
      setRefs(mode === 'edit' && stage
        ? stage.inputs.map(i => ({
            source_stage_code: i.source_stage_code,
            source_output_key: i.source_output_key,
            required: i.required,
          }))
        : [])
      setAutoRun((stage?.triggers.length ?? 0) > 0)
      setNeedRunFields((stage?.run_fields.length ?? 0) > 0)
    }
  }, [open, stage, form, mode])

  const upstreamOutputs = useMemo(
    () => upstream.flatMap(s => s.outputs.map(o => ({
      stageCode: s.code, stageName: s.name,
      outputKey: o.output_key, outputName: o.name, artifactType: o.artifact_type,
    }))),
    [upstream],
  )

  const codeTaken = stages.some(s => s.code === codeValue && s.stage_id !== stage?.stage_id)
  const codeValid = /^[A-Z][A-Z0-9]{1,5}$/.test(codeValue)
  const codeHint = !codeValue ? '进入运行编号 · 首跑前可改'
    : !codeValid ? '2–6 位大写字母开头，可含数字'
    : codeTaken ? '短名已被当前系统使用'
    : '首跑前可以修改'

  return (
    <Drawer
      title={mode === 'add' ? '新建阶段' : '编辑阶段'}
      open={open}
      onClose={onClose}
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="stage-editor-body"
        initialValues={mode === 'edit' && stage ? {
          code: stage.code, name: stage.name, description: stage.description,
          icon_key: stage.icon_key,
          outputs: stage.outputs,
          triggers: stage.triggers as unknown as TriggerValue[],
          run_fields: stage.run_fields as unknown as RunFieldValue[],
        } : { outputs: [{ output_key: 'result', name: '结构化结果', artifact_type: 'structured' }],
             triggers: [], run_fields: [] }}
        onFinish={() => {
          // getFieldsValue(true) 连未注册字段一并返回：Select/Checkbox
          // 在部分时序下未完成注册，统一从 store 全量取值；引用走本地 state
          const all = form.getFieldsValue(true) as StageFormValues
          onSubmit({
            ...all,
            refs,
            triggers: (autoRun ? all.triggers ?? [] : []) as TriggerValue[],
            run_fields: (needRunFields ? all.run_fields ?? [] : []) as RunFieldValue[],
          })
        }}>
        <div className="stage-editor-identity">
          <Form.Item name="name" label="阶段名称" rules={[{ required: true }]}>
            <Input placeholder="例如：盘中风险检查" />
          </Form.Item>
          <Form.Item name="code" label="阶段短名"
            className={`code-field ${codeValue && (!codeValid || codeTaken) ? 'invalid' : ''}`}
            extra={<small>{codeHint}</small>}
            rules={[
              { required: true },
              { pattern: /^[A-Z][A-Z0-9]{1,5}$/, message: '2–6 位，大写字母开头，可含数字',
                transform: (v: string) => v?.toUpperCase() },
              { validator: (_, v: string) => codeTaken && v
                ? Promise.reject(new Error('短名已被当前系统使用')) : Promise.resolve() },
            ]}
            normalize={(v: string) => v?.toUpperCase()}>
            <Input placeholder="SIG" maxLength={6} />
          </Form.Item>
          <Form.Item name="description" label="阶段说明" className="span-2">
            <Input.TextArea rows={2} placeholder="这个阶段负责判断什么" />
          </Form.Item>
        </div>
        <Form.Item name="icon_key" label="阶段图标">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Object.entries(STAGE_ICONS).map(([key, { Icon, color, zh }]) => (
              <button key={key} type="button" className="system-icon" aria-label={`图标 ${zh}`}
                aria-pressed={iconKey === key} title={zh}
                style={{ border: iconKey === key ? `2px solid ${color}` : '1px solid var(--p-line)',
                  background: iconKey === key ? `${color}12` : '#fff', cursor: 'pointer',
                  width: 34, height: 34, borderRadius: 8, color, display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center' }}
                onClick={() => form.setFieldValue('icon_key', key)}>
                <Icon />
              </button>
            ))}
          </div>
        </Form.Item>

        <div className="form-section">
          <div className="form-label-row">
            <span className="form-label">自动运行</span>
            <label className="switch-label">
              <input type="checkbox" aria-label="开启自动运行" checked={autoRun}
                onChange={e => {
                  setAutoRun(e.target.checked)
                  if (e.target.checked && (form.getFieldValue('triggers') ?? []).length === 0) {
                    form.setFieldValue('triggers', [{ trigger_type: 'schedule', schedule_expression: '' }])
                  }
                }} />
              <span className="switch" />
              <b>{autoRun ? '已开启' : '未开启'}</b>
            </label>
          </div>
          <p className="form-helper">触发规则只决定发布后的自动开始时机，不代表上游输入依赖；不开启则只能手动运行。</p>
          {autoRun && (
            <Form.List name="triggers">
              {(fields, { add, remove }) => (
                <div className="stage-rule-list">
                  {fields.map((field) => (
                    <TriggerRow key={field.key} name={field.name} form={form} remove={remove}
                      upstream={upstream} />
                  ))}
                  <button type="button" className="inline-add-button"
                    onClick={() => add({ trigger_type: 'schedule', schedule_expression: '' })}>
                    <PlusOutlined />添加触发规则
                  </button>
                </div>
              )}
            </Form.List>
          )}
        </div>

        <div className="form-section input-contract-section">
          <div className="form-label-row">
            <span className="form-label">上游输入契约</span>
            <span>{refs.length} 项</span>
          </div>
          <p className="form-helper">只引用排在当前阶段之前的稳定输出；这与自动触发相互独立。</p>
          {upstreamOutputs.length === 0
            ? <div className="input-contract-empty">这是首个阶段，没有可引用的上游输出。</div>
            : <div className="input-contract-options">
                {upstreamOutputs.map(o => (
                  <RefRow key={`${o.stageCode}.${o.outputKey}`} option={o} refs={refs} onChange={setRefs} />
                ))}
              </div>}
        </div>

        <Form.List name="outputs">
          {(fields, { add, remove }) => (
            <div className="form-section">
              <div className="form-label-row">
                <span className="form-label">输出契约（短键创建后不可改）</span>
                <button type="button" className="text-button"
                  onClick={() => add({ output_key: '', name: '', artifact_type: 'document' })}>
                  <PlusOutlined />添加输出
                </button>
              </div>
              <p className="form-helper">稳定短键供下游引用；展示名可以继续修改。</p>
              <div className="stage-output-list">
                {fields.map((field) => (
                  <div className="output-row output-contract-row" key={field.key}>
                    <Form.Item name={[field.name, 'name']} noStyle>
                      <Input placeholder="展示名" aria-label="输出名称" />
                    </Form.Item>
                    <Form.Item name={[field.name, 'output_key']} noStyle
                      rules={[{ required: true, pattern: /^[a-z][a-z0-9_]{1,31}$/,
                        message: '小写字母开头' }]}>
                      <Input placeholder="result_key" aria-label="输出短键" disabled={mode === 'edit'}
                        title={mode === 'edit' ? '输出短键创建后不可修改' : undefined}
                        className={mode === 'edit' ? 'readonly-contract-key' : undefined} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'artifact_type']} noStyle initialValue="document">
                      <Select options={ARTIFACT_TYPES} aria-label="输出类型" />
                    </Form.Item>
                    <button type="button" className="remove-output" aria-label="删除输出"
                      title="删除输出" onClick={() => remove(field.name)}>
                      <DeleteOutlined />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Form.List>

        <div className="form-section">
          <div className="form-label-row">
            <span className="form-label">运行前补充（运行者回答的问题）</span>
            <label className="switch-label">
              <input type="checkbox" aria-label="开启运行前补充" checked={needRunFields}
                onChange={e => {
                  setNeedRunFields(e.target.checked)
                  if (e.target.checked && (form.getFieldValue('run_fields') ?? []).length === 0) {
                    form.setFieldValue('run_fields', [{ field_key: '', label: '', required: true }])
                  }
                }} />
              <span className="switch" />
              <b>{needRunFields ? '需要填写' : '不需要'}</b>
            </label>
          </div>
          <p className="form-helper">默认不填写。只有这个阶段每次运行可能缺少关键信息时才开启。</p>
          {needRunFields && (
            <Form.List name="run_fields">
              {(fields, { add, remove }) => (
                <div>
                  <div className="stage-output-list">
                    {fields.map((field) => (
                      <div className="output-row run-field-row" key={field.key}>
                        <Form.Item name={[field.name, 'label']} noStyle
                          rules={[{ required: true, message: '问题必填' }]}>
                          <Input placeholder="向运行者提问，例如：今天重点盯哪个板块？" />
                        </Form.Item>
                        <Form.Item name={[field.name, 'field_key']} noStyle
                          rules={[{ required: true, pattern: /^[a-z][a-z0-9_]{1,31}$/,
                            message: '小写字母开头' }]}>
                          <Input placeholder="field_key" className="mini-key" />
                        </Form.Item>
                        <Form.Item name={[field.name, 'required']} noStyle valuePropName="checked">
                          <Checkbox>必须回答</Checkbox>
                        </Form.Item>
                        <button type="button" className="remove-output" aria-label="删除问题"
                          title="删除问题" onClick={() => remove(field.name)}>
                          <DeleteOutlined />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="inline-add-button"
                    onClick={() => add({ field_key: '', label: '', required: true })}>
                    <PlusOutlined />添加问题
                  </button>
                </div>
              )}
            </Form.List>
          )}
        </div>

        <div className="stage-form-footer">
          {mode === 'edit' && onDelete
            ? <button type="button" className="danger-text-button" onClick={onDelete}>
                <DeleteOutlined />删除阶段
              </button>
            : <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                策略指令（这个阶段如何判断）在「策略开发」里编辑。
              </Typography.Text>}
          <Space>
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              {mode === 'add' ? '创建阶段' : '保存修改'}
            </Button>
          </Space>
        </div>
      </Form>
    </Drawer>
  )
}

/** 一条上游输出 = 一张可勾选卡片（引用 checkbox + 选中后出现的必需开关）；
 *  勾选状态由父组件本地 state 管理。 */
function RefRow({ option, refs, onChange }: {
  option: { stageCode: string; stageName: string; outputKey: string; outputName: string; artifactType: string }
  refs: RefValue[]
  onChange: (next: RefValue[]) => void
}) {
  const index = refs.findIndex(r =>
    r.source_stage_code === option.stageCode && r.source_output_key === option.outputKey)
  const checked = index >= 0
  const selected = refs[index]

  const toggle = (next: boolean) => {
    if (next) {
      onChange([...refs, { source_stage_code: option.stageCode, source_output_key: option.outputKey, required: true }])
    } else {
      onChange(refs.filter(r => r !== selected))
    }
  }
  const toggleRequired = (next: boolean) => {
    if (index >= 0) {
      const list = [...refs]
      list[index] = { ...list[index], required: next }
      onChange(list)
    }
  }

  const artifactZh = ARTIFACT_TYPES.find(t => t.value === option.artifactType)?.label ?? option.artifactType
  return (
    <div className={checked ? 'selected' : ''}>
      <label>
        <input type="checkbox" checked={checked} onChange={e => toggle(e.target.checked)} />
        <span>
          <b>{option.stageName} / {option.outputName}</b>
          <small>{option.outputKey} · {artifactZh}</small>
        </span>
      </label>
      {checked && (
        <label className="input-required-toggle">
          <input type="checkbox" checked={selected?.required ?? true}
            onChange={e => toggleRequired(e.target.checked)} />
          必需
        </label>
      )}
    </div>
  )
}

/** 一条触发规则：类型选择 + 按类型展开的字段，condition 追加「且满足」行。 */
function TriggerRow({ name, form, remove, upstream }: {
  name: number
  form: FormInstance<StageFormValues>
  remove: (index: number) => void
  upstream: StageContent[]
}) {
  const triggers = Form.useWatch('triggers', form) ?? []
  const t = (triggers[name] ?? {}) as TriggerValue

  return (
    <>
      <div className="stage-rule-row">
        <Form.Item name={[name, 'trigger_type']} noStyle initialValue="schedule">
          <Select options={Object.entries(TRIGGER_TYPE_LABELS)
            .map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        {t.trigger_type === 'event'
          ? <Form.Item name={[name, 'source_stage_code']} noStyle rules={[{ required: true, message: '来源阶段必选' }]}>
              <Select className="stage-rule-value" placeholder="来源阶段（必须排在更前）"
                options={upstream.map(s => ({ value: s.code, label: `${s.name}（${s.code}）` }))} />
            </Form.Item>
          : <Form.Item name={[name, 'schedule_expression']} noStyle rules={[{ required: true, message: '执行时机必填' }]}>
              <Input className="stage-rule-value" placeholder="执行时机，如 cron：0 9 * * 1-5" />
            </Form.Item>}
        <button type="button" className="remove-output" aria-label="删除触发规则"
          title="删除触发规则" onClick={() => remove(name)}>
          <DeleteOutlined />
        </button>
      </div>
      {t.trigger_type === 'condition' && (
        <div className="stage-rule-row">
          <span className="stage-editor-caption">且满足</span>
          <Form.Item name={[name, 'condition_expression']} noStyle rules={[{ required: true, message: '条件表达式必填' }]}>
            <Input className="stage-rule-value" placeholder="受控条件表达式" />
          </Form.Item>
          <span aria-hidden="true" />
        </div>
      )}
    </>
  )
}
