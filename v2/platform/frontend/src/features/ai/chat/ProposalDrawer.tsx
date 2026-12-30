import { CloseOutlined } from '@ant-design/icons'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { Proposal } from '../../../api/types'

export function ProposalDrawer({ proposal, onClose, onApply, onReject, busy, error, theme }: {
  proposal: Proposal
  onClose: () => void
  onApply: () => void
  onReject: () => void
  busy: boolean
  error?: string
  theme?: 'mist' | 'night'
}) {
  const deleting = proposal.preview.kind === 'deleteSystem'
  const conflict = proposal.status === 'conflict'
  const stages = proposal.preview.stageChanges
  const changes = proposal.preview.strategyChanges ?? []
  const permissions = proposal.preview.permissionsChanges ?? []
  const fields = Object.entries(proposal.preview.systemFields ?? {})
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="proposal-backdrop" data-theme={theme} onMouseDown={onClose}>
      <section className="proposal-drawer" role="dialog" aria-modal="true" aria-label="变更检查器" onMouseDown={event => event.stopPropagation()}>
        <header>
          <div>
            <span className="proposal-kicker">变更检查器</span>
            <h2>{deleting ? '归档系统' : '修改提案'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭"><CloseOutlined /></button>
        </header>
        <div className="proposal-body">
          <p className="proposal-summary">{proposal.summary}</p>
          {deleting && <p className="proposal-danger">将归档「{proposal.preview.system?.name ?? '当前系统'}」。历史与修订会保留，但系统不可再编辑。</p>}
          {stages?.removed.map(stage => <p key={stage.code} className="proposal-removed">删除阶段：{stage.name}（{stage.code}）</p>)}
          {stages?.added.map(stage => <p key={stage.code} className="proposal-added">新增阶段：{stage.name}（{stage.code}）</p>)}
          {changes.map(change => (
            <div className="proposal-diff" key={change.stageCode}>
              <div className="proposal-stage">{change.stageName || '阶段'}</div>
              {change.before && <div className="before"><span>修改前</span>{change.before}</div>}
              <div className="after"><span>修改后</span>{change.after}</div>
            </div>
          ))}
          {permissions.map(change => (
            <div className="proposal-diff" key={`perm-${change.stageCode}`}>
              <div className="proposal-stage">{change.stageName || '阶段'} · 权限</div>
              <div className="before"><span>修改前</span>买入 {change.before.buy === 'auto' ? '自动' : '需确认'} · 卖出 {change.before.sell === 'auto' ? '自动' : '需确认'}</div>
              <div className="after"><span>修改后</span>买入 {change.after.buy === 'auto' ? '自动' : '需确认'} · 卖出 {change.after.sell === 'auto' ? '自动' : '需确认'}</div>
            </div>
          ))}
          {fields.map(([key, [before, after]]) => (
            <div className="proposal-diff" key={key}>
              <div className="proposal-stage">{key}</div>
              <div className="before"><span>修改前</span>{String(before)}</div>
              <div className="after"><span>修改后</span>{String(after)}</div>
            </div>
          ))}
          <p className="proposal-note">应用只会写入工作草稿，不会发布版本。</p>
          {conflict && <p className="proposal-error">草稿已经更新，这份提案基于旧修订，需要重新生成。</p>}
          {error && <p className="proposal-error" role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" className="btn ghost" onClick={onReject} disabled={busy}>取消</button>
          <button type="button" className={deleting ? 'btn danger' : 'btn primary'} onClick={onApply} disabled={busy || conflict}>
            {busy ? '应用中…' : deleting ? '应用并归档' : '应用修改'}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
