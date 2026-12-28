import { useEffect, useState, type ReactNode } from 'react'
import type { Api } from '../api/tipi'
import { prossimaFinale } from '../lib/finali'
import { SoloRegia } from '../regia/SoloRegia'
import { Accanto } from './Accanto'
import { Annuncio, useAnnuncio } from './Annuncio'
import { AttivaAudio } from './AttivaAudio'
import { AUTORE_DELLA_FESTA } from './audio/musica'
import { useAudio } from './audio/useAudio'
import { Cartello } from './Cartello'
import { ContoAllaRovescia } from './ContoAllaRovescia'
import { Scena } from './Scena'
import { useSchermoAcceso } from './useSchermoAcceso'
import { useSpettacolo } from './useSpettacolo'
import { leggiVigilia, Vigilia } from './Vigilia'

const MOUSE_FERMO = 5000
/** Le foto profilo e i nickname cambiati non passano dalla diretta. */
const PRIMA_DELLO_SHOW = 5000

/** Lo schermo TV (#/tv), con l'accesso della regia. Si guarda soltanto: ciò che mostra lo decide il telecomando. */
export function Tv({ api }: { api: Api }) {
  return <SoloRegia api={api} perTv>{({ ricontrolla }) => <Schermo api={api} ricontrolla={ricontrolla} />}</SoloRegia>
}

function Schermo({ api, ricontrolla }: { api: Api; ricontrolla: () => Promise<void> }) {
  const { pronto, spettacolo, errore } = useSpettacolo(api, leggiVigilia, PRIMA_DELLO_SHOW, true)
  // Scelta una volta sola: allo zero non si riparte subito verso quella dell'anno dopo.
  const [finale, setFinale] = useState(() => prossimaFinale(new Date()))
  const conto = finale && finale.inizio > new Date() && <ContoAllaRovescia finale={finale} alloZero={() => setFinale(null)} />
  const { edizione, vista, altro } = spettacolo ?? {}
  const audio = useAudio(spettacolo)
  const annuncio = useAnnuncio(spettacolo)
  useSchermoAcceso()
  useEffect(() => {
    if (errore === 'non_autorizzato') void ricontrolla()
  }, [errore, ricontrolla])

  let scena: ReactNode = null
  if (pronto && !spettacolo) scena = <Cartello titolo="Eurovision Party" conto={conto}>Fra poco si comincia.</Cartello>
  if (edizione && vista) {
    scena = vista.fase === 'fermo'
      ? <Vigilia key={edizione.id} api={api} edizione={edizione} dati={altro ?? null} conto={conto} />
      : (
        <Scena
          key={edizione.id} api={api} edizione={edizione} vista={vista} suona={audio.suona}
          accanto={edizione.stato === 'in_corso' && <Accanto api={api} edizione={edizione.id} />}
        />
      )
  }
  return (
    <div className={useMouseFermo() ? 'tv ferma' : 'tv'}>
      <main>{scena}</main>
      {annuncio && edizione && <Annuncio key={annuncio} quale={annuncio} anno={edizione.anno} suona={audio.suona} />}
      {audio.festa && <small className="autore">Musica: {AUTORE_DELLA_FESTA}</small>}
      {errore && <p className="senza-rete" role="status">Collegamento interrotto: riprovo fra poco.</p>}
      <div className="comandi">
        <SchermoIntero />
        {audio.daAttivare && <AttivaAudio attiva={audio.attiva} />}
      </div>
    </div>
  )
}

/** Serve solo se la finestra non riempie già lo schermo: usato una volta sparisce, e a mouse fermo non si vede. */
function SchermoIntero() {
  const [usato, setUsato] = useState(false)
  if (usato || !document.fullscreenEnabled) return null
  return (
    <button
      type="button" className="bottone bianco schermo-intero"
      onClick={() => document.documentElement.requestFullscreen().then(() => setUsato(true), () => {})}
    >
      Schermo intero
    </button>
  )
}

function useMouseFermo(): boolean {
  const [fermo, setFermo] = useState(false)
  useEffect(() => {
    let orologio: ReturnType<typeof setTimeout>
    const mosso = () => {
      setFermo(false)
      clearTimeout(orologio)
      orologio = setTimeout(() => setFermo(true), MOUSE_FERMO)
    }
    mosso()
    window.addEventListener('pointermove', mosso)
    return () => {
      clearTimeout(orologio)
      window.removeEventListener('pointermove', mosso)
    }
  }, [])
  return fermo
}
