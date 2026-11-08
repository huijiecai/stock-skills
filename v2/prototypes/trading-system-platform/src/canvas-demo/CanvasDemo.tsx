import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap,
  addEdge, useEdgesState, useNodesState, Handle, Position, MarkerType,
  type Edge, type Node, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './canvas.css'

/**
 * 画布 Demo v7 —— 三分法定稿（⚙️计算 / ✨AI / 👤人工）：
 * 分类轴 = 谁执行。数据集不再是节点类型，降为「计算节点」的官方模板库
 * （口径源码可看、可复制成我的代码）。三种节点的配置/运行/产物/复现操作本质不同。
 */

type Kind = 'calc' | 'ai' | 'human'
type RunState = 'idle' | 'running' | 'ok' | 'failed' | 'waiting'
type AimMode = 'confirm' | 'full' | 'auto'

const KINDS: Record<Kind, { zh: string; icon: string; color: string }> = {
  calc: { zh: '计算', icon: '⚙️', color: '#0e8f86' },
  ai: { zh: 'AI', icon: '✨', color: '#2457d6' },
  human: { zh: '人工', icon: '👤', color: '#c2701d' },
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

/* 计算节点的官方模板库（数据集）：口径源码可看、可复制成我的代码 */
const TEMPLATES: Record<string, { subtitle: string; code: string }> = {
  '首板列表': {
    subtitle: '模板：首板列表（as_of=交易日）',
    code: '// 官方口径：昨日首次涨停（剔除一字板、ST）\n// 平台自动注入 as_of = 本运行的交易日\nreturn { 名单: ["平安地产", "万科A", "保利发展"], 只数: 18 }',
  },
  '连板天数': {
    subtitle: '模板：连板天数（连板≥2）',
    code: '// 官方口径：连续涨停天数 ≥ 2\nreturn { 名单: ["中交地产(3板)", "天保基建(2板)", "中国武夷(2板)"], 只数: 5 }',
  },
  '量比快照': {
    subtitle: '模板：量比快照（对 5 日均量）',
    code: '// 官方口径：当日量比 = 现量 / 过去5日同时段均量\nreturn { 名单: ["平安地产 2.8", "天保基建 2.3"], 只数: 12 }',
  },
}

type NodeResult =
  | { kind: 'table'; title: string; cols: string[]; rows: string[][]; count: number }
  | { kind: 'console'; code: string; output: string }
  | { kind: 'doc'; title: string; items: { head: string; body: string }[] }
  | { kind: 'form'; summary: string }

type CanvasNodeData = {
  kind: Kind
  code: string
  name: string
  subtitle: string
  instruction?: string
  template?: string   // 计算节点：官方模板名（空 = 自定义代码）
  custom?: boolean    // 计算节点：已把模板复制成我的代码
  tools?: string[]    // AI 节点：工具白名单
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
}
const NodeApiContext = createContext<NodeApi>(null as never)

const initialNodes: CanvasNode[] = [
  { id: 'scn', type: 'stage', position: { x: 40, y: 60 }, data: { kind: 'calc', code: 'SCN', name: '昨日首板', subtitle: TEMPLATES['首板列表'].subtitle, template: '首板列表', runState: 'ok', lastRun: '11-02 08:30 · 18 只', trigger: '定时 08:30' } },
  { id: 'lb', type: 'stage', position: { x: 40, y: 230 }, data: { kind: 'calc', code: 'LB', name: '连板计算', subtitle: TEMPLATES['连板天数'].subtitle, template: '连板天数', runState: 'ok', lastRun: '11-02 08:30 · 5 只', trigger: '定时 08:30' } },
  { id: 'news', type: 'stage', position: { x: 40, y: 400 }, data: { kind: 'ai', code: 'NWS', name: '新闻方向', subtitle: '搜新闻 → 判板块预期', instruction: '搜索近 24 小时财经新闻，判断哪些板块有持续性预期。', tools: ['联网搜索'], runState: 'ok', lastRun: '11-02 08:35 · 地产强', trigger: '定时 08:35' } },
  { id: 'strat', type: 'stage', position: { x: 400, y: 230 }, data: { kind: 'ai', code: 'STRAT', name: '首板策略', subtitle: '融合三路输入出候选', instruction: '融合三路输入：连板≥2 优先，量比≥2.2；剔除 ST/次新；输出候选与理由。', runState: 'ok', lastRun: '11-02 09:35 · 2 条建议', trigger: '汇合：全部必需上游完成' } },
  { id: 'rvw', type: 'stage', position: { x: 760, y: 230 }, data: { kind: 'human', code: 'RVW', name: '复核', subtitle: '确认 / 否决建议', instruction: '', runState: 'idle', trigger: '上游完成后等你' } },
]

const initialEdges: Edge[] = [
  { id: 'e1', source: 'scn', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e2', source: 'lb', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e3', source: 'news', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e4', source: 'strat', target: 'rvw', markerEnd: { type: MarkerType.ArrowClosed } },
]

/* ───────── 节点管理的演示数据 ───────── */
type MockRun = { date: string; status: string; dur: string; out: string }
type MockVer = { rev: string; when: string; note: string; cur?: boolean }
const RUNS_MOCK: Record<string, MockRun[]> = {
  scn: [
    { date: '11-02（周一）08:30', status: '成功', dur: '1.2s', out: '18 只首板' },
    { date: '11-01（周五）08:30', status: '成功', dur: '1.1s', out: '23 只首板' },
    { date: '10-31（周四）08:30', status: '成功', dur: '1.2s', out: '15 只首板' },
  ],
  lb: [
    { date: '11-02 08:30', status: '成功', dur: '0.8s', out: '5 只 2 板+' },
    { date: '11-01 08:30', status: '成功', dur: '0.8s', out: '7 只 2 板+' },
  ],
  news: [
    { date: '11-02 08:35', status: '成功', dur: '38s', out: '地产强 · 消费弱' },
    { date: '11-01 08:35', status: '成功', dur: '41s', out: '科技分化' },
  ],
  strat: [
    { date: '11-02 09:35', status: '成功', dur: '52s', out: '2 条建议' },
    { date: '11-02 09:12', status: '成功', dur: '47s', out: '3 条建议（第2次）' },
    { date: '11-01 09:35', status: '成功', dur: '50s', out: '2 条建议' },
  ],
  rvw: [],
}
const VERS_MOCK: Record<string, MockVer[]> = {
  strat: [
    { rev: 'r8 · 当前草稿', when: '11-01 21:40', note: '量比下限 1.8→2.2；补剔除次新', cur: true },
    { rev: 'r5', when: '10-28 22:10', note: '指令重写：明确融合三路输入' },
    { rev: 'r3', when: '10-25 19:05', note: '初始版本' },
  ],
  scn: [
    { rev: 'r7 · 当前草稿', when: '10-30 09:00', note: '数据集改「首板列表 v2」', cur: true },
    { rev: 'r2', when: '10-25 19:05', note: '初始版本' },
  ],
}

/* ───────── 节点卡片（默认只展示基本信息） ───────── */
function StageNode({ id, data, selected }: { id: string; data: CanvasNodeData; selected?: boolean }) {
  const api = useContext(NodeApiContext)
  const k = KINDS[data.kind]
  const light = RUN_LIGHT[data.runState]

  return (
    <div style={{
      minWidth: 216, maxWidth: 300, borderRadius: 10, background: '#fff',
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
        {data.lastRun && <div style={{ fontSize: 10.5, color: '#566374', marginTop: 4 }}>上次：{data.lastRun}</div>}
        {data.lastOutput && (
          <div style={{ fontSize: 10.5, color: '#0e8f86', marginTop: 2, background: '#e8f7f5', borderRadius: 6, padding: '3px 7px' }}>
            📄 {data.lastOutput}
          </div>
        )}
        <div style={{ fontSize: 10, color: '#b7c2d2', marginTop: 6 }}>单击 → 管理（配置 · 执行记录 · 历史）</div>
      </div>
      <Handle type="source" position={Position.Right} style={{ background: k.color }} />
    </div>
  )
}

/* ───────── 产物富展示（按类型渲染） ───────── */
function ResultView({ r }: { r: NodeResult }) {
  if (r.kind === 'table') {
    return (
      <div className="cv-result">
        <b style={{ fontSize: 12 }}>{r.title} <span style={{ color: '#8293a8', fontWeight: 400 }}>共 {r.count} 行</span></b>
        <table className="cv-table">
          <tr>{r.cols.map(h => <th key={h}>{h}</th>)}</tr>
          {r.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className={j === 0 ? 'cv-mono' : ''}>{cell}</td>)}</tr>)}
        </table>
        <div style={{ fontSize: 10.5, color: '#9aa7b8' }}>仅示前 3 行 · 完整数据在运行档案</div>
      </div>
    )
  }
  if (r.kind === 'console') {
    return (
      <div className="cv-result">
        <b style={{ fontSize: 12 }}>脚本试跑（真实执行）</b>
        <pre className="cv-console cv-mono">{`> ${r.code}\n──────────\n${r.output}`}</pre>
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
  const [tab, setTab] = useState<'config' | 'runs' | 'history'>('config')
  const d = node.data
  const k = KINDS[d.kind]
  const runs = RUNS_MOCK[node.id] ?? []
  const vers = VERS_MOCK[node.id] ?? [{ rev: 'r1 · 当前草稿', when: '刚刚', note: '初始创建（新节点）', cur: true }]
  const waiting = d.kind === 'human' && d.runState === 'waiting'
  const [picks, setPicks] = useState<Record<string, 'ok' | 'no'>>({ 'BUY 平安地产 2000股@12.34': 'ok', '观望 万科A（量比不足）': 'ok' })
  const [reason, setReason] = useState('')
  const isTemplate = d.kind === 'calc' && !!d.template && !d.custom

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
          <input
            className="cv-review-reason"
            placeholder="写一句理由（会随复核结论一起封存）"
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
          <div>
            <button
              className="cv-tool cv-run"
              onClick={() => {
                const okN = Object.values(picks).filter(v => v === 'ok').length
                api.completeReview(node.id, `确认 ${okN} / 否决 ${Object.values(picks).length - okN}${reason ? ' · ' + reason : ''}`)
              }}
            >提交复核 → 继续整图</button>
          </div>
        </div>
      )}
      <div className="cv-ws-head" style={{ borderTopColor: k.color }}>
        <span style={{ padding: '2px 8px', borderRadius: 5, color: '#fff', background: k.color, fontWeight: 800, fontSize: 11 }}>
          {k.icon} {k.zh}
        </span>
        <b style={{ fontSize: 14 }}>{d.name}</b>
        <span className="cv-mono" style={{ color: '#8293a8', fontSize: 11 }}>{d.code}</span>
        <span style={{ flex: 1 }} />
        <button className="cv-tool" onClick={() => api.runOne(node.id)}>
          {d.kind === 'ai' ? '✨ 运行' : d.kind === 'human' ? '▶ 送审' : isTemplate ? '▶ 取数' : '▶ 试跑'}
        </button>
        <button className="cv-ws-close" onClick={onClose}>✕</button>
      </div>
      <div className="cv-wtabs">
        {([['config', '⚙ 配置'], ['runs', `📋 执行记录 ${runs.length || ''}`], ['history', '🕘 历史版本']] as const).map(([t, label]) => (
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

          {/* ⚙️ 计算：官方模板（看源码/复制成我的）或我的代码（真实试跑） */}
          {d.kind === 'calc' && isTemplate && (
            <>
              <div className="cv-field" style={{ fontWeight: 700 }}>
                官方模板：{d.template}
                <div style={{ fontWeight: 400, fontSize: 10.5, color: '#9aa7b8' }}>
                  as_of = 交易日（回测自动锚定）· 免费秒出 · 同输入永远同输出
                </div>
              </div>
              <div className="cv-preview">
                <b style={{ fontSize: 11.5 }}>口径源码（官方，可看可复制）</b>
                <pre className="cv-console cv-mono" style={{ background: '#f6f8fb', color: '#172333' }}>{TEMPLATES[d.template!].code}</pre>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="cv-tool" onClick={() => api.update(node.id, { custom: true, instruction: TEMPLATES[d.template!].code })}>
                  复制成我的代码 → 可改口径
                </button>
                <button className="cv-tool" onClick={() => { api.runOne(node.id); setTab('runs') }}>▶ 取数</button>
              </div>
            </>
          )}
          {d.kind === 'calc' && !isTemplate && (
            <>
              <label className="cv-field">{d.custom ? '我的代码（由模板复制，改完即自定义口径）' : '代码（确定性 · 禁网 · inputs=上游输入）'}
                <textarea rows={6} className="cv-mono cv-code" value={d.instruction ?? ''} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="cv-tool cv-run" onClick={() => { api.runOne(node.id); setTab('runs') }}>▶ 试跑（真实执行）</button>
                {d.custom && <button className="cv-tool" onClick={() => api.update(node.id, { custom: false })}>↩ 恢复官方模板</button>}
              </div>
            </>
          )}

          {/* ✨ AI：指令 + 输入引用 + 工具白名单 */}
          {d.kind === 'ai' && (
            <>
              <label className="cv-field">指令（AI 判断逻辑；改即存修订）
                <textarea rows={4} value={d.instruction ?? ''} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                输入引用（=画布连线）
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, fontWeight: 400 }}>
                  <span className="cv-ref">⚙️ 昨日首板 ✓</span>
                  <span className="cv-ref">⚙️ 连板计算 ✓</span>
                  <span className="cv-ref">✨ 新闻方向 ✓</span>
                  <span className="cv-ref" style={{ opacity: .55 }}>＋ 引用数据集</span>
                </div>
              </div>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                工具白名单（AI 只能用你勾的）
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, fontWeight: 400 }}>
                  {['联网搜索', '行情查询', '读持仓'].map(t => {
                    const on = (d.tools ?? []).includes(t)
                    return (
                      <span key={t} className="cv-ref" data-on={on} style={{ cursor: 'pointer' }}
                        onClick={() => api.update(node.id, { tools: on ? (d.tools ?? []).filter(x => x !== t) : [...(d.tools ?? []), t] })}>
                        {t} {on ? '✓' : ''}
                      </span>
                    )
                  })}
                </div>
              </div>
              <div>
                <button className="cv-tool cv-run" onClick={() => { api.runOne(node.id); setTab('runs') }}>✨ 生成（看结果）</button>
                <span style={{ fontSize: 10.5, color: '#9aa7b8', marginLeft: 8 }}>结果可重新生成 · token 成本在运行档案</span>
              </div>
            </>
          )}

          {/* 👤 人工：设计运行时表单 */}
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

          <label className="cv-field">触发
            <select value={d.trigger?.startsWith('汇合') ? '汇合' : d.trigger?.startsWith('定时') ? '定时' : '手动'}
              onChange={e => api.update(node.id, { trigger: e.target.value === '定时' ? '定时 08:30' : e.target.value === '汇合' ? '汇合：全部必需上游完成' : '手动' })}>
              <option value="手动">手动</option><option value="定时">定时</option><option value="汇合">汇合（全部上游完成）</option>
            </select>
          </label>
          <div style={{ fontSize: 10.5, color: '#9aa7b8' }}>改动即时写入草稿并生成修订；画布节点亮 ✦ 待发布。</div>
        </div>
      )}

      {tab === 'runs' && (
        <div className="cv-ws-body">
          {d.result && <ResultView r={d.result} />}
          {runs.length === 0 ? (
            <div className="cv-empty">从未运行——配置好后点右上按钮，或等计划触发。每次运行封存完整档案（输入快照+产物+过程）。</div>
          ) : (
            <table className="cv-table">
              <tr><th>交易日</th><th>状态</th><th>耗时</th><th>输出摘要</th><th></th></tr>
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
                    <button className="cv-mini-btn" style={{ marginLeft: 6 }}>以此版重跑对比</button>
                  </div>}
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10.5, color: '#9aa7b8', marginTop: 8 }}>
            版本 = 系统修订按本节点 diff（数据层无需节点级版本表）；「以此版重跑对比」= 引用当时的输入快照重跑（同条件对比）。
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

/* 新建第一层：3 个类型（边界）；计算类型的第二层=模板库 */
const TYPE_ITEMS: { kind: Kind; label: string; desc: string; seed?: Partial<CanvasNodeData> }[] = [
  { kind: 'calc', label: '⚙️ 计算', desc: '确定性：免费秒出 · 可精确重放（下一步选模板或写代码）' },
  { kind: 'ai', label: '✨ AI', desc: '判断性：按指令推理 · 可带工具', seed: { name: '新AI节点', subtitle: '提示词 + 上游输入', instruction: '' } },
  { kind: 'human', label: '👤 人工', desc: '责任性：运行时你拍板 · 阻塞整图等你', seed: { name: '人工把关', subtitle: '运行时你填写' } },
]
const TEMPLATE_SEEDS: Record<string, Partial<CanvasNodeData>> = {
  '首板列表': { template: '首板列表', subtitle: TEMPLATES['首板列表'].subtitle, name: '昨日首板', code: 'SCN2', trigger: '定时 08:30' },
  '连板天数': { template: '连板天数', subtitle: TEMPLATES['连板天数'].subtitle, name: '连板统计', code: 'LB2', trigger: '定时 08:30' },
  '量比快照': { template: '量比快照', subtitle: TEMPLATES['量比快照'].subtitle, name: '量比快照', code: 'VOL2' },
}
const TEMPLATE_CARDS: { name: string; desc: string }[] = [
  { name: '首板列表', desc: '昨日首次涨停 · 剔除一字/ST · 含首板时间与封单' },
  { name: '连板天数', desc: '连续涨停 ≥2 天 · 含连板数与封单额' },
  { name: '量比快照', desc: '当日量比 = 现量 / 5 日同时段均量' },
]
const BLANK_CALC_SEED: Partial<CanvasNodeData> = { name: '我的计算', subtitle: '自定义口径 · 确定性', instruction: '// inputs.首板数 / inputs.连板数\nreturn { 强度TOP: "中交地产", 分值: 9.87 }' }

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
  const [tplPicker, setTplPicker] = useState(false)
  const [chat, setChat] = useState<Msg[]>([
    { role: 'sys', text: 'AI 设计者 · 看着整张画布。我能：帮你搭图（"帮我搭一个尾盘选股系统"）、@节点 修改、调参数、发起回测。' },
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
      position: at ?? { x: 140 + ((idRef.current * 70) % 360), y: 560 + ((idRef.current * 40) % 90) },
      data: { kind, code: 'NEW', name: '新节点', subtitle: '', runState: 'idle', trigger: '手动', ...seed } as CanvasNodeData,
    }])
    return id
  }, [setNodes])

  const connect = useCallback((from: string, to: string) => {
    setEdges(eds => addEdge({ id: `e${idRef.current++}`, source: from, target: to, markerEnd: { type: MarkerType.ArrowClosed } }, eds))
  }, [setEdges])

  /* 产物构造：计算（模板=表格 / 自定义=真实执行）、AI=建议文档 */
  const buildResult = useCallback((n: CanvasNode): { summary: string; result?: NodeResult } => {
    if (n.data.kind === 'calc') {
      const tpl = n.data.template
      if (tpl && !n.data.custom) {
        if (tpl === '首板列表') return { summary: '首板 18 只', result: { kind: 'table', title: '昨日首板列表（as_of=交易日）', cols: ['代码', '名称', '首板时间', '封单(亿)'], rows: [['000002', '万科A', '09:45', '0.8'], ['600048', '保利发展', '10:02', '0.6'], ['000926', '福星股份', '13:20', '0.9']], count: 18 } }
        if (tpl === '连板天数') return { summary: '2板+ 共 5 只', result: { kind: 'table', title: '连板统计（连板≥2）', cols: ['代码', '名称', '连板', '封单(亿)'], rows: [['600325', '中交地产', '3板', '2.1'], ['000965', '天保基建', '2板', '1.4'], ['600792', '中国武夷', '2板', '0.7']], count: 5 } }
        if (tpl === '量比快照') return { summary: '量比≥2 共 12 只', result: { kind: 'table', title: '量比快照（对5日均量）', cols: ['代码', '名称', '量比'], rows: [['000002', '万科A', '3.1'], ['600048', '保利发展', '2.8']], count: 12 } }
      }
      const code = (n.data.instruction ?? '').trim() || 'return { 提示: "写点代码并 return 结果" }'
      let output: string
      try {
        const fn = new Function('inputs', code)
        const out = fn({ 首板数: 18, 连板数: 5 })
        output = typeof out === 'object' ? JSON.stringify(out, null, 1) : String(out)
      } catch (e) {
        output = `⚠ ${e instanceof Error ? e.message : String(e)}`
      }
      const firstMeaning = output.split('\n').find(l => l.includes(':')) ?? output
      const summary = firstMeaning.replace(/["{}\s]/g, '').slice(0, 24)
      return { summary: summary ? `计算：${summary}` : '计算完成', result: { kind: 'console', code, output } }
    }
    if (n.id === 'news') return { summary: '地产强 · 消费弱', result: { kind: 'doc', title: '板块方向判断', items: [{ head: '地产 ★★★（看多）', body: '政策端持续加码，建材成交回暖，主线延续性强。' }, { head: '消费 ★（回避）', body: '数据不及预期，资金流出，短期无催化。' }] } }
    if (n.id === 'strat') return { summary: '2 条建议', result: { kind: 'doc', title: '今日候选建议', items: [{ head: 'BUY 平安地产 2000股 @12.34', body: '首板 + 板块强（新闻★★★）+ 量比 2.8 达标。' }, { head: '观望 万科A', body: '量比 1.9 未达 2.5 阈值，等回踩。' }] } }
    return { summary: '1 份结论', result: { kind: 'doc', title: '生成结论（示例）', items: [{ head: '结论', body: n.data.instruction?.slice(0, 40) || '按指令生成的判断……' }] } }
  }, [])

  const runOne = useCallback((id: string) => {
    const target = nodes.find(n => n.id === id)
    const dur = !target ? 700 : target.data.kind === 'ai' ? 1300
      : target.data.kind === 'human' ? 400
      : (target.data.template && !target.data.custom) ? 400 : 800
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, runState: 'running' } } : n)))
    setTimeout(() => {
      setNodes(nds => nds.map(n => {
        if (n.id !== id) return n
        if (n.data.kind === 'human') {
          setWsId(id)
          return { ...n, data: { ...n.data, runState: 'waiting', lastRun: '等待你的确认' } }
        }
        const built = buildResult(n)
        return { ...n, data: { ...n.data, runState: 'ok', lastRun: '刚刚 · 完成', lastOutput: built.summary, result: built.result } }
      }))
    }, dur)
  }, [nodes, setNodes, buildResult])

  const goHome = useCallback(() => {
    window.location.hash = ''
    window.location.reload()
  }, [])

  const reviewWaiterRef = useRef<((s: string) => void) | null>(null)

  const runAll = useCallback(async () => {
    if (running) return
    setRunning(true)
    const layers = topoLayers(nodes, edges)
    for (const layer of layers) {
      layer.forEach(id => update(id, { runState: 'running' }))
      const humanIds = layer.filter(id => nodes.find(n => n.id === id)?.data.kind === 'human')
      await new Promise(r => setTimeout(r, humanIds.length ? 400 : 650))
      for (const id of layer) {
        const n = nodes.find(x => x.id === id)
        if (!n) continue
        if (n.data.kind === 'human') {
          update(id, { runState: 'waiting', lastRun: '等待你的确认' })
          setWsId(id)
          say('sys', `「${n.data.name}」等你处理：整图已暂停，请在弹出的工作台里确认/否决。`)
          await new Promise<string>(res => { reviewWaiterRef.current = res })
        } else {
          const built = buildResult(n)
          update(id, { runState: 'ok', lastRun: '刚刚 · 完成', lastOutput: built.summary, result: built.result })
        }
      }
    }
    setRunning(false)
    say('sys', '整图运行完成：产出已入资产库（🔒 挂在各节点最近运行下）。')
  }, [nodes, edges, running, update, buildResult, say])

  const completeReview = useCallback((id: string, summary: string) => {
    update(id, { runState: 'ok', lastRun: '刚刚 · 你已处理', lastOutput: summary, result: { kind: 'form', summary } })
    say('sys', `复核完成：${summary}`)
    if (reviewWaiterRef.current) {
      reviewWaiterRef.current(summary)
      reviewWaiterRef.current = null
    }
  }, [update, say])

  const autoLayout = useCallback(() => {
    const layers = topoLayers(nodes, edges)
    const byId = new Map(nodes.map(n => [n.id, n]))
    const next = new Map(nodes.map(n => [n.id, n]))
    layers.forEach((layer, depth) => layer.forEach((id, idx) => {
      const n = byId.get(id)
      if (n) next.set(id, { ...n, position: { x: 40 + depth * 360, y: 50 + idx * 165 } })
    }))
    setNodes(Array.from(next.values()))
  }, [nodes, edges, setNodes])

  const onNodeClick = useCallback((_: unknown, node: CanvasNode) => setWsId(node.id), [])

  const applyThreshold = useCallback((v: string) => {
    const newInstr = `融合三路输入：连板≥2 优先，量比≥${v}；剔除 ST/次新；输出候选与理由。`
    if (aimMode === 'confirm') {
      update('strat', { pending: true, instruction: newInstr })
      say('sys', `已生成提案（量比 → ${v}）：节点亮 ✦，确认后写入草稿。`)
    } else if (aimMode === 'full') {
      update('strat', { instruction: newInstr })
      say('sys', `已直接写入草稿（可回滚）：量比 → ${v}`)
    } else {
      update('strat', { instruction: newInstr })
      say('sys', `自主模式：已写入草稿（量比 → ${v}），正在发起近 5 日回测…`)
      setTimeout(() => say('sys', '回测汇总：假信号 3→1，候选 -18% ✅ 建议保留'), 900)
    }
  }, [aimMode, update, say])

  const send = useCallback(() => {
    const text = input.trim()
    if (!text) return
    setInput('')
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])
    if (/搭|建|生成|设计/.test(text)) {
      const theme = /尾盘/.test(text) ? '尾盘' : /首板|接力/.test(text) ? '首板' : '示例'
      const base = { x: 1140, y: 40 }
      const a = addNode('calc', { x: base.x, y: base.y }, { code: 'POOL', name: `${theme}候选池`, subtitle: TEMPLATES['量比快照'].subtitle, template: '量比快照' })
      const b = addNode('ai', { x: base.x, y: base.y + 170 }, { code: 'SENT', name: '情绪/新闻', subtitle: '搜新闻判方向', instruction: '搜索当日新闻，判断板块情绪。', tools: ['联网搜索'] })
      const c = addNode('ai', { x: base.x + 360, y: base.y + 85 }, { code: 'STG', name: `${theme}策略`, subtitle: '融合两路输入', instruction: `融合候选池与情绪，输出${theme}买入候选与理由。` })
      const d = addNode('human', { x: base.x + 720, y: base.y + 85 }, { code: 'CHK', name: '人工复核', subtitle: '确认/否决' })
      connect(a, c); connect(b, c); connect(c, d)
      say('ai', `已生成 4 个节点（⚙️${theme}候选池 + ✨情绪/新闻 → 汇合 → ✨${theme}策略 → 👤人工复核）。连线可手动调整，单击节点管理。`)
      return
    }
    if (/量比|阈值/.test(text)) {
      setChat(c => [...c, { role: 'ai', text: '近 5 日对比显示 2.2 多 3 次假信号，建议 2.5。要验证吗？', choices: ['直接改 2.5', '先回测近5日', '维持 2.2'] }])
      return
    }
    if (/回测|测试|验证/.test(text)) {
      say('sys', '已发起回测（演示）：近 5 日 × 当前草稿 vs 上一发布版，完成后在节点「历史/对比」查看。')
      return
    }
    if (text.startsWith('@')) {
      const name = text.slice(1, 5)
      say('ai', `看了「${name}…」节点：指令与契约没发现明显问题。要调整阈值/口径可以直接说，例如"@首板策略 量比改 2.5"。`)
      return
    }
    say('ai', `（${model} 演示应答）我能：帮你搭图、@节点修改、调参数、发起回测。试试"帮我搭一个尾盘选股系统"。`)
  }, [input, addNode, connect, say, model])

  const pickChoice = useCallback((text: string) => {
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])
    if (text.includes('直接改')) applyThreshold('2.5')
    else if (text.includes('回测')) say('sys', '已发起近 5 日回测（运行 #46~#55），完成后在「对比」里看结论。')
    else say('ai', '好，维持 2.2 不动。')
  }, [applyThreshold, say])

  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number } | null>(null)
  const onPaneContextMenu = useCallback((e: MouseEvent | React.MouseEvent) => {
    e.preventDefault()
    const me = e as unknown as globalThis.MouseEvent
    setPaneMenu({ x: me.clientX, y: me.clientY })
  }, [])

  const nodeTypes = useMemo<NodeTypes>(() => ({ stage: StageNode as never }), [])
  const api = useMemo<NodeApi>(() => ({ update, remove, runOne, completeReview, addNode, connect, say }), [update, remove, runOne, completeReview, addNode, connect, say])

  const pickType = (item: typeof TYPE_ITEMS[number]) => {
    if (item.kind === 'calc') {
      setTplPicker(true) // 计算类型 → 第二层：模板库
    } else {
      addNode(item.kind, undefined, item.seed)
    }
    setPaletteOpen(false)
    setPaneMenu(null)
  }
  const pickTemplate = (seed: Partial<CanvasNodeData>) => {
    addNode('calc', undefined, seed)
    setTplPicker(false)
  }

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
          <span className="cv-tabs"><span>概览</span><span>策略</span><span className="on">画布</span><span>运行记录</span><span>发布</span></span>
          <span style={{ flex: 1 }} />
          <div style={{ position: 'relative' }}>
            <button className="cv-tool" onClick={() => setPaletteOpen(o => !o)}>＋ 节点 ▾</button>
            {paletteOpen && (
              <div className="cv-palette">
                {TYPE_ITEMS.map(item => (
                  <button key={item.kind} onClick={() => pickType(item)}>
                    <b>{item.label}</b><small style={{ display: 'block', fontWeight: 400, color: '#8293a8', fontSize: 10.5 }}>{item.desc}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="cv-tool" onClick={autoLayout}>⟲ 整理</button>
          <button className="cv-tool cv-run" onClick={runAll} disabled={running}>{running ? '⏳ 运行中…' : '▶ 整图运行'}</button>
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
                  <button key={item.kind} onClick={() => pickType(item)}>
                    <b>{item.label}</b><small style={{ display: 'block', fontWeight: 400, color: '#8293a8', fontSize: 10.5 }}>{item.desc}</small>
                  </button>
                ))}
              </div>
            )}

            {tplPicker && (
              <div className="cv-tplpicker">
                <div className="cv-ws-head" style={{ borderTopColor: KINDS.calc.color }}>
                  <span style={{ padding: '2px 8px', borderRadius: 5, color: '#fff', background: KINDS.calc.color, fontWeight: 800, fontSize: 11 }}>⚙️ 计算</span>
                  <b style={{ fontSize: 13 }}>新建计算节点 —— 从哪开始？</b>
                  <span style={{ flex: 1 }} />
                  <button className="cv-ws-close" onClick={() => setTplPicker(false)}>✕</button>
                </div>
                <div className="cv-ws-body">
                  <input className="cv-tpl-search" placeholder="🔍 搜索模板…（首板 / 连板 / 量比 / 龙虎榜 / 北向…）" />
                  <div className="cv-tpl-grid">
                    {TEMPLATE_CARDS.map(t => (
                      <button key={t.name} className="cv-tpl-card" onClick={() => pickTemplate(TEMPLATE_SEEDS[t.name])}>
                        <b>{t.name}</b>
                        <small>{t.desc}</small>
                        <small style={{ color: KINDS.calc.color }}>官方口径 · 源码可看</small>
                      </button>
                    ))}
                  </div>
                  <button className="cv-tpl-blank" onClick={() => pickTemplate(BLANK_CALC_SEED)}>
                    <b>空白 —— 写我的代码</b>
                    <small>inputs = 上游输入 · 确定性 · 禁网 · 免费秒出</small>
                  </button>
                </div>
              </div>
            )}

            {wsId && nodes.some(n => n.id === wsId) && (
              <NodeWorkspace
                node={nodes.find(n => n.id === wsId)!}
                api={api}
                onClose={() => setWsId(null)}
              />
            )}

            <div className="cv-hint">
              三种节点：<b>⚙️计算</b>（确定性·模板/代码）· <b>✨AI</b>（判断·可带工具）· <b>👤人工</b>（拍板·阻塞等你）｜单击管理 · 右键新建 · Delete 删线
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
                placeholder="输入你的想法…（帮我搭一个尾盘选股系统 / @首板策略 量比改 2.5）"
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
