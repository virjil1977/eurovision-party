import type { ComponentType } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import type { Voce } from '../ui/Testata'
import { Dopo } from './Dopo'
import { Piatti } from './Piatti'
import { Prepara } from './Prepara'
import { Risultato } from './Risultato'
import { Serata } from './Serata'
import { Show } from './Show'

export interface Schermata {
  api: Api
  /** Quella scelta in alto: tutte le schermate lavorano su di lei. */
  edizione: MiaEdizione
  edizioni: MiaEdizione[]
  /** Rilegge le edizioni. */
  ricarica: () => Promise<void>
  /** Passa a lavorare su un'edizione appena creata, appena una lettura la dà. */
  apri: (edizione: string) => void
}

type Sezione = Voce & { Schermata: ComponentType<Schermata> }

/** Le sezioni della regia, nell'ordine della testata; l'indirizzo è #/<id>. La prima è quella di partenza. */
export const SEZIONI: [Sezione, ...Sezione[]] = [
  { id: 'regia/prepara', nome: 'Prepara', Schermata: Prepara },
  { id: 'regia/piatti', nome: 'Piatti', Schermata: Piatti },
  { id: 'regia/serata', nome: 'Votazione', Schermata: Serata },
  { id: 'regia/risultato', nome: 'Risultato', Schermata: Risultato },
  { id: 'regia/show', nome: 'Show', Schermata: Show },
  { id: 'regia/dopo', nome: 'Dopo', Schermata: Dopo },
]
