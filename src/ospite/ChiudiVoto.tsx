import { useState } from 'react'
import type { Voto } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import type { ArchivioVoto } from './voto'

interface Proprieta {
  /** Vero quando il voto è completo e tutto salvato. */
  pronto: boolean
  scelte: Voto
  nota: string
  occupato: boolean
  occupa: (occupato: boolean) => void
  ricontrolla: ArchivioVoto['ricontrolla']
  chiudi: () => Promise<void>
  /** La chiusura è confermata dal database. */
  chiusa: () => void
  rileggi: () => void
}

const CAMBIATO = 'Il tuo voto è cambiato da un altro telefono. Controllalo prima di chiudere.'

/** «Chiudi la votazione» con la conferma: è definitiva. */
export function ChiudiVoto({ pronto, scelte, nota, occupato, occupa, ricontrolla, chiudi, chiusa, rileggi }: Proprieta) {
  const [passo, setPasso] = useState<'fermo' | 'conferma' | 'rinunciato'>('fermo')
  const [errore, setErrore] = useState<string | null>(null)
  /** Il voto per cui si chiede conferma: se cambia, qui o altrove, la conferma non vale più. */
  const [davanti, setDavanti] = useState('')
  if (passo === 'conferma' && (!pronto || scelte.join() !== davanti)) {
    setPasso('fermo')
    setErrore(pronto ? CAMBIATO : null)
  }

  // La chiusura vale per il voto nel database: chi conferma deve averlo davanti.
  async function chiedi() {
    occupa(true)
    setErrore(null)
    const esito = await ricontrolla()
    occupa(false)
    if (esito === 'uguale') {
      setDavanti(scelte.join())
      setPasso('conferma')
    } else if (esito === 'cambiato') setErrore(CAMBIATO)
    else setErrore('Non riesco a controllare il tuo voto. Controlla la rete e riprova.')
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
          type="button" className="bottone largo" disabled={!pronto || occupato} autoFocus={passo === 'rinunciato'}
          onClick={() => void chiedi()}
        >
          {occupato ? 'Un momento…' : 'Chiudi la votazione'}
        </button>
        {errore && <p className="errore" role="alert">{errore}</p>}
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
