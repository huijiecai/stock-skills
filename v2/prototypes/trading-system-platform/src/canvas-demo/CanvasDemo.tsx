import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap,
  addEdge, useEdgesState, useNodesState, Handle, Position, MarkerType,
  type Edge, type Node, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './canvas.css'

/**
 * 画布 Demo v9 —— 零代码模型定稿：
 * 节点只有 ✨AI（自然语言指令 + @引用 → 产出资源）和 👤人工（运行时拍板）。
 * 数据获取不再是节点类型，而是 AI 指令里的 @平台工具（隔夜新闻/上证指数/
 * 板块排名/持仓…，自动锚定 trading_date）。上游节点产出资源，可被 @ 引用。
 * 执行：单节点/整图 × 当天/回溯任一交易日。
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

/* 示例图 = 用户的短线例子：盘前文档 + 盘中数据表 → 汇入策略建议单 → 人工复核 */
const initialNodes: CanvasNode[] = [
  {
    id: 'pre', type: 'stage', position: { x: 30, y: 60 }, data: {
      kind: 'doc', code: 'PRE', name: '盘前分析',
      subtitle: '产出：盘前文档（每天一次）',
      instruction: '搜索 @隔夜新闻，分析今天哪些板块可能有预期、持续性如何，输出盘前分析文档（板块+理由+强度）。',
      tools: ['隔夜新闻'],
      result: { kind: 'doc', title: '盘前分析文档（as_of=11-08）', items: [
          { head: '地产链 ★★★（看多）', body: '隔夜政策加码保障房；建材成交连续 3 日回暖，主线延续性强。' },
          { head: '消费 ★（回避）', body: '隔夜数据不及预期，北向流出，短期无催化。' },
        ] },
      runState: 'ok', lastRun: '11-08 08:35 · 文档', trigger: '定时 08:35', window: '任意（定时点生效）',
    },
  },
  {
    id: 'mkt', type: 'stage', position: { x: 30, y: 300 }, data: {
      kind: 'table', code: 'MKT', name: '盘中数据',
      subtitle: '产出：板块/指数数据表',
      schemaDecl: '板块, 涨幅, 主力净流入, 领涨股',
      instruction: '整理 @板块排名 与 @上证指数，按列声明填出当日数据表，按涨幅排序。',
      tools: ['板块排名', '上证指数'],
      result: { kind: 'table', title: '板块数据表（as_of=11-08 第4轮）', cols: ['板块', '涨幅', '主力净流入(亿)', '领涨股'], rows: [
          ['房地产', '+3.2%', '18.4', '平安地产'], ['建筑材料', '+2.1%', '9.8', '天山股份'], ['银行', '+0.6%', '4.1', '招商银行'],
        ], count: 12 },
      runState: 'ok', lastRun: '11-08 10:01 · 12 行（第4轮）', trigger: '盘中连续轮转（跑完即下一轮）', window: '全天 09:15–15:00',
    },
  },
  {
    id: 'strat', type: 'stage', position: { x: 430, y: 170 }, data: {
      kind: 'proposal', code: 'STG', name: '短线策略',
      subtitle: '产出：建议单（盘中一轮轮）',
      schemaDecl: '标的, 方向, 数量, 价格, 理由',
      instruction: '结合 @盘前分析 的文档和 @盘中数据 的表，按首板接力策略找今日买点，按字段声明输出建议单；用 @持仓 检查重复。',
      tools: ['持仓'],
      result: { kind: 'doc', title: '建议单（as_of=11-08 第3轮）', items: [
          { head: 'BUY 平安地产 2000股 @12.34', body: '地产首板 + 板块排名 #1 + 盘前 ★★★；@持仓 无重复。' },
          { head: '观望 万科A', body: '量比 1.9 未达阈值；若午后翻红可重估。' },
        ] },
      runState: 'ok', lastRun: '11-08 10:02 · 2 条建议（第3轮）', trigger: '汇合：上游有新完成', window: '仅早盘 09:15–11:30',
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
    { date: '11-08 08:35', status: '成功', dur: '36s', out: '盘前文档：地产★★★' },
    { date: '11-07 08:35', status: '成功', dur: '41s', out: '盘前文档：科技分化' },
  ],
  mkt: [
    { date: '11-08 10:01', status: '成功', dur: '9s', out: '12 行 · 地产#1' },
    { date: '11-08 09:31', status: '成功', dur: '8s', out: '10 行 · 地产#2' },
  ],
  strat: [
    { date: '11-08 10:02', status: '成功', dur: '48s', out: '2 条建议（第3轮）' },
    { date: '11-08 09:41', status: '成功', dur: '45s', out: '1 条建议（第2轮）' },
    { date: '11-08 09:31', status: '成功', dur: '44s', out: '0 条（第1轮观望）' },
  ],
  rvw: [],
}
const VERS_MOCK: Record<string, MockVer[]> = {
  strat: [
    { rev: 'r8 · 当前草稿', when: '11-07 21:40', note: '指令补"用 @持仓 检查重复持仓"', cur: true },
    { rev: 'r5', when: '11-05 22:10', note: '加 @板块排名 工具引用' },
    { rev: 'r3', when: '11-03 19:05', note: '初始版本' },
  ],
  pre: [
    { rev: 'r7 · 当前草稿', when: '11-06 09:00', note: '文档格式改为 板块+理由+强度', cur: true },
    { rev: 'r2', when: '11-03 19:05', note: '初始版本' },
  ],
}

/* ───────── 节点卡片 ───────── */
function StageNode({ id, data, selected }: { id: string; data: CanvasNodeData; selected?: boolean }) {
  const api = useContext(NodeApiContext)
  const k = KINDS[data.kind]
  const light = RUN_LIGHT[data.runState]

  return (
    <div style={{
      minWidth: 220, maxWidth: 300, borderRadius: 10, background: '#fff',
      border: selected ? `2px solid ${k.color}` : '1px solid #dce3ee',
      borderTop: `4px solid ${k.color}`,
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
          <span style={{ float: 'right', display: 'flex', gap: 4 }}>
            <button className="cv-icon-btn" title="删除节点" onClick={() => api.remove(id)}>🗑</button>
          </span>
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
function NodeWorkspace({ node, api, onClose }: { node: CanvasNode; api: NodeApi; onClose: () => void }) {
  const [tab, setTab] = useState<'config' | 'sched' | 'runs' | 'history'>('config')
  const d = node.data
  const k = KINDS[d.kind]
  const runs = RUNS_MOCK[node.id] ?? []
  const vers = VERS_MOCK[node.id] ?? [{ rev: 'r1 · 当前草稿', when: '刚刚', note: '初始创建（新节点）', cur: true }]
  const waiting = d.kind === 'human' && d.runState === 'waiting'
  const upstream = api.upstreamOf(node.id)
  const [picks, setPicks] = useState<Record<string, 'ok' | 'no'>>({ 'BUY 平安地产 2000股@12.34': 'ok', '观望 万科A（量比不足）': 'ok' })
  const [reason, setReason] = useState('')

  const mention = (name: string) => api.update(node.id, { instruction: `${(d.instruction ?? '').trimEnd()} @${name}`.trim() })

  return (
    <div className="cv-workspace">
      {waiting && (
        <div className="cv-review">
          <b>⏸ 等你处理 —— 整图运行已在此暂停</b>
          {Object.keys(picks).map(s => (
            <div key={s} className="cv-review-row">
              <span>{s}</span>
              <span style={{ flex: 1 }} />
              <button className="cv-pick" data-on={picks[s] === 'ok'} onClick={() => setPicks(p => ({ ...p, [s]: 'ok' }))}>✅ 确认</button>
              <button className="cv-pick" data-on={picks[s] === 'no'} onClick={() => setPicks(p => ({ ...p, [s]: 'no' }))}>❌ 否决</button>
            </div>
          ))}
          <input className="cv-review-reason" placeholder="写一句理由（会随复核结论一起封存）" value={reason} onChange={e => setReason(e.target.value)} />
          <div>
            <button className="cv-tool cv-run" onClick={() => {
              const okN = Object.values(picks).filter(v => v === 'ok').length
              api.completeReview(node.id, `确认 ${okN} / 否决 ${Object.values(picks).length - okN}${reason ? ' · ' + reason : ''}`)
            }}>提交复核 → 继续整图</button>
          </div>
        </div>
      )}
      <div className="cv-ws-head" style={{ borderTopColor: k.color }}>
        <span style={{ padding: '3px 10px', borderRadius: 6, color: '#fff', background: k.color, fontWeight: 800, fontSize: 12 }}>
          {k.icon} {k.zh}
        </span>
        <div style={{ lineHeight: 1.2 }}>
          <b style={{ fontSize: 16 }}>{d.name}</b>
          <span className="cv-mono" style={{ color: '#8293a8', fontSize: 11, marginLeft: 8 }}>{d.code}</span>
        </div>
        <span style={{ flex: 1 }} />
        <button className="cv-tool" onClick={() => api.runOne(node.id)}>{d.kind === 'human' ? '▶ 送审' : '✨ 生成'}</button>
        <button className="cv-ws-close" onClick={onClose}>✕</button>
      </div>
      <div className="cv-ws-meta">
        <span>⏰ {d.trigger ?? '手动'}</span>
        {d.window && <span>🕐 {d.window}</span>}
        {d.lastRun && <span>🕘 上次：{d.lastRun}</span>}
        <span className="cv-ws-meta-light">{k.out}</span>
      </div>

      {/* 结果优先：最新产物永远第一屏（LIBLIB 的核心体验） */}
      {d.result && <ResultView r={d.result} />}
      {!d.result && !waiting && (
        <div className="cv-empty" style={{ margin: '12px 14px' }}>
          还没有产物——点右上「{d.kind === 'human' ? '▶ 送审' : '✨ 生成'}」，或等计划触发
        </div>
      )}

      <div className="cv-wtabs">
        {([['config', d.kind === 'human' ? '📝 表单设计' : '📝 指令'], ['sched', '⏰ 调度'], ['runs', `📋 执行 ${runs.length || ''}`], ['history', `🕘 版本 ${vers.length}`]] as const).map(([t, label]) => (
          <button key={t} data-on={tab === t} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>

      {tab === 'config' && (
        <div className="cv-ws-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
            <label className="cv-field">名称
              <input value={d.name} onChange={e => api.update(node.id, { name: e.target.value })} />
            </label>
            <label className="cv-field">短码
              <input className="cv-mono" value={d.code} onChange={e => api.update(node.id, { code: e.target.value.toUpperCase() })} />
            </label>
          </div>

          {(d.kind === 'doc' || d.kind === 'table' || d.kind === 'proposal') && (
            <>
              {d.kind === 'table' && (
                <label className="cv-field">列声明（类型保证的一部分：产出必符合这些列）
                  <input value={d.schemaDecl ?? ''} placeholder="板块, 涨幅, 主力净流入" onChange={e => api.update(node.id, { schemaDecl: e.target.value })} />
                </label>
              )}
              {d.kind === 'proposal' && (
                <label className="cv-field">条目字段声明（确认/否决与账本按这些字段工作）
                  <input value={d.schemaDecl ?? ''} placeholder="标的, 方向, 数量, 价格, 理由" onChange={e => api.update(node.id, { schemaDecl: e.target.value })} />
                </label>
              )}
              <label className="cv-field">
                指令（怎么产出这份{KINDS[d.kind].zh}；改即存修订）
                <textarea rows={5} value={d.instruction ?? ''} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                @上游节点（引用它们产出的资源，点击插入指令）
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, fontWeight: 400 }}>
                  {upstream.length === 0 && <span style={{ fontSize: 11, color: '#9aa7b8' }}>无上游——从画布拉一根线进来即可引用</span>}
                  {upstream.map(u => (
                    <span key={u.id} className="cv-ref" style={{ cursor: 'pointer' }} onClick={() => mention(u.name)}>🔗 {u.name}</span>
                  ))}
                </div>
              </div>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                @平台工具（数据自动锚定交易日：{api.tradingDate}）
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, fontWeight: 400 }}>
                  {TOOLS.map(t => {
                    const on = (d.tools ?? []).includes(t.name)
                    return (
                      <span key={t.name} className="cv-ref" data-on={on} title={t.desc} style={{ cursor: 'pointer' }}
                        onClick={() => {
                          const next = on ? (d.tools ?? []).filter(x => x !== t.name) : [...(d.tools ?? []), t.name]
                          api.update(node.id, { tools: next })
                          if (!on) mention(t.name)
                        }}>
                        @{t.name} {on ? '✓' : ''}
                      </span>
                    )
                  })}
                  <span className="cv-ref" style={{ opacity: .55 }} title="后续开放：用户自定义工具">@自定义…</span>
                </div>
              </div>
            </>
          )}

          {d.kind === 'human' && (
            <>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                运行时表单设计（人工节点不写指令——设计"运行时要回答什么"）
                <div style={{ display: 'grid', gap: 6, marginTop: 4, fontWeight: 400 }}>
                  <div className="cv-form-row">对每条上游建议：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>确认 / 否决</span></div>
                  <div className="cv-form-row">理由：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>文本</span></div>
                  <button className="cv-mini-btn" style={{ justifySelf: 'start' }}>＋ 添加问题</button>
                </div>
              </div>
              <div style={{ fontSize: 10.5, color: '#9aa7b8' }}>整图运行到此节点会暂停，按此表单等你填写后继续；结论封存为"人的决定"。</div>
            </>
          )}

          <label className="cv-field">执行窗口（定时/轮转/间隔只在窗口内触发；叠加交易日历）
            <select value={d.window ?? '全天 09:15–15:00'} onChange={e => api.update(node.id, { window: e.target.value })}>
              <option>全天 09:15–15:00</option><option>仅早盘 09:15–11:30</option>
              <option>仅午盘 13:00–15:00</option><option>任意（定时点生效）</option>
            </select>
          </label>
          <label className="cv-field">触发
            <select value={d.trigger?.startsWith('汇合') ? '汇合' : d.trigger?.startsWith('定时') ? '定时' : d.trigger?.startsWith('盘中连续') ? '轮转' : d.trigger?.startsWith('定时间隔') ? '间隔' : '手动'}
              onChange={e => api.update(node.id, {
                trigger: { '定时': '定时 08:35', '汇合': '汇合：全部必需上游完成', '轮转': '盘中连续轮转（跑完即下一轮，交易窗口内）', '间隔': '定时间隔（每 5 分钟，交易窗口内）' }[e.target.value] ?? '手动',
              })}>
              <option value="手动">手动</option><option value="定时">定时（盘前等）</option>
              <option value="轮转">盘中连续轮转</option><option value="间隔">定时间隔（每5分钟）</option>
              <option value="汇合">汇合（全部必需上游完成）</option>
            </select>
          </label>
          <div style={{ fontSize: 10.5, color: '#9aa7b8' }}>改动即时写入草稿并生成修订；画布节点亮 ✦ 待发布。</div>
        </div>
      )}

      {tab === 'sched' && (
        <div className="cv-ws-body">
          <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
            触发方式（选一张卡片）
            <div className="cv-triggers">
              {([
                ['手动', '🖱️', '点按钮才跑', '调试/临时用'],
                ['定时', '⏰', '每天固定时间', '盘前分析 08:35'],
                ['轮转', '🔄', '跑完一轮马上下一轮', '盯实时变化'],
                ['间隔', '⏱️', '每 N 分钟一轮', '节奏固定'],
                ['汇合', '📥', '上游有新完成就跑', '等数据到齐再判断'],
              ] as const).map(([val, icon, title, desc]) => {
                const active = (d.trigger ?? '手动').startsWith(val === '轮转' ? '盘中连续' : val === '间隔' ? '定时间隔' : val === '汇合' ? '汇合' : val)
                return (
                  <button key={val} className="cv-trigger-card" data-on={active}
                    onClick={() => api.update(node.id, {
                      trigger: { '手动': '手动', '定时': '定时 08:35', '轮转': '盘中连续轮转（跑完即下一轮）', '间隔': '定时间隔（每 5 分钟）', '汇合': '汇合：上游有新完成' }[val] ?? '手动',
                    })}>
                    <span style={{ fontSize: 18 }}>{icon}</span>
                    <b>{title}</b>
                    <small>{desc}</small>
                  </button>
                )
              })}
            </div>
          </div>

          <label className="cv-field">执行窗口（定时/轮转/间隔只在窗口内触发；叠加交易日历，节假日自动跳过）
            <select value={d.window ?? '全天 09:15–15:00'} onChange={e => api.update(node.id, { window: e.target.value })}>
              <option>全天 09:15–15:00</option><option>仅早盘 09:15–11:30</option>
              <option>仅午盘 13:00–15:00</option><option>任意（定时点生效）</option>
            </select>
          </label>

          {d.trigger?.startsWith('定时') && (
            <label className="cv-field">定时时间
              <input type="time" defaultValue="08:35" style={{ width: 120 }} />
            </label>
          )}
          {d.trigger?.startsWith('定时间隔') && (
            <label className="cv-field">间隔（分钟）
              <input type="number" defaultValue={5} min={1} max={60} style={{ width: 80 }} />
            </label>
          )}
          {d.trigger?.startsWith('汇合') && (
            <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
              汇合条件
              <div style={{ fontWeight: 400, display: 'grid', gap: 6, marginTop: 4 }}>
                {upstream.length === 0 && <div style={{ fontSize: 11, color: '#9aa7b8' }}>无上游——先从画布拉线</div>}
                {upstream.map(u => (
                  <div key={u.id} className="cv-form-row">
                    <input type="checkbox" defaultChecked style={{ marginRight: 8 }} />
                    <span>🔗 {u.name}（必需）</span>
                    <span style={{ flex: 1 }} />
                    <span style={{ color: '#8293a8', fontSize: 10 }}>有新完成 → 检查全部必需</span>
                  </div>
                ))}
                <div style={{ fontSize: 10.5, color: '#9aa7b8', marginTop: 2 }}>
                  规则：任一必需上游新完成 → 检查全部必需是否可装配 → 触发本节点（边缘触发，不空跑）
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'runs' && (
        <div className="cv-ws-body">
          {runs.length === 0 ? (
            <div className="cv-empty">从未运行——点右上「✨ 运行」，或在画布选交易日回溯执行。每次运行封存完整档案（输入快照+产物+过程）。</div>
          ) : (
            <table className="cv-table">
              <tr><th>时间（交易日）</th><th>状态</th><th>耗时</th><th>输出摘要</th><th></th></tr>
              {runs.map((r, i) => (
                <tr key={i}>
                  <td className="cv-mono">{r.date}</td>
                  <td style={{ color: r.status === '成功' ? '#12805c' : '#c43d35' }}>{r.status}</td>
                  <td>{r.dur}</td><td>{r.out}</td>
                  <td><button className="cv-mini-btn">打开档案</button></td>
                </tr>
              ))}
            </table>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="cv-ws-body">
          <div className="cv-vers">
            {vers.map((v, i) => (
              <div key={i} className="cv-ver" data-cur={v.cur}>
                <div className="cv-ver-dot" />
                <div>
                  <b className="cv-mono">{v.rev}</b>
                  <span style={{ color: '#8293a8', fontSize: 11, marginLeft: 8 }}>{v.when}</span>
                  <div style={{ fontSize: 11.5, color: '#566374', marginTop: 2 }}>{v.note}</div>
                  {i < vers.length - 1 && <div style={{ fontSize: 10.5, marginTop: 4 }}>
                    <button className="cv-mini-btn">与上一版 diff</button>
                    <button className="cv-mini-btn" style={{ marginLeft: 6 }}>以此版回溯重跑</button>
                  </div>}
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10.5, color: '#9aa7b8', marginTop: 8 }}>
            版本 = 系统修订按本节点 diff；「以此版回溯重跑」= 引用当时的输入快照，在选定交易日重跑（同条件对比）。
          </div>
        </div>
      )}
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
  const [tradingDate, setTradingDate] = useState('今天（11-08）')
  const [chat, setChat] = useState<Msg[]>([
    { role: 'sys', text: 'AI 设计者 · 看着整张画布。零代码：说"帮我搭一个尾盘选股系统"我直接生成节点；也能 @节点 改指令、发起回溯。' },
  ])

  const say = useCallback((role: 'ai' | 'sys', text: string) => setChat(c => [...c, { role, text }]), [])

  const update = useCallback((id: string, patch: Partial<CanvasNodeData>) => {
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)))
  }, [setNodes])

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
      say('sys', `自主模式：已写入草稿，正在以 11-07 回溯验证…`)
      setTimeout(() => say('sys', `回溯汇总（11-05~11-07）：假信号 3→1 ✅ 建议保留 ${v}`), 900)
    }
  }, [aimMode, update, say])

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
      setChat(c => [...c, { role: 'ai', text: '回溯近 3 个交易日显示 2.2 多 3 次假信号，建议 2.5。要验证吗？', choices: ['直接改 2.5', '回溯 11-05~11-07 验证', '维持 2.2'] }])
      return
    }
    if (/回溯|回测|复盘/.test(text)) {
      say('sys', `已发起回溯（演示）：11-05~11-07 × 当前草稿，工具与上游引用按各交易日锚定，完成后在节点「执行记录」查看。`)
      return
    }
    if (text.startsWith('@')) {
      const name = text.slice(1, 6)
      say('ai', `看了「${name}…」：指令/引用没大问题。可直接说"@短线策略 量比改 2.5"。`)
      return
    }
    say('ai', `（${model}）我能零代码帮你搭图、改指令、发起回溯。试试"帮我搭一个尾盘选股系统"。`)
  }, [input, addNode, connect, say, model])

  const pickChoice = useCallback((text: string) => {
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])
    if (text.includes('直接改')) applyThreshold('2.5')
    else if (text.includes('回溯')) say('sys', '回溯已排队（11-05~11-07 ×3 日），结果在「执行记录」聚合查看。')
    else say('ai', '好，维持不动。')
  }, [applyThreshold, say])

  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number } | null>(null)
  const onPaneContextMenu = useCallback((e: MouseEvent | React.MouseEvent) => {
    e.preventDefault()
    const me = e as unknown as globalThis.MouseEvent
    setPaneMenu({ x: me.clientX, y: me.clientY })
  }, [])

  const nodeTypes = useMemo<NodeTypes>(() => ({ stage: StageNode as never }), [])
  const api = useMemo<NodeApi>(() => ({
    update, remove, runOne, completeReview, addNode, connect, say, upstreamOf, tradingDate,
  }), [update, remove, runOne, completeReview, addNode, connect, say, upstreamOf, tradingDate])

  return (
    <NodeApiContext.Provider value={api}>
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
          <span className="cv-chip">FBBL · v3</span>
          <span className="cv-chip warm">草稿有修改</span>
          <span className="cv-tabs"><span>概览</span><span className="on">画布</span><span>运行记录</span><span>发布</span></span>
          <span style={{ flex: 1 }} />
          <div style={{ position: 'relative' }}>
            <button className="cv-tool" onClick={() => setPaletteOpen(o => !o)}>＋ 节点 ▾</button>
            {paletteOpen && (
              <div className="cv-palette">
                {TYPE_ITEMS.map(item => (
                  <button key={item.kind} onClick={() => { addNode(item.kind, undefined, item.seed); setPaletteOpen(false); setPaneMenu(null) }}>
                    <b>{item.label}</b>
                    <small style={{ display: 'block', fontWeight: 400, color: '#8293a8', fontSize: 10.5 }}>{item.desc}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="cv-tool" onClick={autoLayout}>⟲ 整理</button>
          <select className="cv-inbar-select" style={{ height: 30 }} value={tradingDate} onChange={e => setTradingDate(e.target.value)} title="交易日：工具数据与上游引用的锚点">
            <option>今天（11-08）</option><option>11-07</option><option>11-06</option><option>11-05</option>
          </select>
          <button className="cv-tool cv-run" onClick={runAll} disabled={running}>{running ? '⏳ 运行中…' : `▶ 整图运行 @ ${tradingDate.split('（')[0]}`}</button>
        </div>

        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            <ReactFlow
              nodes={nodes} edges={edges} nodeTypes={nodeTypes}
              onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
              onConnect={c => setEdges(eds => addEdge({ ...c, markerEnd: { type: MarkerType.ArrowClosed } }, eds))}
              onNodeClick={onNodeClick}
              onPaneContextMenu={onPaneContextMenu}
              onMoveStart={() => setPaneMenu(null)}
              onPaneClick={() => setPaneMenu(null)}
              fitView fitViewOptions={{ padding: 0.18 }} minZoom={0.25} maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
              defaultEdgeOptions={{ style: { stroke: '#9db3e8', strokeWidth: 1.6 } }}
            >
              <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="#d5dde9" />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable style={{ borderRadius: 8 }} />
            </ReactFlow>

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
              <NodeWorkspace node={nodes.find(n => n.id === wsId)!} api={api} onClose={() => setWsId(null)} />
            )}

            <div className="cv-hint">
              节点类型=产出保证：<b>📄文档 · 📊数据表 · 📋建议单（AI执行）· 👤人工（拍板）</b>｜@工具/@上游 引用｜选交易日可回溯｜单击管理 · 右键新建
            </div>
          </div>

          <div className="cv-ai">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b>✦ AI 设计者</b>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 10.5, color: '#8293a8' }}>常驻 · 看着整张画布</span>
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
                placeholder="输入你的想法…（帮我搭一个尾盘选股系统 / @短线策略 量比改 2.5）"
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
            <div style={{ fontSize: 10.5, color: '#566374', marginTop: 5 }}>{MODE_DESC[aimMode]}</div>
            <div style={{ fontSize: 9.5, color: '#9aa7b8', marginTop: 3 }}>发布 / 资金操作：任何模式都锁人工确认</div>
          </div>
        </div>
      </div>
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
