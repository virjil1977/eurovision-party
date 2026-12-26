import type { ComponentType } from 'react'
import type { Api } from '../api/tipi'
import type { Voce } from '../ui/Testata'
import { Profilo } from './Profilo'

export interface Schermata {
  api: Api
  /** Da chiamare se si scopre che questo telefono non è più collegato: riporta all'ingresso. */
  fuori: () => void
}

/** Le sezioni dell'ospite, nell'ordine della testata; l'indirizzo è #/<id>. La prima è quella di partenza. */
export const SEZIONI: [Sezione, ...Sezione[]] = [{ id: 'profilo', nome: 'Profilo', Schermata: Profilo }]

type Sezione = Voce & { Schermata: ComponentType<Schermata> }
