import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

export type MarketClockMode = 'live' | 'history'

type MarketClockValue = {
  mode: MarketClockMode
  date: string
  time: string
  snapshot: string
  progress: number
  setMode: (mode: MarketClockMode) => void
  setDate: (date: string) => void
  setTime: (time: string) => void
}

const MarketClockContext = createContext<MarketClockValue | null>(null)

function tradingProgress(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  const current = hour * 60 + minute
  if (current <= 570) return 0
  if (current <= 690) return (current - 570) / 240
  if (current < 780) return .5
  return Math.min(1, .5 + (current - 780) / 240)
}

export function MarketClockProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<MarketClockMode>('live')
  const [date, setDate] = useState('2026-06-18')
  const [time, setTime] = useState('10:30')

  const value = useMemo<MarketClockValue>(() => ({
    mode,
    date,
    time,
    snapshot: mode === 'live' ? '2026-06-24 15:00:03' : `${date} ${time}`,
    progress: mode === 'live' ? 1 : tradingProgress(time),
    setMode,
    setDate,
    setTime,
  }), [date, mode, time])

  return <MarketClockContext.Provider value={value}>{children}</MarketClockContext.Provider>
}

export function useMarketClock() {
  const value = useContext(MarketClockContext)
  if (!value) throw new Error('useMarketClock must be used within MarketClockProvider')
  return value
}
