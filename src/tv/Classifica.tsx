import type { CSSProperties } from 'react'
import type { Api, InClassifica } from '../api/tipi'
import { nomeCorto, nomeMostrato } from '../lib/nomi'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { Accorciato } from './Accorciato'
import { Anello } from './Anello'
import { larghezzaACapo, sta } from './larghezza'
import { useTelefono } from './useTelefono'

/** Oltre, in TV una colonna sola non si leggerebbe più dal divano. */
export const IN_COLONNA = 16
/** Con meno righe non si allargano oltre questa misura. */
const RIGHE_MINIME = 8

/** Quanti caratteri ha in TV una riga di un nome, alla misura minima. */
const PER_RIGA = { una: 38, due: 22 }
const PER_RIGA_NEL_PODIO = { una: 28, due: 20 }
/** E sul telefono più stretto, dove le righe di testo sono tre. Accanto alla casetta c'è meno posto. */
const PER_RIGA_AL_TELEFONO = { festa: 19, casa: 15 }

interface Proprieta {
  api: Api
  righe: InClassifica[]
  /** Chi ha appena avuto i punti: la sua riga è in evidenza. */
  evidenza?: string
  /** Accanto al podio, dove è più stretta. */
  nelPodio?: boolean
}

/**
 * Le righe sono messe in posizione dal CSS (tv.css): quando ne entra una, le altre scivolano al loro nuovo posto.
 * In TV sta sempre tutta sullo schermo, sul telefono scorre con la pagina.
 */
export function Classifica({ api, righe, evidenza, nelPodio = false }: Proprieta) {
  const telefono = useTelefono()
  const doppia = righe.length > IN_COLONNA
  const perColonna = Math.max(RIGHE_MINIME, doppia ? Math.ceil(righe.length / 2) : righe.length)
  // Quante righe di testo può avere un nome in TV senza uscire dalla sua.
  const linee = doppia && perColonna <= 10 ? 3 : 2
  const perRiga = (nelPodio ? PER_RIGA_NEL_PODIO : PER_RIGA)[doppia ? 'due' : 'una']
  const ciSta = (r: InClassifica) => (telefono
    ? sta(nomeMostrato(r), PER_RIGA_AL_TELEFONO[r.presente ? 'festa' : 'casa'], 3)
    : sta(nomeMostrato(r), perRiga, linee))
  const mostrato = (r: InClassifica) => (ciSta(r) ? nomeMostrato(r) : nomeCorto(r))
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
          <span className="nome" style={larghezzaACapo(mostrato(r), linee)}><Accorciato intero={nomeMostrato(r)} corto={mostrato(r)} /></span>
          {!r.presente && <DaCasa />}
          <strong>{r.punti}<span className="solo-voce"> punti</span></strong>
        </li>
      ))}
    </ol>
  )
}
