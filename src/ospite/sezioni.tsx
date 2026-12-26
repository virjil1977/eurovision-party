import type { ComponentType } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import type { Voce } from '../ui/Testata'
import { Canzoni } from './Canzoni'
import type { Note } from './note'
import { Profilo } from './Profilo'
import { Show } from './Show'
import { Vota } from './Vota'
import type { Voti } from './voto'

export interface Schermata {
  api: Api
  voti: Voti
  note: Note
  /** Da chiamare se si scopre che questo telefono non è più collegato: riporta all'ingresso. */
  fuori: () => void
  /** Da chiamare a ogni lettura dell'edizione: da casa o alla festa le voci del menu cambiano. Va tenuta stabile. */
  letta: (edizione: MiaEdizione) => void
}

/** Le sezioni dell'ospite, nell'ordine della testata; l'indirizzo è #/<id>. La prima è quella di partenza. */
export const SEZIONI: [Sezione, ...Sezione[]] = [
  { id: 'profilo', nome: 'Profilo', Schermata: Profilo },
  { id: 'canzoni', nome: 'Canzoni', Schermata: Canzoni },
  { id: 'vota', nome: 'Vota', Schermata: Vota },
]

/**
 * Nella testata solo di chi segue da casa. La pagina si apre comunque: chi vi era quando è diventato presente, o a
 * serata conclusa, continua a vedere lo show.
 */
export const SHOW: Sezione = { id: 'show', nome: 'Show', Schermata: Show }

export const segueDaCasa = ({ stato, partecipazione }: MiaEdizione) =>
  stato === 'in_corso' && partecipazione?.presente === false

type Sezione = Voce & { Schermata: ComponentType<Schermata> }
