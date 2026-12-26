import type { ReactNode } from 'react'
import { Raggiera } from '../ui/Raggiera'

/** Un titolo e una frase, quando non c'è altro da mostrare. */
export function Cartello({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <div className="scena cartello">
      <Raggiera />
      <h1>{titolo}</h1>
      <p>{children}</p>
    </div>
  )
}
