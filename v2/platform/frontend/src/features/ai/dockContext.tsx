import { createContext, useContext, useEffect, useState } from 'react'

/** 停靠栏视图偏好（仅收起/宽度；会话与提案状态归服务端——前端设计 §6/§8.5）。 */
interface DockState {
  open: boolean
  width: number
  setOpen: (v: boolean) => void
  setWidth: (w: number) => void
}

const DockContext = createContext<DockState>({ open: false, width: 400, setOpen: () => {}, setWidth: () => {} })

const KEY = 'platform.aiDock'

export function DockProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      return { open: Boolean(saved.open), width: clampWidth(saved.width ?? 400) }
    } catch {
      return { open: false, width: 400 }
    }
  })
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state))
  }, [state])
  return (
    <DockContext.Provider value={{
      open: state.open, width: state.width,
      setOpen: (open) => setState((s) => ({ ...s, open })),
      setWidth: (width) => setState((s) => ({ ...s, width: clampWidth(width) })),
    }}>
      {children}
    </DockContext.Provider>
  )
}

function clampWidth(w: number): number {
  return Math.min(640, Math.max(320, Number.isFinite(w) ? w : 400))
}

export function useDock(): DockState {
  return useContext(DockContext)
}
