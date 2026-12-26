import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { daFare, type Invii } from './invii'
import type { Note } from './note'

const NIENTE = () => () => {}
/** Quanto si aspetta che le note si salvino prima di chiedere. */
const ATTESA = 4000

/**
 * «Esci» senza perdere note né foto. Le note prima prova a salvarle, e chiede solo se non ci riesce; con delle foto da
 * caricare chiede subito, perché possono volerci minuti. `esci` esce davvero. Chi esce non può lasciare nulla sul
 * telefono, che può essere condiviso.
 */
export function useUscita(note: Note | null, invii: Invii | null, esci: () => void) {
  const [passo, setPasso] = useState<'fermo' | 'aspetta' | 'chiede'>('fermo')
  const bottone = useRef<HTMLButtonElement>(null)
  const inAttesa = useSyncExternalStore(note?.ascolta ?? NIENTE, () => note?.inAttesa() ?? 0)
  const quanteFoto = () => invii?.stato().filter(daFare).length ?? 0
  const foto = useSyncExternalStore(invii?.ascolta ?? NIENTE, quanteFoto)
  // Intanto è tutto salvato: la domanda non è più vera.
  if (passo === 'chiede' && !inAttesa && !foto) setPasso('fermo')
  // Le note restano sul telefono e ripartono da sole; le foto, chiusa la pagina, andrebbero scelte di nuovo.
  const carica = foto > 0
  useEffect(() => {
    if (!carica) return
    const trattieni = (evento: BeforeUnloadEvent) => evento.preventDefault()
    window.addEventListener('beforeunload', trattieni)
    return () => window.removeEventListener('beforeunload', trattieni)
  }, [carica])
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
      if (quanteFoto()) {
        void note?.salvaTutto()
        return setPasso('chiede')
      }
      if (!note?.inAttesa()) return esci()
      setPasso('aspetta')
      await Promise.race([note.salvaTutto(), new Promise((fine) => setTimeout(fine, ATTESA))])
      if (attuali.current !== note) return
      if (note.inAttesa() || quanteFoto()) setPasso('chiede')
      else esci()
    },
    domanda: passo === 'chiede' && (
      <section className="scheda conferma uscendo" aria-label="Uscita">
        <p role="alert">{domanda(inAttesa > 0, foto)}</p>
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

function domanda(note: boolean, foto: number): string {
  if (!foto) return 'Alcune note non sono ancora salvate. Se esci adesso le perdi.'
  const una = foto === 1
  const quali = una ? 'una foto non è ancora caricata' : `${foto} foto non sono ancora caricate`
  const arrivano = una ? 'non arriva' : 'non arrivano'
  if (note) {
    return `Alcune note non sono ancora salvate e ${quali}. Se esci adesso perdi le note e ${una ? 'la foto' : 'le foto'} ${arrivano}.`
  }
  return `${quali[0]!.toUpperCase()}${quali.slice(1)}. Se esci adesso ${arrivano}.`
}
