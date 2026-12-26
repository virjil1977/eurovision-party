import { useEffect } from 'react'

/** Chiede al dispositivo di non spegnere lo schermo. Dove non si può, non succede nulla. */
export function useSchermoAcceso() {
  useEffect(() => {
    let finito = false
    let blocco: WakeLockSentinel | null = null
    async function chiedi() {
      if (document.visibilityState === 'hidden' || (blocco && !blocco.released)) return
      try {
        const nuovo = await navigator.wakeLock.request('screen')
        if (finito) await nuovo.release()
        else blocco = nuovo
      } catch {
        // Non supportato, batteria bassa o permesso negato.
      }
    }
    void chiedi()
    // Il browser lo toglie ogni volta che la pagina non è più in vista.
    document.addEventListener('visibilitychange', chiedi)
    return () => {
      finito = true
      document.removeEventListener('visibilitychange', chiedi)
      blocco?.release().catch(() => {})
    }
  }, [])
}
