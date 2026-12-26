import { useId, useState, type FormEvent } from 'react'
import type { Api, MiaEdizione, StatoOspite } from '../api/tipi'
import { Campo } from '../ui/Campo'
import { Ritratto } from '../ui/Ritratto'
import { Conferma } from './Conferma'
import { spiega } from './testi'
import { useAzione } from './useAzione'

export const votoCompleto = ({ top5_scelti }: StatoOspite) => top5_scelti === 5

function statoDelVoto(ospite: StatoOspite): string {
  if (ospite.top5_chiuso) return 'voto completo e chiuso'
  if (votoCompleto(ospite)) return 'voto completo'
  const { top5_scelti: n } = ospite
  return n ? `${n} ${n === 1 ? 'scelta' : 'scelte'} su 5` : 'nessuna scelta'
}

interface Proprieta {
  api: Api
  edizione: MiaEdizione
  ospite: StatoOspite
  rileggi: () => Promise<void>
}

/** Una riga dell'elenco: come va il suo voto e, a richiesta, che cosa può fare la regia. */
export function Ospite({ api, edizione, ospite, rileggi }: Proprieta) {
  const id = useId()
  const [aperto, setAperto] = useState(false)
  const nome = `${ospite.nome} ${ospite.cognome}`
  const tasto = aperto ? 'Nascondi' : 'Gestisci'
  return (
    <li>
      <div className="ospite">
        <Ritratto api={api} persona={ospite} lato={48} />
        <div>
          <h3>{nome}</h3>
          <span>{ospite.presente ? 'Presente' : 'Da casa'}, {statoDelVoto(ospite)}</span>
        </div>
        <button
          type="button" className="bottone testo" aria-expanded={aperto} aria-controls={id} aria-label={`${tasto} ${nome}`}
          onClick={() => setAperto(!aperto)}
        >
          {tasto}
        </button>
      </div>
      <div id={id} className="gestione" hidden={!aperto}>
        {aperto && <Gestione {...{ api, edizione, ospite, rileggi }} />}
      </div>
    </li>
  )
}

function Gestione({ api, edizione, ospite, rileggi }: Proprieta) {
  const [rinomina, setRinomina] = useState(false)
  const [esito, setEsito] = useState<string | null>(null)
  const { persona, nome } = ospite
  if (rinomina) return <Rinomina {...{ api, edizione, ospite, rileggi }} chiudi={() => setRinomina(false)} />
  return (
    <>
      <button type="button" className="bottone contorno piccolo" onClick={() => setRinomina(true)}>Rinomina</button>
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
      {esito && <p className="nota" role="status">{esito}</p>}
    </>
  )
}

function Rinomina({ api, ospite, rileggi, chiudi }: Proprieta & { chiudi: () => void }) {
  const [nome, setNome] = useState(ospite.nome)
  const [cognome, setCognome] = useState(ospite.cognome)
  const { occupato, errore, fai } = useAzione(rileggi)
  async function salva(evento: FormEvent) {
    evento.preventDefault()
    if (await fai(() => api.rinominaPersona(ospite.persona, nome.trim(), cognome.trim()))) chiudi()
  }
  return (
    <form noValidate onSubmit={salva}>
      <Campo etichetta="Nome" autoComplete="off" maxLength={40} value={nome} cambia={setNome} />
      <Campo etichetta="Cognome" autoComplete="off" maxLength={40} value={cognome} cambia={setCognome} />
      <p className="nota">Il PIN resta lo stesso. Per rientrare dovrà scrivere il nome nuovo.</p>
      {errore && <p className="errore" role="alert">{spiega(errore)}.</p>}
      <div className="scelta">
        <button type="submit" className="bottone piccolo" disabled={occupato || !nome.trim() || !cognome.trim()}>
          {occupato ? 'Salvo…' : 'Salva il nome'}
        </button>
        <button type="button" className="bottone contorno piccolo" disabled={occupato} onClick={chiudi}>Annulla</button>
      </div>
    </form>
  )
}

/** Per chi sta per chiudere la votazione. */
export function chiRestaFuori(ospiti: StatoOspite[]): string {
  const incompleti = ospiti.filter((o) => !votoCompleto(o)).map((o) => `${o.nome} ${o.cognome}`)
  if (!ospiti.length) return 'Non è ancora entrato nessuno.'
  if (!incompleti.length) return 'Tutti hanno un voto completo.'
  if (incompleti.length === 1) return `${incompleti[0]} non ha un voto completo: resterebbe fuori dalla top 5.`
  return `Non hanno un voto completo e resterebbero fuori dalla top 5: ${incompleti.join(', ')}.`
}
