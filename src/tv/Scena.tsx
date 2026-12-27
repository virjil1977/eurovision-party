import { useEffect, useState, type ReactNode } from 'react'
import type { Api, Edizione, VistaShow } from '../api/tipi'
import type { Evento } from './audio/passi'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { Concorrente } from './Concorrente'
import { Podio } from './Podio'
import './tv.css'

/** Quanto restano in scena i punti dell'ultimo concorrente prima che arrivi il podio: i punti, poi l'annuncio e il rullo. */
export const ULTIMI_PUNTI = 19_400

interface Proprieta {
  api: Api
  edizione: Edizione
  vista: VistaShow
  /** Solo in TV. */
  suona?: (eventi: Evento[]) => void
  /** Solo in TV: ciò che resta di fianco fino al podio, che invece prende tutto lo schermo. */
  accanto?: ReactNode
}

/** Lo show da quando è partito, disegnato dalla sola vista: la stessa scena in TV e sul telefono di chi è a casa. */
export function Scena({ api, edizione, vista, suona, accanto }: Proprieta) {
  const podio = usePodio(vista)
  const { top5 } = vista
  if (podio && top5?.classifica.length) {
    return <Podio api={api} edizione={edizione} classifica={top5.classifica} dalVivo={podio === 'dal vivo'} suona={suona} />
  }
  const scena = <Gara api={api} vista={vista} />
  return accanto ? <div className="accostata">{scena}{accanto}</div> : scena
}

function Gara({ api, vista: { top5, top5Finito } }: Pick<Proprieta, 'api' | 'vista'>) {
  if (!top5 || (top5Finito && !top5.classifica.length)) {
    return <Cartello titolo="Eurovision Party">Lo show continua fra poco.</Cartello>
  }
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

/** Quando è ora del podio: subito, se si apre lo schermo a gioco finito; se no, dal vivo, dopo gli ultimi punti. */
function usePodio({ top5Finito }: VistaShow): false | 'subito' | 'dal vivo' {
  const [pronto, setPronto] = useState<false | 'subito' | 'dal vivo'>(top5Finito && 'subito')
  useEffect(() => {
    if (!top5Finito) {
      setPronto(false)
      return
    }
    const orologio = setTimeout(() => setPronto((gia) => gia || 'dal vivo'), ULTIMI_PUNTI)
    return () => clearTimeout(orologio)
  }, [top5Finito])
  return top5Finito && pronto
}
