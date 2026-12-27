import { useEffect, useReducer, useState } from 'react'
import type { Api, StatoOspite } from '../api/tipi'
import { nomeBreve } from '../lib/nomi'
import { DaCasa } from '../ui/DaCasa'
import { Ritratto } from '../ui/Ritratto'
import { larghezza, larghezzaACapo } from './larghezza'

/** Di chi partecipa, solo ciò che si può mostrare a tutti: niente sul voto. */
export type Arrivato = Pick<StatoOspite, 'persona' | 'nome' | 'cognome' | 'nickname' | 'foto' | 'presente'>

/** Oltre, dal divano i nomi non si leggerebbero più: l'ultimo posto dice quanti altri ci sono. */
const POSTI = 24
const SALUTO = 6000

/** Chi partecipa, in ordine di arrivo su questo schermo. Va tenuto montato anche senza nessuno: così saluta il primo. */
export function Arrivati({ api, ospiti }: { api: Api; ospiti: Arrivato[] }) {
  const arrivi = useArrivi(ospiti)
  if (!arrivi.length) return null
  const inScena = arrivi.length > POSTI ? arrivi.slice(1 - POSTI) : arrivi
  const altri = arrivi.length - inScena.length
  const caselle = arrivi.length <= 2 ? 'enormi' : arrivi.length <= 6 ? 'grandi' : arrivi.length <= 12 ? 'medie' : 'piccole'
  return (
    <ul className={`arrivati ${caselle}`} aria-label="Chi partecipa">
      {inScena.map(({ ospite, salutato }) => (
        <li key={ospite.persona} className={salutato ? 'salutato' : undefined}>
          <Volto api={api} persona={ospite} />
          <div>
            <Nome>{salutato ? `Ciao, ${nomeBreve(ospite)}!` : nomeBreve(ospite)}</Nome>
            {!salutato && <span className="cognome" style={larghezza(ospite.cognome)}>{ospite.cognome}</span>}
            {!ospite.presente && <DaCasa />}
          </div>
        </li>
      ))}
      {altri > 0 && <li className="altri">e altri {altri}</li>}
    </ul>
  )
}

function Nome({ children }: { children: string }) {
  return <span className="nome" style={larghezzaACapo(children)}>{children}</span>
}

interface Arrivo {
  persona: string
  /** Fino a quando salutarlo; 0 se c'era già all'apertura. */
  fino: number
}

function useArrivi(ospiti: Arrivato[]): { ospite: Arrivato; salutato: boolean }[] {
  const [{ letti, arrivi }, setStato] = useState(() => (
    { letti: ospiti, arrivi: ospiti.map(({ persona }): Arrivo => ({ persona, fino: 0 })) }
  ))
  if (letti !== ospiti) {
    const rimasti = arrivi.filter((a) => ospiti.some((o) => o.persona === a.persona))
    const nuovi = ospiti.filter((o) => !arrivi.some((a) => a.persona === o.persona))
    const fino = Date.now() + SALUTO
    setStato({ letti: ospiti, arrivi: [...rimasti, ...nuovi.map(({ persona }) => ({ persona, fino }))] })
  }

  const [, ridisegna] = useReducer((n: number) => n + 1, 0)
  const adesso = Date.now()
  const prossimo = Math.min(...arrivi.map((a) => a.fino).filter((fino) => fino > adesso))
  useEffect(() => {
    if (prossimo === Infinity) return
    const orologio = setTimeout(ridisegna, prossimo - Date.now())
    return () => clearTimeout(orologio)
  })

  return arrivi.flatMap(({ persona, fino }) => {
    const ospite = ospiti.find((o) => o.persona === persona)
    return ospite ? [{ ospite, salutato: fino > adesso }] : []
  })
}

/** Il ritratto; quando cambia foto resta quella di prima finché la nuova non è arrivata tutta. */
function Volto({ api, persona }: { api: Api; persona: Arrivato }) {
  const { foto } = persona
  const [arrivata, setArrivata] = useState<string | null>(null)
  useEffect(() => {
    if (!foto) setArrivata(null)
  }, [foto])
  const mostrata = foto && arrivata
  return (
    <div className="volto">
      <span key={mostrata ?? 'simbolo'}><Ritratto api={api} persona={{ ...persona, foto: mostrata }} lato={64} /></span>
      {foto !== mostrata && (
        <span key={foto} className="in-arrivo" onLoadCapture={() => setArrivata(foto)}>
          <Ritratto api={api} persona={persona} lato={64} />
        </span>
      )}
    </div>
  )
}
