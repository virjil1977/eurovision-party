import { useEffect, useState } from 'react'

/** Cambia quando torna la rete o la pagina torna in primo piano: è il momento di richiedere ciò che non è arrivato. */
export function useRitorno(): number {
  const [giro, setGiro] = useState(0)
  useEffect(() => {
    const riprova = () => {
      if (document.visibilityState !== 'hidden') setGiro((g) => g + 1)
    }
    window.addEventListener('online', riprova)
    document.addEventListener('visibilitychange', riprova)
    return () => {
      window.removeEventListener('online', riprova)
      document.removeEventListener('visibilitychange', riprova)
    }
  }, [])
  return giro
}
