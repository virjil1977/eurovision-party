import type { VistaShow } from '../../api/tipi'
import { fraseDelPaese } from './paesi'
import type { Suono } from './suoni'

/** Un effetto e fra quanti secondi suona. */
export interface Evento {
  suono: Suono
  tra: number
  posto?: number
  /** Che cosa legge il presentatore: vedi voce.ts. */
  frase?: string
}

/** I tempi delle animazioni in tv.css: se cambiano lì, cambiano qui. */
export const TEMPI = {
  /** Le nazioni scelte, dal quinto posto al primo: valgono anche con le animazioni ridotte, perché sono l'attesa. */
  primaNazione: 2.4,
  fraLeNazioni: 3.2,
  /** Quanto prima della nazione il presentatore ne annuncia il posto. */
  annuncio: 1.6,
  /** I punti dei pronostici, dal quinto posto al primo. */
  primoPunto: 0.3,
  /** Il tempo di leggerli, uno alla volta. */
  fraIPunti: 1.2,
  /** Quanto dopo il suo tocco si legge una nazione, o i punti di un pronostico. */
  voce: 0.12,
  totale: 6.3,
  /** La riga entra in classifica. */
  riga: 7.4,
}
/** Con le animazioni ridotte compare tutto insieme: i cinque tocchi si sgranano appena, per distinguerli, e si legge solo il totale. */
const RIDOTTI: typeof TEMPI = { ...TEMPI, primoPunto: 0, fraIPunti: 0.06, totale: 0.4, riga: 0 }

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
  const corrente = dopo.top5?.corrente
  if (!prima || !corrente) return []
  // Chi era già in classifica può tornare in scena solo con «Indietro».
  if (prima.top5?.classifica.some((r) => r.id === corrente.id)) return []
  if (corrente.totale === null) {
    if (prima.top5?.corrente?.id === corrente.id) return []
    return [
      { suono: 'chiamata', tra: 0 },
      ...corrente.pronostici.flatMap(({ posto, paese }): Evento[] => {
        const tra = TEMPI.primaNazione + (5 - posto) * TEMPI.fraLeNazioni
        const frase = fraseDelPaese(paese)
        return [
          { suono: 'annuncio', posto, tra: tra - TEMPI.annuncio }, { suono: 'nazione', posto, tra },
          ...(frase ? [{ suono: 'legge' as const, frase, tra: tra + TEMPI.voce }] : []),
        ]
      }),
    ]
  }

  const { primoPunto, fraIPunti, voce, totale, riga } = ridotte ? RIDOTTI : TEMPI
  const suoni = corrente.pronostici.flatMap(({ posto, punti }): Evento[] => {
    const tra = primoPunto + (5 - posto) * fraIPunti
    if (!punti) return [{ suono: 'sbagliato', posto, tra }]
    const tocco: Evento = { suono: 'giusto', posto, tra }
    return ridotte ? [tocco] : [tocco, { suono: 'legge', frase: `punti-${punti}`, tra: tra + voce }]
  })
  suoni.push({ suono: 'legge', frase: `punti-${corrente.totale}`, tra: totale }, { suono: 'arrivo', tra: riga })
  const { classifica } = dopo.top5!
  const primi = classifica.filter((r) => r.posto === 1)
  // Da solo in testa, con qualcuno dietro: chi apre la classifica non ha superato nessuno.
  if (classifica.length > 1 && primi.length === 1 && primi[0]!.id === corrente.id) suoni.push({ suono: 'primo', tra: riga + 0.6 })
  return suoni
}
