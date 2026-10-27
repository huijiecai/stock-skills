import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Draft, SystemSummary } from '../../api/types'
import { renderWrapper } from '../../test/utils'
import { IdentityDrawer } from './IdentityDrawer'

const patchDraft = vi.fn()
vi.mock('../../api/endpoints', () => ({
  systemsApi: {
    patchDraft: (...args: unknown[]) => patchDraft(...args),
    codeAvailable: vi.fn(async () => true),
  },
}))

const system = {
  id: 'sys-1', name: '首板接力', code: 'MOMO', iconKey: 'trend',
  description: '打板', revisionNo: 2, latestReleaseVersion: null, stageCount: 1,
  unpublishedChanges: 0, lastActivityAt: null, archivedAt: null, lockRevision: 3,
} as SystemSummary
const draft = { draftId: 'd', lockRevision: 7, revisionId: 'r', revisionNo: 2 } as unknown as Draft
const onClose = vi.fn()
const onError = vi.fn()

beforeEach(() => {
  patchDraft.mockReset().mockResolvedValue({ changed: true, revisionId: 'r2', revisionNo: 3, lockRevision: 8 })
  onClose.mockClear()
  onError.mockClear()
})

describe('IdentityDrawer（系统身份编辑）', () => {
  it('打开时预填当前身份，保存走草稿修订', async () => {
    const user = userEvent.setup()
    render(<IdentityDrawer open onClose={onClose} system={system} draft={draft} onError={onError} />, { wrapper: renderWrapper() })
    expect(screen.getByDisplayValue('首板接力')).toBeInTheDocument()
    expect(screen.getByDisplayValue('MOMO')).toBeInTheDocument()
    expect(screen.getByDisplayValue('打板')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /保存/ }))
    await waitFor(() => expect(patchDraft).toHaveBeenCalled())
    const [systemId, lock, payload] = patchDraft.mock.calls[0]
    expect(systemId).toBe('sys-1')
    expect(lock).toBe(7)
    expect(payload.system).toEqual({ name: '首板接力', code: 'MOMO', description: '打板', icon_key: 'trend' })
    expect(payload.summary).toBe('编辑系统信息')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('短码改为已占用值时禁用保存', async () => {
    const { systemsApi } = await import('../../api/endpoints')
    vi.mocked(systemsApi.codeAvailable).mockResolvedValue(false)
    const user = userEvent.setup()
    render(<IdentityDrawer open onClose={onClose} system={system} draft={draft} onError={onError} />, { wrapper: renderWrapper() })

    const codeInput = screen.getByDisplayValue('MOMO')
    await user.clear(codeInput)
    await user.type(codeInput, 'GONE')
    await waitFor(() => expect(screen.getByText('短码已被占用')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /保存/ })).toBeDisabled()
  })

  it('短码非法格式给出校验提示', async () => {
    const user = userEvent.setup()
    render(<IdentityDrawer open onClose={onClose} system={system} draft={draft} onError={onError} />, { wrapper: renderWrapper() })
    const codeInput = screen.getByDisplayValue('MOMO')
    await user.clear(codeInput)
    await user.type(codeInput, '1A')
    await user.click(screen.getByRole('button', { name: /保存/ }))
    expect(await screen.findByText('2–6 位，大写字母开头，可含数字')).toBeInTheDocument()
    expect(patchDraft).not.toHaveBeenCalled()
  })
})
