import { useEffect, useId, useRef, useState } from 'react'
import type { Canzone } from '../api/tipi'
import { NOTA_MASSIMA, quantiCaratteri } from '../lib/nota'
import type { ArchivioNote, EsitoNota, StatoNote } from './note'

const DETTO: Record<Exclude<EsitoNota, 'troppo_lunga'>, string> = {
  salvo: 'Salvo…',
  salvata: 'Salvata',
  non_salvata: 'Non ancora salvata',
  rifiutata: 'Non è stato possibile salvarla',
}

function detto(esito: EsitoNota | undefined, testo: string): string {
  if (!esito) return ''
  if (esito === 'troppo_lunga') {
    const troppi = quantiCaratteri(testo) - NOTA_MASSIMA
    return `Non salvata: togli ${troppi} ${troppi === 1 ? 'carattere' : 'caratteri'}`
  }
  return esito === 'salvata' && !testo ? 'Nota tolta' : DETTO[esito]
}

interface Proprieta {
  canzone: Canzone
  testo: string
  esito: EsitoNota | undefined
  archivio: ArchivioNote
}

/** La propria nota su una canzone, da leggere o da scrivere. */
export function Nota({ canzone: { id, paese }, testo, esito, archivio }: Proprieta) {
  const campo = useId()
  /** Ciò che si sta scrivendo, spazi in fondo compresi: nessuna rilettura lo cambia. null se non si scrive. */
  const [bozza, setBozza] = useState<string | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const apri = useRef<HTMLButtonElement>(null)
  const aperta = bozza !== null
  const eraAperta = useRef(false)
  useEffect(() => {
    if (aperta) {
      area.current?.focus()
      area.current?.setSelectionRange(area.current.value.length, area.current.value.length)
    } else if (eraAperta.current) apri.current?.focus()
    eraAperta.current = aperta
  }, [aperta])

  return (
    <div className="nota-canzone">
      {aperta ? (
        <div className="campo">
          <label htmlFor={campo}>La tua nota su {paese}</label>
          <textarea
            id={campo} ref={area} rows={3} value={bozza}
            onChange={(e) => {
              setBozza(e.target.value)
              archivio.scrivi(id, e.target.value)
            }}
          />
        </div>
      ) : testo && <p className="testo-nota">{testo}</p>}
      <div className="sotto-nota">
        {aperta ? (
          <button
            type="button" className="bottone testo"
            onClick={() => {
              setBozza(null)
              archivio.finito()
            }}
          >
            Fatto
          </button>
        ) : (
          <button
            ref={apri} type="button" className="bottone testo" onClick={() => setBozza(testo)}
            aria-label={testo ? `Modifica la nota su ${paese}` : `Aggiungi una nota su ${paese}`}
          >
            {testo ? 'Modifica' : 'Aggiungi una nota'}
          </button>
        )}
        <span role="status" className={esito}>{detto(esito, testo)}</span>
      </div>
    </div>
  )
}

export function NoteNonLette({ note }: { note: StatoNote }) {
  if (!note.nonLette) return null
  return <p className="errore" role="status">Le tue note non si leggono ancora. Riprovo da solo.</p>
}

/** Da rileggere mentre si vota: solo le canzoni annotate. Parte aperto, si può chiudere; senza note non c'è. */
export function TueNote({ note, canzoni }: { note: StatoNote; canzoni: Canzone[] }) {
  const annotate = canzoni.filter((c) => note.testi?.[c.id])
  if (!annotate.length) return <NoteNonLette note={note} />
  return (
    <details className="scheda tue-note" open>
      <summary>Le tue note ({annotate.length})</summary>
      <ul tabIndex={0} aria-label="Le tue note">
        {annotate.map((c) => (
          <li key={c.id}>
            <strong>{c.paese}</strong>, {c.artista}
            <p className="testo-nota">{note.testi![c.id]}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}
