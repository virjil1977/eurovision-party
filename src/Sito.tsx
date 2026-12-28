import { useState } from 'react'
import type { Ruolo } from './api/supabase'
import type { Api } from './api/tipi'
import { App } from './App'
import { usePercorso } from './percorso'
import { nuovaMemoria } from './regia/contesto'
import { Regia } from './regia/Regia'
import { Tv } from './tv/Tv'
import { VersioneNuova } from './ui/VersioneNuova'

/** Dall'indirizzo decide se aprire la regia (#/regia), lo schermo TV (#/tv) o le pagine degli ospiti. */
export function Sito({ api }: { api: (ruolo: Ruolo) => Api }) {
  const { sezione } = usePercorso()
  const [memoria] = useState(nuovaMemoria)
  // Sulla TV niente avviso: comparirebbe davanti a tutti, e ricaricando si perderebbe il consenso all'audio.
  const [pagina, sfondo] = sezione.split('/')
  if (pagina === 'tv') return <Tv api={api('regia')} sfondo={sfondo} />
  return (
    <>
      <VersioneNuova />
      {pagina === 'regia'
        ? <Regia api={api('regia')} sezione={sezione} memoria={memoria} />
        : <App api={api('ospite')} />}
    </>
  )
}
