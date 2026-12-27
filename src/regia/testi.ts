import type { MiaEdizione } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { POSTI } from '../lib/punti'

/** Come messaggio(), ma per chi la regia la fa. Senza punto finale. */
export const spiega = (codice: string) =>
  codice === 'archivio_in_pausa' ? "L'archivio sta dormendo: riattivalo dal sito di Supabase" : messaggio(codice)

const STATO = { preparazione: 'in preparazione', in_corso: 'in corso', conclusa: 'conclusa' }

export const nomeEdizione = ({ anno, prova }: MiaEdizione) => (prova ? `Prova ${anno}` : `${anno}`)
export const etichettaEdizione = (edizione: MiaEdizione) => `${nomeEdizione(edizione)}, ${STATO[edizione.stato]}`

/** Con meno non si può votare né inserire il risultato. */
export const CANZONI_MINIME = POSTI
