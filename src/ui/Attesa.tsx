import { messaggio } from '../lib/errori'

/** Al posto di una schermata che non ha ancora i dati: carica, oppure dice perché non può e fa riprovare. */
export function Attesa({ errore, riprova }: { errore: string | null; riprova: () => void }) {
  if (!errore) return <main className="attesa"><p role="status">Un momento…</p></main>
  return (
    <main className="attesa">
      <p role="alert">{messaggio(errore)}</p>
      <button type="button" className="bottone" onClick={riprova}>Riprova</button>
    </main>
  )
}
