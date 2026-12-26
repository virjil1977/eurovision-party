import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Note } from './note'

const NIENTE = () => () => {}
/** Quanto si aspetta che le note si salvino prima di chiedere. */
const ATTESA = 4000

/**
 * «Esci» senza perdere note: prima prova a salvarle, e chiede solo se non ci riesce. `esci` esce davvero. Chi esce non
 * può lasciarle sul telefono, che può essere condiviso.
 */
export function useUscita(note: Note | null, esci: () => void) {
  const [passo, setPasso] = useState<'fermo' | 'aspetta' | 'chiede'>('fermo')
  const bottone = useRef<HTMLButtonElement>(null)
  const inAttesa = useSyncExternalStore(note?.ascolta ?? NIENTE, () => note?.inAttesa() ?? 0)
  // Intanto si sono salvate: la domanda non è più vera.
  if (passo === 'chiede' && !inAttesa) setPasso('fermo')
  /** Le note di adesso: durante l'attesa la regia può aver tolto l'accesso, e allora non c'è più nulla da cui uscire. */
  const attuali = useRef(note)
  useEffect(() => {
    attuali.current = note
    setPasso('fermo')
  }, [note])

  return {
    bottone,
    occupato: passo === 'aspetta',
    async chiedi() {
      if (!note?.inAttesa()) return esci()
      setPasso('aspetta')
      await Promise.race([note.salvaTutto(), new Promise((fine) => setTimeout(fine, ATTESA))])
      if (attuali.current !== note) return
      if (note.inAttesa()) setPasso('chiede')
      else esci()
    },
    domanda: passo === 'chiede' && (
      <section className="scheda conferma uscendo" aria-label="Uscita">
        <p role="alert">Alcune note non sono ancora salvate. Se esci adesso le perdi.</p>
        <div className="scelta">
          <button type="button" className="bottone" onClick={esci}>Esci lo stesso</button>
          <button
            type="button" className="bottone contorno" autoFocus
            onClick={() => {
              setPasso('fermo')
              bottone.current?.focus()
            }}
          >
            Resta
          </button>
        </div>
      </section>
    ),
  }
}
