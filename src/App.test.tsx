import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { apiFinta, edizioneFinta, type StatoFinto } from './api/finta'
import { ErroreApi } from './lib/errori'

const PINA = { id: 'pina', nome: 'Pina', foto: null, pin: '123456' }
const daCasa = { edizione: 'ed-2027', persona: 'pina', presente: false, top5_chiuso: false, piatti_chiuso: false }
const presente = { ...daCasa, presente: true }

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const apri = (stato: Partial<StatoFinto> = {}, indirizzo = '') => {
  if (indirizzo) location.hash = indirizzo
  const api = apiFinta(stato)
  vi.spyOn(api, 'entra')
  return { api, ...render(<App api={api} />) }
}
const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement
const scrivi = (nome: string, valore: string) => fireEvent.change(campo(nome), { target: { value: valore } })
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
const ingresso = () => screen.findByRole('heading', { name: 'Entra alla festa' })
const profilo = (nome = 'Pina') => screen.findByRole('heading', { name: `Ciao, ${nome}!` })
const avvisi = () => screen.queryAllByRole('alert').map((a) => a.textContent)
const presenta = async (nickname = 'Pina') => {
  await ingresso()
  scrivi('Nickname', nickname)
  premi('Entra')
}

it('mostra il titolo e la nota di non affiliazione', async () => {
  apri()
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Eurovision Party')
  expect(screen.getByRole('contentinfo').textContent).toBe(
    "Festa tra amici, non affiliata all'Eurovision Song Contest.",
  )
  expect(document.body.textContent).not.toMatch(/superuser|host/i)
})

describe('ingresso', () => {
  it("prende il codice dall'indirizzo, senza chiederlo, e poi lo toglie", async () => {
    const { api } = apri({}, '#/entra/FESTA234')
    await presenta()
    expect(screen.queryByLabelText('Codice')).toBeNull()
    await screen.findByLabelText('Scegli un PIN')
    expect(api.entra).toHaveBeenLastCalledWith('FESTA234', 'Pina', undefined)
    scrivi('Scegli un PIN', '654321')
    scrivi('Ripeti il PIN', '654321')
    premi('Entra')
    await profilo()
    expect(api.entra).toHaveBeenLastCalledWith('FESTA234', 'Pina', '654321')
    expect(location.href).not.toContain('FESTA234')
  })

  it("senza codice nell'indirizzo lo chiede", async () => {
    const { api } = apri()
    await ingresso()
    scrivi('Codice', ' festa234 ')
    await presenta()
    await screen.findByLabelText('Scegli un PIN')
    expect(api.entra).toHaveBeenLastCalledWith('festa234', 'Pina', undefined)
  })

  it('se il codice del link è sbagliato lo dice e lo lascia correggere', async () => {
    apri({}, '#/entra/VECCHIO')
    await presenta()
    await waitFor(() => expect(avvisi()).toEqual(['Questo codice non va bene. Controllalo o chiedilo alla regia']))
    expect(campo('Codice').value).toBe('VECCHIO')
  })

  it('con i campi vuoti dice che cosa manca e non manda nulla', async () => {
    const { api } = apri()
    await ingresso()
    premi('Entra')
    expect(avvisi()).toEqual([
      'Scrivi il codice o inquadra il QR.', 'Scrivi un nickname: è il nome che vedranno tutti.',
    ])
    expect(document.activeElement).toBe(campo('Codice'))
    expect(api.entra).not.toHaveBeenCalled()
  })

  it('a un nickname nuovo chiede due volte il PIN e vuole che coincidano', async () => {
    const { api } = apri({}, '#/entra/FESTA234')
    await presenta()
    const pin = (await screen.findByLabelText('Scegli un PIN')) as HTMLInputElement
    expect(pin.inputMode).toBe('numeric')
    expect(document.activeElement).toBe(pin)
    scrivi('Scegli un PIN', '1234a5')
    expect(pin.value).toBe('12345')
    premi('Entra')
    expect(avvisi()).toEqual(['Il PIN è di 6 cifre.'])
    scrivi('Scegli un PIN', '123456')
    scrivi('Ripeti il PIN', '123457')
    premi('Entra')
    expect(avvisi()).toEqual(['I due PIN non coincidono'])
    expect(api.entra).toHaveBeenCalledTimes(1)
  })

  it('a un nickname che esiste già chiede il suo PIN, e lo richiede se è sbagliato', async () => {
    apri({ persone: [{ ...PINA }] }, '#/entra/FESTA234')
    await presenta(' pina ')
    await screen.findByText('Sei già stato qui? Scrivi il tuo PIN. Se è la prima volta, questo nickname è già di un altro: scegline uno diverso')
    expect(screen.queryByLabelText('Ripeti il PIN')).toBeNull()
    scrivi('PIN', '999999')
    premi('Entra')
    await waitFor(() => expect(avvisi()).toEqual(['Il PIN non è giusto. Riprova']))
    expect(campo('PIN').value).toBe('')
    scrivi('PIN', '123456')
    premi('Entra')
    await profilo()
  })

  it('se cambia il nickname riparte da capo, senza tenere il PIN', async () => {
    const { api } = apri({ persone: [{ ...PINA }] }, '#/entra/FESTA234')
    await presenta()
    await screen.findByLabelText('PIN')
    scrivi('PIN', '123456')
    scrivi('Nickname', 'Pina Bis')
    expect(screen.queryByLabelText('PIN')).toBeNull()
    premi('Entra')
    expect((await screen.findByLabelText('Scegli un PIN') as HTMLInputElement).value).toBe('')
    expect(api.entra).toHaveBeenLastCalledWith('FESTA234', 'Pina Bis', undefined)
  })

  it('un nickname troppo lungo lo dice prima di mandarlo; un’emoji conta uno', async () => {
    const { api } = apri({}, '#/entra/FESTA234')
    await ingresso()
    await presenta('🎤'.repeat(21))
    expect(avvisi()).toEqual(['Il nickname può avere al massimo 20 caratteri.'])
    expect(document.activeElement).toBe(campo('Nickname'))
    expect(api.entra).not.toHaveBeenCalled()
    scrivi('Nickname', '🎤'.repeat(20))
    premi('Entra')
    await screen.findByLabelText('Scegli un PIN')
  })

  it.each([
    ['bloccato', { persone: [{ ...PINA, bloccata: true }] }, 'Troppi tentativi. Riprova fra 10 minuti o chiedi alla regia'],
    ['serata chiusa', { edizioni: [edizioneFinta({ stato: 'conclusa' })] }, 'Con questo codice ora non si entra. Chiedi alla regia'],
  ])('%s: lo spiega', async (_caso, stato, testo) => {
    apri(stato, '#/entra/FESTA234')
    await presenta()
    await waitFor(() => expect(avvisi()).toEqual([testo]))
  })

  it('se cade la rete lo dice, tiene il PIN e riprovando entra', async () => {
    const { api } = apri({}, '#/entra/FESTA234')
    await presenta()
    await screen.findByLabelText('Scegli un PIN')
    scrivi('Scegli un PIN', '654321')
    scrivi('Ripeti il PIN', '654321')
    vi.mocked(api.entra).mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Entra')
    await waitFor(() => expect(avvisi()).toEqual(['Manca il collegamento. Controlla la rete e riprova']))
    premi('Entra')
    await profilo()
  })

  it('due tocchi veloci fanno una richiesta sola', async () => {
    const { api } = apri({}, '#/entra/FESTA234')
    vi.mocked(api.entra).mockImplementationOnce(() => new Promise(() => {}))
    await presenta()
    premi('Un momento…')
    expect(api.entra).toHaveBeenCalledTimes(1)
  })

  it('spiega chi vede foto e classifica', async () => {
    apri()
    await ingresso()
    screen.getByText(
      'Il nickname è il nome che vedranno tutti: ricordalo insieme al PIN, serve anche il prossimo anno. Foto e classifica le vede solo chi partecipa alla serata.',
    )
  })
})

describe('accesso già valido', () => {
  const dentro = { io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...presente }] }

  it("salta l'ingresso; «Esci» lo richiede", async () => {
    localStorage.setItem('ep-invito', JSON.stringify({ codice: 'FESTA234', edizione: 'ed-2027' }))
    const { api, unmount } = apri(dentro)
    await profilo()
    expect(screen.queryByText('Entra alla festa')).toBeNull()
    premi('Esci')
    await ingresso()
    expect(campo('Codice').value).toBe('')
    expect(localStorage).toHaveLength(0)
    unmount()
    render(<App api={api} />)
    await ingresso()
  })

  it.each([
    ['non risponde', () => new Promise<void>(() => {})],
    ['dà errore', () => Promise.reject(new Error('guasto'))],
  ])("«Esci» porta subito all'ingresso anche se il server %s", async (_caso, esci) => {
    localStorage.setItem('ep-invito', JSON.stringify({ codice: 'FESTA234', edizione: 'ed-2027' }))
    const { api } = apri(dentro)
    vi.spyOn(api, 'esci').mockImplementation(esci)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await profilo()
    premi('Esci')
    screen.getByRole('heading', { name: 'Entra alla festa' })
    expect(localStorage).toHaveLength(0)
    // E si può rientrare.
    scrivi('Codice', 'FESTA234')
    await presenta()
    await screen.findByLabelText('PIN')
    scrivi('PIN', '123456')
    premi('Entra')
    await profilo()
  })

  it('da casa, con il codice del QR chiede solo il PIN e diventa presente', async () => {
    apri({ ...dentro, partecipazioni: [{ ...daCasa }] }, '#/entra/FESTA234')
    await ingresso()
    expect(campo('Nickname').value).toBe('Pina')
    premi('Entra')
    await screen.findByLabelText('PIN')
    scrivi('PIN', '123456')
    premi('Entra')
    await profilo()
    screen.getByText(/alla festa/)
  })

  it('può rimandare e restare com’è', async () => {
    const { api } = apri({ ...dentro, partecipazioni: [{ ...daCasa }] }, '#/entra/FESTA234')
    await ingresso()
    premi('Non ora')
    await profilo()
    expect(location.href).not.toContain('FESTA234')
    expect(api.entra).not.toHaveBeenCalled()
  })

  it('chi è già alla festa e riapre un link non deve rifare nulla', async () => {
    apri(dentro, '#/entra/CASA2345')
    await profilo()
    await waitFor(() => expect(location.href).not.toContain('CASA2345'))
  })

  it('da casa, riaprendo lo stesso link non serve di nuovo il PIN', async () => {
    const primo = apri({ persone: [{ ...PINA }] }, '#/entra/CASA2345')
    await presenta()
    await screen.findByLabelText('PIN')
    scrivi('PIN', '123456')
    premi('Entra')
    await profilo()
    primo.unmount()
    location.hash = '#/entra/CASA2345'
    render(<App api={primo.api} />)
    await profilo()
  })

  it('tolto dalla serata, riaprendo lo stesso link può rientrare', async () => {
    localStorage.setItem('ep-invito', JSON.stringify({ codice: 'CASA2345', edizione: 'ed-2027' }))
    apri({
      ...dentro,
      edizioni: [edizioneFinta(), edizioneFinta({ id: 'ed-2026', anno: 2026, stato: 'conclusa' })],
      partecipazioni: [{ ...presente, edizione: 'ed-2026' }],
    }, '#/entra/CASA2345')
    await ingresso()
  })

  it('senza rete lo dice e lascia riprovare, senza mostrare l’ingresso', async () => {
    const api = apiFinta(dentro)
    vi.spyOn(api, 'mioProfilo').mockRejectedValueOnce(new ErroreApi('archivio_in_pausa'))
    render(<App api={api} />)
    await screen.findByText("L'archivio sta dormendo, avvisa la regia")
    expect(screen.queryByText('Entra alla festa')).toBeNull()
    premi('Riprova')
    await profilo()
  })

  it('se la regia lo toglie dalla serata torna all’ingresso', async () => {
    const { api } = apri(dentro)
    await profilo()
    api.stato.partecipazioni = []
    act(() => api.avvisa())
    await ingresso()
  })

  it('accanto a «Esci» c’è il nickname di chi è collegato, e segue quando cambia', async () => {
    apri({ ...dentro, persone: [{ ...PINA }] })
    await profilo()
    const collegato = () => document.querySelector('.testata .collegato')!.textContent
    expect(collegato()).toBe('Collegato come Pina')
    premi('Cambia nickname')
    fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'Pinuccia' } })
    premi('Salva')
    await waitFor(() => expect(collegato()).toBe('Collegato come Pinuccia'))
  })

  it('mostra solo le sezioni che esistono, con quella attuale segnata', async () => {
    apri(dentro, '#/sezione-inventata')
    await profilo()
    const voci = screen.getByRole('navigation', { name: 'Sezioni' }).querySelectorAll('a')
    expect([...voci].map((v) => [v.textContent, v.getAttribute('aria-current')])).toEqual([
      ['Profilo', 'page'], ['Canzoni', null], ['Vota', null], ['Foto', null]
    ])
  })

  it('classifica generale e storico stanno nel menu accanto a «Esci»', async () => {
    apri(dentro, '#/profilo')
    await profilo()
    const tasto = screen.getByRole('button', { name: 'Altro' })
    const aperto = () => tasto.getAttribute('aria-expanded') === 'true'
    expect(screen.queryByRole('link', { name: 'Storico' })).toBeNull()
    fireEvent.click(tasto)
    expect(['Classifica generale', 'Storico'].map((name) => screen.getByRole('link', { name }).getAttribute('href')))
      .toEqual(['#/classifica', '#/storico'])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect([aperto(), document.activeElement]).toEqual([false, tasto])
    fireEvent.click(tasto)
    fireEvent.pointerDown(screen.getByRole('main'))
    expect(aperto()).toBe(false)
    fireEvent.click(tasto)
    fireEvent.click(screen.getByRole('link', { name: 'Storico' }))
    expect(aperto()).toBe(false)
  })
})

describe('voce «Show» per chi segue da casa', () => {
  const casa = { io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...daCasa }] }
  const voci = () =>
    [...screen.getByRole('navigation', { name: 'Sezioni' }).querySelectorAll('a')].map((v) => [v.textContent, v.getAttribute('href')])
  const ALLA_FESTA = [
    ['Profilo', '#/profilo'], ['Canzoni', '#/canzoni'], ['Vota', '#/vota'], ['Foto', '#/foto'],
  ]
  const DA_CASA = [...ALLA_FESTA, ['Show', '#/show']]
  const entra = async () => {
    await screen.findByLabelText('PIN')
    scrivi('PIN', '123456')
    premi('Entra')
  }
  const vaiA = (indirizzo: string) => act(() => {
    history.replaceState(null, '', indirizzo)
    window.dispatchEvent(new Event('hashchange'))
  })

  it('chi è a casa ce l’ha da subito, e segnata quando è lì', async () => {
    apri(casa)
    await profilo()
    expect(voci()).toEqual(DA_CASA)
    vaiA('#/show')
    await screen.findByText('Lo show non è ancora iniziato. Quando comincia lo vedi qui.')
    expect(screen.getByRole('link', { name: 'Show' }).getAttribute('aria-current')).toBe('page')
  })

  it('chi è alla festa no, nemmeno se aveva seguito da casa un altro anno', async () => {
    apri({
      ...casa, edizioni: [edizioneFinta(), edizioneFinta({ id: 'ed-2026', anno: 2026, stato: 'conclusa' })],
      partecipazioni: [{ ...presente }, { ...daCasa, edizione: 'ed-2026' }],
    })
    await profilo()
    expect(voci()).toEqual(ALLA_FESTA)
  })

  it.each(['preparazione', 'conclusa'] as const)('con l’edizione in stato «%s» no; quando va in corso compare da sola', async (stato) => {
    const { api } = apri({ ...casa, edizioni: [edizioneFinta({ stato })] })
    await profilo()
    expect(voci()).toEqual(ALLA_FESTA)
    if (stato === 'conclusa') return
    api.stato.edizioni[0]!.stato = 'in_corso'
    await act(async () => api.avvisa())
    await waitFor(() => expect(voci()).toEqual(DA_CASA))
  })

  it('inquadrato il QR dalla pagina dello show diventa presente e non ce l’ha più', async () => {
    const errori = vi.spyOn(console, 'error')
    apri(casa, '#/show')
    await screen.findByText(/^Lo show non è ancora iniziato/)
    vaiA('#/entra/FESTA234')
    await ingresso()
    premi('Entra')
    await entra()
    await profilo()
    expect(voci()).toEqual(ALLA_FESTA)
    expect(errori).not.toHaveBeenCalled()
  })

  it('se diventa presente da un’altra scheda, quella rimasta sullo show perde la voce e continua a funzionare', async () => {
    const errori = vi.spyOn(console, 'error')
    const { api } = apri(casa, '#/show')
    await screen.findByText(/^Lo show non è ancora iniziato/)
    api.stato.partecipazioni[0]!.presente = true
    await act(async () => api.avvisa())
    await waitFor(() => expect(voci()).toEqual(ALLA_FESTA))
    screen.getByText(/^Lo show non è ancora iniziato/)
    expect(avvisi()).toEqual([])
    expect(errori).not.toHaveBeenCalled()
  })

  it('chi entra dopo un altro sullo stesso telefono ha le sue voci', async () => {
    apri({ ...casa, persone: [{ ...PINA }, { ...PINA, id: 'gino', nome: 'Gino' }], partecipazioni: [{ ...daCasa }, { ...presente, persona: 'gino' }] })
    await profilo()
    expect(voci()).toEqual(DA_CASA)
    premi('Esci')
    await ingresso()
    scrivi('Codice', 'FESTA234')
    await presenta('Gino')
    await entra()
    await profilo('Gino')
    expect(voci()).toEqual(ALLA_FESTA)
  })
})

describe('voce «Gioco»', () => {
  const stato = (edizione: Parameters<typeof edizioneFinta>[0], partecipazione = presente) => ({
    io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...partecipazione }], edizioni: [edizioneFinta(edizione)],
  })
  const voci = () => within(screen.getByRole('navigation', { name: 'Sezioni' })).getAllByRole('link').map((v) => v.textContent)
  const SENZA = ['Profilo', 'Canzoni', 'Vota', 'Foto']
  const CON = ['Profilo', 'Canzoni', 'Vota', 'Gioco', 'Foto']

  it('compare dopo «Vota» quando la regia accende il gioco, e sparisce se lo spegne', async () => {
    const { api } = apri(stato({}))
    await profilo()
    expect(voci()).toEqual(SENZA)
    api.stato.edizioni[0]!.piatti_esclusa = false
    await act(async () => api.avvisa())
    await waitFor(() => expect(voci()).toEqual(CON))
    api.stato.edizioni[0]!.piatti_esclusa = true
    await act(async () => api.avvisa())
    await waitFor(() => expect(voci()).toEqual(SENZA))
  })

  it('a gioco acceso c’è da subito, prima che la schermata legga la serata, ed è segnata quando è lì', async () => {
    const api = apiFinta(stato({ piatti_esclusa: false, piatti_aperta: true }))
    // L'accesso legge; la schermata resta in attesa.
    const mieEdizioni = api.mieEdizioni
    vi.spyOn(api, 'mieEdizioni').mockImplementationOnce(mieEdizioni).mockImplementation(() => new Promise(() => {}))
    location.hash = '#/piatti'
    render(<App api={api} />)
    expect((await screen.findByRole('link', { name: 'Gioco' })).getAttribute('aria-current')).toBe('page')
    expect(voci()).toEqual(CON)
  })

  it('da casa ci sono tutte e sei', async () => {
    apri(stato({ piatti_esclusa: false }, daCasa))
    await profilo()
    expect(voci()).toEqual([...CON, 'Show'])
  })

  it('conta solo la serata corrente, non gli altri anni', async () => {
    apri({
      ...stato({}), edizioni: [edizioneFinta(), edizioneFinta({ id: 'ed-2026', anno: 2026, stato: 'conclusa', piatti_esclusa: false })],
      partecipazioni: [{ ...presente }, { ...presente, edizione: 'ed-2026' }],
    })
    await profilo()
    expect(voci()).toEqual(SENZA)
  })

  it('spento, la pagina si apre comunque dall’indirizzo', async () => {
    apri(stato({}), '#/piatti')
    await screen.findByText("Questa volta il gioco della serata non c'è.")
    expect(voci()).toEqual(SENZA)
  })
})
