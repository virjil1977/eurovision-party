import { ErroreApi } from '../lib/errori'
import { POSTI, PUNTI } from '../lib/punti'
import type { StatoFinto } from './finta'
import type { AzioneShow, Edizione, Gioco, InClassifica, Mini, RigaUnione, VistaShow, Voto } from './tipi'

// Lo show in memoria, come in 003_show.sql e 012_piatti.sql: stesse azioni permesse, versioni, punti e parità.
// tests/sql/finta.test.ts lo confronta con il database.

type Passo = { azione: AzioneShow; persona?: string; piatto?: string }
export interface ShowFinto {
  versione: number
  passi: Passo[]
}

const no = (codice: string): never => {
  throw new ErroreApi(codice)
}

/** Il gioco a cui appartiene un passo; «indietro» e «ricomincia» non ne lasciano. */
const giocoDi = ({ azione }: Passo): Gioco | 'finale' =>
  ['avvia_top5', 'scegli', 'mostra'].includes(azione) ? 'top5' : ['avvia_piatti', 'piatto', 'svela'].includes(azione) ? 'piatti' : 'finale'

export const votoDi = (stato: StatoFinto, ed: string, chi: string): Voto =>
  (chi === stato.io ? stato.voti[ed] : stato.votiAltrui[ed]?.[chi]) ?? []

const showDi = (stato: StatoFinto, ed: string): ShowFinto => stato.show[ed] ?? { versione: 0, passi: [] }

/** Conta che il passo ci sia, non a che punto è lo show: vale anche a gioco finito o escluso. */
export const iniziato = (stato: StatoFinto, ed: string, azione: `avvia_${Gioco | 'finale'}`) =>
  showDi(stato, ed).passi.some((p) => p.azione === azione)

// Punteggi --------------------------------------------------------------

export const puntiPosto = (stato: StatoFinto, ed: string, posto: number, canzone: string | null) =>
  canzone === stato.ufficiali[ed]?.[posto - 1] ? PUNTI[posto - 1]! : 0

const partecipanti = (stato: StatoFinto, ed: string) => stato.partecipazioni.filter((p) => p.edizione === ed)
const postoFra = (punti: number, tutti: number[]) => 1 + tutti.filter((altri) => altri > punti).length

/** Solo voti completi. */
function puntiTop5(stato: StatoFinto, ed: string): Map<string, number> {
  const punti = new Map<string, number>()
  for (const { persona } of partecipanti(stato, ed)) {
    const voto = votoDi(stato, ed, persona)
    if (voto.filter(Boolean).length !== POSTI) continue
    punti.set(persona, voto.reduce((somma, canzone, i) => somma + puntiPosto(stato, ed, i + 1, canzone), 0))
  }
  return punti
}

/** Chi è alla festa e ha risposto almeno a un piatto, con i punti dei soli piatti in `contano`. */
function puntiPiatti(stato: StatoFinto, { id: ed, punti_piatto }: Edizione, contano?: string[]): Map<string, number> {
  const piatti = stato.piatti[ed] ?? []
  return new Map(partecipanti(stato, ed).flatMap(({ persona, presente, fuori_piatti }) => {
    const sue = stato.risposte[ed]?.[persona] ?? {}
    if (!presente || fuori_piatti || !piatti.some((p) => sue[p.id])) return []
    const giuste = piatti.filter((p) => sue[p.id] === p.giusta && (!contano || contano.includes(p.id)))
    return [[persona, giuste.length * punti_piatto] as const]
  }))
}

/**
 * Come private.classifica(): gioco non fatto 0, gioco escluso null; solo i presenti che ne hanno fatto almeno uno e,
 * se ci sono i piatti, non sono fuori da quel gioco.
 */
function classifica(stato: StatoFinto, edizione: Edizione) {
  const top5 = edizione.top5_esclusa ? null : puntiTop5(stato, edizione.id)
  const piatti = edizione.piatti_esclusa ? null : puntiPiatti(stato, edizione)
  return partecipanti(stato, edizione.id)
    .filter(({ persona, presente, fuori_piatti }) => presente && !(piatti && fuori_piatti) && (top5?.has(persona) || piatti?.has(persona)))
    .map(({ persona }) => ({
      persona, puntiTop5: top5 && (top5.get(persona) ?? 0), puntiGioco2: piatti && (piatti.get(persona) ?? 0),
    }))
}

/** L'unione dei due giochi: ogni «prossimo» unisce una persona, scritta nel passo. */
function unione(stato: StatoFinto, edizione: Edizione, passi: Passo[]) {
  const righe = classifica(stato, edizione)
  const partenze = righe.map((r) => r.puntiTop5 ?? 0)
  return righe.map((r, i) => ({
    ...r, partenza: postoFra(partenze[i]!, partenze),
    unito: edizione.stato === 'conclusa' || passi.some((p) => p.azione === 'prossimo' && p.persona === r.persona),
  }))
}

// Stato -----------------------------------------------------------------

function statoShow(stato: StatoFinto, ed: string) {
  const edizione = stato.edizioni.find((e) => e.id === ed) ?? no('dati_non_validi')
  const { top5_esclusa, piatti_esclusa } = edizione
  const { versione, passi } = showDi(stato, ed)
  const escluso = (p: Passo) => (giocoDi(p) === 'top5' && top5_esclusa) || (giocoDi(p) === 'piatti' && piatti_esclusa)
  // I passi dei giochi esclusi restano, ma non contano.
  const contano = passi.filter((p) => !escluso(p))
  const ultimo = contano.at(-1)
  const votanti = [...puntiTop5(stato, ed).keys()]
  const svelati = passi.flatMap((p) => (p.azione === 'mostra' ? [p.persona!] : []))
  const piatti = stato.piatti[ed] ?? []
  const piattiSvelati = passi.flatMap((p) => (p.azione === 'svela' ? [p.piatto!] : []))
  const conTop5 = iniziato(stato, ed, 'avvia_top5')
  const conPiatti = iniziato(stato, ed, 'avvia_piatti')
  const top5Finito = conTop5 && votanti.every((chi) => svelati.includes(chi))
  const piattiFinito = conPiatti && piatti.every((p) => piattiSvelati.includes(p.id))
  const aMeta: Gioco | null =
    conTop5 && !top5Finito && !top5_esclusa ? 'top5' : conPiatti && !piattiFinito && !piatti_esclusa ? 'piatti' : null
  const fase: VistaShow['fase'] = ultimo ? giocoDi(ultimo) : 'fermo'
  const libero = edizione.stato === 'in_corso' && !aMeta && fase !== 'finale'
  const permesse: [AzioneShow, boolean][] = [
    ['avvia_top5', libero && !conTop5 && !top5_esclusa && votanti.length > 0 && !!stato.ufficiali[ed]],
    ['scegli', aMeta === 'top5' && ultimo?.azione !== 'scegli'],
    ['mostra', aMeta === 'top5' && ultimo?.azione === 'scegli'],
    ['avvia_piatti', libero && !conPiatti && !piatti_esclusa && puntiPiatti(stato, edizione).size > 0],
    ['piatto', aMeta === 'piatti' && ultimo?.azione !== 'piatto'],
    ['svela', aMeta === 'piatti' && ultimo?.azione === 'piatto'],
    ['avvia_finale', libero && !piatti_esclusa && piattiFinito && (top5_esclusa || top5Finito)],
    ['prossimo', fase === 'finale' && unione(stato, edizione, passi).some((r) => !r.unito)],
    ['indietro', fase !== 'fermo'],
    ['ricomincia', !!aMeta || (fase === 'finale' && ultimo?.azione === 'prossimo')],
  ]
  return {
    edizione, versione, passi, escluso, contano, ultimo, votanti, svelati, piatti, piattiSvelati, top5Finito, piattiFinito, aMeta, fase,
    azioni: edizione.stato === 'conclusa' ? [] : permesse.flatMap(([azione, si]) => (si ? [azione] : [])),
  }
}
type StatoShow = ReturnType<typeof statoShow>

// Vista -----------------------------------------------------------------

const perNome = (a: Mini, b: Mini) => a.nome.localeCompare(b.nome)
const perPosto = (a: InClassifica, b: InClassifica) => a.posto - b.posto || perNome(a, b)

function mini(stato: StatoFinto, ed: string, chi: string): Mini {
  const { id, nome, foto } = stato.persone.find((p) => p.id === chi)!
  return { id, nome, foto, presente: partecipanti(stato, ed).some((p) => p.persona === chi && p.presente) }
}

function inClassifica(stato: StatoFinto, ed: string, punti: Map<string, number>): InClassifica[] {
  const tutti = [...punti.values()]
  return [...punti].map(([chi, suoi]) => ({ ...mini(stato, ed, chi), punti: suoi, posto: postoFra(suoi, tutti) })).sort(perPosto)
}

function vistaTop5(stato: StatoFinto, ed: string, s: StatoShow): VistaShow['top5'] {
  const punti = puntiTop5(stato, ed)
  const corrente = s.passi.filter((p) => p.azione === 'scegli').at(-1)?.persona
  const svelato = corrente !== undefined && s.svelati.includes(corrente)
  return {
    corrente: corrente === undefined ? null : {
      ...mini(stato, ed, corrente),
      pronostici: votoDi(stato, ed, corrente).map((canzone, i) => ({
        posto: i + 1,
        paese: stato.canzoni[ed]!.find((c) => c.id === canzone)!.paese,
        punti: svelato ? puntiPosto(stato, ed, i + 1, canzone) : null,
      })),
      totale: svelato ? punti.get(corrente)! : null,
    },
    // Il posto è fra i soli svelati, come nel database.
    classifica: inClassifica(stato, ed, new Map(s.svelati.map((chi) => [chi, punti.get(chi)!]))),
    restanti: s.votanti.filter((chi) => chi !== corrente && !s.svelati.includes(chi)).map((chi) => mini(stato, ed, chi)).sort(perNome),
  }
}

function vistaPiatti(stato: StatoFinto, ed: string, s: StatoShow): VistaShow['piatti'] {
  const mostrati = s.passi.filter((p) => p.azione === 'piatto')
  const piatto = s.piatti.find((p) => p.id === mostrati.at(-1)?.piatto)
  const svelato = !!piatto && s.piattiSvelati.includes(piatto.id)
  return {
    numero: mostrati.length,
    totale: s.piatti.length,
    nome: piatto?.nome ?? '',
    immagine: piatto?.immagine ?? null,
    opzioni: piatto?.opzioni.map((o) => o.testo) ?? [],
    misterioso: svelato ? piatto.opzioni.find((o) => o.id === piatto.giusta)!.testo : null,
    indovinato: !svelato ? [] : partecipanti(stato, ed)
      .filter((p) => p.presente && !p.fuori_piatti && stato.risposte[ed]?.[p.persona]?.[piatto.id] === piatto.giusta)
      .map((p) => mini(stato, ed, p.persona)).sort(perNome),
    classifica: inClassifica(stato, ed, puntiPiatti(stato, s.edizione, s.piattiSvelati)),
  }
}

function vistaFinale(stato: StatoFinto, ed: string, s: StatoShow): VistaShow['finale'] {
  const righe = unione(stato, s.edizione, s.passi)
  const punti = righe.map((r) => (r.puntiTop5 ?? 0) + (r.unito ? r.puntiGioco2 ?? 0 : 0))
  return {
    righe: righe.map(({ persona, puntiGioco2, ...r }, i): RigaUnione => ({
      ...mini(stato, ed, persona), ...r, puntiGioco2: r.unito ? puntiGioco2 : null, punti: punti[i]!, posto: postoFra(punti[i]!, punti),
    })).sort(perPosto),
    corrente: s.contano.at(-1)?.persona ?? null,
    mancanti: righe.filter((r) => !r.unito).length,
  }
}

/** La vista della regia. */
export function vistaFinta(stato: StatoFinto, ed: string): VistaShow {
  const s = statoShow(stato, ed)
  const { versione, fase, azioni, top5Finito, piattiFinito } = s
  return {
    versione, fase, azioni, top5Finito, piattiFinito,
    ...(fase === 'top5' && { top5: vistaTop5(stato, ed, s) }),
    ...(fase === 'piatti' && { piatti: vistaPiatti(stato, ed, s) }),
    ...(fase === 'finale' && { finale: vistaFinale(stato, ed, s) }),
  }
}

/** Ciò che ne riceve chi partecipa: senza le azioni e senza i nomi ancora da svelare. */
export function vistaOspiteFinta(stato: StatoFinto, ed: string): VistaShow {
  const vista = vistaFinta(stato, ed)
  return { ...vista, azioni: [], ...(vista.top5 && { top5: { ...vista.top5, restanti: [] } }) }
}

// Azioni ----------------------------------------------------------------

/** Salva i passi e aggiorna ciò che vedono i telefoni. */
function scrivi(stato: StatoFinto, ed: string, passi: Passo[]) {
  stato.show[ed] = { versione: showDi(stato, ed).versione + 1, passi }
  const { edizione, fase, aMeta, piattiFinito } = statoShow(stato, ed)
  edizione.in_rivelazione = fase === 'finale' ? 'finale' : aMeta
  edizione.piatti_svelati = piattiFinito
}

/** Il passo nuovo, con la persona o il piatto a cui tocca. */
function passoNuovo(stato: StatoFinto, s: StatoShow, azione: AzioneShow, persona?: string): Passo {
  if (azione === 'scegli') {
    if (!persona || !s.votanti.includes(persona) || s.svelati.includes(persona)) no('dati_non_validi')
    return { azione, persona }
  }
  if (azione === 'mostra') return { azione, persona: s.ultimo!.persona }
  if (azione === 'piatto') return { azione, piatto: s.piatti.find((p) => !s.piattiSvelati.includes(p.id))!.id }
  if (azione === 'svela') return { azione, piatto: s.ultimo!.piatto }
  if (azione === 'prossimo') {
    // Dall'ultimo al primo della partenza.
    const nome = (chi: string) => stato.persone.find((p) => p.id === chi)!.nome
    const [tocca] = unione(stato, s.edizione, s.passi).filter((r) => !r.unito)
      .sort((a, b) => b.partenza - a.partenza || nome(b.persona).localeCompare(nome(a.persona)))
    return { azione, persona: tocca!.persona }
  }
  if (azione === 'avvia_top5') s.edizione.top5_aperta = false
  if (azione === 'avvia_piatti') s.edizione.piatti_aperta = false
  return { azione }
}

export function azioneFinta(stato: StatoFinto, ed: string, versione: number, azione: AzioneShow, persona?: string): VistaShow {
  const s = statoShow(stato, ed)
  if (s.edizione.stato === 'conclusa') no('edizione_conclusa')
  if (versione !== s.versione) return vistaFinta(stato, ed)
  if (!s.azioni.includes(azione)) no('azione_non_permessa')

  const gioco = s.aMeta ?? s.fase
  const contano = azione === 'indietro' ? s.contano.slice(0, -1)
    : azione === 'ricomincia' ? s.contano.filter((p) => giocoDi(p) !== gioco || p.azione === `avvia_${gioco}`)
    : [...s.contano, passoNuovo(stato, s, azione, persona)]
  scrivi(stato, ed, [...s.passi.filter(s.escluso), ...contano])
  return vistaFinta(stato, ed)
}

/** Come escludi_gioco(): riammessi, i piatti si riaprono da soli; la top 7 si riapre a mano. */
export function escludiFinta(stato: StatoFinto, edizione: Edizione, gioco: Gioco, escluso: boolean) {
  const ed = edizione.id
  if (iniziato(stato, ed, 'avvia_finale')) no('show_iniziato')
  if (escluso === (gioco === 'top5' ? edizione.top5_esclusa : edizione.piatti_esclusa)) return
  const { passi, aMeta, top5Finito, piattiFinito } = statoShow(stato, ed)
  // Un gioco escluso a metà riprende da dov'era: i suoi passi tornano in fondo.
  const riprende = !escluso && iniziato(stato, ed, `avvia_${gioco}`) && !(gioco === 'top5' ? top5Finito : piattiFinito)
  if (riprende && aMeta) no('show_iniziato')

  if (gioco === 'top5') Object.assign(edizione, { top5_esclusa: escluso, top5_aperta: false })
  else Object.assign(edizione, { piatti_esclusa: escluso, piatti_aperta: !escluso && !iniziato(stato, ed, 'avvia_piatti') })
  if (!passi.length) return
  const suoi = (p: Passo) => giocoDi(p) === gioco
  scrivi(stato, ed, riprende ? [...passi.filter((p) => !suoi(p)), ...passi.filter(suoi)] : passi)
}

/** I passi di chi viene tolto dalla serata se ne vanno con i suoi voti. */
export function togliPassi(stato: StatoFinto, ed: string, chi: string) {
  if (stato.show[ed]) scrivi(stato, ed, stato.show[ed].passi.filter((p) => p.persona !== chi))
}

/** Come salva_edizione(): con i piatti il totale e il posto sono dei soli presenti, il podio Eurovision è di tutti. */
export function salvaFinta(stato: StatoFinto, ed: string) {
  const { edizione, top5Finito, fase, azioni } = statoShow(stato, ed)
  if (edizione.stato === 'conclusa') no('edizione_conclusa')
  const { top5_esclusa, piatti_esclusa } = edizione
  if (!(piatti_esclusa ? top5Finito && !top5_esclusa : fase === 'finale' && !azioni.includes('prossimo'))) no('show_non_finito')
  const top5 = top5_esclusa ? new Map<string, number>() : puntiTop5(stato, ed)
  const serata = new Map(piatti_esclusa ? [] : classifica(stato, edizione).map((r) =>
    [r.persona, { gioco2: r.puntiGioco2!, totale: r.puntiGioco2! + (r.puntiTop5 ?? 0) }]))
  const totali = [...serata.values()].map((r) => r.totale)
  stato.risultati[ed] = partecipanti(stato, ed).map(({ persona, presente }) => {
    const { nome, foto } = stato.persone.find((p) => p.id === persona)!
    const punti = top5.get(persona) ?? null
    const sua = serata.get(persona)
    return {
      persona, nome, foto, presente,
      punti_top5: punti ?? (sua && !top5_esclusa ? 0 : null),
      posto_top5: punti === null ? null : postoFra(punti, [...top5.values()]),
      punti_gioco2: sua?.gioco2 ?? null, nome_gioco2: piatti_esclusa ? null : edizione.nome_gioco2,
      totale: sua?.totale ?? null, posto: sua ? postoFra(sua.totale, totali) : null,
    }
  })
  edizione.stato = 'conclusa'
  edizione.in_rivelazione = null
}
