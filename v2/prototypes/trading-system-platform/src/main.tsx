import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrototypeApp } from './PrototypeApp'
import { NewApp } from './app/NewApp'
import { CanvasDemo } from './canvas-demo/CanvasDemo'
import './prototype.css'

const root = document.getElementById('prototype-root')

if (!root) throw new Error('找不到原型挂载节点')

/** #/canvas → 画布 Demo；其余 → 原原型（hash 切换整页重载，简单可靠） */
const isCanvas = window.location.hash.startsWith('#/canvas')
const isLegacy = window.location.hash.startsWith('#/legacy')

createRoot(root).render(
  <StrictMode>
    {isCanvas ? <CanvasDemo /> : isLegacy ? <PrototypeApp /> : <NewApp />}
  </StrictMode>,
)

if (isLegacy) {
  const entry = document.createElement('a')
  entry.href = '#/canvas'
  entry.textContent = '🎨 画布 Demo →'
  entry.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:999;padding:9px 14px;'
    + 'border-radius:10px;background:#2457d6;color:#fff;font-size:13px;font-weight:700;'
    + 'text-decoration:none;box-shadow:0 8px 22px rgba(36,87,214,.35);font-family:inherit'
  document.body.appendChild(entry)
}

window.addEventListener('hashchange', () => window.location.reload())
