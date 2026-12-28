import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { Attesa } from '../ui/Attesa'
import { Testata } from '../ui/Testata'
import { useLettura } from '../ui/useLettura'
import { ContestoRegia, type Contesto, type InDubbio, type Memoria } from './contesto'
import { NuovaEdizione } from './NuovaEdizione'
import { SceltaEdizione } from './SceltaEdizione'
import { SEZIONI } from './sezioni'
import { alle, spiega } from './testi'
import { useUfficiale } from './useUfficiale'

const RIPROVA = 3000

interface Proprieta {
  api: Api
  sezione: string
  memoria: Memoria
  ricontrolla: () => Promise<void>
  esci: () => void
}

/** La regia dopo l'accesso: l'edizione su cui si lavora e le sezioni. */
export function Sala({ api, sezione, memoria, ricontrolla, esci }: Proprieta) {
  const { dati: edizioni, errore, rileggi } = useLettura(useCallback(() => api.mieEdizioni(), [api]))
  const [scelta, setScelta] = useState(memoria.edizione)
  useEffect(() => void (memoria.edizione = scelta), [memoria, scelta])
  /** Un'edizione appena creata che le letture non danno ancora. */
  const [attesa, setAttesa] = useState<string | null>(null)
  const [dubbio, setDubbio] = useState<InDubbio | null>(null)
  const [esito, setEsito] = useState<string | null>(null)
  const { id, Schermata } = SEZIONI.find((s) => s.id === sezione) ?? SEZIONI[0]
  useEffect(() => {
    document.documentElement.scrollTop = 0
    setEsito(null)
  }, [id])
  useEffect(() => {
    if (errore === 'non_autorizzato') void ricontrolla()
  }, [errore, ricontrolla])
  // Senza edizioni nessuna diretta avvisa: finché manca una lettura buona si riprova da qui.
  const incompleta = attesa !== null || (edizioni !== null && errore !== null)
  useEffect(() => {
    if (!incompleta) return
    const orologio = setInterval(() => void rileggi(), RIPROVA)
    return () => clearInterval(orologio)
  }, [incompleta, rileggi])

  let voluta = scelta
  if (edizioni && attesa && edizioni.some((e) => e.id === attesa)) {
    voluta = attesa
    setAttesa(null)
  }
  if (edizioni && dubbio?.riuscita(edizioni)) {
    voluta = dubbio.apre?.(edizioni) ?? voluta
    setDubbio(null)
    setEsito(dubbio.esito)
  }
  // La scelta si fissa subito: se cambia lo stato di un'edizione non si deve passare a un'altra senza accorgersene.
  const edizione = edizioni?.find((e) => e.id === voluta) ?? (edizioni && predefinita(edizioni))
  if (edizione && edizione.id !== scelta) setScelta(edizione.id)

  const ufficiale = useUfficiale(api, edizione ?? null)
  const contesto = useMemo<Contesto>(
    () => ({ comincia: () => setEsito(null), segna: setDubbio, ricontrolla, bozze: memoria.bozze, ufficiale }),
    [ricontrolla, memoria, ufficiale],
  )
  const { lettura } = ufficiale

  const notizia = attesa ? 'Edizione creata. La apro appena torna il collegamento.' : esito
  const avviso = <p className="esito" role="status">{notizia}</p>
  return (
    <ContestoRegia.Provider value={contesto}>
      <Testata marchio="Regia" voci={SEZIONI} attuale={id} esci={esci} />
      <p className="altrove"><a className="bottone testo" href="#/">Vai alla pagina degli ospiti</a></p>
      {!edizioni ? <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
        : edizione ? (
          <>
            <SceltaEdizione
              edizioni={edizioni} edizione={edizione}
              scegli={(altra) => {
                setScelta(altra)
                setAttesa(null)
                setEsito(null)
              }}
            />
            {avviso}
            {lettura?.a === 'ricevuta' && id !== 'regia/risultato' && (
              <p className="esito ricevuta" role="status">
                Classifica ricevuta alle {alle(lettura.quando)}: confrontala con la TV. <a href="#/regia/risultato">Vedi i primi 7</a>
              </p>
            )}
            <Schermata key={edizione.id} {...{ api, edizione, edizioni }} ricarica={rileggi} apri={setAttesa} />
          </>
        ) : (
          <>
            {avviso}
            <main className="colonna stretta">
              <h1>Prepara</h1>
              {!attesa && (
                <p>Non c'è ancora nessuna edizione. Per provare il sito senza rischi, comincia da una prova.</p>
              )}
              <NuovaEdizione api={api} edizioni={edizioni} ricarica={rileggi} apri={setAttesa} />
            </main>
          </>
        )}
    </ContestoRegia.Provider>
  )
}

const predefinita = (edizioni: MiaEdizione[]) =>
  edizioni.find((e) => e.stato === 'in_corso') ?? edizioni.find((e) => e.stato === 'preparazione') ?? edizioni[0]
