import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Draft, SystemSummary } from '../../api/types'
import { renderWrapper } from '../../test/utils'
import { SystemWorkspace } from './SystemWorkspace'

const get = vi.fn()
const draft = vi.fn()
const patchDraft = vi.fn()
const setArchived = vi.fn()
const revisions = vi.fn()
const restore = vi.fn()
const revision = vi.fn()
vi.mock('../../api/endpoints', () => ({
  systemsApi: {
    get: (...args: unknown[]) => get(...args),
    draft: (...args: unknown[]) => draft(...args),
    patchDraft: (...args: unknown[]) => patchDraft(...args),
    setArchived: (...args: unknown[]) => setArchived(...args),
    revisions: (...args: unknown[]) => revisions(...args),
    restore: (...args: unknown[]) => restore(...args),
    revision: (...args: unknown[]) => revision(...args),
  },
  aiApi: { conversation: vi.fn(), createConversation: vi.fn(), send: vi.fn(), confirm: vi.fn(), reject: vi.fn() },
}))

const system: SystemSummary = {
  id: 's1', name: '首板接力', code: 'FBBL', iconKey: 'trend', description: '',
  revisionNo: 4, latestReleaseVersion: null, stageCount: 2, unpublishedChanges: 1,
  lastActivityAt: null, archivedAt: null, lockRevision: 0,
}
const content: Draft = {
  draftId: 'd1', lockRevision: 4, revisionId: 'r4', revisionNo: 4,
  content: {
    name: '首板接力', code: 'FBBL', icon_key: 'trend', description: '', objective: '', applicability: '', materials: [],
    stages: [
      { stage_id: 'st1', code: 'PRE', name: '盘前定方向', icon_key: 'scan', description: '盘前',
        position: 1, strategy_text: '看隔夜消息', outputs: [], inputs: [], triggers: [], run_fields: [], rules: [] },
      { stage_id: 'st2', code: 'MID', name: '盘中执行', icon_key: 'signal', description: '盘中',
        position: 2, strategy_text: '盯板块', outputs: [], inputs: [], triggers: [], run_fields: [], rules: [] },
    ],
  },
}

beforeEach(() => {
  localStorage.clear()
  get.mockReset().mockResolvedValue(system)
  draft.mockReset().mockResolvedValue(content)
  patchDraft.mockReset().mockResolvedValue({ changed: true, revisionId: 'r5', revisionNo: 5, lockRevision: 5 })
  setArchived.mockReset().mockResolvedValue({ ...system, archivedAt: 'x' })
  revisions.mockReset().mockResolvedValue([])
  restore.mockReset().mockResolvedValue({ changed: true, revisionId: 'r9', revisionNo: 9, lockRevision: 9 })
  revision.mockReset().mockResolvedValue({ id: 'r3', revisionNo: 3, changeSource: 'stage_update', changeSummary: { note: '旧版本' }, name: '首板接力', releasedVersion: null, createdAt: '2026-11-21T00:00:00Z', content: content.content })
})

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/systems/s1']}>
      <Routes><Route path="/systems" element={<div />} /><Route path="/systems/:systemId" element={<SystemWorkspace />} /></Routes>
    </MemoryRouter>,
    { wrapper: renderWrapper() },
  )
}

describe('SystemWorkspace', () => {
  it('展示阶段，编辑策略写入 update 操作', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('盘前定方向')).toBeInTheDocument()
    await user.click(screen.getAllByTitle('编辑')[0])
    await user.clear(screen.getByPlaceholderText(/例如：开盘先看板块/))
    await user.type(screen.getByPlaceholderText(/例如：开盘先看板块/), '新策略')
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalledWith('s1', 4, expect.objectContaining({
      ops: [expect.objectContaining({ op: 'update', stage_id: 'st1', fields: expect.objectContaining({ strategy_text: '新策略' }) })],
    })))
  })

  it('新建阶段写入 add 操作', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('盘前定方向')
    await user.click(screen.getAllByRole('button', { name: /新建阶段/ })[0])
    await user.type(screen.getByPlaceholderText('盘前定方向'), '盘后复盘')
    await user.type(screen.getByPlaceholderText(/例如：开盘先看板块/), '复盘成交')
    await user.click(screen.getByRole('button', { name: '创建阶段' }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalledWith('s1', 4, expect.objectContaining({
      ops: [expect.objectContaining({ op: 'add', stage: expect.objectContaining({ name: '盘后复盘' }) })],
    })))
  })

  it('上移阶段写入 reorder 操作', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('盘中执行')
    await user.click(screen.getAllByTitle('上移')[1])
    await waitFor(() => expect(patchDraft).toHaveBeenCalledWith('s1', 4, expect.objectContaining({
      ops: [{ op: 'reorder', stage_ids: ['st2', 'st1'] }],
    })))
  })

  it('删除阶段写入 remove 操作', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('盘前定方向')
    await user.click(screen.getAllByTitle('删除')[0])
    expect(await screen.findByRole('dialog', { name: /删除任务/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '删除任务' }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalledWith('s1', 4, expect.objectContaining({
      ops: [{ op: 'remove', stage_id: 'st1' }],
    })))
  })

  it('下游仍有引用时删除确认不可执行', async () => {
    const user = userEvent.setup()
    draft.mockResolvedValue({
      ...content,
      content: {
        ...content.content,
        stages: [
          content.content.stages[0],
          { ...content.content.stages[1], inputs: [{ input_key: 'x', source_stage_code: 'PRE', source_output_key: 'out', required: true, fallback_policy: 'block' }] },
        ],
      },
    })
    renderPage()
    await screen.findByText('盘前定方向')
    await user.click(screen.getAllByTitle('删除')[0])
    expect(await screen.findByRole('dialog', { name: /不能删除/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '知道了' })).toBeDisabled()
    expect(patchDraft).not.toHaveBeenCalled()
  })

  it('版本页可以恢复历史修订', async () => {
    revisions.mockResolvedValue([
      { id: 'r4', revisionNo: 4, changeSource: 'edit', changeSummary: { note: '当前' }, name: '首板接力', releasedVersion: null, createdAt: '2026-11-22T00:00:00Z' },
      { id: 'r3', revisionNo: 3, changeSource: 'stage_update', changeSummary: { note: '旧版本' }, name: '首板接力', releasedVersion: null, createdAt: '2026-11-21T00:00:00Z' },
    ])
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('盘前定方向')
    await user.click(screen.getByRole('button', { name: '版本记录' }))
    expect(await screen.findByText('旧版本')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /恢复 v3/ }))
    expect(await screen.findByRole('dialog', { name: /恢复到 v3/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '恢复为新修订' }))
    await waitFor(() => expect(restore).toHaveBeenCalledWith('s1', 'r3', 4))
  })

  it('系统信息保存写入 system patch；归档调用根接口', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('盘前定方向')
    await user.click(screen.getByRole('button', { name: /系统信息/ }))
    const nameInput = screen.getByDisplayValue('首板接力')
    await user.clear(nameInput)
    await user.type(nameInput, '改名系统')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalledWith('s1', 4, expect.objectContaining({
      system: expect.objectContaining({ name: '改名系统' }),
    })))
    await user.click(screen.getByRole('button', { name: /系统信息/ }))
    await user.click(screen.getByRole('button', { name: '归档系统' }))
    await waitFor(() => expect(setArchived).toHaveBeenCalledWith('s1', true, 0))
  })
})
