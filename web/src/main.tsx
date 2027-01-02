import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './i18n/auth'
import './index.css'
import { savedDark, setDark } from './lib/theme'

setDark(savedDark())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)