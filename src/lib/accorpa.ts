/** Oltre, una lettura si considera appesa: ne può partire un'altra. */
const TROPPO = 3000

/**
 * Mentre `fai` è in corso le altre richieste diventano una sola, che parte appena finisce: con la rete lenta le
 * letture non si accumulano, e chi chiede ottiene comunque dati letti dopo la sua richiesta. Una lettura appesa non
 * ferma le altre, quindi `fai` deve sapere scartare una risposta vecchia arrivata dopo una nuova (vedi useLettura).
 */
export function accorpa(fai: () => Promise<void>): () => Promise<void> {
  /** Finisce quando la lettura in corso è arrivata, o è durata troppo. */
  let posto: Promise<void> | null = null
  let prossima: Promise<void> | null = null
  const parti = () => {
    prossima = null
    let finisci = () => {}
    const mio = (posto = new Promise<void>((si) => (finisci = si)))
    const libera = () => {
      clearTimeout(orologio)
      if (posto === mio && !prossima) posto = null
      finisci()
    }
    const orologio = setTimeout(libera, TROPPO)
    return fai().finally(libera)
  }
  return () => (posto ? (prossima ??= posto.then(parti)) : parti())
}
