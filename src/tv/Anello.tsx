import type { ReactNode } from 'react'
import { DaCasa } from '../ui/DaCasa'

interface Proprieta {
  presente: boolean
  /** Attacca al ritratto di chi è da casa l'etichetta che lo dice. Senza, va detto accanto al nome. */
  etichetta?: boolean
  children: ReactNode
}

/**
 * Il ritratto nello show: un anello di un colore per chi è alla festa, di un altro per chi è da casa. Con l'etichetta
 * va scritto dopo il nome, così chi ascolta la pagina sente prima chi è: a metterlo davanti pensa il CSS.
 */
export function Anello({ presente, etichetta = false, children }: Proprieta) {
  return (
    <div className={presente ? 'anello' : 'anello casa'}>
      {children}
      {etichetta && !presente && <DaCasa scritta />}
    </div>
  )
}
