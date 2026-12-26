export interface Finale {
  anno: number
  inizio: Date
}

/**
 * Quando comincia la finale di ogni anno, in ordine e con il fuso scritto. Se ne aggiunge una riga ogni anno, insieme
 * all'elenco dei finalisti, dal sito ufficiale. 2027: https://www.eurovision.com/eurovision-song-contest/burgas-2027/
 */
export const FINALI: { anno: number; inizio: string }[] = [
  { anno: 2027, inizio: '2027-05-15T21:00:00+02:00' },
]

/** La prima finale non ancora iniziata; null se non se ne conosce una. */
export function prossimaFinale(adesso: Date): Finale | null {
  const prossima = FINALI.find(({ inizio }) => new Date(inizio) > adesso)
  return prossima ? { anno: prossima.anno, inizio: new Date(prossima.inizio) } : null
}
