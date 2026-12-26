import { useCallback, useEffect, useRef, useState } from 'react'
import { codiceDi } from '../lib/errori'

interface Stato<T> {
  leggi: () => Promise<T>
  dati: T | null
  errore: string | null
}

/**
 * Legge i dati di una schermata e li rilegge a richiesta. Un errore non toglie i dati già arrivati; una
 * risposta vecchia non copre una nuova; se cambia `leggi` (da tenere stabile) si riparte da capo.
 */
export function useLettura<T>(leggi: () => Promise<T>) {
  const [stato, setStato] = useState<Stato<T>>({ leggi, dati: null, errore: null })
  const ultima = useRef(0)
  const mostrata = useRef(0)

  const rileggi = useCallback(async () => {
    const mia = ++ultima.current
    const mostra = (nuovo: (prima: T | null) => Stato<T>) => {
      if (mia < mostrata.current) return
      mostrata.current = mia
      setStato((s) => nuovo(s.leggi === leggi ? s.dati : null))
    }
    try {
      const dati = await leggi()
      mostra(() => ({ leggi, dati, errore: null }))
    } catch (e) {
      mostra((dati) => ({ leggi, dati, errore: codiceDi(e) }))
    }
  }, [leggi])

  useEffect(() => {
    void rileggi()
    return () => {
      // Le risposte ancora in viaggio non servono più.
      mostrata.current = ultima.current + 1
    }
  }, [rileggi])

  const attuale = stato.leggi === leggi
  return { dati: attuale ? stato.dati : null, errore: attuale ? stato.errore : null, rileggi }
}
