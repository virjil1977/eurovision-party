import { useId } from 'react'
import type { MiaEdizione } from '../api/tipi'
import { etichettaEdizione } from './testi'

interface Proprieta {
  edizioni: MiaEdizione[]
  edizione: MiaEdizione
  scegli: (id: string) => void
}

/** Su quale edizione si sta lavorando, sempre in vista; una prova si riconosce subito. */
export function SceltaEdizione({ edizioni, edizione, scegli }: Proprieta) {
  const id = useId()
  return (
    <div className={edizione.prova ? 'edizione prova' : 'edizione'}>
      <label htmlFor={id}>Edizione</label>
      <select id={id} value={edizione.id} onChange={(e) => scegli(e.target.value)}>
        {edizioni.map((e) => <option key={e.id} value={e.id}>{etichettaEdizione(e)}</option>)}
      </select>
      {edizione.prova && <strong>Edizione di prova: non entra nello storico.</strong>}
    </div>
  )
}
