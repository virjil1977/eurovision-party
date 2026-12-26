import { useState } from 'react'
import { codiceDi } from '../lib/errori'

/**
 * Esegue un'azione della regia e poi, riuscita o no, rilegge: se si è persa solo la risposta, lo schermo mostra
 * comunque come stanno le cose. Il pulsante che la avvia va disattivato con `occupato`.
 */
export function useAzione(rileggi: () => Promise<unknown>) {
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  /** Vero se è riuscita. */
  async function fai(azione: () => Promise<unknown>): Promise<boolean> {
    setOccupato(true)
    setErrore(null)
    let codice: string | null = null
    try {
      await azione()
    } catch (e) {
      codice = codiceDi(e)
    }
    await rileggi()
    setOccupato(false)
    setErrore(codice)
    return codice === null
  }

  return { occupato, errore, fai }
}
