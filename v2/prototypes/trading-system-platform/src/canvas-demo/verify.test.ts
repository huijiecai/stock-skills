import { describe, expect, it } from 'vitest'
import { RANGES, computeVerdict, dayOutcome } from './verify'

describe('验证判定', () => {
  it('近5日：草稿两次规避假信号，判定草稿更好', () => {
    const verdict = computeVerdict('5d')
    expect(verdict.winner).toBe('a')
    expect(verdict.aWins).toBe(2)
    expect(verdict.bWins).toBe(0)
    expect(verdict.falseB).toBe(2)
    expect(verdict.falseA).toBe(0)
    expect(verdict.signalsA).toBe(2)
    expect(verdict.signalsB).toBe(4)
    expect(verdict.summary).toContain('假信号 2 → 0')
  })

  it('近3日范围只统计最后 3 个交易日', () => {
    const verdict = computeVerdict('3d')
    expect(RANGES['3d'].dates).toEqual(['11-10', '11-11', '11-12'])
    expect(verdict.aWins).toBe(1)
    expect(verdict.same).toBe(1)
    expect(verdict.different).toBe(1)
  })

  it('人工节点不参与对比，避免伪造人的拍板', () => {
    const day = dayOutcome('rvw', 'human', '11-09')
    expect(day.delta).toBe('skipped')
    expect(day.a.headline).toBe('未参与对比')
  })

  it('共同输入节点两侧结果一致', () => {
    const day = dayOutcome('pre', 'doc', '11-09')
    expect(day.delta).toBe('same')
    expect(day.a).toEqual(day.b)
  })
})
