import { AppstoreOutlined, CheckCircleFilled, CloseOutlined, DeleteOutlined, EditOutlined, FileTextOutlined,
  FolderOpenOutlined, HistoryOutlined, PlusOutlined, QuestionCircleOutlined, SettingOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { systemsApi } from '../../api/endpoints'
import type { RevisionSummary, StageContent, StageOp } from '../../api/types'
import { ConfirmDialog } from '../../shared/ConfirmDialog'
import { AiDock } from '../ai/AiDock'
import { StageSheet, type StageDraftValue } from './StageSheet'
import { SystemSettings } from './SystemSettings'
import { VersionPanel } from './VersionPanel'
import '../../styles/flowstate.css'

type GroupKey = 'pre' | 'mid' | 'post'
const GROUPS: { key: GroupKey; name: string; schedule: string; window?: string }[] = [
  { key: 'pre', name: '盘前准备', schedule: '交易日 09:00 · 运行一次' },
  { key: 'mid', name: '盘中观察', schedule: '交易日 · 每 60 秒一轮', window: '09:30–11:30 / 13:00–15:00' },
  { key: 'post', name: '盘后复盘', schedule: '交易日 15:10 · 运行一次' },
]

function stageTime(stage: StageContent): number | null {
  const trigger = stage.triggers[0]
  if (!trigger || trigger.trigger_type !== 'schedule') return null
  const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+/.exec(String(trigger.schedule_expression ?? ''))
  return m ? Number(m[2]) * 60 + Number(m[1]) : null
}

function groupFor(stage: StageContent, index: number): GroupKey {
  const minute = stageTime(stage)
  if (minute !== null) {
    if (minute < 9 * 60 + 30) return 'pre'
    if (minute >= 15 * 60) return 'post'
    return 'mid'
  }
  return index === 0 ? 'pre' : 'mid'
}

function triggerLabel(triggers: StageContent['triggers']): string {
  const first = triggers[0]
  if (!first) return '未设置触发'
  if (first.trigger_type === 'schedule') {
    const m = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+/.exec(String(first.schedule_expression ?? ''))
    return m ? `每日 ${String(Number(m[2])).padStart(2, '0')}:${String(Number(m[1])).padStart(2, '0')}` : '定时'
  }
  return first.trigger_type === 'event' ? '事件触发' : '条件触发'
}

function downstreamOf(stage: StageContent, stages: StageContent[]): StageContent[] {
  return stages.filter(candidate => candidate.stage_id !== stage.stage_id
    && candidate.inputs.some(input => input.source_stage_code === stage.code))
}

export function SystemWorkspace() {
  const { systemId = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ mode: 'add' } | { mode: 'edit'; stage: StageContent } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [deleting, setDeleting] = useState<StageContent | null>(null)
  const [restoring, setRestoring] = useState<RevisionSummary | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const system = useQuery({ queryKey: ['system', systemId], queryFn: () => systemsApi.get(systemId) })
  const draft = useQuery({ queryKey: ['draft', systemId], queryFn: () => systemsApi.draft(systemId) })
  const revisions = useQuery({ queryKey: ['revisions', systemId], queryFn: () => systemsApi.revisions(systemId) })

  const apply = useMutation({
    mutationFn: (ops: StageOp[]) => systemsApi.patchDraft(systemId, draft.data!.lockRevision, { ops, summary: '编辑系统定义' }),
    onSuccess: async (result) => {
      await qc.invalidateQueries({ queryKey: ['draft', systemId] })
      await qc.invalidateQueries({ queryKey: ['system', systemId] })
      await qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      setEditing(null); setError(''); setNotice(`已保存为 v${result.revisionNo}`)
      window.setTimeout(() => setNotice(''), 2800)
    },
    onError: (err: Error) => setError(err.message),
  })
  const saveSystem = useMutation({
    mutationFn: (value: { name: string; code: string; description: string }) =>
      systemsApi.patchDraft(systemId, draft.data!.lockRevision, { system: value, summary: '编辑系统信息' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['draft', systemId] })
      await qc.invalidateQueries({ queryKey: ['system', systemId] })
      setSettingsOpen(false); setNotice('系统信息已保存')
      window.setTimeout(() => setNotice(''), 2800)
    },
    onError: (err: Error) => setError(err.message),
  })
  const restore = useMutation({
    mutationFn: (revision: RevisionSummary) => systemsApi.restore(systemId, revision.id, draft.data!.lockRevision),
    onSuccess: async (result) => {
      await qc.invalidateQueries({ queryKey: ['draft', systemId] })
      await qc.invalidateQueries({ queryKey: ['system', systemId] })
      await qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      setRestoring(null); setVersionsOpen(false); setNotice(`已恢复为 v${result.revisionNo}`)
      window.setTimeout(() => setNotice(''), 2800)
    },
    onError: (err: Error) => { setError(err.message); setRestoring(null) },
  })
  const archive = useMutation({
    mutationFn: (archived: boolean) => systemsApi.setArchived(systemId, archived, system.data?.lockRevision ?? 0),
    onSuccess: async (next) => {
      await qc.invalidateQueries({ queryKey: ['system', systemId] })
      await qc.invalidateQueries({ queryKey: ['systems'] })
      if (next.archivedAt) navigate('/systems')
    },
    onError: (err: Error) => setError(err.message),
  })

  if (system.isError) return <main className="page"><h1 className="page-title">系统不存在</h1><button className="btn" onClick={() => navigate('/systems')}>返回目录</button></main>
  const data = system.data
  const stages = draft.data?.content.stages ?? []
  const selectedStage = stages.find(stage => stage.stage_id === selected) ?? null
  const grouped: Record<GroupKey, StageContent[]> = { pre: [], mid: [], post: [] }
  stages.forEach((stage, index) => grouped[groupFor(stage, index)].push(stage))
  const stageByCode = new Map(stages.map(stage => [stage.code, stage.name]))
  const archived = Boolean(data?.archivedAt)

  async function saveStage(value: StageDraftValue) {
    if (!editing) return
    if (editing.mode === 'add') {
      await apply.mutateAsync([{ op: 'add', stage: { ...value, outputs: [], inputs: [], triggers: [], run_fields: [] } }])
    } else {
      await apply.mutateAsync([{ op: 'update', stage_id: editing.stage.stage_id, fields: value }])
    }
  }

  async function remove(stage: StageContent) {
    try { await apply.mutateAsync([{ op: 'remove', stage_id: stage.stage_id }]); setDeleting(null); setSelected(null) } catch { /* shown above */ }
  }



  function move(stage: StageContent, delta: -1 | 1) {
    const ids = stages.map(item => item.stage_id)
    const i = ids.indexOf(stage.stage_id); const j = i + delta
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    apply.mutate([{ op: 'reorder', stage_ids: ids }])
  }
  return (
    <div className="fs-root">
      <header className="fs-top"><div className="fs-brand"><b>序策</b><span>FLOWSTATE</span></div><div className="fs-crumb">工作空间 <span>/</span> 我的交易系统</div><nav><button onClick={() => navigate('/systems')}>系统库</button><button>运行中心</button><button>个人工作空间</button><button onClick={() => setSettingsOpen(true)}><SettingOutlined /> 设置</button></nav></header>
      <section className="fs-system-head"><div><div className="fs-title-line"><h1>{data?.name ?? '…'}</h1><span className="fs-version fs-draft-pill">{archived ? '已归档' : '当前草稿'}</span></div><p>{data?.description || '从市场环境出发，等待板块与个股的共同确认'}</p></div>
        <div className="fs-head-actions"><span className="fs-saved">已保存 {new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span><button className="fs-ghost" aria-label="系统信息" onClick={() => setSettingsOpen(true)}>系统设置</button><button className="fs-ghost" onClick={() => setVersionsOpen(true)}>版本记录</button><button className="fs-ghost" disabled title="M4 接入">测试记录</button><button className="fs-ghost" disabled title="M4 接入">部署管理</button><button className="fs-primary" disabled title="M4 接入">运行回测</button><button className="fs-ghost" disabled title="M4 接入">发布版本</button></div>
      </section>
      <div className="fs-layout">
        <aside className="fs-rail"><button className="add" aria-label="新建阶段" onClick={() => setEditing({ mode: 'add' })}><PlusOutlined /></button><button onClick={() => setEditing({ mode: 'add' })}><AppstoreOutlined /><span>添加</span></button><button><FileTextOutlined /><span>模板</span></button><button><FolderOpenOutlined /><span>资源</span></button><button onClick={() => setVersionsOpen(true)}><HistoryOutlined /><span>版本</span></button><button className="rail-help"><QuestionCircleOutlined /></button></aside>
        <main className="fs-canvas">
          <div className="fs-canvas-head"><h2>系统编排</h2><span>一张画布 · 3 个任务组 · {stages.length} 项工作</span><div className="fs-canvas-actions"><button className="fs-primary" aria-label="新建阶段" disabled={archived} onClick={() => setEditing({ mode: 'add' })}><PlusOutlined /> 添加工作</button><button className="fs-ghost" disabled title="任务组由运行时定义">创建任务组</button><button className="fs-ghost" disabled>适应画布</button><span>100%</span></div></div>
          {error && <p className="fs-error">{error}</p>}
          {GROUPS.map(group => (
            <section className={`fs-group ${group.key === 'mid' ? 'mid' : ''}`} key={group.key}>
              <header><div><b>{group.name}</b><span>{grouped[group.key].length} 项工作</span></div><span className="fs-pill">{group.schedule}</span>{group.window && <small>{group.window}</small>}</header>
              {group.key === 'mid' && <div className="fs-group-caption">循环范围 = 框内全部工作；每轮重新读数，上轮未完成不叠加启动。</div>}
              {grouped[group.key].length === 0 ? <div className="fs-group-empty"><p>这个任务组还没有工作。</p><button className="fs-ghost" disabled={archived} onClick={() => setEditing({ mode: 'add' })}><PlusOutlined /> 添加工作</button></div> : group.key === 'mid' ? (
                <div className="fs-mid-grid"><div className="fs-column">{grouped.mid.filter(stage => stage.stage_id !== selectedStage?.stage_id).filter((_, i) => i % 3 === 0).map(stage => <TaskCard key={stage.stage_id} stage={stage} selected={false} onClick={() => setSelected(stage.stage_id)} onEdit={() => setEditing({ mode: 'edit', stage })} onDelete={() => setDeleting(stage)} onMoveUp={() => move(stage, -1)} onMoveDown={() => move(stage, 1)} />)}</div><div className="fs-column center">{selectedStage && grouped.mid.some(stage => stage.stage_id === selectedStage.stage_id) ? <SelectedTask stage={selectedStage} stageByCode={stageByCode} archived={archived} onEdit={() => setEditing({ mode: 'edit', stage: selectedStage })} onDelete={() => setDeleting(selectedStage)} /> : <div className="fs-select-hint">选择一项工作查看任务配置</div>}</div><div className="fs-column">{grouped.mid.filter(stage => stage.stage_id !== selectedStage?.stage_id).filter((_, i) => i % 3 !== 0).map(stage => <TaskCard key={stage.stage_id} stage={stage} selected={false} onClick={() => setSelected(stage.stage_id)} onEdit={() => setEditing({ mode: 'edit', stage })} onDelete={() => setDeleting(stage)} onMoveUp={() => move(stage, -1)} onMoveDown={() => move(stage, 1)} />)}</div></div>
              ) : (
                <div className={`fs-group-body ${group.key}`}>{grouped[group.key].map(stage => <TaskCard key={stage.stage_id} stage={stage} selected={selected === stage.stage_id} onClick={() => setSelected(stage.stage_id)} onEdit={() => setEditing({ mode: 'edit', stage })} onDelete={() => setDeleting(stage)} onMoveUp={() => move(stage, -1)} onMoveDown={() => move(stage, 1)} />)}</div>
              )}
            </section>
          ))}
          <div className="fs-result-bar"><b>系统约束</b><span>仅做多</span><span>总仓位 ≤ 50%</span><span>单日亏损上限 2%</span><button onClick={() => setVersionsOpen(true)}>查看版本记录 ↑</button></div>
        </main>
        <aside className="fs-assistant"><AiDock embedded systemId={systemId} systemName={data?.name ?? ''} open floating={false} onClose={() => undefined} onApplied={() => { qc.invalidateQueries({ queryKey: ['draft', systemId] }); qc.invalidateQueries({ queryKey: ['system', systemId] }) }} onArchived={() => navigate('/systems')} /></aside>
      </div>
      <footer className="fs-footer"><span>● 所有修改已保存</span><span>全局约束：仅做多 · 总仓位 ≤ 50% · 单日亏损上限 2%</span><span>数据为示例，未连接交易账户</span></footer>
      {notice && <div className="fs-toast"><CheckCircleFilled /> {notice}</div>}
      <StageSheet open={editing !== null} stage={editing?.mode === 'edit' ? editing.stage : undefined} onClose={() => setEditing(null)} onSave={saveStage} />
      {data && <SystemSettings open={settingsOpen} system={data} onClose={() => setSettingsOpen(false)} onSave={async value => { await saveSystem.mutateAsync(value) }} onArchive={async value => { await archive.mutateAsync(value) }} />}
      {versionsOpen && <div className="fs-overlay fs-version-overlay" onMouseDown={() => setVersionsOpen(false)}><div className="fs-version-panel" onMouseDown={event => event.stopPropagation()}><button className="fs-version-close" onClick={() => setVersionsOpen(false)}><CloseOutlined /></button><VersionPanel currentRevisionId={draft.data?.revisionId} currentRevisionNo={draft.data?.revisionNo} currentContent={draft.data?.content} revisions={revisions.data ?? []} loading={revisions.isLoading} archived={archived} onRestore={value => { setVersionsOpen(false); setRestoring(value) }} /></div></div>}
      <ConfirmDialog open={Boolean(deleting)} title={deleting && downstreamOf(deleting, stages).length ? '不能删除这个阶段' : `删除任务「${deleting?.name ?? ''}」？`} description={deleting && downstreamOf(deleting, stages).length ? `下游任务 ${downstreamOf(deleting, stages).map(s => `「${s.name}」`).join('、')} 引用了它。先解除输入引用，再删除。` : '删除会生成一条新修订，历史仍保留；不会删除系统或发布版本。'} confirmLabel={deleting && downstreamOf(deleting, stages).length ? '知道了' : '删除任务'} cancelLabel="取消" danger={!deleting || downstreamOf(deleting, stages).length === 0} busy={apply.isPending} confirmDisabled={Boolean(deleting && downstreamOf(deleting, stages).length)} onConfirm={() => { if (deleting) void remove(deleting) }} onCancel={() => setDeleting(null)} />
      <ConfirmDialog open={Boolean(restoring)} title={`恢复到 v${restoring?.revisionNo ?? ''}？`} description="会用这条历史内容生成一条新的修订；当前草稿不会被删除，仍可在版本历史里回退。" confirmLabel="恢复为新修订" busy={restore.isPending} onConfirm={() => { if (restoring) restore.mutate(restoring) }} onCancel={() => setRestoring(null)} />
    </div>
  )
}

function TaskCard({ stage, selected, onClick, onEdit, onDelete, onMoveUp, onMoveDown }: { stage: StageContent; selected: boolean; onClick: () => void; onEdit: () => void; onDelete: () => void; onMoveUp: () => void; onMoveDown: () => void }) {
  return <div className={`fs-task ${selected ? 'selected' : ''}`} onClick={onClick} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') onClick() }}>
    <div className="fs-task-head"><b>{stage.name}</b>{selected && <span>编辑中</span>}</div>
    <p>{stage.description || stage.strategy_text || '尚未定义任务指令'}</p>
    <small>{stage.outputs.length ? `输出：${stage.outputs.map(o => o.name).join('、')}` : '输出未定义'} · {triggerLabel(stage.triggers)}</small>
    <div className="fs-task-actions" onClick={event => event.stopPropagation()}>
      <button title="上移" onClick={onMoveUp}>↑</button><button title="下移" onClick={onMoveDown}>↓</button>
      <button title="编辑" onClick={onEdit}><EditOutlined /></button><button title="删除" onClick={onDelete}><DeleteOutlined /></button>
    </div>
  </div>
}

function SelectedTask({ stage, stageByCode, archived, onEdit, onDelete }: { stage: StageContent; stageByCode: Map<string, string>; archived: boolean; onEdit: () => void; onDelete: () => void }) {
  return <div className="fs-selected-task"><div className="fs-task-head"><b>{stage.name}</b><span>当前任务</span></div><p>{stage.description || '尚未填写任务说明'}</p><div className="fs-config"><div className="fs-config-title">任务提示词 <button className="fs-inline-edit" title="编辑" disabled={archived} onClick={onEdit}><EditOutlined /> 编辑配置</button></div><p>{stage.strategy_text || '尚未定义策略指令。点击“编辑配置”写下判断方法。'}</p><div className="fs-ref-line"><span>输入</span>{stage.inputs.length ? stage.inputs.map(input => <b key={input.input_key}>{stageByCode.get(input.source_stage_code) ?? '上游'} / {input.source_output_key}</b>) : <b>无上游输入</b>}</div><div className="fs-output-line"><span>输出</span><b>{stage.outputs.length ? stage.outputs.map(output => output.name).join('、') : '未定义'}</b><small>{stage.permissions?.buy === 'auto' ? '买入自动' : '买入需确认'} · {stage.permissions?.sell === 'auto' ? '卖出自动' : '卖出需确认'}</small></div><div className="fs-test-line"><span>触发</span><b>{triggerLabel(stage.triggers)}</b><button onClick={onEdit} disabled={archived}><EditOutlined /> 编辑</button><button className="danger" title="删除" onClick={onDelete} disabled={archived}><DeleteOutlined /> 删除</button></div></div></div>
}
