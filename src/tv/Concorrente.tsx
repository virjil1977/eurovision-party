import type { CSSProperties } from 'react'
import type { Api, VistaShow } from '../api/tipi'
import { nomeCorto, nomeMostrato } from '../lib/nomi'
import { Ritratto } from '../ui/Ritratto'
import { Accorciato } from './Accorciato'
import { Anello } from './Anello'
import { IN_COLONNA } from './Classifica'
import { commento } from './commento'
import { larghezza, sta } from './larghezza'

/** La frase sotto i punti ha tre righe; con la classifica su due colonne sono più corte. */
const PER_RIGA = 62
const PER_RIGA_STRETTA = 42

type Top5 = NonNullable<VistaShow['top5']>

/** Chi è in scena: i suoi 5 pronostici e, quando la regia li svela, i punti. */
export function Concorrente({ api, corrente, classifica }: { api: Api; corrente: NonNullable<Top5['corrente']>; classifica: Top5['classifica'] }) {
  const { totale, pronostici } = corrente
  const nome = nomeMostrato(corrente)
  const intera = commento(classifica, corrente.id)
  const siVede = sta(intera, classifica.length > IN_COLONNA ? PER_RIGA_STRETTA : PER_RIGA, 3)
  const frase = siVede ? intera : commento(classifica, corrente.id, nomeCorto)
  return (
    <section className={totale === null ? 'concorrente' : 'concorrente svelato'} aria-label="Concorrente in gara">
      <div className="chi">
        <h2 style={larghezza(nome)}>{nome}</h2>
        <Anello presente={corrente.presente} etichetta><Ritratto api={api} persona={corrente} lato={96} /></Anello>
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
            <span style={larghezza(frase)}><Accorciato intero={intera} corto={frase} /></span>
          </>
        )}
      </div>
    </section>
  )
}
