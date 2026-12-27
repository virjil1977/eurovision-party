import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { useLettura } from '../ui/useLettura'
import type { Schermata } from './sezioni'
import { VOTO_IGNOTO } from './voto'

const NIENTE = () => () => {}

/** Le serate che restano: le prove non contano. */
export const inStorico = ({ stato, prova }: MiaEdizione) => stato === 'conclusa' && !prova

/** Quella in corso o, se non c'è, l'ultima a cui si è partecipato. */
export const serataCorrente = (mie: MiaEdizione[]) => mie.find((e) => e.stato === 'in_corso') ?? mie[0]

/**
 * La serata in corso o, se non c'è, l'ultima a cui si è partecipato, con il proprio voto e con ciò che serve in più
 * alla schermata. Si aggiorna da sola; a serata conclusa solo se `ancheConclusa`. `altro` va tenuta stabile e riceve
 * anche tutte le proprie edizioni; null vuol dire che non si è più collegati.
 */
export function useSerata<T>(
  { api, voti, fuori, letta }: Schermata, altro: (api: Api, edizione: MiaEdizione, mie: MiaEdizione[]) => Promise<T | null>,
  ancheConclusa = false,
) {
  const { dati, errore, rileggi } = useLettura(
    useCallback(async () => {
      const dal = performance.now()
      const mie = await api.mieEdizioni()
      const edizione = serataCorrente(mie)
      const resto = edizione ? await altro(api, edizione, mie) : null
      return { serata: edizione && resto !== null ? { edizione, resto, dal } : null }
    }, [api, altro]),
  )

  const serata = dati?.serata ?? null
  const edizione = serata?.edizione
  useEffect(() => {
    if (edizione) letta(edizione)
  }, [edizione, letta])
  const id = edizione?.id ?? null
  const segue = ancheConclusa || serata?.edizione.stato !== 'conclusa'

  const archivio = useMemo(() => (id ? voti.di(id) : null), [voti, id])
  const voto = useSyncExternalStore(archivio?.ascolta ?? NIENTE, () => archivio?.stato() ?? VOTO_IGNOTO)
  // Mentre si svelano i punti il voto non può più cambiare: basta averlo letto una volta.
  const votoFermo = serata?.edizione.in_rivelazione === 'top5' && voto.salvato !== null && voto.errore === null
  const tutto = useCallback(() => {
    if (!votoFermo) archivio?.rileggi()
    return rileggi()
  }, [archivio, votoFermo, rileggi])

  useEffect(() => archivio?.rileggi(), [archivio])
  useEffect(() => (id && segue ? api.segui(id, () => void tutto()) : undefined), [api, id, segue, tutto])
  // Il database ha rifiutato una scelta: di solito perché la votazione è chiusa e qui non si sapeva ancora.
  useEffect(() => {
    if (voto.rifiuto) void rileggi()
  }, [voto.rifiuto, rileggi])
  // Nel frattempo la regia lo ha tolto o gli ha azzerato il PIN.
  const tolto = dati !== null && serata === null
  useEffect(() => {
    if (tolto) fuori()
  }, [tolto, fuori])

  return {
    /** null finché manca qualcosa da mostrare. `dal`: quando è partita la lettura, sull'orologio di performance.now(). */
    serata: serata && archivio && voto.salvato && { ...serata, archivio, salvato: voto.salvato },
    voto,
    /** Di una scelta non salvata parla invece AvvisoVoto: si ritenta da sola, e chi guarda non deve fare nulla. */
    errore: voto.posti.includes('non_salvato') ? null : errore ?? voto.errore,
    rileggi: tutto,
  }
}

/**
 * Durante lo show ogni telefono rilegge ogni 3 secondi: ciò che lo show non cambia si legge una volta e si tiene.
 * `leggi` va tenuta stabile; `scorda` fa rileggere comunque la prossima volta.
 */
export function useTenuto<T>(leggi: (api: Api) => Promise<T | null>) {
  const tenuto = useRef<T | null>(null)
  return {
    leggi: useCallback(async (api: Api, edizione: MiaEdizione) => {
      if (!edizione.in_rivelazione) tenuto.current = null
      return (tenuto.current ??= await leggi(api))
    }, [leggi]),
    scorda: () => {
      tenuto.current = null
    },
  }
}
