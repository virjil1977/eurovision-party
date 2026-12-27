import { useEffect, useRef } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { SPAZIO, spazioInEsaurimento, type Avanzamento } from '../lib/copia'
import { Attesa } from '../ui/Attesa'
import { Galleria } from '../ui/Galleria'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useCopia } from './useCopia'
import { useDati } from './useDati'

async function leggi(api: Api, edizione: string) {
  const [foto, spazio] = await Promise.all([api.foto(edizione), api.spazioUsato()])
  return { foto, spazio }
}

/** Nei giorni dopo la festa: la copia da conservare e le foto. */
export function Dopo(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi)
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
  return (
    <main className="colonna">
      <h1>Dopo</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <div className="schede">
        <Copia api={api} edizione={edizione} />
        <Caricamento api={api} edizione={edizione} spazio={dati.spazio} rileggi={rileggi} />
      </div>
      <p>
        Il risultato della finale era sbagliato? Correggilo in <a href="#/regia/risultato">Risultato</a>: classifica e
        punteggi si ricalcolano. Poi scarica di nuovo la copia.
        {edizione.prova && <> Per eliminare questa prova vai in <a href="#/regia/prepara">Prepara</a>.</>}
      </p>
      <section className="foto-anno">
        <h2>Le foto</h2>
        <Galleria api={api} io={null} foto={dati.foto} vuota="Di questa serata non ci sono foto." rileggi={rileggi} />
      </section>
    </main>
  )
}

function Copia({ api, edizione }: { api: Api; edizione: MiaEdizione }) {
  const { stato, prepara, interrompi } = useCopia(api, edizione)
  const lavora = stato.passo === 'lavora'
  const bottone = useRef<HTMLButtonElement>(null)
  const prima = useRef(lavora)
  // Il pulsante premuto sparisce: chi usa la tastiera riparte da quello che ne prende il posto.
  useEffect(() => {
    if (prima.current !== lavora && document.activeElement === document.body) bottone.current?.focus({ preventScroll: true })
    prima.current = lavora
  }, [lavora])

  return (
    <section className="scheda caricamento" aria-label="Copia della serata">
      <h2>Copia della serata</h2>
      <p>
        Un file zip con la classifica, i voti e le foto, senza PIN né codici. Scaricalo dal computer e conservalo in un
        posto sicuro.
      </p>
      {edizione.stato !== 'conclusa' ? (
        <p className="nota">Si scarica dopo «Salva nello storico», in <a href="#/regia/show">Show</a>.</p>
      ) : (
        <>
          <p role="status">
            {lavora ? 'Preparo la copia. Resta su questa pagina: se la lasci, si ferma.'
              : stato.passo === 'pronta' ? `Copia pronta, ${conFoto(stato.avanzamento)}.` : ''}
          </p>
          {lavora ? (
            <>
              {stato.avanzamento && stato.avanzamento.fatte < stato.avanzamento.totale && (
                <p>Foto {stato.avanzamento.fatte + 1} di {stato.avanzamento.totale}</p>
              )}
              <progress aria-label="Foto scaricate" value={stato.avanzamento?.fatte} max={stato.avanzamento?.totale || 1} />
              <button ref={bottone} type="button" className="bottone contorno" onClick={interrompi}>Interrompi</button>
            </>
          ) : (
            <>
              {stato.passo === 'ferma' && stato.errore && <p className="errore" role="alert">{spiega(stato.errore)}.</p>}
              {stato.passo === 'pronta' && stato.avanzamento.mancanti > 0 && (
                <p className="errore" role="alert">
                  {stato.avanzamento.mancanti === 1 ? '1 foto non è arrivata: nella copia, mancanti.txt dice quale.'
                    : `${stato.avanzamento.mancanti} foto non sono arrivate: nella copia, mancanti.txt dice quali.`}
                  {' '}Controlla la rete e scarica di nuovo la copia.
                </p>
              )}
              {stato.passo === 'pronta' && <p className="nota"><a href={stato.indirizzo} download={stato.nome}>Salva di nuovo il file</a></p>}
              <button ref={bottone} type="button" className="bottone largo" onClick={prepara}>Scarica la copia della serata</button>
            </>
          )}
        </>
      )}
    </section>
  )
}

function conFoto({ totale, mancanti }: Avanzamento): string {
  if (!totale) return 'senza foto'
  const arrivate = totale - mancanti
  return mancanti ? `con ${arrivate} foto su ${totale}` : `con ${arrivate} foto`
}

interface ProprietaCaricamento {
  api: Api
  edizione: MiaEdizione
  spazio: number
  rileggi: () => Promise<void>
}

function Caricamento({ api, edizione: { id, foto_aperte: aperte }, spazio, rileggi }: ProprietaCaricamento) {
  const { segna } = useContesto()
  const imposta = (chiuse: boolean) => ({
    azione: () => api.chiudiFoto(id, chiuse),
    inDubbio: () => segna({
      riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.foto_aperte === !chiuse),
      esito: `Fatto: il caricamento è ${chiuse ? 'chiuso' : 'aperto'}.`,
    }),
    rileggi,
  })
  return (
    <section className="scheda" aria-label="Caricamento delle foto">
      <h2>Caricamento delle foto</h2>
      <p>{aperte ? 'È aperto: chi ha partecipato può ancora aggiungere foto.' : 'È chiuso: le foto si guardano ma non se ne aggiungono.'}</p>
      {spazioInEsaurimento(spazio) && (
        <p className="errore" role="alert">
          Lo spazio sta finendo: una volta pieno, non si carica più nessuna foto. Scarica la copia di ogni serata, poi
          elimina le foto che non servono.
        </p>
      )}
      <p className="nota">Spazio occupato: {misura(spazio)} su 1 GB ({Math.floor((spazio / SPAZIO) * 100)}%).</p>
      {/* Aperto e chiuso hanno domande opposte: se cambia, si riparte da capo. */}
      {aperte ? (
        <Conferma
          key="chiudi" testo="Chiudi caricamento foto" si="Sì, chiudi"
          chiede="Vuoi chiudere il caricamento? Da subito nessuno potrà più aggiungere foto. Quelle già caricate restano."
          {...imposta(true)}
        />
      ) : (
        <Conferma
          key="riapri" testo="Riapri caricamento foto" si="Sì, riapri"
          chiede="Vuoi riaprire il caricamento? Chi ha partecipato potrà di nuovo aggiungere foto."
          {...imposta(false)}
        />
      )}
    </section>
  )
}

const misura = (byte: number) => {
  const mega = byte / 1e6
  return `${mega.toLocaleString('it-IT', { maximumFractionDigits: mega < 10 ? 1 : 0, useGrouping: false })} MB`
}
