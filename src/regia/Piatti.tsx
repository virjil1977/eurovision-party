import { useEffect, useRef, useState, type Ref } from 'react'
import type { Api, Piatto, Risposte, StatoOspite } from '../api/tipi'
import { Attesa } from '../ui/Attesa'
import { Campo } from '../ui/Campo'
import { FotoPiatto } from '../ui/FotoPiatto'
import { piattiPartiti, tornaIndietro } from './annulla'
import { Conferma, Domanda } from './Conferma'
import { useBozza, useContesto } from './contesto'
import { bozzaDi, bozzaVuota, giaArrivato, SchedaPiatto, type BozzaPiatto, type FotoPersa } from './SchedaPiatto'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useAzione } from './useAzione'
import { useDati } from './useDati'

const MASSIMO = 10
// La diretta non segue né i piatti né le risposte: si rileggono a intervalli.
const OGNI = 10_000

async function leggi(api: Api, edizione: string) {
  const [piatti, soluzioni, ospiti, vista] = await Promise.all([
    api.piatti(edizione), api.soluzioni(edizione), api.statoSerata(edizione), api.showVista(edizione),
  ])
  return {
    piatti, soluzioni, ospiti,
    /** Anche a gioco finito, con lo show altrove. */
    partito: piattiPartiti(vista),
    /** In TV adesso ci sono i piatti: si possono annullare senza toccare lo show Eurovision. */
    inTv: vista.fase === 'piatti',
  }
}

type Dati = Awaited<ReturnType<typeof leggi>>
type Parte = Pick<Schermata, 'api' | 'edizione'> & { dati: Dati; rileggi: () => Promise<void> }

/** Il Gioco della serata: accenderlo, preparare i piatti e vedere quanti hanno risposto, mai che cosa. */
export function Piatti(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi, OGNI)
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
  const parte = { api, edizione, dati, rileggi }
  return (
    <main className="colonna">
      <h1>{edizione.nome_gioco2}</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <div className="schede">
        <div>
          <Gioco {...parte} />
          {edizione.stato !== 'conclusa' && <Nome {...parte} />}
          <Punti {...parte} />
          {!edizione.piatti_esclusa && edizione.stato !== 'conclusa' && <ChiGioca {...parte} />}
          {!edizione.piatti_esclusa && <Conteggi ospiti={dati.ospiti} piatti={dati.piatti.length} />}
        </div>
        <Elenco {...parte} />
      </div>
    </main>
  )
}

function Gioco({ api, edizione, dati: { ospiti, partito, inTv }, rileggi }: Parte) {
  const { id, stato, piatti_esclusa: spento, piatti_aperta: aperta, nome_gioco2: nome } = edizione
  const { segna } = useContesto()
  const { occupato, errore, fai } = useAzione(rileggi)
  /** Com'era quando si è premuto: se poi è cambiato si era persa solo la risposta. */
  const [era, setEra] = useState('')
  const adesso = `${spento}|${aperta}`
  const [chiede, setChiede] = useState(false)
  const interruttore = useRef<HTMLButtonElement>(null)
  // Spento da un'altra pagina: la domanda non vale più.
  if (chiede && spento) setChiede(false)

  const imposta = (spegne: boolean) => ({
    azione: () => api.escludiGioco(id, 'piatti', spegne),
    inDubbio: () => segna({
      riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.piatti_esclusa === spegne),
      esito: `Fatto: «${nome}» è ${spegne ? 'spento' : 'acceso'}.`,
    }),
  })
  const chiudi = () => {
    setChiede(false)
    interruttore.current?.focus()
  }

  if (stato === 'conclusa') {
    return (
      <section className="scheda" aria-label="Il gioco">
        <h2>{nome}</h2>
        <p>{spento ? 'In questa serata non c’era.' : 'In questa serata c’era.'}</p>
        <p className="nota">La serata è conclusa: qui si può solo leggere.</p>
      </section>
    )
  }
  const chiuse = !spento && !partito && !aperta
  return (
    <section className="scheda" aria-label="Il gioco">
      <h2>
        <button
          ref={interruttore} type="button" role="switch" aria-checked={!spento} className="interruttore" disabled={occupato}
          onClick={() => {
            if (chiede) setChiede(false)
            else if (!spento && ospiti.some((o) => o.piatti_scelti > 0)) setChiede(true)
            else {
              const { azione, inDubbio } = imposta(!spento)
              setEra(adesso)
              void fai(azione, inDubbio)
            }
          }}
        >
          {nome}
        </button>
      </h2>
      {spento ? <p>Spento: gli ospiti non lo vedono e la serata finisce con il podio Eurovision.</p>
        : partito ? <p>Acceso: è già partito in TV e non si risponde più.</p>
        : stato !== 'in_corso' ? <p>Acceso: si risponde quando la serata è in corso.</p>
        : aperta && <p>Acceso: chi è alla festa può già rispondere.</p>}
      {!spento && inTv && (
        <Conferma
          testo="Annulla il gioco e riapri le risposte" si="Sì, annulla e riapri" aspetto="bottone contorno largo"
          chiede="Vuoi annullare il gioco? Gli ingredienti svelati in TV spariscono e si riparte dal primo piatto. Le risposte date restano e si possono cambiare."
          azione={async () => {
            await tornaIndietro(api, id, piattiPartiti)
            await api.impostaVotazione(id, 'piatti', true)
          }}
          inDubbio={() => segna({
            riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.piatti_aperta), esito: 'Fatto: le risposte sono aperte.',
          })}
          rileggi={rileggi}
        />
      )}
      {!spento && partito && !inTv && (
        <p className="nota">Per rifarlo da capo premi «Annulla lo show e riapri la votazione», in <a href="#/regia/serata">Votazione</a>.</p>
      )}
      {chiede && (
        <Domanda
          chiede="Vuoi spegnere il gioco? Piatti e risposte restano: se lo riaccendi li ritrovi." si="Sì, spegni"
          {...imposta(true)} rileggi={rileggi} rinuncia={chiudi} fatto={chiudi}
        />
      )}
      {chiuse && (
        <>
          <p>Le risposte sono chiuse.</p>
          <button
            type="button" className="bottone" disabled={occupato}
            onClick={() => {
              setEra(adesso)
              void fai(() => api.impostaVotazione(id, 'piatti', true), () => segna({
                riuscita: (edizioni) => edizioni.some((e) => e.id === id && e.piatti_aperta), esito: 'Fatto: le risposte sono aperte.',
              }))
            }}
          >
            {occupato ? 'Un momento…' : 'Riapri le risposte'}
          </button>
        </>
      )}
      {errore && era === adesso && <p className="errore" role="alert">{spiega(errore)}.</p>}
    </section>
  )
}

/** Il nome che si legge sui telefoni, in TV e poi nello storico. */
function Nome({ api, edizione: { id, nome_gioco2: nome }, rileggi }: Parte) {
  const [scritto, setScritto] = useState<string | null>(null)
  const [vuoto, setVuoto] = useState(false)
  const [salvato, setSalvato] = useState(false)
  const { occupato, errore, fai } = useAzione(rileggi)
  const valore = scritto ?? nome
  const nuovo = valore.replace(/\s+/g, ' ').trim()
  const uguale = nuovo === nome

  async function salva() {
    setVuoto(!nuovo)
    if (!nuovo || !(await fai(() => api.impostaNomeGioco(id, nuovo)))) return
    setScritto(null)
    setSalvato(true)
  }

  return (
    <section className="scheda" aria-label="Nome del gioco">
      <h2>Nome del gioco</h2>
      <p>Si legge sui telefoni e in TV.</p>
      <Campo
        etichetta="Come si chiama" maxLength={40} autoComplete="off" value={valore} disabled={occupato}
        errore={vuoto ? 'Scrivi il nome del gioco.' : undefined}
        cambia={(v) => {
          setScritto(v)
          setVuoto(false)
          setSalvato(false)
        }}
      />
      {/* Se è uguale si era persa solo la risposta. */}
      {errore && !uguale && <p className="errore" role="alert">{spiega(errore)}.</p>}
      <button type="button" className="bottone" disabled={occupato || uguale} onClick={() => void salva()}>
        {occupato ? 'Salvo…' : 'Salva'}
      </button>
      {salvato && <p className="nota" role="status">Nome salvato.</p>}
    </section>
  )
}

function Punti({ api, edizione: { id, stato, punti_piatto: punti }, dati: { partito }, rileggi }: Parte) {
  const [scritto, setScritto] = useState<string | null>(null)
  const [sbagliato, setSbagliato] = useState(false)
  const [salvati, setSalvati] = useState(false)
  const { occupato, errore, fai } = useAzione(rileggi)
  const valore = scritto ?? String(punti)
  const nuovi = /^\d{1,3}$/.test(valore.trim()) ? Number(valore) : 0
  const uguali = nuovi === punti

  async function salva() {
    const vanno = nuovi >= 1 && nuovi <= 100
    setSbagliato(!vanno)
    if (!vanno || !(await fai(() => api.impostaPuntiPiatto(id, nuovi)))) return
    setScritto(null)
    setSalvati(true)
  }

  return (
    <section className="scheda" aria-label="Punti">
      <h2>Punti</h2>
      {partito || stato === 'conclusa' ? (
        <p>Ogni ingrediente indovinato vale {punti === 1 ? '1 punto' : `${punti} punti`}.</p>
      ) : (
        <>
          <p>Per ogni ingrediente indovinato.</p>
          <Campo
            etichetta="Quanti punti, da 1 a 100" inputMode="numeric" maxLength={3} autoComplete="off" value={valore} disabled={occupato}
            errore={sbagliato ? 'Scrivi un numero da 1 a 100.' : undefined}
            cambia={(v) => {
              setScritto(v)
              setSbagliato(false)
              setSalvati(false)
            }}
          />
          {/* Se sono uguali si era persa solo la risposta. */}
          {errore && !uguali && <p className="errore" role="alert">{spiega(errore)}.</p>}
          <button type="button" className="bottone" disabled={occupato || uguali} onClick={() => void salva()}>
            {occupato ? 'Salvo…' : 'Salva'}
          </button>
          {salvati && <p className="nota" role="status">Punti salvati.</p>}
        </>
      )}
    </section>
  )
}

/** Chi è alla festa ma non gioca, per esempio perché ha cucinato. */
function ChiGioca({ api, edizione, dati: { ospiti, partito }, rileggi }: Parte) {
  const { occupato, errore, fai } = useAzione(rileggi)
  const presenti = ospiti.filter((o) => o.presente)
  if (!presenti.length) return null
  return (
    <section className="scheda" aria-label="Chi gioca">
      <h2>Chi gioca</h2>
      <p>
        {partito ? 'Il gioco è già partito in TV: chi gioca non si cambia più.'
          : 'Spegni chi non gioca, per esempio chi ha cucinato. Resta nella classifica Eurovision, ma non in quella del gioco.'}
      </p>
      <ul className="ospiti">
        {presenti.map(({ persona, nome, fuori_piatti: fuori }) => (
          <li key={persona}>
            <button
              type="button" role="switch" aria-checked={!fuori} className="interruttore" disabled={occupato || partito}
              onClick={() => void fai(() => api.impostaFuoriPiatti(edizione.id, persona, !fuori))}
            >
              {nome}
            </button>
          </li>
        ))}
      </ul>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
    </section>
  )
}

function Conteggi({ ospiti, piatti }: { ospiti: StatoOspite[]; piatti: number }) {
  const presenti = ospiti.filter((o) => o.presente)
  const inGioco = presenti.filter((o) => !o.fuori_piatti)
  return (
    <section className="scheda" aria-label="Risposte">
      <h2>Risposte</h2>
      {inGioco.length ? (
        <ul className="ospiti">
          {inGioco.map(({ persona, nome, piatti_scelti: n }) => (
            <li key={persona}><strong>{nome}</strong>: {n} {n === 1 ? 'piatto' : 'piatti'} su {piatti}</li>
          ))}
        </ul>
      ) : <p>{presenti.length ? 'Per ora non gioca nessuno.' : 'Alla festa non è ancora entrato nessuno.'}</p>}
    </section>
  )
}

function Elenco(parte: Parte) {
  const { api, edizione, dati: { piatti, soluzioni, partito }, rileggi } = parte
  const [persa, setPersa] = useBozza<FotoPersa>(`${edizione.id}/foto-persa`)
  const conclusa = edizione.stato === 'conclusa'
  // Uno spostamento alla volta: il secondo partirebbe dall'ordine di prima.
  const { occupato, errore, fai } = useAzione(rileggi)
  const [spostato, setSpostato] = useState<string | null>(null)
  function sposta(da: number, a: number) {
    const ids = piatti.map((p) => p.id)
    ids.splice(a, 0, ...ids.splice(da, 1))
    setSpostato(piatti[da]!.id)
    void fai(() => api.ordinaPiatti(edizione.id, ids))
  }
  return (
    <section className="scheda" aria-label="I piatti">
      <h2>I piatti</h2>
      {!piatti.length && <p>Non ci sono ancora piatti.{!conclusa && !partito && ` Se ne possono mettere fino a ${MASSIMO}.`}</p>}
      {piatti.length > 0 && (
        <ol className="piatti">
          {piatti.map((p, i) => (
            <UnPiatto
              key={p.id} {...parte} piatto={p} giusta={soluzioni[p.id]} occupato={occupato} salvato={setPersa}
              su={i > 0 ? () => sposta(i, i - 1) : undefined} giu={i < piatti.length - 1 ? () => sposta(i, i + 1) : undefined}
              errore={errore && spostato === p.id ? `${spiega(errore)}.`
                : persa?.piatto === p.id && !p.immagine
                  ? `Il piatto è salvato, ma la foto non è arrivata. ${spiega(persa.codice)}. Per aggiungerla premi «Modifica».`
                : null}
            />
          ))}
        </ol>
      )}
      {!conclusa && <Aggiungi {...parte} salvato={setPersa} />}
    </section>
  )
}

interface ProprietaPiatto extends Parte {
  piatto: Piatto
  giusta?: string
  /** Si sta spostando un piatto. */
  occupato: boolean
  errore: string | null
  su?: () => void
  giu?: () => void
  salvato: (persa: FotoPersa | null) => void
}

function UnPiatto(proprieta: ProprietaPiatto) {
  const { api, edizione, dati: { piatti, partito }, rileggi, piatto, giusta, occupato, errore, su, giu, salvato } = proprieta
  const [bozza, setBozza] = useBozza<BozzaPiatto>(`${edizione.id}/piatto/${piatto.id}`)
  const conclusa = edizione.stato === 'conclusa'
  const aperto = bozza !== null && !conclusa
  // Modulo e riquadro hanno altezze molto diverse: dal titolo si ritrova il piatto su cui si lavorava.
  const titolo = useRef<HTMLHeadingElement>(null)
  const prima = useRef(aperto)
  useEffect(() => {
    if (prima.current !== aperto) titolo.current?.focus()
    prima.current = aperto
  }, [aperto])

  if (aperto) {
    return (
      <li>
        <SchedaPiatto
          {...{ api, edizione, piatti, piatto, giusta, partito, bozza, rileggi, titolo }} scrivi={setBozza}
          chiudi={() => setBozza(null)}
        />
      </li>
    )
  }
  return (
    <li>
      <Riassunto api={api} piatto={piatto} giusta={giusta} titolo={titolo} />
      {!conclusa && (
        <div className="gestione" role="group" aria-label={piatto.nome}>
          <button
            type="button" className="bottone contorno piccolo" disabled={occupato}
            onClick={() => {
              salvato(null)
              setBozza(bozzaDi(piatto, giusta))
            }}
          >
            Modifica
          </button>
          <button type="button" className="bottone contorno piccolo" disabled={occupato || !su} onClick={su}>Sposta su</button>
          <button type="button" className="bottone contorno piccolo" disabled={occupato || !giu} onClick={giu}>Sposta giù</button>
          {!partito && (
            <Conferma
              testo="Elimina" si="Sì, elimina" aspetto="bottone contorno piccolo" disabled={occupato}
              chiede={`Vuoi eliminare ${piatto.nome}? Spariscono anche le risposte già date a questo piatto.`}
              azione={() => api.eliminaPiatto(piatto.id)} rileggi={rileggi}
            />
          )}
        </div>
      )}
      {errore && <p className="errore" role="alert">{errore}</p>}
    </li>
  )
}

interface ProprietaRiassunto {
  api: Api
  piatto: Piatto
  giusta?: Risposte[string]
  titolo: Ref<HTMLHeadingElement>
}

function Riassunto({ api, piatto, giusta, titolo }: ProprietaRiassunto) {
  return (
    <>
      <div className="testa-piatto">
        <FotoPiatto api={api} piatto={piatto} />
        <h3 ref={titolo} tabIndex={-1}>{piatto.nome}</h3>
      </div>
      <p className="nota">Ingredienti: {piatto.ingredienti.join(', ')}</p>
      <div className="nota">
        Possibili ingredienti:
        <ul className="possibili">
          {piatto.opzioni.map(({ id, testo }) => (
            <li key={id}>{id === giusta ? <strong>{testo} (giusto)</strong> : testo}</li>
          ))}
        </ul>
      </div>
    </>
  )
}

function Aggiungi({ api, edizione, dati: { piatti, partito }, rileggi, salvato }: Parte & Pick<ProprietaPiatto, 'salvato'>) {
  const [bozza, setBozza] = useBozza<BozzaPiatto>(`${edizione.id}/piatto/nuovo`)
  const [tornato, setTornato] = useState(false)
  const titolo = useRef<HTMLHeadingElement>(null)
  // Aperto adesso, non ritrovato tornando in questa sezione.
  const [appena, setAppena] = useState(false)
  useEffect(() => {
    if (appena) titolo.current?.focus()
  }, [appena])

  const pieno = piatti.length >= MASSIMO
  // Se era arrivato e si è persa solo la risposta, il modulo resta per finire.
  if (bozza && (!(partito || pieno) || giaArrivato(bozza, piatti))) {
    return (
      <SchedaPiatto
        {...{ api, edizione, piatti, partito, bozza, rileggi, titolo }} scrivi={setBozza}
        chiudi={(persa) => {
          salvato(persa ?? null)
          setBozza(null)
          setAppena(false)
          setTornato(true)
        }}
      />
    )
  }
  if (partito) return <p className="nota">Il gioco è partito in TV: non si aggiungono né si tolgono piatti.</p>
  if (pieno) return <p className="nota">Sono {MASSIMO}: di più non se ne possono mettere.</p>
  return (
    <button
      type="button" className="bottone" autoFocus={tornato}
      onClick={() => {
        setBozza(bozzaVuota())
        setAppena(true)
      }}
    >
      Aggiungi un piatto
    </button>
  )
}
