import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap,
  addEdge, useEdgesState, useNodesState, useReactFlow, useUpdateNodeInternals, Handle, Position, MarkerType,
  type Edge, type Node, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './canvas.css'
import { VerifyDrawer, VerifyDayModal, PublishModal } from './VerifyPanel'
import { RunWorkspace } from './RunWorkspace'
import { DELTA_TEXT, RANGES, computeVerdict, dayOutcome, type RangeKey, type VerifyDelta, type VerifyState } from './verify'

/**
 * 画布 Demo v13 —— 开发 + 验证共用一张图（LIBLIB 理念移植）：
 * - 节点类型 = 产出保证（📄文档 / 📊数据表 / 📋建议单 / 👤人工），数据=AI 指令里的 @平台工具，
 *   工具自动锚定 trading_date；上游产物可被 @ 引用。
 * - 开发模式：改指令 / 定契约 / 整图运行某个交易日。
 * - 验证模式：同一冻结案例跑 A（草稿 r8）与 B（发布版 v3），逐日判定写回节点上的
 *   日期条；差异表从底部抽屉展开，点行看两侧当天产物与证据引用，结论可直接带进发布。
 * - 人工节点不参与对比（不代用户拍板）；验证只读，不写草稿、不写账户。
 */

type Kind = 'doc' | 'table' | 'proposal' | 'human'
type RunState = 'idle' | 'running' | 'ok' | 'failed' | 'waiting'
type AimMode = 'confirm' | 'full' | 'auto'

/* 节点类型 = 产出物类型（LIBLIB 移植：类型即输出保证）。前三种 AI 执行。 */
const KINDS: Record<Kind, { zh: string; icon: string; color: string; out: string }> = {
  doc: { zh: '文档', icon: '📄', color: '#2457d6', out: '分析/复盘文档（给脑子看）' },
  table: { zh: '数据表', icon: '📊', color: '#0e8f86', out: '结构化数据（给程序算）' },
  proposal: { zh: '建议单', icon: '📋', color: '#6d3fc0', out: '可执行建议（给手执行，唯一能进账本）' },
  human: { zh: '人工', icon: '👤', color: '#c2701d', out: '人的决定（拍板）' },
}

const RUN_LIGHT: Record<RunState, { color: string; label: string }> = {
  idle: { color: '#c7cdd5', label: '从未运行' },
  running: { color: '#e29a2b', label: '运行中…' },
  ok: { color: '#12805c', label: '上次成功' },
  failed: { color: '#c43d35', label: '上次失败' },
  waiting: { color: '#c2701d', label: '等你确认' },
}

const MODE_DESC: Record<AimMode, string> = {
  confirm: '🛡 每次变更先生成提案，你确认后才写入草稿',
  full: '⚡ 变更直接写入草稿（修订可回滚，右侧有变更记录）',
  auto: '🚀 AI 可自行修改草稿并发起回测，动作序列可审计',
}

/* 平台工具库：AI 指令里 @ 引用；数据自动锚定本运行的交易日 */
const TOOLS: { name: string; desc: string }[] = [
  { name: '隔夜新闻', desc: '隔夜财经新闻（默认=本运行交易日，可指定某日）' },
  { name: '上证指数', desc: '指数快照（默认=交易日，可指定日/范围）' },
  { name: '板块排名', desc: '板块涨幅与资金排名（默认=交易日，可范围如 近5日）' },
  { name: '个股行情', desc: '行情快照（支持指定某日或近N日——范围相对锚点，不泄漏未来）' },
  { name: '持仓', desc: '当前账户持仓（运行时快照）' },
  { name: '交易日历', desc: '交易日/节假日/交易时段判断' },
]

type NodeResult =
  | { kind: 'table'; title: string; cols: string[]; rows: string[][]; count: number }
  | { kind: 'doc'; title: string; items: { head: string; body: string }[] }
  | { kind: 'form'; summary: string }

type CanvasNodeData = {
  kind: Kind
  code: string
  name: string
  subtitle: string
  instruction?: string
  tools?: string[]
  schemaDecl?: string   // 数据表=列声明；建议单=条目字段声明（类型即保证的一部分）
  window?: string        // 执行窗口：定时/轮转/间隔只在窗口内触发
  runState: RunState
  lastRun?: string
  lastOutput?: string
  result?: NodeResult
  pending?: boolean
  trigger?: string
}
type CanvasNode = Node<CanvasNodeData, 'stage'>

type NodeApi = {
  update: (id: string, patch: Partial<CanvasNodeData>) => void
  remove: (id: string) => void
  runOne: (id: string) => void
  completeReview: (id: string, summary: string) => void
  addNode: (kind: Kind, at?: { x: number; y: number }, seed?: Partial<CanvasNodeData>) => string
  connect: (from: string, to: string) => void
  say: (role: 'ai' | 'sys', text: string) => void
  upstreamOf: (id: string) => { id: string; name: string }[]
  tradingDate: string
}
const NodeApiContext = createContext<NodeApi>(null as never)

/** 验证进度下发给节点卡片：每格=一个交易日的 A/B 判定 */
type VerifyView = { dates: string[]; cells: Record<string, Record<string, VerifyDelta>>; running: boolean; readOnly: boolean }
const VerifyContext = createContext<VerifyView>({ dates: [], cells: {}, running: false, readOnly: false })

/* 示例图 = 用户的短线例子：盘前文档 + 盘中数据表 → 汇入策略建议单 → 人工复核 */
const initialNodes: CanvasNode[] = [
  {
    id: 'pre', type: 'stage', position: { x: 30, y: 60 }, data: {
      kind: 'doc', code: 'PRE', name: '盘前分析',
      subtitle: '产出：盘前文档（每天一次）',
      instruction: '搜索 @隔夜新闻，分析今天哪些板块可能有预期、持续性如何，输出盘前分析文档（板块+理由+强度）。',
      tools: ['隔夜新闻'],
      result: { kind: 'doc', title: '盘前分析文档（as_of=11-12）', items: [
          { head: '地产链 ★★★（看多）', body: '隔夜政策加码保障房；建材成交连续 3 日回暖，主线延续性强。' },
          { head: '消费 ★（回避）', body: '隔夜数据不及预期，北向流出，短期无催化。' },
        ] },
      runState: 'ok', lastRun: '11-12 08:35 · 文档', trigger: '定时 08:35', window: '任意（定时点生效）',
    },
  },
  {
    id: 'mkt', type: 'stage', position: { x: 30, y: 300 }, data: {
      kind: 'table', code: 'MKT', name: '盘中数据',
      subtitle: '产出：板块/指数数据表',
      schemaDecl: '板块, 涨幅, 主力净流入, 领涨股',
      instruction: '整理 @板块排名 与 @上证指数，按列声明填出当日数据表，按涨幅排序。',
      tools: ['板块排名', '上证指数'],
      result: { kind: 'table', title: '板块数据表（as_of=11-12 第4轮）', cols: ['板块', '涨幅', '主力净流入(亿)', '领涨股'], rows: [
          ['房地产', '+3.2%', '18.4', '平安地产'], ['建筑材料', '+2.1%', '9.8', '天山股份'], ['银行', '+0.6%', '4.1', '招商银行'],
        ], count: 12 },
      runState: 'ok', lastRun: '11-12 10:01 · 12 行（第4轮）', trigger: '盘中连续轮转（跑完即下一轮）', window: '全天 09:15–15:00',
    },
  },
  {
    id: 'strat', type: 'stage', position: { x: 430, y: 170 }, data: {
      kind: 'proposal', code: 'STG', name: '短线策略',
      subtitle: '产出：建议单（盘中一轮轮）',
      schemaDecl: '标的, 方向, 数量, 价格, 理由',
      instruction: '结合 @盘前分析 的文档和 @盘中数据 的表，按首板接力策略找今日买点，按字段声明输出建议单；用 @持仓 检查重复。',
      tools: ['持仓'],
      result: { kind: 'doc', title: '建议单（as_of=11-12 第3轮）', items: [
          { head: 'BUY 平安地产 2000股 @12.34', body: '地产首板 + 板块排名 #1 + 盘前 ★★★；@持仓 无重复。' },
          { head: '观望 万科A', body: '量比 1.9 未达阈值；若午后翻红可重估。' },
        ] },
      runState: 'ok', lastRun: '11-12 10:02 · 2 条建议（第3轮）', trigger: '汇合：上游有新完成', window: '仅早盘 09:15–11:30',
    },
  },
  {
    id: 'rvw', type: 'stage', position: { x: 830, y: 170 }, data: {
      kind: 'human', code: 'RVW', name: '复核',
      subtitle: '产出：人的决定（确认/否决）',
      instruction: '', runState: 'idle', trigger: '汇合：上游完成后等你',
    },
  },
]

const initialEdges: Edge[] = [
  { id: 'e1', source: 'pre', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e2', source: 'mkt', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e3', source: 'strat', target: 'rvw', markerEnd: { type: MarkerType.ArrowClosed } },
]

/* ───────── 演示数据 ───────── */
type MockRun = { date: string; status: string; dur: string; out: string }
type MockVer = { rev: string; when: string; note: string; cur?: boolean }
const RUNS_MOCK: Record<string, MockRun[]> = {
  pre: [
    { date: '11-12 08:35', status: '成功', dur: '36s', out: '盘前文档：地产★★★' },
    { date: '11-11 08:35', status: '成功', dur: '41s', out: '盘前文档：科技分化' },
  ],
  mkt: [
    { date: '11-12 10:01', status: '成功', dur: '9s', out: '12 行 · 地产#1' },
    { date: '11-12 09:31', status: '成功', dur: '8s', out: '10 行 · 地产#2' },
  ],
  strat: [
    { date: '11-12 10:02', status: '成功', dur: '48s', out: '2 条建议（第3轮）' },
    { date: '11-12 09:41', status: '成功', dur: '45s', out: '1 条建议（第2轮）' },
    { date: '11-12 09:31', status: '成功', dur: '44s', out: '0 条（第1轮观望）' },
  ],
  rvw: [],
}
const VERS_MOCK: Record<string, MockVer[]> = {
  strat: [
    { rev: 'r8 · 当前草稿', when: '11-11 21:40', note: '指令补"用 @持仓 检查重复持仓"', cur: true },
    { rev: 'r5', when: '11-09 22:10', note: '加 @板块排名 工具引用' },
    { rev: 'r3', when: '11-03 19:05', note: '初始版本' },
  ],
  pre: [
    { rev: 'r7 · 当前草稿', when: '11-10 09:00', note: '文档格式改为 板块+理由+强度', cur: true },
    { rev: 'r2', when: '11-03 19:05', note: '初始版本' },
  ],
}

/* ───────── 节点卡片 ───────── */
function StageNode({ id, data, selected }: { id: string; data: CanvasNodeData; selected?: boolean }) {
  const api = useContext(NodeApiContext)
  const verify = useContext(VerifyContext)
  const updateNodeInternals = useUpdateNodeInternals()
  const firstMeasure = useRef(true)
  const k = KINDS[data.kind]
  const light = RUN_LIGHT[data.runState]
  const verifyCells = verify.dates.map(date => verify.cells[id]?.[date] ?? 'pending')
  const better = verifyCells.filter(cell => cell === 'better').length
  const worse = verifyCells.filter(cell => cell === 'worse').length
  const pending = verifyCells.filter(cell => cell === 'pending').length

  /* 验证条是运行时才出现的额外高度：显式让 ReactFlow 重新量一次节点，否则 fitView 会用旧高度 */
  useEffect(() => {
    if (firstMeasure.current) {
      firstMeasure.current = false
      return
    }
    updateNodeInternals(id)
  }, [id, verify.dates.length, updateNodeInternals])

  return (
    <div style={{
      minWidth: 220, maxWidth: 300, borderRadius: 10, background: '#fff',
      borderTopWidth: 4, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
      borderStyle: 'solid',
      borderTopColor: k.color,
      borderRightColor: selected ? k.color : '#dce3ee',
      borderBottomColor: selected ? k.color : '#dce3ee',
      borderLeftColor: selected ? k.color : '#dce3ee',
      boxShadow: selected ? `0 8px 22px ${k.color}26` : '0 4px 14px rgba(22,32,43,.07)',
      fontFamily: 'inherit', cursor: 'grab',
    }}>
      <Handle type="target" position={Position.Left} style={{ background: k.color }} />
      <div style={{ padding: '9px 12px 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
          <span style={{ padding: '1px 7px', borderRadius: 5, color: '#fff', background: k.color, fontWeight: 800 }}>
            {k.icon} {k.zh}
          </span>
          <span className="cv-mono" style={{ color: '#8293a8' }}>{data.code}</span>
          <span style={{ flex: 1 }} />
          {data.pending && (
            <span style={{ padding: '1px 7px', borderRadius: 5, fontSize: 10, fontWeight: 800, color: '#c2701d', background: '#fff4e3' }}>待确认 ✦</span>
          )}
          <span title={light.label} style={{ width: 9, height: 9, borderRadius: '50%', background: light.color, boxShadow: data.runState === 'running' ? `0 0 0 4px ${light.color}33` : undefined }} />
        </div>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginTop: 5 }}>
          {data.name}
          {!verify.readOnly && (
            <span style={{ float: 'right', display: 'flex', gap: 4 }}>
              <button className="cv-icon-btn" title="删除节点" onClick={() => api.remove(id)}>🗑</button>
            </span>
          )}
        </div>
        <div style={{ fontSize: 11, color: '#8293a8', marginTop: 2 }}>{data.subtitle}</div>
        {data.kind !== 'human' && (
          <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {(data.tools ?? []).slice(0, 3).map(t => (
              <span key={t} style={{ fontSize: 10, padding: '1px 7px', borderRadius: 5, background: '#eef1f5', color: '#566374' }}>@{t}</span>
            ))}
          </div>
        )}
        <div style={{ fontSize: 10, color: '#8293a8', marginTop: 4 }}>⏰ {data.trigger ?? '手动'}{data.window && data.window !== '任意（定时点生效）' ? ` · ${data.window.replace('全天 ', '')}` : ''}</div>
        {verify.dates.length > 0 && (
          <div className="cv-node-verify" title="每个格子是一个交易日的 A/B 判定，点开节点看逐日差异">
            <div className="cv-node-days">
              {verify.dates.map((date, index) => (
                <span key={date} className={`cv-day cv-day-${verifyCells[index]}`} title={`${date} · ${DELTA_TEXT[verifyCells[index]]}`}>
                  {date.slice(3)}
                </span>
              ))}
            </div>
            <div className="cv-node-verify-foot">
              {data.kind === 'human'
                ? '人工节点 · 对比中不代你拍板'
                : verify.running
                  ? `A/B 验证中 · 还有 ${pending} 天`
                  : pending === verify.dates.length
                    ? `待验证 · 共 ${verify.dates.length} 个交易日`
                    : better + worse > 0
                      ? `A/B 逐日：草稿更优 ${better} 天${worse ? ` · 更差 ${worse} 天` : ''}`
                      : 'A/B 逐日：结论一致'}
            </div>
          </div>
        )}
        {data.lastRun && <div style={{ fontSize: 10.5, color: '#566374', marginTop: 2 }}>上次：{data.lastRun}</div>}
        <div style={{ fontSize: 10, color: '#b7c2d2', marginTop: 6 }}>单击 → 管理（指令 · 执行记录 · 历史）</div>
      </div>
      <Handle type="source" position={Position.Right} style={{ background: k.color }} />
    </div>
  )
}

/* ───────── 产物富展示 ───────── */
function ResultView({ r }: { r: NodeResult }) {
  if (r.kind === 'table') {
    return (
      <div className="cv-result">
        <b style={{ fontSize: 12 }}>{r.title} <span style={{ color: '#8293a8', fontWeight: 400 }}>共 {r.count} 行</span></b>
        <table className="cv-table">
          <tr>{r.cols.map(h => <th key={h}>{h}</th>)}</tr>
          {r.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className={j === 0 ? 'cv-mono' : ''}>{cell}</td>)}</tr>)}
        </table>
      </div>
    )
  }
  if (r.kind === 'doc') {
    return (
      <div className="cv-result">
        <b style={{ fontSize: 12 }}>{r.title}</b>
        {r.items.map((it, i) => (
          <div key={i} className="cv-doc-item"><b>{it.head}</b><div>{it.body}</div></div>
        ))}
      </div>
    )
  }
  return (
    <div className="cv-result"><b style={{ fontSize: 12 }}>复核结论（已封存）</b><div className="cv-doc-item"><div>{r.summary}</div></div></div>
  )
}

/* ───────── 节点管理工作台 ───────── */
function NodeWorkspace({ node, api, mode, onClose }: { node: CanvasNode; api: NodeApi; mode: 'dev' | 'verify'; onClose: () => void }) {
  const d = node.data
  const k = KINDS[d.kind]
  const runs = RUNS_MOCK[node.id] ?? []
  const vers = VERS_MOCK[node.id] ?? [{ rev: 'r1 · 当前草稿', when: '刚刚', note: '初始创建', cur: true }]
  const waiting = d.kind === 'human' && d.runState === 'waiting'
  const upstream = api.upstreamOf(node.id)
  const [picks, setPicks] = useState<Record<string, 'ok' | 'no'>>({ 'BUY 平安地产 2000股@12.34': 'ok', '观望 万科A': 'ok' })
  const [reason, setReason] = useState('')
  const [section, setSection] = useState<'none' | 'sched' | 'runs' | 'history'>('none')

  const mention = (name: string) => api.update(node.id, { instruction: `${(d.instruction ?? '').trimEnd()} @${name}`.trim() })
  const isAI = d.kind === 'doc' || d.kind === 'table' || d.kind === 'proposal'

  return (
    <div className="cv-workspace">
      {/* 头部：类型+名称+关闭 */}
      <div className="cv-ws-head" style={{ borderTopColor: k.color }}>
        <span style={{ padding: '3px 10px', borderRadius: 6, color: '#fff', background: k.color, fontWeight: 800, fontSize: 12 }}>{k.icon} {k.zh}</span>
        <b style={{ fontSize: 16 }}>{d.name}</b>
        <span className="cv-mono" style={{ color: '#8293a8', fontSize: 11 }}>{d.code}</span>
        <span style={{ flex: 1 }} />
        {isAI && mode === 'dev' && <button className="cv-tool" onClick={() => api.runOne(node.id)}>✨ 生成</button>}
        {d.kind === 'human' && mode === 'dev' && <button className="cv-tool" onClick={() => api.runOne(node.id)}>▶ 送审</button>}
        {mode === 'verify' && <span className="cv-ws-mode">🔍 验证模式 · 只读回放</span>}
        <button className="cv-ws-close" onClick={onClose}>✕</button>
      </div>

      {/* 等你处理（人工阻塞时） */}
      {waiting && (
        <div className="cv-review">
          <b>⏸ 等你处理</b>
          {Object.keys(picks).map(s => (
            <div key={s} className="cv-review-row">
              <span>{s}</span><span style={{ flex: 1 }} />
              <button className="cv-pick" data-on={picks[s] === 'ok'} onClick={() => setPicks(p => ({ ...p, [s]: 'ok' }))}>✅</button>
              <button className="cv-pick" data-on={picks[s] === 'no'} onClick={() => setPicks(p => ({ ...p, [s]: 'no' }))}>❌</button>
            </div>
          ))}
          <input className="cv-review-reason" placeholder="理由…" value={reason} onChange={e => setReason(e.target.value)} />
          <button className="cv-tool cv-run" onClick={() => {
            const okN = Object.values(picks).filter(v => v === 'ok').length
            api.completeReview(node.id, `确认 ${okN} / 否决 ${Object.values(picks).length - okN}${reason ? ' · ' + reason : ''}`)
          }}>提交 → 继续</button>
        </div>
      )}

      {/* 单页流式，无tab，按重要性排列 */}
      <div className="cv-ws-flow">

        {/* ① 最新产物（Result-first） */}
        {d.result && <ResultView r={d.result} />}
        {!d.result && !waiting && <div className="cv-empty" style={{ margin: 0 }}>还没有产物——点右上「生成」或等计划触发</div>}

        {/* ② 指令（主角，最大面积） */}
        {isAI && (
          <>
            {mode === 'verify' && node.id === 'strat' && (
              <div className="cv-ab-compare">
                <div><b>A</b><span>草稿 r8</span><em>量比 ≥ 2.5</em></div>
                <span className="cv-ab-vs">vs</span>
                <div><b>B</b><span>发布版 v3</span><em>量比 ≥ 2.2</em></div>
                <small>两个快照用同一份冻结输入；验证只读，不改草稿。</small>
              </div>
            )}
            <textarea
              className="cv-instr"
              rows={4}
              readOnly={mode === 'verify'}
              placeholder={d.kind === 'table' ? '怎么填这张表…（用 @工具 拉数据，@上游 引用产物）' : d.kind === 'proposal' ? '怎么判断…（结合 @上游 产物，用 @工具 查数据）' : '想分析什么…（用 @工具 搜新闻查行情）'}
              value={d.instruction ?? ''}
              onChange={e => api.update(node.id, { instruction: e.target.value })}
            />
            {d.kind === 'table' && (
              <input className="cv-schema" placeholder="列声明：板块, 涨幅, 净流入" value={d.schemaDecl ?? ''} onChange={e => api.update(node.id, { schemaDecl: e.target.value })} />
            )}
            {d.kind === 'proposal' && (
              <input className="cv-schema" placeholder="字段声明：标的, 方向, 数量, 价格, 理由" value={d.schemaDecl ?? ''} onChange={e => api.update(node.id, { schemaDecl: e.target.value })} />
            )}

            {/* ③ 引用与工具（紧凑行式） */}
            <div className="cv-refs-row">
              {upstream.map(u => <span key={u.id} className="cv-ref" onClick={() => mention(u.name)}>🔗{u.name}</span>)}
              {TOOLS.map(t => {
                const on = (d.tools ?? []).includes(t.name)
                return (
                  <span key={t.name} className="cv-ref" data-on={on} title={t.desc}
                    onClick={() => {
                      api.update(node.id, { tools: on ? (d.tools ?? []).filter(x => x !== t.name) : [...(d.tools ?? []), t.name] })
                      if (!on) mention(t.name)
                    }}>@{t.name}{on ? '✓' : ''}</span>
                )
              })}
              <span className="cv-ref" style={{ opacity: .5 }}>@自定义…</span>
            </div>
          </>
        )}

        {/* 人工节点的表单设计 */}
        {d.kind === 'human' && (
          <div className="cv-form-design">
            <div className="cv-form-row">对每条上游建议：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>确认 / 否决</span></div>
            <div className="cv-form-row">理由：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>文本</span></div>
            <button className="cv-mini-btn">＋ 添加问题</button>
          </div>
        )}

        {/* ④ 可折叠区：调度 / 执行记录 / 版本 */}
        <div className="cv-fold-bar" onClick={() => setSection(s => s === 'sched' ? 'none' : 'sched')}>
          <span>⏰ {d.trigger ?? '手动'}{d.window && d.window !== '任意（定时点生效）' ? ` · ${d.window}` : ''}</span>
          <span style={{ float: 'right', color: '#b7c2d2' }}>{section === 'sched' ? '▾' : '▸'} 调度</span>
        </div>
        {section === 'sched' && (
          <div className="cv-fold-body">
            <div className="cv-triggers">
              {([
                ['手动', '🖱️', '点按钮'], ['定时', '⏰', '每天固定'],
                ['轮转', '🔄', '跑完马上下一轮'], ['间隔', '⏱️', '每N分钟'],
                ['汇合', '📥', '上游有新完成'],
              ] as const).map(([val, icon, title]) => {
                const active = (d.trigger ?? '手动').startsWith(val === '轮转' ? '盘中连续' : val === '间隔' ? '定时间隔' : val)
                return (
                  <button key={val} className="cv-trigger-card" data-on={active}
                    onClick={() => api.update(node.id, {
                      trigger: { '手动': '手动', '定时': '定时 08:35', '轮转': '盘中连续轮转（跑完即下一轮）', '间隔': '定时间隔（每 5 分钟）', '汇合': '汇合：上游有新完成' }[val] ?? '手动',
                    })}>
                    <span style={{ fontSize: 16 }}>{icon}</span><b>{title}</b>
                  </button>
                )
              })}
            </div>
            <select className="cv-schema" style={{ marginTop: 8 }} value={d.window ?? '全天 09:15–15:00'} onChange={e => api.update(node.id, { window: e.target.value })}>
              <option>全天 09:15–15:00</option><option>仅早盘 09:15–11:30</option>
              <option>仅午盘 13:00–15:00</option><option>任意（定时点生效）</option>
            </select>
            {d.trigger?.startsWith('汇合') && upstream.length > 0 && (
              <div style={{ fontSize: 10.5, color: '#8293a8', marginTop: 6 }}>
                必需上游：{upstream.map(u => u.name).join('、')}（任一新完成→检查全部→触发）
              </div>
            )}
          </div>
        )}

        <div className="cv-fold-bar" onClick={() => setSection(s => s === 'runs' ? 'none' : 'runs')}>
          <span>📋 执行记录 {runs.length}</span>
          <span style={{ float: 'right', color: '#b7c2d2' }}>{section === 'runs' ? '▾' : '▸'}</span>
        </div>
        {section === 'runs' && (
          <div className="cv-fold-body">
            {runs.length === 0 ? <div style={{ fontSize: 11, color: '#9aa7b8', padding: '6px 0' }}>还没有运行</div> : (
              <table className="cv-table">
                <tr><th>交易日</th><th>状态</th><th>耗时</th><th>输出</th></tr>
                {runs.map((r, i) => (
                  <tr key={i}><td className="cv-mono">{r.date}</td><td style={{ color: '#12805c' }}>{r.status}</td><td>{r.dur}</td><td>{r.out}</td></tr>
                ))}
              </table>
            )}
          </div>
        )}

        <div className="cv-fold-bar" onClick={() => setSection(s => s === 'history' ? 'none' : 'history')}>
          <span>🕘 版本 {vers.length}</span>
          <span style={{ float: 'right', color: '#b7c2d2' }}>{section === 'history' ? '▾' : '▸'}</span>
        </div>
        {section === 'history' && (
          <div className="cv-fold-body">
            {vers.map((v, i) => (
              <div key={i} className="cv-ver" data-cur={v.cur}>
                <div className="cv-ver-dot" />
                <div>
                  <b className="cv-mono" style={{ fontSize: 11 }}>{v.rev}</b>
                  <span style={{ color: '#8293a8', fontSize: 10, marginLeft: 6 }}>{v.when}</span>
                  <div style={{ fontSize: 11, color: '#566374' }}>{v.note}</div>
                </div>
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  )
}

/* ───────── 拓扑分层 ───────── */
function topoLayers(nodes: CanvasNode[], edges: Edge[]): string[][] {
  const incoming = new Map<string, string[]>()
  nodes.forEach(n => incoming.set(n.id, []))
  edges.forEach(e => incoming.get(e.target)?.push(e.source))
  const layers: string[][] = []
  let frontier = nodes.filter(n => (incoming.get(n.id) ?? []).length === 0).map(n => n.id)
  const done = new Set<string>()
  while (frontier.length) {
    layers.push(frontier)
    frontier.forEach(id => done.add(id))
    frontier = nodes.filter(n => !done.has(n.id) && (incoming.get(n.id) ?? []).every(s => done.has(s))).map(n => n.id)
  }
  nodes.forEach(n => { if (!done.has(n.id)) layers[layers.length - 1]?.push(n.id) })
  return layers
}

type Msg = { role: 'user' | 'ai' | 'sys'; text: string; choices?: string[] }

const TYPE_ITEMS: { kind: Kind; label: string; desc: string; seed?: Partial<CanvasNodeData> }[] = [
  { kind: 'doc', label: '📄 文档节点', desc: '产出：分析/复盘文档（给脑子看，下游当上下文引用）', seed: { name: '分析文档', subtitle: '产出：文档', instruction: '', tools: [] } },
  { kind: 'table', label: '📊 数据表节点', desc: '产出：结构化数据（给程序算，声明列，可按行引用）', seed: { name: '数据表', subtitle: '产出：数据表', schemaDecl: '代码, 名称, 数值', instruction: '' } },
  { kind: 'proposal', label: '📋 建议单节点', desc: '产出：可执行建议（给手执行——唯一能确认后进账本）', seed: { name: '策略建议', subtitle: '产出：建议单', schemaDecl: '标的, 方向, 数量, 价格, 理由', instruction: '' } },
  { kind: 'human', label: '👤 人工节点', desc: '产出：人的决定（运行时拍板，阻塞整图等你）', seed: { name: '人工把关', subtitle: '产出：人的决定' } },
]

function CanvasDemoInner() {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges)
  const [running, setRunning] = useState(false)
  const [aimMode, setAimMode] = useState<AimMode>('confirm')
  const [model, setModel] = useState('GLM-4.7')
  const [input, setInput] = useState('')
  const idRef = useRef(1)
  const [wsId, setWsId] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [palettePos, setPalettePos] = useState<{ x: number; y: number } | null>(null)
  const [tradingDate, setTradingDate] = useState('今天（11-12）')
  const [mode, setMode] = useState<'dev' | 'verify'>('dev')
  const [range, setRange] = useState<RangeKey>('5d')
  const [verify, setVerify] = useState<VerifyState | null>(null)
  const [verifyExpanded, setVerifyExpanded] = useState(true)
  const [dayDate, setDayDate] = useState<string | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)
  const [published, setPublished] = useState('v3')
  const [runOpen, setRunOpen] = useState(false)
  const verifyRunningRef = useRef(false)
  const verifyRef = useRef<VerifyState | null>(null)
  const flow = useReactFlow()
  const fitCanvas = useCallback((delay = 80) => {
    window.setTimeout(() => { void flow.fitView({ padding: 0.18, duration: 260 }) }, delay)
  }, [flow])

  /* 首屏 fitView 可能早于节点测量完成（画布会放大到 maxZoom），测量后补一次 */
  useEffect(() => {
    const timer = window.setTimeout(() => { void flow.fitView({ padding: 0.18, duration: 0 }) }, 350)
    return () => window.clearTimeout(timer)
  }, [flow])
  const [chat, setChat] = useState<Msg[]>([
    { role: 'sys', text: 'AI 设计者 · 看着整张画布。零代码：说"帮我搭一个尾盘选股系统"我直接生成节点；也能 @节点 改指令、切到「验证」跑同条件对比。' },
  ])

  const say = useCallback((role: 'ai' | 'sys', text: string) => setChat(c => [...c, { role, text }]), [])

  useEffect(() => { verifyRef.current = verify }, [verify])

  const update = useCallback((id: string, patch: Partial<CanvasNodeData>) => {
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)))
    const touchesDraft = 'instruction' in patch || 'schemaDecl' in patch || 'tools' in patch
    if (!touchesDraft) return
    if (verifyRef.current?.verdict) {
      say('sys', '草稿已修改：上次同条件验证的结论失效，重新验证后才能作为发布证据。')
      verifyRef.current = null
    }
    setVerify(current => (current?.verdict ? null : current))
  }, [setNodes, say])

  const remove = useCallback((id: string) => {
    setNodes(nds => nds.filter(n => n.id !== id))
    setEdges(eds => eds.filter(e => e.source !== id && e.target !== id))
  }, [setNodes, setEdges])

  const addNode = useCallback((kind: Kind, at?: { x: number; y: number }, seed?: Partial<CanvasNodeData>) => {
    const id = `n${idRef.current++}`
    setNodes(nds => [...nds, {
      id, type: 'stage',
      position: at ?? { x: 140 + ((idRef.current * 70) % 360), y: 500 + ((idRef.current * 40) % 90) },
      data: { kind, code: 'NEW', name: '新节点', subtitle: '', runState: 'idle', trigger: '手动', ...seed } as CanvasNodeData,
    }])
    return id
  }, [setNodes])

  const connect = useCallback((from: string, to: string) => {
    setEdges(eds => addEdge({ id: `e${idRef.current++}`, source: from, target: to, markerEnd: { type: MarkerType.ArrowClosed } }, eds))
  }, [setEdges])

  const upstreamOf = useCallback((id: string) => {
    const ids = edges.filter(e => e.target === id).map(e => e.source)
    return ids.map(sid => nodes.find(n => n.id === sid)).filter(Boolean).map(n => ({ id: n!.id, name: n!.data.name }))
  }, [edges, nodes])

  /* 产物构造：节点类型即产出保证——doc 出文档、table 出表、proposal 出建议单 */
  const buildResult = useCallback((n: CanvasNode): { summary: string; result?: NodeResult } => {
    const asOf = tradingDate
    if (n.id === 'pre') return {
      summary: '盘前文档：地产★★★',
      result: { kind: 'doc', title: `盘前分析文档（as_of=${asOf}）`, items: [
        { head: '地产链 ★★★（看多）', body: '隔夜政策加码保障房；建材成交连续 3 日回暖，主线延续性强。' },
        { head: '消费 ★（回避）', body: '隔夜数据不及预期，北向流出，短期无催化。' },
        { head: '今日盯：首板晋级率', body: '若地产首板晋级率 >60%，策略节点可加一档仓位。' },
      ] },
    }
    if (n.id === 'mkt') return {
      summary: '12 行 · 地产#1',
      result: { kind: 'table', title: `板块数据表（as_of=${asOf}）`, cols: ['板块', '涨幅', '主力净流入(亿)', '领涨股'], rows: [
        ['房地产', '+3.2%', '18.4', '平安地产'], ['建筑材料', '+2.1%', '9.8', '天山股份'], ['银行', '+0.6%', '4.1', '招商银行'],
      ], count: 12 },
    }
    if (n.id === 'strat') return {
      summary: '2 条建议（本轮）',
      result: { kind: 'doc', title: `建议单（as_of=${asOf} · 第 N 轮）`, items: [
        { head: 'BUY 平安地产 2000股 @12.34', body: '地产首板 + 板块排名 #1（@盘中数据）+ 盘前 ★★★；@持仓 无重复。' },
        { head: '观望 万科A', body: '量比 1.9 未达阈值；若午后翻红可重估。' },
      ] },
    }
    if (n.data.kind === 'table') return {
      summary: '数据表 ×1',
      result: { kind: 'table', title: `${n.data.name}（as_of=${asOf}）`, cols: (n.data.schemaDecl ?? '列1, 列2, 列3').split(/[,，]/).map(s => s.trim()).slice(0, 5), rows: [['—', '—', '—', '—', '—'].slice(0, Math.min(5, (n.data.schemaDecl ?? ',').split(/[,，]/).length))], count: 3 },
    }
    if (n.data.kind === 'proposal') return {
      summary: '建议 ×1（示例）',
      result: { kind: 'doc', title: `建议单（as_of=${asOf}）`, items: [{ head: '（按字段声明生成）', body: n.data.schemaDecl ?? '标的/方向/数量/价格/理由' }] },
    }
    return { summary: '文档 ×1', result: { kind: 'doc', title: `${n.data.name}（as_of=${asOf}）`, items: [{ head: '生成内容（示例）', body: n.data.instruction?.slice(0, 60) || '按指令生成……' }] } }
  }, [tradingDate])

  const runOne = useCallback((id: string) => {
    const target = nodes.find(n => n.id === id)
    const dur = !target ? 700 : { human: 400, table: 700, doc: 1200, proposal: 1300 }[target.data.kind]
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, runState: 'running' } } : n)))
    setTimeout(() => {
      setNodes(nds => nds.map(n => {
        if (n.id !== id) return n
        if (n.data.kind === 'human') {
          setWsId(id)
          return { ...n, data: { ...n.data, runState: 'waiting', lastRun: '等待你的确认' } }
        }
        const built = buildResult(n)
        return { ...n, data: { ...n.data, runState: 'ok', lastRun: `${tradingDate} · ${built.summary}`, lastOutput: built.summary, result: built.result } }
      }))
    }, dur)
  }, [nodes, setNodes, buildResult, tradingDate])

  const goHome = useCallback(() => {
    window.location.hash = ''
    window.location.reload()
  }, [])

  const reviewWaiterRef = useRef<((s: string) => void) | null>(null)

  const runAll = useCallback(async () => {
    if (running) return
    setRunning(true)
    say('sys', `以交易日 ${tradingDate} 运行整图：工具数据锚定该日，上游引用取该日最近产物。`)
    const layers = topoLayers(nodes, edges)
    for (const layer of layers) {
      layer.forEach(id => update(id, { runState: 'running' }))
      const humanIds = layer.filter(id => nodes.find(n => n.id === id)?.data.kind === 'human')
      await new Promise(r => setTimeout(r, humanIds.length ? 400 : 800))
      for (const id of layer) {
        const n = nodes.find(x => x.id === id)
        if (!n) continue
        if (n.data.kind === 'human') {
          update(id, { runState: 'waiting', lastRun: '等待你的确认' })
          setWsId(id)
          say('sys', `「${n.data.name}」等你处理：整图已暂停，请确认/否决。`)
          await new Promise<string>(res => { reviewWaiterRef.current = res })
        } else {
          const built = buildResult(n)
          update(id, { runState: 'ok', lastRun: `${tradingDate} · ${built.summary}`, lastOutput: built.summary, result: built.result })
        }
      }
    }
    setRunning(false)
    say('sys', '整图运行完成：资源已入库（🔒 按交易日挂在各节点下）。')
  }, [nodes, edges, running, update, buildResult, say, tradingDate])

  const completeReview = useCallback((id: string, summary: string) => {
    update(id, { runState: 'ok', lastRun: `${tradingDate} · 你已处理`, lastOutput: summary, result: { kind: 'form', summary } })
    say('sys', `复核完成：${summary}`)
    if (reviewWaiterRef.current) {
      reviewWaiterRef.current(summary)
      reviewWaiterRef.current = null
    }
  }, [update, say, tradingDate])

  const markCell = useCallback((nodeId: string, date: string, delta: VerifyDelta) => {
    setVerify(v => (v ? { ...v, cells: { ...v.cells, [nodeId]: { ...(v.cells[nodeId] ?? {}), [date]: delta } } } : v))
  }, [])

  /** 验证 = 同一案例跑两个快照；结果逐日写回节点，不产生第二套执行页面 */
  const runVerify = useCallback(async (nextRange?: RangeKey) => {
    if (verifyRunningRef.current) return
    verifyRunningRef.current = true
    const key = nextRange ?? range
    const dates = RANGES[key].dates
    setRange(key)
    setMode('verify')
    setWsId(null)
    setPublishOpen(false)
    setVerify(prev => ({ dates, cells: {}, running: true, progress: '冻结输入…', caseIds: prev?.caseIds ?? [] }))
    setVerifyExpanded(true)
    fitCanvas()
    const layers = topoLayers(nodes, edges)
    for (let index = 0; index < dates.length; index += 1) {
      const date = dates[index]
      for (const layer of layers) {
        for (const id of layer) {
          const node = nodes.find(item => item.id === id)
          if (!node) continue
          setVerify(v => (v ? { ...v, progress: `第 ${index + 1}/${dates.length} 天 · ${node.data.name}` } : v))
          setNodes(nds => nds.map(item => (item.id === id ? { ...item, data: { ...item.data, runState: 'running' } } : item)))
          await new Promise(resolve => setTimeout(resolve, node.data.kind === 'human' ? 120 : 260))
          const outcome = dayOutcome(id, node.data.kind, date)
          markCell(id, date, outcome.delta)
          setNodes(nds => nds.map(item => (item.id === id
            ? { ...item, data: { ...item.data, runState: outcome.delta === 'skipped' ? 'idle' : outcome.delta === 'worse' ? 'failed' : 'ok' } }
            : item)))
        }
      }
    }
    const verdict = computeVerdict(key)
    setVerify(v => (v ? { ...v, running: false, progress: '', verdict } : v))
    setVerifyExpanded(true)
    fitCanvas(120)
    fitCanvas(520)
    const choices = published === 'v3'
      ? ['看逐日差异', '采用并发布 v4', '存为测试案例']
      : ['看逐日差异', '存为测试案例']
    setChat(c => [...c, { role: 'ai', text: `验证完成（${RANGES[key].label}）：${verdict.summary}`, choices }])
    verifyRunningRef.current = false
  }, [range, nodes, edges, markCell, setNodes, fitCanvas, published])

  const saveCase = useCallback(() => {
    if (!verify?.verdict) return
    if (verify.caseIds.length >= 3) {
      say('sys', '演示最多保留 3 个测试案例；真实实现会按系统配额管理。')
      return
    }
    const id = `TC-${String(verify.caseIds.length + 1).padStart(2, '0')}`
    setVerify({ ...verify, caseIds: [...verify.caseIds, id] })
    setDayDate(null)
    say('sys', `已存为测试案例 ${id}：${RANGES[range].label}的冻结输入随案例保存，之后验证默认带上它做回归。`)
  }, [verify, range, say])

  const publish = useCallback(() => {
    if (!verify?.verdict || published !== 'v3') return
    setPublishOpen(false)
    setPublished('v4')
    setVerify({ ...verify, sealed: 'v4' })
    say('sys', 'v4 已发布（演示）：4 个节点 / 3 条纪律冻结，本次对比证据随版本封存。')
    setChat(c => [...c, { role: 'ai', text: '发布完成。草稿与发布版现已一致；下一步可挂模拟账户，让 v4 按触发自动运行。', choices: ['去账户创建运行计划'] }])
  }, [verify, say, published])

  const switchMode = useCallback((next: 'dev' | 'verify') => {
    if (next === mode) return
    setMode(next)
    setWsId(null)
    setPaletteOpen(false)
    setPaneMenu(null)
    if (next === 'verify') {
      if (!verify) {
        setVerify({ dates: RANGES[range].dates, cells: {}, running: false, progress: '', caseIds: [] })
        setVerifyExpanded(false)
      }
      fitCanvas()
      say('sys', '验证模式：选范围 → 开始验证；A/B 逐日差异会留在节点上，结论可直接带进发布。')
    } else {
      fitCanvas()
    }
  }, [mode, verify, say, fitCanvas, range])

  const autoLayout = useCallback(() => {
    const layers = topoLayers(nodes, edges)
    const byId = new Map(nodes.map(n => [n.id, n]))
    const next = new Map(nodes.map(n => [n.id, n]))
    layers.forEach((layer, depth) => layer.forEach((id, idx) => {
      const n = byId.get(id)
      if (n) next.set(id, { ...n, position: { x: 40 + depth * 380, y: 60 + idx * 165 } })
    }))
    setNodes(Array.from(next.values()))
  }, [nodes, edges, setNodes])

  const onNodeClick = useCallback((_: unknown, node: CanvasNode) => setWsId(node.id), [])

  const applyThreshold = useCallback((v: string) => {
    const newInstr = `看 @上证指数 和 @板块排名，结合 @盘前分析 的文档，按首板接力策略找今日买点（量比≥${v}）；用 @持仓 检查重复。输出建议单。`
    if (aimMode === 'confirm') {
      update('strat', { pending: true, instruction: newInstr })
      say('sys', `已生成提案（量比 → ${v}）：节点亮 ✦，确认后写入草稿。`)
    } else if (aimMode === 'full') {
      update('strat', { instruction: newInstr })
      say('sys', `已直接写入草稿（可回滚）：量比 → ${v}`)
    } else {
      update('strat', { instruction: newInstr })
      say('sys', `自主模式：已写入草稿（量比 → ${v}），正在跑近3日同条件验证…`)
      void runVerify('3d')
    }
  }, [aimMode, update, say, runVerify])

  const send = useCallback(() => {
    const text = input.trim()
    if (!text) return
    setInput('')
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])
    if (/搭|建|生成|设计/.test(text)) {
      const theme = /尾盘/.test(text) ? '尾盘' : /复盘/.test(text) ? '复盘' : '短线'
      const base = { x: 1140, y: 60 }
      const a = addNode('doc', { x: base.x, y: base.y }, { code: 'PRE2', name: `${theme}盘前分析`, subtitle: '产出：文档', instruction: '搜索 @隔夜新闻，分析今天哪些方向有预期，输出盘前文档。', tools: ['隔夜新闻'], trigger: '定时 08:35' })
      const b = addNode('proposal', { x: base.x + 380, y: base.y }, { code: 'STG2', name: `${theme}策略`, subtitle: '产出：建议单', schemaDecl: '标的, 方向, 数量, 价格, 理由', instruction: `结合 @${theme}盘前分析 的文档，看 @板块排名，按${theme}策略找机会。`, tools: ['板块排名', '上证指数'] })
      const cc = addNode('human', { x: base.x + 760, y: base.y }, { code: 'CHK2', name: '人工复核', subtitle: '产出：人的决定' })
      connect(a, b); connect(b, cc)
      say('ai', `已生成 3 个节点（📄${theme}盘前分析 → 📋${theme}策略 → 👤人工复核），工具已按描述勾好。单击节点调整指令。`)
      return
    }
    if (/量比|阈值/.test(text)) {
      setChat(c => [...c, { role: 'ai', text: '回溯近 3 个交易日显示 2.2 多 3 次假信号，建议 2.5。要验证吗？', choices: ['直接改 2.5', '回溯 11-09~11-11 验证', '维持 2.2'] }])
      return
    }
    if (/验证|对比|回溯|回测/.test(text)) {
      void runVerify('5d')
      return
    }
    if (text.startsWith('@')) {
      const name = text.slice(1, 6)
      say('ai', `看了「${name}…」：指令/引用没大问题。可直接说"@短线策略 量比改 2.5"，或切到「验证」跑同条件对比。`)
      return
    }
    say('ai', `（${model}）我能零代码帮你搭图、改指令、跑同条件验证。试试"帮我搭一个尾盘选股系统"或"验证近5日"。`)
  }, [input, addNode, connect, say, model, runVerify])

  const pickChoice = useCallback((text: string) => {
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])
    if (text.includes('直接改')) applyThreshold('2.5')
    else if (text.includes('回溯') || text.includes('验证')) void runVerify('3d')
    else if (text.includes('逐日')) {
      setVerifyExpanded(true)
      say('sys', '验证结果已展开：点任意一行查看两侧当天的产物与证据引用。')
    } else if (text.includes('发布')) {
      if (published !== 'v3') say('sys', `${published} 已发布；如需再发新版，先在开发模式产生新的草稿修订。`)
      else if (verify?.verdict) setPublishOpen(true)
      else say('ai', '先跑一次验证，发布审查才有可引用的对比证据。')
    } else if (text.includes('案例')) saveCase()
    else if (text.includes('账户')) say('sys', '账户页在演示中省略：v4 可挂模拟账户，默认只读观察。')
    else say('ai', '好，维持不动。')
  }, [applyThreshold, say, runVerify, verify, saveCase, published])

  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number } | null>(null)
  const onPaneContextMenu = useCallback((e: MouseEvent | React.MouseEvent) => {
    e.preventDefault()
    if (mode !== 'dev') return
    const me = e as unknown as globalThis.MouseEvent
    setPaneMenu({ x: me.clientX, y: me.clientY })
  }, [mode])

  const nodeTypes = useMemo<NodeTypes>(() => ({ stage: StageNode as never }), [])
  const api = useMemo<NodeApi>(() => ({
    update, remove, runOne, completeReview, addNode, connect, say, upstreamOf, tradingDate,
  }), [update, remove, runOne, completeReview, addNode, connect, say, upstreamOf, tradingDate])
  const verifyView = useMemo<VerifyView>(() => ({
    dates: verify?.dates ?? [],
    cells: verify?.cells ?? {},
    running: verify?.running ?? false,
    readOnly: mode === 'verify',
  }), [verify, mode])

  return (
    <NodeApiContext.Provider value={api}>
      <VerifyContext.Provider value={verifyView}>
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#f7f9fc' }}>
          <header className="platform-header"><div className="header-inner">
            <button className="brand" onClick={goHome}>
              <span className="brand-mark">📈</span>
              <span><strong>验法</strong><small>交易系统经营平台</small></span>
            </button>
            <nav className="main-nav">
              <button className="nav-item" onClick={goHome}>💬 AI 工作台</button>
              <button className="nav-item active">📁 交易系统</button>
              <button className="nav-item">👛 账户</button>
            </nav>
            <div className="header-actions"><span className="cv-avatar">你</span></div>
          </div></header>
          <div className="cv-subbar">
            <button className="cv-back" onClick={goHome}>← 目录</button>
            <b style={{ fontSize: 14 }}>首板接力</b>
            <span className="cv-chip">FBBL · {published}</span>
            {published === 'v3'
              ? <span className="cv-chip warm">草稿有修改</span>
              : <span className="cv-chip ok">已发布 {published} · 证据封存</span>}
            <span className="cv-tabs"><span>概览</span><span className="on">画布</span><span>运行记录</span><span>发布</span></span>
            <span className="cv-seg" role="group" aria-label="画布模式">
              <button data-on={mode === 'dev'} onClick={() => switchMode('dev')}>✎ 开发</button>
              <button data-on={mode === 'verify'} onClick={() => switchMode('verify')}>🔍 验证</button>
            </span>
            <span style={{ flex: 1 }} />
            {mode === 'dev' ? (
              <>
                <button
                  className="cv-tool"
                  onClick={e => {
                    const r = (e.target as HTMLElement).getBoundingClientRect()
                    setPalettePos({ x: r.left, y: r.bottom + 6 })
                    setPaletteOpen(o => !o)
                  }}
                >＋ 节点 ▾</button>
                <button className="cv-tool" onClick={autoLayout}>⟲ 整理</button>
                <button className="cv-tool cv-day" onClick={() => setRunOpen(true)}>▶ 运行</button>
                <select className="cv-inbar-select" style={{ height: 30 }} value={tradingDate} onChange={e => setTradingDate(e.target.value)} title="交易日：工具数据与上游引用的锚点">
                  <option>今天（11-12）</option><option>11-11</option><option>11-10</option><option>11-09</option>
                </select>
                <button className="cv-tool cv-run" onClick={runAll} disabled={running}>{running ? '⏳ 运行中…' : `▶ 整图运行 @ ${tradingDate.split('（')[0]}`}</button>
              </>
            ) : (
              <>
                <span className="cv-ab-pill"><b>A</b> 草稿 r8 <em>量比 ≥ 2.5</em></span>
                <span className="cv-vs">vs</span>
                <span className="cv-ab-pill b"><b>B</b> 发布版 v3 <em>量比 ≥ 2.2</em></span>
                <select
                  className="cv-inbar-select" style={{ height: 30 }} value={range} aria-label="验证范围"
                  onChange={e => {
                    const key = e.target.value as RangeKey
                    setRange(key)
                    if (verify?.verdict || verify?.running) void runVerify(key)
                    else if (verify) setVerify({ ...verify, dates: RANGES[key].dates, cells: {} })
                  }}
                >
                  {(Object.keys(RANGES) as RangeKey[]).map(key => <option key={key} value={key}>{RANGES[key].label}</option>)}
                </select>
                <button className="cv-tool cv-run" onClick={() => void runVerify()} disabled={Boolean(verify?.running)}>
                  {verify?.running ? '⏳ 验证中…' : `▶ 开始验证 · ${RANGES[range].label}`}
                </button>
              </>
            )}
          </div>

          <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
                <ReactFlow
                  nodes={nodes} edges={edges} nodeTypes={nodeTypes}
                  onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
                  onConnect={c => setEdges(eds => addEdge({ ...c, markerEnd: { type: MarkerType.ArrowClosed } }, eds))}
                  nodesConnectable={mode === 'dev'}
                  onNodeClick={onNodeClick}
                  onPaneContextMenu={onPaneContextMenu}
                  onMoveStart={() => setPaneMenu(null)}
                  onPaneClick={() => { setPaneMenu(null); setPaletteOpen(false) }}
                  fitView fitViewOptions={{ padding: 0.18 }} minZoom={0.25} maxZoom={1.8}
                  proOptions={{ hideAttribution: true }}
                  defaultEdgeOptions={{ style: { stroke: '#9db3e8', strokeWidth: 1.6 } }}
                >
                  <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="#d5dde9" />
                  <Controls showInteractive={false} />
                  <MiniMap pannable zoomable style={{ borderRadius: 8 }} />
                </ReactFlow>

                {(paletteOpen && palettePos) && (
                  <div className="cv-palette" style={{ position: 'fixed', left: palettePos.x, top: palettePos.y, zIndex: 50, minWidth: 220 }}>
                    {TYPE_ITEMS.map(item => (
                      <button key={item.kind} onClick={() => { addNode(item.kind, undefined, item.seed); setPaletteOpen(false) }}>
                        <b>{item.label}</b>
                        <small style={{ display: 'block', fontWeight: 400, color: '#8293a8', fontSize: 10.5, marginTop: 2 }}>{item.desc}</small>
                      </button>
                    ))}
                  </div>
                )}

                {paneMenu && (
                  <div className="cv-palette" style={{ position: 'fixed', left: paneMenu.x, top: paneMenu.y, zIndex: 40 }}>
                    {TYPE_ITEMS.map(item => (
                      <button key={item.kind} onClick={() => { addNode(item.kind, undefined, item.seed); setPaneMenu(null) }}>
                        <b>{item.label}</b>
                        <small style={{ display: 'block', fontWeight: 400, color: '#8293a8', fontSize: 10.5 }}>{item.desc}</small>
                      </button>
                    ))}
                  </div>
                )}

                {wsId && nodes.some(n => n.id === wsId) && (
                  <NodeWorkspace node={nodes.find(n => n.id === wsId)!} api={api} mode={mode} onClose={() => setWsId(null)} />
                )}

                {mode === 'dev' && (
                  <div className="cv-hint">
                    节点类型=产出保证：<b>📄文档 · 📊数据表 · 📋建议单（AI执行）· 👤人工（拍板）</b>｜@工具/@上游 引用｜选交易日可回溯｜单击管理 · 右键新建
                  </div>
                )}
              </div>

              {mode === 'verify' && verify && (verify.running || verify.verdict) && (
                <VerifyDrawer
                  state={verify}
                  range={range}
                  expanded={verifyExpanded}
                  nodeCount={nodes.length}
                  published={published}
                  onToggle={() => {
                    setVerifyExpanded(value => !value)
                    fitCanvas(60)
                  }}
                  onRangeChange={key => {
                    setRange(key)
                    if (verify.verdict) void runVerify(key)
                  }}
                  onRerun={() => void runVerify()}
                  onClose={() => { setVerify(null); fitCanvas() }}
                  onOpenDay={date => setDayDate(date)}
                  onPublish={() => {
                    if (published === 'v3') setPublishOpen(true)
                    else say('sys', `${published} 已发布；如需再发新版，先在开发模式产生新的草稿修订。`)
                  }}
                  onSaveCase={saveCase}
                />
              )}
            </div>

            <div className="cv-ai">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b>✦ AI 设计者</b>
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 10.5, color: '#8293a8' }}>{mode === 'dev' ? '常驻 · 看着整张画布' : '验证模式 · 只读回放'}</span>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', marginTop: 8 }}>
                {chat.map((m, i) => (
                  <div key={i} className={`cv-msg cv-msg-${m.role}`}>
                    {m.text}
                    {m.choices && (
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 5 }}>
                        {m.choices.map(ch => <button key={ch} className="cv-choice" onClick={() => pickChoice(ch)}>{ch}</button>)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="cv-inputbox">
                <textarea
                  rows={2}
                  value={input}
                  placeholder={mode === 'dev'
                    ? '输入你的想法…（帮我搭一个尾盘选股系统 / @短线策略 量比改 2.5）'
                    : '验证近5日 / 看逐日差异 / @短线策略 为什么更优'}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                />
                <div className="cv-inputbar">
                  <select className="cv-inbar-select" value={aimMode} onChange={e => setAimMode(e.target.value as AimMode)} title="权限模式">
                    <option value="confirm">🛡 确认模式</option>
                    <option value="full">⚡ 完全访问</option>
                    <option value="auto">🚀 自主模式</option>
                  </select>
                  <select className="cv-inbar-select" value={model} onChange={e => setModel(e.target.value)} title="模型">
                    <option>GLM-4.7</option><option>GLM-4.7-Air</option><option>GPT-5.3</option><option>Claude-Sonnet</option>
                  </select>
                  <span style={{ flex: 1 }} />
                  <button className="cv-send" onClick={send}>➤</button>
                </div>
              </div>
              <div style={{ fontSize: 10.5, color: '#566374', marginTop: 5 }}>
                {mode === 'verify' ? '验证只读：重跑不改草稿、不写账户；结论可带进发布。' : MODE_DESC[aimMode]}
              </div>
              <div style={{ fontSize: 9.5, color: '#9aa7b8', marginTop: 3 }}>发布 / 资金操作：任何模式都锁人工确认</div>
            </div>
          </div>

          {dayDate && <VerifyDayModal date={dayDate} onClose={() => setDayDate(null)} onSaveCase={saveCase} />}
          {runOpen && <RunWorkspace onClose={() => setRunOpen(false)} />}
          {publishOpen && verify?.verdict && (
            <PublishModal
              verdict={verify.verdict}
              range={range}
              sealed={verify.sealed}
              onClose={() => setPublishOpen(false)}
              onConfirm={publish}
            />
          )}
        </div>
      </VerifyContext.Provider>
    </NodeApiContext.Provider>
  )
}

export function CanvasDemo() {
  return (
    <ReactFlowProvider>
      <CanvasDemoInner />
    </ReactFlowProvider>
  )
}
