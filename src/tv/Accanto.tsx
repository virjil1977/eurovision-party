import { useCallback, useEffect } from 'react'
import type { Api } from '../api/tipi'
import { indirizzoInvito } from '../lib/indirizzi'
import { QR } from '../ui/QR'
import { useLettura } from '../ui/useLettura'
import { FotoCheScorrono } from './FotoCheScorrono'

const OGNI = 5000

/**
 * Accanto allo show, solo in TV: le foto che continuano ad arrivare e il QR per mandarne altre. Legge per conto suo,
 * così lo show non aspetta le foto per seguire il telecomando.
 */
export function Accanto({ api, edizione }: { api: Api; edizione: string }) {
  const { dati, rileggi } = useLettura(
    useCallback(async () => {
      const [{ codice }, foto] = await Promise.all([api.segreti(edizione), api.foto(edizione)])
      return { codice, foto }
    }, [api, edizione]),
  )
  useEffect(() => {
    const orologio = setInterval(() => {
      if (document.visibilityState !== 'hidden') void rileggi()
    }, OGNI)
    return () => clearInterval(orologio)
  }, [rileggi])

  return (
    <aside className="accanto" aria-label="Foto della festa">
      {dati && (
        <>
          {dati.foto.length > 0 && <FotoCheScorrono api={api} foto={dati.foto} />}
          <QR indirizzo={indirizzoInvito(dati.codice)} />
          <p>Inquadra e manda le tue foto</p>
        </>
      )}
    </aside>
  )
}
