import type { CSSProperties } from 'react'

/** Passa al CSS la lunghezza di un testo, così tv.css può rimpicciolire i nomi lunghi invece di tagliarli. */
export const larghezza = (testo: string) => ({ '--lettere': Math.max(testo.length, 1) }) as CSSProperties
