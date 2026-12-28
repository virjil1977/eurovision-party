import { useId } from 'react'
import type { StatoOspite, VistaShow } from '../api/tipi'
import { vittoria } from '../tv/commento'
import { Conferma } from './Conferma'
import type { Schermata } from './sezioni'

// La parte del telecomando che riguarda il Gioco della serata: vedi Show.tsx.

interface ProprietaAvvio {
  edizione: Schermata['edizione']
  ospiti: StatoOspite[]
  pronto: boolean
  /** Un altro comando sta lavorando. */
  occupato: boolean
  avvia: { azione: () => Promise<unknown>; rileggi: () => Promise<unknown> }
}

export function AvvioPiatti({ edizione, ospiti, pronto, occupato, avvia }: ProprietaAvvio) {
  const id = useId()
  const presenti = ospiti.filter((o) => o.presente && !o.fuori_piatti)
  const senza = presenti.filter((o) => !o.piatti_scelti).map((o) => o.nome)
  const manca = [
    edizione.stato !== 'in_corso' && <>Metti la serata in corso, in <a href="#/regia/prepara">Prepara</a>.</>,
    senza.length === presenti.length && <>Nessuno ha ancora risposto.</>,
  ].filter(Boolean)
  return (
    <section className="scheda" aria-label={edizione.nome_gioco2}>
      <h2>{edizione.nome_gioco2}</h2>
      {!pronto && manca.length > 0 && <ul className="manca">{manca.map((testo, i) => <li key={i}>{testo}</li>)}</ul>}
      <div className="con-nota">
        <Conferma
          testo={`Avvia «${edizione.nome_gioco2}»`} si="Sì, avvia" aspetto="bottone largo" disabled={!pronto || occupato} descritto={id}
          chiede={`Vuoi avviare «${edizione.nome_gioco2}»? Le risposte si chiudono per tutti. ${chiNonHaRisposto(senza)}`}
          {...avvia}
        />
        <p id={id} className="nota">In TV si parte dalla classifica Eurovision, con i soli ospiti in gioco. Prima lascia vedere il podio e la classifica generale.</p>
      </div>
    </section>
  )
}

function chiNonHaRisposto(nomi: string[]): string {
  if (!nomi.length) return 'Tutti hanno risposto almeno a un piatto.'
  if (nomi.length === 1) return `${nomi[0]} non ha risposto a nessun piatto.`
  return `Non hanno risposto a nessun piatto: ${nomi.join(', ')}.`
}

interface ProprietaComandi {
  vista: VistaShow
  occupato: boolean
  premi: (azione: 'piatto' | 'svela') => Promise<void>
}

/** Il comando grande del momento: c'è solo se il database lo permette e se in TV c'è davvero quel gioco. */
export function ComandiPiatti({ vista: { azioni, piatti }, occupato, premi }: ProprietaComandi) {
  const comando = (azione: Parameters<typeof premi>[0], testo: string) => (
    <button type="button" className="bottone largo principale" disabled={occupato} onClick={() => void premi(azione)}>{testo}</button>
  )
  if (piatti && azioni.includes('piatto')) return comando('piatto', piatti.numero ? 'Mostra il prossimo piatto' : 'Mostra il primo piatto')
  if (piatti && azioni.includes('svela')) return comando('svela', "Svela l'ingrediente")
  return null
}

export function PiattiInTv({ piatti, finito, conclusa }: { piatti: NonNullable<VistaShow['piatti']>; finito: boolean; conclusa: boolean }) {
  const { numero, totale, nome, misterioso, indovinato, classifica } = piatti
  if (!numero) return <p>La classifica Eurovision, con i soli ospiti in gioco.</p>
  return (
    <>
      <div className="chi">
        <div>
          <strong>{nome}</strong>
          <span>Piatto {numero} di {totale}</span>
          {misterioso !== null && <span>Era: {misterioso}. {chiHaIndovinato(indovinato.map((p) => p.nome))}</span>}
        </div>
      </div>
      {finito && classifica.length > 0 && <p>{conclusa ? 'Il podio della serata.' : "Dopo l'ultimo piatto arriva il podio della serata."} {vittoria(classifica, true)}</p>}
    </>
  )
}

function chiHaIndovinato(nomi: string[]): string {
  if (!nomi.length) return "Nessuno l'ha indovinato."
  if (nomi.length === 1) return `L'ha indovinato ${nomi[0]}.`
  return `L'hanno indovinato ${nomi.slice(0, -1).join(', ')} e ${nomi.at(-1)}.`
}

/** Che cosa toglie «Indietro» durante il gioco. */
export function annullaPiatti({ piatti }: VistaShow): string | null {
  if (!piatti) return null
  if (!piatti.numero) return "Indietro annulla l'avvio del gioco. Le risposte restano chiuse: si riaprono in Gioco."
  return piatti.misterioso === null
    ? `Indietro toglie dalla TV il piatto «${piatti.nome}».`
    : `Indietro copre di nuovo l'ingrediente di «${piatti.nome}».`
}
