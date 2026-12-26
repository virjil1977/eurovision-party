import { useId } from 'react'
import type { Canzone } from '../api/tipi'

interface Proprieta {
  numero: number
  vale?: number
  scelta: string | null
  canzoni: Canzone[]
  disabled: boolean
  /** Che cosa dire accanto all'etichetta, e la classe che lo colora. */
  detto?: string
  stato?: string
  scegli: (canzone: string | null) => void
}

/** Uno dei cinque posti, con il menu delle canzoni ancora libere. */
export function Posto({ numero, vale, scelta, canzoni, disabled, detto, stato, scegli }: Proprieta) {
  const id = useId()
  return (
    <div className="posto">
      <span className="numero" aria-hidden="true">{numero}</span>
      <div className="sopra">
        <label htmlFor={id}>{numero}° posto{vale && `, vale ${vale} punti`}</label>
        <span role="status" className={stato}>{detto}</span>
      </div>
      <select id={id} value={scelta ?? ''} disabled={disabled} onChange={(e) => scegli(e.target.value || null)}>
        <option value="">{scelta ? 'Libera questo posto' : 'Scegli chi arriva qui'}</option>
        {canzoni.map((c) => <option key={c.id} value={c.id}>{c.paese} – {c.artista}</option>)}
      </select>
    </div>
  )
}

export const inOrdineDiPaese = (canzoni: Canzone[]) =>
  [...canzoni].sort((a, b) => a.paese.localeCompare(b.paese, 'it'))

export const restano = (posti: number) =>
  posti === 1 ? 'Manca ancora 1 posto.' : `Mancano ancora ${posti} posti.`
