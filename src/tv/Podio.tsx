import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Api, Edizione, InClassifica } from '../api/tipi'
import { conLaSerata, type Cambio } from '../lib/punteggio'
import { Raggiera } from '../ui/Raggiera'
import { Ritratto } from '../ui/Ritratto'
import { useLettura } from '../ui/useLettura'
import { Anello } from './Anello'
import type { Evento } from './audio/passi'
import { Classifica } from './Classifica'
import { vittoria } from './commento'
import { Complessiva } from './Complessiva'
import { larghezza } from './larghezza'

/** Da sinistra a destra, come su un podio vero. */
const GRADINI = [2, 1, 3]
/** Quanto resta il solo podio prima della classifica complessiva: i gradini e gli applausi. */
export const SOLO_PODIO = 14_000
const RIPROVA = 3000

interface Proprieta {
  api: Api
  edizione: Edizione
  classifica: InClassifica[]
  /** Falso se lo schermo si è aperto a gioco finito: allora tutto è già al suo posto. */
  dalVivo: boolean
  /** Il podio dei due giochi uniti: senza la classifica complessiva, che dipende dal solo Eurovision. */
  serata?: boolean
  suona?: (eventi: Evento[]) => void
}

/**
 * Il podio: i primi tre posti, con tutti i pari merito, e accanto la classifica degli altri. Dopo gli applausi
 * di quello Eurovision arriva la classifica complessiva, che in TV prende il posto di quella degli altri.
 */
export function Podio({ api, edizione, classifica, dalVivo, serata = false, suona }: Proprieta) {
  const altri = classifica.filter((r) => r.posto > 3)
  const complessiva = useComplessiva(api, edizione.anno, classifica, dalVivo, serata)
  const titolo = vittoria(classifica, serata)
  return (
    <div className={altri.length || complessiva ? 'scena finale' : 'scena finale sola'}>
      <h1 style={larghezza(titolo)}>{titolo}</h1>
      <section className="podio" aria-label="Podio">
        <Raggiera />
        {GRADINI.map((posto) => ({ posto, persone: classifica.filter((r) => r.posto === posto) }))
          .filter(({ persone }) => persone.length)
          .map(({ posto, persone }) => (
            <div
              key={posto} className={`gradino posto-${posto} ${gruppo(persone.length)}`}
              style={{ '--quanti': persone.length } as CSSProperties}
            >
              <ul>
                {persone.map((p) => (
                  <li key={p.id}>
                    <span className="persona" style={larghezza(p.nome)}><span className="nome">{p.nome}</span></span>
                    <Anello presente={p.presente} etichetta><Ritratto api={api} persona={p} lato={72} /></Anello>
                  </li>
                ))}
              </ul>
              <div className="base">
                <span className="numero">{posto}</span>
                <span>{persone[0]!.punti} {persone[0]!.punti === 1 ? 'punto' : 'punti'}</span>
              </div>
            </div>
          ))}
      </section>
      {altri.length > 0 && <Classifica api={api} righe={altri} />}
      {complessiva && <Complessiva api={api} righe={complessiva} prova={edizione.prova} dalVivo={dalVivo} suona={suona} />}
    </div>
  )
}

/** null finché non è il suo momento, e sempre per la serata. Se la lettura non riesce si riprova: intanto resta il podio. */
function useComplessiva(api: Api, anno: number, classifica: InClassifica[], dalVivo: boolean, serata: boolean): Cambio[] | null {
  const { dati, errore, rileggi } = useLettura(useCallback(async () => (serata ? null : api.classificaGenerale()), [api, serata]))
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

const gruppo = (quanti: number) => (quanti === 1 ? 'uno' : quanti <= 3 ? 'pochi' : 'tanti')
