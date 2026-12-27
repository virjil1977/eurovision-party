import { useState } from 'react'
import type { Canzone } from '../api/tipi'
import { messaggio } from '../lib/errori'
import { POSTI, PUNTI } from '../lib/punti'
import { inOrdineDiPaese, Posto, restano } from '../ui/Posto'
import { SceltaInAttesa } from './AvvisoVoto'
import { ChiudiVoto } from './ChiudiVoto'
import { TueNote } from './Nota'
import type { StatoNote } from './note'
import { quanteScelte } from './statoTop5'
import type { ArchivioVoto, StatoPosto, StatoVoto } from './voto'

const DETTO: Record<StatoPosto, string> = {
  salvo: 'Salvo…',
  salvato: 'Salvato',
  non_salvato: 'Non salvato, riprovo',
}

const dettoDi = (stato: StatoPosto | null) => (stato ? { stato, detto: DETTO[stato] } : {})

interface Proprieta {
  canzoni: Canzone[]
  note: StatoNote
  voto: StatoVoto
  archivio: ArchivioVoto
  errore: string | null
  chiudi: () => Promise<void>
  chiusa: () => void
  rileggi: () => void
}

/** Le proprie note in un riquadro a parte e, sotto, i sette posti da riempire e la chiusura. */
export function SceltaTop5({ canzoni, note, voto, archivio, errore, chiudi, chiusa, rileggi }: Proprieta) {
  const [chiudendo, setChiudendo] = useState(false)
  const scelte = voto.scelte ?? []
  const perPaese = inOrdineDiPaese(canzoni)
  const manca = POSTI - quanteScelte(scelte)
  const inViaggio = voto.posti.some((stato) => stato === 'salvo' || stato === 'non_salvato')

  return (
    <>
      <TueNote note={note} canzoni={canzoni} />
      <section className="scheda" aria-label="Il tuo voto">
        <div className="posti">
          {scelte.map((scelta, i) => (
            <Posto
              key={i} numero={i + 1} nota={`vale ${PUNTI[i]} punti`} scelta={scelta} disabled={chiudendo}
              canzoni={perPaese.filter((c) => c.id === scelta || !scelte.includes(c.id))}
              scegli={(canzone) => archivio.scegli(i, canzone)} {...dettoDi(voto.posti[i] ?? null)}
            />
          ))}
        </div>
        <SceltaInAttesa voto={voto} />
        {errore && <p className="errore" role="alert">{messaggio(errore)}</p>}
        {manca === 0 && <p className="nota">Per scambiare due canzoni, libera prima uno dei due posti.</p>}
        <ChiudiVoto
          pronto={manca === 0 && !inViaggio} scelte={scelte}
          nota={
            manca ? restano(manca)
            : inViaggio ? 'Aspetta che tutte le scelte siano salvate.'
            : 'Hai scelto tutti e 7 i posti.'
          }
          occupato={chiudendo} occupa={setChiudendo} ricontrolla={archivio.ricontrolla} chiudi={chiudi} chiusa={chiusa} rileggi={rileggi}
        />
      </section>
    </>
  )
}
