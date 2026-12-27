import { useEffect } from 'react'
import type { Api, MiaEdizione, VistaShow } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Scena } from '../tv/Scena'
import { useSchermoAcceso } from '../tv/useSchermoAcceso'
import { useSpettacolo } from '../tv/useSpettacolo'
import { Attesa } from '../ui/Attesa'
import type { Schermata } from './sezioni'

// Alla scena basta la vista, che contiene solo ciò che è già svelato.
const nientAltro = async (_api: Api, _edizione: MiaEdizione, _vista: VistaShow) => null

/** Lo show sul telefono di chi è a casa: la stessa scena della TV. */
export function Show({ api, fuori, letta }: Schermata) {
  const { pronto, spettacolo, errore } = useSpettacolo(api, nientAltro)
  useSchermoAcceso()
  const tolto = pronto && !spettacolo
  useEffect(() => {
    if (tolto) fuori()
  }, [tolto, fuori])
  const edizione = spettacolo?.edizione
  useEffect(() => {
    if (edizione) letta(edizione)
  }, [edizione, letta])

  // Si riprova da solo: il pulsante serve a chi ha fretta.
  if (!spettacolo || !edizione) return <Attesa errore={errore} riprova={fuori} />
  const { vista } = spettacolo
  return (
    <main className="colonna">
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      {vista.fase === 'fermo' ? (
        <>
          <h1>Lo show</h1>
          <p>Lo show non è ancora iniziato. Quando comincia lo vedi qui.</p>
        </>
      ) : <Scena key={edizione.id} api={api} edizione={edizione} vista={vista} />}
    </main>
  )
}
