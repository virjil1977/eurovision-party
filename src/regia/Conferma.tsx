import { useState, type ReactNode } from 'react'
import { spiega } from './testi'
import { useAzione } from './useAzione'

interface Proprieta extends ProprietaDomanda {
  /** Il pulsante che apre la domanda. */
  testo: string
  aspetto?: string
  /** L'id della nota che spiega quando premerlo. */
  descritto?: string
}

/**
 * Un pulsante che prima di agire chiede conferma, nella pagina. A domanda aperta il suo senso non deve cambiare: se
 * dipende da un dato che può cambiare da solo, quel dato va nella `key`, così la domanda si chiude.
 */
export function Conferma({ testo, aspetto = 'bottone contorno', disabled, descritto, ...domanda }: Proprieta) {
  const [passo, setPasso] = useState<'fermo' | 'conferma' | 'tornato'>('fermo')
  if (passo === 'conferma') {
    return (
      <Domanda
        {...domanda} disabled={disabled} rinuncia={() => setPasso('tornato')}
        fatto={() => {
          setPasso('tornato')
          domanda.fatto?.()
        }}
      />
    )
  }
  return (
    <button
      type="button" className={aspetto} disabled={disabled} autoFocus={passo === 'tornato'}
      aria-describedby={descritto}
      onClick={() => setPasso('conferma')}
    >
      {testo}
    </button>
  )
}

interface ProprietaDomanda {
  /** Per esempio mentre un altro comando lavora: spegne anche il «Sì» di una domanda già aperta. */
  disabled?: boolean
  /** Che cosa succede se si conferma. */
  chiede: ReactNode
  si: string
  azione: () => Promise<unknown>
  rileggi: () => Promise<unknown>
  /** Se si è persa la risposta: vedi useAzione. */
  inDubbio?: () => void
  /** Che cosa aggiungere a un errore. */
  consiglio?: (codice: string) => string
  /** Dopo che è riuscita. */
  fatto?: () => void
}

/** La sola domanda, per chi ha già il suo pulsante; `rinuncia` la chiude. */
export function Domanda({ disabled, chiede, si, azione, rileggi, inDubbio, consiglio, fatto, rinuncia }: ProprietaDomanda & { rinuncia: () => void }) {
  const { occupato, errore, fai } = useAzione(rileggi)
  return (
    <div className="conferma">
      <p role="alert">{chiede}</p>
      {errore && <p className="errore" role="alert">{spiega(errore)}.{consiglio?.(errore)}</p>}
      <div className="scelta">
        <button
          type="button" className="bottone" disabled={occupato || disabled}
          onClick={async () => {
            if (await fai(azione, inDubbio)) fatto?.()
          }}
        >
          {occupato ? 'Un momento…' : si}
        </button>
        <button type="button" className="bottone contorno" disabled={occupato} autoFocus onClick={rinuncia}>Annulla</button>
      </div>
    </div>
  )
}
