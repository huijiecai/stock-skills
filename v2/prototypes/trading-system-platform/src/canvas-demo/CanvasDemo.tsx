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

type CanvasNodeData = {
  kind: Kind
  code: string
  name: string
  subtitle: string
  instruction?: string
  runState: RunState
  lastRun?: string
  expanded: boolean
  pending?: boolean
  trigger?: string
}
type CanvasNode = Node<CanvasNodeData, 'stage'>

type NodeApi = {
  update: (id: string, patch: Partial<CanvasNodeData>) => void
  remove: (id: string) => void
  runOne: (id: string) => void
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

        {data.expanded && (
          <div style={{ marginTop: 8, borderTop: '1px dashed #e5e8ee', paddingTop: 8 }}>
            {data.kind === 'data' ? (
              <label style={{ fontSize: 11, color: '#566374' }}>
                数据集绑定
                <div style={{ marginTop: 4, padding: '6px 9px', border: '1px solid #cbd3df', borderRadius: 7, fontSize: 11.5 }}>
                  {data.subtitle.replace('数据集：', '')} · as_of=交易日
                </div>
              </label>
            ) : (
              <label style={{ fontSize: 11, color: '#566374', display: 'block' }}>
                指令（改即存修订）
                <textarea
                  value={data.instruction ?? ''}
                  onChange={e => api.update(id, { instruction: e.target.value })}
                  rows={3}
                  style={{ width: '100%', marginTop: 4, padding: '6px 9px', border: '1px solid #cbd3df', borderRadius: 7, fontSize: 11.5, lineHeight: 1.5, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }}
                />
              </label>
            )}
            <div style={{ fontSize: 10.5, color: '#8293a8', marginTop: 6 }}>触发：{data.trigger ?? '手动'}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
              <button className="cv-mini-btn" onClick={() => api.runOne(id)}>▶ 运行此节点</button>
              <button className="cv-mini-btn">运行记录</button>
              <button className="cv-mini-btn">历史/对比</button>
              <span style={{ flex: 1 }} />
              <button className="cv-mini-btn" onClick={() => api.update(id, { expanded: false })}>收起 ✕</button>
            </div>
          </div>
        )}
        {!data.expanded && <div style={{ fontSize: 10, color: '#b7c2d2', marginTop: 6 }}>单击展开编辑</div>}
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
      script: { subtitle: '你的代码 · 确定性计算', instruction: '# 输入：上游 outputs\n# 输出：命名产物\n' },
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

  const runOne = useCallback((id: string) => {
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, runState: 'running' } } : n)))
    setTimeout(() => {
      setNodes(nds => nds.map(n => {
        if (n.id !== id) return n
        const isHuman = n.data.kind === 'human'
        return { ...n, data: { ...n.data, runState: isHuman ? 'waiting' : 'ok', lastRun: isHuman ? n.data.lastRun : '刚刚 · 完成' } }
      }))
    }, 700)
  }, [setNodes])

  const runAll = useCallback(async () => {
    if (running) return
    setRunning(true)
    const layers = topoLayers(nodes, edges)
    for (const layer of layers) {
      layer.forEach(id => update(id, { runState: 'running' }))
      await new Promise(r => setTimeout(r, 650))
      layer.forEach(id => {
        const n = nodes.find(x => x.id === id)
        if (!n) return
        update(id, {
          runState: n.data.kind === 'human' ? 'waiting' : 'ok',
          lastRun: n.data.kind === 'human' ? n.data.lastRun : (n.data.name === '首板策略' ? '刚刚 · 2 条建议' : '刚刚 · 完成'),
        })
      })
    }
    setRunning(false)
  }, [nodes, edges, running, update])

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

  /* 单击节点 = 选中并展开；点别的节点自动收起（保持画面干净） */
  const onNodeClick = useCallback((_: unknown, node: CanvasNode) => {
    setNodes(nds => nds.map(n => (n.id === node.id
      ? { ...n, data: { ...n.data, expanded: !n.data.expanded } }
      : (n.data.expanded ? { ...n, data: { ...n.data, expanded: false } } : n))))
  }, [setNodes])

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
  const api = useMemo<NodeApi>(() => ({ update, remove, runOne, addNode, connect, say }), [update, remove, runOne, addNode, connect, say])

  return (
    <NodeApiContext.Provider value={api}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#f7f9fc' }}>
        <div className="cv-topbar">
          <a className="cv-back" href="#">← 原型</a>
          <b style={{ marginLeft: 10 }}>验法 · 首板接力 <span style={{ color: '#8293a8', fontWeight: 400 }}>v3 · 草稿</span></b>
          <span className="cv-tabs"><span>概览</span><span className="on">画布</span><span>运行记录</span><span>发布</span></span>
          <span style={{ flex: 1 }} />
          <button className="cv-tool" onClick={autoLayout}>⟲ 自动整理</button>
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

            <div className="cv-hint">
              单击节点展开编辑 · 从●端口拉线 · <b>右键空白新建节点</b> · 🗑 删节点 · 点选连线后 Delete 删线 · 空格拖拽平移
            </div>
          </div>

          {/* AI 设计者 */}
          <div className="cv-ai">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b>✦ AI 设计者</b>
              <span style={{ flex: 1 }} />
              <select className="cv-model" value={model} onChange={e => setModel(e.target.value)}>
                <option>GLM-4.7</option>
                <option>GLM-4.7-Air</option>
                <option>GPT-5.3</option>
                <option>Claude-Sonnet</option>
              </select>
            </div>
            <div style={{ fontSize: 10.5, color: '#8293a8', marginTop: 2 }}>常驻 · 看着整张画布 · 模型可换</div>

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

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="cv-chat-input"
                value={input}
                placeholder="说点什么… 回车发送，@节点名 引用"
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') send() }}
              />
              <button className="cv-tool" onClick={send}>发送</button>
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
              {([['confirm', '🛡 确认'], ['full', '⚡ 完全访问'], ['auto', '🚀 自主']] as [AimMode, string][]).map(([m, label]) => (
                <button key={m} className="cv-mode" data-on={aimMode === m} onClick={() => setAimMode(m)}>{label}</button>
              ))}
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
