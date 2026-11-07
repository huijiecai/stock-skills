import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrototypeApp } from './PrototypeApp'
import { CanvasDemo } from './canvas-demo/CanvasDemo'
import './prototype.css'

const root = document.getElementById('prototype-root')

if (!root) throw new Error('找不到原型挂载节点')

/** #/canvas → 画布 Demo；其余 → 原原型（hash 切换时整页重载，简单可靠） */
const isCanvas = window.location.hash.startsWith('#/canvas')

createRoot(root).render(
  <StrictMode>
    {isCanvas ? <CanvasDemo /> : <PrototypeApp />}
  </StrictMode>,
)

window.addEventListener('hashchange', () => window.location.reload())
