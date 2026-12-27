import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import { erroreNickname } from '../lib/nomi'
import { Campo } from '../ui/Campo'

interface Proprieta {
  api: Api
  nickname: string
  /** Rilegge il profilo. */
  cambiato: () => Promise<void>
}

/** Cambia il proprio nickname. */
export function Nickname({ api, nickname, cambiato }: Proprieta) {
  /** Ciò che si sta scrivendo; null a modulo chiuso. */
  const [scritto, setScritto] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)
  const [errore, setErrore] = useState<string | undefined>()
  const campo = useRef<HTMLInputElement>(null)
  const apri = useRef<HTMLButtonElement>(null)
  const aperto = scritto !== null
  const prima = useRef(aperto)
  // Aprendo si scrive subito; chiudendo si torna al pulsante, che era sparito.
  useEffect(() => {
    if (aperto !== prima.current) (aperto ? campo : apri).current?.focus()
    prima.current = aperto
  }, [aperto])

  function scrivi(valore: string | null) {
    setScritto(valore)
    setErrore(undefined)
  }

  async function salva(nuovo: string) {
    const nonVa = erroreNickname(nuovo)
    setErrore(nonVa)
    if (nonVa || attesa) return
    setAttesa(true)
    try {
      await api.impostaNickname(nuovo.trim())
      await cambiato()
      setScritto(null)
    } catch (e) {
      setErrore(messaggio(codiceDi(e)))
    } finally {
      setAttesa(false)
    }
  }

  if (!aperto) {
    return (
      <div className="azioni">
        <button ref={apri} type="button" className="bottone testo" onClick={() => scrivi(nickname)}>
          Cambia nickname
        </button>
      </div>
    )
  }
  return (
    <form
      className="nickname" noValidate
      onSubmit={(evento: FormEvent) => {
        evento.preventDefault()
        void salva(scritto)
      }}
    >
      <Campo campo={campo} etichetta="Nickname" autoComplete="nickname" value={scritto} cambia={scrivi} errore={errore} />
      <div className="azioni">
        <button type="submit" className="bottone bianco" disabled={attesa}>{attesa ? 'Un momento…' : 'Salva'}</button>
        <button type="button" className="bottone testo" disabled={attesa} onClick={() => scrivi(null)}>Annulla</button>
      </div>
    </form>
  )
}
