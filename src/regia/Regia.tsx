import { useCallback, useEffect, useState } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { Pagina } from '../ui/Pagina'
import { Accesso } from './Accesso'
import { Sala } from './Sala'
import { spiega } from './testi'

/** La regia: prima l'accesso, poi le sue sezioni. */
export function Regia({ api, sezione }: { api: Api; sezione: string }) {
  /** null finché non si sa. */
  const [dentro, setDentro] = useState<boolean | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const controlla = useCallback(async () => {
    setErrore(null)
    try {
      setDentro(await api.accessoRegia())
    } catch (e) {
      setErrore(codiceDi(e))
    }
  }, [api])
  useEffect(() => void controlla(), [controlla])

  if (dentro === null) {
    return <Pagina><Attesa errore={errore} testo={spiega} riprova={() => void controlla()} /></Pagina>
  }
  if (!dentro) return <Pagina><Accesso api={api} entrato={() => setDentro(true)} /></Pagina>
  return (
    <Pagina>
      <Sala
        api={api} sezione={sezione} ricontrolla={controlla}
        esci={() => {
          setDentro(false)
          api.esci().catch(codiceDi)
        }}
      />
    </Pagina>
  )
}
