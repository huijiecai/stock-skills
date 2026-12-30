import { useEffect, useState } from 'react'
import type { StageContent } from '../../api/types'

export interface StageDraftValue {
  /** Internal identity only; created by the server when omitted. Never shown to the user. */
  code?: string
  name: string
  description: string
  strategy_text: string
  permissions: { buy: 'confirm' | 'auto'; sell: 'confirm' | 'auto' }
}

export function StageSheet({ open, stage, onClose, onSave }: {
  open: boolean
  stage?: StageContent
  onClose: () => void
  onSave: (value: StageDraftValue) => Promise<void>
}) {
  const [value, setValue] = useState<StageDraftValue>({
    name: '', description: '', strategy_text: '',
    permissions: { buy: 'confirm', sell: 'confirm' },
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setValue({
      code: stage?.code,
      name: stage?.name ?? '',
      description: stage?.description ?? '',
      strategy_text: stage?.strategy_text ?? '',
      permissions: stage?.permissions ?? { buy: 'confirm', sell: 'confirm' },
    })
    setError('')
  }, [open, stage])

  if (!open) return null
  const update = (key: 'name' | 'description' | 'strategy_text', v: string) => setValue(prev => ({ ...prev, [key]: v }))
  const setPermission = (side: 'buy' | 'sell', v: 'confirm' | 'auto') => setValue(prev => ({ ...prev, permissions: { ...prev.permissions, [side]: v } }))
  const valid = Boolean(value.name.trim())

  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <form className="sheet stage-sheet" onMouseDown={e => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault(); if (!valid) return
          setBusy(true); setError('')
          try { await onSave({ ...value, name: value.name.trim() }) }
          catch (err) { setError((err as Error).message) }
          finally { setBusy(false) }
        }}>
        <header className="sheet-head stage-sheet-head">
          <div>
            <span className="stage-sheet-kicker">系统定义 / 阶段</span>
            <h3>{stage ? '编辑阶段' : '新建阶段'}</h3>
            <p>一条可以被执行、观察和证伪的判断指令。</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="关闭">×</button>
        </header>

        <div className="sheet-body stage-sheet-body">
          <section className="stage-section">
            <div className="stage-section-head"><span>01</span><div><b>阶段身份</b><p>先让系统知道这一步负责什么。</p></div></div>
            <div className="stage-form-grid">
              <label className="field"><span>阶段名称</span>
                <input value={value.name} onChange={e => update('name', e.target.value)} placeholder="盘前定方向" autoFocus />
              </label>
              <label className="field"><span>一句话说明</span>
                <input value={value.description} onChange={e => update('description', e.target.value)}
                  placeholder="这个阶段负责判断什么" />
              </label>
            </div>
          </section>

          <section className="stage-section">
            <div className="stage-section-head"><span>02</span><div><b>策略指令</b><p>写清楚观察对象、触发条件、退出条件。</p></div></div>
            <label className="field">
              <textarea rows={10} value={value.strategy_text} onChange={e => update('strategy_text', e.target.value)}
                placeholder="例如：开盘先看板块排名，只在前 8 的板块里选首板；开盘 30 分钟不能确认则不参与。" />
              <span className="stage-field-foot">
                <small>可执行、可观察、可证伪。不要写“感觉强”这种无法复核的描述。</small>
                <small className="stage-count">{value.strategy_text.length} 字</small>
              </span>
            </label>
          </section>

          <section className="stage-section">
            <div className="stage-section-head"><span>03</span><div><b>执行权限</b><p>AI 执行到这里时，是直接做还是先问你。</p></div></div>
            <div className="permission-cards">
              {(['buy', 'sell'] as const).map(side => (
                <div className="permission-card" key={side}>
                  <div className="permission-card-head"><b>{side === 'buy' ? '买入' : '卖出'}</b><span>{value.permissions[side] === 'auto' ? '自动执行' : '需要确认'}</span></div>
                  <div className="segmented" role="group" aria-label={side === 'buy' ? '买入权限' : '卖出权限'}>
                    <button type="button" className={value.permissions[side] === 'confirm' ? 'on' : ''}
                      onClick={() => setPermission(side, 'confirm')}>需确认</button>
                    <button type="button" className={value.permissions[side] === 'auto' ? 'on' : ''}
                      onClick={() => setPermission(side, 'auto')}>自动</button>
                  </div>
                </div>
              ))}
            </div>
            <small className="field-hint">高风险权限变更会在提案里单独标出，并需要再次确认。</small>
          </section>

          {error && <p className="auth-error" role="alert">{error}</p>}
        </div>

        <footer className="sheet-foot stage-sheet-foot">
          <span className="stage-foot-note">保存只写入工作草稿，不会发布版本。</span>
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button type="submit" className="btn primary" disabled={!valid || busy}>
            {busy ? '保存中…' : stage ? '保存修改' : '创建阶段'}
          </button>
        </footer>
      </form>
    </div>
  )
}
