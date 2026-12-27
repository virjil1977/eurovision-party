import { useCallback, useEffect } from 'react'
import type { Api } from '../api/tipi'
import { indirizzoInvito } from '../lib/indirizzi'
import { QR } from '../ui/QR'
import { useLettura } from '../ui/useLettura'

const OGNI = 5000

/**
 * Accanto allo show, solo in TV: il QR per mandare le foto. Legge per conto suo, così lo show non lo aspetta per
 * seguire il telecomando.
 */
export function Accanto({ api, edizione }: { api: Api; edizione: string }) {
  const { dati, rileggi } = useLettura(useCallback(() => api.segreti(edizione), [api, edizione]))
  useEffect(() => {
    const orologio = setInterval(() => {
      if (document.visibilityState !== 'hidden') void rileggi()
    }, OGNI)
    return () => clearInterval(orologio)
  }, [rileggi])

  return (
    <aside className="accanto" aria-label="Manda le tue foto">
      {dati && (
        <>
          <QR indirizzo={indirizzoInvito(dati.codice)} />
          <p>Inquadra e manda le tue foto</p>
        </>
      )}
    </aside>
  )
}
