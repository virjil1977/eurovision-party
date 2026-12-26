import { ErroreApi } from '../lib/errori'

/** Che cosa non va quando una richiesta non riceve risposta; null se l'archivio ora risponde. */
export type Diagnosi = () => Promise<'rete' | 'archivio_in_pausa' | null>

// Supabase risponde 540 quando il progetto è in pausa.
const IN_PAUSA = 540

/** Gli errori delle parti di supabase-js (dati, accessi, file) hanno forme diverse: qui diventano un codice. */
export async function traduci(errore: unknown, stato: number | undefined, diagnosi: Diagnosi): Promise<ErroreApi> {
  const e = (errore ?? {}) as { message?: string; code?: string; status?: number; statusCode?: string }
  // Lo spazio dei file risponde 400 anche a un rifiuto: il motivo vero è in statusCode, se è un numero.
  const s = stato ?? (Number(e.statusCode) || e.status)
  // `raise exception 'codice'` nelle funzioni del database.
  if (e.code === 'P0001' && e.message) return new ErroreApi(e.message)
  if (!s) return new ErroreApi((await diagnosi()) ?? 'rete')
  if (s === IN_PAUSA) return new ErroreApi('archivio_in_pausa')
  if (s === 401 || s === 403 || e.code === '42501') return new ErroreApi('non_autorizzato')
  if (s === 429) return new ErroreApi('troppe_richieste')
  return new ErroreApi('sconosciuto')
}

/**
 * Se l'archivio non risponde ma il sito sì, il collegamento c'è: è l'archivio a dormire. Serve perché il
 * browser può nascondere la risposta 540 e mostrarla come una rete assente.
 */
export async function diagnosi(url: string, chiave: string): ReturnType<Diagnosi> {
  if (!navigator.onLine) return 'rete'
  const archivio = await prova(`${url}/auth/v1/settings`, { headers: { apikey: chiave } })
  if (archivio) return archivio.status === IN_PAUSA ? 'archivio_in_pausa' : null
  const sito = await prova(location.href, { method: 'HEAD', cache: 'no-store' })
  return sito ? 'archivio_in_pausa' : 'rete'
}

/** Le richieste cadute insieme condividono la stessa diagnosi. */
export function unaAllaVolta(diagnosi: Diagnosi): Diagnosi {
  let inCorso: ReturnType<Diagnosi> | null = null
  return () =>
    (inCorso ??= diagnosi().finally(() => {
      inCorso = null
    }))
}

function prova(indirizzo: string, opzioni: RequestInit): Promise<Response | null> {
  return fetch(indirizzo, { ...opzioni, signal: AbortSignal.timeout(5000) }).catch(() => null)
}
