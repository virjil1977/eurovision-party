import type { CSSProperties } from 'react'

/** Passa al CSS la lunghezza di un testo, così tv.css può rimpicciolire i nomi lunghi invece di tagliarli. */
export const larghezza = (testo: string) => ({ '--lettere': Math.max(testo.length, 1) }) as CSSProperties

/** Come `larghezza`, per un testo che può stare su due righe: aggiunge quanto è lunga la maggiore, divise al meglio. */
export function larghezzaACapo(testo: string): CSSProperties {
  const parole = testo.split(' ')
  const divisioni = parole.slice(1).map((_, i) => (
    Math.max(parole.slice(0, i + 1).join(' ').length, parole.slice(i + 1).join(' ').length)
  ))
  return { ...larghezza(testo), '--a-capo': Math.max(Math.min(testo.length, ...divisioni), 1) } as CSSProperties
}
