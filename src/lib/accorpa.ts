/**
 * Mentre `fai` è in corso le altre richieste diventano una sola, che parte appena finisce: con la rete lenta le
 * letture non si accumulano, e chi chiede ottiene comunque dati letti dopo la sua richiesta.
 */
export function accorpa(fai: () => Promise<void>): () => Promise<void> {
  let inCorso: Promise<void> | null = null
  let prossima: Promise<void> | null = null
  const parti = () => {
    prossima = null
    inCorso = fai().finally(() => {
      inCorso = null
    })
    return inCorso
  }
  return () => (inCorso ? (prossima ??= inCorso.then(parti, parti)) : parti())
}
