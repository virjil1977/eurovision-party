import { useEffect, useState } from 'react'
import type { Api, Persona } from '../api/tipi'
import { Simbolo } from './Simbolo'

interface Proprieta {
  api: Api
  persona: Pick<Persona, 'nome' | 'cognome' | 'foto'>
  lato: number
}

/** La foto profilo o, se manca o non arriva, il simbolo. Decorativo: il nome va sempre scritto accanto. */
export function Ritratto({ api, persona: { nome, cognome, foto }, lato }: Proprieta) {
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
  }, [api, foto])

  if (!foto || pronta?.foto !== foto) return <Simbolo nome={`${nome} ${cognome}`} lato={lato} />
  return (
    <img className="ritratto" src={pronta.indirizzo} alt="" width={lato} height={lato} onError={() => setPronta(null)} />
  )
}
