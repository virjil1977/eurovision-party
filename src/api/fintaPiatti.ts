import { ErroreApi } from '../lib/errori'
import { conservaFile, type StatoFinto } from './finta'
import { iniziato } from './fintaShow'
import type { Api, Edizione, Piatto, Risposte } from './tipi'

// I piatti e le risposte in memoria, con le stesse regole di 012_piatti.sql.

/** `giusta` è l'opzione dell'ingrediente misterioso: non esce mai da piattiLetti(). */
export type PiattoFinto = Piatto & { giusta: string }

const QUANTE = 5
const MASSIMO = 10

const no = (codice: string): never => {
  throw new ErroreApi(codice)
}
const pulisci = (testo: string) => testo.trim().replace(/\s+/g, ' ')
/** Come private.chiave_nome(): due ingredienti che si confonderebbero sono lo stesso. */
const chiave = (testo: string) =>
  pulisci(testo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘ʼ`´′]/g, "'"))
// A caso e non in fila: le schede che si dividono una serata contano ognuna per sé.
const nuovoId = (tipo: string) => `${tipo}-${Math.random().toString(36).slice(2, 12)}`

function mescola<T>(cose: T[]): T[] {
  return cose.map((cosa) => ({ cosa, caso: Math.random() })).sort((a, b) => a.caso - b.caso).map(({ cosa }) => cosa)
}

/** L'edizione e il piatto. */
export function trovaPiatto(stato: StatoFinto, id: string): [string, PiattoFinto] | undefined {
  for (const [ed, piatti] of Object.entries(stato.piatti)) {
    const piatto = piatti.find((p) => p.id === id)
    if (piatto) return [ed, piatto]
  }
}

export const piattiLetti = (stato: StatoFinto, ed: string): Piatto[] =>
  (stato.piatti[ed] ?? []).map(({ giusta: _, ...piatto }) => structuredClone(piatto))

export const soluzioniDi = (stato: StatoFinto, ed: string): Risposte =>
  Object.fromEntries((stato.piatti[ed] ?? []).map((p) => [p.id, p.giusta]))

type MetodiPiatti = 'salvaPiatto' | 'eliminaPiatto' | 'ordinaPiatti' | 'caricaFotoPiatto' | 'togliFotoPiatto'

/**
 * Ciò che la regia fa sui piatti; `daCambiare` controlla che sia lei e che la serata non sia conclusa.
 * Senza avvisa(): anche nel database i piatti non passano dalla diretta.
 */
export function regiaPiatti(stato: StatoFinto, daCambiare: (ed: string) => Edizione): Pick<Api, MetodiPiatti> {
  const cerca = (id: string) => {
    const [ed, piatto] = trovaPiatto(stato, id) ?? []
    daCambiare(ed ?? '')
    return { ed: ed!, piatto: piatto! }
  }
  const partito = (ed: string) => iniziato(stato, ed, 'avvia_piatti')
  const cambiaFoto = (piatto: PiattoFinto, percorso: string | null) => {
    if (piatto.immagine) delete stato.file[piatto.immagine]
    piatto.immagine = percorso
  }

  return {
    async salvaPiatto(ed, riga) {
      daCambiare(ed)
      const nome = pulisci(riga.nome)
      const allergeni = pulisci(riga.allergeni)
      const ingredienti = riga.ingredienti.map(pulisci)
      const misterioso = pulisci(riga.misterioso)
      const possibili = [...riga.sbagliate.map(pulisci), misterioso]
      const chiavi = possibili.map(chiave)
      if (!ingredienti.length || possibili.length !== QUANTE || new Set(chiavi).size !== QUANTE
        || [...possibili, ...ingredienti].some((t) => !chiave(t))) no('dati_non_validi')
      if (ingredienti.some((i) => chiavi.includes(chiave(i)))) no('ingrediente_gia_dichiarato')

      const piatti = (stato.piatti[ed] ??= [])
      const prima = piatti.find((p) => p.id === riga.id)
      if (!riga.id && partito(ed)) no('show_iniziato')
      if ((riga.id && !prima) || !nome || !allergeni
        || !(Number.isInteger(riga.ordine) && riga.ordine >= 1 && riga.ordine <= MASSIMO)
        || piatti.some((p) => p !== prima && p.ordine === riga.ordine)) no('dati_non_validi')

      const stesse = !!prima && possibili.every((t) => prima.opzioni.some((o) => o.testo === t))
      const bloccato = partito(ed) || Object.values(stato.risposte[ed] ?? {}).some((sue) => riga.id && sue[riga.id])
      const giustaPrima = prima?.opzioni.find((o) => o.id === prima.giusta)?.testo
      if (bloccato && !(stesse && giustaPrima === misterioso)) no('piatti_gia_votati')

      // Come nel database: si mescola solo se le possibilità cambiano.
      const opzioni = stesse ? prima.opzioni : mescola(possibili).map((testo) => ({ id: nuovoId('opzione'), testo }))
      const id = prima?.id ?? nuovoId('piatto')
      const nuovo: PiattoFinto = {
        id, ordine: riga.ordine, nome, ingredienti, allergeni, immagine: prima?.immagine ?? null, opzioni,
        giusta: opzioni.find((o) => o.testo === misterioso)!.id,
      }
      stato.piatti[ed] = [...piatti.filter((p) => p !== prima), nuovo].sort((a, b) => a.ordine - b.ordine)
      return id
    },
    async eliminaPiatto(id) {
      const { ed, piatto } = cerca(id)
      if (partito(ed)) no('show_iniziato')
      cambiaFoto(piatto, null)
      Object.values(stato.risposte[ed] ?? {}).forEach((sue) => delete sue[id])
      stato.piatti[ed] = stato.piatti[ed]!.filter((p) => p !== piatto).map((p, i) => ({ ...p, ordine: i + 1 }))
    },
    async ordinaPiatti(ed, ids) {
      daCambiare(ed)
      const piatti = stato.piatti[ed] ?? []
      if (ids.length !== piatti.length || piatti.some((p) => !ids.includes(p.id))) no('dati_non_validi')
      stato.piatti[ed] = ids.map((id, i) => ({ ...piatti.find((p) => p.id === id)!, ordine: i + 1 }))
    },
    async caricaFotoPiatto(ed, id, immagine) {
      const { ed: sua, piatto } = cerca(id)
      if (sua !== ed) no('dati_non_validi')
      const percorso = `${ed}/${nuovoId('foto')}.jpg`
      conservaFile(stato, percorso, immagine)
      cambiaFoto(piatto, percorso)
      return percorso
    },
    async togliFotoPiatto(id) {
      cambiaFoto(cerca(id).piatto, null)
    },
  }
}
