import { useEffect, useState } from 'react'
import type { SystemSummary } from '../../api/types'

export function SystemSettings({ open, system, onClose, onSave, onArchive }: {
  open: boolean
  system: SystemSummary
  onClose: () => void
  onSave: (value: { name: string; code: string; description: string }) => Promise<void>
  onArchive: (archived: boolean) => Promise<void>
}) {
  const [name, setName] = useState(system.name)
  const [code, setCode] = useState(system.code)
  const [description, setDescription] = useState(system.description)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setName(system.name); setCode(system.code); setDescription(system.description); setError('')
  }, [open, system])

  if (!open) return null
  const archived = system.archivedAt != null
  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <form className="sheet small" onMouseDown={e => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError('')
          try { await onSave({ name, code: code.toUpperCase(), description }) }
          catch (err) { setError((err as Error).message) }
          finally { setBusy(false) }
        }}>
        <header className="sheet-head">
          <div><h3>系统信息</h3><p>修改会生成一条新修订</p></div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="关闭">×</button>
        </header>
        <div className="sheet-body">
          <label className="field"><span>名称</span>
            <input value={name} onChange={e => setName(e.target.value)} />
          </label>
          <label className="field"><span>说明</span>
            <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} />
          </label>
          {error && <p className="auth-error">{error}</p>}
        </div>
        <footer className="sheet-foot">
          <button type="button" className="btn danger" onClick={() => onArchive(!archived)}>
            {archived ? '恢复系统' : '归档系统'}
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button type="submit" className="btn primary" disabled={busy || archived}>
            {busy ? '保存中…' : '保存'}
          </button>
        </footer>
      </form>
    </div>
  )
}
