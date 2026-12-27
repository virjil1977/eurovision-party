import { useRef, useState, type FormEvent } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { Campo } from '../ui/Campo'
import { Raggiera } from '../ui/Raggiera'
import { spiega } from './testi'

type Errori = Partial<Record<'email' | 'password' | 'generale', string>>

export function Accesso({ api, entrato, perTv = false }: { api: Api; entrato: () => void; perTv?: boolean }) {
  const [errori, setErrori] = useState<Errori>({})
  const [attesa, setAttesa] = useState(false)
  const [visibile, setVisibile] = useState(false)
  const inCorso = useRef(false)

  async function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (inCorso.current) return
    // Letti dai campi, non a ogni tasto: un riempimento automatico può non avvisare la pagina.
    const modulo = new FormData(evento.currentTarget)
    const email = String(modulo.get('email')).trim()
    const password = String(modulo.get('password'))
    // Nascosta di nuovo: un campo visibile il browser potrebbe non riconoscerlo come password da salvare.
    setVisibile(false)
    const mancano: Errori = {}
    if (!email) mancano.email = "Scrivi l'email."
    if (!password) mancano.password = 'Scrivi la password.'
    setErrori(mancano)
    if (Object.keys(mancano).length) return

    inCorso.current = true
    setAttesa(true)
    try {
      await api.accediRegia(email, password)
      entrato()
    } catch (errore) {
      setErrori({ generale: spiega(codiceDi(errore)) })
    } finally {
      inCorso.current = false
      setAttesa(false)
    }
  }

  return (
    <main className="affiancati centrati">
      <div className="palco">
        <Raggiera />
        <form className="scheda" noValidate onSubmit={invia}>
          <h1>{perTv ? 'Schermo TV' : 'Regia'}</h1>
          <p className="nota">{perTv ? "Entra con l'account della regia." : 'Solo per chi conduce la serata.'}</p>
          <Campo
            etichetta="Email" id="email" name="email" type="email" autoComplete="username" autoCapitalize="none"
            spellCheck={false} errore={errori.email}
          />
          <Campo
            etichetta="Password" id="password" name="password" type={visibile ? 'text' : 'password'}
            autoComplete="current-password" autoCapitalize="none" spellCheck={false} errore={errori.password}
          />
          <button type="button" className="bottone testo" onClick={() => setVisibile(!visibile)}>
            {visibile ? 'Nascondi password' : 'Mostra password'}
          </button>
          {errori.generale && <p className="errore" role="alert">{errori.generale}</p>}
          <button type="submit" className="bottone" aria-disabled={attesa}>{attesa ? 'Un momento…' : 'Entra'}</button>
          <a className="bottone testo" href="#/">Vai alla pagina degli ospiti</a>
        </form>
      </div>
    </main>
  )
}
