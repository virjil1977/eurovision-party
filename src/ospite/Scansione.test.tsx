import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFinta } from '../api/finta'
import { indirizzoInvito } from '../lib/indirizzi'
import { caricaLettore } from '../lib/leggiQR'
import { Ingresso } from './Ingresso'

// Il lettore vero ha bisogno di un browser: qui si decide che cosa vede la fotocamera.
vi.mock('../lib/leggiQR', async (vero) => ({ ...(await vero<object>()), caricaLettore: vi.fn() }))

let inquadrato: string | null
let tracce: { stop: ReturnType<typeof vi.fn>; accesa: boolean; onended: (() => void) | null }[]
let visibile: DocumentVisibilityState
const chiediFotocamera = vi.fn()

function flusso() {
  const traccia = { accesa: true, onended: null as (() => void) | null, stop: vi.fn(() => void (traccia.accesa = false)) }
  tracce.push(traccia)
  return { getTracks: () => [traccia], getVideoTracks: () => [traccia] }
}
const accese = () => tracce.filter((t) => t.accesa).length

beforeEach(() => {
  vi.useFakeTimers()
  inquadrato = null
  tracce = []
  visibile = 'visible'
  chiediFotocamera.mockReset().mockImplementation(async () => flusso())
  vi.mocked(caricaLettore).mockReset().mockResolvedValue(() => inquadrato)
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: chiediFotocamera }, configurable: true })
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { value: null, writable: true, configurable: true })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibile)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(HTMLMediaElement.prototype, 'srcObject')
  history.replaceState(null, '', '/')
})

const passa = (ms = 1000) => act(() => vi.advanceTimersByTimeAsync(ms))
const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement
const scrivi = (nome: string, valore: string) => fireEvent.change(campo(nome), { target: { value: valore } })
const bottone = () => screen.queryByRole('button', { name: 'Scansiona il QR' })
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
const video = () => document.querySelector('video')
const codice = () => campo('Codice della festa').value

function apri(altro: Partial<Parameters<typeof Ingresso>[0]> = {}) {
  const api = apiFinta()
  vi.spyOn(api, 'entra')
  const pagina = render(
    <StrictMode><Ingresso api={api} codice={null} persona={null} entrato={() => {}} rimanda={() => {}} {...altro} /></StrictMode>,
  )
  return { api, ...pagina }
}
async function inquadra(testo: string | null = null) {
  premi('Scansiona il QR')
  await passa()
  inquadrato = testo
  await passa()
}

describe('il pulsante', () => {
  it('sta accanto al codice quando va scritto a mano, e non manda il modulo', () => {
    apri()
    expect((bottone() as HTMLButtonElement).type).toBe('button')
  })

  it("non c'è se il codice è già nell'indirizzo", () => {
    apri({ codice: 'FESTA234' })
    expect(bottone()).toBeNull()
  })

  it("non c'è dove il browser non dà la fotocamera", () => {
    Reflect.deleteProperty(navigator, 'mediaDevices')
    apri()
    expect(bottone()).toBeNull()
    campo('Codice della festa')
  })

  it('la fotocamera e il lettore si chiedono solo dopo averlo premuto', async () => {
    apri()
    await passa()
    expect(chiediFotocamera).not.toHaveBeenCalled()
    expect(caricaLettore).not.toHaveBeenCalled()
    await inquadra()
    expect(chiediFotocamera.mock.calls[0]![0]).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' } } })
    expect(accese()).toBe(1)
    expect(video()!.muted).toBe(true)
    expect(video()!.hasAttribute('playsinline')).toBe(true)
    screen.getByText(/Le immagini restano sul telefono/)
  })
})

describe('un QR della festa', () => {
  it('riempie il codice, spegne la fotocamera e passa al primo campo vuoto, senza entrare', async () => {
    const { api } = apri()
    scrivi('Nome', 'Pina')
    await inquadra(indirizzoInvito('FESTA234'))
    expect(codice()).toBe('FESTA234')
    expect(campo('Nome').value).toBe('Pina')
    expect(document.activeElement).toBe(campo('Cognome'))
    expect(video()).toBeNull()
    expect(accese()).toBe(0)
    expect(api.entra).not.toHaveBeenCalled()
    expect(location.hash).toBe('')
    premi('Entra')
    await passa()
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['Scrivi il tuo cognome per entrare.'])
  })

  it('con tutti i campi pieni passa a «Entra»', async () => {
    apri()
    for (const nome of ['Nome', 'Cognome', 'Nickname (facoltativo)']) scrivi(nome, 'Pina')
    await inquadra('FESTA234')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Entra' }))
  })

  it("prende il posto di un codice sbagliato e ne toglie l'errore", async () => {
    apri()
    premi('Entra')
    screen.getByText('Scrivi il codice della festa.')
    scrivi('Codice della festa', 'SBAGLIATO')
    await inquadra('FESTA234')
    expect(codice()).toBe('FESTA234')
    expect(screen.queryByText('Scrivi il codice della festa.')).toBeNull()
  })
})

it('un QR di altro tipo lo dice e continua a inquadrare, poi il messaggio se ne va', async () => {
  apri()
  await inquadra('https://esempio.test/#/entra/FESTA234')
  screen.getByText('Questo non è il QR della festa.')
  expect(codice()).toBe('')
  expect(accese()).toBe(1)
  inquadrato = null
  await passa(4000)
  expect(screen.queryByText('Questo non è il QR della festa.')).toBeNull()
  inquadrato = indirizzoInvito('FESTA234')
  await passa()
  expect(codice()).toBe('FESTA234')
  expect(accese()).toBe(0)
})

describe('senza fotocamera', () => {
  it.each([
    ['negata', 'NotAllowedError', /permesso/],
    ['assente', 'NotFoundError', /Non trovo la fotocamera/],
    ['occupata', 'NotReadableError', /un'altra app/],
    ['per un altro motivo', 'TypeError', /non si apre/],
  ])('%s: lo spiega e si scrive il codice a mano', async (_caso, name, testo) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    chiediFotocamera.mockImplementation(async () => { throw Object.assign(new Error(), { name }) })
    apri()
    await inquadra()
    const avviso = screen.getByRole('alert').textContent
    expect(avviso).toMatch(testo)
    expect(avviso).toMatch(/codice a mano/)
    expect(video()).toBeNull()
    expect(document.activeElement).toBe(campo('Codice della festa'))
    scrivi('Codice della festa', 'FESTA234')
    expect(codice()).toBe('FESTA234')
    // Si può riprovare, e l'avviso di prima se ne va.
    chiediFotocamera.mockImplementation(async () => flusso())
    await inquadra()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(accese()).toBe(1)
  })

  it('se il lettore non si carica lo spiega e spegne la fotocamera, anche se arriva dopo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(caricaLettore).mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'))
    let arriva = (_: unknown) => {}
    chiediFotocamera.mockImplementation(() => new Promise((si) => (arriva = si)))
    apri()
    await inquadra()
    expect(screen.getByRole('alert').textContent).toMatch(/codice a mano/)
    await act(async () => arriva(flusso()))
    expect(tracce).toHaveLength(1)
    expect(accese()).toBe(0)
  })

  it('finché il lettore si scarica non dice di inquadrare, e se ci mette troppo lo spiega', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(caricaLettore).mockReturnValue(new Promise(() => {}))
    apri()
    await inquadra()
    expect(accese()).toBe(1)
    screen.getByText('Apro la fotocamera…')
    await passa(20_000)
    expect(screen.getByRole('alert').textContent).toMatch(/codice a mano/)
    expect(accese()).toBe(0)
  })

  it('il permesso si aspetta quanto serve, anche se il lettore è lento', async () => {
    let arriva = (_: unknown) => {}
    let pronto = (_: () => string | null) => {}
    vi.mocked(caricaLettore).mockReturnValue(new Promise((si) => (pronto = si)))
    chiediFotocamera.mockImplementation(() => new Promise((si) => (arriva = si)))
    apri()
    await inquadra()
    await passa(300_000)
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => arriva(flusso()))
    screen.getByText('Apro la fotocamera…')
    await act(async () => pronto(() => inquadrato))
    screen.getByText('Inquadra il QR sulla TV o sul foglio.')
    // Una volta pronto non scade più nulla.
    await passa(60_000)
    expect(accese()).toBe(1)
  })

  it('se il video non parte lo spiega, senza dare la colpa al permesso', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new DOMException('', 'NotAllowedError'))
    apri()
    await inquadra()
    expect(screen.getByRole('alert').textContent).toBe('La fotocamera non si apre. Scrivi il codice a mano.')
    expect(accese()).toBe(0)
  })

  it('l’avvio interrotto dal nostro spegnimento non è un guasto', async () => {
    const interrotti: (() => void)[] = []
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(
      () => new Promise((_, no) => interrotti.push(() => no(new DOMException('', 'AbortError')))),
    )
    apri()
    await inquadra()
    premi('Annulla')
    await act(async () => interrotti.forEach((interrompi) => interrompi()))
    expect(interrotti.length).toBeGreaterThan(0)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('se si interrompe mentre inquadra lo spiega', async () => {
    apri()
    await inquadra()
    act(() => tracce.at(-1)!.onended!())
    expect(screen.getByRole('alert').textContent).toMatch(/codice a mano/)
    expect(accese()).toBe(0)
  })
})

describe('la fotocamera si spegne', () => {
  it('con «Annulla», che torna al pulsante', async () => {
    apri()
    await inquadra()
    expect(accese()).toBe(1)
    premi('Annulla')
    expect(accese()).toBe(0)
    expect(document.activeElement).toBe(bottone())
    inquadrato = 'FESTA234'
    await passa()
    expect(codice()).toBe('')
  })

  it("con l'invio", async () => {
    apri()
    await inquadra()
    premi('Entra')
    expect(accese()).toBe(0)
    expect(video()).toBeNull()
  })

  it('cambiando pagina', async () => {
    apri()
    await inquadra()
    await act(async () => void window.dispatchEvent(new Event('hashchange')))
    expect(accese()).toBe(0)
  })

  it('smontando', async () => {
    const { unmount } = apri()
    await inquadra()
    unmount()
    expect(accese()).toBe(0)
  })

  it.each([
    ['annullando', () => premi('Annulla')],
    ['smontando', () => cleanup()],
    ['mettendo la scheda in secondo piano', () => {
      visibile = 'hidden'
      fireEvent(document, new Event('visibilitychange'))
    }],
  ])('%s mentre si aspetta ancora il permesso, appena arriva', async (_caso, lascia) => {
    const arrivano: ((f: unknown) => void)[] = []
    chiediFotocamera.mockImplementation(() => new Promise((si) => arrivano.push(si)))
    apri()
    premi('Scansiona il QR')
    await passa()
    lascia()
    await act(async () => arrivano.forEach((si) => si(flusso())))
    expect(tracce.length).toBeGreaterThan(0)
    expect(accese()).toBe(0)
  })

  it('con la scheda in secondo piano, e si riaccende quando torna in vista', async () => {
    apri()
    await inquadra()
    visibile = 'hidden'
    fireEvent(document, new Event('visibilitychange'))
    expect(accese()).toBe(0)
    visibile = 'visible'
    fireEvent(document, new Event('visibilitychange'))
    await passa()
    expect(accese()).toBe(1)
    inquadrato = 'FESTA234'
    await passa()
    expect(codice()).toBe('FESTA234')
    expect(accese()).toBe(0)
  })
})

it('mentre si entra non si apre la fotocamera', async () => {
  const { api } = apri()
  vi.mocked(api.entra).mockReturnValue(new Promise(() => {}))
  for (const nome of ['Codice della festa', 'Nome', 'Cognome']) scrivi(nome, 'Pina')
  premi('Entra')
  premi('Scansiona il QR')
  await passa()
  expect(chiediFotocamera).not.toHaveBeenCalled()
})
