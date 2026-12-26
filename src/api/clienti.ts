import { createClient } from '@supabase/supabase-js'
import { diagnosi } from './guasti'
import { creaApi, type Ruolo } from './supabase'
import type { Api } from './tipi'

export interface Archivio {
  url: string
  chiave: string
}

// Memorie separate: la regia può giocare come ospite dallo stesso telefono.
const MEMORIA: Record<Ruolo, string> = { ospite: 'ep-ospite', regia: 'ep-host' }

export function collega({ url, chiave }: Archivio, ruolo: Ruolo): Api {
  const sb = createClient(url, chiave, {
    auth: { storageKey: MEMORIA[ruolo], detectSessionInUrl: false },
    // Niente tentativi nascosti: chi guarda lo schermo deve sapere subito che manca la rete.
    db: { timeout: 15_000, retry: false },
    global: {
      // Anche accessi e file hanno un limite, più lungo perché una foto può metterci di più.
      fetch: (indirizzo, opzioni) =>
        fetch(indirizzo, { ...opzioni, signal: opzioni?.signal ?? AbortSignal.timeout(60_000) }),
    },
  })
  return creaApi(sb, ruolo, () => diagnosi(url, chiave))
}
