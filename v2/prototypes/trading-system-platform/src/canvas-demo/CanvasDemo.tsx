import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap,
  addEdge, useNodesState, useEdgesState, Handle, Position, MarkerType,
  type Connection, type Edge, type Node, type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './canvas.css'

/**
 * 画布 Demo（草案 v3 的可交互版）：
 * - 无限画布：拖节点 / 拉线连接 / 缩放平移 / 框选 / Delete 删除
 * - 四种节点：📈数据 📜脚本 ✨AI 👤人工（按"谁执行"分）
 * - 双击节点原地展开编辑（LIBLIB 式），右侧 AI 设计者常驻（三档权限 + 选择题）
 * - ▶ 整图运行 = 拓扑顺序点亮状态灯；👤人工节点停在"等你"
 */

type Kind = 'data' | 'script' | 'ai' | 'human'
type RunState = 'idle' | 'running' | 'ok' | 'failed' | 'waiting'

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

const initialNodes: CanvasNode[] = [
  {
    id: 'scn', type: 'stage', position: { x: 40, y: 60 }, data: {
      kind: 'data', code: 'SCN', name: '昨日首板', subtitle: '数据集：首板列表',
      runState: 'ok', lastRun: '11-02 08:30 · 18 只', expanded: false, trigger: '定时 08:30',
    },
  },
  {
    id: 'lb', type: 'stage', position: { x: 40, y: 230 }, data: {
      kind: 'data', code: 'LB', name: '连板计算', subtitle: '数据集：连板≥2',
      runState: 'ok', lastRun: '11-02 08:30 · 5 只', expanded: false, trigger: '定时 08:30',
    },
  },
  {
    id: 'news', type: 'stage', position: { x: 40, y: 400 }, data: {
      kind: 'ai', code: 'NWS', name: '新闻方向', subtitle: '搜新闻 → 判板块预期',
      instruction: '搜索近 24 小时财经新闻，判断哪些板块有持续性预期，输出方向与理由。',
      runState: 'ok', lastRun: '11-02 08:35 · 地产强', expanded: false, trigger: '定时 08:35',
    },
  },
  {
    id: 'strat', type: 'stage', position: { x: 400, y: 230 }, data: {
      kind: 'ai', code: 'STRAT', name: '首板策略', subtitle: '融合三路输入出候选',
      instruction: '融合三路输入：连板≥2 优先，量比≥2.2；剔除 ST/次新；输出候选与理由。',
      runState: 'ok', lastRun: '11-02 09:35 · 2 条建议', expanded: false,
      trigger: '汇合：全部必需上游完成',
    },
  },
  {
    id: 'rvw', type: 'stage', position: { x: 760, y: 230 }, data: {
      kind: 'human', code: 'RVW', name: '复核', subtitle: '确认 / 否决建议',
      instruction: '逐条确认或否决建议，写一句理由。',
      runState: 'idle', expanded: false, trigger: '上游完成后等你',
    },
  },
]

const initialEdges: Edge[] = [
  { id: 'e1', source: 'scn', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e2', source: 'lb', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e3', source: 'news', target: 'strat', markerEnd: { type: MarkerType.ArrowClosed } },
  { id: 'e4', source: 'strat', target: 'rvw', markerEnd: { type: MarkerType.ArrowClosed } },
]

/* ───────── 节点卡片 ───────── */
function StageNode({ id, data, selected }: { id: string; data: CanvasNodeData; selected?: boolean }) {
  const { updateNodeData } = useUpdateNodeData()
  const k = KINDS[data.kind]
  const light = RUN_LIGHT[data.runState]

  return (
    <div
      onDoubleClick={() => updateNodeData(id, { expanded: !data.expanded })}
      style={{
        minWidth: 216, maxWidth: 300, borderRadius: 10, background: '#fff',
        border: selected ? `2px solid ${k.color}` : '1px solid #dce3ee',
        borderTop: `4px solid ${k.color}`,
        boxShadow: selected ? `0 8px 22px ${k.color}26` : '0 4px 14px rgba(22,32,43,.07)',
        fontFamily: 'inherit', cursor: 'grab',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: k.color }} />
      <div style={{ padding: '9px 12px 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
          <span style={{ padding: '1px 7px', borderRadius: 5, color: '#fff', background: k.color, fontWeight: 800 }}>
            {k.icon} {k.zh}
          </span>
          <span className="cv-mono" style={{ color: '#8293a8' }}>{data.code}</span>
          <span style={{ flex: 1 }} />
          {data.pending && (
            <span style={{ padding: '1px 7px', borderRadius: 5, fontSize: 10, fontWeight: 800, color: '#c2701d', background: '#fff4e3' }}>
              待确认 ✦
            </span>
          )}
          <span title={light.label} style={{
            width: 9, height: 9, borderRadius: '50%', background: light.color,
            boxShadow: data.runState === 'running' ? `0 0 0 4px ${light.color}33` : undefined,
          }} />
        </div>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginTop: 5 }}>{data.name}</div>
        <div style={{ fontSize: 11, color: '#8293a8', marginTop: 2 }}>{data.subtitle}</div>
        {data.lastRun && (
          <div style={{ fontSize: 10.5, color: '#566374', marginTop: 4 }}>上次：{data.lastRun}</div>
        )}

        {data.expanded && (
          <div style={{ marginTop: 8, borderTop: '1px dashed #e5e8ee', paddingTop: 8 }} onDoubleClick={e => e.stopPropagation()}>
            {data.kind === 'data' ? (
              <label style={{ fontSize: 11, color: '#566374' }}>
                数据集绑定
                <div style={{ marginTop: 4, padding: '6px 9px', border: '1px solid #cbd3df', borderRadius: 7, fontSize: 11.5, color: '#172333' }}>
                  {data.subtitle.replace('数据集：', '')} · as_of=交易日
                </div>
              </label>
            ) : (
              <label style={{ fontSize: 11, color: '#566374', display: 'block' }}>
                指令（改即存修订）
                <textarea
                  value={data.instruction ?? ''}
                  onChange={e => updateNodeData(id, { instruction: e.target.value })}
                  rows={3}
                  style={{
                    width: '100%', marginTop: 4, padding: '6px 9px', border: '1px solid #cbd3df',
                    borderRadius: 7, fontSize: 11.5, lineHeight: 1.5, resize: 'vertical',
                    fontFamily: 'inherit', color: '#172333', boxSizing: 'border-box',
                  }}
                />
              </label>
            )}
            <div style={{ fontSize: 10.5, color: '#8293a8', marginTop: 6 }}>
              触发：{data.trigger ?? '手动'}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
              <button className="cv-mini-btn">▶ 运行此节点</button>
              <button className="cv-mini-btn">运行记录</button>
              <button className="cv-mini-btn">历史/对比</button>
            </div>
          </div>
        )}
        {!data.expanded && (
          <div style={{ fontSize: 10, color: '#b7c2d2', marginTop: 6 }}>双击展开编辑</div>
        )}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: k.color }} />
    </div>
  )
}

/* updateNodeData 用一个小 context 桥接（避免 v12 的 useUpdateNodeData 版本差异） */
const UpdateNodeDataContext = createContext<(id: string, patch: Partial<CanvasNodeData>) => void>(() => { })
function useUpdateNodeData() {
  return { updateNodeData: useContext(UpdateNodeDataContext) }
}

/* ───────── 拓扑分层（整图运行顺序 + 自动整理共用） ───────── */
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
    frontier = nodes
      .filter(n => !done.has(n.id) && (incoming.get(n.id) ?? []).every(s => done.has(s)))
      .map(n => n.id)
  }
  nodes.forEach(n => { if (!done.has(n.id)) layers[layers.length - 1]?.push(n.id) })
  return layers
}

type AimMode = 'confirm' | 'full' | 'auto'

function CanvasDemoInner() {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [aimMode, setAimMode] = useState<AimMode>('confirm')
  const [chat, setChat] = useState<{ role: 'user' | 'ai' | 'sys'; text: string; choices?: string[] }[]>([
    { role: 'sys', text: 'AI 设计者 · 看着整张画布。可 @节点 改局部，也可让我从零生成。' },
    { role: 'user', text: '@首板策略 量比 2.2 感觉还是松' },
    { role: 'ai', text: '近 5 日回测显示 2.2 多 3 次假信号，建议 2.5。要验证吗？', choices: ['直接改 2.5', '先回测近5日', '维持 2.2'] },
  ])

  const updateNodeData = useCallback((id: string, patch: Partial<CanvasNodeData>) => {
    setNodes(nds => nds.map(n => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)))
  }, [setNodes])

  const onConnect = useCallback((c: Connection) => {
    setEdges(eds => addEdge({ ...c, markerEnd: { type: MarkerType.ArrowClosed } }, eds))
  }, [setEdges])

  /* ▶ 整图运行：按拓扑层依次点亮 */
  const runAll = useCallback(async () => {
    if (running) return
    setRunning(true)
    const layers = topoLayers(nodes, edges)
    for (const layer of layers) {
      layer.forEach(id => updateNodeData(id, { runState: 'running' }))
      await new Promise(r => setTimeout(r, 650))
      layer.forEach(id => {
        const node = nodes.find(n => n.id === id)
        if (!node) return
        updateNodeData(id, {
          runState: node.data.kind === 'human' ? 'waiting' : 'ok',
          lastRun: node.data.kind === 'human' ? undefined
            : `刚刚 · ${node.data.name === '首板策略' ? '2 条建议' : '完成'}`,
        })
      })
    }
    setRunning(false)
  }, [nodes, edges, running, updateNodeData])

  /* 自动整理：分层布局 */
  const autoLayout = useCallback(() => {
    const layers = topoLayers(nodes, edges)
    const byId = new Map(nodes.map(n => [n.id, n]))
    const next = new Map(nodes.map(n => [n.id, n]))
    layers.forEach((layer, depth) => {
      layer.forEach((id, idx) => {
        const n = byId.get(id)
        if (n) next.set(id, { ...n, position: { x: 40 + depth * 360, y: 50 + idx * 165 } })
      })
    })
    setNodes(Array.from(next.values()))
  }, [nodes, edges, setNodes])

  /* ＋ 添加节点 */
  const addNode = (kind: Kind) => {
    setPaletteOpen(false)
    const id = `n${Date.now()}`
    const k = KINDS[kind]
    const defaults: Record<Kind, Partial<CanvasNodeData>> = {
      data: { subtitle: '数据集：选择或新建' },
      script: { subtitle: '你的代码 · 确定性计算' },
      ai: { subtitle: '提示词 + 上游输入', instruction: '' },
      human: { subtitle: '运行时你填写' },
    }
    setNodes(nds => [...nds, {
      id, type: 'stage', position: { x: 220 + (nds.length % 3) * 60, y: 520 + (nds.length % 2) * 40 },
      data: {
        kind, code: 'NEW', name: `新${k.zh}节点`, runState: 'idle', expanded: true,
        trigger: '手动', ...defaults[kind],
      } as CanvasNodeData,
    }])
  }

  /* AI 应用提案：三档权限的差异全在这一个函数里 */
  const applyProposal = useCallback((newInstruction: string) => {
    if (aimMode === 'confirm') {
      updateNodeData('strat', { pending: true, instruction: newInstruction })
      setChat(c => [...c, { role: 'sys', text: '已生成提案 → 节点亮 ✦，去画布点「应用」或在本面板确认。' }])
    } else if (aimMode === 'full') {
      updateNodeData('strat', { instruction: newInstruction, lastRun: undefined })
      setChat(c => [...c, { role: 'sys', text: `已直接写入草稿（可回滚）：阈值 → 2.5` }])
    } else {
      updateNodeData('strat', { instruction: newInstruction })
      setChat(c => [...c, { role: 'sys', text: '自主模式：已写入草稿，正在发起回测（近5日 r8 vs r9）…' },
        { role: 'sys', text: '回测汇总：假信号 3→1，候选 -18% ✅ 建议保留 2.5' }])
    }
  }, [aimMode, updateNodeData])

  const pickChoice = (text: string) => {
    setChat(c => [...c.map(x => ({ ...x, choices: undefined })), { role: 'user', text }])
    if (text.includes('直接改')) applyProposal('融合三路输入：连板≥2 优先，量比≥2.5；剔除 ST/次新；输出候选与理由。')
    else if (text.includes('回测')) setChat(c => [...c, { role: 'ai', text: '已发起近5日回测（运行 #46~#55），完成后在「对比」里看结论。' }])
    else setChat(c => [...c, { role: 'ai', text: '好，维持 2.2 不动。' }])
  }

  const nodeTypes = useMemo<NodeTypes>(() => ({ stage: StageNode as never }), [])

  return (
    <UpdateNodeDataContext.Provider value={updateNodeData}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#f7f9fc' }}>
        {/* 顶栏 */}
        <div className="cv-topbar">
          <b>验法 · 首板接力 <span style={{ color: '#8293a8', fontWeight: 400 }}>v3 · 草稿</span></b>
          <span className="cv-tabs"><span>概览</span><span className="on">画布</span><span>运行记录</span><span>发布</span></span>
          <span style={{ flex: 1 }} />
          <div style={{ position: 'relative' }}>
            <button className="cv-tool" onClick={() => setPaletteOpen(o => !o)}>＋ 节点 ▾</button>
            {paletteOpen && (
              <div className="cv-palette">
                {(Object.keys(KINDS) as Kind[]).map(kk => (
                  <button key={kk} onClick={() => addNode(kk)}>
                    {KINDS[kk].icon} {KINDS[kk].zh}节点
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="cv-tool" onClick={autoLayout}>⟲ 自动整理</button>
          <button className="cv-tool cv-run" onClick={runAll} disabled={running}>
            {running ? '⏳ 运行中…' : '▶ 整图运行'}
          </button>
        </div>

        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          {/* 画布 */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <ReactFlow
              nodes={nodes} edges={edges} nodeTypes={nodeTypes}
              onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
              fitView fitViewOptions={{ padding: 0.18 }} minZoom={0.3} maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
              defaultEdgeOptions={{ style: { stroke: '#9db3e8', strokeWidth: 1.6 } }}
            >
              <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="#d5dde9" />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable style={{ borderRadius: 8 }} />
            </ReactFlow>
            <div className="cv-hint">
              拖节点 · 从●端口拉线连接 · <b>双击节点原地编辑</b> · 框选 · Delete 删除所选
            </div>
          </div>

          {/* AI 设计者（常驻） */}
          <div className="cv-ai">
            <b>✦ AI 设计者 <span style={{ fontWeight: 400, color: '#8293a8', fontSize: 11 }}>常驻 · 看着整张画布</span></b>
            <div style={{ flex: 1, overflowY: 'auto', marginTop: 8 }}>
              {chat.map((m, i) => (
                <div key={i} className={`cv-msg cv-msg-${m.role}`}>
                  {m.text}
                  {m.choices && (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 5 }}>
                      {m.choices.map(ch => (
                        <button key={ch} className="cv-choice" onClick={() => pickChoice(ch)}>{ch}</button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="cv-chat-input">对话输入… @引用节点</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6 }}>
              {([
                ['confirm', '🛡 确认'], ['full', '⚡ 完全访问'], ['auto', '🚀 自主'],
              ] as [AimMode, string][]).map(([m, label]) => (
                <button
                  key={m} className="cv-mode" data-on={aimMode === m}
                  onClick={() => setAimMode(m)}
                >{label}</button>
              ))}
            </div>
            <div style={{ fontSize: 9.5, color: '#9aa7b8', marginTop: 4 }}>发布 / 资金操作：任何模式都锁人工确认</div>
          </div>
        </div>
      </div>
    </UpdateNodeDataContext.Provider>
  )
}

export function CanvasDemo() {
  return (
    <ReactFlowProvider>
      <CanvasDemoInner />
    </ReactFlowProvider>
  )
}
