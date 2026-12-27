import { useEffect, useRef, useState } from 'react'

/**
 * Quando è ora di ciò che chiude un gioco: subito, se si apre lo schermo a gioco finito; se no, dal vivo, dopo `attesa` millisecondi.
 * Se cambia `gioco` è come se lo schermo si aprisse allora.
 */
export function useDopo(finito: boolean, attesa: number, gioco = ''): false | 'subito' | 'dal vivo' {
  /** Se il gioco era già finito la prima volta che lo si è visto. */
  const apertura = useRef({ gioco, finito })
  if (apertura.current.gioco !== gioco) apertura.current = { gioco, finito }
  else if (!finito) apertura.current.finito = false
  const [passata, setPassata] = useState(false)
  useEffect(() => {
    if (!finito) return
    const orologio = setTimeout(() => setPassata(true), attesa)
    return () => {
      clearTimeout(orologio)
      setPassata(false)
    }
  }, [finito, attesa, gioco])
  if (!finito) return false
  return apertura.current.finito ? 'subito' : passata && 'dal vivo'
}
