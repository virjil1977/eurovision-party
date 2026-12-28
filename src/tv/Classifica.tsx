import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { Api, Mini } from '../api/tipi'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { Anello } from './Anello'
import { larghezzaACapo } from './larghezza'

/** Oltre, in TV una colonna sola non si leggerebbe più dal divano. */
export const IN_COLONNA = 16
/** Con meno righe non si allargano oltre questa misura. */
const RIGHE_MINIME = 8

/** Senza `punti` il numero non si vede. `celle` dice da dove vengono, una colonna per gioco; `freccia` va dopo. */
type Riga = Mini & { posto: number; punti?: number | null; freccia?: ReactNode; classe?: string; celle?: { nome: string; punti: number }[] }

interface Proprieta {
  api: Api
  righe: Riga[]
  /** Chi non ha ancora avuto i punti: sta sotto agli altri, senza numeri. */
  attesa?: Mini[]
  /** Chi ha appena avuto i punti: la sua riga è in evidenza. */
  evidenza?: string
  /** Chi è in scena e aspetta i suoi punti. */
  inScena?: string
  /** Se le righe cambieranno posto: vedi sotto. */
  ferma?: boolean
}

/**
 * Le righe sono messe in posizione dal CSS (tv.css): quando ne entra una, le altre scivolano al loro nuovo posto.
 * Se c'è chi aspetta, o con `ferma`, nella pagina l'ordine non cambia mai: una riga spostata dal browser salterebbe invece di scivolare.
 * In TV sta sempre tutta sullo schermo, sul telefono scorre con la pagina.
 */
export function Classifica({ api, righe, attesa = [], evidenza, inScena, ferma: daSubito = false }: Proprieta) {
  const tutte: (Mini & Partial<Riga>)[] = [...righe, ...attesa]
  const ferma = useRef(daSubito)
  if (attesa.length) ferma.current = true
  const nellaPagina = tutte.map((r, i) => ({ r, i }))
  if (ferma.current) nellaPagina.sort((a, b) => (a.r.id < b.r.id ? -1 : 1))
  const doppia = tutte.length > IN_COLONNA
  const perColonna = Math.max(RIGHE_MINIME, doppia ? Math.ceil(tutte.length / 2) : tutte.length)
  // Quante righe di testo può avere un nome in TV senza uscire dalla sua.
  const linee = doppia && perColonna <= 10 ? 3 : 2
  return (
    <ol
      className={doppia ? 'classifica doppia' : 'classifica'} aria-label="Classifica"
      style={{ '--righe': tutte.length, '--per-colonna': perColonna, '--linee': linee } as CSSProperties}
    >
      {nellaPagina.map(({ r, i }) => (
        <li
          key={r.id} data-persona={r.id}
          className={r.id === evidenza ? 'evidenza' : r.posto !== undefined ? r.classe : r.id === inScena ? 'aspetta in-scena' : 'aspetta'}
          style={{ '--n': i, '--riga': i % perColonna, '--colonna': Math.floor(i / perColonna) } as CSSProperties}
        >
          <span className="posizione">{r.posto}</span>
          <Anello presente={r.presente}><Ritratto api={api} persona={r} lato={36} /></Anello>
          <span className="nome" style={larghezzaACapo(r.nome, linee)}>{r.nome}</span>
          {!r.presente && <DaCasa />}
          {r.celle ? (
            <span className="celle">
              {r.celle.map((c) => <span key={c.nome}><span className="solo-voce">{c.nome} </span>{c.punti}</span>)}
              <Punti quanti={r.punti!} />
            </span>
          ) : r.punti != null && <Punti quanti={r.punti} />}
          {r.freccia}
        </li>
      ))}
    </ol>
  )
}

const Punti = ({ quanti }: { quanti: number }) => (
  <strong>{quanti}<span className="solo-voce"> {quanti === 1 ? 'punto' : 'punti'}</span></strong>
)
