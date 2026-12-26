import { useRef, useState } from 'react'
import type { MiaEdizione } from '../api/tipi'
import { Campo } from '../ui/Campo'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useAzione } from './useAzione'

type Proprieta = Pick<Schermata, 'api' | 'edizioni' | 'ricarica' | 'apri'>

/** L'anno della prossima finale, che è a maggio, o il primo dopo che non ha ancora la sua edizione vera. */
function annoProposto(edizioni: Proprieta['edizioni']): number {
  const oggi = new Date()
  let anno = oggi.getFullYear() + (oggi.getMonth() > 4 ? 1 : 0)
  while (edizioni.some((e) => e.anno === anno && !e.prova)) anno++
  return anno
}

export function NuovaEdizione({ api, edizioni, ricarica, apri }: Proprieta) {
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
  const { segna } = useContesto()
  function crea(prova: boolean) {
    const nuova = (tutte: MiaEdizione[]) =>
      tutte.find((e) => e.anno === anno && e.prova === prova && !edizioni.some((x) => x.id === e.id))
    return {
      azione: async () => {
        // L'anno proposto non deve muoversi mentre si crea, né dopo un errore.
        setScritto(valore)
        // Un tentativo di prima può essere arrivato senza che si sapesse: si apre quella, non se ne crea un'altra.
        const gia = nuova(await api.mieEdizioni())
        creata.current = gia?.id ?? (await api.creaEdizione(anno, prova))
      },
      inDubbio: () => segna({
        riuscita: (tutte) => nuova(tutte) !== undefined,
        esito: `Fatto: ${prova ? 'la prova' : "l'edizione"} ${anno} è creata.`,
        apre: (tutte) => nuova(tutte)?.id,
      }),
    }
  }
  const fatto = () => {
    setScritto(null)
    if (creata.current) apri(creata.current)
  }
  const prova = crea(true)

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
          if (controlla(true) && (await fai(prova.azione, prova.inDubbio))) fatto()
        }}
      >
        {occupato ? 'Un momento…' : 'Crea una prova'}
      </button>
      <Conferma
        // Se cambia l'anno la domanda di prima non vale più.
        key={valore} testo="Crea l'edizione vera" si="Sì, crea" disabled={occupato || !/^20\d\d$/.test(valore.trim())}
        chiede={`Vuoi creare l'edizione vera del ${anno}? Dopo non si può eliminare.`}
        {...crea(false)} rileggi={ricarica} fatto={fatto}
      />
    </section>
  )
}
