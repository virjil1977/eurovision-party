import { useEffect, useId, useRef, useState, type Ref } from 'react'
import { Logo } from './Simbolo'

export interface Voce {
  id: string
  nome: string
}

interface Proprieta {
  voci: Voce[]
  /** Ciò che non riguarda la serata: nel menu «⋯» accanto a «Esci». */
  altre?: Voce[]
  attuale: string
  esci: () => void
  marchio?: string
  /** Il nickname di chi è entrato, accanto a «Esci». */
  chi?: string
  /** Si sta uscendo: il pulsante aspetta. */
  occupato?: boolean
  bottone?: Ref<HTMLButtonElement>
}

/** Marchio, sezioni ed «Esci», comuni a tutte le schermate di chi è entrato. */
export function Testata({ voci, altre, attuale, esci, marchio = 'Eurovision Party', chi, occupato, bottone }: Proprieta) {
  return (
    <header className={chi ? 'testata con-chi' : 'testata'}>
      <div className="marchio"><Logo lato={36} /><span>{marchio}</span></div>
      <nav aria-label="Sezioni">
        {voci.map(({ id, nome }) => (
          <a key={id} href={`#/${id}`} aria-current={id === attuale ? 'page' : undefined}>{nome}</a>
        ))}
      </nav>
      <div className="uscita">
        {chi && <span className="collegato"><span className="solo-voce">Collegato come </span>{chi}</span>}
        <button ref={bottone} type="button" className="bottone bianco piccolo" disabled={occupato} onClick={esci}>
          {occupato ? 'Un momento…' : 'Esci'}
        </button>
        {altre && <Altro voci={altre} attuale={attuale} />}
      </div>
    </header>
  )
}

function Altro({ voci, attuale }: { voci: Voce[]; attuale: string }) {
  const id = useId()
  const [aperto, setAperto] = useState(false)
  const tutto = useRef<HTMLDivElement>(null)
  const tasto = useRef<HTMLButtonElement>(null)
  // Si chiude toccando altrove, con Esc o passando oltre con la tastiera.
  useEffect(() => {
    if (!aperto) return
    const altrove = (evento: Event) => {
      if (!tutto.current?.contains(evento.target as Node)) setAperto(false)
    }
    const esc = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return
      setAperto(false)
      tasto.current?.focus()
    }
    document.addEventListener('pointerdown', altrove)
    document.addEventListener('focusin', altrove)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', altrove)
      document.removeEventListener('focusin', altrove)
      document.removeEventListener('keydown', esc)
    }
  }, [aperto])
  return (
    <div className="altro" ref={tutto}>
      <button
        ref={tasto} type="button" className={voci.some((v) => v.id === attuale) ? 'puntini qui' : 'puntini'} aria-label="Altro"
        aria-expanded={aperto} aria-controls={id} onClick={() => setAperto(!aperto)}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="2.2" /><circle cx="12" cy="12" r="2.2" /><circle cx="12" cy="19" r="2.2" />
        </svg>
      </button>
      <ul id={id} hidden={!aperto}>
        {voci.map((v) => (
          <li key={v.id}>
            <a href={`#/${v.id}`} aria-current={v.id === attuale ? 'page' : undefined} onClick={() => setAperto(false)}>{v.nome}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}
