import type { CSSProperties } from 'react'
import type { Api, InClassifica } from '../api/tipi'
import { Raggiera } from '../ui/Raggiera'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { larghezza } from './larghezza'

/** Da sinistra a destra, come su un podio vero. */
const GRADINI = [2, 1, 3]

/** I primi tre posti, con tutti i pari merito. */
export function Gradini({ api, classifica }: { api: Api; classifica: InClassifica[] }) {
  return (
    <section className="podio" aria-label="Podio">
      <Raggiera />
      {GRADINI.map((posto) => ({ posto, persone: classifica.filter((r) => r.posto === posto) }))
        .filter(({ persone }) => persone.length)
        .map(({ posto, persone }) => (
          <div
            key={posto} className={`gradino posto-${posto} ${gruppo(persone.length)}`}
            style={{ '--quanti': persone.length } as CSSProperties}
          >
            <ul>
              {persone.map((p) => (
                <li key={p.id} data-persona={p.id}>
                  <span className="persona" style={larghezza(p.nome)}><span className="nome">{p.nome}</span></span>
                  <Anello presente={p.presente} etichetta><Ritratto api={api} persona={p} lato={72} /></Anello>
                </li>
              ))}
            </ul>
            <div className="base">
              <span className="numero">{posto}</span>
              <span>{persone[0]!.punti} {persone[0]!.punti === 1 ? 'punto' : 'punti'}</span>
            </div>
          </div>
        ))}
    </section>
  )
}

const gruppo = (quanti: number) => (quanti === 1 ? 'uno' : quanti <= 3 ? 'pochi' : 'tanti')
