import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { creaCopia, nomeCopia, type Avanzamento } from '../lib/copia'
import { codiceDi, ErroreApi } from '../lib/errori'
import { useContesto } from './contesto'

type Stato =
  | { passo: 'ferma'; errore: string | null }
  /** Null finché non arrivano i dati della serata. */
  | { passo: 'lavora'; avanzamento: Avanzamento | null }
  | { passo: 'pronta'; avanzamento: Avanzamento; indirizzo: string; nome: string }

/** Oltre, una foto si considera persa e si passa alla prossima. */
const TROPPO = 60_000
const FERMA: Stato = { passo: 'ferma', errore: null }

/** Prepara la copia e la salva fra i download. Si ferma con `interrompi` o lasciando la schermata. */
export function useCopia(api: Api, edizione: MiaEdizione) {
  const { comincia, ricontrolla } = useContesto()
  const [stato, setStato] = useState<Stato>(FERMA)
  const lavoro = useRef<AbortController | null>(null)
  const interrompi = useCallback(() => {
    lavoro.current?.abort()
    setStato(FERMA)
  }, [])
  useEffect(() => () => lavoro.current?.abort(), [])
  const indirizzo = stato.passo === 'pronta' ? stato.indirizzo : null
  // Il file occupa posto finché ha un indirizzo. Poco dopo aver lasciato la pagina il download potrebbe non averlo
  // ancora letto tutto.
  useEffect(() => (indirizzo ? () => void setTimeout(() => URL.revokeObjectURL(indirizzo), 60_000) : undefined), [indirizzo])

  async function prepara() {
    const { signal } = (lavoro.current = new AbortController())
    comincia()
    let avanzamento: Avanzamento = { fatte: 0, totale: 0, mancanti: 0 }
    setStato({ passo: 'lavora', avanzamento: null })
    try {
      const dati = await api.copiaSerata(edizione.id)
      signal.throwIfAborted()
      const copia = await creaCopia(dati, (percorso) => scaricaFoto(api, percorso, signal), {
        segnale: signal,
        avanza: (passo) => setStato({ passo: 'lavora', avanzamento: (avanzamento = passo) }),
      })
      const nome = nomeCopia(dati.edizione)
      const indirizzo = URL.createObjectURL(copia)
      salva(indirizzo, nome)
      setStato({ passo: 'pronta', avanzamento, indirizzo, nome })
    } catch (e) {
      if (signal.aborted) return
      const errore = codiceDi(e)
      setStato({ passo: 'ferma', errore })
      if (errore === 'non_autorizzato') void ricontrolla()
    }
  }

  return { stato, prepara: () => void prepara(), interrompi }
}

async function scaricaFoto(api: Api, percorso: string, segnale: AbortSignal): Promise<Uint8Array> {
  // AbortSignal.any farebbe lo stesso, ma Safari ce l'ha solo dalla 17.4.
  const fine = new AbortController()
  const interrompi = () => fine.abort(segnale.reason)
  segnale.addEventListener('abort', interrompi)
  const orologio = setTimeout(() => fine.abort(new DOMException('Troppo lenta', 'TimeoutError')), TROPPO)
  const scarica = async () => {
    const indirizzo = await firma(api, percorso)
    fine.signal.throwIfAborted()
    const risposta = await fetch(indirizzo, { signal: fine.signal, cache: 'no-store' })
    if (!risposta.ok || !risposta.headers.get('content-type')?.startsWith('image/')) throw new Error(`Non è una foto: ${risposta.status}`)
    return new Uint8Array(await risposta.arrayBuffer())
  }
  // Anche la richiesta dell'indirizzo, che non si può annullare, non deve tenere ferma la copia.
  const interrotta = new Promise<never>((_, no) => {
    fine.signal.addEventListener('abort', () => no(fine.signal.reason), { once: true })
  })
  try {
    return await Promise.race([scarica(), interrotta])
  } finally {
    clearTimeout(orologio)
    segnale.removeEventListener('abort', interrompi)
  }
}

/** L'indirizzo della foto. A chi non ha più l'accesso lo spazio dei file risponde che non c'è: qui si distingue. */
async function firma(api: Api, percorso: string): Promise<string> {
  try {
    return await api.collegamentoFoto('foto', percorso)
  } catch (e) {
    if (codiceDi(e) === 'sconosciuto' && !(await api.accessoRegia())) throw new ErroreApi('non_autorizzato')
    throw e
  }
}

function salva(indirizzo: string, nome: string) {
  const link = document.createElement('a')
  link.href = indirizzo
  link.download = nome
  link.click()
}
