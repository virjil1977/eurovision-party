import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { Pagina } from '../ui/Pagina'
import { Accesso } from './Accesso'
import { spiega } from './testi'

const RIPROVA = 3000

interface Proprieta {
  api: Api
  children: (accesso: { ricontrolla: () => Promise<void>; esci: () => void }) => ReactNode
}

/** Mostra il contenuto solo a chi è entrato come regia su questo dispositivo; se no il login. */
export function SoloRegia({ api, children }: Proprieta) {
  /** null finché non si sa. */
  const [dentro, setDentro] = useState<boolean | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const ricontrolla = useCallback(async () => {
    try {
      setDentro(await api.accessoRegia())
      setErrore(null)
    } catch (e) {
      setErrore(codiceDi(e))
    }
  }, [api])
  useEffect(() => void ricontrolla(), [ricontrolla])
  // Davanti alla TV non c'è nessuno che possa premere «Riprova».
  const bloccato = dentro === null && errore !== null
  useEffect(() => {
    if (!bloccato) return
    const orologio = setInterval(() => void ricontrolla(), RIPROVA)
    return () => clearInterval(orologio)
  }, [bloccato, ricontrolla])

  if (dentro === null) {
    return <Pagina><Attesa errore={errore} testo={spiega} riprova={() => void ricontrolla()} /></Pagina>
  }
  if (!dentro) return <Pagina><Accesso api={api} entrato={() => setDentro(true)} /></Pagina>
  return children({
    ricontrolla,
    esci() {
      setDentro(false)
      api.esci().catch(codiceDi)
    },
  })
}
