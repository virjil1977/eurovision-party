import type { CSSProperties } from 'react'
import type { Api, InClassifica } from '../api/tipi'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { larghezzaACapo } from './larghezza'

/** Oltre, in TV una colonna sola non si leggerebbe più dal divano. */
export const IN_COLONNA = 16
/** Con meno righe non si allargano oltre questa misura. */
const RIGHE_MINIME = 8

interface Proprieta {
  api: Api
  righe: InClassifica[]
  /** Chi ha appena avuto i punti: la sua riga è in evidenza. */
  evidenza?: string
}

/**
 * Le righe sono messe in posizione dal CSS (tv.css): quando ne entra una, le altre scivolano al loro nuovo posto.
 * In TV sta sempre tutta sullo schermo, sul telefono scorre con la pagina.
 */
export function Classifica({ api, righe, evidenza }: Proprieta) {
  const doppia = righe.length > IN_COLONNA
  const perColonna = Math.max(RIGHE_MINIME, doppia ? Math.ceil(righe.length / 2) : righe.length)
  // Quante righe di testo può avere un nome in TV senza uscire dalla sua.
  const linee = doppia && perColonna <= 10 ? 3 : 2
  return (
    <ol
      className={doppia ? 'classifica doppia' : 'classifica'} aria-label="Classifica"
      style={{ '--righe': righe.length, '--per-colonna': perColonna, '--linee': linee } as CSSProperties}
    >
      {righe.map((r, i) => (
        <li
          key={r.id} className={r.id === evidenza ? 'evidenza' : undefined}
          style={{ '--n': i, '--riga': i % perColonna, '--colonna': Math.floor(i / perColonna) } as CSSProperties}
        >
          <span className="posizione">{r.posto}</span>
          <Anello presente={r.presente}><Ritratto api={api} persona={r} lato={36} /></Anello>
          <span className="nome" style={larghezzaACapo(r.nome, linee)}>{r.nome}</span>
          {!r.presente && <DaCasa />}
          <strong>{r.punti}<span className="solo-voce"> punti</span></strong>
        </li>
      ))}
    </ol>
  )
}
