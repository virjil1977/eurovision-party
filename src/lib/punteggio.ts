import type { InClassifica, Persona, RigaGenerale } from '../api/tipi'

// La regola del punteggio personale. Il conto che resta lo fa il database (private.punteggi) quando si salva la serata;
// qui si spiega e si anticipa, per il podio. tests/sql/punteggio.test.ts controlla che i numeri siano gli stessi.

export const PARTENZA = 50
/** Di quanto ci si sposta verso il voto dell'anno, in percento. */
export const SPOSTAMENTO = 40

export const ESEMPI = [
  { da: 50, vincendo: 70, ultimo: 30 },
  { da: 70, vincendo: 82, ultimo: 42 },
] as const

/** Un posto nella classifica complessiva, prima e dopo questa serata. */
export interface Cambio extends Persona {
  /** Come partecipa stasera; null chi stavolta non è in gara, e resta fermo. */
  presente: boolean | null
  /** null alla prima volta. */
  prima: number | null
  postoPrima: number | null
  dopo: number
  posto: number
}

// Il margine è per le frazioni del computer: il database, che conta in decimali, i mezzi punti li arrotonda in su.
const intero = (punteggio: number) => Math.round(punteggio + 1e-9)

/** Il punteggio di chi arriva a quel posto, fra tutti i posti di quell'anno. Da soli non ci si muove. */
function sposta(da: number, posto: number, posti: number[]): number {
  if (posti.length < 2) return da
  const davanti = posti.filter((p) => p < posto).length
  const pari = posti.filter((p) => p === posto).length - 1
  const voto = (100 * (posti.length - 1 - davanti - pari / 2)) / (posti.length - 1)
  return da + (SPOSTAMENTO / 100) * (voto - da)
}

/**
 * La classifica complessiva con dentro la serata dell'anno `anno`, dal primo all'ultimo, anche se non è ancora salvata o è
 * una prova. La regia vede tutti gli anni e rifà il conto senza arrotondare; un ospite vede solo i suoi, e dove non
 * bastano si parte dal punteggio già arrotondato: può venire un punto di differenza.
 */
export function conLaSerata(generale: RigaGenerale[], serata: InClassifica[], anno: number): Cambio[] {
  const postiDel = (quale: number) =>
    generale.flatMap((r) => r.anni.filter((a) => a.anno === quale).map((a) => a.posto_top5))
  const finoA = (anni: RigaGenerale['anni']) =>
    [...anni].sort((a, b) => a.anno - b.anno).reduce((da, a) => sposta(da, a.posto_top5, postiDel(a.anno)), PARTENZA)

  const primaDi = (riga: RigaGenerale | undefined): number | null => {
    if (!riga) return null
    if (riga.anni.length && intero(finoA(riga.anni)) === riga.punteggio) {
      const passati = riga.anni.filter((a) => a.anno < anno)
      return passati.length ? finoA(passati) : null
    }
    return riga.anni.some((a) => a.anno === anno) ? riga.punteggio - riga.variazione : riga.punteggio
  }

  const posti = serata.map((r) => r.posto)
  const inGara = serata.map(({ id, nome, cognome, nickname, foto, presente, posto }) => {
    const prima = primaDi(generale.find((g) => g.persona === id))
    return { id, nome, cognome, nickname, foto, presente, prima, dopo: sposta(prima ?? PARTENZA, posto, posti) }
  })
  const fermi = generale.filter((g) => !serata.some((r) => r.id === g.persona)).flatMap((g) => {
    const prima = primaDi(g)
    const { persona: id, nome, cognome, nickname } = g
    return prima === null ? [] : [{ id, nome, cognome, nickname, foto: null, presente: null, prima, dopo: prima }]
  })
  const righe = [...inGara, ...fermi].map((r) => ({ ...r, prima: r.prima === null ? null : intero(r.prima), dopo: intero(r.dopo) }))
  return righe
    .map((r) => ({
      ...r,
      postoPrima: r.prima === null ? null : 1 + righe.filter((x) => x.prima !== null && x.prima > r.prima!).length,
      posto: 1 + righe.filter((x) => x.dopo > r.dopo).length,
    }))
    .sort((a, b) => a.posto - b.posto || perNome(a, b))
}

/** L'ordine di prima: chi è alla prima volta aspetta in fondo. */
export const comEra = (righe: Cambio[]) =>
  [...righe].sort((a, b) => (a.postoPrima ?? Infinity) - (b.postoPrima ?? Infinity) || perNome(a, b))

const perNome = (a: Persona, b: Persona) => a.cognome.localeCompare(b.cognome) || a.nome.localeCompare(b.nome)
