import { useCallback, useEffect, useState } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { Attesa } from '../ui/Attesa'
import { Pagina } from '../ui/Pagina'
import { Testata } from '../ui/Testata'
import { useLettura } from '../ui/useLettura'
import { Accesso } from './Accesso'
import { NuovaEdizione } from './NuovaEdizione'
import { SceltaEdizione } from './SceltaEdizione'
import { SEZIONI } from './sezioni'
import { spiega } from './testi'

/** La regia: prima l'accesso, poi le sue sezioni. */
export function Regia({ api, sezione }: { api: Api; sezione: string }) {
  /** null finché non si sa. */
  const [dentro, setDentro] = useState<boolean | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const controlla = useCallback(async () => {
    setErrore(null)
    try {
      setDentro(await api.accessoRegia())
    } catch (e) {
      setErrore(codiceDi(e))
    }
  }, [api])
  useEffect(() => void controlla(), [controlla])

  if (dentro === null) {
    return <Pagina><Attesa errore={errore} testo={spiega} riprova={() => void controlla()} /></Pagina>
  }
  if (!dentro) return <Pagina><Accesso api={api} entrato={() => setDentro(true)} /></Pagina>
  return (
    <Pagina>
      <Sala
        api={api} sezione={sezione} dubbio={controlla}
        esci={() => {
          setDentro(false)
          api.esci().catch(codiceDi)
        }}
      />
    </Pagina>
  )
}

interface ProprietaSala {
  api: Api
  sezione: string
  /** Il database ha negato una lettura: forse l'accesso non vale più. */
  dubbio: () => Promise<void>
  esci: () => void
}

function Sala({ api, sezione, dubbio, esci }: ProprietaSala) {
  const { dati: edizioni, errore, rileggi } = useLettura(useCallback(() => api.mieEdizioni(), [api]))
  const [scelta, setScelta] = useState<string | null>(null)
  const { id, Schermata } = SEZIONI.find((s) => s.id === sezione) ?? SEZIONI[0]
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [id])
  useEffect(() => {
    if (errore === 'non_autorizzato') void dubbio()
  }, [errore, dubbio])

  // La scelta si fissa subito: se cambia lo stato di un'edizione non si deve passare a un'altra senza accorgersene.
  const edizione = edizioni?.find((e) => e.id === scelta) ?? (edizioni && predefinita(edizioni))
  if (edizione && edizione.id !== scelta) setScelta(edizione.id)

  return (
    <>
      <Testata marchio="Regia" voci={SEZIONI} attuale={id} esci={esci} />
      {!edizioni ? <Attesa errore={errore} testo={spiega} riprova={() => void rileggi()} />
        : edizione ? (
          <>
            <SceltaEdizione edizioni={edizioni} edizione={edizione} scegli={setScelta} />
            <Schermata key={edizione.id} {...{ api, edizione, edizioni }} ricarica={rileggi} scegli={setScelta} />
          </>
        ) : (
          <main className="colonna stretta">
            <h1>Prepara</h1>
            <p>Non c'è ancora nessuna edizione. Per provare il sito senza rischi, comincia da una prova.</p>
            <NuovaEdizione api={api} edizioni={edizioni} ricarica={rileggi} scegli={setScelta} />
          </main>
        )}
    </>
  )
}

const predefinita = (edizioni: MiaEdizione[]) =>
  edizioni.find((e) => e.stato === 'in_corso') ?? edizioni.find((e) => e.stato === 'preparazione') ?? edizioni[0]
