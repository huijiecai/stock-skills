import { MessageOutlined } from '@ant-design/icons'
import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'

const positionKey = 'platform.aiLauncher.position'

function storedPosition() {
  try {
    const position: unknown = JSON.parse(localStorage.getItem(positionKey) ?? 'null')
    if (Array.isArray(position) && position.length === 2 && position.every(Number.isFinite)) {
      return position as [number, number]
    }
  } catch { /* Start in the default corner if stored data is invalid. */ }
  return null
}

export function ChatLauncher({ onRestore }: { onRestore: () => void }) {
  const [position, setPosition] = useState(storedPosition)
  const gesture = useRef<{ pointer: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null)

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    const { left, top } = event.currentTarget.getBoundingClientRect()
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = gesture.current
    if (!start || start.pointer !== event.pointerId || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const x = event.clientX - start.x
    const y = event.clientY - start.y
    if (!start.moved && Math.hypot(x, y) < 5) return
    start.moved = true
    const next: [number, number] = [Math.max(8, start.left + x), Math.max(8, start.top + y)]
    next[0] = Math.min(next[0], window.innerWidth - event.currentTarget.offsetWidth - 8)
    next[1] = Math.min(next[1], window.innerHeight - event.currentTarget.offsetHeight - 8)
    setPosition(next)
  }

  return (
    <button className="research-launcher" title="拖动位置，点击恢复" aria-label="恢复 AI 对话"
      style={position ? {
        left: `clamp(8px, ${position[0]}px, calc(100vw - 120px))`,
        top: `clamp(8px, ${position[1]}px, calc(100dvh - 60px))`,
        right: 'auto', bottom: 'auto',
      } : undefined}
      onPointerDown={start} onPointerMove={move}
      onPointerUp={() => { if (gesture.current?.moved) localStorage.setItem(positionKey, JSON.stringify(position)) }}
      onPointerCancel={() => { gesture.current = null }}
      onClick={event => {
        if (event.detail === 0 || !gesture.current?.moved) onRestore()
        gesture.current = null
      }}>
      <MessageOutlined /> AI 对话
    </button>
  )
}
