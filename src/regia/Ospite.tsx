import { useId, useState, type FormEvent } from 'react'
import type { Api, MiaEdizione, StatoOspite } from '../api/tipi'
import { erroreNickname } from '../lib/nomi'
import { piattiDi } from '../lib/piatti'
import { POSTI } from '../lib/punti'
import { Campo } from '../ui/Campo'
import { Ritratto } from '../ui/Ritratto'
import { Conferma } from './Conferma'
import { spiega } from './testi'
import { useAzione } from './useAzione'

export const votoCompleto = ({ top5_scelti }: StatoOspite) => top5_scelti === POSTI

function statoDelVoto(ospite: StatoOspite): string {
  if (ospite.top5_chiuso) return 'voto completo e chiuso'
  if (votoCompleto(ospite)) return 'voto completo'
  const { top5_scelti: n } = ospite
  return n ? `${n} ${n === 1 ? 'scelta' : 'scelte'} su 7` : 'nessuna scelta'
}

function statoDeiPiatti(ospite: StatoOspite, quanti: number): string {
  if (quanti && ospite.presente && ospite.fuori_piatti) return 'Non fa il Gioco della serata'
  const piatti = piattiDi(ospite, quanti)
  if (!piatti) return ''
  return piatti.scelti >= quanti ? 'Gioco completato' : `Gioco: ${piatti.scelti} ${piatti.scelti === 1 ? 'piatto' : 'piatti'} su ${quanti}`
}

interface Proprieta {
  api: Api
  edizione: MiaEdizione
  ospite: StatoOspite
  /** Quanti sono i piatti in gioco; 0 se il gioco non c'è. */
  piatti: number
  /** Vero da quando si svelano i punti della top 7, anche a punti finiti. */
  showIniziato: boolean
  rileggi: () => Promise<void>
}

/** Una riga dell'elenco: come va il suo voto e, a richiesta, che cosa può fare la regia. */
export function Ospite(proprieta: Proprieta) {
  const { api, ospite, piatti } = proprieta
  const deiPiatti = statoDeiPiatti(ospite, piatti)
  const id = useId()
  const [aperto, setAperto] = useState(false)
  const nome = ospite.nome
  const tasto = aperto ? 'Nascondi' : 'Gestisci'
  return (
    <li>
      <div className="ospite">
        <Ritratto api={api} persona={ospite} lato={48} />
        <div>
          <h3>{nome}</h3>
          <span>{ospite.presente ? 'Presente' : 'Da casa'}, {statoDelVoto(ospite)}</span>
          {deiPiatti && <span>{deiPiatti}</span>}
        </div>
        <button
          type="button" className="bottone testo" aria-expanded={aperto} aria-controls={id} aria-label={`${tasto} ${nome}`}
          onClick={() => setAperto(!aperto)}
        >
          {tasto}
        </button>
      </div>
      <div id={id} className="gestione" hidden={!aperto}>
        {aperto && <Gestione {...proprieta} />}
      </div>
    </li>
  )
}

const RIAPERTO = 'Voto riaperto.'

function Gestione(proprieta: Proprieta) {
  const { api, edizione, ospite, rileggi } = proprieta
  const [rinomina, setRinomina] = useState(false)
  const [esito, setEsito] = useState<string | null>(null)
  const { persona } = ospite
  const nome = ospite.nome
  if (rinomina) return <Rinomina {...proprieta} chiudi={() => setRinomina(false)} />
  return (
    <>
      {ospite.top5_chiuso && edizione.stato !== 'conclusa' && <Riapri {...proprieta} fatto={() => setEsito(RIAPERTO)} />}
      <button type="button" className="bottone contorno piccolo" onClick={() => setRinomina(true)}>Cambia nickname</button>
      <Conferma
        testo="Azzera il PIN" si="Sì, azzera" aspetto="bottone contorno piccolo"
        chiede={`Vuoi azzerare il PIN di ${nome}? Il suo telefono esce: rientra con il codice o il link e ne sceglie uno nuovo.`}
        azione={() => api.azzeraPin(persona)} rileggi={rileggi} fatto={() => setEsito('PIN azzerato.')}
      />
      {edizione.stato !== 'conclusa' && (
        <Conferma
          testo="Togli dalla serata" si="Sì, togli" aspetto="bottone contorno piccolo"
          chiede={`Vuoi togliere ${nome} da questa serata? Si perdono i suoi voti e le sue foto, e non si torna indietro.`}
          azione={() => api.rimuoviPartecipante(edizione.id, persona)} rileggi={rileggi}
        />
      )}
      {/* Se poi l'ospite richiude, non è più vero. */}
      {esito && !(esito === RIAPERTO && ospite.top5_chiuso) && <p className="nota" role="status">{esito}</p>}
    </>
  )
}

/** Per chi ha chiuso il voto per errore. */
function Riapri({ api, edizione, ospite, showIniziato, rileggi, fatto }: Proprieta & { fatto: () => void }) {
  if (showIniziato) return <p className="nota">Lo show è iniziato: per riaprire il suo voto premi prima «Annulla lo show e riapri la votazione».</p>
  if (!edizione.top5_aperta) return <p className="nota">Per riaprire il suo voto, prima riapri la votazione per tutti.</p>
  return (
    <Conferma
      testo="Riapri il voto" si="Sì, riapri" aspetto="bottone contorno piccolo"
      chiede={`Vuoi riaprire il voto di ${ospite.nome}? Le sue scelte restano e potrà cambiarle finché la votazione è aperta.`}
      azione={() => api.riapriVoto(edizione.id, ospite.persona, 'top5')} rileggi={rileggi} fatto={fatto}
    />
  )
}

function Rinomina({ api, ospite, rileggi, chiudi }: Proprieta & { chiudi: () => void }) {
  const [nickname, setNickname] = useState(ospite.nome)
  const nonVa = erroreNickname(nickname)
  const { occupato, errore, fai } = useAzione(rileggi)
  async function salva(evento: FormEvent) {
    evento.preventDefault()
    if (await fai(() => api.rinominaPersona(ospite.persona, nickname.trim()))) chiudi()
  }
  return (
    <form noValidate onSubmit={salva}>
      <Campo etichetta="Nickname" autoComplete="off" value={nickname} cambia={setNickname} errore={nonVa} />
      <p className="nota">Il PIN resta lo stesso. Per rientrare dovrà scrivere il nickname nuovo.</p>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
      <div className="scelta">
        <button type="submit" className="bottone piccolo" disabled={occupato || !!nonVa}>
          {occupato ? 'Salvo…' : 'Salva'}
        </button>
        <button type="button" className="bottone contorno piccolo" disabled={occupato} onClick={chiudi}>Annulla</button>
      </div>
    </form>
  )
}

/** Per chi sta per chiudere la votazione. */
export function chiRestaFuori(ospiti: StatoOspite[]): string {
  const incompleti = ospiti.filter((o) => !votoCompleto(o)).map((o) => o.nome)
  if (!ospiti.length) return 'Non è ancora entrato nessuno.'
  if (!incompleti.length) return 'Tutti hanno un voto completo.'
  if (incompleti.length === 1) return `${incompleti[0]} non ha un voto completo: resterebbe fuori dalla top 7.`
  return `Non hanno un voto completo e resterebbero fuori dalla top 7: ${incompleti.join(', ')}.`
}
