import { useEffect, useState, type ReactNode } from 'react'
import type { Api, Edizione, VistaShow } from '../api/tipi'
import { TEMPI, type Evento } from './audio/passi'
import { animazioniRidotte } from './audio/useAudio'
import { Cartello } from './Cartello'
import { Classifica, IN_COLONNA } from './Classifica'
import { Concorrente } from './Concorrente'
import { ClassificaPiatti, Piatti } from './Piatti'
import { Podio } from './Podio'
import { Unione } from './Unione'
import { useDopo } from './useDopo'
import './tv.css'

/** Quanto restano in scena i punti dell'ultimo concorrente prima che arrivi il podio: i punti, poi l'annuncio e il rullo. */
export const ULTIMI_PUNTI = 19_400
/** Fra l'ultimo ingrediente svelato e la classifica finale dei piatti. */
export const ULTIMO_PIATTO = 7_000
/** Quanto resta in TV la classifica dei piatti, se poi c'è da aspettare lo show Eurovision: vedi Tv.tsx. */
export const CLASSIFICA_PIATTI = 60_000
/** Fra l'ultimo unito e il podio della serata: la somma, la riga che si sposta e il tempo di guardarla. */
export const ULTIMA_UNIONE = 8_000

/** Vero quando si sono uniti tutti: manca solo il podio della serata. */
export const uniti = ({ finale }: VistaShow): boolean => !!finale?.righe.length && !finale.mancanti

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
  const { top5, piatti, finale } = vista
  const [finito, attesa]: [boolean, number] = vista.fase === 'piatti' ? [vista.piattiFinito, ULTIMO_PIATTO]
    : vista.fase === 'finale' ? [uniti(vista), ULTIMA_UNIONE]
    : [vista.top5Finito, ULTIMI_PUNTI]
  const fine = useDopo(finito, attesa)
  const podio = { api, edizione, dalVivo: fine === 'dal vivo', suona }
  if (fine && top5?.classifica.length) return <Podio {...podio} classifica={top5.classifica} />
  if (fine && piatti) return <ClassificaPiatti api={api} classifica={piatti.classifica} />
  if (fine && finale) return <Podio {...podio} classifica={finale.righe} serata />
  const scena = piatti ? <Piatti api={api} piatti={piatti} />
    : finale?.righe.length ? <Unione api={api} finale={finale} />
    : <Gara api={api} vista={vista} />
  return accanto ? <div className="accostata">{scena}{accanto}</div> : scena
}

function Gara({ api, vista: { top5, top5Finito } }: Pick<Proprieta, 'api' | 'vista'>) {
  const inConto = useInConto(top5?.corrente)
  if (!top5 || (top5Finito && !top5.classifica.length)) {
    return <Cartello titolo="Eurovision Party">Lo show continua fra poco.</Cartello>
  }
  const { corrente, classifica, restanti } = top5
  if (!corrente && !classifica.length) {
    return <Cartello titolo="Chi apre la classifica?">Si riempie un concorrente alla volta.</Cartello>
  }
  // Finché i suoi punti si contano, chi è in scena resta fra chi aspetta e la classifica è quella di prima.
  const inArrivo = classifica.find((r) => r.id === inConto)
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

/**
 * Chi ha appena avuto i punti, finché sullo schermo si contano: la classifica si muove solo dopo. Se lo schermo si apre a
 * punti già svelati, o con meno animazioni, è già tutto al suo posto.
 */
function useInConto(corrente: NonNullable<VistaShow['top5']>['corrente'] | undefined): string | null {
  const svelato = corrente && corrente.totale !== null ? corrente.id : null
  const [arrivato, setArrivato] = useState(svelato)
  useEffect(() => {
    if (!svelato) return setArrivato(null)
    const orologio = setTimeout(() => setArrivato(svelato), animazioniRidotte() ? 0 : TEMPI.riga * 1000)
    return () => clearTimeout(orologio)
  }, [svelato])
  return svelato === arrivato ? null : svelato
}
