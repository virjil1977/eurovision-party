import { useState } from 'react'
import type { Api, Canzone, MiaEdizione, Voto } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { AvvisoVoto, SceltaRifiutata } from './AvvisoVoto'
import { useNote } from './note'
import { SceltaTop5 } from './SceltaTop5'
import type { Schermata } from './sezioni'
import { appenaChiusa, faseTop5, invitoAlloShow, quanteScelte, statoTop5, vistaDi } from './statoTop5'
import { useSerata } from './useSerata'

async function leggi(api: Api, edizione: MiaEdizione) {
  const [canzoni, vista] = await Promise.all([api.canzoni(edizione.id), vistaDi(api, edizione)])
  return { canzoni, vista }
}

export function Vota(schermata: Schermata) {
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi)
  const note = useNote(schermata.note, serata?.edizione, serata?.resto.canzoni)
  // Quando il database ha confermato la chiusura: vale più di una lettura partita prima, ma non di una partita dopo,
  // perché la regia può riaprire il voto.
  const [chiusaAlle, setChiusaAlle] = useState(-Infinity)
  const [eraAperta, setEraAperta] = useState(false)

  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { edizione, resto: { canzoni, vista }, dal, salvato, archivio } = serata
  const letta = faseTop5(edizione, vista)
  const fase = letta === 'aperta' && dal < chiusaAlle ? 'chiusa_da_me' : letta
  if (fase === 'aperta' && !eraAperta) setEraAperta(true)
  const scelti = quanteScelte(salvato)

  return (
    <main className="colonna stretta">
      <h1>La tua top 7</h1>
      {fase === 'aperta' ? (
        <>
          <SceltaRifiutata voto={voto} archivio={archivio} />
          <p>
            Chi arriverà nei primi 7 posti della finale? Prendi i punti solo se indovini il posto esatto. Puoi cambiare
            idea finché non chiudi la votazione.
          </p>
          {canzoni.length ? (
            <SceltaTop5
              canzoni={canzoni} note={note} voto={voto} archivio={archivio} errore={errore}
              chiudi={() => schermata.api.chiudiVoto(edizione.id, 'top5')}
              chiusa={() => {
                setChiusaAlle(performance.now())
                void rileggi()
              }}
              rileggi={() => void rileggi()}
            />
          ) : (
            <p>Le canzoni non ci sono ancora. Appena la regia le inserisce, scegli qui i tuoi primi 7.</p>
          )}
        </>
      ) : (
        <>
          {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
          <AvvisoVoto voto={voto} archivio={archivio} />
          {fase === 'rivelazione' ? (
            <section className="scheda" role={eraAperta ? 'alert' : undefined}>
              <h2>{edizione.partecipazione?.presente ? 'Guarda la TV!' : 'Lo show è iniziato!'}</h2>
              <p>{statoTop5(fase, edizione.anno, scelti)}</p>
              {invitoAlloShow(fase, edizione) && <a className="bottone" href="#/show">{invitoAlloShow(fase, edizione)}</a>}
            </section>
          ) : (
            // Chi stava scegliendo va avvisato: la schermata gli è cambiata sotto gli occhi.
            <p role={eraAperta ? 'alert' : undefined}>
              {fase === 'chiusa' && eraAperta ? appenaChiusa(scelti) : statoTop5(fase, edizione.anno, scelti)}
            </p>
          )}
          {scelti > 0 && fase !== 'rivelazione' && fase !== 'esclusa' && <Pronostici voto={salvato} canzoni={canzoni} />}
        </>
      )}
    </main>
  )
}

function Pronostici({ voto, canzoni }: { voto: Voto; canzoni: Canzone[] }) {
  return (
    <ol className="scheda posti" aria-label="Il tuo voto">
      {voto.map((id, i) => {
        const canzone = canzoni.find((c) => c.id === id)
        return (
          <li key={i} className="posto">
            <span className="numero">{i + 1}</span>
            <strong>{canzone ? canzone.paese : 'Nessuna scelta'}</strong>
            {canzone && <span>{canzone.artista}, {canzone.titolo}</span>}
          </li>
        )
      })}
    </ol>
  )
}
