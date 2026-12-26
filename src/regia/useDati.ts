import { useCallback, useEffect } from 'react'
import type { Api } from '../api/tipi'
import { useLettura } from '../ui/useLettura'
import { useContesto } from './contesto'
import type { Schermata } from './sezioni'

/**
 * I dati di una schermata della regia, riletti a ogni modifica della serata insieme all'edizione. Con `ogni`
 * (millisecondi) si rileggono anche a intervalli. `leggi` va tenuta stabile.
 */
export function useDati<T>(
  { api, edizione: { id, stato }, ricarica }: Schermata, leggi: (api: Api, edizione: string) => Promise<T>, ogni?: number,
) {
  const { dati, errore, rileggi } = useLettura(useCallback(() => leggi(api, id), [api, id, leggi]))
  const tutto = useCallback(async () => void (await Promise.all([rileggi(), ricarica()])), [rileggi, ricarica])
  const { ricontrolla } = useContesto()
  const conclusa = stato === 'conclusa'

  useEffect(() => (conclusa ? undefined : api.segui(id, () => void tutto())), [api, id, conclusa, tutto])
  useEffect(() => {
    if (!ogni || conclusa) return
    const orologio = setInterval(() => {
      if (document.visibilityState !== 'hidden') void tutto()
    }, ogni)
    return () => clearInterval(orologio)
  }, [ogni, conclusa, tutto])

  useEffect(() => {
    if (errore === 'non_autorizzato') void ricontrolla()
  }, [errore, ricontrolla])

  return { dati, errore, rileggi: tutto }
}
