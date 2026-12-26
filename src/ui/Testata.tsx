import type { Ref } from 'react'
import { Logo } from './Simbolo'

export interface Voce {
  id: string
  nome: string
}

interface Proprieta {
  voci: Voce[]
  attuale: string
  esci: () => void
  marchio?: string
  /** Si sta uscendo: il pulsante aspetta. */
  occupato?: boolean
  bottone?: Ref<HTMLButtonElement>
}

/** Marchio, sezioni ed «Esci», comuni a tutte le schermate di chi è entrato. */
export function Testata({ voci, attuale, esci, marchio = 'Eurovision Party', occupato, bottone }: Proprieta) {
  return (
    <header className="testata">
      <div className="marchio"><Logo lato={36} /><span>{marchio}</span></div>
      <nav aria-label="Sezioni">
        {voci.map(({ id, nome }) => (
          <a key={id} href={`#/${id}`} aria-current={id === attuale ? 'page' : undefined}>{nome}</a>
        ))}
      </nav>
      <div className="uscita">
        <button ref={bottone} type="button" className="bottone bianco piccolo" disabled={occupato} onClick={esci}>
          {occupato ? 'Un momento…' : 'Esci'}
        </button>
      </div>
    </header>
  )
}
