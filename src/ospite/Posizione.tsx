import type { ReactNode } from 'react'
import type { Api, Persona } from '../api/tipi'
import { nomeMostrato } from '../lib/nomi'
import { Ritratto } from '../ui/Ritratto'

interface Proprieta {
  api: Api
  /** Va tenuta stabile fra un disegno e l'altro: vedi Ritratto. */
  persona: Pick<Persona, 'nome' | 'cognome' | 'nickname' | 'foto'>
  posto: number
  mia: boolean
  /** Che cosa ha ottenuto. */
  children: ReactNode
}

/** Una riga di graduatoria: posto, ritratto, nome e risultato. */
export function Posizione({ api, persona, posto, mia, children }: Proprieta) {
  return (
    <span className="posizione">
      <span className="numero">{posto}°</span>
      <Ritratto api={api} persona={persona} lato={40} />
      <span className="nome">{nomeMostrato(persona)}{mia && <span className="tu">tu</span>}</span>
      <span className="valore">{children}</span>
    </span>
  )
}
