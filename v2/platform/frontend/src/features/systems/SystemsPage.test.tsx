import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SystemSummary } from '../../api/types'
import { renderWrapper } from '../../test/utils'
import { SystemsPage } from './SystemsPage'

const list = vi.fn()
const create = vi.fn()
vi.mock('../../api/endpoints', () => ({
  systemsApi: {
    list: (...args: unknown[]) => list(...args),
    create: (...args: unknown[]) => create(...args),
  },
}))

const systems: SystemSummary[] = [
  { id: 's1', name: '首板接力', code: 'FBBL', iconKey: 'trend', description: '盘前定方向',
    revisionNo: 4, latestReleaseVersion: null, stageCount: 3, unpublishedChanges: 1,
    lastActivityAt: null, archivedAt: null, lockRevision: 0 },
  { id: 's2', name: '突破跟随', code: 'BREAK', iconKey: 'event', description: '收盘选股',
    revisionNo: 2, latestReleaseVersion: 1, stageCount: 2, unpublishedChanges: 0,
    lastActivityAt: null, archivedAt: null, lockRevision: 0 },
]

beforeEach(() => {
  list.mockReset().mockResolvedValue(systems)
  create.mockReset().mockResolvedValue({ ...systems[0], id: 's3', name: '新系统', code: 'NEW' })
})

describe('SystemsPage', () => {
  it('展示系统卡片并进入系统', async () => {
    render(<MemoryRouter><SystemsPage /></MemoryRouter>, { wrapper: renderWrapper() })
    expect(await screen.findByText('首板接力')).toBeInTheDocument()
    expect(screen.getByText('突破跟随')).toBeInTheDocument()
    expect(screen.getByText('v4')).toBeInTheDocument()
  })

  it('新建系统提交名称/说明，短码由后端生成', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><SystemsPage /></MemoryRouter>, { wrapper: renderWrapper() })
    await screen.findByText('首板接力')
    await user.click(screen.getByRole('button', { name: /新建系统/ }))
    await user.type(screen.getByPlaceholderText('例如：首板接力'), '新系统')
    await user.type(screen.getByPlaceholderText(/这套系统靠什么判断赚钱/), '测试')
    await user.click(screen.getByRole('button', { name: '创建系统' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({
      name: '新系统', code: '', description: '测试',
    }))
  })
})
