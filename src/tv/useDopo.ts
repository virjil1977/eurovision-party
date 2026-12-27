import { useEffect, useState } from 'react'

/** Quando è ora di ciò che chiude un gioco: subito, se si apre lo schermo a gioco finito; se no, dal vivo, dopo `attesa` millisecondi. */
export function useDopo(finito: boolean, attesa: number): false | 'subito' | 'dal vivo' {
  const [pronto, setPronto] = useState<false | 'subito' | 'dal vivo'>(finito && 'subito')
  useEffect(() => {
    if (!finito) {
      setPronto(false)
      return
    }
    const orologio = setTimeout(() => setPronto((gia) => gia || 'dal vivo'), attesa)
    return () => clearTimeout(orologio)
  }, [finito, attesa])
  return finito && pronto
}
