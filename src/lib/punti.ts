import type { Voto } from '../api/tipi'

/**
 * Quanto vale indovinare ciascuno dei primi sette posti. Il conto vero lo fa il database, che ha gli stessi numeri.
 * Fino al dicembre 2026 i posti erano cinque: nei nomi interni e nel database il gioco si chiama ancora `top5`.
 */
export const PUNTI = [12, 10, 8, 7, 6, 5, 4]
export const POSTI = PUNTI.length
export const votoVuoto = (): Voto => PUNTI.map(() => null)
