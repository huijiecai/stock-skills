import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { authApi } from '../../api/endpoints'

export function LoginPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setBusy(true)
    try {
      if (mode === 'login') await authApi.login(email, password)
      else await authApi.register(email, password, displayName)
      await qc.invalidateQueries({ queryKey: ['me'] })
      navigate('/systems', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand">
          <span className="auth-mark" aria-hidden="true">验</span>
          <h1>验法</h1>
          <p>交易策略工作台</p>
        </div>
        <div className="auth-tabs">
          <button type="button" className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError('') }}>登录</button>
          <button type="button" className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => { setMode('register'); setError('') }}>注册</button>
        </div>
        <div className="auth-form">
          <label className="field"><span>邮箱</span>
            <input type="email" autoComplete="username" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="owner@trader.local" required />
          </label>
          {mode === 'register' && (
            <label className="field"><span>昵称</span>
              <input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="怎么称呼你" />
            </label>
          )}
          <label className="field"><span>密码</span>
            <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 8 位" required />
          </label>
          {error && <p className="auth-error">{error}</p>}
          <button className="btn primary auth-submit" type="submit" disabled={busy}>
            {busy ? '处理中…' : mode === 'login' ? '进入工作台' : '注册并进入'}
          </button>
          <button type="button" className="auth-switch"
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? '第一次使用？创建账号' : '已有账号？返回登录'}
          </button>
        </div>
      </form>
    </div>
  )
}
