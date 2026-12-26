import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'

// Solo per i test.

export type Risposta = { data?: unknown; error?: unknown; status?: number }
export const ok = (data: unknown): Risposta => ({ data, error: null, status: 200 })
export const sql = (codice: string): Risposta => ({ data: null, error: { message: codice, code: 'P0001' }, status: 400 })
// Come arriva da storage-js quando la richiesta non parte: senza status.
export const fileNonInviato = { name: 'StorageUnknownError', message: 'Failed to fetch' }
export const senzaRete: Risposta = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }

/** Un client Supabase finto: annota le richieste, nell'ordine, e risponde ciò che gli si dice. */
export function clienteFinto() {
  const richieste: string[] = []
  const risposte: Record<string, Risposta[]> = {}
  const risposta = (nome: string, predefinita: Risposta) => {
    const coda = risposte[nome]
    return Promise.resolve(coda ? (coda.length > 1 ? coda.shift()! : coda[0]!) : predefinita)
  }
  let sessione: object | null = { access_token: 'x' }
  let avvisaUscita = () => {}
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: sessione }, error: null as unknown })),
    signInAnonymously: vi.fn(async () => {
      richieste.push('accesso anonimo')
      sessione = {}
      return { data: {}, error: null as unknown }
    }),
    signInWithPassword: vi.fn(async (_chi: { email: string; password: string }) => {
      richieste.push('accesso con email')
      sessione = {}
      return { data: {}, error: null as unknown }
    }),
    onAuthStateChange: vi.fn((ascolta: (evento: string) => void) => {
      avvisaUscita = () => ascolta('SIGNED_OUT')
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    signOut: vi.fn(async (_come: { scope: string }) => {
      richieste.push('uscita')
      sessione = null
      avvisaUscita()
      return { error: null as unknown }
    }),
  }
  const rpc = vi.fn((nome: string, _parametri?: object) => {
    richieste.push(nome)
    return risposta(nome, ok(null))
  })
  const letture: { tabella: string; colonne: string; filtri: unknown[][] }[] = []
  const from = (tabella: string) => {
    const lettura = { tabella, colonne: '', filtri: [] as unknown[][] }
    letture.push(lettura)
    const q: Record<string, unknown> = {
      select: (colonne: string) => ((lettura.colonne = colonne), q),
      then: (si: never, no: never) => risposta(tabella, ok([])).then(si, no),
    }
    for (const nome of ['eq', 'order', 'limit', 'maybeSingle']) {
      q[nome] = (...valori: unknown[]) => (lettura.filtri.push([nome, ...valori]), q)
    }
    return q
  }
  const storage = {
    from: (spazio: string) => ({
      upload: vi.fn((percorso: string) => {
        richieste.push(`carica ${spazio}/${percorso}`)
        return risposta('upload', ok({}))
      }),
      remove: vi.fn((percorsi: string[]) => {
        richieste.push(`cancella ${spazio}: ${percorsi.join(' ')}`)
        return risposta('remove', ok([]))
      }),
      createSignedUrl: vi.fn((percorso: string) => {
        richieste.push(`firma ${spazio}/${percorso}`)
        return risposta('firma', ok({ signedUrl: `https://foto/${percorso}` }))
      }),
    }),
  }
  const canali: { ascolti: Record<string, unknown>[]; evento: () => void; stato: (s: string) => void }[] = []
  const channel = vi.fn((_nome: string, _opzioni?: object) => {
    const canale = { ascolti: [] as Record<string, unknown>[], evento: () => {}, stato: (_: string) => {} }
    canali.push(canale)
    const c = {
      on: (_tipo: string, filtro: Record<string, unknown>, fn: () => void) => {
        canale.ascolti.push(filtro)
        canale.evento = fn
        return c
      },
      subscribe: (fn: (s: string) => void) => ((canale.stato = fn), c),
    }
    return c
  })
  const removeChannel = vi.fn(async () => 'ok')
  return {
    sb: { auth, rpc, from, storage, channel, removeChannel } as unknown as SupabaseClient,
    auth, rpc, letture, richieste, risposte, canali, channel, removeChannel,
    senzaSessione: () => (sessione = null),
  }
}
