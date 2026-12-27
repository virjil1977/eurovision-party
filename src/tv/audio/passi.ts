import type { RigaUnione, VistaShow } from '../../api/tipi'
import { comEra, type Cambio } from '../../lib/punteggio'
import { POSTI } from '../../lib/punti'
import { fraseDelPaese } from './paesi'
import type { Suono } from './suoni'

/** Un effetto e fra quanti secondi suona. */
export interface Evento {
  suono: Suono
  tra: number
  posto?: number
  /** Che cosa legge il presentatore, o quale stacco suona: vedi voce.ts. */
  frase?: string
}

/** I tempi delle animazioni in tv.css: se cambiano lì, cambiano qui. */
export const TEMPI = {
  /** Dopo lo stacco d'ingresso, le nazioni scelte, dal settimo posto al primo: valgono anche con le animazioni ridotte, perché sono l'attesa. */
  primaNazione: 5.4,
  fraLeNazioni: 3.2,
  /** Quanto prima della nazione il presentatore ne annuncia il posto. */
  annuncio: 1.6,
  /** I punti dei pronostici, dal settimo posto al primo. */
  primoPunto: 0.3,
  /** Il tempo di leggerli, uno alla volta. */
  fraIPunti: 1.2,
  /** Quanto dopo il suo tocco si legge una nazione. */
  voce: 0.12,
  /** Quanto dopo lo squillo si leggono i punti di un pronostico: prima lo si lascia sentire. */
  vocePunti: 0.25,
  totale: 8.7,
  /** Quanto dopo reagisce il pubblico: piano finché il totale si legge, poi forte. */
  pubblico: 0.1,
  /** La riga entra in classifica. */
  riga: 9.8,
}
/** Nell'unione, per quanti millisecondi si legge la somma prima che la riga si muova. */
export const SPOSTA = 2_000
/** Gli stacchi d'ingresso, `ingresso-1`…: a ogni concorrente, e a ogni piatto, tocca il successivo. */
const INGRESSI = 4
const stacco = (gia: number) => `ingresso-${(gia % INGRESSI) + 1}`
/** Con le animazioni ridotte compare tutto insieme: i sette tocchi si sgranano appena, per distinguerli, e si legge solo il totale. */
const RIDOTTI: typeof TEMPI = { ...TEMPI, primoPunto: 0, fraIPunti: 0.06, totale: 0.4, riga: 0 }

/** I tempi della classifica complessiva accanto al podio: li usa anche la scena (Complessiva.tsx). */
export interface TempiComplessiva {
  /** Quando compare il nuovo punteggio di ognuno, dall'ultimo al primo. Chi non è in gara non c'è. */
  punteggi: Map<string, number>
  /** Quando le righe vanno al posto nuovo. */
  scambio: number
}

export function tempiComplessiva(righe: Cambio[]): TempiComplessiva {
  const inGara = comEra(righe).filter((r) => r.presente !== null).reverse()
  // Pochi: il tempo di guardarli uno per uno. Tanti: in tutto pochi secondi.
  const passo = Math.min(0.8, 8 / inGara.length)
  return {
    punteggi: new Map(inGara.map((r, i) => [r.id, 2.5 + i * passo])),
    scambio: 2.5 + inGara.length * passo + 0.8,
  }
}

/** Un tocco che sale o scende per ogni punteggio, poi le righe che si spostano e chi è in testa. */
export function suoniComplessiva(righe: Cambio[], ridotte = false): Evento[] {
  const { punteggi, scambio } = tempiComplessiva(righe)
  const tocchi = righe.flatMap(({ id, prima, dopo }): Evento[] => {
    const tra = punteggi.get(id)
    if (tra === undefined || ridotte) return []
    return [{ suono: prima !== null && dopo < prima ? 'scende' : prima === dopo ? 'resta' : 'sale', tra }]
  })
  return [...tocchi, { suono: 'arrivo', tra: scambio }, { suono: 'primo', tra: scambio + 1 }]
}

/**
 * La classifica di un attimo prima che `chi` si unisse, come la mostra la scena (Unione.tsx): ha ancora i soli punti
 * Eurovision, e i pari merito restano nel loro `ordine`.
 */
export function primaDi(righe: RigaUnione[], chi: string, ordine: string[]): RigaUnione[] {
  const prima = righe.map((r) => (r.id === chi ? { ...r, unito: false, puntiGioco2: null, punti: r.puntiTop5 ?? 0 } : r))
  return prima
    .map((r) => ({ ...r, posto: 1 + prima.filter((altri) => altri.punti > r.punti).length }))
    .sort((a, b) => a.posto - b.posto || ordine.indexOf(a.id) - ordine.indexOf(b.id))
}

/** Se cambia, la scena di prima non c'è più: i suoi effetti si fermano. */
export function scena({ fase, top5, piatti, finale }: VistaShow): string {
  if (piatti) return `${fase}|${piatti.numero}|${piatti.misterioso !== null}`
  if (finale) return `${fase}|${finale.corrente}`
  const chi = top5?.corrente
  return `${fase}|${chi?.id}|${chi ? chi.totale !== null : ''}`
}

/** Un gioco avviato di cui non si è ancora visto nulla. */
const appenaAvviato = ({ top5, piatti, finale }: VistaShow): boolean =>
  piatti ? !piatti.numero : finale ? !finale.corrente : !!top5 && !top5.corrente && !top5.classifica.length

/**
 * Che cosa suona passando da una vista a quella nuova. Guarda ciò che è cambiato, non la versione: rileggere la stessa
 * vista, tornare indietro o ricominciare non suona nulla, e nemmeno la prima vista che si legge (`prima` null).
 * `ridotte`: chi guarda ha chiesto meno animazioni.
 */
export function suoniDelPasso(prima: VistaShow | null, dopo: VistaShow, ridotte = false): Evento[] {
  if (!prima) return []
  if (prima.fase !== dopo.fase && appenaAvviato(dopo)) return [{ suono: 'apertura', tra: 0 }]
  if (dopo.piatti) return prima.piatti ? suoniDelPiatto(prima.piatti, dopo.piatti) : []
  if (dopo.finale) return prima.finale ? suoniDellUnione(prima.finale, dopo.finale, ridotte) : []
  const corrente = dopo.top5?.corrente
  // Da un altro gioco si torna solo a ciò che si era già visto.
  if (!corrente || prima.piatti || prima.finale) return []
  // Chi era già in classifica può tornare in scena solo con «Indietro».
  if (prima.top5?.classifica.some((r) => r.id === corrente.id)) return []
  if (corrente.totale === null) {
    if (prima.top5?.corrente?.id === corrente.id) return []
    return [
      { suono: 'chiamata', tra: 0, frase: stacco(dopo.top5!.classifica.length) },
      ...corrente.pronostici.flatMap(({ posto, paese }): Evento[] => {
        const tra = TEMPI.primaNazione + (POSTI - posto) * TEMPI.fraLeNazioni
        const frase = fraseDelPaese(paese)
        return [
          { suono: 'annuncio', posto, tra: tra - TEMPI.annuncio }, { suono: 'nazione', posto, tra },
          ...(frase ? [{ suono: 'legge' as const, frase, tra: tra + TEMPI.voce }] : []),
        ]
      }),
    ]
  }

  const { primoPunto, fraIPunti, vocePunti, totale, pubblico, riga } = ridotte ? RIDOTTI : TEMPI
  const suoni = corrente.pronostici.flatMap(({ posto, punti }): Evento[] => {
    const tra = primoPunto + (POSTI - posto) * fraIPunti
    if (!punti) return [{ suono: 'sbagliato', posto, tra }]
    const tocco: Evento = { suono: 'giusto', posto, tra }
    return ridotte ? [tocco] : [tocco, { suono: 'legge', frase: `punti-${punti}`, tra: tra + vocePunti }]
  })
  suoni.push(
    { suono: 'legge', frase: `punti-${corrente.totale}`, tra: totale },
    { suono: corrente.totale ? 'applausi' : 'buu', tra: totale + pubblico },
    { suono: 'arrivo', tra: riga },
  )
  const { classifica } = dopo.top5!
  const primi = classifica.filter((r) => r.posto === 1)
  // Da solo in testa, con qualcuno dietro: chi apre la classifica non ha superato nessuno.
  if (classifica.length > 1 && primi.length === 1 && primi[0]!.id === corrente.id) suoni.push({ suono: 'primo', tra: riga + 0.6 })
  return suoni
}

function suoniDelPiatto(prima: NonNullable<VistaShow['piatti']>, dopo: NonNullable<VistaShow['piatti']>): Evento[] {
  const { numero, misterioso, indovinato } = dopo
  if (numero < prima.numero || (numero === prima.numero && (misterioso === null || prima.misterioso !== null))) return []
  if (misterioso === null) return [{ suono: 'chiamata', tra: 0, frase: stacco(numero - 1) }]
  return indovinato.length ? [{ suono: 'giusto', tra: 0 }, { suono: 'applausi', tra: 0.6 }] : [{ suono: 'sbagliato', tra: 0 }]
}

function suoniDellUnione(prima: NonNullable<VistaShow['finale']>, dopo: NonNullable<VistaShow['finale']>, ridotte: boolean): Evento[] {
  const riga = dopo.righe.find((r) => r.id === dopo.corrente)
  // Chi era già unito può tornare in scena solo con «Indietro».
  if (!riga || prima.righe.some((r) => r.id === riga.id && r.unito)) return []
  const { id, partenza, posto, puntiTop5 } = riga
  // Senza i punti Eurovision nemmeno lo schermo dice di quanto si è spostato.
  if (puntiTop5 === null) return [{ suono: 'resta', tra: 0 }]
  const suoni: Evento[] = [{ suono: posto < partenza ? 'sale' : posto > partenza ? 'scende' : 'resta', tra: 0 }]
  // Il confronto con la partenza non basta: la riga può essere già dove deve stare, superata da chi si è unito prima.
  const dove = (righe: RigaUnione[]) => righe.findIndex((r) => r.id === id)
  if (dove(primaDi(dopo.righe, id, prima.righe.map((r) => r.id))) !== dove(dopo.righe)) {
    suoni.push({ suono: 'arrivo', tra: ridotte ? 0 : SPOSTA / 1000 })
  }
  return suoni
}
