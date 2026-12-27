import { useId, useState } from 'react'
import type { Api, MiaEdizione, Segreti } from '../api/tipi'
import { indirizzoInvito } from '../lib/indirizzi'
import { QR } from '../ui/QR'
import { Conferma } from './Conferma'
import { nomeEdizione } from './testi'

interface Proprieta {
  api: Api
  edizione: MiaEdizione
  segreti: Segreti
  rileggi: () => Promise<void>
}

/** I due modi di entrare: il QR da esporre in casa e il link per chi segue da casa sua. */
export function Inviti({ api, edizione, segreti, rileggi }: Proprieta) {
  /** I codici che si stavano cambiando quando si è persa la risposta. */
  const [inDubbio, setInDubbio] = useState<string | null>(null)
  return (
    <section className="scheda" aria-label="Inviti">
      <h2>Inviti</h2>
      {import.meta.env.DEV && (
        <p className="nota">Sito di sviluppo: questo QR e questo link portano a questo computer. Non stamparli.</p>
      )}
      <p>Alla festa si entra inquadrando questo QR. Chi entra così risulta presente.</p>
      <div className="foglio">
        <strong>Eurovision Party</strong>
        <span>{nomeEdizione(edizione)}</span>
        <QR indirizzo={indirizzoInvito(segreti.codice)} />
        <span>Inquadra il QR con il telefono</span>
      </div>
      <button type="button" className="bottone" onClick={() => window.print()}>Stampa il QR</button>
      <LinkDaCasa key={segreti.codice_casa} anno={edizione.anno} codice={segreti.codice_casa} />
      {inDubbio !== null && inDubbio !== segreti.codice && (
        <p className="nota" role="status">Fatto: i codici sono cambiati.</p>
      )}
      <Conferma
        key={segreti.codice} testo="Cambia i codici" si="Sì, cambia"
        chiede={
          'Vuoi cambiare il QR, il link e il codice? Quelli stampati o già inviati smettono di funzionare: andranno ' +
          'rifatti. Chi è già entrato resta dentro.'
        }
        azione={() => api.rigeneraCodice(edizione.id)} rileggi={rileggi}
        inDubbio={() => setInDubbio(segreti.codice)}
      />
    </section>
  )
}

function LinkDaCasa({ anno, codice }: { anno: number; codice: string }) {
  const indirizzo = indirizzoInvito(codice)
  const id = useId()
  const [esito, setEsito] = useState<string | null>(null)

  async function copia() {
    try {
      await navigator.clipboard.writeText(indirizzo)
      setEsito('Link copiato.')
    } catch {
      setEsito('Non riesco a copiarlo: selezionalo e copialo a mano.')
    }
  }

  async function condividi() {
    setEsito(null)
    try {
      await navigator.share({
        title: `Eurovision Party ${anno}`, text: `Segui da casa l'Eurovision Party ${anno} e vota i primi 5:`, url: indirizzo,
      })
    } catch (e) {
      // Chi chiude il pannello senza scegliere non ha sbagliato nulla.
      if ((e as Error).name !== 'AbortError') setEsito('Non riesco a condividerlo: prova a copiarlo.')
    }
  }

  return (
    <>
      <div className="campo">
        <label htmlFor={id}>Link per chi è da casa</label>
        <input id={id} type="text" readOnly value={indirizzo} onFocus={(e) => e.target.select()} />
      </div>
      <p className="codice-casa">Oppure il codice da scrivere: <b>{codice}</b></p>
      <p className="nota">
        Link e codice sono solo per chi segue da casa sua: vota la top 5, ma non risulta alla festa. Il codice si legge
        anche in TV.
      </p>
      <div className="scelta">
        <button type="button" className="bottone bianco" onClick={() => void copia()}>Copia il link</button>
        {typeof navigator.share === 'function' && (
          <button type="button" className="bottone bianco" onClick={() => void condividi()}>Condividi il link</button>
        )}
      </div>
      {esito && <p className="nota" role="status">{esito}</p>}
    </>
  )
}
