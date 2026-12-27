import { useEffect, useState } from 'react'
import type { Api, Persona } from '../api/tipi'
import { nomeIntero } from '../lib/nomi'
import { Simbolo } from './Simbolo'
import { useRitorno } from './useRitorno'

interface Proprieta {
  api: Api
  persona: Pick<Persona, 'nome' | 'cognome' | 'foto'>
  lato: number
}

/**
 * La foto profilo o, se manca o non arriva, il simbolo. Decorativo: il nome va sempre scritto accanto.
 * Il collegamento si richiede a ogni rilettura (`persona` nuova), quando torna la rete e quando la pagina torna
 * in primo piano: così si riprova dopo un errore e si rinnova prima che scada. Finché vale, l'Api ridà lo stesso.
 */
export function Ritratto({ api, persona, lato }: Proprieta) {
  const { foto } = persona
  const ritorno = useRitorno()
  const [pronta, setPronta] = useState<{ foto: string; indirizzo: string } | null>(null)

  useEffect(() => {
    if (!foto) return
    let attuale = true
    api.collegamentoFoto('profili', foto).then(
      (indirizzo) => attuale && setPronta({ foto, indirizzo }),
      () => {},
    )
    return () => {
      attuale = false
    }
  }, [api, persona, foto, ritorno])

  if (!foto || pronta?.foto !== foto) return <Simbolo nome={nomeIntero(persona)} lato={lato} />
  return (
    <img className="ritratto" src={pronta.indirizzo} alt="" width={lato} height={lato} onError={() => setPronta(null)} />
  )
}
