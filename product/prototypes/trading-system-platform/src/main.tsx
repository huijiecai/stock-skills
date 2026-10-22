import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrototypeApp } from './PrototypeApp'
import './prototype.css'

const root = document.getElementById('prototype-root')

if (!root) throw new Error('找不到原型挂载节点')

createRoot(root).render(
  <StrictMode>
    <PrototypeApp />
  </StrictMode>,
)
