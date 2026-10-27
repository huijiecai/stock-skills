import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemSummary } from '../../api/types'
import { renderWrapper } from '../../test/utils'
import { ArchiveSection } from './ArchiveSection'

const setArchived = vi.fn()
vi.mock('../../api/endpoints', () => ({
  systemsApi: {
    setArchived: (...args: unknown[]) => setArchived(...args),
  },
}))

function makeSystem(overrides: Partial<SystemSummary> = {}): SystemSummary {
  return {
    id: 'sys-1', name: '首板接力', code: 'MOMO', iconKey: 'trend',
    description: '', revisionNo: 2, latestReleaseVersion: 1, stageCount: 1,
    unpublishedChanges: 0, lastActivityAt: null, archivedAt: null, lockRevision: 4,
    ...overrides,
  } as SystemSummary
}

beforeEach(() => setArchived.mockReset().mockResolvedValue(makeSystem({ archivedAt: 'x' })))

describe('ArchiveSection（归档 / 恢复）', () => {
  it('活跃系统：确认弹窗展示正本文案后才调用归档', async () => {
    const user = userEvent.setup()
    render(<ArchiveSection system={makeSystem()} />, { wrapper: renderWrapper() })
    await user.click(screen.getByRole('button', { name: /归档这套系统/ }))
    expect(setArchived).not.toHaveBeenCalled()

    const modal = screen.getByText('归档交易系统？')
    expect(modal).toBeInTheDocument()
    // 正本三条语义必须可见
    expect(screen.getByText(/归档不删除任何修订/)).toBeInTheDocument()
    expect(screen.getByText(/新的修订、发布与试跑请求/)).toBeInTheDocument()
    expect(screen.getByText(/不自动恢复已退役的运行计划/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /确认归档/ }))
    await waitFor(() => expect(setArchived).toHaveBeenCalledWith('sys-1', true, 4))
  })

  it('已归档系统：展示保留说明并提供恢复', async () => {
    const user = userEvent.setup()
    render(
      <ArchiveSection system={makeSystem({ archivedAt: '2026-10-22T10:00:00Z' })} />,
      { wrapper: renderWrapper() },
    )
    expect(screen.getByText('系统已归档')).toBeInTheDocument()
    expect(screen.getByText(/历史修订、发布版本与运行证据全部保留/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /恢复这套系统/ }))
    await waitFor(() => expect(setArchived).toHaveBeenCalledWith('sys-1', false, 4))
  })
})
