import type { Api, StatoOspite } from '../api/tipi'
import { Attesa } from '../ui/Attesa'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import { Ospite, votoCompleto } from './Ospite'
import type { Schermata } from './sezioni'
import { CANZONI_MINIME, spiega } from './testi'
import { useDati } from './useDati'

async function leggi(api: Api, edizione: string) {
  const [ospiti, canzoni] = await Promise.all([api.statoSerata(edizione), api.canzoni(edizione)])
  return { ospiti, canzoni: canzoni.length }
}

// La diretta non segue i voti: i conteggi si rileggono a intervalli.
const OGNI = 10_000

/** Durante la festa: la votazione e gli ospiti. Dei voti solo i conteggi, mai le scelte. */
export function Serata(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi, OGNI)
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
  const { ospiti, canzoni } = dati
  return (
    <main className="colonna">
      <h1>Serata</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <div className="schede">
        {/* Aperta e chiusa hanno domande opposte: se cambia, si riparte da capo. */}
        <Votazione
          key={String(edizione.top5_aperta)} {...schermata} ospiti={ospiti} canzoni={canzoni} rileggi={rileggi}
        />
        <section className="scheda" aria-label="Ospiti">
          <h2>Ospiti</h2>
          <p>{ospiti.length ? conteggio(ospiti) : 'Non è ancora entrato nessuno.'}</p>
          {ospiti.length > 0 && (
            <ul className="ospiti">
              {ospiti.map((o) => <Ospite key={o.persona} api={api} edizione={edizione} ospite={o} rileggi={rileggi} />)}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}

function conteggio(ospiti: StatoOspite[]): string {
  const completi = ospiti.filter(votoCompleto).length
  return `${ospiti.length === 1 ? '1 ospite' : `${ospiti.length} ospiti`}, ${completi || 'nessuno'} con il voto completo.`
}

type ProprietaVotazione = Schermata & { ospiti: StatoOspite[]; canzoni: number; rileggi: () => Promise<void> }

function Votazione({ api, edizione, ospiti, canzoni, rileggi }: ProprietaVotazione) {
  const { id, stato, top5_aperta: aperta } = edizione
  const { segna } = useContesto()
  const imposta = (apre: boolean) => ({
    azione: () => api.impostaVotazione(id, 'top5', apre),
    inDubbio: () => segna({
      riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.top5_aperta === apre),
      esito: `Fatto: la votazione è ${apre ? 'aperta' : 'chiusa'}.`,
    }),
    rileggi,
  })
  const manca =
    stato === 'preparazione' ? 'Prima metti la serata in corso'
    : canzoni < CANZONI_MINIME ? `Prima servono almeno ${CANZONI_MINIME} canzoni`
    : null
  return (
    <section className="scheda" aria-label="Votazione della top 5">
      <h2>Votazione della top 5</h2>
      {stato === 'conclusa' ? <p>La serata è conclusa: non si vota più.</p> : aperta ? (
        <>
          <p>È aperta. Chiudila prima che in TV inizino i punteggi della finale.</p>
          {manca && <p className="errore">Ora però nessuno può votare. {manca}, in <a href="#/regia/prepara">Prepara</a>.</p>}
          <Conferma
            testo="Chiudi la votazione" si="Sì, chiudi" aspetto="bottone largo"
            chiede={`Vuoi chiudere la votazione per tutti? ${chiRestaFuori(ospiti)}`}
            {...imposta(false)}
          />
        </>
      ) : (
        <>
          <p>È chiusa.</p>
          {manca && <p className="nota">{manca}, in <a href="#/regia/prepara">Prepara</a>.</p>}
          <Conferma
            testo="Apri la votazione" si="Sì, apri" aspetto="bottone largo" disabled={manca !== null}
            chiede="Vuoi aprire la votazione? Da subito tutti gli ospiti possono scegliere i loro primi 5."
            {...imposta(true)}
          />
        </>
      )}
      <p className="nota">Un voto completo vale anche se l'ospite non lo ha chiuso. Uno incompleto non vale.</p>
    </section>
  )
}

function chiRestaFuori(ospiti: StatoOspite[]): string {
  const incompleti = ospiti.filter((o) => !votoCompleto(o)).map((o) => `${o.nome} ${o.cognome}`)
  if (!ospiti.length) return 'Non è ancora entrato nessuno.'
  if (!incompleti.length) return 'Tutti hanno un voto completo.'
  if (incompleti.length === 1) return `${incompleti[0]} non ha un voto completo: resterebbe fuori dalla top 5.`
  return `Non hanno un voto completo e resterebbero fuori dalla top 5: ${incompleti.join(', ')}.`
}
