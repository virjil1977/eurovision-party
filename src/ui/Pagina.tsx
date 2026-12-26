import '@fontsource/outfit/400.css'
import '@fontsource/outfit/500.css'
import '@fontsource/outfit/600.css'
import '@fontsource/outfit/700.css'
import '@fontsource/outfit/800.css'
import './tema.css'
import type { ReactNode } from 'react'

export function Pagina({ children }: { children: ReactNode }) {
  return (
    <div className="pagina">
      {children}
      <footer>Festa tra amici, non affiliata all'Eurovision Song Contest.</footer>
    </div>
  )
}
