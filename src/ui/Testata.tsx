import { useState } from 'react'
import { Logo } from './Simbolo'

export interface Voce {
  id: string
  nome: string
}

/** Marchio, sezioni ed «Esci», comuni a tutte le schermate di chi è entrato. */
export function Testata({ voci, attuale, esci }: { voci: Voce[]; attuale: string; esci: () => Promise<void> }) {
  const [uscendo, setUscendo] = useState(false)
  return (
    <header className="testata">
      <div className="marchio"><Logo lato={36} /><span>Eurovision Party</span></div>
      <nav aria-label="Sezioni">
        {voci.map(({ id, nome }) => (
          <a key={id} href={`#/${id}`} aria-current={id === attuale ? 'page' : undefined}>{nome}</a>
        ))}
      </nav>
      <div className="uscita">
        <button
          type="button" className="bottone bianco piccolo" disabled={uscendo}
          onClick={() => {
            setUscendo(true)
            void esci()
          }}
        >
          Esci
        </button>
      </div>
    </header>
  )
}
