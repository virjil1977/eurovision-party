import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clienteFinto, ok } from './clienteFinto'
import { creaApi, type Ruolo } from './supabase'

let c: ReturnType<typeof clienteFinto>
const api = (ruolo: Ruolo = 'ospite') => creaApi(c.sb, ruolo, async () => null)
beforeEach(() => {
  c = clienteFinto()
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
