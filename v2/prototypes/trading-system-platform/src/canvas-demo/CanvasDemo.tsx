import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap,
  addEdge, useEdgesState, useNodesState, Handle, Position, MarkerType,
  type Edge, type Node, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './canvas.css'

/**
 * 画布 Demo（可交互版 v2）：
 * - 入口：原型页右下角「🎨 画布」浮钮 ↔ 画布页左上角「← 原型」
 * - 单击节点即展开原地编辑（不用知道"双击"）；🗑 删除节点（连线自动清）
 * - 右键画布空白处 = 新建菜单（LIBLIB 式）；Delete 键删所选
 * - 对话框真实可用：输入回车发送，"帮我搭…"会在画布上真生成节点
 * - AI 面板：三档权限（带说明文字）+ 模型选择（演示）
 */

type Kind = 'data' | 'script' | 'ai' | 'human'
type RunState = 'idle' | 'running' | 'ok' | 'failed' | 'waiting'
type AimMode = 'confirm' | 'full' | 'auto'

const KINDS: Record<Kind, { zh: string; icon: string; color: string; soft: string }> = {
  data: { zh: '数据', icon: '📈', color: '#64748b', soft: '#eef1f5' },
  script: { zh: '脚本', icon: '📜', color: '#6d3fc0', soft: '#f1ebfd' },
  ai: { zh: 'AI', icon: '✨', color: '#2457d6', soft: '#eaf0ff' },
  human: { zh: '人工', icon: '👤', color: '#c2701d', soft: '#fff4e3' },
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
  runState: RunState
  lastRun?: string
  lastOutput?: string
  result?: NodeResult
  expanded: boolean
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
  { id: 'scn', type: 'stage', position: { x: 40, y: 60 }, data: { kind: 'data', code: 'SCN', name: '昨日首板', subtitle: '数据集：首板列表', runState: 'ok', lastRun: '11-02 08:30 · 18 只', expanded: false, trigger: '定时 08:30' } },
  { id: 'lb', type: 'stage', position: { x: 40, y: 230 }, data: { kind: 'data', code: 'LB', name: '连板计算', subtitle: '数据集：连板≥2', runState: 'ok', lastRun: '11-02 08:30 · 5 只', expanded: false, trigger: '定时 08:30' } },
  { id: 'news', type: 'stage', position: { x: 40, y: 400 }, data: { kind: 'ai', code: 'NWS', name: '新闻方向', subtitle: '搜新闻 → 判板块预期', instruction: '搜索近 24 小时财经新闻，判断哪些板块有持续性预期。', runState: 'ok', lastRun: '11-02 08:35 · 地产强', expanded: false, trigger: '定时 08:35' } },
  { id: 'strat', type: 'stage', position: { x: 400, y: 230 }, data: { kind: 'ai', code: 'STRAT', name: '首板策略', subtitle: '融合三路输入出候选', instruction: '融合三路输入：连板≥2 优先，量比≥2.2；剔除 ST/次新；输出候选与理由。', runState: 'ok', lastRun: '11-02 09:35 · 2 条建议', expanded: false, trigger: '汇合：全部必需上游完成' } },
  { id: 'rvw', type: 'stage', position: { x: 760, y: 230 }, data: { kind: 'human', code: 'RVW', name: '复核', subtitle: '确认 / 否决建议', instruction: '逐条确认或否决建议，写一句理由。', runState: 'idle', expanded: false, trigger: '上游完成后等你' } },
]

const initialEdges: Edge[] = [
  { id: 'e1', source: 'scn', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e2', source: 'lb', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e3', source: 'news', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e4', source: 'strat', target: 'rvw', markerEnd: { type: MarkerType.ArrowClosed } },
]

/* ───────── 节点管理的演示数据（执行记录 / 版本历史） ───────── */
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

/* ───────── 节点卡片 ───────── */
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

/* ───────── 最新产物的富展示（按类型渲染） ───────── */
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
        <b style={{ fontSize: 12 }}>脚本试跑</b>
        <pre className="cv-console cv-mono">{`> 执行你的代码…\n${r.code}\n──────────\n${r.output}`}</pre>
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

/* ───────── 节点管理工作台（点击节点弹出；新节点=同样的界面，空态） ───────── */
function NodeWorkspace({ node, api, onClose }: { node: CanvasNode; api: NodeApi; onClose: () => void }) {
  const [tab, setTab] = useState<'config' | 'runs' | 'history'>('config')
  const d = node.data
  const k = KINDS[d.kind]
  const runs = RUNS_MOCK[node.id] ?? []
  const vers = VERS_MOCK[node.id] ?? [{ rev: 'r1 · 当前草稿', when: '刚刚', note: '初始创建（新节点）', cur: true }]

  const waiting = d.kind === 'human' && d.runState === 'waiting'
  const [picks, setPicks] = useState<Record<string, 'ok' | 'no'>>({ 'BUY 平安地产 2000股@12.34': 'ok', '观望 万科A（量比不足）': 'ok' })
  const [reason, setReason] = useState('')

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
        <button className="cv-tool" onClick={() => api.runOne(node.id)}>▶ 运行此节点</button>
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

          {d.kind === 'data' && (
            <>
              <label className="cv-field">数据集（as_of=交易日，回测自动锚定）
                <select value={d.subtitle.replace('数据集：', '')} onChange={e => api.update(node.id, { subtitle: `数据集：${e.target.value}` })}>
                  <option>首板列表</option><option>连板天数</option><option>量比快照</option><option>自定义…</option>
                </select>
              </label>
              <label className="cv-field">过滤条件（演示：改数字立即影响预览行数）
                <input value={d.instruction ?? '连板≥2'} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div className="cv-preview">
                <b style={{ fontSize: 11.5 }}>{d.subtitle.replace('数据集：', '')} · 预览</b>
                <table className="cv-table">
                  <tr><th>代码</th><th>名称</th><th>值</th></tr>
                  <tr><td className="cv-mono">600325</td><td>中交地产</td><td>3.2</td></tr>
                  <tr><td className="cv-mono">000965</td><td>天保基建</td><td>2.8</td></tr>
                </table>
                <div style={{ fontSize: 10.5, color: '#8293a8' }}>
                  命中 {String((d.instruction ?? '连板≥2').match(/\d+/)?.[0] ?? 2) >= '3' ? 1 : 5} 只（阈值调高→变少）
                </div>
              </div>
            </>
          )}

          {d.kind === 'script' && (
            <>
              <label className="cv-field">脚本（确定性 · 禁网 · 代码冻结进修订；inputs=上游输入）
                <textarea rows={6} className="cv-mono cv-code" value={d.instruction ?? ''} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div>
                <button className="cv-tool cv-run" onClick={() => { api.runOne(node.id); setTab('runs') }}>▶ 试跑（真实执行）</button>
              </div>
            </>
          )}

          {d.kind === 'ai' && (
            <>
              <label className="cv-field">指令（AI 判断逻辑；改即存修订）
                <textarea rows={4} value={d.instruction ?? ''} onChange={e => api.update(node.id, { instruction: e.target.value })} />
              </label>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                输入引用（=画布连线）
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, fontWeight: 400 }}>
                  <span className="cv-ref">📈 昨日首板 ✓</span>
                  <span className="cv-ref">📈 连板计算 ✓</span>
                  <span className="cv-ref">✨ 新闻方向 ✓</span>
                  <span className="cv-ref" style={{ opacity: .55 }}>＋ 引用数据集</span>
                </div>
              </div>
              <div>
                <button className="cv-tool cv-run" onClick={() => { api.runOne(node.id); setTab('runs') }}>✨ 生成（看结果）</button>
                <span style={{ fontSize: 10.5, color: '#9aa7b8', marginLeft: 8 }}>结果可「重新生成」</span>
              </div>
            </>
          )}

          {d.kind === 'human' && (
            <>
              <div className="cv-field" style={{ fontWeight: 700, fontSize: 11, color: '#566374' }}>
                运行时表单设计（人工节点不是写指令，是设计“运行时要回答什么"）
                <div style={{ display: 'grid', gap: 6, marginTop: 4, fontWeight: 400 }}>
                  <div className="cv-form-row">对每条建议：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>确认 / 否决</span></div>
                  <div className="cv-form-row">理由：<span style={{ flex: 1 }} /><span style={{ color: '#8293a8' }}>文本</span></div>
                  <button className="cv-mini-btn" style={{ justifySelf: 'start' }}>＋ 添加问题</button>
                </div>
              </div>
              <div style={{ fontSize: 10.5, color: '#9aa7b8' }}>整图运行到此节点会暂停，按此表单等你填写后继续。</div>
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
            <div className="cv-empty">从未运行——配置好后点右上「▶ 运行此节点」，或等计划触发。每次运行封存完整档案（输入快照+产物+过程）。</div>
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

type Msg = { role: 'user' | 'ai' | 'sys'; text: string; choices?: string[] }

function CanvasDemoInner() {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges)
  const [running, setRunning] = useState(false)
  const [aimMode, setAimMode] = useState<AimMode>('confirm')
  const [model, setModel] = useState('GLM-4.7')
  const [input, setInput] = useState('')
  const idRef = useRef(1)
  const [chat, setChat] = useState<Msg[]>([
    { role: 'sys', text: `AI 设计者 · 看着整张画布。我能：帮你搭图（"帮我搭一个尾盘选股系统"）、@节点 修改、调参数、发起回测。` },
  ])

  const say = useCallback((role: 'ai' | 'sys', text: string) => {
    setChat(c => [...c, { role, text }])
  }, [])

  const update = useCallback((id: string, patch: Partial<CanvasNodeData>) => {
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)))
  }, [setNodes])

  const remove = useCallback((id: string) => {
    setNodes(nds => nds.filter(n => n.id !== id))
    setEdges(eds => eds.filter(e => e.source !== id && e.target !== id))
  }, [setNodes, setEdges])

  const addNode = useCallback((kind: Kind, at?: { x: number; y: number }, seed?: Partial<CanvasNodeData>) => {
    const id = `n${idRef.current++}`
    const k = KINDS[kind]
    const defaults: Record<Kind, Partial<CanvasNodeData>> = {
      data: { subtitle: '数据集：选择或新建' },
      script: { subtitle: '你的代码 · 确定性计算', instruction: '// 输入：inputs.首板数 / inputs.连板数\n// 输出：return 一个对象\nreturn { 强度TOP: \'中交地产\', 分值: 9.87 }' },
      ai: { subtitle: '提示词 + 上游输入', instruction: '' },
      human: { subtitle: '运行时你填写', instruction: '' },
    }
    setNodes(nds => [...nds, {
      id, type: 'stage',
      position: at ?? { x: 140 + ((idRef.current * 70) % 360), y: 560 + ((idRef.current * 40) % 90) },
      data: { kind, code: 'NEW', name: `新${k.zh}节点`, runState: 'idle', expanded: true, trigger: '手动', ...defaults[kind], ...seed } as CanvasNodeData,
    }])
    return id
  }, [setNodes])

  const connect = useCallback((from: string, to: string) => {
    setEdges(eds => addEdge({ id: `e${idRef.current++}`, source: from, target: to, markerEnd: { type: MarkerType.ArrowClosed } }, eds))
  }, [setEdges])

  /* 各类型专属的产物构造：数据=表格，脚本=真执行的控制台输出，AI=结构化文档 */
  const buildResult = useCallback((n: CanvasNode): { summary: string; result?: NodeResult } => {
    if (n.id === 'scn') return { summary: '首板 18 只', result: { kind: 'table', title: '昨日首板列表（as_of=交易日）', cols: ['代码', '名称', '首板时间', '封单(亿)'], rows: [['000002', '万科A', '09:45', '0.8'], ['600048', '保利发展', '10:02', '0.6'], ['000926', '福星股份', '13:20', '0.9']], count: 18 } }
    if (n.id === 'lb') return { summary: '2板+ 共 5 只', result: { kind: 'table', title: '连板统计（连板≥2）', cols: ['代码', '名称', '连板', '封单(亿)'], rows: [['600325', '中交地产', '3板', '2.1'], ['000965', '天保基建', '2板', '1.4'], ['600792', '中国武夷', '2板', '0.7']], count: 5 } }
    if (n.id === 'news') return { summary: '地产强 · 消费弱', result: { kind: 'doc', title: '板块方向判断', items: [{ head: '地产 ★★★（看多）', body: '政策端持续加码，建材成交回暖，主线延续性强。' }, { head: '消费 ★（回避）', body: '数据不及预期，资金流出，短期无催化。' }] } }
    if (n.id === 'strat') return { summary: '2 条建议', result: { kind: 'doc', title: '今日候选建议', items: [{ head: 'BUY 平安地产 2000股 @12.34', body: '首板+板块强（新闻★★★）+ 量比 2.8 达标。' }, { head: '观望 万科A', body: '量比 1.9 未达 2.5 阈值，等回踩。' }] } }
    switch (n.data.kind) {
      case 'data': return { summary: '数据集已就绪', result: { kind: 'table', title: `${n.data.subtitle}（预览）`, cols: ['代码', '名称', '值'], rows: [['000001', '示例A', '—'], ['600000', '示例B', '—']], count: 3 } }
      case 'script': {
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
      case 'ai': return { summary: '1 份结论', result: { kind: 'doc', title: '生成结论（示例）', items: [{ head: '结论', body: n.data.instruction?.slice(0, 40) || '按指令生成的判断……' }] } }
      default: return { summary: '' }
    }
  }, [])

  const runOne = useCallback((id: string) => {
    const target = nodes.find(n => n.id === id)
    const dur = !target ? 700 : { data: 500, script: 800, ai: 1300, human: 400 }[target.data.kind]
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, runState: 'running' } } : n)))
    setTimeout(() => {
      setNodes(nds => nds.map(n => {
        if (n.id !== id) return n
        if (n.data.kind === 'human') {
          setWsId(id) // 打开管理工作台 = 运行时表单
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

  /* 单击节点 = 打开管理工作台（LIBLIB：默认紧凑，点击后管理） */
  const [wsId, setWsId] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const onNodeClick = useCallback((_: unknown, node: CanvasNode) => {
    setWsId(node.id)
  }, [])

  /* AI 应用提案：三档权限的差异 */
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

  /* 演示级 AI 应答：关键词驱动，能真实操作画布 */
  const send = useCallback(() => {
    const text = input.trim()
    if (!text) return
    setInput('')
    setChat(c => [...c.map(m => ({ ...m, choices: undefined })), { role: 'user', text }])

    if (/搭|建|生成|设计/.test(text)) {
      const theme = /尾盘/.test(text) ? '尾盘' : /首板|接力/.test(text) ? '首板' : '示例'
      const base = { x: 1140, y: 40 }
      const a = addNode('data', { x: base.x, y: base.y }, { code: 'POOL', name: `${theme}候选池`, subtitle: '数据集：当日筛选' })
      const b = addNode('ai', { x: base.x, y: base.y + 170 }, { code: 'SENT', name: '情绪/新闻', subtitle: '搜新闻判方向', instruction: '搜索当日新闻，判断板块情绪。' })
      const c = addNode('ai', { x: base.x + 360, y: base.y + 85 }, { code: 'STG', name: `${theme}策略`, subtitle: '融合两路输入', instruction: `融合候选池与情绪，输出${theme}买入候选与理由。` })
      const d = addNode('human', { x: base.x + 720, y: base.y + 85 }, { code: 'CHK', name: '人工复核', subtitle: '确认/否决' })
      connect(a, c); connect(b, c); connect(c, d)
      say('ai', `已生成 4 个节点（${theme}候选池 → 情绪/新闻 → 汇合 → ${theme}策略 → 人工复核）。连线可手动调整，双击/单击节点改指令。`)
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

  /* 右键画布空白 → 新建菜单 */
  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number } | null>(null)
  const onPaneContextMenu = useCallback((e: MouseEvent | React.MouseEvent) => {
    e.preventDefault()
    const me = e as unknown as globalThis.MouseEvent
    setPaneMenu({ x: me.clientX, y: me.clientY })
  }, [])

  const nodeTypes = useMemo<NodeTypes>(() => ({ stage: StageNode as never }), [])
  const api = useMemo<NodeApi>(() => ({ update, remove, runOne, completeReview, addNode, connect, say }), [update, remove, runOne, completeReview, addNode, connect, say])

  return (
    <NodeApiContext.Provider value={api}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#f7f9fc' }}>
        {/* 产品壳：与原原型同一套头部/上下文条/工作区标签（复用 prototype.css） */}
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
                {(Object.keys(KINDS) as Kind[]).map(kk => (
                  <button key={kk} onClick={() => { addNode(kk); setPaletteOpen(false) }}>
                    {KINDS[kk].icon} 新建{KINDS[kk].zh}节点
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
                {(Object.keys(KINDS) as Kind[]).map(kk => (
                  <button key={kk} onClick={() => { addNode(kk); setPaneMenu(null) }}>
                    {KINDS[kk].icon} 新建{KINDS[kk].zh}节点
                  </button>
                ))}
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
              <b>单击节点 → 管理（配置/执行记录/历史）</b> · 从●端口拉线 · 右键空白新建 · 🗑 删节点 · Delete 删线 · 空格平移
            </div>
          </div>

          {/* AI 设计者 */}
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
                <select
                  className="cv-inbar-select"
                  value={aimMode}
                  onChange={e => setAimMode(e.target.value as AimMode)}
                  title="权限模式"
                >
                  <option value="confirm">🛡 确认模式</option>
                  <option value="full">⚡ 完全访问</option>
                  <option value="auto">🚀 自主模式</option>
                </select>
                <select className="cv-inbar-select" value={model} onChange={e => setModel(e.target.value)} title="模型">
                  <option>GLM-4.7</option>
                  <option>GLM-4.7-Air</option>
                  <option>GPT-5.3</option>
                  <option>Claude-Sonnet</option>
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
