import { useEffect, useId, useRef, useState } from 'react'
import type { Api, AzioneShow, Mini, StatoOspite, VistaShow } from '../api/tipi'
import { commento, vittoria } from '../tv/commento'
import { larghezza } from '../tv/larghezza'
import { Attesa } from '../ui/Attesa'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { Automatico } from './Automatico'
import { Conferma } from './Conferma'
import { useContesto } from './contesto'
import { chiRestaFuori, votoCompleto } from './Ospite'
import type { Schermata } from './sezioni'
import { spiega } from './testi'
import { useAzione } from './useAzione'
import { useDati } from './useDati'

interface Dati {
  vista: VistaShow
  /** Ciò che serve per partire; null a show avviato. */
  prima: { ospiti: StatoOspite[]; conRisultato: boolean } | null
}

async function leggi(api: Api, edizione: string): Promise<Dati> {
  const vista = await api.showVista(edizione)
  if (vista.fase !== 'fermo') return { vista, prima: null }
  const [ospiti, { risultato }] = await Promise.all([api.statoSerata(edizione), api.segreti(edizione)])
  return { vista, prima: { ospiti, conRisultato: risultato !== null } }
}

// La diretta non segue i voti: prima di partire i conteggi si rileggono a intervalli.
const OGNI = 10_000
// Dopo un passo i pulsanti cambiano posto sotto il dito: un secondo tocco dato per sbaglio non deve prenderne un altro.
const ASSESTA = 400

/** Il telecomando: i comandi sono solo quelli che il database permette ora, e la TV segue. */
export function Show(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi, OGNI)
  const { segna } = useContesto()
  const azione = useAzione(rileggi)
  /** Da che punto è partito l'ultimo passo: se intanto lo show è avanzato, un errore di rete non conta più. */
  const [partenza, setPartenza] = useState<number | null>(null)
  const [fermi, setFermi] = useState(false)
  const [automatico, setAutomatico] = useState(false)
  const orologio = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(orologio.current), [])
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />

  const { vista, prima } = dati
  const { versione, azioni, top5, top5Finito } = vista
  const occupato = azione.occupato || fermi
  const passo = (nome: AzioneShow, persona?: string) => api.showAzione(edizione.id, versione, nome, persona)

  const ferma = () => {
    clearTimeout(orologio.current)
    setFermi(true)
  }
  const libera = () => {
    orologio.current = setTimeout(() => setFermi(false), ASSESTA)
  }
  async function premi(nome: AzioneShow, persona?: string) {
    setPartenza(versione)
    ferma()
    await azione.fai(() => passo(nome, persona))
    libera()
  }
  /** Per <Conferma>: tutti i comandi restano fermi dall'azione fino a rilettura finita. */
  const bloccando = (azione: () => Promise<unknown>) => ({
    azione: () => {
      ferma()
      return azione()
    },
    rileggi: () => rileggi().finally(libera),
  })
  const salva = {
    ...bloccando(() => api.salvaEdizione(edizione.id)),
    inDubbio: () => segna({
      riuscita: (edizioni) => edizioni.some((e) => e.id === edizione.id && e.stato === 'conclusa'),
      esito: 'Fatto: la serata è salvata.',
    }),
  }
  const conclusa = edizione.stato === 'conclusa'

  return (
    <main className="colonna stretta telecomando">
      <SuoniTv api={api} edizione={edizione} rileggi={rileggi} />
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <InTv api={api} vista={vista} conclusa={conclusa} />
      {azione.errore && partenza === versione && <p className="errore" role="alert">{spiega(azione.errore)}.</p>}

      {prima && !conclusa && (
        <Avvio
          key={`${versione}|${edizione.top5_aperta}`} {...schermata} {...prima} pronto={azioni.includes('avvia_top5')}
          avvia={bloccando(() => passo('avvia_top5'))}
        />
      )}
      {azioni.includes('mostra') && (
        <button type="button" className="bottone largo principale" disabled={occupato} onClick={() => void premi('mostra')}>
          Mostra i punti
        </button>
      )}
      {azioni.includes('mostra') && (
        <p className="nota">In TV le nazioni compaiono da sole, dalla settima alla prima, in circa 25 secondi. Se premi prima si vedono subito tutte.</p>
      )}
      {top5 && !top5Finito && (
        <Automatico vista={vista} acceso={automatico} cambia={setAutomatico} occupato={occupato} premi={premi} />
      )}
      {azioni.includes('scegli') && top5 && !automatico && (
        <Scelta api={api} restanti={top5.restanti} primo={!top5.classifica.length} disabled={occupato} scegli={(chi) => void premi('scegli', chi)} />
      )}
      {/* Con il gioco dell'anno in programma la serata non finisce qui. */}
      {top5Finito && !conclusa && edizione.piatti_esclusa && vista.fase === 'top5' && (
        <Conferma
          testo="Salva nello storico" si="Sì, salva" aspetto="bottone largo" disabled={occupato}
          chiede={
            'Vuoi chiudere la serata? Dopo non si può più tornare indietro nello show, e nessun nuovo ospite può entrare. ' +
            (edizione.prova ? 'È una prova: non entra nello storico.' : 'Il podio resta in TV.')
          }
          {...salva}
        />
      )}
      {conclusa && (
        <p>
          La serata è salvata: lo show non si cambia più.
          {!edizione.prova && <> Se il risultato era sbagliato, correggilo in <a href="#/regia/risultato">Risultato</a>.</>}
        </p>
      )}

      {(azioni.includes('indietro') || azioni.includes('ricomincia')) && (
        <section className="correggi" aria-label="Se hai sbagliato">
          {azioni.includes('indietro') && (
            <>
              <p className="nota">{cheCosaAnnulla(vista)}</p>
              <button
                type="button" className="bottone contorno" disabled={occupato}
                onClick={() => {
                  setAutomatico(false)
                  void premi('indietro')
                }}
              >
                Indietro
              </button>
            </>
          )}
          {azioni.includes('ricomincia') && (
            <Conferma
              key={versione} testo="Ricomincia" si="Sì, ricomincia" aspetto="bottone testo" disabled={occupato}
              chiede="Vuoi ricominciare lo show dall'inizio? La classifica in TV si svuota. I voti restano."
              {...bloccando(() => {
                setAutomatico(false)
                return passo('ricomincia')
              })}
            />
          )}
        </section>
      )}
    </main>
  )
}

/** Il titolo e, accanto, i suoni della TV: sempre a portata di dito, senza togliere posto ai comandi dello show. */
function SuoniTv({ api, edizione, rileggi }: Pick<Schermata, 'api' | 'edizione'> & { rileggi: () => Promise<unknown> }) {
  const { occupato, errore, fai } = useAzione(rileggi)
  const vero = { effetti: edizione.audio_effetti, musica: edizione.audio_musica, voce: edizione.audio_voce, lingua: edizione.audio_lingua }
  const [voluto, setVoluto] = useState(vero)
  // Risponde subito al tocco; poi vale ciò che dice il database.
  const mostrato = occupato ? voluto : vero
  // Se si è persa solo la risposta non è un errore.
  const fallito = errore && JSON.stringify(voluto) !== JSON.stringify(vero)

  const imposta = (cambio: Partial<typeof vero>) => {
    const nuovo = { ...vero, ...cambio }
    setVoluto(nuovo)
    void fai(() => ('voce' in cambio || 'lingua' in cambio ? api.impostaVoce : api.impostaAudio)(edizione.id, nuovo))
  }

  const interruttore = (quale: 'effetti' | 'musica' | 'voce', nome: string) => (
    <button
      type="button" role="switch" className="interruttore" aria-checked={mostrato[quale]} disabled={occupato}
      onClick={() => imposta({ [quale]: !vero[quale] })}
    >
      {nome}
    </button>
  )
  return (
    <>
      <div className="titolo">
        <h1>Show</h1>
        <div className="suoni" role="group" aria-label="Suoni della TV">
          {interruttore('effetti', 'Effetti')}
          {interruttore('musica', 'Musica')}
          {interruttore('voce', 'Voce')}
        </div>
      </div>
      {fallito && <p className="errore" role="alert">{spiega(errore)}.</p>}
    </>
  )
}

/** Che cosa stanno guardando tutti: chi conduce può dare le spalle allo schermo. */
function InTv({ api, vista, conclusa }: { api: Api; vista: VistaShow; conclusa: boolean }) {
  const { top5, top5Finito } = vista
  const corrente = top5?.corrente
  return (
    <section className="scheda in-tv" aria-label="In TV adesso">
      <h2>In TV adesso</h2>
      {corrente && !conclusa ? (
        <>
          <div className="chi">
            <Ritratto api={api} persona={corrente} lato={56} />
            <div>
              <strong>{corrente.nome}{!corrente.presente && <> <DaCasa /></>}</strong>
              <span>
                {corrente.totale === null
                  ? 'I suoi 7 pronostici'
                  : `${corrente.totale} punti. ${commento(top5.classifica, corrente.id)}`}
              </span>
            </div>
          </div>
          <ol aria-label="I suoi pronostici">
            {corrente.pronostici.map(({ posto, paese, punti }) => (
              <li key={posto} className={punti ? 'giusto' : undefined}>
                <span>{posto}</span>
                <span>{paese}</span>
                {punti !== null && <strong>{punti ? `+${punti}` : 0}</strong>}
              </li>
            ))}
          </ol>
        </>
      ) : !top5Finito && <p>{top5 ? 'Chi apre la classifica?' : 'Il codice per entrare e le foto della festa.'}</p>}
      {top5Finito && top5 && top5.classifica.length > 0 && (
        <p>{conclusa ? 'Il podio.' : 'Dopo gli ultimi punti arriva il podio.'} {vittoria(top5.classifica)}</p>
      )}
    </section>
  )
}

type ProprietaAvvio = Schermata & NonNullable<Dati['prima']> & {
  pronto: boolean
  avvia: { azione: () => Promise<unknown>; rileggi: () => Promise<unknown> }
}

function Avvio({ edizione, ospiti, conRisultato, pronto, avvia }: ProprietaAvvio) {
  const id = useId()
  const manca = [
    edizione.stato !== 'in_corso' && <>Metti la serata in corso, in <a href="#/regia/prepara">Prepara</a>.</>,
    !ospiti.some(votoCompleto) && <>Nessuno ha ancora un voto completo: controlla in <a href="#/regia/serata">Votazione</a>.</>,
    !conRisultato && <>Inserisci i primi 7 della finale, in <a href="#/regia/risultato">Risultato</a>.</>,
  ].filter(Boolean)
  return (
    <section className="scheda" aria-label="Avvio">
      <div className="con-nota">
        <a className="bottone contorno" href="#/tv" target="_blank" rel="noopener" aria-describedby={`${id}-tv`}>Apri lo schermo TV</a>
        <p id={`${id}-tv`} className="nota">
          Aprilo a inizio serata, dal computer collegato alla TV e con questo stesso accesso. Mostra il codice per entrare
          e le foto della festa; quando avvii lo show passa da solo ai punti.
        </p>
      </div>
      {!pronto && manca.length > 0 && (
        <>
          <h2>Prima di partire</h2>
          <ul className="manca">{manca.map((testo, i) => <li key={i}>{testo}</li>)}</ul>
        </>
      )}
      <div className="con-nota">
        <Conferma
          testo="Avvia lo show" si="Sì, avvia" aspetto="bottone largo" disabled={!pronto} descritto={`${id}-avvia`}
          chiede={
            `Vuoi avviare lo show? ${edizione.top5_aperta ? 'La votazione è ancora aperta: si chiude per tutti. ' : ''}` +
            chiRestaFuori(ospiti)
          }
          {...avvia}
        />
        <p id={`${id}-avvia`} className="nota">
          Premilo a fine serata, quando l'Eurovision è finito, hai salvato i primi 7 ufficiali in Risultato e tutti sono
          davanti alla TV.
        </p>
      </div>
    </section>
  )
}

interface ProprietaScelta {
  api: Api
  restanti: Mini[]
  primo: boolean
  disabled: boolean
  scegli: (persona: string) => void
}

/** Chi manca ancora, in ordine di nome: è così che ci si chiama fra amici. */
function Scelta({ api, restanti, primo, disabled, scegli }: ProprietaScelta) {
  const inOrdine = [...restanti].sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
  return (
    <section aria-label="Scegli il concorrente">
      <h2>{primo ? 'Chi comincia?' : restanti.length === 1 ? 'Manca solo' : `Chi è il prossimo? Ne mancano ${restanti.length}`}</h2>
      <div className="nomi">
        {inOrdine.map((p) => (
          <button key={p.id} type="button" disabled={disabled} onClick={() => scegli(p.id)}>
            <Ritratto api={api} persona={p} lato={36} />
            <span><strong style={larghezza(p.nome)}>{p.nome}</strong>{!p.presente && <> <DaCasa /></>}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function cheCosaAnnulla({ top5 }: VistaShow): string {
  const corrente = top5?.corrente
  if (!corrente) return 'Indietro annulla l’avvio dello show. La votazione resta chiusa.'
  if (corrente.totale === null) return `Indietro annulla la scelta di ${corrente.nome}.`
  return `Indietro toglie dalla TV i punti di ${corrente.nome}.`
}
