import { ErroreApi } from '../lib/errori'
import { PUNTI } from '../lib/punti'
import type { StatoFinto } from './finta'
import type { AzioneShow, InClassifica, Mini, VistaShow, Voto } from './tipi'

// Lo show della top 5 in memoria, come in 003_show.sql: stesse azioni permesse, versioni, punti e parità.
// tests/sql/finta.test.ts lo confronta con il database. Piatti e finale non ci sono: qui nessuno vota i piatti.

export interface ShowFinto {
  versione: number
  passi: { azione: AzioneShow; persona?: string }[]
}

const no = (codice: string): never => {
  throw new ErroreApi(codice)
}

export const votoDi = (stato: StatoFinto, ed: string, chi: string): Voto =>
  (chi === stato.io ? stato.voti[ed] : stato.votiAltrui[ed]?.[chi]) ?? []

const showDi = (stato: StatoFinto, ed: string): ShowFinto => stato.show[ed] ?? { versione: 0, passi: [] }

export const top5Iniziata = (stato: StatoFinto, ed: string) =>
  showDi(stato, ed).passi.some((p) => p.azione === 'avvia_top5')

export const puntiPosto = (stato: StatoFinto, ed: string, posto: number, canzone: string | null) =>
  canzone === stato.ufficiali[ed]?.[posto - 1] ? PUNTI[posto - 1]! : 0

/** Solo voti completi. */
function puntiTop5(stato: StatoFinto, ed: string): Map<string, number> {
  const punti = new Map<string, number>()
  for (const { edizione, persona } of stato.partecipazioni) {
    const voto = votoDi(stato, ed, persona)
    if (edizione !== ed || voto.filter(Boolean).length !== 5) continue
    punti.set(persona, voto.reduce((somma, canzone, i) => somma + puntiPosto(stato, ed, i + 1, canzone), 0))
  }
  return punti
}

function statoShow(stato: StatoFinto, ed: string) {
  const edizione = stato.edizioni.find((e) => e.id === ed) ?? no('dati_non_validi')
  const { versione, passi } = showDi(stato, ed)
  const votanti = [...puntiTop5(stato, ed).keys()]
  const svelati = passi.flatMap((p) => (p.azione === 'mostra' ? [p.persona!] : []))
  const avviata = top5Iniziata(stato, ed)
  const finito = avviata && votanti.every((chi) => svelati.includes(chi))
  const aMeta = avviata && !finito && !edizione.top5_esclusa
  const ultimo = passi.at(-1)?.azione
  const permesse: [AzioneShow, boolean][] = [
    ['avvia_top5', edizione.stato === 'in_corso' && !avviata && !edizione.top5_esclusa && votanti.length > 0 && !!stato.ufficiali[ed]],
    ['scegli', aMeta && ultimo !== 'scegli'],
    ['mostra', aMeta && ultimo === 'scegli'],
    ['indietro', avviata && !edizione.top5_esclusa],
    ['ricomincia', aMeta],
  ]
  return {
    edizione, versione, passi, votanti, svelati, finito, aMeta,
    fase: avviata && !edizione.top5_esclusa ? ('top5' as const) : ('fermo' as const),
    azioni: edizione.stato === 'conclusa' ? [] : permesse.flatMap(([azione, si]) => (si ? [azione] : [])),
  }
}

/** La vista della regia. */
export function vistaFinta(stato: StatoFinto, ed: string): VistaShow {
  const s = statoShow(stato, ed)
  const vista: VistaShow = { versione: s.versione, fase: s.fase, azioni: s.azioni, top5Finito: s.finito, piattiFinito: false }
  if (s.fase !== 'top5') return vista

  const mini = (chi: string): Mini => {
    const { id, nome, cognome, nickname, foto } = stato.persone.find((p) => p.id === chi)!
    return { id, nome, cognome, nickname, foto, presente: stato.partecipazioni.some((p) => p.edizione === ed && p.persona === chi && p.presente) }
  }
  const perNome = (a: Mini, b: Mini) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome)
  const punti = puntiTop5(stato, ed)
  // Il posto è fra i soli svelati, come nel database.
  const classifica = s.svelati
    .map((chi): InClassifica => ({
      ...mini(chi), punti: punti.get(chi)!, posto: 1 + s.svelati.filter((altro) => punti.get(altro)! > punti.get(chi)!).length,
    }))
    .sort((a, b) => a.posto - b.posto || perNome(a, b))
  const corrente = s.passi.filter((p) => p.azione === 'scegli').at(-1)?.persona
  const svelato = corrente !== undefined && s.svelati.includes(corrente)
  return {
    ...vista,
    top5: {
      corrente: corrente === undefined ? null : {
        ...mini(corrente),
        pronostici: votoDi(stato, ed, corrente).map((canzone, i) => ({
          posto: i + 1,
          paese: stato.canzoni[ed]!.find((c) => c.id === canzone)!.paese,
          punti: svelato ? puntiPosto(stato, ed, i + 1, canzone) : null,
        })),
        totale: svelato ? punti.get(corrente)! : null,
      },
      classifica,
      restanti: s.votanti.filter((chi) => chi !== corrente && !s.svelati.includes(chi)).map(mini).sort(perNome),
    },
  }
}

/** Ciò che ne riceve chi partecipa: senza le azioni e senza i nomi ancora da svelare. */
export function vistaOspiteFinta(stato: StatoFinto, ed: string): VistaShow {
  const vista = vistaFinta(stato, ed)
  return { ...vista, azioni: [], ...(vista.top5 && { top5: { ...vista.top5, restanti: [] } }) }
}

/** Salva i passi e aggiorna ciò che vedono i telefoni. */
function scrivi(stato: StatoFinto, ed: string, passi: ShowFinto['passi']) {
  stato.show[ed] = { versione: showDi(stato, ed).versione + 1, passi }
  const { edizione, aMeta } = statoShow(stato, ed)
  edizione.in_rivelazione = aMeta ? 'top5' : null
}

export function azioneFinta(stato: StatoFinto, ed: string, versione: number, azione: AzioneShow, persona?: string): VistaShow {
  const s = statoShow(stato, ed)
  if (s.edizione.stato === 'conclusa') no('edizione_conclusa')
  if (versione !== s.versione) return vistaFinta(stato, ed)
  if (!s.azioni.includes(azione)) no('azione_non_permessa')

  if (azione === 'indietro') scrivi(stato, ed, s.passi.slice(0, -1))
  else if (azione === 'ricomincia') scrivi(stato, ed, s.passi.filter((p) => p.azione === 'avvia_top5'))
  else if (azione === 'scegli') {
    if (!persona || !s.votanti.includes(persona) || s.svelati.includes(persona)) no('dati_non_validi')
    scrivi(stato, ed, [...s.passi, { azione, persona }])
  } else if (azione === 'mostra') scrivi(stato, ed, [...s.passi, { azione, persona: s.passi.at(-1)!.persona }])
  else {
    s.edizione.top5_aperta = false
    scrivi(stato, ed, [...s.passi, { azione }])
  }
  return vistaFinta(stato, ed)
}

/** I passi di chi viene tolto dalla serata se ne vanno con i suoi voti. */
export function togliPassi(stato: StatoFinto, ed: string, chi: string) {
  if (stato.show[ed]) scrivi(stato, ed, stato.show[ed].passi.filter((p) => p.persona !== chi))
}

/** Come salva_edizione() con il gioco dell'anno escluso. */
export function salvaFinta(stato: StatoFinto, ed: string) {
  const { edizione, finito } = statoShow(stato, ed)
  if (edizione.stato === 'conclusa') no('edizione_conclusa')
  if (!finito || edizione.top5_esclusa) no('show_non_finito')
  const classifica = vistaFinta(stato, ed).top5!.classifica
  stato.risultati[ed] = stato.partecipazioni.filter((p) => p.edizione === ed).map(({ persona, presente }) => {
    const { nome, cognome, nickname, foto } = stato.persone.find((p) => p.id === persona)!
    const riga = classifica.find((r) => r.id === persona)
    return {
      persona, nome, cognome, nickname, foto, presente,
      punti_top5: riga?.punti ?? null, posto_top5: riga?.posto ?? null,
      punti_gioco2: null, nome_gioco2: null, totale: null, posto: null,
    }
  })
  edizione.stato = 'conclusa'
  edizione.in_rivelazione = null
}
