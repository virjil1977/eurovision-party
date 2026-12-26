import type { VistaShow } from '../../api/tipi'
import type { Suono } from './suoni'

/** Un effetto e fra quanti secondi suona. */
export interface Evento {
  suono: Suono
  tra: number
  posto?: number
}

/** I tempi delle animazioni in tv.css: se cambiano lì, cambiano qui. */
export const TEMPI = {
  /** I punti dei pronostici, dal quinto posto al primo. */
  primoPunto: 0.3,
  fraIPunti: 0.45,
  /** La riga entra in classifica. */
  riga: 3.1,
}

/** Se cambia, la scena di prima non c'è più: i suoi effetti si fermano. */
export function scena({ fase, top5 }: VistaShow): string {
  const chi = top5?.corrente
  return `${fase}|${chi?.id}|${chi ? chi.totale !== null : ''}`
}

/**
 * Che cosa suona passando da una vista a quella nuova. Guarda ciò che è cambiato, non la versione: rileggere la stessa
 * vista, tornare indietro o ricominciare non suona nulla, e nemmeno la prima vista che si legge (`prima` null).
 */
export function suoniDelPasso(prima: VistaShow | null, dopo: VistaShow): Evento[] {
  const corrente = dopo.top5?.corrente
  if (!prima || !corrente) return []
  // Chi era già in classifica può tornare in scena solo con «Indietro».
  if (prima.top5?.classifica.some((r) => r.id === corrente.id)) return []
  if (corrente.totale === null) return prima.top5?.corrente?.id === corrente.id ? [] : [{ suono: 'chiamata', tra: 0 }]

  const suoni: Evento[] = corrente.pronostici.map(({ posto, punti }) => ({
    suono: punti ? 'giusto' : 'sbagliato', posto, tra: TEMPI.primoPunto + (5 - posto) * TEMPI.fraIPunti,
  }))
  suoni.push({ suono: 'arrivo', tra: TEMPI.riga })
  const { classifica } = dopo.top5!
  const primi = classifica.filter((r) => r.posto === 1)
  // Da solo in testa, con qualcuno dietro: chi apre la classifica non ha superato nessuno.
  if (classifica.length > 1 && primi.length === 1 && primi[0]!.id === corrente.id) suoni.push({ suono: 'primo', tra: TEMPI.riga + 0.6 })
  return suoni
}
