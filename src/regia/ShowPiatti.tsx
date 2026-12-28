import { useId } from 'react'
import type { Api, StatoOspite, VistaShow } from '../api/tipi'
import { spostamento, vittoria } from '../tv/commento'
import { Ritratto } from '../ui/Ritratto'
import { Conferma } from './Conferma'
import type { Schermata } from './sezioni'

// La parte del telecomando che riguarda il gioco dei piatti e l'unione delle classifiche: vedi Show.tsx.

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
    <section className="scheda" aria-label="Gioco dei piatti">
      <h2>Gioco dei piatti</h2>
      {!pronto && manca.length > 0 && <ul className="manca">{manca.map((testo, i) => <li key={i}>{testo}</li>)}</ul>}
      <div className="con-nota">
        <Conferma
          testo="Avvia il gioco dei piatti" si="Sì, avvia" aspetto="bottone largo" disabled={!pronto || occupato} descritto={id}
          chiede={`Vuoi avviare il gioco dei piatti? Le risposte si chiudono per tutti. ${chiNonHaRisposto(senza)}`}
          {...avvia}
        />
        <p id={id} className="nota">Premilo quando siete tutti davanti alla TV, prima o dopo lo show Eurovision.</p>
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
  premi: (azione: 'piatto' | 'svela' | 'prossimo') => Promise<void>
}

/** Il comando grande del momento: c'è solo se il database lo permette e se in TV c'è davvero quel gioco. */
export function ComandiPiatti({ vista: { azioni, piatti, finale }, occupato, premi }: ProprietaComandi) {
  const comando = (azione: Parameters<typeof premi>[0], testo: string) => (
    <button type="button" className="bottone largo principale" disabled={occupato} onClick={() => void premi(azione)}>{testo}</button>
  )
  if (piatti && azioni.includes('piatto')) return comando('piatto', piatti.numero ? 'Mostra il prossimo piatto' : 'Mostra il primo piatto')
  if (piatti && azioni.includes('svela')) return comando('svela', "Svela l'ingrediente")
  if (!finale || !azioni.includes('prossimo')) return null
  return (
    <>
      {comando('prossimo', 'Unisci il prossimo')}
      <p className="nota">{finale.mancanti === 1 ? 'Ne manca 1.' : `Ne mancano ${finale.mancanti}.`}</p>
    </>
  )
}

export function PiattiInTv({ piatti, finito }: { piatti: NonNullable<VistaShow['piatti']>; finito: boolean }) {
  const { numero, totale, nome, misterioso, indovinato, classifica } = piatti
  if (!numero) return <p>Arriva il primo piatto.</p>
  return (
    <>
      <div className="chi">
        <div>
          <strong>{nome}</strong>
          <span>Piatto {numero} di {totale}</span>
          {misterioso !== null && <span>Era: {misterioso}. {chiHaIndovinato(indovinato.map((p) => p.nome))}</span>}
        </div>
      </div>
      {finito && classifica.length > 0 && <p>Dopo l'ultimo piatto arriva la classifica. {vittoria(classifica)}</p>}
    </>
  )
}

function chiHaIndovinato(nomi: string[]): string {
  if (!nomi.length) return "Nessuno l'ha indovinato."
  if (nomi.length === 1) return `L'ha indovinato ${nomi[0]}.`
  return `L'hanno indovinato ${nomi.slice(0, -1).join(', ')} e ${nomi.at(-1)}.`
}

export function UnioneInTv({ api, finale, conclusa }: { api: Api; finale: NonNullable<VistaShow['finale']>; conclusa: boolean }) {
  const { righe, mancanti } = finale
  const corrente = conclusa ? undefined : righe.find((r) => r.id === finale.corrente)
  return (
    <>
      {corrente && (
        <div className="chi">
          <Ritratto api={api} persona={corrente} lato={56} />
          <div>
            <strong>{corrente.nome}</strong>
            <span>
              {corrente.puntiTop5 === null
                ? `${corrente.punti} punti.`
                : `${corrente.puntiTop5} + ${corrente.puntiGioco2} = ${corrente.punti}. ${spostamento(corrente)}.`}
            </span>
          </div>
        </div>
      )}
      {!corrente && mancanti > 0 && <p>La classifica Eurovision di chi è alla festa.</p>}
      {!mancanti && righe.length > 0 && <p>{conclusa ? 'Il podio.' : "Dopo l'ultimo arriva il podio."} {vittoria(righe, true)}</p>}
    </>
  )
}

/** Che cosa toglie «Indietro» in questi due momenti. */
export function annullaPiatti({ piatti, finale }: VistaShow): string | null {
  if (finale) {
    const corrente = finale.righe.find((r) => r.id === finale.corrente)
    return corrente ? `Indietro toglie dalla somma i punti dei piatti di ${corrente.nome}.` : "Indietro annulla l'unione delle classifiche."
  }
  if (!piatti) return null
  if (!piatti.numero) return "Indietro annulla l'avvio del gioco dei piatti. Le risposte restano chiuse: si riaprono in Piatti."
  return piatti.misterioso === null
    ? `Indietro toglie dalla TV il piatto «${piatti.nome}».`
    : `Indietro copre di nuovo l'ingrediente di «${piatti.nome}».`
}
