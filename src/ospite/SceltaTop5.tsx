import { useId, useState } from 'react'
import type { Canzone } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { SceltaInAttesa } from './AvvisoVoto'
import { ChiudiVoto } from './ChiudiVoto'
import { quanteScelte } from './statoTop5'
import type { ArchivioVoto, StatoPosto, StatoVoto } from './voto'

const PUNTI = [12, 10, 8, 7, 6]
const DETTO: Record<StatoPosto, string> = {
  salvo: 'Salvo…',
  salvato: 'Salvato',
  non_salvato: 'Non salvato, riprovo',
}

interface Proprieta {
  canzoni: Canzone[]
  voto: StatoVoto
  archivio: ArchivioVoto
  errore: string | null
  chiudi: () => Promise<void>
  chiusa: () => void
  rileggi: () => void
}

/** I cinque posti da riempire e, sotto, la chiusura. */
export function SceltaTop5({ canzoni, voto, archivio, errore, chiudi, chiusa, rileggi }: Proprieta) {
  const [chiudendo, setChiudendo] = useState(false)
  const scelte = voto.scelte ?? []
  const perPaese = [...canzoni].sort((a, b) => a.paese.localeCompare(b.paese, 'it'))
  const manca = 5 - quanteScelte(scelte)
  const inViaggio = voto.posti.some((stato) => stato === 'salvo' || stato === 'non_salvato')

  return (
    <section className="scheda" aria-label="Il tuo voto">
      <div className="posti">
        {scelte.map((scelta, i) => (
          <Posto
            key={i} numero={i + 1} scelta={scelta} stato={voto.posti[i] ?? null} disabled={chiudendo}
            canzoni={perPaese.filter((c) => c.id === scelta || !scelte.includes(c.id))}
            scegli={(canzone) => archivio.scegli(i, canzone)}
          />
        ))}
      </div>
      <SceltaInAttesa voto={voto} />
      {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
      {manca === 0 && <p className="nota">Per scambiare due canzoni, libera prima uno dei due posti.</p>}
      <ChiudiVoto
        pronto={manca === 0 && !inViaggio} scelte={scelte}
        nota={
          manca > 1 ? `Mancano ancora ${manca} posti.`
          : manca === 1 ? 'Manca ancora 1 posto.'
          : inViaggio ? 'Aspetta che tutte le scelte siano salvate.'
          : 'Hai scelto tutti e 5 i posti.'
        }
        occupato={chiudendo} occupa={setChiudendo} ricontrolla={archivio.ricontrolla} chiudi={chiudi} chiusa={chiusa} rileggi={rileggi}
      />
    </section>
  )
}

interface ProprietaPosto {
  numero: number
  scelta: string | null
  stato: StatoPosto | null
  canzoni: Canzone[]
  disabled: boolean
  scegli: (canzone: string | null) => void
}

function Posto({ numero, scelta, stato, canzoni, disabled, scegli }: ProprietaPosto) {
  const id = useId()
  return (
    <div className="posto">
      <span className="numero" aria-hidden="true">{numero}</span>
      <div className="sopra">
        <label htmlFor={id}>{numero}° posto, vale {PUNTI[numero - 1]} punti</label>
        <span role="status" className={stato ?? undefined}>{stato && DETTO[stato]}</span>
      </div>
      <select id={id} value={scelta ?? ''} disabled={disabled} onChange={(e) => scegli(e.target.value || null)}>
        <option value="">{scelta ? 'Libera questo posto' : 'Scegli chi arriva qui'}</option>
        {canzoni.map((c) => <option key={c.id} value={c.id}>{c.paese} – {c.artista}</option>)}
      </select>
    </div>
  )
}
