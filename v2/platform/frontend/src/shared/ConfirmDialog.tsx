import { CloseOutlined } from '@ant-design/icons'

export function ConfirmDialog({ open, title, description, confirmLabel = '确认', cancelLabel = '取消', danger = false, busy = false, confirmDisabled = false, onConfirm, onCancel }: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null
  return (
    <div className="confirm-backdrop" onMouseDown={onCancel}>
      <section className="confirm-dialog" role="dialog" aria-modal="true" aria-label={title} onMouseDown={event => event.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="关闭"><CloseOutlined /></button>
        </header>
        <p>{description}</p>
        <footer>
          <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button type="button" className={danger ? 'btn danger' : 'btn primary'} onClick={onConfirm} disabled={busy || confirmDisabled}>
            {busy ? '处理中…' : confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  )
}
