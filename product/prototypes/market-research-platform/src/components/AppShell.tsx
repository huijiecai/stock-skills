import { useCallback, useEffect, useState } from 'react'
import { ChartNoAxesCombined, Command, Database, FlaskConical, History, Radio, Search, Star, TableProperties } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import GlobalSearch from './GlobalSearch'
import { MarketClockProvider, useMarketClock } from './MarketClockContext'
import { ResearchStoreProvider } from './ResearchStoreContext'
import { useMarketSnapshot } from './useMarketSnapshot'

const navItems = [
  { path: '/', label: '看盘', icon: ChartNoAxesCombined },
  { path: '/workbench', label: '研究台', icon: FlaskConical },
  { path: '/watchlist', label: '观察池', icon: Star },
  { path: '/limits', label: '机会', icon: TableProperties },
  { path: '/data', label: '数据', icon: Database },
]

function AppShellContent() {
  const [searchOpen, setSearchOpen] = useState(false)
  const { pathname } = useLocation()
  const clock = useMarketClock()
  const { indices } = useMarketSnapshot()
  const openSearch = useCallback(() => setSearchOpen(true), [])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [openSearch])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 })
  }, [pathname])

  return (
    <div className="terminal-shell">
      <header className="terminal-header">
        <NavLink to="/" className="terminal-brand" aria-label="ASTOCK 行情首页">
          <span className="terminal-brand__mark"><i /><i /><i /></span>
          <strong>ASTOCK</strong>
          <small>市场数据终端</small>
        </NavLink>

        <nav className="terminal-nav" aria-label="主导航">
          {navItems.map(item => (
            <NavLink key={item.path} to={item.path} end={item.path === '/'} className={({ isActive }) => isActive ? 'terminal-nav__item is-active' : 'terminal-nav__item'}>
              <item.icon size={15} strokeWidth={1.8} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="terminal-header__actions">
          <button className="terminal-search-trigger" onClick={openSearch} aria-label="全局搜索" title="全局搜索">
            <Search size={15} />
            <span>代码 / 名称 / 板块</span>
            <kbd><Command size={10} />K</kbd>
          </button>
          <span className="terminal-connection is-demo"><i />DEMO</span>
        </div>
      </header>

      <section className="global-ticker" aria-label="主要指数行情">
        <div className="global-market-clock" aria-label="市场时间">
          <div className="clock-mode-switch">
            <button className={clock.mode === 'live' ? 'is-active' : ''} onClick={() => clock.setMode('live')}><Radio size={12} />快照</button>
            <button className={clock.mode === 'history' ? 'is-active' : ''} onClick={() => clock.setMode('history')}><History size={12} />回看</button>
          </div>
          {clock.mode === 'live'
            ? <span className="live-clock-state"><i />演示日 <time>15:00:03</time></span>
            : <div className="history-clock-inputs"><input type="date" max="2026-06-24" value={clock.date} onChange={event => clock.setDate(event.target.value)} onInput={event => clock.setDate(event.currentTarget.value)} aria-label="历史日期" /><input type="time" min="09:30" max="15:00" value={clock.time} onChange={event => clock.setTime(event.target.value)} onInput={event => clock.setTime(event.currentTarget.value)} aria-label="历史时间" /></div>}
        </div>
        <div className="global-ticker__quotes">
          {indices.map(index => (
            <NavLink to={`/index/${index.code}`} key={index.code} className="global-ticker__quote">
              <span>{index.name}</span>
              <strong>{index.price.toFixed(2)}</strong>
              <em className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.change >= 0 ? '+' : ''}{index.change.toFixed(2)}%</em>
              <small>{index.amount}</small>
            </NavLink>
          ))}
        </div>
        <span className="global-ticker__source">TDX 契约 · 样本数据</span>
      </section>

      <main className="terminal-main"><Outlet /></main>

      <nav className="terminal-mobile-nav" aria-label="移动端主导航">
        {navItems.map(item => (
          <NavLink key={item.path} to={item.path} end={item.path === '/'} className={({ isActive }) => isActive ? 'is-active' : ''}>
            <item.icon size={19} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <GlobalSearch open={searchOpen} onClose={closeSearch} />
    </div>
  )
}

export default function AppShell() {
  return <MarketClockProvider><ResearchStoreProvider><AppShellContent /></ResearchStoreProvider></MarketClockProvider>
}
