import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { Edizione, Foto, InClassifica, RigaGenerale, VistaShow } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { FINALI } from '../lib/finali'
import { CANZONI, ED, parte, persona } from '../regia/banco'
import { Sito } from '../Sito'
import { leggiVigilia } from './Vigilia'

/** In jsdom le immagini non si caricano mai: qui arrivano subito, tranne quelle «rotte». */
class ImmagineFinta {
  onload = () => {}
  onerror = () => {}
  set src(indirizzo: string) {
    queueMicrotask(() => (indirizzo.includes('rotta') ? this.onerror() : this.onload()))
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('Image', ImmagineFinta)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fullscreenEnabled')
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
  Reflect.deleteProperty(navigator, 'wakeLock')
  Reflect.deleteProperty(Element.prototype, 'animate')
})

const GIUSTO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const festa: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia')],
  partecipazioni: [parte('pina'), parte('gino', { presente: false }), parte('lia')],
  // Pina 52, Gino 12, Lia 12.
  votiAltrui: { [ED]: { pina: GIUSTO, gino: ['c1', 'c6', 'c2', 'c3', 'c4', 'c5', 'c8'], lia: ['c1', 'c6', 'c2', 'c5', 'c4', 'c3', 'c8'] } },
  ufficiali: { [ED]: GIUSTO },
}

function apri(stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) {
  history.replaceState(null, '', '/#/tv')
  const ospite = apiFinta({
    regiaDentro: true, edizioni: [edizioneFinta(edizione)], canzoni: { [ED]: CANZONI },
    ...structuredClone(festa), ...stato,
  })
  const api = regiaFinta(ospite)
  const monta = () => render(<Sito api={(ruolo) => (ruolo === 'regia' ? api : ospite)} />)
  return { api, ospite, monta, ...monta() }
}
type Finta = ReturnType<typeof apri>['api']
const passo = async (api: Finta, azione: Parameters<Finta['showAzione']>[2], chi?: string) => {
  await act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
}
const svela = async (api: Finta, chi: string) => {
  await passo(api, 'scegli', chi)
  await passo(api, 'mostra')
}
const riga = (id: string, posto: number, punti: number, altro: Partial<InClassifica> = {}): InClassifica =>
  ({ id, nome: id, foto: null, presente: true, posto, punti, ...altro })
const vistaTop5 = (classifica: InClassifica[], altro: Partial<VistaShow> = {}): VistaShow => ({
  versione: 9, fase: 'top5', azioni: [], top5Finito: false, piattiFinito: false,
  top5: { corrente: null, classifica, restanti: [] }, ...altro,
})
const conVista = (vista: VistaShow) => apri({ viste: { [ED]: vista } })
const classifica = () => screen.getByRole('list', { name: 'Classifica' })
/** Come si vedono: nella pagina l'ordine può essere un altro. */
const righe = () => within(classifica()).getAllByRole('listitem')
  .sort((a, b) => Number(a.style.getPropertyValue('--n')) - Number(b.style.getPropertyValue('--n'))).map((r) => r.textContent)
const inAttesa = () => [...classifica().querySelectorAll('.aspetta .nome')].map((n) => n.textContent).sort()
/** I punti si contano, poi la classifica si muove. */
const siMuove = () => act(() => vi.advanceTimersByTimeAsync(10_000))
const testo = () => document.body.textContent!
const finisceIlPodio = () => act(() => vi.advanceTimersByTimeAsync(20_000))

describe('la votazione che si apre e si chiude', () => {
  const APRE = 'Let the Eurovision Song Contest 2027 begin!'
  const CHIUDE = 'Stop Voting Now'
  const vota = async (api: Finta, aperta: boolean) => {
    await act(async () => void (await api.impostaVotazione(ED, 'top5', aperta)))
    await act(() => vi.advanceTimersByTimeAsync(100))
  }
  const scritta = () => document.querySelector('.annuncio p')?.getAttribute('aria-label') ?? null

  it('lo dice a tutto schermo, poi torna la schermata di prima', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({}, { top5_aperta: false })
    await screen.findByText('CASA2345')
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(scritta()).toBeNull()
    await vota(api, true)
    expect(scritta()).toBe(APRE)
    expect(document.querySelector('.annuncio p')!.textContent).toBe('LettheEurovisionSongContest2027begin!')
    await act(() => vi.advanceTimersByTimeAsync(9000))
    expect(scritta()).toBeNull()
    await vota(api, false)
    expect(scritta()).toBe(CHIUDE)
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(scritta()).toBeNull()
    screen.getByText('CASA2345')
  })

  it('in alto resta scritto se la votazione è aperta o chiusa, ma non prima che sia stata aperta', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({}, { top5_aperta: false })
    await screen.findByText('CASA2345')
    await act(() => vi.advanceTimersByTimeAsync(100))
    screen.getByRole('heading', { name: 'Eurovision Party' })
    await vota(api, true)
    screen.getByRole('heading', { name: 'Votazione aperta' })
    await vota(api, false)
    screen.getByRole('heading', { name: 'Votazione chiusa' })
  })

  it('mettendo in corso la serata con la votazione già aperta, la annuncia', async () => {
    const { api } = apri({}, { top5_aperta: true, stato: 'preparazione' })
    await screen.findByRole('heading', { name: 'Eurovision Party' })
    expect(scritta()).toBeNull()
    await act(async () => void (await api.impostaStato(ED, 'in_corso')))
    expect(scritta()).toBe(APRE)
    await act(async () => void (await api.impostaStato(ED, 'preparazione')))
    expect(scritta()).toBeNull()
  })

  it('aprendo la TV, o se la chiude l’avvio dello show, non dice nulla', async () => {
    const { api } = apri({}, { top5_aperta: true })
    await screen.findByText('CASA2345')
    expect(scritta()).toBeNull()
    await passo(api, 'avvia_top5')
    expect(api.stato.edizioni[0]!.top5_aperta).toBe(false)
    expect(scritta()).toBeNull()
  })
})

describe('accesso', () => {
  it("senza la regia chiede l'accesso, poi apre la TV", async () => {
    apri({ regiaDentro: false })
    await screen.findByRole('heading', { name: 'Schermo TV' })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'regia@esempio.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'parola-finta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entra' }))
    await screen.findByText('CASA2345')
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it("se l'archivio non risponde all'avvio riprova da sola", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const accesso = vi.fn().mockRejectedValueOnce(new ErroreApi('rete')).mockResolvedValue(true)
    history.replaceState(null, '', '/#/tv')
    const api = Object.assign(regiaFinta(apiFinta({ regiaDentro: true, ...structuredClone(festa) })), { accessoRegia: accesso })
    render(<Sito api={() => api} />)
    await screen.findByRole('alert')
    await act(() => vi.advanceTimersByTimeAsync(3000))
    await screen.findByText('CASA2345')
  })

  it("se l'accesso non vale più torna al login", async () => {
    const { api } = apri()
    await screen.findByText('CASA2345')
    api.stato.regiaDentro = false
    act(() => api.avvisa())
    await screen.findByRole('heading', { name: 'Schermo TV' })
  })
})

describe('prima dello show', () => {
  const foto = (...nomi: string[]): Foto[] =>
    nomi.map((id) => ({ id, autore: 'pina', percorso: `${id}.jpg`, miniatura: `${id}_m.jpg`, creata: '' }))
  const file = (...nomi: string[]) => Object.fromEntries(nomi.map((id) => [`${id}.jpg`, `https://foto/${id}`]))
  const inVista = () => [...document.querySelectorAll('.foto-in-scena')].at(-1)?.getAttribute('src')

  it('mostra il codice di chi è alla festa, mai quello di chi è da casa', async () => {
    apri()
    await screen.findByText('CASA2345')
    expect(screen.getByRole('img', { name: /QR/ }).getAttribute('aria-label')).toContain('#/entra/FESTA234')
    // Il codice del QR non si scrive: chi lo digitasse da casa risulterebbe alla festa.
    expect(testo()).not.toContain('FESTA234')
  })

  it('senza foto non lascia un buco e non chiede nulla di impossibile', async () => {
    apri()
    await screen.findByText('CASA2345')
    expect(document.querySelector('.foto-in-scena')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('le foto scorrono una alla volta; una nuova passa davanti e una eliminata sparisce subito', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({ foto: { [ED]: foto('a', 'b') }, file: file('a', 'b', 'nuova') })
    await waitFor(() => expect(inVista()).toBe('https://foto/a'))
    api.stato.foto[ED] = foto('nuova', 'a', 'b')
    await act(async () => api.avvisa())
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(inVista()).toBe('https://foto/nuova')
    api.stato.foto[ED] = foto('a', 'b')
    await act(async () => api.avvisa())
    expect(document.body.innerHTML).not.toContain('https://foto/nuova')
    expect(inVista()).toBe('https://foto/b')
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(inVista()).toBe('https://foto/a')
  })

  it('a ogni passaggio richiede il collegamento, così uno scaduto si rinnova', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({ foto: { [ED]: foto('a', 'b') }, file: file('a', 'b') })
    await waitFor(() => expect(inVista()).toBe('https://foto/a'))
    api.stato.file = { 'a.jpg': 'https://foto/a-rinnovata', 'b.jpg': 'https://foto/b-rinnovata' }
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(inVista()).toBe('https://foto/b-rinnovata')
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(inVista()).toBe('https://foto/a-rinnovata')
  })

  it('una foto che non si apre non ferma le altre', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    apri({ foto: { [ED]: foto('rotta', 'persa', 'b') }, file: file('rotta', 'b') })
    await screen.findByText('CASA2345')
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(inVista()).toBe('https://foto/b')
  })

  it('a serata non ancora in corso non mostra un codice che non farebbe entrare', async () => {
    apri({}, { stato: 'preparazione' })
    await screen.findByRole('heading', { name: 'Eurovision Party' })
    expect(testo()).not.toContain('CASA2345')
  })

  it('aspetta la prima edizione e poi la apre da sola', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({ edizioni: [] })
    await screen.findByRole('heading', { name: 'Eurovision Party' })
    api.stato.edizioni.push(edizioneFinta())
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    await screen.findByText('CASA2345')
  })
})

describe('conto alla rovescia', () => {
  const alle = (adesso: string) => vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(adesso) })
  /** Uno alla volta: dentro un solo act la pagina si ridisegnerebbe soltanto alla fine. */
  const passano = async (secondi: number) => {
    for (let i = 0; i < secondi; i++) await act(() => vi.advanceTimersByTimeAsync(1000))
  }
  const conto = () => screen.queryByRole('timer')
  const conConto = () => document.querySelector('.vigilia')!.classList.contains('con-conto')
  const anima = vi.fn()
  beforeEach(() => {
    anima.mockClear()
    Object.defineProperty(Element.prototype, 'animate', { value: anima, configurable: true })
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
  })

  it.each<[string, Partial<StatoFinto>]>([
    ['senza edizioni', { edizioni: [] }],
    ["con l'edizione in preparazione", { edizioni: [edizioneFinta({ stato: 'preparazione' })] }],
    ['con la prova di un altro anno', { edizioni: [edizioneFinta({ anno: 2026, prova: true, stato: 'preparazione' })] }],
  ])('%s conta verso la prossima finale, e allo zero torna la frase di sempre', async (_caso, stato) => {
    alle('2027-05-15T20:59:50+02:00')
    apri(stato)
    expect((await screen.findByRole('timer')).textContent).toMatch(
      /^0 giorni0 ore0 minuti\d+ secondiFinale Eurovision 2027 · sabato 15 maggio, ore 21:00$/,
    )
    screen.getByRole('heading', { name: 'Eurovision Party' })
    expect(testo()).not.toContain('Fra poco si comincia.')
    await passano(10)
    expect(conto()).toBeNull()
    screen.getByText('Fra poco si comincia.')
  })

  it('senza una finale conosciuta c’è la frase di sempre', async () => {
    alle('2999-01-01T12:00:00+01:00')
    apri({ edizioni: [] })
    await screen.findByText('Fra poco si comincia.')
    expect(conto()).toBeNull()
  })

  it('a edizione conclusa non conta', async () => {
    alle('2027-05-01T12:00:00+02:00')
    apri({}, { stato: 'conclusa' })
    await screen.findByText('Fra poco si comincia.')
    expect(conto()).toBeNull()
  })

  it('a serata in corso resta, con e senza ospiti, e allo zero lascia il posto agli altri riquadri', async () => {
    alle('2027-05-15T20:59:30+02:00')
    const { api } = apri({ partecipazioni: [] })
    await screen.findByText('CASA2345')
    const primo = conto()
    expect(primo).not.toBeNull()
    expect(conConto()).toBe(true)
    api.stato.partecipazioni.push(parte('pina'))
    await act(async () => api.avvisa())
    screen.getByText('Ciao, Pina!')
    expect(conto()).toBe(primo)
    anima.mockClear()
    await passano(30)
    expect(conto()).toBeNull()
    expect(conConto()).toBe(false)
    expect(anima.mock.contexts).toContain(screen.getByRole('img', { name: /QR/ }))
    screen.getByText('CASA2345')
    expect(testo()).not.toContain('Fra poco si comincia.')
  })

  it('allo zero non riparte subito verso la finale dell’anno dopo', async () => {
    FINALI.push({ anno: 2028, inizio: '2028-05-13T21:00:00+02:00' })
    try {
      alle('2027-05-15T20:59:58+02:00')
      apri()
      await screen.findByRole('timer')
      await passano(3)
      expect(conto()).toBeNull()
    } finally {
      FINALI.pop()
    }
  })

  it('se lo show parte prima, il conto lascia il posto allo show', async () => {
    alle('2027-05-15T20:30:00+02:00')
    const { api } = apri()
    await screen.findByRole('timer')
    await passo(api, 'avvia_top5')
    await screen.findByRole('heading', { name: 'Chi apre la classifica?' })
    expect(conto()).toBeNull()
  })

  it('ogni secondo cambia solo il conto: niente letture e niente altri riquadri ridisegnati', async () => {
    alle('2027-05-01T12:00:00+02:00')
    const { api } = apri()
    await screen.findByRole('timer')
    const letture = vi.spyOn(api, 'mieEdizioni')
    // Vigilia misura i riquadri ogni volta che si ridisegna.
    const misure = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    const prima = conto()!.textContent
    await passano(3)
    expect(conto()!.textContent).not.toBe(prima)
    expect(letture).not.toHaveBeenCalled()
    expect(misure).not.toHaveBeenCalled()
  })
})

describe('chi è arrivato', () => {
  const arrivati = () => within(screen.getByRole('list', { name: 'Chi partecipa' })).getAllByRole('listitem').map((r) => r.textContent)
  const entra = (api: Finta, id: string, nome: string, presente = true) => {
    api.stato.persone.push(persona(id, nome))
    api.stato.partecipazioni.push(parte(id, { presente }))
  }

  it('aprendo la TV ci sono già tutti, senza saluti; chi entra compare da solo ed è salutato', async () => {
    const { api, monta, unmount } = apri()
    await screen.findByText('CASA2345')
    expect(arrivati()).toEqual(['Ginoda casa', 'Lia', 'Pina'])
    entra(api, 'ada', 'Ada')
    entra(api, 'ugo', 'Ugo', false)
    await act(async () => api.avvisa())
    expect(arrivati()).toEqual(['Ginoda casa', 'Lia', 'Pina', 'Ciao, Ada!', 'Ciao, Ugo!da casa'])
    unmount()
    monta()
    await screen.findByText('CASA2345')
    expect(testo()).not.toContain('Ciao')
  })

  it.each([['con animazione', false], ['con movimento ridotto', true]])(
    'dal primo ospite la grafica cambia, senza ospiti torna quella di prima, e il QR resta sempre in scena (%s)',
    async (_caso, ridotto) => {
      const anima = vi.fn()
      Object.defineProperty(Element.prototype, 'animate', { value: anima, configurable: true })
      vi.stubGlobal('matchMedia', () => ({ matches: ridotto }))
      const { api } = apri({ partecipazioni: [] })
      await screen.findByText('CASA2345')
      const conOspiti = () => document.querySelector('.vigilia')!.classList.contains('con-ospiti')
      const qr = screen.getByRole('img', { name: /QR/ })
      expect(conOspiti()).toBe(false)
      expect(screen.queryByRole('list')).toBeNull()
      expect(anima).not.toHaveBeenCalled()

      entra(api, 'ada', 'Ada')
      await act(async () => api.avvisa())
      expect(conOspiti()).toBe(true)
      expect(arrivati()).toEqual(['Ciao, Ada!'])
      expect(screen.getByRole('img', { name: /QR/ })).toBe(qr)
      screen.getByText('CASA2345')
      expect(anima.mock.contexts.includes(qr)).toBe(!ridotto)

      anima.mockClear()
      await act(async () => void (await api.rimuoviPartecipante(ED, 'ada')))
      expect(conOspiti()).toBe(false)
      expect(screen.queryByRole('list')).toBeNull()
      expect(screen.getByRole('img', { name: /QR/ })).toBe(qr)
      expect(anima.mock.contexts.includes(qr)).toBe(!ridotto)
    },
  )

  it('un’altra edizione riparte da capo: nessuno è salutato', async () => {
    const { api } = apri()
    await screen.findByText('CASA2345')
    api.stato.persone.push(persona('ada', 'Ada'))
    api.stato.partecipazioni = [{ ...parte('ada'), edizione: 'altra' }]
    api.stato.edizioni[0]!.stato = 'conclusa'
    api.stato.edizioni.push(edizioneFinta({ id: 'altra', anno: 2028 }))
    api.stato.codici.push({ edizione: 'altra', codice: 'ALTRA234', codice_casa: 'ALTRA567' })
    await act(async () => api.avvisa())
    await screen.findByText('ALTRA567')
    expect(arrivati()).toEqual(['Ada'])
  })

  it('foto profilo e nickname cambiati, che la diretta non segnala, arrivano entro 5 secondi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { ospite } = apri({ io: 'lia', file: { 'lia.jpg': 'https://foto/lia' } })
    await screen.findByText('CASA2345')
    const foto = () => document.querySelector('.volto img')?.getAttribute('src')
    await act(async () => {
      await ospite.impostaFotoProfilo('lia.jpg')
      await ospite.impostaNickname('Lilli')
    })
    expect(foto()).toBeUndefined()
    expect(arrivati()).toContain('Lia')
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(foto()).toBe('https://foto/lia')
    expect(arrivati()).toContain('Lilli')
  })

  it('del voto mostra e riceve solo se è completato', async () => {
    const { api } = apri({ partecipazioni: [parte('pina', { top5_chiuso: true })] }, { top5_aperta: true })
    await screen.findByText('CASA2345')
    expect(arrivati()).toEqual(['Pinavoto completato'])
    const edizione = (await api.mieEdizioni())[0]!
    const dati = await leggiVigilia(api, edizione, await api.showVista(ED))
    expect(dati!.ospiti).toEqual([{ persona: 'pina', nome: 'Pina', foto: null, presente: true, votato: true, piatti: null }])
  })

  it('se la lettura non riesce resta l’ultima schermata buona, poi si aggiorna', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri()
    await screen.findByText('CASA2345')
    const spia = vi.spyOn(api, 'statoSerata').mockRejectedValue(new ErroreApi('rete'))
    entra(api, 'ada', 'Ada')
    await act(async () => api.avvisa())
    expect(spia).toHaveBeenCalled()
    screen.getByText('CASA2345')
    expect(arrivati()).toEqual(['Ginoda casa', 'Lia', 'Pina'])
    spia.mockRestore()
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(arrivati()).toEqual(['Ginoda casa', 'Lia', 'Pina', 'Ciao, Ada!'])
  })
})

describe('top 7', () => {
  it('segue lo show passo per passo, e chi manca resta in fondo senza numeri', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri()
    await screen.findByText('CASA2345')
    await passo(api, 'avvia_top5')
    await screen.findByRole('heading', { name: 'Chi apre la classifica?' })
    expect(testo()).not.toMatch(/Pina|Gino|Lia/)

    await passo(api, 'scegli', 'gino')
    await screen.findByRole('heading', { name: /Gino/ })
    const pronostici = within(screen.getByRole('list', { name: 'I suoi pronostici' })).getAllByRole('listitem')
    expect(pronostici.map((p) => p.textContent)).toEqual(['1Malta', '2Belgio', '3Islanda', '4Albania', '5Cipro', '6Norvegia', '7Svezia'])
    expect(document.querySelector('.concorrente.scopre')).not.toBeNull()
    expect(testo()).not.toMatch(/punti\b(?! vanno)/)
    expect(righe()).toEqual(['Ginoda casa', 'Lia', 'Pina'])
    expect(classifica().querySelector('.in-scena')!.textContent).toBe('Ginoda casa')

    await passo(api, 'mostra')
    await screen.findByText('12 punti')
    screen.getByText('Apre la classifica.')
    // Finché i punti si contano la classifica non li anticipa.
    expect(righe()).toEqual(['Ginoda casa', 'Lia', 'Pina'])
    await siMuove()
    expect(righe()).toEqual(['1Ginoda casa12 punti', 'Lia', 'Pina'])
    expect(classifica().querySelector('.evidenza')!.textContent).toContain('Gino')
    expect(pronostici[0]!.textContent).toBe('1Malta+12')
    // Le nazioni si scoprono solo la prima volta: non più tornando indietro dai punti.
    expect(document.querySelector('.scopre')).toBeNull()
    await passo(api, 'indietro')
    await waitFor(() => expect(screen.queryByText('12 punti')).toBeNull())
    expect(document.querySelector('.scopre')).toBeNull()
    expect(inAttesa()).toEqual(['Gino', 'Lia', 'Pina'])
    await passo(api, 'mostra')
    await screen.findByText('12 punti')
    expect(pronostici[1]!.textContent).toBe('2Belgio0')

    await svela(api, 'lia')
    await screen.findByText('A pari merito con Gino, al 1° posto.')
    await siMuove()
    expect(righe()).toEqual(['1Ginoda casa12 punti', '1Lia12 punti', 'Pina'])
  })

  it('chi supera gli altri sale solo quando i punti sono contati, e nella pagina le righe non cambiano ordine', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri()
    await screen.findByText('CASA2345')
    await passo(api, 'avvia_top5')
    await svela(api, 'gino')
    await siMuove()
    const nodi = [...classifica().children]
    await svela(api, 'pina')
    expect(righe()).toEqual(['1Ginoda casa12 punti', 'Lia', 'Pina'])
    await siMuove()
    expect(righe()).toEqual(['1Pina52 punti', '2Ginoda casa12 punti', 'Lia'])
    expect([...classifica().children]).toEqual(nodi)
  })

  it('dallo show al podio resta di fianco il QR, senza foto; sul podio no', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri({
      file: { 'a.jpg': 'https://foto/a' },
      foto: { [ED]: [{ id: 'a', autore: 'pina', percorso: 'a.jpg', miniatura: 'a_m.jpg', creata: '' }] },
    })
    await screen.findByText('CASA2345')
    await waitFor(() => expect(document.querySelector('.foto-in-scena')).not.toBeNull())
    await passo(api, 'avvia_top5')
    const accanto = await screen.findByRole('complementary', { name: 'Manda le tue foto' })
    await within(accanto).findByRole('img', { name: /Codice QR/ })
    for (const chi of ['gino', 'lia', 'pina']) await svela(api, chi)
    expect(accanto.isConnected).toBe(true)
    expect(document.querySelector('.foto-in-scena')).toBeNull()
    await finisceIlPodio()
    expect(screen.queryByRole('complementary', { name: 'Manda le tue foto' })).toBeNull()
  })

  it('chi è da casa ha un altro anello ovunque, l’etichetta quando è in scena e la casetta in classifica', async () => {
    const classificati = [riga('Gino', 1, 12, { presente: false }), riga('Lia', 2, 0)]
    const { posto: _posto, punti: _punti, ...gino } = classificati[0]!
    const corrente = { ...gino, totale: 12, pronostici: [] }
    conVista(vistaTop5(classificati, { top5: { corrente, classifica: classificati, restanti: [] } }))
    await screen.findByRole('list', { name: 'Classifica' })
    const anelli = (dove: Element) => [...dove.querySelectorAll('.anello')].map((a) => a.className)
    expect(anelli(classifica())).toEqual(['anello casa', 'anello'])
    expect(righe()).toEqual(['1Ginoda casa12 punti', '2Lia0 punti'])
    expect(classifica().querySelector('.da-casa .solo-voce')).not.toBeNull()

    const inGara = screen.getByRole('region', { name: 'Concorrente in gara' })
    screen.getByRole('heading', { name: 'Gino' })
    expect(anelli(inGara)).toEqual(['anello casa'])
    expect(inGara.querySelector('.anello .da-casa.scritta')!.textContent).toBe('da casa')
    expect(within(inGara).getAllByText('da casa')).toHaveLength(1)
  })

  it('sul podio chi è da casa ha il suo anello e la scritta', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri()
    await screen.findByText('CASA2345')
    await passo(api, 'avvia_top5')
    for (const chi of ['gino', 'lia', 'pina']) await svela(api, chi)
    await finisceIlPodio()
    expect([...document.querySelectorAll('.gradino li')].map((p) => p.textContent)).toEqual(['Ginoda casa', 'Lia', 'Pina'])
    expect([...document.querySelectorAll('.gradino .anello')].map((a) => a.className)).toEqual(['anello casa', 'anello', 'anello'])
  })

  it('rimontata a metà riparte dallo stesso punto', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api, monta, unmount } = apri()
    await screen.findByText('CASA2345')
    await passo(api, 'avvia_top5')
    await svela(api, 'gino')
    await svela(api, 'pina')
    await screen.findByText('52 punti')
    await siMuove()
    // Con l'ultimo da svelare il podio arriva da solo: qui ne manca ancora uno.
    const prima = document.querySelector('.tv')!.textContent
    unmount()
    monta()
    await screen.findByText('52 punti')
    expect(document.querySelector('.tv')!.textContent).toBe(prima)
  })

  it('fino a 16 righe una colonna, da 17 due', async () => {
    const tante = (n: number) => vistaTop5(Array.from({ length: n }, (_, i) => riga(`p${i}`, i + 1, 40 - i)))
    conVista(tante(16))
    await screen.findByRole('list', { name: 'Classifica' })
    expect(classifica().className).not.toContain('doppia')
    cleanup()
    conVista(tante(17))
    await screen.findByRole('list', { name: 'Classifica' })
    expect(classifica().className).toContain('doppia')
    expect(righe()).toHaveLength(17)
  })
})

describe('podio', () => {
  const finita = (...r: InClassifica[]) => vistaTop5(r, { top5Finito: true })
  // Senza la classifica generale, che a gioco finito ne prende subito il posto.
  const conPodio = (vista: VistaShow) => {
    const aperta = conVista(vista)
    aperta.api.classificaGenerale = () => new Promise(() => {})
    return aperta
  }
  const gradini = () => [...document.querySelectorAll('.gradino')].map((g) => [
    g.querySelector('.numero')!.textContent, [...g.querySelectorAll('.nome')].map((n) => n.textContent),
  ])

  it("dopo l'ultimo concorrente mostra prima i suoi punti, poi il podio da solo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = apri()
    await screen.findByText('CASA2345')
    await passo(api, 'avvia_top5')
    await svela(api, 'gino')
    await svela(api, 'lia')
    await svela(api, 'pina')
    await screen.findByText('52 punti')
    expect(screen.queryByText('Vince Pina!')).toBeNull()
    await finisceIlPodio()
    screen.getByRole('heading', { name: 'Vince Pina!' })
    expect(gradini()).toEqual([['2', ['Gino', 'Lia']], ['1', ['Pina']]])
    // «Indietro» riporta a prima dei punti.
    await passo(api, 'indietro')
    await screen.findByRole('list', { name: 'I suoi pronostici' })
    expect(document.querySelector('.gradino')).toBeNull()
  })

  it('aperta a gioco finito lo mostra subito, e resta anche a serata salvata', async () => {
    const { api } = conPodio(finita(riga('Ada', 1, 52), riga('Gino', 2, 30), riga('Lia', 3, 12), riga('Ugo', 4, 0)))
    await screen.findByRole('heading', { name: 'Vince Ada!' })
    expect(gradini()).toEqual([['2', ['Gino']], ['1', ['Ada']], ['3', ['Lia']]])
    expect(righe()).toEqual(['4Ugo0 punti'])
    api.stato.edizioni[0]!.stato = 'conclusa'
    await act(async () => api.avvisa())
    screen.getByRole('heading', { name: 'Vince Ada!' })
  })

  it.each([
    ['uno solo', [riga('Ada', 1, 0)], 'Vince Ada!', [['1', ['Ada']]]],
    ['due primi', [riga('Ada', 1, 9), riga('Gino', 1, 9), riga('Lia', 3, 0)], 'Vincono a pari merito Ada e Gino!', [['1', ['Ada', 'Gino']], ['3', ['Lia']]]],
    ['tutti pari', [riga('Ada', 1, 0), riga('Gino', 1, 0), riga('Lia', 1, 0), riga('Ugo', 1, 0)], 'Vincono in 4 a pari merito!', [['1', ['Ada', 'Gino', 'Lia', 'Ugo']]]],
    ['terzi a pari', [riga('Ada', 1, 9), riga('Gino', 2, 8), riga('Lia', 3, 0), riga('Ugo', 3, 0)], 'Vince Ada!', [['2', ['Gino']], ['1', ['Ada']], ['3', ['Lia', 'Ugo']]]],
  ])('%s', async (_caso, classifica, titolo, attesi) => {
    conPodio(finita(...classifica))
    await screen.findByRole('heading', { name: titolo })
    expect(gradini()).toEqual(attesi)
    // Chi è sul podio non si ripete in classifica.
    expect(screen.queryByRole('list', { name: 'Classifica' })).toBeNull()
  })
})

it.each<[string, VistaShow]>([
  ['piatti', { versione: 1, fase: 'piatti', azioni: [], top5Finito: true, piattiFinito: false }],
  ['top 7 senza nessuno', vistaTop5([], { top5Finito: true })],
])('in una fase che non sa disegnare (%s) mostra comunque qualcosa', async (_caso, vista) => {
  conVista(vista)
  await screen.findByText('Lo show continua fra poco.')
})

describe('schermo', () => {
  it('«Schermo intero» è l’unico pulsante e dopo l’uso sparisce', async () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
    const intero = vi.fn(async () => {})
    Object.defineProperty(document.documentElement, 'requestFullscreen', { value: intero, configurable: true })
    apri()
    await screen.findByText('CASA2345')
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Schermo intero'])
    fireEvent.click(screen.getByRole('button'))
    await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
    expect(intero).toHaveBeenCalledOnce()
  })

  it('a mouse fermo il pulsante si fa da parte, e torna muovendolo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
    apri()
    await screen.findByText('CASA2345')
    const fermo = () => document.querySelector('.tv')!.classList.contains('ferma')
    expect(fermo()).toBe(false)
    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(fermo()).toBe(true)
    fireEvent.pointerMove(window)
    expect(fermo()).toBe(false)
  })

  it('dove non si può andare a schermo intero non ha pulsanti', async () => {
    apri()
    await screen.findByText('CASA2345')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('tiene acceso lo schermo, lo richiede quando la pagina torna in vista e lo lascia uscendo', async () => {
    const rilascia = vi.fn(async () => {})
    const blocco = { released: false, release: rilascia }
    const chiedi = vi.fn(async () => blocco)
    Object.defineProperty(navigator, 'wakeLock', { value: { request: chiedi }, configurable: true })
    const { unmount } = apri()
    await screen.findByText('CASA2345')
    expect(chiedi).toHaveBeenCalledOnce()
    blocco.released = true
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    expect(chiedi).toHaveBeenCalledTimes(2)
    unmount()
    expect(rilascia).toHaveBeenCalled()
  })
})

describe('rete', () => {
  it('se cade tiene l’ultima schermata con un avviso, e torna da sola', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = conVista(vistaTop5([riga('Gino', 1, 12)]))
    await screen.findByRole('list', { name: 'Classifica' })
    const spia = vi.spyOn(api, 'showVista').mockRejectedValue(new ErroreApi('rete'))
    await act(async () => api.avvisa())
    screen.getByText('Collegamento interrotto: riprovo fra poco.')
    expect(righe()).toEqual(['1Gino12 punti'])
    spia.mockRestore()
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(screen.queryByText(/Collegamento interrotto/)).toBeNull()
  })

  it('con la rete lenta le letture non si accumulano', async () => {
    const { api } = conVista(vistaTop5([riga('Gino', 1, 12)]))
    await screen.findByRole('list', { name: 'Classifica' })
    const spia = vi.spyOn(api, 'showVista').mockImplementation(() => new Promise(() => {}))
    await act(async () => {
      for (let i = 0; i < 20; i++) api.avvisa()
    })
    expect(spia).toHaveBeenCalledOnce()
  })
})

describe('la classifica generale dopo il podio', () => {
  const generale = (persona: string, punteggio: number, posto: number): RigaGenerale =>
    ({ persona, nome: persona, punteggio, variazione: 0, posto, anni: [] })
  const passati = [generale('gino', 80, 1), generale('zoe', 60, 2), generale('pina', 40, 3)]
  const elenco = () => screen.queryByRole('region', { name: 'Classifica generale' })
  /** Le righe come si vedono: il posto è dato dal CSS. */
  const inOrdine = () => within(elenco()!).getAllByRole('listitem')
    .sort((a, b) => Number(a.style.getPropertyValue('--n')) - Number(b.style.getPropertyValue('--n')))
    .map((r) => `${r.querySelector('.posizione')!.textContent} ${r.querySelector('.nome')!.textContent}`)
  const punti = (nome: string) => within(elenco()!).getByText(new RegExp(nome)).closest('li')!.querySelector('.punteggi')!.textContent
  async function allaFine(stato: Partial<StatoFinto>, edizione: Partial<Edizione> = {}) {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const aperta = apri(stato, edizione)
    await screen.findByText('CASA2345')
    await passo(aperta.api, 'avvia_top5')
    for (const chi of ['gino', 'lia', 'pina']) await svela(aperta.api, chi)
    await finisceIlPodio()
    return aperta
  }
  const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))

  it('prima com’era, poi ognuno va al suo posto nuovo; chi non è in gara resta fermo', async () => {
    await allaFine({ generale: passati })
    expect(elenco()).toBeNull()
    await passano(14)
    expect(inOrdine()).toEqual(['1 Gino', '2 zoe', '3 Lia', '4 Pina'])
    await passano(8)
    // Pina vince: 40 → 64. Gino e Lia ultimi a pari merito, voto 25: 80 → 58, 50 → 40.
    expect(inOrdine()).toEqual(['1 Pina', '2 zoe', '3 Gino', '4 Lia'])
    expect(punti('Pina')).toBe('prima 4064▲ +24, in crescita di 24')
    expect(punti('Gino')).toBe('prima 8058▼ −22, in calo di 22')
    // Alla prima volta si parte da 50.
    expect(punti('Lia')).toBe('prima 5040▼ −10, in calo di 10')
    expect(punti('zoe')).toBe('60')
    expect([...elenco()!.querySelectorAll('.delta.su')]).toHaveLength(1)
    expect([...elenco()!.querySelectorAll('.delta.giu')]).toHaveLength(2)
    // In TV resta da sola: il podio non c'è più.
    expect(document.querySelector('.podio')).toBeNull()
    expect(testo()).not.toContain('questi punteggi non si salvano')
  })

  it('il primo anno tutti partono da 50, e in una prova si dice che non restano', async () => {
    await allaFine({ generale: [] }, { prova: true })
    await passano(14)
    expect(inOrdine()).toEqual(['– Gino', '– Lia', '– Pina'])
    await passano(8)
    expect(inOrdine()).toEqual(['1 Pina', '2 Gino', '2 Lia'])
    expect(punti('Pina')).toBe('prima 5070▲ +20, in crescita di 20')
    screen.getByText('È una prova: questi punteggi non si salvano.')
  })

  it('aperta a show finito è già in ordine; se la lettura non riesce resta il podio e si riprova', async () => {
    const { api, monta, unmount } = await allaFine({ generale: passati })
    unmount()
    const vera = api.classificaGenerale
    api.classificaGenerale = () => Promise.reject(new ErroreApi('rete'))
    monta()
    await screen.findByRole('region', { name: 'Podio' })
    await passano(1)
    expect(elenco()).toBeNull()
    api.classificaGenerale = vera
    await passano(4)
    expect(inOrdine()[0]).toBe('1 Pina')
  })
})
