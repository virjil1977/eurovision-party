import type { ReactNode } from 'react'
import { Raggiera } from '../ui/Raggiera'

/** Un titolo e una frase, o il conto alla rovescia se c'è, quando non c'è altro da mostrare. */
export function Cartello({ titolo, conto, children }: { titolo: string; conto?: ReactNode; children: ReactNode }) {
  return (
    <div className="scena cartello">
      <Raggiera />
      <h1>{titolo}</h1>
      {conto || <p>{children}</p>}
    </div>
  )
}
