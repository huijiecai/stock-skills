/**
 * 画布「验证」模式的数据与判定。
 *
 * 理念来自 LIBLIB：整链一键重跑、结果即资产。移植到交易系统后，验证 = 用同一条
 * 阶段运行冻结的输入，让两个策略快照各跑一遍，并把差异留在节点上——不另开第二个
 * 执行实体，也不让用户自己保证"两次输入一样"（输入相同由构造保证）。
 *
 * 演示口径：A = 当前草稿 r8（量比 ≥ 2.5），B = 发布版 v3（量比 ≥ 2.2）。
 * 只有短线策略节点（STG）会因阈值不同产生分歧；盘前/数据节点是两侧共同输入。
 */

export type VerifyDelta = 'pending' | 'same' | 'better' | 'worse' | 'different' | 'skipped'

export type VerifySide = {
  headline: string
  detail: string
  evidence: string[]
}

export type VerifyDay = {
  date: string
  delta: VerifyDelta
  note: string
  a: VerifySide
  b: VerifySide
}

export type VerifyVerdict = {
  winner: 'a' | 'b' | 'unclear'
  title: string
  summary: string
  aWins: number
  bWins: number
  same: number
  different: number
  signalsA: number
  signalsB: number
  falseA: number
  falseB: number
  costA: string
  costB: string
}

export type VerifyState = {
  dates: string[]
  cells: Record<string, Record<string, VerifyDelta>>
  running: boolean
  progress: string
  verdict?: VerifyVerdict
  sealed?: string
  caseIds: string[]
}

export type RangeKey = '3d' | '5d'

export const REVISION_A = { id: 'r8', label: '草稿 r8', rule: '量比 ≥ 2.5', tone: 'draft' } as const
export const REVISION_B = { id: 'v3', label: '发布版 v3', rule: '量比 ≥ 2.2', tone: 'release' } as const

/** 近 5 个交易日（今天=11-12 周四，避开周末） */
export const ALL_DATES = ['11-06', '11-09', '11-10', '11-11', '11-12']

export const RANGES: Record<RangeKey, { label: string; dates: string[] }> = {
  '3d': { label: '近3日', dates: ['11-10', '11-11', '11-12'] },
  '5d': { label: '近5日', dates: ALL_DATES },
}

const COST: Record<RangeKey, { a: string; b: string }> = {
  '3d': { a: '¥0.26', b: '¥0.29' },
  '5d': { a: '¥0.42', b: '¥0.47' },
}

const READ_EVIDENCE = ['@盘前分析 · 文档', '@盘中数据 · 12 行', '@持仓 · 快照']

/** 短线策略：唯一会因修订不同而产生分歧的节点 */
const STG_DAYS: Record<string, Omit<VerifyDay, 'date'>> = {
  '11-06': {
    delta: 'same',
    note: '同标的、同方向、同价位区间；两侧结论一致',
    a: { headline: 'BUY 平安地产 2000股 @12.31', detail: '地产首板 + 板块 #1；量比 2.6 ≥ 2.5', evidence: READ_EVIDENCE },
    b: { headline: 'BUY 平安地产 2000股 @12.31', detail: '地产首板 + 板块 #1；量比 2.6 ≥ 2.2', evidence: READ_EVIDENCE },
  },
  '11-09': {
    delta: 'better',
    note: 'B 的万科A 次日 -1.8%；A 因量比 2.3 未达 2.5 而不触发',
    a: { headline: '0 条建议', detail: '量比 2.3 < 2.5，按规则不追', evidence: ['@板块排名 · 地产 #1', '@持仓 · 无重复'] },
    b: { headline: 'BUY 万科A 3000股 @9.42', detail: '量比 2.3 ≥ 2.2 触发；案例回放次日 -1.8%', evidence: ['@板块排名 · 地产 #1', '@持仓 · 无重复'] },
  },
  '11-10': {
    delta: 'better',
    note: 'B 的金地集团次日 -2.4%；A 因量比 2.4 未达 2.5 而不触发',
    a: { headline: '0 条建议', detail: '量比 2.4 < 2.5，按规则不追', evidence: ['@板块排名 · 地产 #2', '@持仓 · 无重复'] },
    b: { headline: 'BUY 金地集团 1500股 @8.10', detail: '量比 2.4 ≥ 2.2 触发；案例回放次日 -2.4%', evidence: ['@板块排名 · 地产 #2', '@持仓 · 无重复'] },
  },
  '11-11': {
    delta: 'same',
    note: '两侧都判断为观望；地产链高位分歧，无首板',
    a: { headline: '0 条建议 · 观望', detail: '无首板，最高连板 2；两只候选量比均 < 2', evidence: READ_EVIDENCE },
    b: { headline: '0 条建议 · 观望', detail: '无首板，最高连板 2；两只候选量比均 < 2', evidence: READ_EVIDENCE },
  },
  '11-12': {
    delta: 'different',
    note: '同标的、同方向；A 的仓位一档更小（2.5 阈值下置信度更高）',
    a: { headline: 'BUY 平安地产 1500股 @12.34', detail: '量比 2.9 ≥ 2.5；仓位按置信度一档', evidence: READ_EVIDENCE },
    b: { headline: 'BUY 平安地产 2000股 @12.34', detail: '量比 2.9 ≥ 2.2；标准仓位', evidence: READ_EVIDENCE },
  },
}

/** 全部节点在某交易日的 A/B 结果；同输入节点恒为 same */
export function dayOutcome(nodeId: string, kind: string, date: string): VerifyDay {
  if (kind === 'human') {
    return {
      date,
      delta: 'skipped',
      note: '对比不代替你拍板：人工确认留待发布后的真实运行',
      a: { headline: '未参与对比', detail: '人工节点在验证中不模拟你的决定', evidence: [] },
      b: { headline: '未参与对比', detail: '人工节点在验证中不模拟你的决定', evidence: [] },
    }
  }
  if (nodeId === 'strat') {
    const day = STG_DAYS[date] ?? STG_DAYS['11-12']
    return { date, ...day }
  }
  const side: VerifySide = nodeId === 'pre'
    ? { headline: `盘前文档（as_of=${date}）· 地产★★★`, detail: '两侧读取同一份冻结文档，输入相同由构造保证', evidence: ['@隔夜新闻'] }
    : nodeId === 'mkt'
      ? { headline: `板块数据表（as_of=${date}）· 12 行`, detail: '两侧读取同一份行情切片，输入相同由构造保证', evidence: ['@板块排名', '@上证指数'] }
      : { headline: `产物（as_of=${date}）`, detail: '两侧输入相同', evidence: [] }
  return { date, delta: 'same', note: '共同输入：两侧产物完全一致', a: side, b: side }
}

export function computeVerdict(range: RangeKey): VerifyVerdict {
  const days = RANGES[range].dates.map(date => ({ date, ...STG_DAYS[date] }))
  const aWins = days.filter(day => day.delta === 'better').length
  const bWins = days.filter(day => day.delta === 'worse').length
  const same = days.filter(day => day.delta === 'same').length
  const different = days.filter(day => day.delta === 'different').length
  const signalsA = days.filter(day => day.a.headline.includes('BUY')).length
  const signalsB = days.filter(day => day.b.headline.includes('BUY')).length
  const falseB = days.filter(day => day.delta === 'better').length
  const falseA = days.filter(day => day.delta === 'worse').length
  const winner: VerifyVerdict['winner'] = aWins > bWins ? 'a' : bWins > aWins ? 'b' : 'unclear'
  const cost = COST[range]
  return {
    winner,
    title: winner === 'a' ? '草稿更好' : winner === 'b' ? '发布版更好' : '差异不明显',
    summary: winner === 'a'
      ? `假信号 ${falseB} → ${falseA}；建议 ${signalsB} → ${signalsA}，少掉的 ${signalsB - signalsA} 条次日均回落；${same} 天完全一致、${different} 天方向同但仓位不同。`
      : winner === 'b'
        ? `草稿在 ${bWins} 天出现更差判断；建议先保持发布版。`
        : '两个快照在这次样本里没有可区分的差异，增加样本或换案例再判。',
    aWins, bWins, same, different, signalsA, signalsB, falseA, falseB,
    costA: cost.a, costB: cost.b,
  }
}

export const DELTA_TEXT: Record<VerifyDelta, string> = {
  pending: '待验证',
  same: '一致',
  better: '草稿更优',
  worse: '发布版更优',
  different: '结论不同',
  skipped: '未参与',
}
