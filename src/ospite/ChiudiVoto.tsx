import { useState } from 'react'
import { codiceDi, messaggio } from '../lib/errori'

interface Proprieta {
  /** Vero quando il voto è completo e tutto salvato. */
  pronto: boolean
  nota: string
  occupato: boolean
  occupa: (occupato: boolean) => void
  chiudi: () => Promise<void>
  /** La chiusura è confermata dal database. */
  chiusa: () => void
  rileggi: () => void
}

/** «Chiudi votazione» con la conferma: è definitiva. */
export function ChiudiVoto({ pronto, nota, occupato, occupa, chiudi, chiusa, rileggi }: Proprieta) {
  const [passo, setPasso] = useState<'fermo' | 'conferma' | 'rinunciato'>('fermo')
  const [errore, setErrore] = useState<string | null>(null)
  // Cambiando una scelta la conferma non vale più.
  if (passo === 'conferma' && !pronto) {
    setPasso('fermo')
    setErrore(null)
  }

  async function conferma() {
    occupa(true)
    setErrore(null)
    try {
      await chiudi()
    } catch (e) {
      const codice = codiceDi(e)
      // Già chiuso: era arrivata la richiesta di prima e se ne era persa la risposta.
      if (codice !== 'voto_gia_chiuso') {
        occupa(false)
        setErrore(codice === 'rete' ? 'Non so se la chiusura è arrivata. Controlla la rete e riprova.' : `${messaggio(codice)}.`)
        rileggi()
        return
      }
    }
    chiusa()
  }

  if (passo !== 'conferma') {
    return (
      <>
        <button
          type="button" className="bottone largo" disabled={!pronto} autoFocus={passo === 'rinunciato'}
          onClick={() => setPasso('conferma')}
        >
          Chiudi votazione
        </button>
        <p className="nota centrata" aria-live="polite">{nota}</p>
      </>
    )
  }
  return (
    <div className="conferma">
      <p role="alert">Vuoi chiudere davvero? È definitivo: dopo non potrai più cambiare il voto.</p>
      {errore && <p className="errore" role="alert">{errore}</p>}
      <div className="scelta">
        <button type="button" className="bottone" disabled={occupato} onClick={() => void conferma()}>
          {occupato ? 'Chiudo…' : 'Sì, chiudi'}
        </button>
        <button
          type="button" className="bottone contorno" disabled={occupato} autoFocus
          onClick={() => {
            setErrore(null)
            setPasso('rinunciato')
          }}
        >
          Cambio ancora
        </button>
      </div>
    </div>
  )
}
