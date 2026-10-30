import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Draft } from '../../../api/types'
import { renderWrapper } from '../../../test/utils'
import { StagesTab } from './StagesTab'

const patchDraft = vi.fn()
vi.mock('../../../api/endpoints', () => ({
  systemsApi: {
    patchDraft: (...args: unknown[]) => patchDraft(...args),
  },
}))

/** 两个阶段的草稿：SCN(扫描) 输出 market_notes，SIG(信号) 引用之。 */
const draft = {
  draftId: 'd1', lockRevision: 5, revisionId: 'r1', revisionNo: 3,
  content: {
    name: '首板接力', code: 'MOMO', icon_key: 'trend',
    description: '', objective: '', applicability: '', materials: [],
    stages: [
      {
        stage_id: 'st-scn', code: 'SCN', name: '扫描', icon_key: 'scan',
        description: '找标的', position: 1, strategy_text: '',
        outputs: [{ output_key: 'market_notes', name: '结构化结果', artifact_type: 'structured' }],
        inputs: [],
        triggers: [{ trigger_type: 'schedule', schedule_expression: '0 9 * * 1-5',
          timezone: null, source_stage_code: null, platform_event_key: null, condition_expression: null }],
        run_fields: [], rules: [],
      },
      {
        stage_id: 'st-sig', code: 'SIG', name: '信号', icon_key: 'signal',
        description: '出信号', position: 2, strategy_text: '',
        outputs: [{ output_key: 'signal', name: '信号', artifact_type: 'structured' }],
        inputs: [{ input_key: 'scn_market_notes', source_stage_code: 'SCN',
          source_output_key: 'market_notes', required: true, fallback_policy: 'fail' }],
        triggers: [], run_fields: [], rules: [],
      },
    ],
  },
} as unknown as Draft

const onError = vi.fn()
beforeEach(() => {
  patchDraft.mockReset().mockResolvedValue({ changed: true, revisionId: 'r2', revisionNo: 4, lockRevision: 6 })
  onError.mockClear()
})

function renderTab() {
  return render(<StagesTab systemId="sys-1" draft={draft} onError={onError} />, {
    wrapper: renderWrapper(),
  })
}

describe('StagesTab（阶段编排）', () => {
  it('编排板展示阶段与触发线；删除被引用阶段时级联清理下游', async () => {
    const user = userEvent.setup()
    renderTab()
    expect(screen.getByText('扫描')).toBeInTheDocument()
    expect(screen.getByText(/定时 工作日 09:00/)).toBeInTheDocument()  // SCN 的定时触发线（cron 人性化显示）

    // 删除被 SIG 引用的 SCN → 确认弹窗展示级联清理说明
    await user.click(withinNode('扫描', '删除'))
    expect(screen.getByText(/从工作草稿中删除「扫描」/)).toBeInTheDocument()
    expect(screen.getByText(/还会级联清理 1 个下游阶段的引用/)).toBeInTheDocument()
    expect(screen.getByText(/会保留——已发布版本中的阶段快照/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /确认删除/ }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalled())
    const ops = patchDraft.mock.calls[0][2].ops
    expect(ops[0]).toMatchObject({ op: 'update', stage_id: 'st-sig' })
    expect(ops[0].fields.inputs).toEqual([])
    expect(ops[1]).toEqual({ op: 'remove', stage_id: 'st-scn' })
  })

  it('新建阶段：勾选上游输出后提交，自动派生 input_key', async () => {
    const user = userEvent.setup()
    renderTab()
    await user.click(screen.getByRole('button', { name: /新建阶段/ }))

    await user.type(screen.getByLabelText(/阶段短名/), 'RVK')
    await user.type(screen.getByLabelText(/阶段名称/), '复核')

    // 输入引用：勾选「扫描 / 结构化结果」——勾选状态必须真实保持（曾经因
    // 未注册字段的 useWatch 不更新，勾选框被弹回未选中，表现为"点不动"）
    const refCheckbox = screen.getByRole('checkbox', { name: /扫描 \/ 结构化结果/ })
    await user.click(refCheckbox)
    expect(refCheckbox).toBeChecked()
    const requiredToggle = screen.getByRole('checkbox', { name: '必需' })
    expect(requiredToggle).toBeChecked()

    await user.click(screen.getByRole('button', { name: /创建阶段/ }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalled())
    const stage = patchDraft.mock.calls[0][2].ops[0].stage
    expect(stage.code).toBe('RVK')
    expect(stage.inputs).toEqual([
      { input_key: 'scn_market_notes', source_stage_code: 'SCN',
        source_output_key: 'market_notes', required: true },
    ])
  })

  it('编辑阶段：输出短键冻结只读，保存带触发与运行前补充', async () => {
    const user = userEvent.setup()
    renderTab()
    await user.click(withinNode('信号', '编辑阶段'))

    // 输出短键在编辑模式下禁用（身份冻结语义）
    const keyInput = screen.getByDisplayValue('signal') as HTMLInputElement
    expect(keyInput).toBeDisabled()

    // 运行前补充默认关闭，开启后自动出现一行空白问题
    await user.click(screen.getByRole('checkbox', { name: '开启运行前补充' }))
    await user.type(screen.getByPlaceholderText('field_key'), 'focus')
    await user.type(screen.getByPlaceholderText(/向运行者提问/), '今天盯哪个板块？')

    await user.click(screen.getByRole('button', { name: /保存修改/ }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalled())
    const fields = patchDraft.mock.calls[0][2].ops[0].fields
    expect(fields.run_fields).toEqual([
      { field_key: 'focus', label: '今天盯哪个板块？', required: true },
    ])
    // 既有输入引用原样保留
    expect(fields.inputs[0]).toMatchObject({ source_stage_code: 'SCN', source_output_key: 'market_notes' })
  })
})

function withinNode(nodeText: string, action: string): HTMLElement {
  const node = [...document.querySelectorAll('.orchestration-node')]
    .find(n => n.textContent?.includes(nodeText)) as HTMLElement | undefined
  if (!node) throw new Error(`找不到包含「${nodeText}」的编排节点`)
  // AntD 会在两字中文按钮里自动插空格（"删 除"），比较时去掉空白
  const btn = [...node.querySelectorAll('button')]
    .find(b => (b.textContent ?? '').replace(/\s/g, '') === action)
  if (!btn) throw new Error(`节点内找不到「${action}」按钮`)
  return btn
}
