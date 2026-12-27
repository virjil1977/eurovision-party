import { useCallback, useEffect, useRef } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { SPAZIO, spazioInEsaurimento, type Avanzamento } from '../lib/copia'
import { Galleria } from '../ui/Galleria'
import { useLettura } from '../ui/useLettura'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useCopia } from './useCopia'
import { useDati } from './useDati'

const leggiFoto = (api: Api, edizione: string) => api.foto(edizione)

/** Nei giorni dopo la festa: la copia da conservare e le foto. */
export function Dopo(schermata: Schermata) {
  const { api, edizione, ricarica } = schermata
  const { ricontrolla } = useContesto()
  // Due letture separate: se una non riesce, la copia e il resto si usano lo stesso.
  const { rileggi: rileggiSpazio, ...spazio } = useLettura(useCallback(() => api.spazioUsato(), [api]))
  const conSpazio = useCallback(async () => void (await Promise.all([ricarica(), rileggiSpazio()])), [ricarica, rileggiSpazio])
  const { rileggi, ...foto } = useDati({ ...schermata, ricarica: conSpazio }, leggiFoto)
  useEffect(() => {
    if (spazio.errore === 'non_autorizzato') void ricontrolla()
  }, [spazio.errore, ricontrolla])
  return (
    <main className="colonna">
      <h1>Dopo</h1>
      <div className="schede">
        <Copia api={api} edizione={edizione} />
        <Caricamento api={api} edizione={edizione} spazio={spazio} rileggiSpazio={rileggiSpazio} rileggi={rileggi} />
      </div>
      <p>
        Il risultato della finale era sbagliato? Correggilo in <a href="#/regia/risultato">Risultato</a>: classifica e
        punteggi si ricalcolano. Poi scarica di nuovo la copia.
        {edizione.prova && <> Per eliminare questa prova vai in <a href="#/regia/prepara">Prepara</a>.</>}
      </p>
      <section className="foto-anno">
        <h2>Le foto</h2>
        {foto.errore && <NonLetto cosa="le foto" errore={foto.errore} riprova={rileggi} />}
        {foto.dati && (
          <Galleria api={api} io={null} foto={foto.dati} vuota="Di questa serata non ci sono foto." rileggi={rileggi} />
        )}
        {!foto.dati && !foto.errore && <p role="status">Un momento…</p>}
      </section>
    </main>
  )
}

/** Dice quale parte della pagina non è arrivata, o non è aggiornata, e la fa rileggere. */
function NonLetto({ cosa, errore, riprova }: { cosa: string; errore: string; riprova: () => Promise<void> }) {
  return (
    <div className="rifiuto">
      <p className="errore" role="alert">Non riesco a leggere {cosa}. {spiega(errore)}.</p>
      <button type="button" className="bottone testo" onClick={() => void riprova()}>Riprova</button>
    </div>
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
  spazio: { dati: number | null; errore: string | null }
  rileggiSpazio: () => Promise<void>
  rileggi: () => Promise<void>
}

function Caricamento({ api, edizione: { id, foto_aperte: aperte }, spazio, rileggiSpazio, rileggi }: ProprietaCaricamento) {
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
      {spazio.dati !== null && spazioInEsaurimento(spazio.dati) && (
        <p className="errore" role="alert">
          Lo spazio sta finendo: una volta pieno, non si carica più nessuna foto. Scarica la copia di ogni serata, poi
          elimina le foto che non servono.
        </p>
      )}
      {spazio.errore && <NonLetto cosa="lo spazio occupato" errore={spazio.errore} riprova={rileggiSpazio} />}
      {spazio.dati !== null ? (
        <p className="nota">Spazio occupato: {misura(spazio.dati)} su 1 GB ({Math.floor((spazio.dati / SPAZIO) * 100)}%).</p>
      ) : !spazio.errore && <p className="nota">Spazio occupato: un momento…</p>}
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
