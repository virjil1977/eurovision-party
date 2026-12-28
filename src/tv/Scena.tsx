import type { ReactNode } from 'react'
import type { Api, Edizione, VistaShow } from '../api/tipi'
import { TEMPI, type Evento } from './audio/passi'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { Concorrente } from './Concorrente'
import { Piatti } from './Piatti'
import { Podio } from './Podio'
import { Premiazione } from './Premiazione'
import { useDopo } from './useDopo'
import { useInArrivo } from './useInArrivo'
import './tv.css'

/** Quanto restano in scena i punti dell'ultimo concorrente prima che arrivi il podio: i punti, poi l'annuncio e il rullo. */
export const ULTIMI_PUNTI = 19_400
/** Fra l'ultimo ingrediente svelato e la classifica della serata a tutto schermo: chi l'ha indovinato, poi i punti che arrivano. */
export const ULTIMO_PIATTO = 9_000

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
export function Scena(proprieta: Proprieta) {
  // Ogni gioco riparte da capo: se si torna a uno già finito, la sua conclusione è già lì.
  return <Gioco key={proprieta.vista.fase} {...proprieta} />
}

function Gioco({ api, edizione, vista, suona, accanto }: Proprieta) {
  const { top5, piatti } = vista
  const [finito, attesa]: [boolean, number] = piatti ? [vista.piattiFinito, ULTIMO_PIATTO] : [vista.top5Finito, ULTIMI_PUNTI]
  const fine = useDopo(finito, attesa)
  const conclusione = { api, dalVivo: fine === 'dal vivo', suona }
  if (fine && top5?.classifica.length) return <Podio {...conclusione} edizione={edizione} classifica={top5.classifica} />
  if (fine && piatti) return <Premiazione {...conclusione} edizione={edizione} classifica={piatti.classifica} />
  const scena = piatti ? <Piatti api={api} edizione={edizione} piatti={piatti} /> : <Gara api={api} vista={vista} />
  return accanto ? <div className="accostata">{scena}{accanto}</div> : scena
}

function Gara({ api, vista: { top5, top5Finito } }: Pick<Proprieta, 'api' | 'vista'>) {
  const svelato = top5?.corrente && top5.corrente.totale !== null ? top5.corrente.id : null
  const inConto = useInArrivo(svelato, TEMPI.riga)
  if (!top5 || (top5Finito && !top5.classifica.length)) {
    return <Cartello titolo="Eurovision Party">Lo show continua fra poco.</Cartello>
  }
  const { corrente, classifica, restanti } = top5
  if (!corrente && !classifica.length) {
    return <Cartello titolo="Chi apre la classifica?">Verranno mostrati i punti di ogni partecipante, uno alla volta.</Cartello>
  }
  // Finché i suoi punti si contano, chi è in scena resta fra chi aspetta e la classifica è quella di prima.
  const inArrivo = inConto && classifica.find((r) => r.id === svelato)
  const righe = inArrivo
    ? classifica.filter((r) => r !== inArrivo).map((r) => (r.posto > inArrivo.posto ? { ...r, posto: r.posto - 1 } : r))
    : classifica
  // A chi partecipa i nomi di chi manca non arrivano: sul suo telefono aspetta solo chi è in scena.
  const inScena = corrente && !righe.some((r) => r.id === corrente.id) ? corrente : null
  const attesa = [...restanti, ...(inScena ? [inScena] : [])].sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
  return (
    <div className={righe.length + attesa.length > IN_COLONNA ? 'scena larga' : 'scena'}>
      <h1>E i punti vanno a…</h1>
      {corrente && <Concorrente key={corrente.id} api={api} corrente={corrente} classifica={classifica} />}
      <Classifica api={api} righe={righe} attesa={attesa} evidenza={corrente?.totale == null ? undefined : corrente.id} inScena={inScena?.id} />
    </div>
  )
}
