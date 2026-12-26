import { useState } from 'react'
import { codiceDi } from '../lib/errori'
import { useContesto } from './contesto'

/** Gli errori che non dicono se il database ha fatto ciò che gli si chiedeva. */
const SENZA_RISPOSTA = ['rete', 'archivio_in_pausa', 'sconosciuto']

/**
 * Esegue un'azione della regia e poi, riuscita o no, rilegge: se si è persa solo la risposta, lo schermo mostra
 * comunque come stanno le cose. Il pulsante che la avvia va disattivato con `occupato`.
 */
export function useAzione(rileggi: () => Promise<unknown>) {
  const { comincia } = useContesto()
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  /**
   * Vero se è riuscita. `inDubbio` si chiama, prima di rileggere, quando non si sa: serve a dire l'esito anche se
   * la rilettura toglie dallo schermo chi l'aveva chiesta.
   */
  async function fai(azione: () => Promise<unknown>, inDubbio?: () => void): Promise<boolean> {
    comincia()
    setOccupato(true)
    setErrore(null)
    let codice: string | null = null
    try {
      await azione()
    } catch (e) {
      codice = codiceDi(e)
      if (SENZA_RISPOSTA.includes(codice)) inDubbio?.()
    }
    await rileggi()
    setOccupato(false)
    setErrore(codice)
    return codice === null
  }

  return { occupato, errore, fai }
}
