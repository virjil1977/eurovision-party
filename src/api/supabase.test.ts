import { AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { creaApi, type Ruolo } from './supabase'

type Risposta = { data?: unknown; error?: unknown; status?: number }
const ok = (data: unknown): Risposta => ({ data, error: null, status: 200 })
const sql = (codice: string): Risposta => ({ data: null, error: { message: codice, code: 'P0001' }, status: 400 })
// Come arriva da storage-js quando la richiesta non parte: senza status.
const fileNonInviato = { name: 'StorageUnknownError', message: 'Failed to fetch' }
const senzaRete: Risposta = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }

/** Un client Supabase finto: annota le richieste, nell'ordine, e risponde ciò che gli si dice. */
function clienteFinto() {
  const richieste: string[] = []
  const risposte: Record<string, Risposta[]> = {}
  const risposta = (nome: string, predefinita: Risposta) => {
    const coda = risposte[nome]
    return Promise.resolve(coda ? (coda.length > 1 ? coda.shift()! : coda[0]!) : predefinita)
  }
  let sessione: object | null = { access_token: 'x' }
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: sessione }, error: null as unknown })),
    signInAnonymously: vi.fn(async () => {
      richieste.push('accesso anonimo')
      sessione = {}
      return { data: {}, error: null as unknown }
    }),
    signOut: vi.fn(async (_come: { scope: string }) => {
      richieste.push('uscita')
      sessione = null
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

let c: ReturnType<typeof clienteFinto>
const diagnosi = vi.fn(async () => null as 'rete' | 'archivio_in_pausa' | null)
const api = (ruolo: Ruolo = 'ospite') => creaApi(c.sb, ruolo, diagnosi)
beforeEach(() => {
  c = clienteFinto()
  diagnosi.mockReset().mockResolvedValue(null)
})

describe('ingresso', () => {
  it("crea l'accesso anonimo solo entrando, e una volta sola", async () => {
    c.senzaSessione()
    c.risposte.entra = [ok({ esito: 'pin_da_creare', persona: null, edizione: null }), ok({ esito: 'ok', persona: 'p', edizione: 'e' })]
    const a = api()
    expect(await a.mioProfilo()).toBeNull()
    expect(c.richieste).toEqual([])

    expect((await a.entra('ABC', 'Pina', 'Finta')).esito).toBe('pin_da_creare')
    expect(await a.entra('ABC', 'Pina', 'Finta', '1234')).toEqual({ esito: 'ok', persona: 'p', edizione: 'e' })
    expect(c.richieste).toEqual(['accesso anonimo', 'entra', 'entra'])
    expect(c.rpc).toHaveBeenLastCalledWith('entra', { p_codice: 'ABC', p_nome: 'Pina', p_cognome: 'Finta', p_pin: '1234' })
  })

  it('se la risposta si perde dà «rete»; ripetuta, usa lo stesso accesso', async () => {
    c.senzaSessione()
    c.risposte.entra = [senzaRete, ok({ esito: 'ok', persona: 'p', edizione: 'e' })]
    const a = api()
    await expect(a.entra('ABC', 'Pina', 'Finta', '1234')).rejects.toMatchObject({ codice: 'rete' })
    expect((await a.entra('ABC', 'Pina', 'Finta', '1234')).esito).toBe('ok')
    expect(c.richieste.filter((r) => r === 'accesso anonimo')).toHaveLength(1)
  })

  it('senza rete non crea un secondo accesso al posto di quello che non riesce a rinnovare', async () => {
    c.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) })
    await expect(api().entra('ABC', 'Pina', 'Finta')).rejects.toMatchObject({ codice: 'rete' })
    await expect(api().mioProfilo()).rejects.toMatchObject({ codice: 'rete' })
    expect(c.richieste).toEqual([])
  })

  it("se l'accesso del telefono non esiste più ne crea uno nuovo", async () => {
    c.risposte.entra = [
      { data: null, error: { message: 'violates foreign key', code: '23503' }, status: 409 },
      ok({ esito: 'ok', persona: 'p', edizione: 'e' }),
    ]
    expect((await api().entra('ABC', 'Pina', 'Finta', '1234')).esito).toBe('ok')
    expect(c.richieste).toEqual(['entra', 'uscita', 'accesso anonimo', 'entra'])
  })

  it('esce solo da questo telefono, anche se il server non risponde', async () => {
    c.auth.signOut.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) })
    await expect(api().esci()).resolves.toBeUndefined()
    expect(c.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('funzioni del database', () => {
  // Il gioco dell'anno arriva con il Task 16.
  const PIATTI = ['salva_piatto', 'elimina_piatto', 'vota_piatto', 'imposta_punti_piatto']

  it('le chiama tutte, con i parametri scritti nelle migrazioni', async () => {
    const cartella = 'supabase/migrations'
    const testo = readdirSync(cartella).map((f) => readFileSync(`${cartella}/${f}`, 'utf8')).join('\n')
    const firme = new Map(
      [...testo.matchAll(/create (?:or replace )?function public\.(\w+)\(([^)]*)\)/g)]
        .map(([, nome, parametri]) => [nome!, [...parametri!.matchAll(/\bp_\w+/g)].map(([p]) => p).sort()]),
    )
    PIATTI.forEach((nome) => firme.delete(nome))
    c.risposte.partecipazioni = [ok({ persone: { id: 'io' } })]
    for (const nome of ['elimina_foto', 'imposta_foto_profilo', 'rimuovi_partecipante', 'elimina_persona', 'elimina_prova']) {
      c.risposte[nome] = [ok({ foto: [], profili: [], piatti: [] })]
    }

    const a = api()
    const diverse = ['segui', 'esci', 'mioProfilo', 'mieEdizioni', 'edizioneInCorso', 'collegamentoFoto']
    for (const nome of Object.keys(a).filter((n) => !diverse.includes(n))) {
      await (a as unknown as Record<string, (...v: unknown[]) => Promise<unknown>>)[nome]!('1', '2', '3', '4')
    }
    const chiamate = new Map(c.rpc.mock.calls.map(([nome, p]) => [nome, Object.keys(p ?? {}).sort()]))
    expect(Object.fromEntries(chiamate)).toEqual(Object.fromEntries(firme))
  })
})

describe('errori', () => {
  const codice = async (r: Risposta) => {
    c.risposte.chiudi_voto = [r]
    return api().chiudiVoto('e', 'top5').then(() => 'nessuno', (e) => e.codice)
  }

  it('riporta il codice sollevato dal database', async () => {
    expect(await codice(sql('voto_incompleto'))).toBe('voto_incompleto')
  })
  it("riconosce l'archivio in pausa, dalla risposta o dalla diagnosi", async () => {
    expect(await codice({ data: null, error: { message: '', code: '' }, status: 540 })).toBe('archivio_in_pausa')
    diagnosi.mockResolvedValue('archivio_in_pausa')
    expect(await codice(senzaRete)).toBe('archivio_in_pausa')
  })
  it('traduce permessi negati, troppe richieste e tutto il resto', async () => {
    const con = (status: number, code = '') => codice({ data: null, error: { message: 'dettaglio tecnico', code }, status })
    expect(await con(403, '42501')).toBe('non_autorizzato')
    expect(await con(401, 'PGRST301')).toBe('non_autorizzato')
    expect(await con(429)).toBe('troppe_richieste')
    expect(await con(500, 'XX000')).toBe('sconosciuto')
    expect(diagnosi).not.toHaveBeenCalled()
  })
})

describe('letture', () => {
  it('non chiede mai tutte le colonne', async () => {
    c.risposte.partecipazioni = [ok([])]
    for (const ruolo of ['ospite', 'regia'] as const) {
      const a = api(ruolo)
      await a.mieEdizioni()
      await a.canzoni('e')
      await a.mioVoto('e')
      await a.foto('e')
      await a.risultati('e')
    }
    await api().mioProfilo()
    expect(c.letture.length).toBeGreaterThanOrEqual(11)
    for (const { tabella, colonne } of c.letture) {
      expect(colonne, tabella).not.toBe('')
      expect(colonne, tabella).not.toContain('*')
    }
  })

  it('mette nel voto cinque posti, vuoti dove manca la scelta', async () => {
    c.risposte.voti_top5 = [ok([{ posto: 4, canzone: 'd' }, { posto: 1, canzone: 'a' }])]
    expect(await api().mioVoto('e')).toEqual(['a', null, null, 'd', null])
  })

  it("all'ospite dà le sue edizioni con presenza e chiusure, dalla più recente", async () => {
    const mia = (id: string, anno: number, stato: string) =>
      ({ presente: anno === 2027, top5_chiuso: false, piatti_chiuso: false, edizioni: { id, anno, stato } })
    c.risposte.partecipazioni = [ok([mia('a', 2027, 'conclusa'), mia('b', 2028, 'in_corso')])]
    const edizioni = await api().mieEdizioni()
    expect(edizioni.map((e) => [e.id, e.partecipazione!.presente])).toEqual([['b', false], ['a', true]])
    expect((await api().edizioneInCorso())!.id).toBe('b')
  })

  it('alla regia dà tutte le edizioni, senza partecipazione', async () => {
    c.risposte.edizioni = [ok([{ id: 'a', anno: 2027, stato: 'preparazione' }])]
    expect(await api('regia').mieEdizioni()).toEqual([{ id: 'a', anno: 2027, stato: 'preparazione', partecipazione: null }])
    expect(await api('regia').edizioneInCorso()).toBeNull()
  })
})

describe('foto', () => {
  const vuoti = { foto: [], profili: [], piatti: [] }
  const io = () => (c.risposte.partecipazioni = [ok({ persone: { id: 'io', nome: 'Pina', cognome: 'Finta', foto: null } })])

  it.each([
    ['elimina_foto', (a: ReturnType<typeof api>) => a.eliminaFoto('f')],
    ['rimuovi_partecipante', (a: ReturnType<typeof api>) => a.rimuoviPartecipante('e', 'p')],
    ['elimina_persona', (a: ReturnType<typeof api>) => a.eliminaPersona('p')],
    ['elimina_prova', (a: ReturnType<typeof api>) => a.eliminaProva('e')],
    ['imposta_foto_profilo', (a: ReturnType<typeof api>) => a.impostaFotoProfilo(null)],
  ])('%s: prima la funzione, poi i file che restituisce', async (nome, azione) => {
    c.risposte[nome] = [ok({ foto: ['1.jpg', '1_m.jpg'], profili: ['p.jpg'], piatti: [] })]
    await azione(api())
    expect(c.richieste).toEqual([nome, 'cancella foto: 1.jpg 1_m.jpg', 'cancella profili: p.jpg'])
  })

  it('un file che non si cancella non fa fallire l’azione, né ferma gli altri', async () => {
    c.risposte.elimina_foto = [ok({ foto: ['1.jpg'], profili: ['p.jpg'], piatti: [] })]
    c.risposte.remove = [{ data: null, error: fileNonInviato }]
    await expect(api().eliminaFoto('f')).resolves.toBeUndefined()
    expect(c.richieste).toHaveLength(3)
  })

  it('se la funzione rifiuta non cancella nessun file', async () => {
    c.risposte.elimina_foto = [sql('non_autorizzato')]
    await expect(api().eliminaFoto('f')).rejects.toMatchObject({ codice: 'non_autorizzato' })
    expect(c.richieste).toEqual(['elimina_foto'])
  })

  it('carica foto e miniatura, poi le registra', async () => {
    io()
    c.risposte.registra_foto = [ok('nuova')]
    expect(await api().caricaFoto('e', 'u', new Blob(), new Blob())).toBe('nuova')
    expect(c.richieste).toEqual(['carica foto/e/io/u.jpg', 'carica foto/e/io/u_m.jpg', 'registra_foto'])
    expect(c.rpc).toHaveBeenLastCalledWith('registra_foto', { p_edizione: 'e', p_percorso: 'e/io/u.jpg', p_miniatura: 'e/io/u_m.jpg' })
  })

  it('ritentando, un file già arrivato va bene così', async () => {
    io()
    c.risposte.upload = [{ data: null, error: { name: 'StorageApiError', message: 'exists', status: 400, statusCode: '409' } }]
    c.risposte.registra_foto = [ok('nuova')]
    expect(await api().caricaFoto('e', 'u', new Blob(), new Blob())).toBe('nuova')
  })

  it('se il caricamento non riesce non registra nulla', async () => {
    io()
    c.risposte.upload = [{ data: null, error: fileNonInviato }]
    await expect(api().caricaProfilo(new Blob())).rejects.toMatchObject({ codice: 'rete' })
    expect(c.richieste).toHaveLength(1)
  })

  it('cambiando la foto profilo cancella quella di prima', async () => {
    io()
    c.risposte.imposta_foto_profilo = [ok({ ...vuoti, profili: ['io/vecchia.jpg'] })]
    const percorso = await api().caricaProfilo(new Blob())
    expect(percorso).toMatch(/^io\/[0-9a-f-]{36}\.jpg$/)
    expect(c.richieste).toEqual([`carica profili/${percorso}`, 'imposta_foto_profilo', 'cancella profili: io/vecchia.jpg'])
  })

  it('riusa il collegamento a un file finché vale', async () => {
    vi.useFakeTimers()
    const a = api()
    expect(await a.collegamentoFoto('foto', 'x.jpg')).toBe('https://foto/x.jpg')
    await a.collegamentoFoto('foto', 'x.jpg')
    expect(c.richieste).toHaveLength(1)
    vi.advanceTimersByTime(60 * 60 * 1000)
    await a.collegamentoFoto('foto', 'x.jpg')
    expect(c.richieste).toHaveLength(2)
    vi.useRealTimers()
  })
})

describe('segui', () => {
  const quando = vi.fn()
  let visibile: string
  beforeEach(() => {
    vi.useFakeTimers()
    quando.mockReset()
    visibile = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibile as 'visible')
    c.risposte.edizioni = [ok({ in_rivelazione: null })]
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  const inOnda = () => (c.risposte.edizioni = [ok({ in_rivelazione: 'top5' })])
  const passano = (secondi: number) => vi.advanceTimersByTimeAsync(secondi * 1000)
  const tabelle = () => c.canali[0]!.ascolti.map((a) => a.table)

  it("ascolta le tabelle della sua edizione; lo show solo per la regia", () => {
    const smetti = api().segui('e', quando)
    expect(tabelle()).toEqual(['edizioni', 'partecipazioni', 'foto'])
    expect(c.canali[0]!.ascolti.map((a) => a.filter)).toEqual(['id=eq.e', 'edizione=eq.e', 'edizione=eq.e'])
    smetti()
    c.canali.length = 0
    api('regia').segui('e', quando)()
    expect(tabelle()).toContain('show')
  })

  it('rilegge a ogni modifica e a ogni riconnessione', async () => {
    const smetti = api().segui('e', quando)
    c.canali[0]!.stato('SUBSCRIBED')
    expect(quando).toHaveBeenCalledTimes(1)
    c.canali[0]!.evento()
    expect(quando).toHaveBeenCalledTimes(2)
    c.canali[0]!.stato('CHANNEL_ERROR')
    c.canali[0]!.stato('SUBSCRIBED')
    expect(quando).toHaveBeenCalledTimes(3)
    smetti()
  })

  it('durante lo show rilegge ogni 3 secondi, fuori dallo show no', async () => {
    const smetti = api().segui('e', quando)
    c.canali[0]!.stato('SUBSCRIBED')
    await passano(9)
    expect(quando).toHaveBeenCalledTimes(1)
    inOnda()
    c.canali[0]!.evento()
    await passano(9)
    expect(quando).toHaveBeenCalledTimes(5)
    c.risposte.edizioni = [ok({ in_rivelazione: null })]
    await passano(3)
    quando.mockClear()
    await passano(9)
    expect(quando).not.toHaveBeenCalled()
    smetti()
  })

  it('senza diretta rilegge ogni 3 secondi: lo show può iniziare senza che arrivi l’avviso', async () => {
    const smetti = api().segui('e', quando)
    c.canali[0]!.stato('TIMED_OUT')
    await passano(6)
    expect(quando).toHaveBeenCalledTimes(2)
    smetti()
  })

  it('a schermo spento tace, e rilegge appena torna in primo piano', async () => {
    inOnda()
    const smetti = api().segui('e', quando)
    c.canali[0]!.stato('SUBSCRIBED')
    await passano(0)
    quando.mockClear()
    visibile = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await passano(9)
    expect(quando).not.toHaveBeenCalled()
    visibile = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(quando).toHaveBeenCalledTimes(1)
    smetti()
  })

  it('quando smette chiude canale e orologio', async () => {
    inOnda()
    const smetti = api().segui('e', quando)
    c.canali[0]!.stato('SUBSCRIBED')
    await passano(3)
    smetti()
    quando.mockClear()
    expect(c.removeChannel).toHaveBeenCalledWith(c.channel.mock.results[0]!.value)
    expect(vi.getTimerCount()).toBe(0)
    c.canali[0]!.evento()
    c.canali[0]!.stato('CLOSED')
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('online'))
    await passano(9)
    expect(quando).not.toHaveBeenCalled()
  })

  it('due schermate sulla stessa edizione hanno canali separati', () => {
    const a = api()
    a.segui('e', quando)()
    a.segui('e', quando)()
    const nomi = c.channel.mock.calls.map(([nome]) => nome)
    expect(new Set(nomi).size).toBe(2)
  })
})
