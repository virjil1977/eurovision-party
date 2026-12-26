import { useEffect, useState } from 'react'
import type { Api, Persona } from '../api/tipi'
import { Simbolo } from './Simbolo'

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
  const { nome, cognome, foto } = persona
  const [giro, setGiro] = useState(0)
  const [pronta, setPronta] = useState<{ foto: string; indirizzo: string } | null>(null)

  useEffect(() => {
    const riprova = () => {
      if (document.visibilityState !== 'hidden') setGiro((g) => g + 1)
    }
    window.addEventListener('online', riprova)
    document.addEventListener('visibilitychange', riprova)
    return () => {
      window.removeEventListener('online', riprova)
      document.removeEventListener('visibilitychange', riprova)
    }
  }, [])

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
  }, [api, persona, foto, giro])

  if (!foto || pronta?.foto !== foto) return <Simbolo nome={`${nome} ${cognome}`} lato={lato} />
  return (
    <img className="ritratto" src={pronta.indirizzo} alt="" width={lato} height={lato} onError={() => setPronta(null)} />
  )
}
