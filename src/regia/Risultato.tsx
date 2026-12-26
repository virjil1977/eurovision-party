import type { Api, Voto } from '../api/tipi'
import { PUNTI } from '../lib/punti'
import { Attesa } from '../ui/Attesa'
import { inOrdineDiPaese, Posto, restano } from '../ui/Posto'
import { Conferma } from './Conferma'
import { useBozza } from './contesto'
import type { Schermata } from './sezioni'
import { CANZONI_MINIME, spiega } from './testi'
import { useAzione } from './useAzione'
import { useDati } from './useDati'

async function leggi(api: Api, edizione: string) {
  const [canzoni, { risultato }] = await Promise.all([api.canzoni(edizione), api.segreti(edizione)])
  return { canzoni, salvato: risultato }
}

const VUOTO: Voto = [null, null, null, null, null]

/** I primi cinque veri della finale. Lo show è un'altra cosa: qui non si svela nulla. */
export function Risultato(schermata: Schermata) {
  const { api, edizione } = schermata
  const { dati, errore, rileggi } = useDati(schermata, leggi)
  /** Le scelte non ancora salvate; null se si guarda il risultato salvato. */
  const [bozza, setBozza] = useBozza<Voto>(`${edizione.id}/risultato`)
  const azione = useAzione(rileggi)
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
  const fatto = () => setBozza(null)

  return (
    <main className="colonna stretta">
      <h1>Risultato della finale</h1>
      {errore && <p className="errore" role="alert">{spiega(errore)}</p>}
      <p>
        Scrivi qui i primi 5 veri, quando la finale in TV è finita. Non è lo show: gli ospiti non vedono nulla
        {conclusa ? ' finché non salvi.' : '.'}
      </p>
      {canzoni.length < CANZONI_MINIME ? (
        <p>Prima servono almeno {CANZONI_MINIME} canzoni, in <a href="#/regia/prepara">Prepara</a>.</p>
      ) : (
        <section className="scheda" aria-label="I primi 5 della finale">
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
              {azione.errore === 'show_iniziato' && ' Per cambiare il risultato, torna indietro nello show a prima della top 5.'}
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
