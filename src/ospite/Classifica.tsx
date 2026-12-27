import { useId, useState } from 'react'
import type { Api, RigaGenerale, Risultato } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import { ESEMPI, PARTENZA, SPOSTAMENTO } from '../lib/punteggio'
import { Attesa } from '../ui/Attesa'
import { Punteggio } from '../ui/Variazione'
import { AvvisoVoto } from './AvvisoVoto'
import { Posizione } from './Posizione'
import type { Schermata } from './sezioni'
import { inStorico, useSerata, useTenuto } from './useSerata'

type Riga = RigaGenerale & { foto: string | null }

/**
 * La classifica dà a tutti solo nome e punteggio: le foto si prendono dalle serate concluse fatte insieme. Ogni serata si
 * legge una volta sola per visita alla pagina; se una non arriva restano i simboli, e si riprova alla prossima lettura.
 */
function creaLettura() {
  const serate = new Map<string, Risultato[]>()
  return async (api: Api): Promise<{ io: string; righe: Riga[] } | null> => {
    const [io, generale, mie] = await Promise.all([api.mioProfilo(), api.classificaGenerale(), api.mieEdizioni()])
    if (!io) return null
    await Promise.all(mie.filter((e) => inStorico(e) && !serate.has(e.id)).map(async ({ id }) => {
      try {
        serate.set(id, await api.risultati(id))
      } catch (e) {
        codiceDi(e)
      }
    }))
    const foto = new Map([...serate.values()].flat().map((r) => [r.persona, r.foto]))
    foto.set(io.id, io.foto)
    return { io: io.id, righe: generale.map((riga) => ({ ...riga, foto: foto.get(riga.persona) ?? null })) }
  }
}

export function Classifica(schermata: Schermata) {
  const [leggi] = useState(creaLettura)
  const { serata, voto, errore, rileggi } = useSerata(schermata, useTenuto(leggi).leggi)
  if (!serata) return <Attesa errore={errore} riprova={() => void rileggi()} />
  const { resto: { io, righe }, archivio } = serata

  return (
    <main className="colonna stretta">
      <h1>Classifica complessiva</h1>
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      <AvvisoVoto voto={voto} archivio={archivio} />
      {righe.length ? (
        <>
          <ol className="scheda graduatoria" aria-label="Classifica complessiva">
            {righe.map((riga) => (
              <li key={riga.persona} className={riga.persona === io ? 'mia' : undefined}>
                {riga.persona === io ? <Mia api={schermata.api} riga={riga} /> : <Una api={schermata.api} riga={riga} />}
              </li>
            ))}
          </ol>
          {!righe.some((r) => r.persona === io) && (
            <p className="nota">Tu non ci sei ancora: si entra con la prima serata in cui il voto della top 7 è completo.</p>
          )}
        </>
      ) : <p>Si parte tutti da {PARTENZA}: la classifica arriva dopo la prima serata.</p>}
      <Regola />
    </main>
  )
}

function Una({ api, riga, mia = false }: { api: Api; riga: Riga; mia?: boolean }) {
  return (
    <Posizione api={api} persona={riga} posto={riga.posto} mia={mia}>
      <strong><Punteggio punteggio={riga.punteggio} variazione={riga.variazione} /></strong>
    </Posizione>
  )
}

/** Al tocco si apre sui propri anni. */
function Mia({ api, riga }: { api: Api; riga: Riga }) {
  const [aperta, setAperta] = useState(false)
  const id = useId()
  return (
    <>
      <button type="button" className="apri" aria-expanded={aperta} aria-controls={id} onClick={() => setAperta(!aperta)}>
        <Una api={api} riga={riga} mia />
      </button>
      <div id={id}>
        {aperta && (
          <ul className="anni" aria-label="I tuoi anni">
            {riga.anni.map((a) => <li key={a.anno}>{a.anno}: {a.posto_top5}° posto, punteggio {a.punteggio}</li>)}
          </ul>
        )}
      </div>
    </>
  )
}

function Regola() {
  const id = useId()
  return (
    <section className="scheda regola" aria-labelledby={id}>
      <h2 id={id}>Come si calcola</h2>
      <ul>
        <li>Si parte da {PARTENZA}.</li>
        <li>Conta solo la sfida Eurovision, non il gioco dell’anno: vale quindi anche per chi è da casa.</li>
        <li>Ogni anno si prende un voto da 0 (ultimo posto) a 100 (primo posto), secondo quanti avversari si battono.</li>
        <li>Il punteggio si sposta del {SPOSTAMENTO}% verso quel voto.</li>
        <li>Chi salta un anno resta fermo.</li>
      </ul>
      <h3>Per esempio</h3>
      <ul>
        {ESEMPI.map(({ da, vincendo, ultimo }, i) => (
          <li key={da}>Da {da}: vincendo{i > 0 && ' ancora'} si va a {vincendo}, arrivando all’ultimo posto a {ultimo}.</li>
        ))}
      </ul>
    </section>
  )
}
