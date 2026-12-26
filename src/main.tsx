import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { collega } from './api/clienti'
import type { Ruolo } from './api/supabase'
import type { Api } from './api/tipi'
import { Sito } from './Sito'
import { Pagina } from './ui/Pagina'

async function avvia(): Promise<ReactNode> {
  // In pubblicazione DEV è false e tutto il ramo, api/scenari compreso, sparisce dalla pagina.
  if (import.meta.env.DEV) {
    const opzioni = new URLSearchParams(location.search)
    const finta = opzioni.get('finta')
    if (finta !== null) {
      const api = (await import('./api/scenari')).scenario(finta, opzioni.has('dacapo'))
      // Tolto dall'indirizzo: ricaricando si riprende da dov'era.
      if (opzioni.has('dacapo')) history.replaceState(null, '', `?finta=${finta}${location.hash}`)
      return <Sito api={(ruolo) => api[ruolo]} />
    }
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
  // Il collegamento della regia nasce solo se se ne aprono le pagine.
  const api: Partial<Record<Ruolo, Api>> = {}
  return <Sito api={(ruolo) => (api[ruolo] ??= collega({ url, chiave }, ruolo))} />
}

void avvia().then((contenuto) => createRoot(document.getElementById('root')!).render(<StrictMode>{contenuto}</StrictMode>))
