import { AppstoreOutlined, FormOutlined, InboxOutlined, LogoutOutlined, MessageOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { aiApi, authApi, systemsApi } from '../api/endpoints'
import { AiCreateSheet } from '../features/ai/AiCreateSheet'
import { AiDock } from '../features/ai/AiDock'
import { ChatLauncher } from '../features/ai/ChatLauncher'
import { LoginPage } from '../features/auth/LoginPage'
import { StageCanvas } from '../features/systems/StageCanvas'
import '../styles/research-workspace.css'
import '../styles/research-night.css'

const layouts = [
  { id: 'right', label: '右侧停靠' },
  { id: 'float', label: '浮窗' },
  { id: 'page', label: '专注' },
] as const
type Layout = typeof layouts[number]['id']
type Theme = 'mist' | 'night'
const themeKey = 'platform.research.theme'

function ThemePicker({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  return (
    <label className="research-theme-picker">
      <span className="research-theme-dot" aria-hidden="true" />
      <select aria-label="界面主题" value={theme} onChange={event => onChange(event.target.value === 'night' ? 'night' : 'mist')}>
        <option value="mist">浅雾投研</option>
        <option value="night">夜航</option>
      </select>
    </label>
  )
}

function storedLayout(): Layout {
  const saved = localStorage.getItem('platform.research.layout')
  return layouts.find(layout => layout.id === saved)?.id ?? 'right'
}

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isLogin = location.pathname === '/login'
  const me = useQuery({ queryKey: ['me'], queryFn: authApi.me, retry: false, enabled: !isLogin })
  const systems = useQuery({ queryKey: ['systems', 'active'], queryFn: () => systemsApi.list('active'), enabled: me.isSuccess && !isLogin })
  const conversations = useQuery({ queryKey: ['ai-conversations'], queryFn: aiApi.listConversations, enabled: me.isSuccess && !isLogin })
  const [systemId, setSystemId] = useState(() => localStorage.getItem('chat.systemId') ?? '')
  const [activeId, setActiveId] = useState(() => localStorage.getItem('chat.conversationId'))
  const [sessionEpoch, setSessionEpoch] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem(themeKey) === 'night' ? 'night' : 'mist')
  const [layout, setLayout] = useState(storedLayout)
  const [minimized, setMinimized] = useState(false)
  const selected = systems.data?.find(system => system.id === systemId) ?? systems.data?.[0]
  const draft = useQuery({
    queryKey: ['draft', selected?.id],
    queryFn: () => systemsApi.draft(selected!.id),
    enabled: Boolean(selected),
  })
  const items = (conversations.data ?? []).filter(item => item.contextSystemId === selected?.id)
  const active = items.find(item => item.id === activeId)
  const name = me.data?.user.displayName || me.data?.user.email || ''

  useEffect(() => { if (selected) localStorage.setItem('chat.systemId', selected.id) }, [selected?.id])
  useEffect(() => { localStorage.setItem('platform.research.layout', layout) }, [layout])
  useEffect(() => { localStorage.setItem(themeKey, theme) }, [theme])
  useEffect(() => {
    if (activeId) localStorage.setItem('chat.conversationId', activeId)
    else localStorage.removeItem('chat.conversationId')
  }, [activeId])

  function chooseConversation(id: string | null) {
    setActiveId(id)
    setSessionEpoch(value => value + 1)
    setMinimized(false)
    setSidebarOpen(false)
  }

  const archive = useMutation({
    mutationFn: aiApi.archiveConversation,
    onSuccess: (_, id) => {
      qc.setQueryData<typeof items>(['ai-conversations'], previous => previous?.filter(item => item.id !== id))
      void qc.invalidateQueries({ queryKey: ['ai-conversations'] })
      if (id === activeId) chooseConversation(null)
    },
  })

  async function logout() {
    await authApi.logout()
    qc.clear()
    navigate('/login', { replace: true })
  }

  if (isLogin) return (
    <div className="research-entry" data-theme={theme}>
      <ThemePicker theme={theme} onChange={setTheme} />
      <LoginPage />
    </div>
  )
  if (me.isPending) return <div className="research-loading" data-theme={theme}>正在打开工作区…</div>
  if (me.isError) return <Navigate to="/login" replace />

  function refreshSystem() {
    void qc.invalidateQueries({ queryKey: ['systems'] })
    void qc.invalidateQueries({ queryKey: ['draft', selected?.id] })
  }

  const showDesk = !selected || layout !== 'page' || minimized
  const focusMode = layout === 'page' && !minimized && Boolean(selected)
  const docked = layout === 'right' && !minimized && Boolean(selected)

  return (
    <div className={`research-app ${selected ? 'research-canvas-app' : ''}`} data-theme={theme}>
      {sidebarOpen && <button className="research-sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-label="关闭会话侧栏" />}
      <aside className={`research-sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="系统和会话">
        <div className="research-brand"><span aria-hidden="true">验</span><strong>验法</strong></div>
        <button className="research-new" title="新建对话" aria-label="新建对话" disabled={!selected} onClick={() => chooseConversation(null)}><FormOutlined aria-hidden="true" /></button>
        <label className="research-system-picker">
          <span>交易系统</span>
          <select value={selected?.id ?? ''} disabled={!selected} onChange={(event) => {
            setSystemId(event.target.value)
            chooseConversation(null)
          }}>
            {!selected && <option value="">暂无系统</option>}
            {systems.data?.map(system => <option key={system.id} value={system.id}>{system.name}</option>)}
          </select>
        </label>
        <div className="research-history">
          <h2>最近对话</h2>
          {items.map(item => (
            <div className="research-history-row" key={item.id} data-selected={item.id === activeId}>
              <button onClick={() => chooseConversation(item.id)} aria-current={item.id === activeId ? 'true' : undefined}>
                <MessageOutlined /> <span>{item.title || '未命名对话'}</span>
              </button>
              <button className="research-archive" title="归档对话" aria-label={`归档 ${item.title || '未命名对话'}`}
                disabled={archive.isPending} onClick={() => archive.mutate(item.id)}><InboxOutlined /></button>
            </div>
          ))}
          {items.length === 0 && <p>暂无对话</p>}
          {archive.isError && <p role="alert">归档失败，请重试。</p>}
        </div>
        <footer className="research-account">
          <button onClick={() => setCreateOpen(true)}><PlusOutlined /> 创建交易系统</button>
          <div><span className="research-avatar" aria-hidden="true">{Array.from(name)[0] || '验'}</span><span>{name}</span>
            <button title="退出" aria-label="退出" onClick={logout}><LogoutOutlined /></button></div>
        </footer>
      </aside>

      <main className="research-main">
        <header className="research-topbar">
          <button className="research-sidebar-toggle" title="系统和会话" aria-label="打开会话侧栏" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(!sidebarOpen)}><AppstoreOutlined /></button>
          <div className="research-crumb"><span>交易工作区</span><RightOutlined /><b>{selected?.name ?? '交易系统'}</b></div>
          {selected && <div className="research-layout" aria-label="对话窗口布局">
            {layouts.map(item => (
              <button key={item.id} aria-pressed={!minimized && layout === item.id}
                onClick={() => { setLayout(item.id); setMinimized(false) }}>{item.label}</button>
            ))}
          </div>}
          <ThemePicker theme={theme} onChange={setTheme} />
        </header>

        <div className={`research-split ${docked ? 'is-docked' : ''} ${focusMode ? 'is-focused' : ''}`}>
          {showDesk && selected && draft.data ? <StageCanvas key={selected.id} systemId={selected.id} name={selected.name} draft={draft.data} theme={theme} /> : showDesk && <section className="research-desk">
            <div className="research-desk-inner">
              <header className="research-desk-heading">
                {draft.data && <span className="research-revision">草稿 · V{draft.data.revisionNo}</span>}
                <h1>{selected?.name ?? '交易系统'}</h1>
                {selected?.description && <p>{selected.description}</p>}
              </header>
              {selected ? <section className="research-stages" aria-label="系统阶段">
                <header><h2>系统阶段</h2></header>
                <p>{draft.isError ? '无法读取草稿。' : '正在读取草稿…'}</p>
              </section> : <div className="research-empty">
                <p>{systems.isPending ? '正在载入交易系统…' : systems.isError ? '无法载入交易系统。' : '创建一个系统后，就可以和 AI 一起推演策略与阶段。'}</p>
                {systems.isSuccess && <button onClick={() => setCreateOpen(true)}><PlusOutlined /> 创建交易系统</button>}
              </div>}
            </div>
          </section>}

          {selected && <div className={`research-chat layout-${layout}`} hidden={minimized}>
            <AiDock key={`${selected.id}:${sessionEpoch}`} systemId={selected.id} systemName={selected.name}
              open={!minimized} floating={layout === 'float'}
              theme={theme}
              conversationTitle={active?.title}
              controlledConversationId={conversations.isSuccess ? active?.id ?? null : null}
              onConversationChange={id => { setActiveId(id); void qc.invalidateQueries({ queryKey: ['ai-conversations'] }) }}
              onClose={() => setMinimized(true)}
              onToggleFloat={() => setLayout(layout === 'float' ? 'right' : 'float')}
              onApplied={refreshSystem}
              onArchived={() => { refreshSystem(); chooseConversation(null) }} />
          </div>}
        </div>
      </main>
      {selected && minimized && <ChatLauncher onRestore={() => setMinimized(false)} />}
      <AiCreateSheet open={createOpen} onClose={() => setCreateOpen(false)} onCreated={nextId => {
        setCreateOpen(false)
        setSystemId(nextId)
        chooseConversation(null)
        void qc.invalidateQueries({ queryKey: ['systems'] })
      }} />
    </div>
  )
}
