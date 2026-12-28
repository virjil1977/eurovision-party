import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { AzioneShow, Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { ED, parte, persona } from '../regia/banco'

const NOMI = ['Timballo', 'Polpette', 'Torta', 'Crema', 'Insalata']
/** Di ogni piatto è giusta la Cannella. */
const piatto = (n: number) => ({
  id: `p${n}`, ordine: n, nome: NOMI[n - 1]!, ingredienti: ['Farina', 'Uova'], allergeni: 'glutine, uova', immagine: null,
  opzioni: ['Curry', 'Menta', 'Cannella', 'Anice', 'Timo'].map((testo) => ({ id: `p${n}-${testo}`, testo })), giusta: `p${n}-Cannella`,
})
const PIATTI = [1, 2, 3, 4, 5].map(piatto)
const nuovo = {
  ordine: 6, nome: 'Focaccia', ingredienti: ['Sale'], allergeni: 'glutine', misterioso: 'Patate', sbagliate: ['Uva', 'Salvia', 'Cipolla', 'Aglio'],
}

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/piatti')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Pina è alla festa e il gioco è acceso, con cinque piatti. Finché non si chiama avvisa() la diretta tace. */
async function apri(stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}, presente = true) {
  const api = apiFinta({
    io: 'pina', regiaDentro: true, persone: [persona('pina', 'Pina'), persona('gino', 'Gino')],
    partecipazioni: [parte('pina', { presente }), parte('gino')], piatti: { [ED]: structuredClone(PIATTI) },
    edizioni: [edizioneFinta({ piatti_esclusa: false, piatti_aperta: true, ...edizione })], ...stato,
  })
  const vota = api.votaPiatto
  const regia = regiaFinta(api)
  vi.spyOn(api, 'votaPiatto')
  vi.spyOn(api, 'chiudiVoto')
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'Gioco della serata' })
  const passo = (azione: AzioneShow) => regia.showAzione(ED, api.stato.show[ED]?.versione ?? 0, azione)
  return { api, regia, vota, passo, ...pagina }
}
const conRisposte = (risposte: Record<string, string>) => ({ risposte: { [ED]: { pina: { ...risposte } } } })
const mie = (api: ApiFinta) => api.stato.risposte[ED]?.pina ?? {}
const testo = () => screen.getByRole('main').textContent!
const riquadro = (nome: string) => screen.getByRole('heading', { level: 2, name: nome }).closest('li')!
const opzione = (nome: string, quale: string) => within(riquadro(nome)).getByRole('button', { name: quale })
const tocca = (nome: string, quale: string) => fireEvent.click(opzione(nome, quale))
const scelta = (nome: string) =>
  within(riquadro(nome)).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)
const verde = (nome: string) => [...riquadro(nome).querySelectorAll('button.salvata')].map((b) => b.textContent)
const accanto = (nome: string) => within(riquadro(nome)).getByRole('status').textContent
const possibili = () => document.querySelectorAll('[aria-pressed]').length
const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
/** Le risposte del database restano in sospeso; restituisce come farle finire, nell'ordine. */
function inSospeso(api: ApiFinta, vota: ApiFinta['votaPiatto']) {
  const attese: { va: () => Promise<void>; cade: (arrivata?: boolean) => Promise<void> }[] = []
  vi.mocked(api.votaPiatto).mockImplementation((...a) => new Promise((si, no) => attese.push({
    va: () => act(async () => vota(...a).then(si, no)),
    cade: (arrivata = false) => act(async () => {
      if (arrivata) await vota(...a)
      no(new ErroreApi('rete'))
    }),
  })))
  return attese
}

describe('quando non si gioca', () => {
  it('spento: lo dice e basta', async () => {
    await apri({}, { piatti_esclusa: true, piatti_aperta: false })
    screen.getByText("Questa volta il Gioco della serata non c'è.")
    expect(testo()).not.toMatch(/Timballo|Cannella/)
  })

  it('da casa: spiega come giocare, senza ingredienti né pulsanti', async () => {
    const { api } = await apri({}, {}, false)
    screen.getByRole('heading', { level: 2, name: 'Solo per chi è alla festa' })
    screen.getByText('Il Gioco della serata si fa assaggiando la cena. Se arrivi alla festa inquadra il QR e potrai giocare.')
    expect(testo()).not.toMatch(/Cannella|Curry|Non avevi/)
    expect(possibili()).toBe(0)
    // Inquadra il QR: può giocare.
    api.stato.partecipazioni[0]!.presente = true
    await act(async () => api.avvisa())
    await screen.findByText('Hai risposto a 0 piatti su 5.')
  })

  it.each([
    ['serata non in corso', { stato: 'preparazione' as const }],
    ['risposte chiuse', { piatti_aperta: false }],
  ])('%s: i piatti si leggono, i pulsanti non ci sono', async (_caso, edizione) => {
    await apri(conRisposte({ p1: 'p1-Curry' }), edizione)
    screen.getByText('Ora non si può rispondere.')
    within(riquadro('Timballo')).getByText('Allergeni: glutine, uova')
    within(riquadro('Timballo')).getByText('Curry (la tua risposta)')
    expect(possibili()).toBe(0)
    expect(testo()).not.toContain('Tocca la tua risposta')
  })

  it('se la regia chiude mentre si guarda, avvisa', async () => {
    const { api } = await apri()
    api.stato.edizioni[0]!.piatti_aperta = false
    await act(async () => api.avvisa())
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Ora non si può rispondere.'))
  })

  it('senza piatti dice che arrivano, e li mostra da solo entro 15 secondi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { regia } = await apri({ piatti: {} })
    screen.getByText('I piatti non ci sono ancora: arrivano fra poco.')
    expect(testo()).not.toContain('su 0')
    await regia.salvaPiatto(ED, { ...nuovo, ordine: 1 })
    await passano(15)
    opzione('Focaccia', 'Patate')
    screen.getByText('Hai risposto a 0 piatti su 1.')
  })
})

describe('rispondere', () => {
  it('ogni piatto ha nome, ingredienti, allergeni e i cinque possibili', async () => {
    await apri()
    screen.getByText(
      'Indovina l\'ingrediente misterioso: in ogni piatto ce n\'è uno che non è scritto. Quale? Tocca la tua risposta: puoi cambiarla finché il gioco non parte in TV.',
    )
    screen.getByText('Hai risposto a 0 piatti su 5.')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(NOMI)
    within(riquadro('Torta')).getByText('Ingredienti: Farina, Uova')
    within(riquadro('Torta')).getByText('Allergeni: glutine, uova')
    expect(within(riquadro('Torta')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Curry', 'Menta', 'Cannella', 'Anice', 'Timo'])
    expect(scelta('Torta')).toEqual([])
    // Non c'è un «Chiudi la votazione».
    expect(testo()).not.toMatch(/chiudi/i)
  })

  it('diventa verde, e si conta, solo quando il database l’ha confermata', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Menta')
    expect([scelta('Timballo'), verde('Timballo'), accanto('Timballo')]).toEqual([['Menta'], [], 'Salvo…'])
    screen.getByText('Hai risposto a 0 piatti su 5.')
    await attese[0]!.va()
    expect([scelta('Timballo'), verde('Timballo'), accanto('Timballo')]).toEqual([['Menta'], ['Menta'], ''])
    screen.getByText('Hai risposto a 1 piatto su 5.')
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
    expect(api.chiudiVoto).not.toHaveBeenCalled()
  })

  it('ritrova le risposte già date, che si cambiano e si tolgono', async () => {
    const { api } = await apri(conRisposte({ p1: 'p1-Curry', p2: 'p2-Timo', p3: 'p3-Anice' }))
    screen.getByText('Hai risposto a 3 piatti su 5.')
    expect(verde('Polpette')).toEqual(['Timo'])
    tocca('Polpette', 'Menta')
    await waitFor(() => expect(verde('Polpette')).toEqual(['Menta']))
    tocca('Timballo', 'Curry')
    expect(scelta('Timballo')).toEqual([])
    await screen.findByText('Hai risposto a 2 piatti su 5.')
    expect(api.votaPiatto).toHaveBeenLastCalledWith('p1', null)
    expect(mie(api)).toEqual({ p2: 'p2-Menta', p3: 'p3-Anice' })
  })

  it('tocchi veloci con la prima risposta lenta: parte solo l’ultimo, e resta quello', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    tocca('Timballo', 'Menta')
    tocca('Timballo', 'Timo')
    // Un altro piatto non aspetta.
    tocca('Torta', 'Anice')
    expect(attese).toHaveLength(2)
    await attese[0]!.va()
    expect([scelta('Timballo'), verde('Timballo'), accanto('Timballo')]).toEqual([['Timo'], [], 'Salvo…'])
    await attese[1]!.va()
    await attese[2]!.va()
    expect(vi.mocked(api.votaPiatto).mock.calls).toEqual([['p1', 'p1-Curry'], ['p3', 'p3-Anice'], ['p1', 'p1-Timo']])
    expect([verde('Timballo'), verde('Torta')]).toEqual([['Timo'], ['Anice']])
    expect(mie(api)).toEqual({ p1: 'p1-Timo', p3: 'p3-Anice' })
  })

  it('cambiando sezione con due tocchi in viaggio, l’ultimo arriva lo stesso', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    tocca('Timballo', 'Menta')
    act(() => void (location.hash = '#/profilo'))
    await screen.findByRole('heading', { name: 'Ciao, Pina!' })
    await attese[0]!.va()
    await attese[1]!.va()
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
  })

  it('una rilettura partita prima non copre la scelta fatta intanto', async () => {
    const { api } = await apri(conRisposte({ p1: 'p1-Curry' }))
    let arriva = () => {}
    vi.spyOn(api, 'mieRisposte').mockImplementationOnce(() => new Promise((si) => (arriva = () => si({ p1: 'p1-Curry' }))))
    await act(async () => api.avvisa())
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(verde('Timballo')).toEqual(['Menta']))
    await act(async () => arriva())
    expect(verde('Timballo')).toEqual(['Menta'])
  })

  it('una rilettura non tocca la scelta ancora in viaggio', async () => {
    const { api, vota } = await apri(conRisposte({ p1: 'p1-Curry' }))
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Menta')
    await act(async () => api.avvisa())
    expect([scelta('Timballo'), accanto('Timballo')]).toEqual([['Menta'], 'Salvo…'])
    await attese[0]!.va()
    expect(verde('Timballo')).toEqual(['Menta'])
  })
})

describe('senza rete', () => {
  it('dice «Non salvata» accanto al piatto, e «Riprova» riesce', async () => {
    const { api } = await apri()
    vi.mocked(api.votaPiatto).mockRejectedValueOnce(new ErroreApi('rete'))
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(accanto('Timballo')).toBe('Non salvata'))
    expect([scelta('Timballo'), verde('Timballo')]).toEqual([['Menta'], []])
    expect(accanto('Torta')).toBe('')
    fireEvent.click(within(riquadro('Timballo')).getByRole('button', { name: 'Riprova' }))
    await waitFor(() => expect(verde('Timballo')).toEqual(['Menta']))
    expect(screen.queryByText('Non salvata')).toBeNull()
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
  })

  it('anche ritoccare la scelta non salvata ritenta, invece di toglierla', async () => {
    const { api } = await apri()
    vi.mocked(api.votaPiatto).mockRejectedValueOnce(new ErroreApi('rete'))
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(accanto('Timballo')).toBe('Non salvata'))
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(verde('Timballo')).toEqual(['Menta']))
  })

  it('se cade la prima ma intanto se ne è scelta un’altra, prova quella', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    tocca('Timballo', 'Menta')
    await attese[0]!.cade()
    expect(accanto('Timballo')).toBe('Salvo…')
    await attese[1]!.va()
    expect(verde('Timballo')).toEqual(['Menta'])
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
  })

  it('se si era persa solo la risposta, la rilettura lo scopre', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    await attese[0]!.cade(true)
    expect(accanto('Timballo')).toBe('Non salvata')
    await act(async () => api.avvisa())
    await waitFor(() => expect(verde('Timballo')).toEqual(['Curry']))
    expect(accanto('Timballo')).toBe('')
  })

  it('se le risposte non si leggono lo dice e lascia riprovare', async () => {
    const api = apiFinta({
      io: 'pina', persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina')], piatti: { [ED]: PIATTI },
      edizioni: [edizioneFinta({ piatti_esclusa: false, piatti_aperta: true })],
    })
    const spia = vi.spyOn(api, 'mieRisposte').mockRejectedValue(new ErroreApi('rete'))
    render(<App api={api} />)
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova')
    spia.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }))
    await screen.findByText('Hai risposto a 0 piatti su 5.')
  })

  it('se non si riesce a rileggerle restano quelle di prima, e lo dice finché non si riesce', async () => {
    const { api } = await apri(conRisposte({ p1: 'p1-Curry' }))
    const spia = vi.spyOn(api, 'mieRisposte').mockRejectedValue(new ErroreApi('rete'))
    await act(async () => api.avvisa())
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Manca il collegamento. Controlla la rete e riprova'))
    expect(verde('Timballo')).toEqual(['Curry'])
    spia.mockRestore()
    await act(async () => api.avvisa())
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })
})

describe('cambiando sezione o persona', () => {
  const vaiA = async (sezione: string, titolo: string) => {
    act(() => {
      location.hash = `#/${sezione}`
      window.dispatchEvent(new Event('hashchange'))
    })
    await screen.findByRole('heading', { level: 1, name: titolo })
  }
  const aProfilo = () => vaiA('profilo', 'Ciao, Pina!')
  const aPiatti = () => vaiA('piatti', 'Gioco della serata')

  it('una scelta caduta mentre si era altrove si ritrova «Non salvata», e «Riprova» riesce', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Menta')
    await aProfilo()
    await attese[0]!.cade()
    await aPiatti()
    expect([scelta('Timballo'), verde('Timballo'), accanto('Timballo')]).toEqual([['Menta'], [], 'Non salvata'])
    fireEvent.click(within(riquadro('Timballo')).getByRole('button', { name: 'Riprova' }))
    await attese[1]!.va()
    expect(verde('Timballo')).toEqual(['Menta'])
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
  })

  it('tornando con la scelta in viaggio la si vede ancora, e un nuovo tocco aspetta il suo turno', async () => {
    const { api, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    await aProfilo()
    await aPiatti()
    expect([scelta('Timballo'), accanto('Timballo')]).toEqual([['Curry'], 'Salvo…'])
    tocca('Timballo', 'Menta')
    expect(attese).toHaveLength(1)
    await attese[0]!.va()
    expect(attese).toHaveLength(2)
    await attese[1]!.va()
    expect([scelta('Timballo'), verde('Timballo')]).toEqual([['Menta'], ['Menta']])
    expect(mie(api)).toEqual({ p1: 'p1-Menta' })
  })

  it('chi entra dopo un altro parte da capo, e le scelte in coda del primo non partono più', async () => {
    const { api, vota } = await apri(conRisposte({ p2: 'p2-Timo' }))
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Curry')
    tocca('Timballo', 'Menta')
    tocca('Torta', 'Anice')
    await attese[1]!.cade()
    fireEvent.click(screen.getByRole('button', { name: 'Esci' }))
    await screen.findByRole('heading', { name: 'Entra alla festa' })
    const scrivi = (nome: string, value: string) => fireEvent.change(screen.getByLabelText(nome), { target: { value } })
    const entra = () => fireEvent.click(screen.getByRole('button', { name: 'Entra' }))
    scrivi('Codice', 'FESTA234')
    scrivi('Nickname', 'Gino')
    entra()
    await screen.findByLabelText('PIN')
    scrivi('PIN', '1234')
    entra()
    await screen.findByRole('heading', { name: 'Ciao, Gino!' })
    // La risposta alla prima scelta di Pina arriva solo adesso.
    await attese[0]!.cade()
    // Le risposte di Gino tardano: intanto non si deve vedere nulla di Pina.
    let arriva = () => {}
    vi.spyOn(api, 'mieRisposte').mockImplementationOnce(() => new Promise((si) => (arriva = () => si({}))))
    act(() => {
      location.hash = '#/piatti'
      window.dispatchEvent(new Event('hashchange'))
    })
    await waitFor(() => expect(api.mieRisposte).toHaveBeenCalled())
    expect(possibili()).toBe(0)
    await act(async () => arriva())
    await screen.findByText('Hai risposto a 0 piatti su 5.')
    expect(NOMI.flatMap(scelta)).toEqual([])
    expect(NOMI.map(accanto).join('')).toBe('')
    expect(attese).toHaveLength(2)
    expect(api.stato.risposte[ED]!.gino).toBeUndefined()
  })
})

describe('la regia cambia i piatti, e la diretta non lo dice', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))

  it('un piatto votato e poi eliminato sparisce entro 15 secondi, e il conteggio cambia', async () => {
    const { regia } = await apri(conRisposte({ p1: 'p1-Curry', p2: 'p2-Timo' }))
    screen.getByText('Hai risposto a 2 piatti su 5.')
    await regia.eliminaPiatto('p1')
    await passano(15)
    screen.getByText('Hai risposto a 1 piatto su 4.')
    expect(screen.queryByText('Timballo')).toBeNull()
  })

  it('uno nuovo compare entro 15 secondi, senza perdere la scelta in viaggio', async () => {
    const { api, regia, vota } = await apri()
    const attese = inSospeso(api, vota)
    tocca('Timballo', 'Menta')
    await regia.salvaPiatto(ED, nuovo)
    await passano(15)
    opzione('Focaccia', 'Patate')
    expect([scelta('Timballo'), accanto('Timballo')]).toEqual([['Menta'], 'Salvo…'])
    await attese[0]!.va()
    screen.getByText('Hai risposto a 1 piatto su 6.')
  })

  it('toccare un piatto appena eliminato non si ritenta: rilegge subito', async () => {
    const { api, regia } = await apri()
    await regia.eliminaPiatto('p1')
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(screen.queryByText('Timballo')).toBeNull())
    expect(api.votaPiatto).toHaveBeenCalledTimes(1)
    screen.getByText('Hai risposto a 0 piatti su 4.')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['le risposte si sono chiuse', (api: ApiFinta) => void (api.stato.edizioni[0]!.piatti_aperta = false), 'Ora non si può rispondere.'],
    ['non risulta più alla festa', (api: ApiFinta) => void (api.stato.partecipazioni[0]!.presente = false), 'Solo per chi è alla festa'],
    ['la regia l’ha segnata fuori dal gioco', (api: ApiFinta) => void (api.stato.partecipazioni[0]!.fuori_piatti = true), 'Questa volta non giochi'],
    ['risulta già chiusa la sua votazione', (api: ApiFinta) => void (api.stato.partecipazioni[0]!.piatti_chiuso = true), 'Hai risposto a 0 piatti su 5.'],
  ])('se intanto %s, la scelta rifiutata non si ritenta e la pagina lo dice', async (_caso, cambia, detto) => {
    const { api } = await apri()
    cambia(api)
    tocca('Timballo', 'Menta')
    await screen.findByText(detto)
    expect(api.votaPiatto).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByText('Salvo…')).toBeNull())
    expect(screen.queryByText('Non salvata')).toBeNull()
  })

  it('a gioco finito non rilegge più ogni 15 secondi', async () => {
    const { api } = await apri({}, { piatti_aperta: false, piatti_svelati: true })
    const letture = vi.spyOn(api, 'piatti')
    await passano(31)
    expect(letture).not.toHaveBeenCalled()
  })
})

describe('in TV', () => {
  it('chi non gioca durante lo show guarda la TV, e alla fine vede gli ingredienti senza un suo punteggio', async () => {
    const { passo } = await apri({
      partecipazioni: [parte('pina', { fuori_piatti: true }), parte('gino')], piatti: { [ED]: [piatto(1)] },
      risposte: { [ED]: { gino: { p1: 'p1-Cannella' } } },
    }, { top5_esclusa: true })
    screen.getByRole('heading', { level: 2, name: 'Questa volta non giochi' })
    expect(possibili()).toBe(0)
    await act(async () => void await passo('avvia_piatti'))
    await screen.findByRole('heading', { level: 2, name: 'Guarda la TV!' })
    await act(async () => void await passo('piatto'))
    await act(async () => void await passo('svela'))
    await screen.findByRole('heading', { level: 2, name: 'Timballo' })
    expect(testo()).toContain('Cannella')
    expect(testo()).not.toContain('Hai indovinato')
  })

  it('quando il gioco parte dice «Guarda la TV!», e alla fine svela ingredienti e risposte', async () => {
    const { api, passo } = await apri(conRisposte({ p1: 'p1-Cannella', p2: 'p2-Curry' }), { top5_esclusa: true })
    await passo('avvia_piatti')
    await act(async () => api.avvisa())
    await screen.findByRole('heading', { level: 2, name: 'Guarda la TV!' })
    expect(screen.getByRole('alert').textContent).toContain('La regia sta svelando gli ingredienti.')
    expect(possibili()).toBe(0)
    expect(testo()).not.toContain('Cannella')
    for (const _ of PIATTI) {
      await passo('piatto')
      await passo('svela')
    }
    await act(async () => api.avvisa())
    await screen.findByText('Hai indovinato 1 ingrediente su 5.')
    const [primo, secondo, terzo] = ['Timballo', 'Polpette', 'Torta'].map((n) => within(riquadro(n)))
    primo!.getByText('Mancava: Cannella')
    primo!.getByText('Hai indovinato!')
    secondo!.getByText('Avevi scelto: Curry')
    terzo!.getByText('Non avevi risposto')
    expect(screen.queryByText('Guarda la TV!')).toBeNull()
  })

  it('conta quelli indovinati', async () => {
    await apri(conRisposte({ p1: 'p1-Cannella', p2: 'p2-Cannella', p5: 'p5-Cannella' }), { piatti_aperta: false, piatti_svelati: true })
    screen.getByText('Hai indovinato 3 ingredienti su 5.')
  })

  it('da casa durante il gioco porta allo show, e alla fine mostra solo gli ingredienti giusti', async () => {
    const { api } = await apri({}, { piatti_aperta: false, in_rivelazione: 'piatti' }, false)
    screen.getByRole('heading', { level: 2, name: 'Lo show è iniziato!' })
    screen.getByText('La regia sta svelando gli ingredienti.')
    expect(screen.getByRole('link', { name: 'Segui lo show' }).getAttribute('href')).toBe('#/show')
    Object.assign(api.stato.edizioni[0]!, { in_rivelazione: null, piatti_svelati: true })
    await act(async () => api.avvisa())
    expect(await screen.findAllByText('Mancava: Cannella')).toHaveLength(5)
    expect(testo()).not.toMatch(/Hai indovinato|Avevi scelto|Non avevi risposto/)
  })

  it('mentre si svela la top 7 si può ancora rispondere', async () => {
    await apri({}, { in_rivelazione: 'top5' })
    tocca('Timballo', 'Menta')
    await waitFor(() => expect(verde('Timballo')).toEqual(['Menta']))
  })
})
