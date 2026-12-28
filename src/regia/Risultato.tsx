import { useEffect } from 'react'
import type { Api, Voto } from '../api/tipi'
import { PUNTI, votoVuoto } from '../lib/punti'
import { paginaUfficiale } from '../lib/ufficiale'
import { Attesa } from '../ui/Attesa'
import { inOrdineDiPaese, Posto, restano } from '../ui/Posto'
import { Conferma } from './Conferma'
import { useBozza, useContesto } from './contesto'
import type { Schermata } from './sezioni'
import { alle, CANZONI_MINIME, spiega } from './testi'
import { useAzione } from './useAzione'
import { useDati } from './useDati'
import type { Lettura } from './useUfficiale'

async function leggi(api: Api, edizione: string) {
  const [canzoni, { risultato, risultato_auto: acceso }] = await Promise.all([api.canzoni(edizione), api.segreti(edizione)])
  return { canzoni, salvato: risultato, acceso }
}

const VUOTO = votoVuoto()

/** I primi sette veri della finale. Lo show è un'altra cosa: qui non si svela nulla. */
export function Risultato(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi)
  /** Le scelte non ancora salvate; null se si guarda il risultato salvato. */
  const [bozza, setBozza] = useBozza<Voto>(`${edizione.id}/risultato`)
  const azione = useAzione(rileggi)
  const { ufficiale } = useContesto()
  // Appena arriva da sola si vede qui sotto.
  const arrivata = ufficiale.lettura?.a === 'ricevuta' ? ufficiale.lettura.quando : null
  useEffect(() => {
    if (arrivata) void rileggi()
  }, [arrivata, rileggi])
  if (!dati) return <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />

  const { salvato } = dati
  const canzoni = inOrdineDiPaese(dati.canzoni)
  const conclusa = edizione.stato === 'conclusa'
  // Una canzone tolta nel frattempo libera il suo posto.
  const scelte = (bozza ?? salvato ?? VUOTO).map((id) => (canzoni.some((c) => c.id === id) ? id : null))
  const manca = scelte.filter((c) => !c).length
  const uguale = scelte.join() === (salvato ?? VUOTO).join()
  const pronto = !manca && !uguale
  const salva = () => api.impostaRisultato(edizione.id, scelte as string[])
  const fatto = () => {
    setBozza(null)
    ufficiale.rileggi()
  }

  return (
    <main className="colonna stretta">
      <h1>Risultato della finale</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <p>
        Scrivi qui i primi 7 veri, quando la finale in TV è finita. Non è lo show: gli ospiti non vedono nulla
        {conclusa ? ' finché non salvi.' : '.'}
      </p>
      {canzoni.length >= CANZONI_MINIME && ufficiale.lettura && (
        <DaSola schermata={schermata} acceso={dati.acceso} scritto={salvato !== null} lettura={ufficiale.lettura} rileggi={async () => {
          await rileggi()
          ufficiale.rileggi()
        }} />
      )}
      {canzoni.length < CANZONI_MINIME ? (
        <p>Prima servono almeno {CANZONI_MINIME} canzoni, in <a href="#/regia/prepara">Prepara</a>.</p>
      ) : (
        <section className="scheda" aria-label="I primi 7 della finale">
          <div className="posti">
            {scelte.map((scelta, i) => (
              <Posto
                key={i} numero={i + 1} nota={`${PUNTI[i]} punti a chi indovina`} scelta={scelta} disabled={azione.occupato}
                canzoni={canzoni.filter((c) => c.id === scelta || !scelte.includes(c.id))}
                scegli={(canzone) => setBozza(scelte.map((c, n) => (n === i ? canzone : c)))}
              />
            ))}
          </div>
          {azione.errore && !uguale && (
            <p className="errore" role="alert">
              {spiega(azione.errore)}.
              {azione.errore === 'show_iniziato' && ' Per cambiare il risultato, torna indietro nello show a prima della top 7.'}
            </p>
          )}
          {conclusa ? (
            <Conferma
              key={`${scelte}|${salvato}`} testo="Salva il risultato" si="Sì, correggi" aspetto="bottone largo" disabled={!pronto}
              chiede="La serata è già conclusa. Se correggi il risultato, la classifica e i punteggi di tutti si ricalcolano."
              azione={salva} rileggi={rileggi} fatto={fatto}
            />
          ) : (
            <button
              type="button" className="bottone largo" disabled={!pronto || azione.occupato}
              onClick={async () => {
                if (await azione.fai(salva)) fatto()
              }}
            >
              {azione.occupato ? 'Salvo…' : 'Salva il risultato'}
            </button>
          )}
          <p className="nota centrata" role="status">
            {manca ? restano(manca) : uguale ? 'Il risultato è salvato.' : 'Non ancora salvato.'}
          </p>
        </section>
      )}
    </main>
  )
}

/** L'interruttore della classifica che arriva da sola, e a che punto è. */
function DaSola({ schermata: { api, edizione }, acceso, scritto, lettura, rileggi }: {
  schermata: Schermata; acceso: boolean; scritto: boolean; lettura: Lettura; rileggi: () => Promise<void>
}) {
  const { occupato, errore, fai } = useAzione(rileggi)
  return (
    <section className="scheda da-sola" aria-label="Aggiornamento automatico">
      <h2>
        <button
          type="button" role="switch" aria-checked={acceso} className="interruttore" disabled={occupato}
          onClick={() => void fai(() => api.impostaRisultatoAuto(edizione.id, !acceso))}
        >
          Aggiornamento automatico
        </button>
      </h2>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
      <p className={acceso && lettura.a === 'ricevuta' ? 'ricevuta' : undefined} role="status">
        {acceso ? aChePunto(lettura) : `Spento: ${scritto ? 'vale il risultato scritto qui sotto' : 'i primi 7 li scrivi tu'}.`}
      </p>
      <p className="nota">
        {acceso ? 'Se salvi tu i posti qui sotto, si spegne e vale ciò che hai scritto.'
          : `Accendilo a fine serata: legge i primi 7 da Wikipedia${scritto ? ' e sostituisce quelli scritti qui sotto' : ''}.`}
        {' '}<a href={paginaUfficiale(edizione.anno)} target="_blank" rel="noopener">Apri la pagina</a>
      </p>
    </section>
  )
}

function aChePunto(lettura: Lettura): string {
  switch (lettura.a) {
    case 'preparazione': return 'Comincia quando metti la serata in corso.'
    case 'presto': return 'Comincia da solo la sera della finale. Tieni aperta la regia.'
    case 'conferma': return 'Classifica trovata: la rileggo fra 20 secondi per sicurezza, poi la salvo.'
    case 'ricevuta': return `Classifica ricevuta alle ${alle(lettura.quando)}: confrontala con la TV.`
    case 'errore': return 'Non riesco a leggere la classifica: riprovo da solo. Se la finale è finita, puoi scrivere tu i posti.'
    case 'manca': return `La classifica c'è, ma nel tuo elenco non trovo ${lettura.paese}. Controlla le canzoni in Prepara, o scrivi tu i posti.`
    default: return 'Aspetto la classifica: controllo ogni 20 secondi. Tieni aperta la regia.'
  }
}
