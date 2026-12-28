import type { Api, StatoOspite, VistaShow } from '../api/tipi'
import { Attesa } from '../ui/Attesa'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import { chiRestaFuori, Ospite, votoCompleto } from './Ospite'
import type { Schermata } from './sezioni'
import { CANZONI_MINIME, spiega } from './testi'
import { useDati } from './useDati'

const leggi = (senzaPiatti: boolean) => async (api: Api, edizione: string) => {
  const [ospiti, canzoni, vista, piatti] = await Promise.all([
    api.statoSerata(edizione), api.canzoni(edizione), api.showVista(edizione), senzaPiatti ? [] : api.piatti(edizione),
  ])
  // Anche a punti già svelati: da lì in poi il voto non si riapre.
  return { ospiti, canzoni: canzoni.length, piatti: piatti.length, showIniziato: iniziato(vista), fase: vista.fase }
}

const [leggiCon, leggiSenza] = [leggi(false), leggi(true)]

const iniziato = ({ fase, top5Finito }: VistaShow) => fase === 'top5' || top5Finito

// La diretta non segue i voti: i conteggi si rileggono a intervalli.
const OGNI = 10_000

/** Durante la festa: la votazione e gli ospiti. Dei voti solo i conteggi, mai le scelte. */
export function Serata(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, edizione.piatti_esclusa ? leggiSenza : leggiCon, OGNI)
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
  const { ospiti, canzoni, piatti, showIniziato, fase } = dati
  return (
    <main className="colonna">
      <h1>Votazione</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <div className="schede">
        {/* Aperta e chiusa hanno domande opposte: se cambia, si riparte da capo. */}
        <Votazione
          key={String(edizione.top5_aperta)} {...schermata} ospiti={ospiti} canzoni={canzoni} showIniziato={showIniziato} fase={fase}
          rileggi={rileggi}
        />
        <section className="scheda" aria-label="Ospiti">
          <h2>Ospiti</h2>
          <p>{ospiti.length ? conteggio(ospiti) : 'Non è ancora entrato nessuno.'}</p>
          {ospiti.length > 0 && (
            <ul className="ospiti">
              {ospiti.map((o) => (
                <Ospite
                  key={o.persona} api={api} edizione={edizione} ospite={o} piatti={piatti} showIniziato={showIniziato} rileggi={rileggi}
                />
              ))}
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

type ProprietaVotazione = Schermata & {
  ospiti: StatoOspite[]
  canzoni: number
  showIniziato: boolean
  fase: VistaShow['fase']
  rileggi: () => Promise<void>
}

/**
 * Un passo indietro alla volta fino a prima della top 7: a show avviato il database non riapre la votazione. Non oltre:
 * i piatti giocati prima restano.
 */
async function annullaLoShow(api: Api, edizione: string) {
  let vista = await api.showVista(edizione)
  while (iniziato(vista) && vista.azioni.includes('indietro')) {
    vista = await api.showAzione(edizione, vista.versione, 'indietro')
  }
}

/** Che cos'altro torna indietro. A classifiche unite la vista non dice quale gioco è venuto prima. */
const ANCHE: Partial<Record<VistaShow['fase'], string>> = {
  piatti: " Anche il gioco dei piatti, che è venuto dopo, torna all'inizio: le risposte restano.",
  finale: " Si annulla anche l'unione delle classifiche. Se il gioco dei piatti è venuto dopo lo show, torna all'inizio anche lui: le risposte restano.",
}

function Votazione({ api, edizione, ospiti, canzoni, showIniziato, fase, rileggi }: ProprietaVotazione) {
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
    <section className="scheda" aria-label="Votazione della top 7">
      <h2>Votazione della top 7</h2>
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
      ) : showIniziato ? (
        <>
          <p>È chiusa, perché lo show è iniziato.</p>
          <Conferma
            key="show" testo="Annulla lo show e riapri la votazione" si="Sì, annulla e riapri" aspetto="bottone contorno largo"
            chiede={`Vuoi annullare lo show e riaprire la votazione? I punti mostrati in TV spariscono e lo show riparte dall'inizio. I voti restano: per farne cambiare uno già chiuso, premi poi «Gestisci» accanto all'ospite.${ANCHE[fase] ?? ''}`}
            {...imposta(true)}
            azione={async () => {
              await annullaLoShow(api, id)
              await api.impostaVotazione(id, 'top5', true)
            }}
          />
        </>
      ) : (
        <>
          <p>È chiusa.</p>
          {manca && <p className="nota">{manca}, in <a href="#/regia/prepara">Prepara</a>.</p>}
          <Conferma
            testo="Apri la votazione" si="Sì, apri" aspetto="bottone largo" disabled={manca !== null}
            chiede="Vuoi aprire la votazione? Da subito tutti gli ospiti possono scegliere i loro primi 7."
            {...imposta(true)}
          />
        </>
      )}
      <p className="nota">Un voto completo vale anche se l'ospite non lo ha chiuso. Uno incompleto non vale.</p>
    </section>
  )
}
