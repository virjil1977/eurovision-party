import { useEffect, useId, useState } from 'react'
import type { Api, MiaEdizione, Piatto, Risposte } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { FotoPiatto } from '../ui/FotoPiatto'
import { AvvisoVoto } from './AvvisoVoto'
import type { Schermata } from './sezioni'
import { useRisposte } from './useRisposte'
import { useSerata } from './useSerata'

/** La diretta non segue i piatti: finché il gioco non parte si rileggono ogni tanto. */
const OGNI = 15_000

/** `chiusa`: i piatti si leggono ma non si risponde. */
type Fase = 'spento' | 'rivelazione' | 'svelati' | 'da_casa' | 'fuori' | 'aperta' | 'chiusa'

function faseDi(edizione: MiaEdizione): Fase {
  if (edizione.piatti_esclusa) return 'spento'
  if (edizione.in_rivelazione === 'piatti') return 'rivelazione'
  if (edizione.piatti_svelati) return 'svelati'
  if (!edizione.partecipazione?.presente) return 'da_casa'
  if (edizione.partecipazione.fuori_piatti) return 'fuori'
  return edizione.stato === 'in_corso' && edizione.piatti_aperta ? 'aperta' : 'chiusa'
}

async function leggi(api: Api, edizione: MiaEdizione): Promise<{ piatti: Piatto[]; giuste: Risposte }> {
  const fase = faseDi(edizione)
  if (fase === 'spento' || fase === 'rivelazione' || fase === 'da_casa' || fase === 'fuori') return { piatti: [], giuste: {} }
  const [piatti, giuste] = await Promise.all([api.piatti(edizione.id), fase === 'svelati' ? api.soluzioni(edizione.id) : {}])
  return { piatti, giuste }
}

export function Piatti(schermata: Schermata) {
  const { api } = schermata
  const { serata, voto, errore, rileggi } = useSerata(schermata, leggi)
  const edizione = serata?.edizione
  const risposte = useRisposte(schermata.risposte, edizione?.id ?? null)
  const { archivio, salvate, rifiuti } = risposte
  const fase = edizione && faseDi(edizione)
  const presente = !!edizione?.partecipazione?.presente
  const gioca = presente && !edizione.partecipazione?.fuori_piatti
  const conRisposte = fase === 'aperta' || fase === 'chiusa' || (fase === 'svelati' && gioca)
  const [eraAperta, setEraAperta] = useState(false)
  if (fase === 'aperta' && !eraAperta) setEraAperta(true)

  // A ogni lettura della serata, che è un oggetto nuovo.
  useEffect(() => {
    if (edizione && conRisposte) void archivio?.rileggi()
  }, [archivio, edizione, conRisposte])
  useEffect(() => {
    if (rifiuti) void rileggi()
  }, [rifiuti, rileggi])
  const nonPartito = edizione?.stato !== 'conclusa' && (fase === 'aperta' || fase === 'chiusa')
  useEffect(() => {
    if (!nonPartito) return
    const orologio = setInterval(() => void rileggi(), OGNI)
    return () => clearInterval(orologio)
  }, [nonPartito, rileggi])

  const nonLetto = errore ?? (conRisposte ? risposte.errore : null)
  if (!serata || (conRisposte && !salvate)) return <Attesa errore={nonLetto} riprova={() => void rileggi()} />
  const { piatti, giuste } = serata.resto
  const mie = salvate ?? {}
  // Chi stava scegliendo va avvisato: la schermata gli è cambiata sotto gli occhi.
  const avvisa = eraAperta ? 'alert' : undefined

  return (
    <main className="colonna stretta">
      <h1>Gioco della serata</h1>
      {nonLetto && <p className="errore" role="alert">{messaggio(nonLetto)}</p>}
      <AvvisoVoto voto={voto} archivio={serata.archivio} />
      {fase === 'spento' && <p>Questa volta il Gioco della serata non c'è.</p>}
      {fase === 'da_casa' && (
        <section className="scheda">
          <h2>Solo per chi è alla festa</h2>
          <p>Il Gioco della serata si fa assaggiando la cena. Se arrivi alla festa inquadra il QR e potrai giocare.</p>
        </section>
      )}
      {fase === 'fuori' && (
        <section className="scheda" role={avvisa}>
          <h2>Questa volta non giochi</h2>
          <p>La regia ti ha segnato fuori dal Gioco della serata. I tuoi primi 7 della finale valgono lo stesso.</p>
        </section>
      )}
      {fase === 'rivelazione' && (
        <section className="scheda" role={avvisa}>
          <h2>{presente ? 'Guarda la TV!' : 'Lo show è iniziato!'}</h2>
          <p>La regia sta svelando gli ingredienti.</p>
          {!presente && <a className="bottone" href="#/show">Segui lo show</a>}
        </section>
      )}
      {fase === 'chiusa' && <p role={avvisa}>Ora non si può rispondere.</p>}
      {(fase === 'aperta' || fase === 'chiusa') && !piatti.length && <p>I piatti non ci sono ancora: arrivano fra poco.</p>}
      {fase === 'aperta' && piatti.length > 0 && (
        <>
          <p>
            Indovina l'ingrediente misterioso: in ogni piatto ce n'è uno che non è scritto. Quale? Tocca la tua risposta: puoi cambiarla finché il
            gioco non parte in TV.
          </p>
          <p><strong>{conta('Hai risposto a', piatti.filter((p) => mie[p.id]).length, 'piatto', 'piatti', piatti.length)}</strong></p>
        </>
      )}
      {fase === 'svelati' && gioca && (
        <p>
          <strong>
            {conta('Hai indovinato', piatti.filter((p) => mie[p.id] && mie[p.id] === giuste[p.id]).length, 'ingrediente', 'ingredienti', piatti.length)}
          </strong>
        </p>
      )}
      {piatti.length > 0 && (
        <ul className="schede">
          {piatti.map((piatto) => (
            <li key={piatto.id} className="scheda piatto">
              <div className="testa-piatto">
                <FotoPiatto api={api} piatto={piatto} />
                <h2>{piatto.nome}</h2>
              </div>
              <p className="nota">Ingredienti: {piatto.ingredienti.join(', ')}</p>
              <p className="nota">Allergeni: {piatto.allergeni}</p>
              {fase === 'aperta' && <Possibili piatto={piatto} risposte={risposte} />}
              {fase === 'chiusa' && <Elenco piatto={piatto} mia={mie[piatto.id]} />}
              {fase === 'svelati' && <Esito piatto={piatto} giusta={giuste[piatto.id]} mia={gioca ? mie[piatto.id] ?? null : undefined} />}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

const conta = (inizio: string, quanti: number, uno: string, tanti: string, su: number) =>
  `${inizio} ${quanti} ${quanti === 1 ? uno : tanti} su ${su}.`

/** I cinque da toccare. */
function Possibili({ piatto: { id, nome, opzioni }, risposte }: { piatto: Piatto; risposte: ReturnType<typeof useRisposte> }) {
  const { salvate, volute, nonSalvate, archivio } = risposte
  const salvata = salvate?.[id] ?? null
  const inSospeso = id in volute
  const scelta = inSospeso ? volute[id] : salvata
  const persa = nonSalvate.includes(id)
  const detto = useId()

  return (
    <div className="risposta" role="group" aria-label={`Possibili ingredienti di ${nome}`} aria-describedby={detto}>
      {opzioni.map(({ id: opzione, testo }) => (
        <button
          key={opzione} type="button" aria-pressed={opzione === scelta}
          className={`bottone contorno piccolo${opzione === scelta && !inSospeso ? ' salvata' : ''}`}
          // Ritoccare quella non arrivata la ritenta: toglierla ora sorprenderebbe.
          onClick={() => archivio?.scegli(id, opzione === scelta && !persa ? null : opzione)}
        >
          {testo}
        </button>
      ))}
      <div className="stato-risposta">
        <span id={detto} role="status" className={persa ? 'errore' : undefined}>{persa ? 'Non salvata' : inSospeso ? 'Salvo…' : ''}</span>
        {persa && <button type="button" className="bottone testo" onClick={() => archivio?.riprova(id)}>Riprova</button>}
      </div>
    </div>
  )
}

/** I cinque da leggere. */
function Elenco({ piatto: { opzioni }, mia }: { piatto: Piatto; mia?: string }) {
  return (
    <div className="nota">
      Possibili ingredienti:
      <ul className="possibili">
        {opzioni.map(({ id, testo }) => <li key={id}>{id === mia ? <strong>{testo} (la tua risposta)</strong> : testo}</li>)}
      </ul>
    </div>
  )
}

/** `mia`: null se non si è risposto, undefined per chi non giocava. */
function Esito({ piatto: { opzioni }, giusta, mia }: { piatto: Piatto; giusta?: string; mia?: string | null }) {
  const testoDi = (id: string) => opzioni.find((o) => o.id === id)?.testo
  // La regia è appena tornata indietro: la prossima lettura cambia schermata.
  if (!giusta) return null
  return (
    <div className="esito-piatto">
      <p><strong>Mancava: {testoDi(giusta)}</strong></p>
      {mia === giusta ? <p className="indovinato">Hai indovinato!</p>
        : mia ? <p>Avevi scelto: {testoDi(mia)}</p>
        : mia === null && <p>Non avevi risposto</p>}
    </div>
  )
}
