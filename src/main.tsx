import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { collega } from './api/clienti'
import { App } from './App'
import { Pagina } from './ui/Pagina'

async function avvia(): Promise<ReactNode> {
  // In pubblicazione DEV è false e tutto il ramo, api/scenari compreso, sparisce dalla pagina.
  if (import.meta.env.DEV) {
    const finta = new URLSearchParams(location.search).get('finta')
    if (finta !== null) return <App api={(await import('./api/scenari')).scenario(finta)} />
  }
  const url = import.meta.env.VITE_SUPABASE_URL
  const chiave = import.meta.env.VITE_SUPABASE_KEY
  if (!url || !chiave) {
    return (
      <Pagina>
        <main className="attesa">
          <p role="alert">Il sito non è configurato: mancano VITE_SUPABASE_URL o VITE_SUPABASE_KEY. Avvisa la regia.</p>
        </main>
      </Pagina>
    )
  }
  return <App api={collega({ url, chiave }, 'ospite')} />
}

void avvia().then((contenuto) => createRoot(document.getElementById('root')!).render(<StrictMode>{contenuto}</StrictMode>))
