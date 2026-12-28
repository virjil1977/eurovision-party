import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from '../api/finta'
import { ErroreApi } from '../lib/errori'

const ED = 'ed-2027'
const CANZONI = ['Malta', 'Islanda', 'Albania', 'Cipro', 'Norvegia', 'Belgio'].map((paese, i) => ({
  id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista ${i + 1}`, titolo: `Titolo ${i + 1}`, video: null,
}))
const persona = (id: string, nome: string) => ({ id, nome, foto: null, pin: '123456' })
const parte = (id: string) => ({ edizione: ED, persona: id, presente: true, top5_chiuso: false, piatti_chiuso: false })

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/canzoni')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const titolo = (nome: string) => screen.findByRole('heading', { level: 1, name: nome })
const crea = (stato: Partial<StatoFinto> = {}) => {
  const api = apiFinta({
    io: 'pina', persone: [persona('pina', 'Pina'), persona('gino', 'Gino')], partecipazioni: [parte('pina'), parte('gino')],
    edizioni: [edizioneFinta({ top5_aperta: true })], canzoni: { [ED]: structuredClone(CANZONI) }, ...stato,
  })
  vi.spyOn(api, 'annotaCanzone')
  return api
}
const apri = async (stato: Partial<StatoFinto> = {}, api = crea(stato)) => {
  const pagina = render(<App api={api} />)
  await titolo('Le canzoni')
  await screen.findAllByRole('button', { name: /nota/ })
  return { api, ...pagina }
}
const riga = (paese: string) => within(screen.getByRole('heading', { level: 2, name: paese }).closest('li')!)
const premi = (paese: string, nome: RegExp | string) => fireEvent.click(riga(paese).getByRole('button', { name: nome }))
const campo = (paese: string) => riga(paese).getByRole('textbox') as HTMLTextAreaElement
const scrivi = (paese: string, testo: string) => fireEvent.change(campo(paese), { target: { value: testo } })
const esito = (paese: string) => riga(paese).getByRole('status').textContent
const vai = (sezione: string) => act(() => {
  location.hash = `#/${sezione}`
  window.dispatchEvent(new Event('hashchange'))
})
const passano = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const senzaRete = (api: ApiFinta) => vi.mocked(api.annotaCanzone).mockRejectedValue(new ErroreApi('rete'))
const conRete = (api: ApiFinta) => vi.mocked(api.annotaCanzone).mockReset()
  .mockImplementation(async (canzone, testo) => void ((api.stato.note.pina ??= {})[canzone] = testo))
const scritte = (api: ApiFinta) => vi.mocked(api.annotaCanzone).mock.calls

describe('in Canzoni', () => {
  it('si aggiunge, si legge, si corregge e si toglie', async () => {
    const { api } = await apri()
    premi('Islanda', 'Aggiungi una nota su Islanda')
    expect(document.activeElement).toBe(campo('Islanda'))
    screen.getByLabelText('La tua nota su Islanda')
    scrivi('Islanda', 'Che voce!\nDa votare')
    premi('Islanda', 'Fatto')
    await waitFor(() => expect(esito('Islanda')).toBe('Salvata'))
    expect(api.stato.note).toEqual({ pina: { c2: 'Che voce!\nDa votare' } })
    expect(document.activeElement).toBe(riga('Islanda').getByRole('button', { name: 'Modifica la nota su Islanda' }))
    expect(document.querySelector('.testo-nota')!.textContent).toBe('Che voce!\nDa votare')

    premi('Islanda', /^Modifica/)
    expect(campo('Islanda').value).toBe('Che voce!\nDa votare')
    scrivi('Islanda', ' ')
    premi('Islanda', 'Fatto')
    await waitFor(() => expect(esito('Islanda')).toBe('Nota tolta'))
    riga('Islanda').getByRole('button', { name: /^Aggiungi una nota/ })
    expect(await api.mieNote(ED)).toEqual({})
    // Una rilettura non toglie la scritta.
    await act(async () => api.avvisa())
    expect(esito('Islanda')).toBe('Nota tolta')
  })

  it('si salva da sola dopo una pausa, non a ogni lettera, e dice «Salvata» solo dopo la risposta', async () => {
    const { api } = await apri()
    let risponde = () => {}
    vi.mocked(api.annotaCanzone).mockImplementation(() => new Promise((si) => (risponde = si)))
    vi.useFakeTimers()
    premi('Malta', /nota/)
    for (const testo of ['B', 'Be', 'Bel']) {
      scrivi('Malta', testo)
      await passano(300)
    }
    expect(scritte(api)).toEqual([])
    await passano(1000)
    expect(scritte(api)).toEqual([['c1', 'Bel']])
    expect(esito('Malta')).toBe('Salvo…')
    await act(async () => risponde())
    expect(esito('Malta')).toBe('Salvata')
    // Lo spazio in fondo resta a chi sta scrivendo.
    scrivi('Malta', 'Bel ')
    expect(esito('Malta')).toBe('Salvo…')
    await passano(1000)
    await act(async () => risponde())
    expect([campo('Malta').value, esito('Malta')]).toEqual(['Bel ', 'Salvata'])
  })

  it('ciò che si scrive durante un salvataggio parte dopo, e resta l’ultimo', async () => {
    const { api } = await apri()
    const risposte: (() => void)[] = []
    vi.mocked(api.annotaCanzone).mockImplementation(() => new Promise((si) => risposte.push(si)))
    vi.useFakeTimers()
    premi('Malta', /nota/)
    scrivi('Malta', 'uno')
    await passano(1000)
    scrivi('Malta', 'uno due')
    await act(async () => risposte[0]!())
    expect(esito('Malta')).toBe('Salvo…')
    expect(scritte(api)).toHaveLength(1)
    await passano(1000)
    expect(scritte(api)).toEqual([['c1', 'uno'], ['c1', 'uno due']])
    await act(async () => risposte[1]!())
    expect(esito('Malta')).toBe('Salvata')
  })

  it('una rilettura non copre ciò che si sta scrivendo, ma porta le note scritte da un altro telefono', async () => {
    const { api } = await apri({ note: { pina: { c1: 'vecchia' } } })
    premi('Malta', /^Modifica/)
    scrivi('Malta', 'la sto scrivendo')
    api.stato.note.pina = { c1: 'da un altro telefono', c3: 'anche questa' }
    await act(async () => api.avvisa())
    await riga('Albania').findByText('anche questa')
    expect(campo('Malta').value).toBe('la sto scrivendo')
    premi('Malta', 'Fatto')
    await waitFor(() => expect(api.stato.note.pina!.c1).toBe('la sto scrivendo'))
  })

  it('oltre 300 caratteri lo dice e non salva finché non si accorcia; un’emoji vale uno', async () => {
    const { api } = await apri()
    premi('Malta', /nota/)
    scrivi('Malta', '🎤'.repeat(312))
    premi('Malta', 'Fatto')
    expect(esito('Malta')).toBe('Non salvata: togli 12 caratteri')
    premi('Malta', /^Modifica/)
    scrivi('Malta', '🎤'.repeat(301))
    expect(esito('Malta')).toBe('Non salvata: togli 1 carattere')
    expect(scritte(api)).toEqual([])
    scrivi('Malta', '🎤'.repeat(300))
    premi('Malta', 'Fatto')
    await waitFor(() => expect(esito('Malta')).toBe('Salvata'))
  })

  it('finché le note non si leggono non se ne scrive una sopra un’altra', async () => {
    const api = crea({ note: { pina: { c1: 'già scritta' } } })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const lettura = vi.spyOn(api, 'mieNote').mockRejectedValue(new ErroreApi('rete'))
    render(<App api={api} />)
    await titolo('Le canzoni')
    await screen.findByText(/Le tue note non si leggono ancora/)
    expect(screen.queryByRole('button', { name: /nota/ })).toBeNull()
    lettura.mockRestore()
    await passano(4000)
    await riga('Malta').findByText('già scritta')
    expect(screen.queryByText(/Le tue note non si leggono ancora/)).toBeNull()
  })

  it('se la canzone non c’è più lo dice e non insiste', async () => {
    const { api } = await apri()
    api.stato.canzoni[ED] = CANZONI.slice(1)
    vi.useFakeTimers()
    premi('Malta', /nota/)
    scrivi('Malta', 'troppo tardi')
    await passano(60_000)
    expect(esito('Malta')).toBe('Non è stato possibile salvarla')
    expect(campo('Malta').value).toBe('troppo tardi')
    expect(scritte(api)).toHaveLength(1)
    // Riletto l'elenco la canzone non c'è: la nota non resta sul telefono.
    await act(async () => api.avvisa())
    await passano(0)
    expect(screen.queryByRole('heading', { name: 'Malta' })).toBeNull()
    expect(localStorage).toHaveLength(0)
  })

  it('se l’elenco non si legge, una nota in attesa resta', async () => {
    const { api } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    vi.spyOn(api, 'canzoni').mockRejectedValue(new ErroreApi('rete'))
    await act(async () => api.avvisa())
    expect(JSON.stringify(localStorage)).toContain('Bella')
  })

  it('una nota che il database non riesce a salvare non ferma le altre, e si riprova sempre più di rado', async () => {
    const { api } = await apri()
    const vera = async (canzone: string, testo: string) => void ((api.stato.note.pina ??= {})[canzone] = testo)
    vi.mocked(api.annotaCanzone).mockImplementation((canzone, testo) =>
      canzone === 'c1' ? Promise.reject(new ErroreApi('sconosciuto')) : vera(canzone, testo))
    vi.useFakeTimers()
    for (const paese of ['Malta', 'Islanda']) {
      premi(paese, /nota/)
      scrivi(paese, `su ${paese}`)
    }
    await passano(1000)
    expect([esito('Malta'), esito('Islanda')]).toEqual(['Non ancora salvata', 'Salvata'])
    expect(api.stato.note.pina).toEqual({ c2: 'su Islanda' })
    vi.mocked(api.annotaCanzone).mockClear()
    await passano(60_000)
    expect(scritte(api).length).toBeGreaterThan(2)
    expect(scritte(api).length).toBeLessThan(8)
    vi.mocked(api.annotaCanzone).mockImplementation(vera)
    await passano(15_000)
    expect(esito('Malta')).toBe('Salvata')
  })
})

describe('senza rete', () => {
  it('lo dice, riprova da sola e al ritorno salva, anche da un’altra sezione', async () => {
    const { api } = await apri()
    senzaRete(api)
    vi.useFakeTimers()
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    premi('Malta', 'Fatto')
    await passano(0)
    expect(esito('Malta')).toBe('Non ancora salvata')
    riga('Malta').getByText('Bella')
    await passano(3000)
    expect(scritte(api)).toHaveLength(2)
    vai('profilo')
    conRete(api)
    await act(async () => window.dispatchEvent(new Event('online')))
    await passano(0)
    expect(api.stato.note.pina).toEqual({ c1: 'Bella' })
    expect(localStorage).toHaveLength(0)
  })

  it('resta sul telefono anche ricaricando, e poi si salva', async () => {
    const { api, unmount } = await apri({ note: { pina: { c1: 'vecchia' } } })
    senzaRete(api)
    premi('Malta', /^Modifica/)
    // Si ricarica mentre si scrive, prima ancora del primo tentativo.
    scrivi('Malta', 'nuova')
    unmount()
    await apri({}, api)
    await waitFor(() => expect(esito('Malta')).toBe('Non ancora salvata'))
    riga('Malta').getByText('nuova')
    conRete(api)
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(esito('Malta')).toBe('Salvata'))
    expect(api.stato.note.pina).toEqual({ c1: 'nuova' })
    expect(localStorage).toHaveLength(0)
  })

  it('dopo un ricaricamento si salva da qualunque sezione', async () => {
    const { api, unmount } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    unmount()
    conRete(api)
    history.replaceState(null, '', '/#/profilo')
    render(<App api={api} />)
    await waitFor(() => expect(api.stato.note.pina).toEqual({ c1: 'Bella' }))
  })
})

describe('telefono condiviso', () => {
  const domanda = 'Alcune note non sono ancora salvate. Se esci adesso le perdi.'
  const esci = () => fireEvent.click(screen.getByRole('button', { name: 'Esci' }))
  const ingresso = () => screen.queryByRole('heading', { name: 'Entra alla festa' })

  it('«Esci» prima salva ciò che si è appena scritto, senza chiedere nulla', async () => {
    const { api } = await apri()
    premi('Malta', /nota/)
    scrivi('Malta', 'appena scritta')
    esci()
    await waitFor(() => expect(ingresso()).not.toBeNull())
    expect(api.stato.note.pina).toEqual({ c1: 'appena scritta' })
    expect(localStorage).toHaveLength(0)
  })

  it('se non si salvano lo chiede; «Resta» non perde nulla', async () => {
    const { api } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    esci()
    expect((await screen.findByRole('alert')).textContent).toBe(domanda)
    const resta = screen.getByRole('button', { name: 'Resta' })
    expect(document.activeElement).toBe(resta)
    fireEvent.click(resta)
    expect(screen.queryByText(domanda)).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Esci' }))
    expect(campo('Malta').value).toBe('Bella')
    conRete(api)
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(api.stato.note.pina).toEqual({ c1: 'Bella' }))
  })

  it('se intanto si salvano, la domanda se ne va', async () => {
    const { api } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    esci()
    await screen.findByText(domanda)
    conRete(api)
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(screen.queryByText(domanda)).toBeNull())
    expect(ingresso()).toBeNull()
  })

  it('se il database non risponde non aspetta per sempre, e intanto non si preme due volte', async () => {
    const { api } = await apri()
    vi.mocked(api.annotaCanzone).mockImplementation(() => new Promise(() => {}))
    vi.useFakeTimers()
    premi('Malta', /nota/)
    scrivi('Malta', 'Bella')
    esci()
    await passano(1000)
    expect((screen.getByRole('button', { name: 'Un momento…' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText(domanda)).toBeNull()
    await passano(4000)
    screen.getByText(domanda)
  })

  it('uscendo, le note non salvate non restano a chi entra dopo', async () => {
    const { api } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'segreta di Pina')
    esci()
    fireEvent.click(await screen.findByRole('button', { name: 'Esci lo stesso' }))
    await screen.findByRole('heading', { name: 'Entra alla festa' })
    expect(localStorage).toHaveLength(0)
    conRete(api)
    fireEvent.change(screen.getByLabelText('Codice'), { target: { value: 'FESTA234' } })
    fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'Gino' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entra' }))
    fireEvent.change(await screen.findByLabelText('PIN'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entra' }))
    await screen.findByRole('heading', { level: 1, name: 'Ciao, Gino!' })
    vai('canzoni')
    await screen.findByRole('button', { name: 'Aggiungi una nota su Malta' })
    expect(document.body.textContent).not.toContain('segreta di Pina')
    expect(api.stato.note).toEqual({})
  })

  it('se chi c’era prima non è uscito da sé, chi entra dopo non le vede, non le salva e le toglie', async () => {
    const { api, unmount } = await apri()
    senzaRete(api)
    premi('Malta', /nota/)
    scrivi('Malta', 'segreta di Pina')
    unmount()
    expect(JSON.stringify(localStorage)).toContain('segreta di Pina')
    conRete(api)
    api.stato.io = 'gino'
    await apri({}, api)
    expect(document.body.textContent).not.toContain('segreta di Pina')
    expect(scritte(api)).toEqual([])
    expect(localStorage).toHaveLength(0)
  })
})

describe('in Vota', () => {
  const note = { pina: { c4: 'Ritornello\nche resta', c2: 'Che voce' } }

  it('si rileggono mentre si sceglie, in ordine di esibizione, senza perdere le scelte', async () => {
    history.replaceState(null, '', '/#/vota')
    const api = crea({ note })
    render(<App api={api} />)
    await titolo('La tua top 7')
    fireEvent.change(screen.getByLabelText(/^1° posto/), { target: { value: 'c1' } })
    expect((await screen.findByText('Le tue note (2)')).closest('details')!.open).toBe(true)
    const elenco = within(await screen.findByRole('list', { name: 'Le tue note' }))
    expect(elenco.getAllByRole('listitem').map((v) => v.textContent)).toEqual([
      'Islanda, Artista 2Che voce', 'Cipro, Artista 4Ritornello\nche resta',
    ])
    expect((screen.getByLabelText(/^1° posto/) as HTMLSelectElement).value).toBe('c1')
    await waitFor(() => expect(api.stato.voti[ED]![0]).toBe('c1'))
  })

  it('chiuse a mano restano chiuse anche se una nota cambia', async () => {
    history.replaceState(null, '', '/#/vota')
    const api = crea({ note })
    render(<App api={api} />)
    const riquadro = (await screen.findByText('Le tue note (2)')).closest('details')!
    expect(screen.getByRole('region', { name: 'Il tuo voto' }).contains(riquadro)).toBe(false)
    riquadro.open = false
    api.stato.note = { pina: { c4: 'Altra' } }
    await act(async () => api.avvisa())
    fireEvent.change(screen.getByLabelText(/^1° posto/), { target: { value: 'c1' } })
    expect(riquadro.isConnected).toBe(true)
    expect(riquadro.open).toBe(false)
  })

  it('chi non ne ha scritte non vede il riquadro', async () => {
    history.replaceState(null, '', '/#/vota')
    const api = crea()
    const lettura = vi.spyOn(api, 'mieNote')
    render(<App api={api} />)
    await screen.findByLabelText(/^1° posto/)
    await waitFor(() => expect(lettura).toHaveBeenCalled())
    await act(async () => {})
    expect(screen.queryByText(/Le tue note/)).toBeNull()
  })
})
