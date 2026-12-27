import type { VistaShow } from '../../api/tipi'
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
/** Gli stacchi d'ingresso, `ingresso-1`…: a ogni concorrente tocca il successivo. */
const INGRESSI = 4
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

/** Se cambia, la scena di prima non c'è più: i suoi effetti si fermano. */
export function scena({ fase, top5 }: VistaShow): string {
  const chi = top5?.corrente
  return `${fase}|${chi?.id}|${chi ? chi.totale !== null : ''}`
}

/**
 * Che cosa suona passando da una vista a quella nuova. Guarda ciò che è cambiato, non la versione: rileggere la stessa
 * vista, tornare indietro o ricominciare non suona nulla, e nemmeno la prima vista che si legge (`prima` null).
 * `ridotte`: chi guarda ha chiesto meno animazioni.
 */
export function suoniDelPasso(prima: VistaShow | null, dopo: VistaShow, ridotte = false): Evento[] {
  if (!prima) return []
  const corrente = dopo.top5?.corrente
  if (!corrente) return prima.fase === 'fermo' && dopo.fase === 'top5' && !dopo.top5?.classifica.length ? [{ suono: 'apertura', tra: 0 }] : []
  // Chi era già in classifica può tornare in scena solo con «Indietro».
  if (prima.top5?.classifica.some((r) => r.id === corrente.id)) return []
  if (corrente.totale === null) {
    if (prima.top5?.corrente?.id === corrente.id) return []
    return [
      { suono: 'chiamata', tra: 0, frase: `ingresso-${(dopo.top5!.classifica.length % INGRESSI) + 1}` },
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
