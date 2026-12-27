import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clienteFinto, fileNonInviato, ok, senzaRete, sql, type Risposta } from './clienteFinto'
import { creaApi, type Ruolo } from './supabase'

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
    c.risposte.entra = [ok({ esito: 'pin_da_creare', persona: null, edizione: null }), ok({ esito: 'ok', persona: 'p', edizione: 'e' }), ok(null)]
    const a = api()
    expect(await a.mioProfilo()).toBeNull()
    expect(c.richieste).toEqual([])

    expect((await a.entra('ABC', 'Pina', 'Finta')).esito).toBe('pin_da_creare')
    expect(await a.entra('ABC', 'Pina', 'Finta', '1234')).toEqual({ esito: 'ok', persona: 'p', edizione: 'e' })
    expect(c.richieste).toEqual(['accesso anonimo', 'entra', 'entra'])
    expect(c.rpc).toHaveBeenLastCalledWith('entra', { p_codice: 'ABC', p_nome: 'Pina', p_cognome: 'Finta', p_pin: '1234', p_nickname: null })
    await a.entra('ABC', 'Pina', 'Finta', '1234', 'Pinuccia')
    expect(c.rpc.mock.lastCall![1]).toMatchObject({ p_nickname: 'Pinuccia' })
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

  it("uscendo non aspetta il server: basta che l'accesso sia tolto dal telefono", async () => {
    c.auth.signOut.mockImplementation(() => {
      c.auth.onAuthStateChange.mock.calls[0]![0]('SIGNED_OUT')
      return new Promise(() => {})
    })
    await expect(api().esci()).resolves.toBeUndefined()
  })

  it("rientrando subito aspetta che l'accesso di prima sia tolto", async () => {
    let tolto = () => {}
    c.auth.signOut.mockImplementation(() => new Promise((si) => (tolto = () => (c.senzaSessione(), si({ error: null })))))
    c.risposte.entra = [ok({ esito: 'pin_da_creare', persona: null, edizione: null })]
    const a = api()
    void a.esci()
    const ingresso = a.entra('ABC', 'Pina', 'Finta')
    await Promise.resolve()
    expect(c.richieste).toEqual([])
    tolto()
    await ingresso
    expect(c.richieste).toEqual(['accesso anonimo', 'entra'])
  })

  it('esce solo da questo telefono, anche se il server non risponde', async () => {
    c.auth.signOut.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) })
    await expect(api().esci()).resolves.toBeUndefined()
    expect(c.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('accesso della regia', () => {
  const entra = () => api('regia').accediRegia('regia@esempio.test', 'parola')
  const rifiuto = (status: number, code: string) => new AuthApiError('dettaglio tecnico', status, code)

  it("entra e controlla che l'account sia quello della regia", async () => {
    c.senzaSessione()
    c.risposte.spazio_usato = [ok(0)]
    await entra()
    expect(c.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'regia@esempio.test', password: 'parola' })
    expect(c.richieste).toEqual(['accesso con email', 'spazio_usato'])
  })

  it('un altro account valido non è la regia: lo dice ed esce', async () => {
    c.senzaSessione()
    c.risposte.spazio_usato = [sql('non_autorizzato')]
    await expect(entra()).rejects.toMatchObject({ codice: 'non_regia' })
    expect(c.richieste).toEqual(['accesso con email', 'spazio_usato', 'uscita'])
  })

  it.each([
    ['email o password sbagliate', rifiuto(400, 'invalid_credentials'), 'accesso_errato'],
    ['email mai confermata', rifiuto(400, 'email_not_confirmed'), 'non_regia'],
    ['troppi tentativi', rifiuto(429, 'over_request_rate_limit'), 'troppe_richieste'],
    ['rete assente', new AuthRetryableFetchError('Failed to fetch', 0), 'rete'],
  ])('%s', async (_caso, error, codice) => {
    c.senzaSessione()
    c.auth.signInWithPassword.mockResolvedValue({ data: {}, error })
    await expect(entra()).rejects.toMatchObject({ codice })
    expect(c.richieste).toEqual([])
  })

  it('se cade la rete durante il controllo non lo scambia per un altro account', async () => {
    c.senzaSessione()
    c.risposte.spazio_usato = [senzaRete]
    await expect(entra()).rejects.toMatchObject({ codice: 'rete' })
    expect(c.richieste).not.toContain('uscita')
  })

  it('riaprendo la pagina riconosce la regia, chi non lo è e chi non è entrato', async () => {
    c.risposte.spazio_usato = [ok(0), sql('non_autorizzato'), senzaRete]
    const a = api('regia')
    expect(await a.accessoRegia()).toBe(true)
    expect(await a.accessoRegia()).toBe(false)
    await expect(a.accessoRegia()).rejects.toMatchObject({ codice: 'rete' })
    c.senzaSessione()
    expect(await a.accessoRegia()).toBe(false)
    expect(c.richieste).toHaveLength(3)
  })

  it('legge codici e risultato di una sola edizione', async () => {
    const segreti = { codice: 'FESTA234', codice_casa: 'CASA2345', risultato: null }
    c.risposte.edizioni_segreti = [ok(segreti), ok(null)]
    expect(await api('regia').segreti('e')).toEqual(segreti)
    expect(c.letture[0]).toEqual({
      tabella: 'edizioni_segreti', colonne: 'codice, codice_casa, risultato', filtri: [['eq', 'edizione', 'e'], ['maybeSingle']],
    })
    // Il database a chi non è la regia non dà nessuna riga.
    await expect(api('regia').segreti('e')).rejects.toMatchObject({ codice: 'non_autorizzato' })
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
    const diverse = ['segui', 'esci', 'mioProfilo', 'mieEdizioni', 'edizioneInCorso', 'collegamentoFoto', 'accediRegia', 'accessoRegia', 'segreti']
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
  it('più richieste cadute insieme fanno una diagnosi sola', async () => {
    c.risposte.canzoni = c.risposte.foto = c.risposte.classifica_generale = [senzaRete]
    const a = api()
    diagnosi.mockImplementation(() => new Promise((si) => setTimeout(() => si('rete'), 5)))
    const cadute = () => Promise.allSettled([a.canzoni('e'), a.foto('e'), a.classificaGenerale()])
    expect((await cadute()).map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected'])
    expect(diagnosi).toHaveBeenCalledTimes(1)
    await cadute()
    expect(diagnosi).toHaveBeenCalledTimes(2)
  })
  describe('accesso scaduto: la richiesta parte senza', () => {
    const negato: Risposta = { data: null, error: { message: 'permission denied', code: '42501' }, status: 401 }
    const vota = () => api().votaTop5('e', 1, 'c')

    it('se non si riesce a rinnovarlo è la rete, non un rifiuto', async () => {
      c.risposte.vota_top5 = [negato]
      c.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) })
      await expect(vota()).rejects.toMatchObject({ codice: 'rete' })
    })

    it('se intanto si è rinnovato ripete la richiesta, una volta sola', async () => {
      c.risposte.vota_top5 = [negato, ok(null)]
      await vota()
      expect(c.richieste).toEqual(['vota_top5', 'vota_top5'])
      c.risposte.vota_top5 = [negato]
      await expect(vota()).rejects.toMatchObject({ codice: 'non_autorizzato' })
      expect(c.richieste).toHaveLength(4)
    })

    it('un rifiuto della funzione resta tale, senza ripetere', async () => {
      c.risposte.vota_top5 = [sql('non_autorizzato')]
      await expect(vota()).rejects.toMatchObject({ codice: 'non_autorizzato' })
      expect(c.richieste).toEqual(['vota_top5'])
    })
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
  it('le edizioni hanno i due interruttori dell’audio', async () => {
    c.risposte.edizioni = [ok([])]
    await api('regia').mieEdizioni()
    expect(c.letture[0]!.colonne).toMatch(/audio_effetti, audio_musica/)
    await api('regia').impostaAudio('e', { effetti: true, musica: false })
    expect(c.rpc).toHaveBeenLastCalledWith('imposta_audio', { p_edizione: 'e', p_effetti: true, p_musica: false })
  })

  it('non chiede mai tutte le colonne', async () => {
    c.risposte.partecipazioni = [ok([])]
    for (const ruolo of ['ospite', 'regia'] as const) {
      const a = api(ruolo)
      await a.mieEdizioni()
      await a.canzoni('e')
      await a.mioVoto('e')
      await a.mieNote('e')
      await a.foto('e')
      await a.risultati('e')
    }
    await api().mioProfilo()
    expect(c.letture.length).toBeGreaterThanOrEqual(13)
    for (const { tabella, colonne } of c.letture) {
      expect(colonne, tabella).not.toBe('')
      expect(colonne, tabella).not.toContain('*')
    }
  })

  it('il nickname si legge dove si leggono nome e cognome, e si cambia', async () => {
    await api().mioProfilo()
    await api().risultati('e')
    expect(c.letture.map((l) => l.colonne)).toEqual([
      'persone(id, nome, cognome, nickname, foto)', expect.stringContaining('persone(nome, cognome, nickname, foto)'),
    ])
    await api().impostaNickname('Pinuccia')
    expect(c.rpc).toHaveBeenLastCalledWith('imposta_nickname', { p_nickname: 'Pinuccia' })
    await api('regia').rinominaPersona('p', 'Pina', 'Finta', '')
    expect(c.rpc).toHaveBeenLastCalledWith('rinomina_persona', { p_persona: 'p', p_nome: 'Pina', p_cognome: 'Finta', p_nickname: '' })
  })

  it('mette nel voto cinque posti, vuoti dove manca la scelta', async () => {
    c.risposte.voti_top5 = [ok([{ posto: 4, canzone: 'd' }, { posto: 1, canzone: 'a' }])]
    expect(await api().mioVoto('e')).toEqual(['a', null, null, 'd', null])
  })

  it('dà le note per canzone, solo quelle dell’edizione', async () => {
    c.risposte.note_canzoni = [ok([{ canzone: 'a', testo: 'Bella' }, { canzone: 'd', testo: 'Mah\nno' }])]
    expect(await api().mieNote('e')).toEqual({ a: 'Bella', d: 'Mah\nno' })
    expect(c.letture.at(-1)).toMatchObject({ tabella: 'note_canzoni', filtri: [['eq', 'edizione', 'e']] })
  })

  it("all'ospite dà le sue edizioni con presenza e chiusure, dalla più recente", async () => {
    const mia = (id: string, anno: number, stato: string) =>
      ({ presente: anno === 2027, top5_chiuso: false, piatti_chiuso: false, edizioni: { id, anno, stato } })
    c.risposte.partecipazioni = [ok([mia('a', 2027, 'conclusa'), mia('b', 2028, 'in_corso')])]
    const edizioni = await api().mieEdizioni()
    expect(edizioni.map((e) => [e.id, e.partecipazione!.presente])).toEqual([['b', false], ['a', true]])
    expect((await api().edizioneInCorso())!.id).toBe('b')
  })

  it('a pari anno la serata vera viene prima della prova, per tutti', async () => {
    const [prova, vera] = [{ id: 'p', anno: 2027, prova: true }, { id: 'v', anno: 2027, prova: false }]
    c.risposte.partecipazioni = [ok([{ edizioni: prova }, { edizioni: vera }])]
    c.risposte.edizioni = [ok([prova, vera])]
    expect((await api().mieEdizioni()).map((e) => e.id)).toEqual(['v', 'p'])
    expect((await api('regia').mieEdizioni()).map((e) => e.id)).toEqual(['v', 'p'])
  })

  it('alla regia dà tutte le edizioni, senza partecipazione', async () => {
    c.risposte.edizioni = [ok([{ id: 'a', anno: 2027, stato: 'preparazione' }])]
    expect(await api('regia').mieEdizioni()).toEqual([{ id: 'a', anno: 2027, stato: 'preparazione', partecipazione: null }])
    expect(await api('regia').edizioneInCorso()).toBeNull()
  })

  it('la regia non è nessuno degli ospiti, anche se ne legge le partecipazioni', async () => {
    c.risposte.partecipazioni = [ok({ persone: { id: 'ospite' } })]
    expect(await api('regia').mioProfilo()).toBeNull()
  })
})

describe('foto', () => {
  const vuoti = { foto: [], profili: [], piatti: [] }
  const io = () => (c.risposte.partecipazioni = [ok({ persone: { id: 'io', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null } })])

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

  // Lo spazio foto rifiuta così: 400 nella risposta, il motivo vero in statusCode.
  const rifiutata: Risposta = {
    data: null, error: { name: 'StorageApiError', message: 'new row violates row-level security policy', status: 400, statusCode: '403' },
  }

  it.each([
    ['foto chiuse', { foto_aperte: false }, 'foto_chiuse'],
    ['foto aperte', { foto_aperte: true }, 'non_autorizzato'],
    ['edizione che non vede più', null, 'non_autorizzato'],
  ])('caricamento rifiutato, %s: dice il motivo vero e non registra', async (_caso, edizione, codice) => {
    io()
    c.risposte.upload = [rifiutata]
    c.risposte.edizioni = [ok(edizione)]
    await expect(api().caricaFoto('e', 'u', new Blob(), new Blob())).rejects.toMatchObject({ codice })
    expect(c.richieste).toEqual(['carica foto/e/io/u.jpg'])
  })

  it('anche la foto profilo rifiutata dallo spazio è «non_autorizzato»', async () => {
    io()
    c.risposte.upload = [rifiutata]
    await expect(api().caricaProfilo(new Blob())).rejects.toMatchObject({ codice: 'non_autorizzato' })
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
