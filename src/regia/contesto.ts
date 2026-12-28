import { createContext, useContext, useState } from 'react'
import type { MiaEdizione } from '../api/tipi'
import type { Ufficiale } from './useUfficiale'

/** Un'azione di cui si è persa la risposta: se è riuscita lo dirà una rilettura delle edizioni. */
export interface InDubbio {
  riuscita: (edizioni: MiaEdizione[]) => boolean
  /** Che cosa dire allora. */
  esito: string
  /** L'edizione da aprire allora. */
  apre?: (edizioni: MiaEdizione[]) => string | undefined
}

/**
 * Ciò che resta anche andando alla pagina degli ospiti e tornando. Si svuota con «Esci», non se l'accesso scade o
 * viene revocato: le scelte non salvate si ritrovano al rientro.
 */
export interface Memoria {
  /** Ciò che si è scritto e non ancora salvato. */
  bozze: Map<string, unknown>
  /** Quella su cui si lavora. */
  edizione: string | null
}

export const nuovaMemoria = (): Memoria => ({ bozze: new Map(), edizione: null })

export interface Contesto {
  /** Comincia un'azione: l'esito di quella di prima non serve più. */
  comincia: () => void
  segna: (dubbio: InDubbio) => void
  /** Il database ha negato una lettura: ricontrolla se l'accesso vale ancora. */
  ricontrolla: () => Promise<void>
  /** Quelle della Memoria: sopravvivono al cambio di sezione e di edizione. */
  bozze: Memoria['bozze']
  /** La classifica della finale che arriva da sola. */
  ufficiale: Ufficiale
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
