import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import type { Edizione, RigaGenerale, VistaShow } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { riduci } from '../lib/foto'
import { simbolo } from '../lib/simbolo'

vi.mock('../lib/foto', () => ({ riduci: vi.fn(async () => new Blob(['x'], { type: 'image/jpeg' })) }))

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
  vi.mocked(riduci).mockClear()
})
afterEach(cleanup)

const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null as string | null, foto: null as string | null, pin: '1234' }
const mia = { edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }
const apri = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const api = apiFinta({
    io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...mia }], edizioni: [edizioneFinta(edizione)], ...stato,
  })
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { name: 'Ciao, Pina!' })
  return { api, ...pagina }
}
const pass = () => screen.getByRole('region', { name: 'Il tuo pass' })
const riga = (campi: Partial<RigaGenerale> = {}): RigaGenerale =>
  ({ persona: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, punteggio: 64, variazione: -6, posto: 1, anni: [], ...campi })

describe('pass', () => {
  it('ha nome, anno, presenza e il simbolo generato dal nome', async () => {
    await apri()
    expect(pass().textContent).toContain('Pina Finta')
    expect(pass().textContent).toContain('Concorrente 2027, alla festa')
    expect(pass().querySelector('path')!.getAttribute('d')).toBe(simbolo('Pina Finta').a)
  })

  it('di chi è da casa lo dice', async () => {
    await apri({ partecipazioni: [{ ...mia, presente: false }] })
    expect(pass().textContent).toContain('Concorrente 2027, da casa')
  })
})

describe('nickname', () => {
  const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
  const scrivi = (valore: string) => fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: valore } })
  const nome = () => pass().querySelector('.chi strong')!.textContent

  it('si aggiunge, si cambia e si toglie, senza toccare il simbolo', async () => {
    const { api } = await apri()
    const disegno = () => pass().querySelector('path')!.getAttribute('d')
    const prima = disegno()
    expect(nome()).toBe('Pina Finta')
    premi('Aggiungi un nickname')
    expect(document.activeElement).toBe(screen.getByLabelText('Nickname'))
    expect(screen.queryByRole('button', { name: 'Togli' })).toBeNull()
    scrivi(' Pinuccia ')
    premi('Salva')
    await waitFor(() => expect(nome()).toBe('Pina Finta (Pinuccia)'))
    expect(disegno()).toBe(prima)

    premi('Cambia nickname')
    expect((screen.getByLabelText('Nickname') as HTMLInputElement).value).toBe('Pinuccia')
    scrivi('Pinella')
    premi('Annulla')
    expect(nome()).toBe('Pina Finta (Pinuccia)')
    premi('Cambia nickname')
    scrivi('Pinella')
    premi('Salva')
    await waitFor(() => expect(nome()).toBe('Pina Finta (Pinella)'))

    premi('Cambia nickname')
    premi('Togli')
    await waitFor(() => expect(nome()).toBe('Pina Finta'))
    expect(api.stato.persone[0]!.nickname).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Aggiungi un nickname' }))
  })

  it('troppo lungo o senza rete lo dice e tiene ciò che si è scritto', async () => {
    const { api } = await apri()
    const imposta = vi.spyOn(api, 'impostaNickname')
    premi('Aggiungi un nickname')
    scrivi('a'.repeat(21))
    premi('Salva')
    expect(screen.getByRole('alert').textContent).toBe('Il nickname può avere al massimo 20 caratteri.')
    expect(imposta).not.toHaveBeenCalled()
    scrivi('Pinuccia')
    expect(screen.queryByRole('alert')).toBeNull()
    imposta.mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Salva')
    expect((await screen.findByRole('alert')).textContent).toContain('Manca il collegamento')
    expect((screen.getByLabelText('Nickname') as HTMLInputElement).value).toBe('Pinuccia')
    premi('Salva')
    await waitFor(() => expect(nome()).toBe('Pina Finta (Pinuccia)'))
  })
})

describe('punteggio', () => {
  it.each([
    [-6, '64 ▼ 6', 'in calo di 6'],
    [14, '64 ▲ 14', 'in crescita di 14'],
    [0, '64', ''],
  ])('con variazione %i', async (variazione, scritto, letto) => {
    await apri({ generale: [riga({ persona: 'altra', punteggio: 80 }), riga({ variazione })] })
    const punti = screen.getByTestId('punteggio')
    const visibile = [...punti.querySelectorAll('[aria-hidden]')].map((e) => e.textContent).join('')
    expect(visibile).toBe(scritto)
    expect(punti.textContent).toContain(letto)
  })

  it('prima della prima serata spiega quando arriva', async () => {
    await apri({ generale: [riga({ persona: 'altra' })] })
    screen.getByText('Il tuo punteggio arriva dopo la prima serata')
    expect(screen.queryByTestId('punteggio')).toBeNull()
  })
})

describe('foto', () => {
  const scegli = (etichetta: string) =>
    fireEvent.change(screen.getByLabelText(etichetta), { target: { files: [new File(['x'], 'io.jpg')] } })

  it('si carica ridotta e quadrata, si cambia e si toglie', async () => {
    const { api } = await apri()
    scegli('Aggiungi la tua foto')
    await waitFor(() => expect(pass().querySelector('img')).not.toBeNull())
    expect(riduci).toHaveBeenCalledWith(expect.any(File), 480, true)
    const prima = api.stato.persone[0]!.foto
    scegli('Cambia foto')
    await waitFor(() => expect(api.stato.persone[0]!.foto).not.toBe(prima))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Togli la foto' })).toHaveProperty('disabled', false))
    fireEvent.click(screen.getByRole('button', { name: 'Togli la foto' }))
    await screen.findByLabelText('Aggiungi la tua foto')
    expect(api.stato.persone[0]!.foto).toBeNull()
    expect(pass().querySelector('img')).toBeNull()
  })

  it('se non si apre lo dice e non carica nulla', async () => {
    const { api } = await apri()
    const carica = vi.spyOn(api, 'caricaProfilo')
    vi.mocked(riduci).mockRejectedValueOnce(new ErroreApi('foto_illeggibile'))
    scegli('Aggiungi la tua foto')
    expect((await screen.findByRole('alert')).textContent).toBe("Questa foto non si apre. Provane un'altra")
    expect(carica).not.toHaveBeenCalled()
  })

  it('se il collegamento alla foto non arriva resta il simbolo', async () => {
    await apri({ persone: [{ ...PINA, foto: 'pina/persa.jpg' }] })
    expect(pass().querySelector('svg')).not.toBeNull()
    screen.getByLabelText('Cambia foto')
  })
})

describe('top 5 e avvisi', () => {
  const SVELATA: VistaShow = { versione: 3, fase: 'top5', azioni: [], top5Finito: true, piattiFinito: false }
  const voto = (n: number) => ({ voti: { 'ed-2027': [1, 2, 3, 4, 5].map((p) => (p <= n ? `c${p}` : null)) } })
  const chiusa = { partecipazioni: [{ ...mia, top5_chiuso: true }] }

  it.each<[string, Partial<Edizione>, Partial<StatoFinto>, string]>([
    ['aperta, senza scelte', { top5_aperta: true }, {}, 'Ascolta le canzoni e indovina i primi 5 posti della finale.'],
    ['aperta, una scelta', { top5_aperta: true }, voto(1), 'Hai scelto 1 posto su 5. Puoi cambiarlo finché non chiudi la votazione.'],
    ['aperta, tre scelte', { top5_aperta: true }, voto(3), 'Hai scelto 3 posti su 5. Puoi cambiarli finché non chiudi la votazione.'],
    ['chiusa da me', { top5_aperta: true }, { ...voto(5), ...chiusa }, 'La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.'],
    ['chiusa dalla regia, completa', {}, voto(5), 'La votazione è chiusa e il tuo voto è completo. Ora aspetta la rivelazione dei punti.'],
    ['chiusa dalla regia, incompleta', {}, voto(4), 'In questo momento la votazione è chiusa. Hai scelto 4 posti su 5: per giocare servono tutti.'],
    ['non ancora aperta', {}, {}, 'In questo momento la votazione è chiusa. La apre la regia.'],
    ['si sta svelando', { in_rivelazione: 'top5' }, voto(5), 'La regia sta svelando i punti della top 5.'],
    ['svelata', {}, { ...voto(5), ...chiusa, viste: { 'ed-2027': SVELATA } }, 'I punti della top 5 sono stati svelati.'],
    ['esclusa', { top5_esclusa: true }, {}, 'Questa volta la top 5 non si gioca.'],
    ['serata rimessa in preparazione', { stato: 'preparazione', top5_aperta: true }, {}, 'La serata del 2027 non è in corso. Aspetta la regia.'],
    ['serata conclusa', { stato: 'conclusa' }, voto(5), 'La serata del 2027 è conclusa.'],
  ])('%s', async (_caso, edizione, stato, testo) => {
    await apri(stato, edizione)
    screen.getByText(testo)
  })

  it.each<[string, Partial<Edizione>, Partial<StatoFinto>, string | null]>([
    ['aperta, senza scelte', { top5_aperta: true }, {}, 'Vota i primi 5'],
    ['aperta, tre scelte', { top5_aperta: true }, voto(3), 'Continua a votare'],
    ['chiusa da me', { top5_aperta: true }, { ...voto(5), ...chiusa }, 'Rivedi il tuo voto'],
    ['chiusa dalla regia, con un voto', {}, voto(4), 'Rivedi il tuo voto'],
    ['non ancora aperta', {}, {}, null],
    ['si sta svelando', { in_rivelazione: 'top5' }, voto(5), null],
    ['esclusa', { top5_esclusa: true }, voto(5), null],
  ])('%s: porta al voto e alle canzoni', async (_caso, edizione, stato, testo) => {
    await apri(stato, edizione)
    const link = [...document.querySelectorAll('main a')].map((a) => [a.textContent, a.getAttribute('href')])
    expect(link).toEqual([...(testo ? [[testo, '#/vota']] : []), ['Ascolta le canzoni', '#/canzoni']])
  })

  it('durante lo show avvisa: chi è alla festa guarda la TV, chi è a casa no', async () => {
    const { unmount } = await apri({}, { in_rivelazione: 'top5' })
    screen.getByText('Lo show è iniziato: guarda la TV!')
    unmount()
    await apri({ partecipazioni: [{ ...mia, presente: false }] }, { in_rivelazione: 'top5' })
    screen.getByText('Lo show è iniziato!')
  })

  it('chi è a casa può seguire lo show, e a show finito rivedere il podio', async () => {
    const casa = { partecipazioni: [{ ...mia, presente: false }] }
    const { unmount } = await apri(casa, { in_rivelazione: 'top5' })
    expect(screen.getByRole('link', { name: 'Segui lo show' }).getAttribute('href')).toBe('#/show')
    unmount()
    await apri({ ...casa, viste: { 'ed-2027': SVELATA } })
    expect(screen.getByRole('link', { name: 'Guarda il podio' }).getAttribute('href')).toBe('#/show')
  })

  it('della prova generale avvisa che non conta', async () => {
    await apri({}, { prova: true })
    screen.getByText('Questa è una prova generale: non entra nello storico.')
  })

  it('non parla del gioco dell’anno', async () => {
    await apri({}, { piatti_esclusa: false, piatti_aperta: true })
    expect(document.body.textContent).not.toMatch(/ingrediente|piatt/i)
  })
})

describe('diretta', () => {
  it('segue la serata e si aggiorna da solo; uscendo smette', async () => {
    const { api, unmount } = await apri()
    expect(api.seguaci()).toBe(1)
    api.stato.edizioni[0]!.top5_aperta = true
    act(() => api.avvisa())
    await screen.findByText('Ascolta le canzoni e indovina i primi 5 posti della finale.')
    unmount()
    expect(api.seguaci()).toBe(0)
  })

  it('di una serata conclusa non segue nulla', async () => {
    const { api } = await apri({}, { stato: 'conclusa' })
    expect(api.seguaci()).toBe(0)
  })

  it('se perde il collegamento lo dice e tiene quello che c’è; al ritorno l’avviso sparisce', async () => {
    const { api } = await apri()
    vi.spyOn(api, 'mieEdizioni').mockRejectedValueOnce(new ErroreApi('rete'))
    act(() => api.avvisa())
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova')
    expect(pass().textContent).toContain('Pina Finta')
    act(() => api.avvisa())
    await waitFor(() => expect(screen.queryByText(/Manca il collegamento/)).toBeNull())
  })

  it('durante lo show rilegge solo l’edizione, e finito lo show di nuovo tutto', async () => {
    const { api } = await apri()
    api.stato.edizioni[0]!.in_rivelazione = 'top5'
    await act(async () => api.avvisa())
    await screen.findByText('Lo show è iniziato: guarda la TV!')
    const letture = (['mieEdizioni', 'mioProfilo', 'classificaGenerale', 'showVista', 'mioVoto'] as const).map((nome) => vi.spyOn(api, nome))
    const chiamate = () => letture.map((l) => l.mock.calls.length)
    await act(async () => api.avvisa())
    expect(chiamate()).toEqual([1, 0, 0, 0, 0])
    api.stato.edizioni[0]!.in_rivelazione = null
    api.stato.generale = [riga({ punteggio: 71 })]
    await act(async () => api.avvisa())
    await waitFor(() => expect(pass().textContent).toContain('71'))
    expect(screen.queryByText(/Lo show è iniziato/)).toBeNull()
  })

  it('anche durante lo show la foto nuova si vede subito', async () => {
    const { api } = await apri({}, { in_rivelazione: 'top5' })
    await act(async () => api.avvisa())
    fireEvent.change(screen.getByLabelText('Aggiungi la tua foto'), { target: { files: [new File(['x'], 'io.jpg')] } })
    await waitFor(() => expect(pass().querySelector('img')).not.toBeNull())
  })

  it('una risposta vecchia arrivata tardi non copre quella nuova', async () => {
    const { api } = await apri()
    const vecchie = await api.mieEdizioni()
    let arriva = () => {}
    vi.spyOn(api, 'mieEdizioni').mockImplementationOnce(() => new Promise((si) => (arriva = () => si(vecchie))))
    act(() => api.avvisa())
    api.stato.edizioni[0]!.in_rivelazione = 'top5'
    act(() => api.avvisa())
    await screen.findByText('Lo show è iniziato: guarda la TV!')
    await act(async () => arriva())
    screen.getByText('Lo show è iniziato: guarda la TV!')
  })
})
