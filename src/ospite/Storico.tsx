import { useCallback, useId, useState } from 'react'
import type { Api, Canzone, MiaEdizione, Risultato, Voto } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { PUNTI } from '../lib/punti'
import { Attesa } from '../ui/Attesa'
import { useLettura } from '../ui/useLettura'
import { AvvisoVoto } from './AvvisoVoto'
import { Galleria } from '../ui/Galleria'
import { Posizione } from './Posizione'
import type { Schermata } from './sezioni'
import { quanteScelte } from './statoTop5'
import { inStorico, useSerata } from './useSerata'

const leggi = async (_api: Api, _edizione: MiaEdizione, mie: MiaEdizione[]) => mie.filter(inStorico)

export function Storico(schermata: Schermata) {
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi)
  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { resto: anni, archivio } = serata
  return (
    <main className="colonna">
      <h1>Lo storico</h1>
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      <AvvisoVoto voto={voto} archivio={archivio} />
      {anni.length ? anni.map((e, i) => <Anno key={e.id} api={schermata.api} edizione={e} recente={i === 0} />)
        : <p>Lo storico si riempie dopo la prima serata.</p>}
    </main>
  )
}

/** Un anno si legge quando si apre; il più recente è già aperto. */
function Anno({ api, edizione, recente }: { api: Api; edizione: MiaEdizione; recente: boolean }) {
  const [aperto, setAperto] = useState(recente)
  const id = useId()
  return (
    <section className="anno">
      <h2>
        <button type="button" className="apri" aria-expanded={aperto} aria-controls={id} onClick={() => setAperto(!aperto)}>
          {edizione.anno}
        </button>
      </h2>
      <div id={id}>{aperto && <Dettaglio api={api} edizione={edizione.id} conTop5={!edizione.top5_esclusa} />}</div>
    </section>
  )
}

/** `conTop5`: quell'anno si è giocato con i pronostici dell'Eurovision. */
function Dettaglio({ api, edizione, conTop5 }: { api: Api; edizione: string; conTop5: boolean }) {
  const { dati, errore, rileggi } = useLettura(useCallback(async () => {
    const [io, risultati, ufficiale, canzoni, voto, foto] = await Promise.all([
      api.mioProfilo(), api.risultati(edizione), api.risultatoUfficiale(edizione), api.canzoni(edizione),
      api.mioVoto(edizione), api.foto(edizione),
    ])
    return { io: io?.id ?? '', classifica: inClassifica(risultati), serata: dellaSerata(risultati), ufficiale, canzoni, voto, foto }
  }, [api, edizione]))

  if (!dati) {
    if (!errore) return <p role="status">Un momento…</p>
    return (
      <div className="rifiuto">
        <p className="errore" role="alert">{messaggio(errore)}.</p>
        <button type="button" className="bottone testo" onClick={() => void rileggi()}>Riprova</button>
      </div>
    )
  }
  const { io, classifica, serata, ufficiale, canzoni, voto, foto } = dati
  return (
    <div className="dettaglio">
      {conTop5 && (
        <section className="scheda">
          <h3>Podio Eurovision</h3>
          <ol className="graduatoria" aria-label="Podio Eurovision">
            {classifica.map((r) => (
              <li key={r.persona} className={r.persona === io ? 'mia' : undefined}>
                <Posizione api={api} persona={r} posto={r.posto_top5} mia={r.persona === io}>
                  {`${r.punti_top5} punti`}
                </Posizione>
              </li>
            ))}
          </ol>
        </section>
      )}
      {serata.length > 0 && (
        <section className="scheda">
          <h3>Podio della serata</h3>
          <ol className="graduatoria" aria-label="Podio della serata">
            {serata.map((r) => (
              <li key={r.persona} className={r.persona === io ? 'mia' : undefined}>
                <Posizione
                  api={api} persona={r} posto={r.posto} mia={r.persona === io}
                  sotto={`${r.punti_top5 === null ? '' : `${r.punti_top5} Eurovision + `}${r.punti_gioco2} ${r.punti_gioco2 === 1 ? 'piatto' : 'piatti'}`}
                >
                  {`${r.totale} ${r.totale === 1 ? 'punto' : 'punti'}`}
                </Posizione>
              </li>
            ))}
          </ol>
        </section>
      )}
      {ufficiale && (
        <Ufficiale
          ufficiale={ufficiale} canzoni={canzoni} voto={conTop5 ? voto : null} mio={classifica.find((r) => r.persona === io) ?? null}
        />
      )}
      <section className="foto-anno">
        <h3>Le foto</h3>
        <Galleria api={api} io={io} foto={foto} vuota="Di questa serata non ci sono foto." rileggi={rileggi} />
      </section>
    </div>
  )
}

type Classificato = Risultato & { posto_top5: number }

const inClassifica = (risultati: Risultato[]) =>
  risultati.filter((r): r is Classificato => r.posto_top5 !== null).sort(
    (a, b) => a.posto_top5 - b.posto_top5 || a.nome.localeCompare(b.nome, 'it'),
  )

/** Vuota negli anni senza il Gioco della serata; chi era da casa non ha un posto. */
const dellaSerata = (risultati: Risultato[]) =>
  risultati.filter((r): r is Risultato & { posto: number } => r.posto !== null).sort(
    (a, b) => a.posto - b.posto || a.nome.localeCompare(b.nome, 'it'),
  )

interface ProprietaUfficiale {
  ufficiale: string[]
  canzoni: Canzone[]
  /** Null se quell'anno non si giocava con i pronostici: il risultato si legge e basta. */
  voto: Voto | null
  /** Null se non si è in classifica: allora i pronostici giusti non hanno dato punti. */
  mio: Classificato | null
}

function Ufficiale({ ufficiale, canzoni, voto, mio }: ProprietaUfficiale) {
  const di = (id: string | null | undefined) => canzoni.find((c) => c.id === id)
  const giusti = ufficiale.filter((id, i) => voto?.[i] === id).length
  return (
    <section className="scheda">
      <h3>Il risultato ufficiale</h3>
      {voto && (
        <p>
          {mio ? `Hai indovinato ${giusti} ${giusti === 1 ? 'posto' : 'posti'} su 7: ${mio.punti_top5} punti, ${mio.posto_top5}° posto.`
            : quanteScelte(voto) ? 'Il tuo voto non era completo: non è entrato in classifica.'
            : 'Quell’anno non avevi votato.'}
        </p>
      )}
      <ol className="elenco" aria-label="Il risultato ufficiale">
        {ufficiale.map((id, i) => {
          const canzone = di(id)
          const scelta = di(voto?.[i])
          return (
            <li key={id}>
              <span className="numero">{i + 1}</span>
              <div>
                <strong>{canzone?.paese}</strong>
                <span>{canzone?.artista}, {canzone?.titolo}</span>
                {voto?.[i] === id ? <span className="giusto">Indovinato{mio ? `: ${PUNTI[i]} punti` : ', ma senza punti'}</span>
                  : scelta && <span>Avevi scelto: {scelta.paese}</span>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
