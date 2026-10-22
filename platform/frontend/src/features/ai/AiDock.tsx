import { CloseOutlined } from '@ant-design/icons'
import { useEffect, useRef } from 'react'
import { useDock } from './dockContext'
import { AiChat } from './AiChat'

/** 系统内停靠栏：统一工作台的停靠形态（前端设计 §8.5）。
 *  样式采用原型 ai-dock-host 体系：固定右侧覆盖层、可拖宽 320–640、双击复位、窄屏全屏。 */
export function AiDock(props: {
  systemId: string
  systemName?: string
  stageOptions: { id: string; name: string; code: string }[]
  conversationId: string | null
  onConversationCreated: (id: string) => void
  onApplied?: () => void
}) {
  const dock = useDock()
  const dragging = useRef(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    document.body.classList.toggle('ai-dock-narrow', mq.matches)
    const onChange = () => document.body.classList.toggle('ai-dock-narrow', mq.matches)
    mq.addEventListener('change', onChange)
    return () => {
      mq.removeEventListener('change', onChange)
      document.body.classList.remove('ai-dock-narrow')
    }
  }, [])

  const startResize = (event: React.MouseEvent) => {
    event.preventDefault()
    dragging.current = true
    const startX = event.clientX
    const startWidth = dock.width
    document.body.classList.add('ai-dock-resizing')
    const onMove = (moveEvent: MouseEvent) => {
      if (!dragging.current) return
      const maxWidth = Math.max(360, window.innerWidth - 560)
      dock.setWidth(Math.min(Math.min(640, maxWidth),
        Math.max(320, startWidth + (startX - moveEvent.clientX))))
    }
    const onUp = () => {
      dragging.current = false
      document.body.classList.remove('ai-dock-resizing')
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!dock.open) return null

  return (
    <div className="ai-dock-host open" style={{ width: dock.width }}
      role="complementary" aria-label="AI 停靠栏">
      <div className="ai-dock-resizer" role="separator" aria-orientation="vertical"
        aria-label="调整 AI 栏宽度" title="拖动调整宽度，双击复位"
        onMouseDown={startResize} onDoubleClick={() => dock.setWidth(400)} />
      <div className="ai-dock-bar">
        <b>AI 工作台</b>
        <span>{props.systemName ?? ''}</span>
        <button className="icon-button" aria-label="收起 AI 栏" title="收起 AI 栏"
          onClick={() => dock.setOpen(false)}>
          <CloseOutlined />
        </button>
      </div>
      <div className="ai-dock-body">
        <AiChat
          conversationId={props.conversationId}
          onConversationCreated={props.onConversationCreated}
          systemId={props.systemId}
          stageOptions={props.stageOptions}
          onApplied={props.onApplied}
        />
      </div>
    </div>
  )
}
