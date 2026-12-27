import { indirizzoRegia } from '../lib/indirizzi'

/** Per aprire la regia sul proprio cellulare. Nel messaggio c'è solo l'indirizzo, mai un accesso. */
export function LinkRegia() {
  const messaggio = `Regia Eurovision Party: ${indirizzoRegia()}`
  return (
    <aside className="colonna in-fondo">
      <section className="scheda" aria-label="Regia sul cellulare">
        <h2>Regia sul cellulare</h2>
        {import.meta.env.DEV && (
          <p className="nota">Sito di sviluppo: questo link porta a questo computer. Dal cellulare non si apre.</p>
        )}
        <a
          className="bottone bianco" href={`https://wa.me/?text=${encodeURIComponent(messaggio)}`}
          target="_blank" rel="noopener noreferrer"
        >
          Manda su WhatsApp
        </a>
        <p className="nota">
          Scegli la chat con te stesso. Sul cellulare entri con la tua email e la tua password: nel messaggio non ci sono.
        </p>
      </section>
    </aside>
  )
}
