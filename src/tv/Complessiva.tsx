import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Api } from '../api/tipi'
import { nomeCorto, nomeMostrato } from '../lib/nomi'
import { comEra, type Cambio } from '../lib/punteggio'
import { Ritratto } from '../ui/Ritratto'
import { Punteggio } from '../ui/Variazione'
import { Accorciato } from './Accorciato'
import { suoniComplessiva, tempiComplessiva, type Evento } from './audio/passi'
import { animazioniRidotte } from './audio/useAudio'
import { IN_COLONNA } from './Classifica'
import { larghezzaACapo, sta } from './larghezza'

/** Con meno righe non si allargano oltre questa misura. */
const RIGHE_MINIME = 7
/** Quanti caratteri ha una riga di un nome, alla misura minima. */
const PER_RIGA = { una: 34, due: 14 }

interface Proprieta {
  api: Api
  righe: Cambio[]
  /** I punteggi di una prova non si salvano: va detto. */
  prova: boolean
  dalVivo: boolean
  suona?: (eventi: Evento[]) => void
}

/**
 * La classifica complessiva accanto al podio: prima com'era, poi i punteggi nuovi uno alla volta dall'ultimo, infine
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
  const perRiga = PER_RIGA[doppia ? 'due' : 'una']
  const mostrato = (r: Cambio) =>
    [nomeMostrato(r), nomeCorto(r)].find((nome) => sta(nome, perRiga, 2)) ?? `${r.nome} ${[...r.cognome][0]}.`
  return (
    <section className="complessiva" aria-label="Classifica complessiva">
      <h2>Classifica complessiva</h2>
      {prova && <p>È una prova: questi punteggi non si salvano.</p>}
      <ol
        className={`classifica${doppia ? ' doppia' : ''}${righe.some((r) => r.prima !== null) ? ' con-passato' : ''}`}
        style={{ '--righe': righe.length, '--per-colonna': perColonna, '--linee': 2 } as CSSProperties}
      >
        {righe.map((r) => {
          const n = ordine.indexOf(r)
          const sale = r.presente !== null && r.posto < (r.postoPrima ?? Infinity)
          return (
            <li
              key={r.id} className={`${sale ? 'sale' : ''} ${r.presente === null ? 'fermo' : ''}`}
              style={{
                '--n': n, '--riga': n % perColonna, '--colonna': Math.floor(n / perColonna), '--quando': `${punteggi.get(r.id) ?? 0}s`,
              } as CSSProperties}
            >
              <span className="posizione">{(ordinata ? r.posto : r.postoPrima) ?? '–'}</span>
              <span className="anello"><Ritratto api={api} persona={r} lato={36} /></span>
              <span className="nome" style={larghezzaACapo(mostrato(r), 2)}><Accorciato intero={nomeMostrato(r)} corto={mostrato(r)} /></span>
              <span className="punteggi">
                {r.presente !== null && r.prima !== null && <span className={dalVivo ? 'prima viva' : 'prima'}><span className="solo-voce">prima </span>{r.prima}</span>}
                <strong className={dalVivo && r.presente !== null ? 'nuovo' : undefined}>
                  <Punteggio punteggio={r.dopo} variazione={r.prima === null ? 0 : r.dopo - r.prima} />
                </strong>
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
