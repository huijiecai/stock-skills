import { ArrowRightOutlined, PlusOutlined, RobotOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { systemsApi } from '../../api/endpoints'
import type { SystemSummary } from '../../api/types'
import { directoryStatus, systemIcon } from '../../shared/systemIcons'
import { AiCreateSheet } from '../ai/AiCreateSheet'

export function SystemsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [aiCreating, setAiCreating] = useState(false)

  const systems = useQuery({ queryKey: ['systems', 'active'], queryFn: () => systemsApi.list('active') })
  const create = useMutation({
    mutationFn: (payload: { name: string; code: string; description: string }) => systemsApi.create(payload),
    onSuccess: (system) => {
      qc.invalidateQueries({ queryKey: ['systems'] })
      navigate(`/systems/${system.id}`)
    },
  })

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">交易系统</div>
          <h1 className="page-title">你的方法，都在这里</h1>
          <p className="page-lede">开发、试跑、验证、发布、部署，一套系统一条证据链。</p>
        </div>
        <div className="page-actions">
          <button className="btn ghost" onClick={() => setAiCreating(true)}>
            <RobotOutlined /> AI 新建
          </button>
          <button className="btn primary" onClick={() => setCreating(true)}>
            <PlusOutlined /> 新建系统
          </button>
        </div>
      </div>

      <div className="systems-grid">
        {systems.isLoading && [0, 1, 2].map(i => (
          <div className="system-card" key={i} aria-hidden="true">
            <div className="skeleton" style={{ width: 34, height: 34 }} />
            <div className="skeleton" style={{ width: '55%', height: 22, marginTop: 20 }} />
            <div className="skeleton" style={{ width: '85%', marginTop: 8 }} />
            <div className="skeleton" style={{ width: '70%', height: 32, marginTop: 'auto' }} />
          </div>
        ))}
        {(systems.data ?? []).map(system => (
          <SystemCard key={system.id} system={system} onClick={() => navigate(`/systems/${system.id}`)} />
        ))}
        {!systems.isLoading && systems.data?.length === 0 && (
          <div className="empty" style={{ gridColumn: '1 / -1' }}>
            还没有系统。创建第一套，把判断写下来。
          </div>
        )}
      </div>

      {creating && <CreateSystemSheet onClose={() => setCreating(false)}
        onCreate={async (payload) => { await create.mutateAsync(payload) }} error={create.error as Error | null} />}
      <AiCreateSheet open={aiCreating} onClose={() => setAiCreating(false)}
        onCreated={(systemId) => { setAiCreating(false); navigate(`/systems/${systemId}`) }} />
    </main>
  )
}

function SystemCard({ system, onClick }: { system: SystemSummary; onClick: () => void }) {
  const { Icon, color } = systemIcon(system.iconKey)
  const status = directoryStatus(system)
  const statusClass = status === '已发布' ? 'published' : status === '有修改' ? 'dirty' : status === '已归档' ? 'archived' : ''
  return (
    <button className="system-card" onClick={onClick}>
      <div className="system-card-top">
        <span className="system-icon" style={{ background: `${color}12`, color }}><Icon /></span>
        <span className={`system-status ${statusClass}`}>{status}</span>
      </div>
      <h2>{system.name}</h2>
      <p className="desc">{system.description || '还没有写这套系统的判断说明'}</p>
      <div className="system-stats">
        <span>阶段<b>{system.stageCount}</b></span>
        <span>草稿修订<b>v{system.revisionNo}</b></span>
        <span>发布版<b>{system.latestReleaseVersion != null ? `v${system.latestReleaseVersion}` : '—'}</b></span>
      </div>
      <div className="system-foot">
        <span className="chip">{system.latestReleaseVersion != null ? '已发布' : '尚未发布'}</span>
        <span className="chip">仅定义</span>
        <span className="chip">{formatTime(system.lastActivityAt)}</span>
        <ArrowRightOutlined />
      </div>
    </button>
  )
}

function CreateSystemSheet({ onClose, onCreate, error }: {
  onClose: () => void
  onCreate: (payload: { name: string; code: string; description: string }) => Promise<void>
  error: Error | null
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = name.trim().length > 0
  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <form className="sheet small" onMouseDown={e => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault(); if (!valid) return
          setBusy(true)
          try { await onCreate({ name: name.trim(), code: '', description: description.trim() }) }
          finally { setBusy(false) }
        }}>
        <header className="sheet-head">
          <div><h3>新建系统</h3><p>先写名称和判断说明，阶段可以在工作区里补</p></div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="关闭">×</button>
        </header>
        <div className="sheet-body">
          <label className="field"><span>系统名称</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="例如：首板接力" autoFocus />
          </label>
          <label className="field"><span>一句话说明</span>
            <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)}
              placeholder="这套系统靠什么判断赚钱？" />
          </label>
          {error && <p className="auth-error">{error.message}</p>}
        </div>
        <footer className="sheet-foot">
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!valid || busy} type="submit">
            {busy ? '创建中…' : '创建系统'}
          </button>
        </footer>
      </form>
    </div>
  )
}

function formatTime(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}
