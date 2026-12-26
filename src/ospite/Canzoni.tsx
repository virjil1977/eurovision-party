import type { ReactNode } from 'react'
import type { Api, Canzone, MiaEdizione } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { AvvisoVoto } from './AvvisoVoto'
import { Nota, NoteNonLette } from './Nota'
import { useNote } from './note'
import type { Schermata } from './sezioni'
import { useSerata } from './useSerata'

const leggi = (api: Api, edizione: MiaEdizione) => api.canzoni(edizione.id)

export function Canzoni(schermata: Schermata) {
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi)
  const note = useNote(schermata.note, serata?.edizione)
  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { edizione, resto: canzoni, salvato, archivio } = serata

  return (
    <main className="colonna">
      <h1>Le canzoni</h1>
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      <AvvisoVoto voto={voto} archivio={archivio} />
      <p>
        {!canzoni.length ? 'Le canzoni non ci sono ancora: arrivano pochi giorni prima della finale.'
          : edizione.stato === 'conclusa' ? `Le canzoni della finale ${edizione.anno}, in ordine di esibizione.`
          : 'Ascoltale tutte prima di votare. Sono in ordine di esibizione.'}
      </p>
      {canzoni.length > 0 && <p className="nota">Le note che aggiungi le leggi solo tu.</p>}
      <NoteNonLette note={note} />
      {canzoni.length > 0 && (
        <ol className="canzoni">
          {canzoni.map((canzone) => (
            <Riga key={canzone.id} canzone={canzone} anno={edizione.anno} posto={salvato.indexOf(canzone.id) + 1}>
              {note.archivio && note.testi && (
                <Nota
                  canzone={canzone} testo={note.testi[canzone.id] ?? ''} esito={note.esiti[canzone.id]}
                  archivio={note.archivio}
                />
              )}
            </Riga>
          ))}
        </ol>
      )}
    </main>
  )
}

/** `posto` è quello nel proprio voto, 0 se non c'è. */
function Riga({ canzone: { paese, artista, titolo }, anno, posto, children }: {
  canzone: Canzone; anno: number; posto: number; children: ReactNode
}) {
  const cerca = encodeURIComponent(`${artista} ${titolo} Eurovision ${anno}`)
  return (
    <li>
      <div className="brano">
        <h2>{paese}</h2>
        <span>{artista}, {titolo}</span>
        {posto > 0 && <strong>Nel tuo voto: {posto}° posto</strong>}
      </div>
      <a
        className="ascolta" href={`https://www.youtube.com/results?search_query=${cerca}`} target="_blank" rel="noreferrer"
        aria-label={`Ascolta ${titolo} su YouTube (nuova scheda)`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z" /></svg>
      </a>
      {children}
    </li>
  )
}
