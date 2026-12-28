import { useMemo, useSyncExternalStore } from 'react'

export interface Percorso {
  /** Vuota se l'indirizzo non ne indica una; quelle della regia sono `regia/<nome>`, gli sfondi in prova `tv/<numero>`. */
  sezione: string
  /** Il codice della festa di #/entra/<codice>. */
  codice: string | null
}

export function leggiPercorso(hash: string): Percorso {
  const [sezione = '', resto = ''] = hash.replace(/^#\/?/, '').split('/')
  if ((sezione === 'regia' || sezione === 'tv') && resto) return { sezione: `${sezione}/${resto}`, codice: null }
  if (sezione !== 'entra') return { sezione, codice: null }
  return { sezione: '', codice: /^[a-z0-9]+/i.exec(resto)?.[0] ?? null }
}

export function usePercorso(): Percorso {
  const hash = useSyncExternalStore(ascolta, () => location.hash)
  return useMemo(() => leggiPercorso(hash), [hash])
}

/** Cambia l'indirizzo senza lasciare quello di prima nella cronologia: il codice non deve restare lì. */
export function sostituisci(sezione: string): void {
  history.replaceState(null, '', `#/${sezione}`)
  window.dispatchEvent(new Event('hashchange'))
}

function ascolta(cambiato: () => void): () => void {
  window.addEventListener('hashchange', cambiato)
  return () => window.removeEventListener('hashchange', cambiato)
}
