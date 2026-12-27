import { useEffect, useState } from 'react'
import type { Api, Piatto } from '../api/tipi'
import { useRitorno } from './useRitorno'

/**
 * La foto di un piatto o, se manca o non arriva, uno spazio con il suo nome. Decorativa: il nome va sempre scritto
 * accanto. Il collegamento si richiede come in Ritratto.
 */
export function FotoPiatto({ api, piatto }: { api: Api; piatto: Pick<Piatto, 'nome' | 'immagine'> }) {
  const { nome, immagine } = piatto
  const ritorno = useRitorno()
  const [pronta, setPronta] = useState<{ immagine: string; indirizzo: string } | null>(null)

  useEffect(() => {
    if (!immagine) return
    let attuale = true
    api.collegamentoFoto('piatti', immagine).then(
      (indirizzo) => attuale && setPronta({ immagine, indirizzo }),
      () => {},
    )
    return () => {
      attuale = false
    }
  }, [api, piatto, immagine, ritorno])

  if (!immagine || pronta?.immagine !== immagine) return <span className="foto-piatto" aria-hidden="true"><span>{nome}</span></span>
  return <img className="foto-piatto" src={pronta.indirizzo} alt="" onError={() => setPronta(null)} />
}
