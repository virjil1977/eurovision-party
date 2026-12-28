import { useEffect, useRef, type CSSProperties } from 'react'
import type { Api, VistaShow } from '../api/tipi'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { commento } from './commento'
import { larghezza } from './larghezza'

type Top5 = NonNullable<VistaShow['top5']>

/**
 * Chi è in scena: prima i soli numeri, poi le nazioni che ha scelto, una alla volta dalla settima alla prima (i tempi
 * sono in tv.css), e quando la regia li svela i punti. Se la regia ha fretta le nazioni che mancano compaiono con i punti.
 */
export function Concorrente({ api, corrente, classifica }: { api: Api; corrente: NonNullable<Top5['corrente']>; classifica: Top5['classifica'] }) {
  const { totale, pronostici } = corrente
  const { nome } = corrente
  const frase = commento(classifica, corrente.id)
  // Tornando indietro dai punti le nazioni si sono già viste.
  const viste = useRef(false)
  useEffect(() => {
    if (totale !== null) viste.current = true
  }, [totale])
  const stato = totale !== null ? 'svelato' : viste.current ? '' : 'scopre'
  return (
    <section className={`concorrente ${stato}`.trim()} aria-label="Concorrente in gara">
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
            <strong>{totale} {totale === 1 ? 'punto' : 'punti'}</strong>
            <span style={larghezza(frase)}>{frase}</span>
          </>
        )}
      </div>
    </section>
  )
}
