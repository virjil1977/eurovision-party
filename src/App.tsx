import { useCallback, useEffect, useState } from 'react'
import type { Api } from './api/tipi'
import { Ingresso } from './ospite/Ingresso'
import { codiceDi } from './lib/errori'
import { dimenticaInvito, giaUsato, ricordaInvito } from './ospite/invito'
import { SEZIONI } from './ospite/sezioni'
import { sostituisci, usePercorso } from './percorso'
import { Attesa } from './ui/Attesa'
import { Pagina } from './ui/Pagina'
import { Testata } from './ui/Testata'
import { useLettura } from './ui/useLettura'

/** L'app dell'ospite: decide fra ingresso e sezioni. */
export function App({ api }: { api: Api }) {
  const { sezione, codice } = usePercorso()
  // Cambia a ogni ingresso o uscita: l'accesso si rilegge da capo.
  const [giro, setGiro] = useState(0)
  const { dati: accesso, errore, rileggi } = useLettura(
    useCallback(async () => {
      const io = await api.mioProfilo()
      return { io, mie: io ? await api.mieEdizioni() : [] }
    }, [api, giro]),
  )
  // Dopo «Esci» si torna subito all'ingresso, senza aspettare nessuna risposta.
  const [uscito, setUscito] = useState(false)
  const daCapo = useCallback(() => setGiro((g) => g + 1), [])

  const io = uscito ? null : accesso?.io ?? null
  const invitoInutile = accesso !== null && io !== null && codice !== null && giaUsato(codice, accesso.mie)
  useEffect(() => {
    if (invitoInutile) sostituisci('')
  }, [invitoInutile])

  if (!accesso) return <Pagina><Attesa errore={errore} riprova={() => void rileggi()} /></Pagina>

  if (!io || (codice && !invitoInutile)) {
    return (
      <Pagina>
        <Ingresso
          key={codice} api={api} codice={codice} persona={io}
          entrato={(usato, edizione) => {
            ricordaInvito(usato, edizione)
            sostituisci('')
            setUscito(false)
            daCapo()
          }}
          rimanda={() => sostituisci('')}
        />
      </Pagina>
    )
  }

  const { id, Schermata } = SEZIONI.find((s) => s.id === sezione) ?? SEZIONI[0]
  return (
    <Pagina>
      <Testata
        voci={SEZIONI} attuale={id}
        esci={() => {
          dimenticaInvito()
          setUscito(true)
          // L'Api promette di riuscire sempre: un errore qui è un difetto, e codiceDi lo annota.
          api.esci().catch(codiceDi)
        }}
      />
      <Schermata key={giro} api={api} fuori={daCapo} />
    </Pagina>
  )
}
