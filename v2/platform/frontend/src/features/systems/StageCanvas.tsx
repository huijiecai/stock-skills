import { Background, Handle, MarkerType, MiniMap, Position, ReactFlow, useNodesState, useUpdateNodeInternals } from '@xyflow/react'
import type { Connection, Edge, Node, NodeProps, ReactFlowInstance, XYPosition } from '@xyflow/react'
import { AimOutlined, ApartmentOutlined, CloseOutlined, CopyOutlined, DatabaseOutlined, DeleteOutlined, DisconnectOutlined, FileImageOutlined, FileTextOutlined, MinusOutlined, PaperClipOutlined, PlusOutlined, TableOutlined } from '@ant-design/icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { systemsApi } from '../../api/endpoints'
import type { Draft, StageContent, StageOp } from '../../api/types'
import { ConfirmDialog } from '../../shared/ConfirmDialog'
import '@xyflow/react/dist/style.css'
import './stage-canvas.css'

type StageNode = Node<{ stage: StageContent }, 'stage'>
type Output = StageContent['outputs'][number]
type CanvasTarget = { kind: 'node' | 'edge'; id: string }
const kinds = {
  document: { label: '分析文档', hint: '撰写研判、分析或复盘', icon: FileTextOutlined, color: '#5078c5' },
  table: { label: '数据表', hint: '整理指标与候选名单', icon: TableOutlined, color: '#238278' },
  structured: { label: '结构化结果', hint: '输出可供下游读取的判断结果', icon: DatabaseOutlined, color: '#8b64ba' },
  image: { label: '图片', hint: '声明图像产出', icon: FileImageOutlined, color: '#a17535' },
  file: { label: '文件', hint: '声明文件产出', icon: PaperClipOutlined, color: '#6d7f95' },
}
type Kind = keyof typeof kinds
function kindOf(value?: string) {
  return value && Object.hasOwn(kinds, value) ? kinds[value as Kind] : kinds.document
}

function initialNodes(stages: StageContent[], positions: Record<string, XYPosition>): StageNode[] {
  const depths = new Map<string, number>()
  const yByCode = new Map<string, number>()
  const nextRow = new Map<number, number>()
  const hasLinks = stages.some(stage => stage.inputs.length > 0)
  return stages.map((stage, index) => {
    const depth = hasLinks
      ? stage.inputs.reduce((max, input) => Math.max(max, (depths.get(input.source_stage_code) ?? 0) + 1), 0)
      : index % 3
    const parents = stage.inputs.flatMap(input => {
      const y = yByCode.get(input.source_stage_code)
      return y === undefined ? [] : [y]
    })
    const centered = parents.length ? parents.reduce((sum, y) => sum + y, 0) / parents.length : 0
    const y = Math.max(nextRow.get(depth) ?? 0, centered)
    depths.set(stage.code, depth)
    yByCode.set(stage.code, y)
    nextRow.set(depth, y + 228)
    return { id: stage.stage_id, type: 'stage', data: { stage },
      position: positions[stage.stage_id] ?? { x: depth * 308, y } }
  })
}

function StageCard({ id, data: { stage }, selected }: NodeProps<StageNode>) {
  const updateInternals = useUpdateNodeInternals()
  useEffect(() => { updateInternals(id) }, [id, stage.outputs, updateInternals])
  const kind = kindOf(stage.outputs[0]?.artifact_type)
  const Icon = kind.icon
  return <article className={`stage-node ${selected ? 'is-selected' : ''}`} style={{ '--node-accent': kind.color } as React.CSSProperties}>
    <Handle type="target" position={Position.Left} aria-label="阶段输入" />
    <header>
      <span className="stage-node-icon"><Icon /></span>
      <span>{stage.outputs.length ? kind.label : '阶段'}</span>
      <code>{stage.code}</code>
    </header>
    <div className="stage-node-summary">
      <strong>{stage.name}</strong>
      {(stage.description || stage.strategy_text) && <p>{stage.description || stage.strategy_text}</p>}
    </div>
    <div className="stage-node-ports">
    {stage.outputs.map(output => <div className="stage-output" key={output.output_key}>
      <span>{output.name}</span><small>{kindOf(output.artifact_type).label}</small>
      <Handle type="source" position={Position.Right} id={output.output_key} aria-label={output.name} />
    </div>)}
    {!stage.outputs.length && <small>尚未配置产出</small>}
    </div>
  </article>
}

const nodeTypes = { stage: StageCard }

export function StageCanvas({ systemId, name, draft, theme }: { systemId: string; name: string; draft: Draft; theme: 'mist' | 'night' }) {
  const query = useQueryClient()
  const stages = draft.content.stages
  const key = `platform.stageCanvas.${systemId}`
  const [positions, setPositions] = useState<Record<string, XYPosition>>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {} } catch { return {} }
  })
  const [nodes, setNodes, changeNodes] = useNodesState<StageNode>(initialNodes(stages, positions))
  const [flow, setFlow] = useState<ReactFlowInstance<StageNode, Edge>>()
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 })
  const viewRef = useRef<HTMLDivElement>(null)
  const [palette, setPalette] = useState<{ point?: XYPosition; screen?: XYPosition; binding?: { stage: StageContent; output: string } } | null>(null)
  const [placement, setPlacement] = useState<XYPosition>()
  const [selection, select] = useState('')
  const [edgeId, selectEdge] = useState('')
  const [editorId, setEditorId] = useState('')
  const editorRef = useRef<HTMLFormElement>(null)
  const editorDrafts = useRef(new Map<string, Pick<StageContent, 'name' | 'strategy_text' | 'outputs'>>())
  const [editorPosition, setEditorPosition] = useState<{ left: number; top: number; height: number }>()
  const [contextMenu, setContextMenu] = useState<(CanvasTarget & { at: XYPosition }) | null>(null)
  const contextRef = useRef<HTMLDivElement>(null)
  const deleteDialogRef = useRef<HTMLDivElement>(null)
  const [edit, setEdit] = useState<Pick<StageContent, 'name' | 'strategy_text' | 'outputs'> | null>(null)
  const [sourceBinding, setSourceBinding] = useState<{ stage: StageContent; output: string } | null>(null)
  const [notice, setNotice] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const current = stages.find(stage => stage.stage_id === editorId)
  const selectedNode = stages.find(stage => stage.stage_id === selection)
  const deletingNode = stages.find(stage => stage.stage_id === deleteId)
  const edges = useMemo<Edge[]>(() => stages.flatMap(target => target.inputs.flatMap(input => {
    const source = stages.find(stage => stage.code === input.source_stage_code)
    if (!source) return []
    return [{ id: `${target.stage_id}:${input.input_key}`, source: source.stage_id, target: target.stage_id,
      ariaLabel: `${source.name} → ${target.name}`,
      sourceHandle: input.source_output_key, label: source.outputs.find(output => output.output_key === input.source_output_key)?.name,
      markerEnd: { type: MarkerType.ArrowClosed, color: '#6586ba' } }]
  })), [stages])

  useEffect(() => {
    setNodes(previous => initialNodes(stages, positions).map(node => ({
      ...node,
      position: positions[node.id] ?? previous.find(item => item.id === node.id)?.position ?? node.position,
      selected: node.id === selection,
    })))
  }, [stages, positions, selection, setNodes])

  const save = useMutation({
    mutationFn: ({ ops }: { ops: StageOp[]; closeEditor?: boolean; placeAt?: XYPosition }) =>
      systemsApi.patchDraft(systemId, draft.lockRevision, { ops, summary: '编辑交易系统画布' }),
    onSuccess: async (_, { ops, closeEditor, placeAt }) => {
      await query.invalidateQueries({ queryKey: ['draft', systemId] })
      if (placeAt && ops[0]?.op === 'add') {
        const fresh = query.getQueryData<Draft>(['draft', systemId])
        const added = fresh?.content.stages.find(stage => stage.name === ops[0].stage?.name
          && !stages.some(previous => previous.stage_id === stage.stage_id))
        if (added) {
          setPositions(previous => {
            const next = { ...previous, [added.stage_id]: placeAt }
            localStorage.setItem(key, JSON.stringify(next))
            return next
          })
        }
      }
      void query.invalidateQueries({ queryKey: ['systems'] })
      if (closeEditor) {
        editorDrafts.current.delete(editorId)
        setEdit(null); setEditorId(''); setPlacement(undefined)
      }
      for (const op of ops) if (op.op === 'remove' && op.stage_id) editorDrafts.current.delete(op.stage_id)
      if (ops.some(op => op.op === 'remove')) select('')
      selectEdge('')
      setDeleteId('')
      setNotice('已保存草稿')
    },
    onError: error => {
      setNotice(error.message)
      setDeleteId('')
      void query.invalidateQueries({ queryKey: ['draft', systemId] })
    },
  })

  useEffect(() => {
    if (contextMenu) contextRef.current?.querySelector('button')?.focus()
  }, [contextMenu])

  useEffect(() => {
    if (deleteId) deleteDialogRef.current?.querySelector<HTMLButtonElement>('footer button')?.focus()
  }, [deleteId])

  function cancelDelete() {
    if (save.isPending) return
    setDeleteId('')
    viewRef.current?.focus()
  }

  function connect(connection: Connection) {
    if (save.isPending) return
    const source = stages.find(stage => stage.stage_id === connection.source)
    const target = stages.find(stage => stage.stage_id === connection.target)
    const output = source?.outputs.find(item => item.output_key === connection.sourceHandle)
    if (!source || !target || !output) return
    if (source.position >= target.position) {
      setNotice('只能连接到执行顺序更靠后的阶段。')
      return
    }
    if (target.inputs.some(input => input.source_stage_code === source.code && input.source_output_key === output.output_key)) return
    selectEdge('')
    save.mutate({ ops: [{ op: 'update', stage_id: target.stage_id, fields: {
      inputs: [...target.inputs, { input_key: `in_${crypto.randomUUID().slice(0, 8)}`,
        source_stage_code: source.code, source_output_key: output.output_key, required: true }],
    } }] })
  }

  function startCreate(type: Kind) {
    select('')
    selectEdge('')
    setEditorId('')
    setSourceBinding(palette?.binding ?? null)
    setPlacement(palette?.point)
    setPalette(null)
    setEdit({ name: '', strategy_text: '', outputs: [{ output_key: 'result', name: kinds[type].label, artifact_type: type }] })
  }

  function openPalette(client?: XYPosition, binding?: NonNullable<typeof sourceBinding>) {
    const rect = viewRef.current?.getBoundingClientRect()
    if (!rect) return
    const screen = client && {
      x: Math.max(12, Math.min(client.x - rect.left, rect.width - 236)),
      y: Math.max(12, Math.min(client.y - rect.top, rect.height - 284)),
    }
    const origin = client ?? { x: rect.left + rect.width * .42, y: rect.top + rect.height * .38 }
    setContextMenu(null)
    setPalette({ screen, point: flow?.screenToFlowPosition(origin), binding })
  }

  function deleteNode(node: StageContent) {
    if (save.isPending) return
    const detach: StageOp[] = stages.filter(stage => stage.stage_id !== node.stage_id).flatMap(stage => {
      const inputs = stage.inputs.filter(input => input.source_stage_code !== node.code)
      const triggers = stage.triggers.filter(trigger => trigger.source_stage_code !== node.code)
      if (inputs.length === stage.inputs.length && triggers.length === stage.triggers.length) return []
      return [{ op: 'update', stage_id: stage.stage_id, fields: { inputs, triggers } }]
    })
    setContextMenu(null)
    save.mutate({ ops: [...detach, { op: 'remove', stage_id: node.stage_id }], closeEditor: editorId === node.stage_id })
  }

  function requestDeleteNode(id: string) {
    const node = stages.find(stage => stage.stage_id === id)
    if (!node || save.isPending) return
    setContextMenu(null)
    const referenced = stages.some(stage => stage.inputs.some(input => input.source_stage_code === node.code)
      || stage.triggers.some(trigger => trigger.source_stage_code === node.code))
    if (referenced) setDeleteId(id)
    else deleteNode(node)
  }

  function deleteEdge(id: string) {
    if (save.isPending) return
    const target = stages.find(stage => stage.inputs.some(input => `${stage.stage_id}:${input.input_key}` === id))
    if (!target) return
    setContextMenu(null)
    save.mutate({ ops: [{ op: 'update', stage_id: target.stage_id, fields: {
      inputs: target.inputs.filter(input => `${target.stage_id}:${input.input_key}` !== id),
    } }] })
  }

  function duplicateNode(id: string) {
    const source = stages.find(stage => stage.stage_id === id)
    if (!source || save.isPending) return
    const original = nodes.find(node => node.id === id)?.position
    setContextMenu(null)
    save.mutate({
      ops: [{ op: 'add', stage: { name: `${source.name} 副本`, description: source.description, icon_key: source.icon_key,
        strategy_text: source.strategy_text, outputs: source.outputs, permissions: source.permissions,
        rules: source.rules, run_fields: source.run_fields, inputs: [], triggers: [] } }],
      placeAt: original && { x: original.x + 42, y: original.y + 140 },
    })
  }

  function openContext(event: React.MouseEvent | React.KeyboardEvent, target: CanvasTarget) {
    event.preventDefault()
    event.stopPropagation()
    if (save.isPending || !viewRef.current) return
    const rect = viewRef.current.getBoundingClientRect()
    const anchor = event.currentTarget.getBoundingClientRect()
    const x = 'clientX' in event ? event.clientX : anchor.left + anchor.width / 2
    const y = 'clientY' in event ? event.clientY : anchor.top + anchor.height / 2
    select(target.kind === 'node' ? target.id : '')
    selectEdge(target.kind === 'edge' ? target.id : '')
    setPalette(null)
    setContextMenu({ ...target, at: {
      x: Math.max(8, Math.min(x - rect.left, rect.width - 179)),
      y: Math.max(8, Math.min(y - rect.top, rect.height - 98)),
    } })
  }

  function openEditor(node: StageContent) {
    if (save.isPending) return
    setPalette(null)
    setContextMenu(null)
    select(node.stage_id)
    selectEdge('')
    if (editorId !== node.stage_id || !edit) {
      rememberEditor()
      setEditorId(node.stage_id)
      setSourceBinding(null)
      setEdit(editorDrafts.current.get(node.stage_id) ?? node)
      const bounds = nodeBounds(node.stage_id)
      const height = viewRef.current?.clientHeight
      if (flow && bounds && height) {
        const minimumRoom = Math.min(350, height * .63)
        const offset = bounds.bottom + 14 + minimumRoom + 12 - height
        if (offset > 0) {
          const currentViewport = flow.getViewport()
          void flow.setViewport({ ...currentViewport, y: currentViewport.y - offset })
        }
      }
    }
  }

  function rememberEditor() {
    if (editorId && edit && current && (edit.name !== current.name
      || edit.strategy_text !== current.strategy_text
      || JSON.stringify(edit.outputs) !== JSON.stringify(current.outputs))) editorDrafts.current.set(editorId, edit)
    else if (editorId) editorDrafts.current.delete(editorId)
  }

  function dismissEditor() {
    rememberEditor()
    setEditorId('')
    setEdit(null)
  }

  function nodeBounds(id: string) {
    const view = viewRef.current
    const node = view?.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)
    if (!view || !node) return
    const area = view.getBoundingClientRect()
    const bounds = node.getBoundingClientRect()
    return { center: bounds.left - area.left + bounds.width / 2, bottom: bounds.bottom - area.top }
  }

  useLayoutEffect(() => {
    if (!editorId || !viewRef.current) return
    const view = viewRef.current
    let frame = 0
    function updateAnchor() {
      const bounds = nodeBounds(editorId)
      if (!bounds) return
      const width = Math.min(490, view.clientWidth - 24)
      const top = bounds.bottom + 14
      const left = Math.max(12, Math.min(bounds.center - width / 2, view.clientWidth - width - 12))
      const height = Math.max(0, Math.min(420, view.clientHeight - top - 12))
      setEditorPosition(previous => previous?.left === left && previous.top === top && previous.height === height
        ? previous : { left, top, height })
    }
    updateAnchor()
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updateAnchor)
    })
    observer.observe(view)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [editorId, viewport, nodes])

  useEffect(() => {
    if (!editorId) return
    function outside(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Element) || editorRef.current?.contains(target)
        || target.closest('.react-flow__node, .stage-context-menu, .stage-delete-dialog')) return
      dismissEditor()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [editorId, edit, current])

  function moveStage(offset: number) {
    if (!current) return
    const index = stages.indexOf(current)
    const neighbor = stages[index + offset]
    if (!neighbor) return
    const order = stages.map(stage => stage.stage_id)
    order[index] = neighbor.stage_id
    order[index + offset] = current.stage_id
    save.mutate({ ops: [{ op: 'reorder', stage_ids: order }] })
  }

  function updateOutput(key: string, changes: Partial<Output>) {
    setEdit(previous => previous && ({ ...previous, outputs: previous.outputs.map(output => output.output_key === key ? { ...output, ...changes } : output) }))
  }

  function handleCanvasKeys(event: React.KeyboardEvent) {
    if (event.key === 'Escape') {
      if (save.isPending) return
      if (deleteId) cancelDelete()
      else if (contextMenu) { viewRef.current?.focus(); setContextMenu(null) }
      else if (palette) setPalette(null)
      else if (editorId) dismissEditor()
      else { select(''); selectEdge('') }
      return
    }
    if (deleteId || save.isPending || event.repeat || !(event.target instanceof Element)
      || event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) return
    const nodeId = event.target.closest('.react-flow__node')?.getAttribute('data-id')
    const focusedEdge = event.target.closest('.react-flow__edge')?.getAttribute('data-id')
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      const target = focusedEdge || edgeId
      if (nodeId) openContext(event, { kind: 'node', id: nodeId })
      else if (target) openContext(event, { kind: 'edge', id: target })
      else if (selection) openContext(event, { kind: 'node', id: selection })
    } else if (event.key === 'Enter' && nodeId) {
      const stage = stages.find(node => node.stage_id === nodeId)
      if (stage) openEditor(stage)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (event.target.closest('button')) return
      const target = focusedEdge || edgeId
      if (nodeId) requestDeleteNode(nodeId)
      else if (target) deleteEdge(target)
      else if (selection) requestDeleteNode(selection)
      else return
      event.preventDefault()
    }
  }

  return <section className="stage-canvas" aria-label="交易系统画布" onKeyDownCapture={handleCanvasKeys}>
    <header className="stage-canvas-bar">
      <div><ApartmentOutlined /><h1>策略画布</h1><span>草稿 V{draft.revisionNo}</span></div>
      <div className="stage-canvas-actions">
        <p role={save.isError ? 'alert' : 'status'}>{save.isPending ? '正在保存…' : notice || `${stages.length} 个阶段 · ${edges.length} 条连线`}</p>
        {selectedNode && <button type="button" className="stage-action-danger" disabled={save.isPending}
          aria-label="删除节点" title={`删除节点：${selectedNode.name}`} onClick={() => requestDeleteNode(selectedNode.stage_id)}><DeleteOutlined /></button>}
        {edges.some(edge => edge.id === edgeId) && <button type="button" className="stage-action-danger" disabled={save.isPending}
          title="断开连线" aria-label="断开连线" onClick={() => deleteEdge(edgeId)}><DisconnectOutlined /></button>}
      </div>
    </header>
    <div className="stage-canvas-view" ref={viewRef} tabIndex={-1}>
      <ReactFlow<StageNode, Edge> nodes={nodes} edges={edges.map(edge => ({ ...edge, selected: edge.id === edgeId }))}
        nodeTypes={nodeTypes} colorMode={theme === 'night' ? 'dark' : 'light'}
        aria-label={`${name}画布`} fitView fitViewOptions={{ padding: .23, maxZoom: 1.05 }} minZoom={0.15} maxZoom={2}
        defaultEdgeOptions={{ style: { stroke: '#7894bf', strokeWidth: 1.7 }, interactionWidth: 24, labelShowBg: true, labelBgPadding: [5, 3] }}
        onInit={instance => { setFlow(instance); setViewport(instance.getViewport()) }}
        onMove={(_, view) => setViewport(view)}
        onPaneClick={() => { setPalette(null); setContextMenu(null); select(''); selectEdge('') }}
        onPaneContextMenu={event => {
          event.preventDefault()
          if (!save.isPending) openPalette({ x: event.clientX, y: event.clientY })
        }}
        onNodesChange={changeNodes} deleteKeyCode={null}
        onNodeClick={(_, node) => openEditor(node.data.stage)}
        onNodeContextMenu={(event, node) => openContext(event, { kind: 'node', id: node.id })}
        onEdgeContextMenu={(event, edge) => openContext(event, { kind: 'edge', id: edge.id })}
        onEdgeClick={(_, edge) => {
          setContextMenu(null)
          setPalette(null)
          select('')
          selectEdge(edge.id)
        }}
        onConnect={connect}
        onConnectEnd={(event, connection) => {
          const element = event.target
          const stage = connection.fromNode?.data.stage as StageContent | undefined
          const output = connection.fromHandle?.id
          if (!save.isPending && !connection.isValid && stage && output && connection.fromHandle?.type === 'source'
            && element instanceof Element && element.classList.contains('react-flow__pane')) {
            const point = 'changedTouches' in event ? event.changedTouches[0] : event
            if (point) openPalette({ x: point.clientX, y: point.clientY }, { stage, output })
          }
        }}
        onNodeDragStop={(_, node) => {
          const next = { ...positions, [node.id]: node.position }
          setPositions(next)
          localStorage.setItem(key, JSON.stringify(next))
        }}>
        <Background gap={22} size={1.15} color={theme === 'night' ? '#35485d' : '#b9c9dc'} />
        {stages.length > 0 && <MiniMap<StageNode> ariaLabel="画布小地图" pannable zoomable style={{ width: 142, height: 91 }}
          nodeColor={node => kindOf(node.data.stage.outputs[0]?.artifact_type).color} />}
      </ReactFlow>
      {!stages.length && !edit && <div className="stage-canvas-empty">
        <span><ApartmentOutlined /></span><h2>从第一个阶段开始</h2>
        <p>添加节点，再从产出端口拉线，把分析结果传给下游。</p>
        <button type="button" data-primary onClick={() => openPalette()}><PlusOutlined /> 添加节点</button>
      </div>}
      <div className="stage-canvas-dock" aria-label="画布工具">
        <button type="button" data-primary title="添加节点" aria-label="打开节点菜单" disabled={save.isPending} aria-expanded={Boolean(palette)}
          onClick={() => palette ? setPalette(null) : openPalette()}><PlusOutlined /><span>节点</span></button>
        <span className="stage-dock-divider" />
        <button type="button" title="缩小" aria-label="缩小" onClick={() => void flow?.zoomOut({ duration: 160 })}><MinusOutlined /></button>
        <span className="stage-zoom">{Math.round(viewport.zoom * 100)}%</span>
        <button type="button" title="放大" aria-label="放大画布" onClick={() => void flow?.zoomIn({ duration: 160 })}><PlusOutlined /></button>
        <button type="button" title="适应画布" aria-label="适应画布" onClick={() => void flow?.fitView({ padding: .2, maxZoom: 1.05, duration: 200 })}><AimOutlined /></button>
      </div>
      {contextMenu && <div ref={contextRef} className="stage-context-menu" role="group"
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setContextMenu(null) }}
        aria-label={contextMenu.kind === 'node' ? '节点操作' : '连线操作'}
        style={{ left: contextMenu.at.x, top: contextMenu.at.y }}>
        {contextMenu.kind === 'node' ? <>
          <button type="button" onClick={() => duplicateNode(contextMenu.id)}><CopyOutlined /> 复制节点</button>
          <button type="button" className="stage-action-danger" onClick={() => requestDeleteNode(contextMenu.id)}><DeleteOutlined /> 删除节点</button>
        </> : <button type="button" className="stage-action-danger" onClick={() => deleteEdge(contextMenu.id)}><DisconnectOutlined /> 断开连线</button>}
      </div>}
      {palette && <section className="stage-palette" aria-label="选择节点类型"
        style={palette.screen ? { top: palette.screen.y, left: palette.screen.x, bottom: 'auto' } : undefined}>
        <header><strong>{palette.binding ? '添加下游节点' : '添加节点'}</strong>
          <button type="button" aria-label="关闭节点菜单" onClick={() => setPalette(null)}><CloseOutlined /></button></header>
        {(Object.keys(kinds) as Kind[]).map(type => {
          const item = kinds[type]
          const Icon = item.icon
          return <button type="button" className="stage-palette-item" key={type} onClick={() => startCreate(type)}>
            <span className="stage-node-icon" style={{ '--node-accent': item.color } as React.CSSProperties}><Icon /></span>
            <span><strong>{item.label}</strong><small>{item.hint}</small></span>
          </button>
        })}
      </section>}
      {edit && <form ref={editorRef} className={`stage-canvas-edit ${editorId ? 'is-anchored' : ''}`}
        style={editorId && editorPosition ? { left: editorPosition.left, top: editorPosition.top, maxHeight: editorPosition.height,
          visibility: editorPosition.height < 95 ? 'hidden' : undefined } : undefined} onSubmit={event => {
        event.preventDefault()
        const fields = { name: edit.name.trim(), strategy_text: edit.strategy_text, outputs: edit.outputs }
        if (!fields.name) return
        const inputs = sourceBinding ? [{ input_key: 'source', source_stage_code: sourceBinding.stage.code,
          source_output_key: sourceBinding.output, required: true }] : []
        save.mutate({ ops: [current ? { op: 'update', stage_id: current.stage_id, fields } : { op: 'add', stage: { ...fields, inputs } }],
          closeEditor: true, placeAt: placement })
      }}>
        <header><input className="stage-editor-name" required aria-label="阶段名称"
          placeholder={current ? '阶段名称' : '新建阶段名称'} value={edit.name}
          onChange={event => setEdit({ ...edit, name: event.target.value })} />
          {!editorId && <button type="button" onClick={dismissEditor} aria-label="关闭新建节点"><CloseOutlined /></button>}</header>
        <div className="stage-editor-body">
        <label>策略指令<textarea rows={6} placeholder="记录观察对象、判断条件和输出要求" value={edit.strategy_text} onChange={event => setEdit({ ...edit, strategy_text: event.target.value })} /></label>
        {(sourceBinding || Boolean(current?.inputs.length)) && <section className="stage-editor-inputs">
          <h3>上游输入</h3>
          {sourceBinding && <p>{sourceBinding.stage.name} · {sourceBinding.stage.outputs.find(output => output.output_key === sourceBinding.output)?.name}</p>}
          {current?.inputs.map(input => {
            const source = stages.find(stage => stage.code === input.source_stage_code)
            return <p key={input.input_key}>{source?.name ?? input.source_stage_code} · {source?.outputs.find(output => output.output_key === input.source_output_key)?.name ?? input.source_output_key}</p>
          })}
        </section>}
        <section className="stage-editor-outputs">
        <h3>产出</h3>
        {edit.outputs.map(output => <fieldset key={output.output_key}>
          <label>产出名称<input required value={output.name} onChange={event => updateOutput(output.output_key, { name: event.target.value })} /></label>
          <label>产出类型<select value={output.artifact_type} onChange={event => updateOutput(output.output_key, { artifact_type: event.target.value })}>
            {Object.entries(kinds).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
          </select></label>
        </fieldset>)}
        <button type="button" onClick={() => setEdit({ ...edit, outputs: [...edit.outputs, {
          output_key: `out_${crypto.randomUUID().slice(0, 8)}`, name: '新增产出', artifact_type: 'document',
        }] })}><PlusOutlined /> 添加产出</button>
        </section>
        {current && <div>
          <button type="button" disabled={save.isPending || current === stages[0]} onClick={() => moveStage(-1)}>提前执行</button>
          <button type="button" disabled={save.isPending || current === stages.at(-1)} onClick={() => moveStage(1)}>延后执行</button>
        </div>}
        </div>
        <footer>
          <button type="submit" data-primary disabled={save.isPending}>{save.isPending ? '保存中…' : '保存节点'}</button>
        </footer>
      </form>}
    </div>
    {deletingNode && <div ref={deleteDialogRef} className="stage-delete-dialog">
      <ConfirmDialog open title="删除有下游依赖的节点"
        description={`删除「${deletingNode.name}」会同时移除下游对它的输入和触发引用。`}
        confirmLabel="确认删除" danger busy={save.isPending}
        onConfirm={() => deleteNode(deletingNode)} onCancel={cancelDelete} />
    </div>}
  </section>
}
