import { createContext, useContext, useState } from 'react'
import type { MiaEdizione } from '../api/tipi'

/** Un'azione di cui si è persa la risposta: se è riuscita lo dirà una rilettura delle edizioni. */
export interface InDubbio {
  riuscita: (edizioni: MiaEdizione[]) => boolean
  /** Che cosa dire allora. */
  esito: string
  /** L'edizione da aprire allora. */
  apre?: (edizioni: MiaEdizione[]) => string | undefined
}

export interface Contesto {
  /** Comincia un'azione: l'esito di quella di prima non serve più. */
  comincia: () => void
  segna: (dubbio: InDubbio) => void
  /** Il database ha negato una lettura: ricontrolla se l'accesso vale ancora. */
  ricontrolla: () => Promise<void>
  /** Ciò che si è scritto e non ancora salvato: sopravvive al cambio di sezione e di edizione. */
  bozze: Map<string, unknown>
}

export const ContestoRegia = createContext<Contesto | null>(null)

export function useContesto(): Contesto {
  const contesto = useContext(ContestoRegia)
  if (!contesto) throw new Error('Fuori dalla regia')
  return contesto
}

/** Come useState, ma il valore resta anche lasciando la schermata; null vuol dire nessuna bozza. */
export function useBozza<T>(nome: string): [T | null, (bozza: T | null) => void] {
  const { bozze } = useContesto()
  const [bozza, setBozza] = useState(() => (bozze.get(nome) ?? null) as T | null)
  return [bozza, (nuova) => {
    if (nuova === null) bozze.delete(nome)
    else bozze.set(nome, nuova)
    setBozza(nuova)
  }]
}
