import { useEffect, useReducer } from 'react'
import type { Finale } from '../lib/finali'

const SECONDO = 1000
const ORA_ITALIANA = { timeZone: 'Europe/Rome' }
const giorno = new Intl.DateTimeFormat('it-IT', { ...ORA_ITALIANA, weekday: 'long', day: 'numeric', month: 'long' })
const ora = new Intl.DateTimeFormat('it-IT', { ...ORA_ITALIANA, hour: '2-digit', minute: '2-digit' })

/** Quanto manca alla finale. Ogni secondo si ridisegna solo lui; allo zero avvisa chi lo mostra, che lo toglie. */
export function ContoAllaRovescia({ finale, alloZero }: { finale: Finale; alloZero: () => void }) {
  const { anno, inizio } = finale
  const [, ridisegna] = useReducer((n: number) => n + 1, 0)
  // Sempre dall'orologio, mai togliendo uno: così si rimette in pari dopo una pausa del computer.
  const manca = Math.max(0, inizio.getTime() - Date.now())
  useEffect(() => {
    const alProssimo = ((manca - 1) % SECONDO) + 1
    const orologio = setTimeout(() => (Date.now() < inizio.getTime() ? ridisegna() : alloZero()), alProssimo)
    return () => clearTimeout(orologio)
  })

  const secondi = Math.ceil(manca / SECONDO)
  const voci: [numero: number, uno: string, tanti: string][] = [
    [Math.floor(secondi / 86_400), 'giorno', 'giorni'],
    [Math.floor(secondi / 3600) % 24, 'ora', 'ore'],
    [Math.floor(secondi / 60) % 60, 'minuto', 'minuti'],
    [secondi % 60, 'secondo', 'secondi'],
  ]
  // «timer»: chi usa un lettore di schermo lo legge quando vuole, senza sentirsi annunciare ogni secondo.
  return (
    <div className="conto" role="timer">
      <div className="voci">
        {voci.map(([numero, uno, tanti]) => (
          <span key={uno} className="voce"><strong>{numero}</strong> {numero === 1 ? uno : tanti}</span>
        ))}
      </div>
      <p>
        <span>Finale Eurovision {anno}</span>
        <span className="punto"> · </span>
        <span>{giorno.format(inizio)}, ore {ora.format(inizio)}</span>
      </p>
    </div>
  )
}
