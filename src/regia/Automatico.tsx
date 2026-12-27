import { useEffect, useReducer, useState } from 'react'
import type { AzioneShow, VistaShow } from '../api/tipi'
import { POSTI } from '../lib/punti'
import { TEMPI } from '../tv/audio/passi'
import { useSchermoAcceso } from '../tv/useSchermoAcceso'

/** Le attese, in secondi. La prima lascia finire lo stacco d'apertura. */
const DALL_AVVIO = 5
/** Quando in TV c'è anche la prima nazione, e il tempo di leggerla; poi cinque secondi per guardare la classifica intera. */
const CLASSIFICA_INTERA = TEMPI.primaNazione + (POSTI - 1) * TEMPI.fraLeNazioni + 1
const PRIMA_DEI_PUNTI = CLASSIFICA_INTERA + 5
/** I punti, il nome che va al suo posto e il tempo di leggere il commento. */
const PRIMA_DEL_PROSSIMO = TEMPI.riga + 8
/** Un piatto: il tempo di pensarci e quello di guardare chi ha indovinato. */
const PER_PENSARE = 10
const DOPO_LO_SVELO = 7
/** Fra due che si uniscono. */
const FRA_GLI_UNITI = 5
/** Se un passo non riesce. */
const RIPROVA = 3

/** Il gioco a metà, se in TV c'è lui: quello di cui si può fare il prossimo passo. */
export function inCorso({ azioni, top5, piatti, finale }: VistaShow): Exclude<VistaShow['fase'], 'fermo'> | null {
  if (top5 && (azioni.includes('scegli') || azioni.includes('mostra'))) return 'top5'
  if (piatti && (azioni.includes('piatto') || azioni.includes('svela'))) return 'piatti'
  return finale && azioni.includes('prossimo') ? 'finale' : null
}

interface Passo {
  azione: AzioneShow
  attesa: number
  /** Che cosa sta per succedere, seguito da «fra … secondi». */
  annuncio: string
}

function prossimoPasso({ azioni, top5, piatti, finale }: VistaShow): Passo | null {
  if (piatti) {
    return azioni.includes('svela') ? { azione: 'svela', attesa: PER_PENSARE, annuncio: `L'ingrediente di «${piatti.nome}»` }
      : !azioni.includes('piatto') ? null
      : piatti.numero ? { azione: 'piatto', attesa: DOPO_LO_SVELO, annuncio: 'Il prossimo piatto' }
      : { azione: 'piatto', attesa: DALL_AVVIO, annuncio: 'Il primo piatto' }
  }
  if (finale) {
    return azioni.includes('prossimo')
      ? { azione: 'prossimo', attesa: finale.corrente ? FRA_GLI_UNITI : DALL_AVVIO, annuncio: 'Il prossimo da unire' } : null
  }
  const corrente = top5?.corrente
  if (azioni.includes('mostra')) return { azione: 'mostra', attesa: PRIMA_DEI_PUNTI, annuncio: `I punti di ${corrente?.nome}` }
  return azioni.includes('scegli') && top5?.restanti.length
    ? { azione: 'scegli', attesa: corrente ? PRIMA_DEL_PROSSIMO : DALL_AVVIO, annuncio: 'Il prossimo, a caso' } : null
}

const CHE_COSA_FA = {
  top5: 'Gli ospiti sono sorteggiati uno alla volta. Dopo le nazioni di ognuno passano 5 secondi, poi arrivano i suoi punti e tocca al prossimo.',
  piatti: "Ogni piatto resta 10 secondi, poi si svela l'ingrediente. Dopo altri 7 secondi arriva il prossimo.",
  finale: 'Gli ospiti si uniscono da soli, uno ogni 5 secondi.',
}

interface Proprieta {
  vista: VistaShow
  acceso: boolean
  cambia: (acceso: boolean) => void
  occupato: boolean
  premi: (azione: AzioneShow, persona?: string) => Promise<void>
}

/**
 * Lo show che va avanti da solo: sorteggia chi tocca fra chi manca e ne mostra i punti; oppure mostra e svela i piatti,
 * o unisce le classifiche. Conduce questa pagina: se si chiude lo show resta dov'è. Da montare finché c'è un gioco a metà.
 */
export function Automatico({ vista, acceso, cambia, occupato, premi }: Proprieta) {
  const { versione, top5, piatti, finale } = vista
  // Le attese contano da quando lo show è arrivato a questo punto, anche se l'automatico si accende dopo.
  const [punto, setPunto] = useState(() => ({ versione, da: Date.now() }))
  if (punto.versione !== versione) setPunto({ versione, da: Date.now() })
  const [nonPrimaDi, setNonPrimaDi] = useState(0)

  const restanti = top5?.restanti ?? []
  const passo = prossimoPasso(vista)
  const azione = passo?.azione
  const quando = Math.max(punto.da + (passo?.attesa ?? 0) * 1000, nonPrimaDi)

  useEffect(() => {
    if (!acceso || !azione || occupato) return
    const orologio = setTimeout(() => {
      setNonPrimaDi(Date.now() + RIPROVA * 1000)
      void premi(azione, azione === 'scegli' ? restanti[Math.floor(Math.random() * restanti.length)]!.id : undefined)
    }, quando - Date.now())
    return () => clearTimeout(orologio)
    // `premi` e `restanti` sono quelli di questa versione dello show.
  }, [acceso, azione, occupato, quando, versione])

  if (!passo) return null
  if (!acceso) {
    const cominciato = top5?.corrente || piatti?.numero || finale?.corrente
    return (
      <div className="con-nota">
        <button type="button" className="bottone contorno" disabled={occupato} onClick={() => cambia(true)}>
          {cominciato ? 'Continua in automatico' : 'Vai in automatico'}
        </button>
        <p className="nota">
          {CHE_COSA_FA[piatti ? 'piatti' : finale ? 'finale' : 'top5']} Tieni aperta questa pagina.
        </p>
      </div>
    )
  }
  return (
    <section className="scheda" aria-label="Automatico">
      <SchermoAcceso />
      <h2>In automatico</h2>
      <p>{passo.annuncio} <Fra quando={quando} /></p>
      <button type="button" className="bottone contorno" onClick={() => cambia(false)}>Metti in pausa</button>
    </section>
  )
}

function Fra({ quando }: { quando: number }) {
  const [, ridisegna] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const orologio = setInterval(ridisegna, 250)
    return () => clearInterval(orologio)
  }, [])
  const secondi = Math.ceil((quando - Date.now()) / 1000)
  return <>{secondi > 1 ? `fra ${secondi} secondi.` : 'adesso.'}</>
}

/** Con lo schermo spento il telefono si addormenta e lo show si ferma. */
function SchermoAcceso() {
  useSchermoAcceso()
  return null
}
