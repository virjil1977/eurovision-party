import { useEffect, useState } from 'react'
import { animazioniRidotte } from './audio/useAudio'

/**
 * Vero da quando compare una `chiave` nuova e per i `secondi` dopo: intanto la classifica resta quella di prima. Se lo
 * schermo si apre a punti già svelati, o con meno animazioni, è già tutto al suo posto.
 */
export function useInArrivo(chiave: string | null, secondi: number): boolean {
  const [arrivata, setArrivata] = useState(chiave)
  useEffect(() => {
    if (chiave === null) return setArrivata(null)
    const orologio = setTimeout(() => setArrivata(chiave), animazioniRidotte() ? 0 : secondi * 1000)
    return () => clearTimeout(orologio)
  }, [chiave, secondi])
  return chiave !== null && chiave !== arrivata
}
