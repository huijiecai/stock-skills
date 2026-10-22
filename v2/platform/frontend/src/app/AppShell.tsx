import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FolderOpenOutlined, MessageOutlined, RiseOutlined, WalletOutlined,
} from '@ant-design/icons'
import { Route, Routes, useLocation, useNavigate } from 'react-router'
import { authApi } from '../api/endpoints'
import { LoginPage } from '../features/auth/LoginPage'
import { AiWorkspacePage } from '../features/ai/AiWorkspacePage'
import { SystemsPage } from '../features/systems/SystemsPage'
import { SystemWorkspace } from '../features/systems/SystemWorkspace'
import { DockProvider } from '../features/ai/dockContext'

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const me = useQuery({ queryKey: ['me'], queryFn: () => authApi.me(), retry: false })

  if (location.pathname === '/login') {
    return <Routes><Route path="/login" element={<LoginPage />} /></Routes>
  }
  if (me.isLoading) {
    return <div className="page-shell"><div className="empty-state">加载中…</div></div>
  }
  if (me.isError) {
    navigate('/login', { replace: true })
    return null
  }

  const view = location.pathname.startsWith('/systems') ? 'systems'
    : location.pathname.startsWith('/ai') || location.pathname === '/' ? 'overview' : ''
  const displayName = me.data?.user.displayName ?? ''
  const initials = displayName.slice(0, 1).toUpperCase() || 'U'

  const logout = async () => {
    await authApi.logout()
    qc.clear()
    navigate('/login')
  }

  return (
    <DockProvider>
      <div className="prototype-app">
        <header className="platform-header">
          <div className="header-inner">
            <button className="brand" onClick={() => navigate('/ai')}
              aria-label="返回 AI 工作台">
              <span className="brand-mark"><RiseOutlined /></span>
              <span>
                <strong>验法</strong>
                <small>交易系统经营平台</small>
              </span>
            </button>
            <nav className="main-nav" aria-label="产品主导航">
              <button className={`nav-item ${view === 'overview' ? 'active' : ''}`}
                onClick={() => navigate('/ai')}>
                <MessageOutlined />AI 工作台
              </button>
              <button className={`nav-item ${view === 'systems' ? 'active' : ''}`}
                onClick={() => navigate('/systems')}>
                <FolderOpenOutlined />交易系统
              </button>
              <button className="nav-item" disabled title="账户域随 M4 开放">
                <WalletOutlined />账户
              </button>
            </nav>
            <div className="header-actions">
              <span className="header-divider" />
              <button className="avatar" onClick={logout}
                title={`${displayName} · 点击退出`}>{initials}</button>
            </div>
          </div>
        </header>
        <Routes>
          <Route path="/" element={<AiWorkspacePage />} />
          <Route path="/ai" element={<AiWorkspacePage />} />
          <Route path="/systems" element={<SystemsPage />} />
          <Route path="/systems/:systemId" element={<SystemWorkspace />} />
          <Route path="*" element={<main className="page-shell">
            <div className="empty-state">页面不存在</div>
          </main>} />
        </Routes>
      </div>
    </DockProvider>
  )
}
