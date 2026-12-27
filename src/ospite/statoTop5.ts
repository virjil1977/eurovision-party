import type { Api, MiaEdizione, VistaShow, Voto } from '../api/tipi'
import { POSTI } from '../lib/punti'

/** A che punto è la top 7 per chi guarda. `chiusa`: dalla regia, non ancora aperta o già finita. */
export type FaseTop5 =
  | 'conclusa' | 'esclusa' | 'rivelazione' | 'svelata' | 'chiusa_da_me' | 'non_in_corso' | 'aperta' | 'chiusa'

/** null quando faseTop5() non la guarda: durante lo show le riletture sono frequenti. */
export const vistaDi = (api: Api, edizione: MiaEdizione): Promise<VistaShow | null> =>
  edizione.stato === 'conclusa' || edizione.in_rivelazione === 'top5' ? Promise.resolve(null) : api.showVista(edizione.id)

export function faseTop5(edizione: MiaEdizione, vista: VistaShow | null): FaseTop5 {
  if (edizione.stato === 'conclusa') return 'conclusa'
  if (edizione.top5_esclusa) return 'esclusa'
  if (edizione.in_rivelazione === 'top5') return 'rivelazione'
  if (vista?.top5Finito) return 'svelata'
  if (edizione.partecipazione?.top5_chiuso) return 'chiusa_da_me'
  // Il database rifiuta i voti anche se la votazione risulta aperta.
  if (edizione.stato !== 'in_corso') return 'non_in_corso'
  return edizione.top5_aperta ? 'aperta' : 'chiusa'
}

export const quanteScelte = (voto: Voto) => voto.filter((canzone) => canzone !== null).length

/** In una o due frasi. */
export function statoTop5(fase: FaseTop5, anno: number, scelti: number): string {
  const quanti = `Hai scelto ${scelti} ${scelti === 1 ? 'posto' : 'posti'} su 7`
  switch (fase) {
    case 'conclusa': return `La serata del ${anno} è conclusa.`
    case 'esclusa': return 'Questa volta la top 7 non si gioca.'
    case 'rivelazione': return 'La regia sta svelando i punti della top 7.'
    case 'svelata': return 'I punti della top 7 sono stati svelati.'
    case 'chiusa_da_me': return 'La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.'
    case 'non_in_corso': return `La serata del ${anno} non è in corso. Aspetta la regia.`
    case 'aperta':
      if (!scelti) return 'Ascolta le canzoni e indovina i primi 7 posti della finale.'
      return `${quanti}. Puoi ${scelti === 1 ? 'cambiarlo' : 'cambiarli'} finché non chiudi la votazione.`
    case 'chiusa':
      if (scelti === POSTI) return 'La votazione è chiusa e il tuo voto è completo. Ora aspetta la rivelazione dei punti.'
      if (scelti) return `In questo momento la votazione è chiusa. ${quanti}: per giocare servono tutti.`
      return 'In questo momento la votazione è chiusa. La apre la regia.'
  }
}

/** Per chi stava scegliendo quando la regia ha chiuso. */
export function appenaChiusa(scelti: number): string {
  const seguito =
    scelti === POSTI ? 'Il tuo voto è completo. Ora aspetta la rivelazione dei punti.'
    : scelti ? `Hai scelto ${scelti} ${scelti === 1 ? 'posto' : 'posti'} su 7: per giocare servono tutti.`
    : 'Non avevi ancora scelto nessun posto.'
  return `La regia ha chiuso la votazione. ${seguito}`
}

/** Il testo del collegamento allo show per chi è a casa; null se non c'è nulla da vedere o se è davanti alla TV. */
export function invitoAlloShow(fase: FaseTop5, edizione: MiaEdizione): string | null {
  if (edizione.partecipazione?.presente) return null
  return fase === 'rivelazione' ? 'Segui lo show' : fase === 'svelata' ? 'Guarda il podio' : null
}

/** Il testo del pulsante che porta a Vota; null se lì non c'è nulla da fare né da rivedere. */
export function invitoAlVoto(fase: FaseTop5, scelti: number): string | null {
  if (fase === 'aperta') return scelti ? 'Continua a votare' : 'Vota i primi 7'
  return scelti && fase !== 'esclusa' && fase !== 'rivelazione' ? 'Rivedi il tuo voto' : null
}
