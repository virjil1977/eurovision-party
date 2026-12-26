import type { MiaEdizione, VistaShow, Voto } from '../api/tipi'

/** A che punto è la top 5 per chi legge, in una o due frasi. */
export function statoTop5(edizione: MiaEdizione, voto: Voto, vista: VistaShow | null): string {
  if (edizione.stato === 'conclusa') return `La serata del ${edizione.anno} è conclusa.`
  if (edizione.top5_esclusa) return 'Questa volta la top 5 non si gioca.'
  if (edizione.in_rivelazione === 'top5') return 'La regia sta svelando i punti della top 5.'
  if (vista?.top5Finito) return 'I punti della top 5 sono stati svelati.'
  if (edizione.partecipazione?.top5_chiuso) return 'La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.'

  const scelti = voto.filter((canzone) => canzone !== null).length
  const quanti = `Hai scelto ${scelti} ${scelti === 1 ? 'posto' : 'posti'} su 5`
  if (edizione.top5_aperta) {
    if (!scelti) return 'Ascolta le canzoni e indovina i primi 5 posti della finale.'
    return `${quanti}. Puoi ${scelti === 1 ? 'cambiarlo' : 'cambiarli'} finché non chiudi la votazione.`
  }
  // Da qui è chiusa dalla regia: non ancora aperta o già finita, il database non lo distingue.
  if (scelti === 5) return 'La votazione è chiusa e il tuo voto è completo. Ora aspetta la rivelazione dei punti.'
  if (scelti) return `In questo momento la votazione è chiusa. ${quanti}: per giocare servono tutti.`
  return 'In questo momento la votazione è chiusa. La apre la regia.'
}
