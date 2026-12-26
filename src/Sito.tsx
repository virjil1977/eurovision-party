import type { Ruolo } from './api/supabase'
import type { Api } from './api/tipi'
import { App } from './App'
import { usePercorso } from './percorso'
import { Regia } from './regia/Regia'
import { Tv } from './tv/Tv'

/** Dall'indirizzo decide se aprire la regia (#/regia), lo schermo TV (#/tv) o le pagine degli ospiti. */
export function Sito({ api }: { api: (ruolo: Ruolo) => Api }) {
  const { sezione } = usePercorso()
  if (sezione.split('/')[0] === 'regia') return <Regia api={api('regia')} sezione={sezione} />
  if (sezione === 'tv') return <Tv api={api('regia')} />
  return <App api={api('ospite')} />
}
