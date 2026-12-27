import type { CSSProperties } from 'react'
import type { Api, InClassifica } from '../api/tipi'
import { nomeBreve, nomeMostrato } from '../lib/nomi'
import { Raggiera } from '../ui/Raggiera'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { Classifica } from './Classifica'
import { vittoria } from './commento'
import { larghezza } from './larghezza'

/** Da sinistra a destra, come su un podio vero. */
const GRADINI = [2, 1, 3]

/** Il podio Eurovision: i primi tre posti, con tutti i pari merito, e accanto la classifica degli altri. */
export function Podio({ api, classifica }: { api: Api; classifica: InClassifica[] }) {
  const altri = classifica.filter((r) => r.posto > 3)
  return (
    <div className={altri.length ? 'scena finale' : 'scena finale sola'}>
      <h1 style={larghezza(vittoria(classifica))}>{vittoria(classifica)}</h1>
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
                  <li key={p.id}>
                    <span className="persona" style={larghezza(nomeMostrato(p))}>
                      <span className="nome">{nomeBreve(p)}</span> {p.cognome}
                    </span>
                    <Anello presente={p.presente} etichetta><Ritratto api={api} persona={p} lato={72} /></Anello>
                  </li>
                ))}
              </ul>
              <div className="base">
                <span className="numero">{posto}</span>
                <span>{persone[0]!.punti} punti</span>
              </div>
            </div>
          ))}
      </section>
      {altri.length > 0 && <Classifica api={api} righe={altri} nelPodio />}
    </div>
  )
}

const gruppo = (quanti: number) => (quanti === 1 ? 'uno' : quanti <= 3 ? 'pochi' : 'tanti')
