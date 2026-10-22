import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ArrowRight, BarChart3, Clock3, Command, Layers3, Search, TrendingUp, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useMarketSnapshot } from './useMarketSnapshot'

type GlobalSearchProps = { open: boolean; onClose: () => void }
type SearchResult = {
  id: string
  name: string
  code: string
  meta: string
  kind: '股票' | '指数' | '板块'
  value: string
  change: number
  path: string
}

export default function GlobalSearch({ open, onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const { conceptSectors, indices, quotes, regionSectors, sectors } = useMarketSnapshot()
  const allResults = useMemo<SearchResult[]>(() => [
    ...indices.map(item => ({ id: `index-${item.code}`, name: item.name, code: item.code, meta: '核心指数', kind: '指数' as const, value: item.price.toFixed(2), change: item.change, path: `/index/${item.code}` })),
    ...[...sectors, ...conceptSectors, ...regionSectors].map(item => ({ id: `sector-${item.code}`, name: item.name, code: item.code, meta: `领涨 ${item.leader}`, kind: '板块' as const, value: item.amount, change: item.change, path: `/sector/${encodeURIComponent(item.name)}` })),
    ...quotes.map(item => ({ id: `stock-${item.code}`, name: item.name, code: item.code, meta: item.sector, kind: '股票' as const, value: item.price.toFixed(2), change: item.change, path: `/stock/${item.code}` })),
  ], [conceptSectors, indices, quotes, regionSectors, sectors])
  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return [...allResults.filter(item => item.kind === '指数').slice(0, 2), ...allResults.filter(item => item.kind === '股票').slice(0, 4)]
    return allResults.filter(item => `${item.code}${item.name}${item.meta}${item.kind}`.toLowerCase().includes(normalized)).slice(0, 10)
  }, [allResults, query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIndex(0)
    window.setTimeout(() => inputRef.current?.focus(), 30)
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  if (!open) return null
  const select = (result: SearchResult) => { navigate(result.path); onClose() }
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex(index => Math.min(results.length - 1, index + 1)) }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex(index => Math.max(0, index - 1)) }
    if (event.key === 'Enter' && results[activeIndex]) select(results[activeIndex])
  }

  return (
    <div className="terminal-search-backdrop" role="presentation" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <section className="terminal-search-dialog" role="dialog" aria-modal="true" aria-label="全局搜索">
        <div className="terminal-search-input"><Search size={18} /><input ref={inputRef} value={query} onChange={event => { setQuery(event.target.value); setActiveIndex(0) }} onKeyDown={onKeyDown} placeholder="搜索指数、板块、股票代码或名称" aria-label="搜索指数、板块、股票代码或名称" /><kbd>ESC</kbd><button onClick={onClose} aria-label="关闭搜索"><X size={16} /></button></div>
        <div className="terminal-search-label"><span>{query ? `全部数据 · ${results.length} 个结果` : '常用入口'}</span><small><Command size={10} /> K 随时唤起</small></div>
        <div className="terminal-search-results">
          {results.map((item, index) => <button key={item.id} className={activeIndex === index ? 'is-active' : ''} onMouseEnter={() => setActiveIndex(index)} onClick={() => select(item)}>
            <span className={`search-market-tag is-${item.kind === '指数' ? 'index' : item.kind === '板块' ? 'sector' : 'stock'}`}>{item.kind}</span>
            <span className="search-symbol"><strong>{item.name}</strong><small>{item.code} · {item.meta}</small></span>
            <span className="search-quote"><strong>{item.value}</strong><small className={item.change >= 0 ? 'quote-up' : 'quote-down'}>{item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%</small></span>
            {item.kind === '指数' ? <BarChart3 size={14} /> : item.kind === '板块' ? <Layers3 size={14} /> : query ? <TrendingUp size={14} /> : <Clock3 size={14} />}
            <ArrowRight size={14} />
          </button>)}
          {!results.length && <div className="terminal-empty"><Search size={21} /><strong>没有匹配结果</strong><span>尝试指数、板块、股票代码或名称。</span></div>}
        </div>
        <footer className="terminal-search-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span></footer>
      </section>
    </div>
  )
}
