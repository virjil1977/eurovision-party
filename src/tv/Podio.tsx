import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Api, Edizione, InClassifica } from '../api/tipi'
import { conLaSerata, type Cambio } from '../lib/punteggio'
import { useLettura } from '../ui/useLettura'
import type { Evento } from './audio/passi'
import { Classifica } from './Classifica'
import { vittoria } from './commento'
import { Complessiva } from './Complessiva'
import { Gradini } from './Gradini'
import { larghezza } from './larghezza'

/** Quanto resta il solo podio prima della classifica generale: i gradini e gli applausi. */
export const SOLO_PODIO = 14_000
const RIPROVA = 3000

interface Proprieta {
  api: Api
  edizione: Edizione
  classifica: InClassifica[]
  /** Falso se lo schermo si è aperto a gioco finito: allora tutto è già al suo posto. */
  dalVivo: boolean
  /** Solo in TV. */
  suona?: (eventi: Evento[]) => void
}

/**
 * Il podio Eurovision: i primi tre posti e accanto la classifica degli altri. Dopo gli applausi arriva la classifica
 * generale: in TV da sola, al posto del podio; sul telefono, che scorre, sotto.
 */
export function Podio({ api, edizione, classifica, dalVivo, suona }: Proprieta) {
  const altri = classifica.filter((r) => r.posto > 3)
  const righe = useComplessiva(api, edizione.anno, classifica, dalVivo)
  const titolo = vittoria(classifica)
  const generale = righe && <Complessiva api={api} righe={righe} prova={edizione.prova} dalVivo={dalVivo} suona={suona} />
  if (generale && suona) return <div className="scena generale">{generale}</div>
  return (
    <div className={altri.length || generale ? 'scena finale' : 'scena finale sola'}>
      <h1 style={larghezza(titolo)}>{titolo}</h1>
      <Gradini api={api} classifica={classifica} />
      {altri.length > 0 && <Classifica api={api} righe={altri} />}
      {generale}
    </div>
  )
}

/** null finché non è il suo momento. Se la lettura non riesce si riprova: intanto resta il podio. */
function useComplessiva(api: Api, anno: number, classifica: InClassifica[], dalVivo: boolean): Cambio[] | null {
  const { dati, errore, rileggi } = useLettura(useCallback(() => api.classificaGenerale(), [api]))
  const [momento, setMomento] = useState(!dalVivo)
  useEffect(() => {
    const orologio = setTimeout(() => setMomento(true), SOLO_PODIO)
    return () => clearTimeout(orologio)
  }, [])
  useEffect(() => {
    if (!errore) return
    const orologio = setInterval(() => void rileggi(), RIPROVA)
    return () => clearInterval(orologio)
  }, [errore, rileggi])
  return useMemo(() => (momento && dati ? conLaSerata(dati, classifica, anno) : null), [momento, dati, classifica, anno])
}
