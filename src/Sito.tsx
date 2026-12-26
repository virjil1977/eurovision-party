import type { Ruolo } from './api/supabase'
import type { Api } from './api/tipi'
import { App } from './App'
import { usePercorso } from './percorso'
import { Regia } from './regia/Regia'

/** Dall'indirizzo decide se aprire la regia (#/regia) o le pagine degli ospiti. Qui entrerà anche la TV. */
export function Sito({ api }: { api: (ruolo: Ruolo) => Api }) {
  const { sezione } = usePercorso()
  if (sezione.split('/')[0] === 'regia') return <Regia api={api('regia')} sezione={sezione} />
  return <App api={api('ospite')} />
}
