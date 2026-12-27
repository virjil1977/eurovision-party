import { useEffect, useRef, useSyncExternalStore, type ChangeEvent } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { AvvisoVoto } from './AvvisoVoto'
import { Galleria } from '../ui/Galleria'
import { daFare, type Invii } from './invii'
import type { Schermata } from './sezioni'
import { useSerata } from './useSerata'

async function leggi(api: Api, edizione: MiaEdizione) {
  const [io, foto] = await Promise.all([api.mioProfilo(), api.foto(edizione.id)])
  return io && { io: io.id, foto }
}

export function Foto(schermata: Schermata) {
  const { api, invii } = schermata
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi, true)
  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { edizione, resto: { io, foto }, archivio } = serata
  const aperte = edizione.foto_aperte

  return (
    <main className="colonna">
      <h1>Le foto</h1>
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      <AvvisoVoto voto={voto} archivio={archivio} />
      <p>La serata del {edizione.anno}. Queste foto le vede solo chi ha partecipato.</p>
      <Caricamento invii={invii} edizione={edizione.id} aperte={aperte} rileggi={rileggi} />
      <Galleria
        api={api} io={io} foto={foto} rileggi={rileggi}
        vuota={aperte ? 'Ancora nessuna foto: la prima può essere la tua.' : 'Di questa serata non ci sono foto.'}
      />
    </main>
  )
}

interface Proprieta {
  invii: Invii
  edizione: string
  aperte: boolean
  rileggi: () => Promise<unknown>
}

function Caricamento({ invii, edizione, aperte, rileggi }: Proprieta) {
  const tutti = useSyncExternalStore(invii.ascolta, invii.stato)
  const inCorso = tutti.some(daFare)
  const campo = useRef<HTMLInputElement>(null)
  const nonRiuscite = tutti.filter((i) => i.stato === 'non_riuscita')
  const caricate = tutti.filter((i) => i.stato === 'caricata').length
  // Finito il lavoro, o arrivata tardi una foto, si rilegge: le nuove compaiono anche se la diretta non va, e si scopre
  // se la regia ha chiuso.
  const prima = useRef({ inCorso, caricate })
  useEffect(() => {
    if (!inCorso && (prima.current.inCorso || caricate > prima.current.caricate)) void rileggi()
    prima.current = { inCorso, caricate }
  }, [inCorso, caricate, rileggi])
  const totale = tutti.length - nonRiuscite.length

  function scelte(evento: ChangeEvent<HTMLInputElement>) {
    invii.aggiungi(edizione, [...(evento.target.files ?? [])])
    // Così si può scegliere di nuovo lo stesso file.
    evento.target.value = ''
  }

  /** La riga su cui si è premuto sparisce: chi usa la tastiera riparte da «Aggiungi foto». */
  function sistema(fai: () => void) {
    fai()
    campo.current?.focus()
  }

  return (
    <div className="caricamento">
      {aperte ? (
        <label className="bottone">
          <span>Aggiungi foto</span>
          <input ref={campo} type="file" accept="image/*" multiple onChange={scelte} />
        </label>
      ) : <p>Il caricamento delle foto è chiuso.</p>}
      <p role="status">
        {inCorso ? `Carico la foto ${caricate + 1} di ${totale}. Tieni aperto il sito finché non ho finito.`
          : caricate === 1 ? 'Foto caricata.' : caricate > 1 ? `${caricate} foto caricate.` : ''}
      </p>
      {inCorso && <progress aria-label="Foto caricate" value={caricate} max={totale} />}
      {nonRiuscite.length > 0 && (
        <section className="scheda" role="alert">
          <h2>{nonRiuscite.length === 1 ? 'Una foto non è ancora caricata' : `${nonRiuscite.length} foto non sono ancora caricate`}</h2>
          <ul className="elenco non-caricate" aria-label="Foto non caricate">
            {nonRiuscite.map(({ id, nome, errore }) => (
              <li key={id}>
                <div>
                  <strong>{nome}</strong>
                  <span className="errore">{messaggio(errore!)}</span>
                </div>
                <div className="scelta">
                  {aperte && (
                    <button
                      type="button" className="bottone bianco piccolo" aria-label={`Riprova con ${nome}`}
                      onClick={() => sistema(() => invii.riprova(id))}
                    >
                      Riprova
                    </button>
                  )}
                  <button
                    type="button" className="bottone testo" aria-label={`Togli ${nome} dall’elenco`}
                    onClick={() => sistema(() => invii.togli(id))}
                  >
                    Togli
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {aperte && nonRiuscite.length > 1 && (
            <button
              type="button" className="bottone"
              onClick={() => sistema(() => nonRiuscite.forEach(({ id }) => invii.riprova(id)))}
            >
              Riprova tutte
            </button>
          )}
        </section>
      )}
    </div>
  )
}
