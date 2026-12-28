import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Api } from '../api/tipi'
import { comEra, type Cambio } from '../lib/punteggio'
import { Ritratto } from '../ui/Ritratto'
import { suoniComplessiva, tempiComplessiva, type Evento } from './audio/passi'
import { animazioniRidotte } from './audio/useAudio'
import { IN_COLONNA } from './Classifica'
import { larghezzaACapo } from './larghezza'

/** Con meno righe non si allargano oltre questa misura. */
const RIGHE_MINIME = 7

interface Proprieta {
  api: Api
  righe: Cambio[]
  /** I punteggi di una prova non si salvano: va detto. */
  prova: boolean
  dalVivo: boolean
  suona?: (eventi: Evento[]) => void
}

/**
 * La classifica generale, dopo il podio: prima com'era, poi i punteggi nuovi uno alla volta dall'ultimo, infine
 * ognuno scivola al suo posto. Le righe sono nella pagina già nell'ordine finale: a spostarle è solo il CSS.
 */
export function Complessiva({ api, righe, prova, dalVivo, suona }: Proprieta) {
  const [ordinata, setOrdinata] = useState(!dalVivo)
  const { punteggi, scambio } = tempiComplessiva(righe)
  // Le righe si rileggono di continuo, ma la scena parte una volta sola.
  const allInizio = useRef({ righe, scambio, suona })
  useEffect(() => {
    if (!dalVivo) return
    const { righe, scambio, suona } = allInizio.current
    const orologi = [
      setTimeout(() => suona?.(suoniComplessiva(righe, animazioniRidotte())), 0),
      setTimeout(() => setOrdinata(true), scambio * 1000),
    ]
    return () => orologi.forEach(clearTimeout)
  }, [dalVivo])

  const doppia = righe.length > IN_COLONNA
  const perColonna = Math.max(RIGHE_MINIME, doppia ? Math.ceil(righe.length / 2) : righe.length)
  const ordine = ordinata ? righe : comEra(righe)
  // La prima volta partono tutti pari: un «1» per ognuno non direbbe nulla.
  const tuttiPari = righe.every((r) => r.postoPrima === 1)
  return (
    <section className="complessiva" aria-label="Classifica generale">
      <h2>Classifica generale</h2>
      {prova && <p>È una prova: questi punteggi non si salvano.</p>}
      <ol
        className={`classifica${doppia ? ' doppia' : ''}`}
        style={{ '--righe': righe.length, '--per-colonna': perColonna, '--linee': 2 } as CSSProperties}
      >
        {righe.map((r) => {
          const n = ordine.indexOf(r)
          const di = r.presente === null ? 0 : r.dopo - r.prima
          return (
            <li
              key={r.id} className={[di > 0 && 'sale', di < 0 && 'scende', r.presente === null && 'fermo', ordinata && 'arrivata'].filter(Boolean).join(' ')}
              style={{
                '--n': n, '--riga': n % perColonna, '--colonna': Math.floor(n / perColonna), '--quando': `${punteggi.get(r.id) ?? 0}s`,
              } as CSSProperties}
            >
              <span className="posizione">{ordinata ? r.posto : tuttiPari ? '–' : r.postoPrima}</span>
              <span className="anello"><Ritratto api={api} persona={r} lato={36} /></span>
              <span className="nome" style={larghezzaACapo(r.nome, 2)}>{r.nome}</span>
              <span className="punteggi">
                {di !== 0 && <span className={dalVivo ? 'prima viva' : 'prima'}><span className="solo-voce">prima </span>{r.prima}</span>}
                <strong className={dalVivo && r.presente !== null ? 'nuovo' : undefined}>{r.dopo}</strong>
                <Delta di={di} dalVivo={dalVivo} />
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Di quanto è cambiato il punteggio: verde chi sale, rosso chi scende. Il posto c'è per tutti, così i numeri restano in colonna. */
function Delta({ di, dalVivo }: { di: number; dalVivo: boolean }) {
  if (!di) return <span className="delta" />
  return (
    <span className={`delta ${di > 0 ? 'su' : 'giu'}${dalVivo ? ' nuovo' : ''}`}>
      <span aria-hidden="true">{di > 0 ? `▲ +${di}` : `▼ −${-di}`}</span>
      <span className="solo-voce">, in {di > 0 ? 'crescita' : 'calo'} di {Math.abs(di)}</span>
    </span>
  )
}
