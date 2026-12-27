import { useEffect, useState } from 'react'
import type { Api, VistaShow } from '../api/tipi'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { Concorrente } from './Concorrente'
import { Podio } from './Podio'
import './tv.css'

/** Quanto restano in scena i punti dell'ultimo concorrente prima che arrivi il podio: i punti, poi l'annuncio e il rullo. */
export const ULTIMI_PUNTI = 14_000

/** Lo show da quando è partito, disegnato dalla sola vista: la stessa scena in TV e sul telefono di chi è a casa. */
export function Scena({ api, vista }: { api: Api; vista: VistaShow }) {
  const eraDelPodio = usePodio(vista)
  const { top5 } = vista
  if (!top5 || (vista.top5Finito && !top5.classifica.length)) {
    return <Cartello titolo="Eurovision Party">Lo show continua fra poco.</Cartello>
  }
  if (eraDelPodio) return <Podio api={api} classifica={top5.classifica} />

  const { corrente, classifica } = top5
  if (!corrente && !classifica.length) {
    return <Cartello titolo="Chi apre la classifica?">Si riempie un concorrente alla volta.</Cartello>
  }
  return (
    <div className={classifica.length > IN_COLONNA ? 'scena larga' : 'scena'}>
      <h1>E i punti vanno a…</h1>
      {corrente && <Concorrente key={corrente.id} api={api} corrente={corrente} classifica={classifica} />}
      {classifica.length > 0
        ? <Classifica api={api} righe={classifica} evidenza={corrente?.totale == null ? undefined : corrente.id} />
        : <p className="apre">È il primo: la classifica comincia da qui.</p>}
    </div>
  )
}

/** Vero quando è ora del podio: subito, se si apre lo schermo a gioco finito; se no dopo gli ultimi punti. */
function usePodio({ top5Finito }: VistaShow): boolean {
  const [pronto, setPronto] = useState(top5Finito)
  useEffect(() => {
    if (!top5Finito) {
      setPronto(false)
      return
    }
    const orologio = setTimeout(() => setPronto(true), ULTIMI_PUNTI)
    return () => clearTimeout(orologio)
  }, [top5Finito])
  return top5Finito && pronto
}
