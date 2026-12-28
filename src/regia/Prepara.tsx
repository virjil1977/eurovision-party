import type { Api, MiaEdizione } from '../api/tipi'
import { Attesa } from '../ui/Attesa'
import { riapriTutto } from './annulla'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import { ElencoCanzoni } from './ElencoCanzoni'
import { Inviti } from './Inviti'
import { NuovaEdizione } from './NuovaEdizione'
import type { Schermata } from './sezioni'
import { CANZONI_MINIME, nomeEdizione, spiega } from './testi'
import { useAzione } from './useAzione'
import { useDati } from './useDati'

async function leggi(api: Api, edizione: string) {
  const [canzoni, segreti, vista] = await Promise.all([api.canzoni(edizione), api.segreti(edizione), api.showVista(edizione)])
  return { canzoni, segreti, showPartito: vista.fase !== 'fermo' }
}

/** Prima della festa: la serata, le canzoni, gli inviti. */
export function Prepara(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi)
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
  return (
    <main className="colonna">
      <h1>Prepara</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <div className="schede">
        <div>
          <Stato key={edizione.stato} {...schermata} siVota={dati.canzoni.length >= CANZONI_MINIME} showPartito={dati.showPartito} rileggi={rileggi} />
          <Inviti api={api} edizione={edizione} segreti={dati.segreti} rileggi={rileggi} />
        </div>
        <div>
          <ElencoCanzoni api={api} edizione={edizione} canzoni={dati.canzoni} rileggi={rileggi} />
          <NuovaEdizione {...schermata} />
        </div>
      </div>
    </main>
  )
}

const DICE = {
  preparazione: 'È in preparazione: nessuno può ancora entrare né votare. Mettila in corso quando vuoi far entrare gli ospiti.',
  in_corso: 'È in corso: con il QR o con il link si entra.',
  conclusa: 'È conclusa e salvata: con il codice rientra solo chi aveva già partecipato.',
}

type ProprietaStato = Schermata & {
  /** Le canzoni bastano per votare. */
  siVota: boolean
  showPartito: boolean
  rileggi: () => Promise<void>
}

function Stato({ api, edizione, siVota, showPartito, ricarica, rileggi }: ProprietaStato) {
  const { occupato, errore, fai } = useAzione(rileggi)
  const { id, stato, prova } = edizione
  // Rimessa in preparazione si riparte da capo: le votazioni chiuse si riaprono da sole, ognuna per conto suo.
  const riapreTop5 = siVota && !edizione.top5_esclusa && (showPartito || !edizione.top5_aperta)
  const riapreGioco = !edizione.piatti_esclusa && (showPartito || !edizione.piatti_aperta)
  const siRiapre = [riapreTop5 && 'la votazione Eurovision', riapreGioco && `${riapreTop5 ? 'quella' : 'la votazione'} di «${edizione.nome_gioco2}»`].filter(Boolean)
  const nome = nomeEdizione(edizione)
  const { segna } = useContesto()
  const segnaStato = (nuovo: MiaEdizione['stato'], esito: string) => () =>
    segna({ riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.stato === nuovo), esito })
  return (
    <section className="scheda" aria-label="La serata">
      <h2>{prova ? nome : `Serata ${nome}`}</h2>
      <p>{DICE[stato]}</p>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
      {stato === 'preparazione' && (
        <button
          type="button" className="bottone" disabled={occupato}
          onClick={() => void fai(() => api.impostaStato(id, 'in_corso'), segnaStato('in_corso', 'Fatto: la serata è in corso.'))}
        >
          {occupato ? 'Un momento…' : 'Metti in corso'}
        </button>
      )}
      {stato === 'in_corso' && (
        <Conferma
          testo="Rimetti in preparazione" si="Sì, rimetti"
          chiede={
            'Vuoi rimetterla in preparazione? Finché resta così nessuno può entrare né votare. I voti già dati restano.' +
            (showPartito ? " Lo show riparte dall'inizio." : '') +
            (siRiapre.length ? ` Si riapre da sola ${siRiapre.join(' e ')}: si potrà votare appena rimetti la serata in corso.` : '')
          }
          azione={async () => {
            if (showPartito || siRiapre.length) await riapriTutto(api, edizione, siVota)
            await api.impostaStato(id, 'preparazione')
          }}
          rileggi={rileggi}
          inDubbio={segnaStato('preparazione', 'Fatto: la serata è in preparazione.')}
        />
      )}
      {prova && (
        <Conferma
          testo="Elimina la prova" si="Sì, elimina"
          chiede={
            `Vuoi eliminare la ${nome.toLowerCase()} con i suoi voti e le sue foto? Spariscono anche i nomi e i PIN ` +
            'di chi ha fatto solo questa prova. Non si torna indietro.'
          }
          azione={() => api.eliminaProva(id)} rileggi={ricarica}
          inDubbio={() => segna({
            riuscita: (edizioni) => !edizioni.some((e) => e.id === id), esito: `Fatto: la ${nome.toLowerCase()} è eliminata.`,
          })}
        />
      )}
    </section>
  )
}
