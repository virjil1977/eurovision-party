import type { CSSProperties } from 'react'
import type { Api, VistaShow } from '../api/tipi'
import { nomeMostrato } from '../lib/nomi'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { commento } from './commento'
import { larghezza } from './larghezza'

type Top5 = NonNullable<VistaShow['top5']>

/** Chi è in scena: i suoi 5 pronostici e, quando la regia li svela, i punti. */
export function Concorrente({ api, corrente, classifica }: { api: Api; corrente: NonNullable<Top5['corrente']>; classifica: Top5['classifica'] }) {
  const { totale, pronostici } = corrente
  const nome = nomeMostrato(corrente)
  const frase = commento(classifica, corrente.id)
  return (
    <section className={totale === null ? 'concorrente' : 'concorrente svelato'} aria-label="Concorrente in gara">
      <div className="chi">
        <Ritratto api={api} persona={corrente} lato={96} />
        <h2 style={larghezza(nome)}>{nome}{!corrente.presente && <> <DaCasa /></>}</h2>
      </div>
      <ol className="pronostici" aria-label="I suoi pronostici">
        {pronostici.map(({ posto, paese, punti }) => (
          <li key={posto} className={punti ? 'giusto' : undefined} style={{ '--n': posto } as CSSProperties}>
            <span className="numero">{posto}</span>
            <span className="paese">{paese}</span>
            {punti !== null && <span className="vale">{punti ? `+${punti}` : 0}</span>}
          </li>
        ))}
      </ol>
      <div className="totale" aria-live="polite">
        {totale !== null && (
          <>
            <strong>{totale} punti</strong>
            <span style={larghezza(frase)}>{frase}</span>
          </>
        )}
      </div>
    </section>
  )
}
