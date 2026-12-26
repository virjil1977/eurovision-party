import { useRef, useState } from 'react'
import { Campo } from '../ui/Campo'
import { Conferma } from './Conferma'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useAzione } from './useAzione'

type Proprieta = Pick<Schermata, 'api' | 'edizioni' | 'ricarica' | 'scegli'>

/** L'anno della prossima finale, che è a maggio, o il primo dopo che non ha ancora la sua edizione vera. */
function annoProposto(edizioni: Proprieta['edizioni']): number {
  const oggi = new Date()
  let anno = oggi.getFullYear() + (oggi.getMonth() > 4 ? 1 : 0)
  while (edizioni.some((e) => e.anno === anno && !e.prova)) anno++
  return anno
}

export function NuovaEdizione({ api, edizioni, ricarica, scegli }: Proprieta) {
  const [scritto, setScritto] = useState<string | null>(null)
  const [sbagliato, setSbagliato] = useState<string>()
  const { occupato, errore, fai } = useAzione(ricarica)
  const valore = scritto ?? String(annoProposto(edizioni))
  const anno = Number(valore)

  function controlla(prova: boolean): boolean {
    const perche =
      !/^20\d\d$/.test(valore.trim()) ? "Scrivi l'anno con quattro cifre, per esempio 2027."
      // Il database ne accetterebbe due, ma nell'elenco non si distinguerebbero.
      : prova && edizioni.some((e) => e.prova && e.anno === anno) ? `C'è già una prova per il ${anno}: usa quella, o eliminala.`
      : undefined
    setSbagliato(perche)
    return !perche
  }

  const creata = useRef<string | null>(null)
  const crea = (prova: boolean) => async () => void (creata.current = await api.creaEdizione(anno, prova))
  const apri = () => {
    setScritto(null)
    if (creata.current) scegli(creata.current)
  }

  return (
    <section className="scheda" aria-label="Nuova edizione">
      <h2>Nuova edizione</h2>
      <Campo
        etichetta="Anno" inputMode="numeric" maxLength={4} autoComplete="off" value={valore} errore={sbagliato}
        cambia={(v) => {
          setScritto(v)
          setSbagliato(undefined)
        }}
      />
      <p className="nota">Una prova funziona come la serata vera, ma non entra nello storico e si può eliminare.</p>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
      <button
        type="button" className="bottone" disabled={occupato}
        onClick={async () => {
          if (controlla(true) && (await fai(crea(true)))) apri()
        }}
      >
        {occupato ? 'Un momento…' : 'Crea una prova'}
      </button>
      <Conferma
        // Se cambia l'anno la domanda di prima non vale più.
        key={valore} testo="Crea l'edizione vera" si="Sì, crea" disabled={occupato || !/^20\d\d$/.test(valore.trim())}
        chiede={`Vuoi creare l'edizione vera del ${anno}? Dopo non si può eliminare.`}
        azione={crea(false)} rileggi={ricarica} fatto={apri}
      />
    </section>
  )
}
