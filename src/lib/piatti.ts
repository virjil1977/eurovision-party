import type { StatoOspite } from '../api/tipi'

export interface AvantiAiPiatti {
  scelti: number
  quanti: number
}

/** A quanti piatti ha risposto; null se per lui il gioco non c'è: è da casa, è fuori o non ci sono piatti. */
export const piattiDi = ({ presente, fuori_piatti, piatti_scelti: scelti }: StatoOspite, quanti: number): AvantiAiPiatti | null =>
  presente && !fuori_piatti && quanti > 0 ? { scelti, quanti } : null
