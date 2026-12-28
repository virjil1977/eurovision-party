import type { ComponentType } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import type { Voce } from '../ui/Testata'
import { Canzoni } from './Canzoni'
import { Classifica } from './Classifica'
import { Foto } from './Foto'
import type { Invii } from './invii'
import type { Note } from './note'
import { Piatti } from './Piatti'
import { Profilo } from './Profilo'
import { Show } from './Show'
import { Storico } from './Storico'
import type { ArchiviRisposte } from './useRisposte'
import { Vota } from './Vota'
import type { Voti } from './voto'

export interface Schermata {
  api: Api
  voti: Voti
  note: Note
  risposte: ArchiviRisposte
  invii: Invii
  /** Da chiamare se si scopre che questo telefono non è più collegato: riporta all'ingresso. */
  fuori: () => void
  /** Da chiamare a ogni lettura dell'edizione: da casa o alla festa, con o senza piatti, le voci del menu cambiano. Va tenuta stabile. */
  letta: (edizione: MiaEdizione) => void
  /** Da chiamare con il proprio nickname quando si legge il profilo: la testata lo mostra. Va tenuta stabile. */
  chiamato: (nickname: string) => void
}

/** Le sezioni della serata, nell'ordine della testata; l'indirizzo è #/<id>. La prima è quella di partenza. */
export const SEZIONI: [Sezione, ...Sezione[]] = [
  { id: 'profilo', nome: 'Profilo', Schermata: Profilo },
  { id: 'canzoni', nome: 'Canzoni', Schermata: Canzoni },
  { id: 'vota', nome: 'Vota', Schermata: Vota },
  { id: 'foto', nome: 'Foto', Schermata: Foto },
]

/** Ciò che non riguarda la serata: nel menu «⋯» della testata. */
export const ALTRE: Sezione[] = [
  { id: 'classifica', nome: 'Classifica generale', Schermata: Classifica },
  { id: 'storico', nome: 'Storico', Schermata: Storico },
]

/**
 * Nella testata solo di chi segue da casa. La pagina si apre comunque: chi vi era quando è diventato presente, o a
 * serata conclusa, continua a vedere lo show.
 */
export const SHOW: Sezione = { id: 'show', nome: 'Show', Schermata: Show }

/** Nella testata, dopo «Vota», solo se nella serata c'è il Gioco della serata. Anche questa si apre comunque. */
export const PIATTI: Sezione = { id: 'piatti', nome: 'Gioco', Schermata: Piatti }

/** Tutte, comprese quelle che nella testata non ci sono sempre. */
export const TUTTE = [...SEZIONI, PIATTI, SHOW, ...ALTRE]

export const vociPer = ({ daCasa, conPiatti }: { daCasa: boolean; conPiatti: boolean }): Voce[] => [
  ...SEZIONI.flatMap((s) => (s.id === 'vota' && conPiatti ? [s, PIATTI] : [s])), ...(daCasa ? [SHOW] : []),
]

export const segueDaCasa = ({ stato, partecipazione }: MiaEdizione) =>
  stato === 'in_corso' && partecipazione?.presente === false

export const haPiatti = (edizione: MiaEdizione | undefined) => edizione?.piatti_esclusa === false

type Sezione = Voce & { Schermata: ComponentType<Schermata> }
