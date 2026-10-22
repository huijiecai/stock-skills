import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { watchlistSeed } from '../data/market'

export type ResearchStatus = '待验证' | '跟踪中' | '已确认' | '已失效'
export type ResearchRecord = {
  status: ResearchStatus
  thesis: string
  evidence: string
  invalidation: string
  nextReview: string
  updatedAt: string
}

type ResearchStoreValue = {
  groups: Record<string, string[]>
  records: Record<string, ResearchRecord>
  createGroup: (name: string) => boolean
  addStock: (group: string, code: string) => void
  removeStock: (group: string, code: string) => void
  removeStockEverywhere: (code: string) => void
  updateRecord: (code: string, patch: Partial<ResearchRecord>) => void
}

type ResearchState = {
  groups: Record<string, string[]>
  records: Record<string, ResearchRecord>
}

const STORAGE_KEY = 'astock.market-research.v2'
const ResearchStoreContext = createContext<ResearchStoreValue | null>(null)

const seedRecords: Record<string, ResearchRecord> = {
  '002463': {
    status: '跟踪中',
    thesis: 'AI 服务器与高速互联需求向上，PCB 高端化带来订单和盈利弹性。',
    evidence: '板块强度居前；成交额放大；价格站上观察区间。',
    invalidation: '板块强度跌出前五，或放量跌破前一交易日低点。',
    nextReview: '2026-06-25',
    updatedAt: '2026-06-24 15:00',
  },
}

function initialState(): ResearchState {
  if (typeof window === 'undefined') return { groups: watchlistSeed, records: seedRecords }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return { groups: watchlistSeed, records: seedRecords }
    const parsed = JSON.parse(stored) as Partial<ResearchState>
    return {
      groups: parsed.groups && typeof parsed.groups === 'object' ? parsed.groups : watchlistSeed,
      records: parsed.records && typeof parsed.records === 'object' ? parsed.records : seedRecords,
    }
  } catch {
    return { groups: watchlistSeed, records: seedRecords }
  }
}

export function ResearchStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ResearchState>(initialState)

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const value = useMemo<ResearchStoreValue>(() => ({
    groups: state.groups,
    records: state.records,
    createGroup: name => {
      const normalized = name.trim()
      if (!normalized || state.groups[normalized]) return false
      setState(current => ({ ...current, groups: { ...current.groups, [normalized]: [] } }))
      return true
    },
    addStock: (group, code) => setState(current => {
      const currentCodes = current.groups[group] ?? []
      if (currentCodes.includes(code)) return current
      return { ...current, groups: { ...current.groups, [group]: [...currentCodes, code] } }
    }),
    removeStock: (group, code) => setState(current => ({
      ...current,
      groups: { ...current.groups, [group]: (current.groups[group] ?? []).filter(item => item !== code) },
    })),
    removeStockEverywhere: code => setState(current => ({
      ...current,
      groups: Object.fromEntries(Object.entries(current.groups).map(([name, codes]) => [name, codes.filter(item => item !== code)])),
    })),
    updateRecord: (code, patch) => setState(current => {
      const previous = current.records[code] ?? { ...seedRecords['002463'], status: '待验证', thesis: '', evidence: '', invalidation: '', nextReview: '' }
      return {
        ...current,
        records: {
          ...current.records,
          [code]: {
            ...previous,
            ...patch,
            updatedAt: new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', hour12: false }).format(new Date()),
          },
        },
      }
    }),
  }), [state])

  return <ResearchStoreContext.Provider value={value}>{children}</ResearchStoreContext.Provider>
}

export function useResearchStore() {
  const value = useContext(ResearchStoreContext)
  if (!value) throw new Error('useResearchStore must be used within ResearchStoreProvider')
  return value
}
