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
/** Se un passo non riesce. */
const RIPROVA = 3

interface Proprieta {
  vista: VistaShow
  acceso: boolean
  cambia: (acceso: boolean) => void
  occupato: boolean
  premi: (azione: AzioneShow, persona?: string) => Promise<void>
}

/**
 * Lo show che va avanti da solo: sorteggia chi tocca fra chi manca, ne mostra i punti e passa al prossimo. Conduce
 * questa pagina: se si chiude lo show resta dov'è. Da montare finché c'è qualcuno da mostrare.
 */
export function Automatico({ vista: { versione, azioni, top5 }, acceso, cambia, occupato, premi }: Proprieta) {
  // Le attese contano da quando lo show è arrivato a questo punto, anche se l'automatico si accende dopo.
  const [punto, setPunto] = useState(() => ({ versione, da: Date.now() }))
  if (punto.versione !== versione) setPunto({ versione, da: Date.now() })
  const [nonPrimaDi, setNonPrimaDi] = useState(0)

  const corrente = top5?.corrente
  const restanti = top5?.restanti ?? []
  const passo = azioni.includes('mostra') ? 'mostra' : azioni.includes('scegli') && restanti.length ? 'scegli' : null
  const attesa = passo === 'mostra' ? PRIMA_DEI_PUNTI : corrente ? PRIMA_DEL_PROSSIMO : DALL_AVVIO
  const quando = Math.max(punto.da + attesa * 1000, nonPrimaDi)

  useEffect(() => {
    if (!acceso || !passo || occupato) return
    const orologio = setTimeout(() => {
      setNonPrimaDi(Date.now() + RIPROVA * 1000)
      void premi(passo, passo === 'scegli' ? restanti[Math.floor(Math.random() * restanti.length)]!.id : undefined)
    }, quando - Date.now())
    return () => clearTimeout(orologio)
    // `premi` e `restanti` sono quelli di questa versione dello show.
  }, [acceso, passo, occupato, quando, versione])

  if (!passo) return null
  if (!acceso) {
    return (
      <div className="con-nota">
        <button type="button" className="bottone contorno" disabled={occupato} onClick={() => cambia(true)}>
          {corrente ? 'Continua in automatico' : 'Vai in automatico'}
        </button>
        <p className="nota">
          Gli ospiti sono sorteggiati uno alla volta. Dopo le nazioni di ognuno passano 5 secondi, poi arrivano i suoi
          punti e tocca al prossimo. Tieni aperta questa pagina.
        </p>
      </div>
    )
  }
  return (
    <section className="scheda" aria-label="Automatico">
      <SchermoAcceso />
      <h2>In automatico</h2>
      <p>{passo === 'mostra' ? `I punti di ${corrente?.nome}` : 'Il prossimo, a caso'} <Fra quando={quando} /></p>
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
