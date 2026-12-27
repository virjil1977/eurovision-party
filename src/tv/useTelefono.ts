import { useSyncExternalStore } from 'react'

const STRETTO = '(max-width: 599px)'

/** Vero dove lo show scorre in una colonna stretta: il telefono di chi è da casa, mai la TV. */
export const useTelefono = () => useSyncExternalStore(ascolta, () => window.matchMedia?.(STRETTO).matches ?? false)

function ascolta(cambiato: () => void): () => void {
  window.addEventListener('resize', cambiato)
  return () => window.removeEventListener('resize', cambiato)
}
