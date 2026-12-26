import { useRef, useState, type FormEvent } from 'react'
import type { Api } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { Campo } from '../ui/Campo'
import { Raggiera } from '../ui/Raggiera'
import { spiega } from './testi'

type Errori = Partial<Record<'email' | 'password' | 'generale', string>>

export function Accesso({ api, entrato }: { api: Api; entrato: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errori, setErrori] = useState<Errori>({})
  const [attesa, setAttesa] = useState(false)
  const inCorso = useRef(false)

  async function invia(evento: FormEvent) {
    evento.preventDefault()
    if (inCorso.current) return
    const mancano: Errori = {}
    if (!email.trim()) mancano.email = "Scrivi l'email."
    if (!password) mancano.password = 'Scrivi la password.'
    setErrori(mancano)
    if (Object.keys(mancano).length) return

    inCorso.current = true
    setAttesa(true)
    try {
      await api.accediRegia(email.trim(), password)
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
          <h1>Regia</h1>
          <p className="nota">Solo per chi conduce la serata.</p>
          <Campo
            etichetta="Email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
            value={email} errore={errori.email} cambia={setEmail}
          />
          <Campo
            etichetta="Password" type="password" autoComplete="current-password"
            value={password} errore={errori.password} cambia={setPassword}
          />
          {errori.generale && <p className="errore" role="alert">{errori.generale}</p>}
          <button type="submit" className="bottone" aria-disabled={attesa}>{attesa ? 'Un momento…' : 'Entra'}</button>
          <a className="bottone testo" href="#/">Vai alla pagina degli ospiti</a>
        </form>
      </div>
    </main>
  )
}
