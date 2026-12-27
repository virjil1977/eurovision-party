import type { CSSProperties } from 'react'

/** Passa al CSS la lunghezza di un testo, così tv.css può rimpicciolire i nomi lunghi invece di tagliarli. */
export const larghezza = (testo: string) => ({ '--lettere': Math.max(testo.length, 1) }) as CSSProperties

/** Come `larghezza`, per un testo che può stare su più righe: aggiunge quanto è lunga la maggiore, divise al meglio. */
export function larghezzaACapo(testo: string, righe = 2): CSSProperties {
  return { ...larghezza(testo), '--a-capo': Math.max(piuLunga(testo.split(' '), righe), 1) } as CSSProperties
}

/** Se un testo, diviso al meglio, sta in `righe` righe di `perRiga` caratteri. */
export const sta = (testo: string, perRiga: number, righe: number) => piuLunga(testo.split(' '), righe) <= perRiga

/** Quanto è lunga la riga maggiore, dividendo al meglio le parole. */
function piuLunga(parole: string[], righe: number): number {
  const intera = parole.join(' ').length
  if (righe === 1) return intera
  return Math.min(intera, ...parole.slice(1).map((_, i) => (
    Math.max(parole.slice(0, i + 1).join(' ').length, piuLunga(parole.slice(i + 1), righe - 1))
  )))
}
