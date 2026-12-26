import type { ComponentType } from 'react'
import type { Api } from '../api/tipi'
import type { Voce } from '../ui/Testata'
import { Canzoni } from './Canzoni'
import { Profilo } from './Profilo'
import { Show } from './Show'
import { Vota } from './Vota'
import type { Voti } from './voto'

export interface Schermata {
  api: Api
  voti: Voti
  /** Da chiamare se si scopre che questo telefono non è più collegato: riporta all'ingresso. */
  fuori: () => void
}

/** Le sezioni dell'ospite, nell'ordine della testata; l'indirizzo è #/<id>. La prima è quella di partenza. */
export const SEZIONI: [Sezione, ...Sezione[]] = [
  { id: 'profilo', nome: 'Profilo', Schermata: Profilo },
  { id: 'canzoni', nome: 'Canzoni', Schermata: Canzoni },
  { id: 'vota', nome: 'Vota', Schermata: Vota },
]

/** Fuori dalla testata: ci porta il Profilo di chi è a casa, durante lo show. */
export const SHOW: Sezione = { id: 'show', nome: 'Show', Schermata: Show }

type Sezione = Voce & { Schermata: ComponentType<Schermata> }
