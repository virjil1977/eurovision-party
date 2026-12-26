import { useId } from 'react'
import type { Api, Canzone, MiaEdizione, RigaCanzone } from '../api/tipi'
import { abbina, cambi, leggiCanzoni, scriviCanzoni, type Cambi } from '../lib/canzoni'
import { indirizzoVideo } from '../lib/youtube'
import { Conferma } from './Conferma'
import { useBozza } from './contesto'
import { CANZONI_MINIME, spiega } from './testi'
import { useAzione } from './useAzione'

interface Proprieta {
  api: Api
  edizione: MiaEdizione
  canzoni: Canzone[]
  rileggi: () => Promise<void>
}

/** L'elenco dei finalisti: si incolla tutto insieme e si corregge nello stesso modo. */
export function ElencoCanzoni({ api, edizione, canzoni, rileggi }: Proprieta) {
  /** Il testo che si sta scrivendo; null se non si sta modificando. */
  const [testo, setTesto] = useBozza<string>(`${edizione.id}/canzoni`)
  const conclusa = edizione.stato === 'conclusa'
  return (
    <section className="scheda" aria-label="Canzoni">
      <h2>Canzoni</h2>
      {!conclusa && (testo !== null || !canzoni.length) ? (
        <Editor
          testo={testo ?? ''} scrivi={setTesto} canzoni={canzoni} rileggi={rileggi}
          salva={(righe) => api.impostaCanzoni(edizione.id, righe)} chiudi={() => setTesto(null)}
        />
      ) : (
        <>
          {canzoni.length > 0 && canzoni.length < CANZONI_MINIME && (
            <p>Per votare ne servono almeno {CANZONI_MINIME}.</p>
          )}
          {canzoni.length ? <Elenco righe={canzoni} /> : <p>Non ci sono canzoni.</p>}
          {!conclusa && (
            <button type="button" className="bottone contorno" onClick={() => setTesto(scriviCanzoni(canzoni))}>
              Modifica l'elenco
            </button>
          )}
        </>
      )}
    </section>
  )
}

interface ProprietaEditor {
  testo: string
  scrivi: (testo: string) => void
  canzoni: Canzone[]
  salva: (righe: RigaCanzone[]) => Promise<void>
  rileggi: () => Promise<void>
  chiudi: () => void
}

function Editor({ testo, scrivi, canzoni, salva, rileggi, chiudi }: ProprietaEditor) {
  const id = useId()
  const { occupato, errore, fai } = useAzione(rileggi)
  const { righe: lette, errori } = leggiCanzoni(testo)
  const righe = abbina(lette, canzoni)
  const diversi = cambi(righe, canzoni)
  const { nuove, corrette, tolte, spostate } = diversi
  const cambiato = nuove.length + corrette.length + tolte.length > 0 || spostate
  const pronto = righe.length > 0 && !errori.length && cambiato
  const segno = (r: RigaCanzone) => (!canzoni.length ? null : !r.id ? 'nuova' : corrette.includes(r) ? 'corretta' : null)

  return (
    <>
      <div className="campo">
        <label htmlFor={id}>Una riga per canzone, in ordine di esibizione: Paese; Artista; Titolo; link YouTube</label>
        <textarea
          id={id} rows={10} value={testo} disabled={occupato} spellCheck={false} autoCapitalize="words"
          placeholder="Italia; Nome artista; Titolo; https://youtu.be/…" onChange={(e) => scrivi(e.target.value)}
        />
      </div>
      <p className="nota">Il link è facoltativo: con quello giusto la canzone si ascolta senza uscire dal sito.</p>
      {canzoni.length > 0 && (
        <p className="nota">Le canzoni già salvate si riconoscono dal paese: se le correggi o le sposti, i voti restano.</p>
      )}
      {errori.length > 0 && (
        <ul className="errore righe-sbagliate" role="alert">
          {errori.map(({ riga, motivo }) => <li key={riga}>Riga {riga}: {motivo}.</li>)}
        </ul>
      )}
      {righe.length > 0 && (
        <>
          <p role="status">{riassunto(righe.length, diversi, cambiato)}</p>
          <Elenco righe={righe} segno={segno} />
        </>
      )}
      {/* Se è già tutto salvato si era persa solo la risposta. */}
      {errore && cambiato && <p className="errore" role="alert">{spiega(errore)}.</p>}
      {tolte.length > 0 ? (
        <Conferma
          // Se cambia ciò che si toglie la domanda di prima non vale più.
          key={`${testo}|${tolte.map((c) => c.id).join()}`}
          testo="Salva le canzoni" si="Sì, togli e salva" aspetto="bottone largo" disabled={!pronto}
          chiede={`Togli ${tolte.map((c) => c.paese).join(', ')} dall'elenco? Una canzone già votata non si può togliere.`}
          azione={() => salva(righe)} rileggi={rileggi} fatto={chiudi}
          consiglio={(codice) =>
            codice === 'canzone_votata' && tolte.length > 1 ? ' Per scoprire quale, toglile una alla volta.' : ''}
        />
      ) : (
        <button
          type="button" className="bottone largo" disabled={!pronto || occupato}
          onClick={async () => {
            if (await fai(() => salva(righe))) chiudi()
          }}
        >
          {occupato ? 'Salvo…' : 'Salva le canzoni'}
        </button>
      )}
      {canzoni.length > 0 && (
        <button type="button" className="bottone testo" disabled={occupato} onClick={chiudi}>Lascia com'era</button>
      )}
    </>
  )
}

const conta = (n: number, una: string, tante: string) => (n ? [`${n} ${n === 1 ? una : tante}`] : [])

function riassunto(quante: number, { nuove, corrette, tolte, spostate }: Cambi, cambiato: boolean): string {
  const canzoni = quante === 1 ? '1 canzone' : `${quante} canzoni`
  if (!cambiato) return `${canzoni}, come quelle già salvate.`
  const parti = [
    ...conta(nuove.length, 'nuova', 'nuove'),
    ...conta(corrette.length, 'corretta', 'corrette'),
    ...conta(tolte.length, 'da togliere', 'da togliere'),
    ...(spostate ? ['ordine cambiato'] : []),
  ]
  return `${canzoni}: ${parti.join(', ')}.`
}

function Elenco({ righe, segno }: { righe: RigaCanzone[]; segno?: (riga: RigaCanzone) => string | null }) {
  return (
    <ol className="elenco">
      {righe.map((r) => (
        <li key={r.ordine}>
          <span className="numero">{r.ordine}</span>
          <div>
            <strong>{r.paese}</strong>
            <span>{r.artista}, {r.titolo}</span>
            {r.video && (
              <a href={indirizzoVideo(r.video)} target="_blank" rel="noreferrer" aria-label={`Video di ${r.titolo} (nuova scheda)`}>
                Video
              </a>
            )}
          </div>
          {segno?.(r) && <em>{segno(r)}</em>}
        </li>
      ))}
    </ol>
  )
}
