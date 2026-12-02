import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Bellver } from './pages/Bellver'

// Build próprio do Bellver (`npm run build:bellver`): só esta página, sem o site da Vitrine 3D.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Bellver />
  </StrictMode>,
)
