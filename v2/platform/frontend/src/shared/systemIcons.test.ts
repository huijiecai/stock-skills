import { describe, expect, it } from 'vitest'
import { directoryStatus } from './systemIcons'

describe('directoryStatus（目录状态派生）', () => {
  it('已归档优先于其他状态', () => {
    expect(directoryStatus({ latestReleaseVersion: 3, unpublishedChanges: 0, archivedAt: '2026-10-22T00:00:00Z' })).toBe('已归档')
    expect(directoryStatus({ latestReleaseVersion: null, unpublishedChanges: 2, archivedAt: 'x' })).toBe('已归档')
  })

  it('未发布但有修改 → 有修改', () => {
    expect(directoryStatus({ latestReleaseVersion: null, unpublishedChanges: 2, archivedAt: null })).toBe('有修改')
  })

  it('已发布且无修改 → 已发布', () => {
    expect(directoryStatus({ latestReleaseVersion: 3, unpublishedChanges: 0, archivedAt: null })).toBe('已发布')
  })

  it('从未发布也无修改 → 仅草稿', () => {
    expect(directoryStatus({ latestReleaseVersion: null, unpublishedChanges: 0 })).toBe('仅草稿')
  })
})
