import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import type { RigaGenerale, Risultato } from '../api/tipi'
import { ErroreApi } from '../lib/errori'

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/classifica')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null as string | null, pin: '1234' }
const mia = { edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }
const riga = (nome: string, punteggio: number, variazione: number, posto: number, anni: RigaGenerale['anni'] = []): RigaGenerale =>
  ({ persona: nome.toLowerCase(), nome, cognome: 'Finta', nickname: null, punteggio, variazione, posto, anni })
const GENERALE = [
  // Con Lia ho in comune il 2026: i suoi anni arrivano, ma non si mostrano.
  riga('Lia', 82, 12, 1, [{ anno: 2026, posto_top5: 1, punteggio: 82 }]),
  riga('Pina', 64, -6, 2, [{ anno: 2025, posto_top5: 1, punteggio: 70 }, { anno: 2026, posto_top5: 4, punteggio: 64 }]),
  riga('Ugo', 64, 0, 2),
  riga('Ada', 30, -20, 4),
]

async function apri(stato: Partial<StatoFinto> = {}) {
  const api = apiFinta({ io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...mia }], generale: GENERALE, ...stato })
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'Classifica complessiva' })
  return { api, ...pagina }
}
const elenco = () => screen.getByRole('list', { name: 'Classifica complessiva' })
const righe = () => [...elenco().children] as HTMLElement[]
const visibile = (elemento: HTMLElement) => {
  const copia = elemento.cloneNode(true) as HTMLElement
  copia.querySelectorAll('.solo-voce').forEach((e) => e.remove())
  return copia.textContent!.replace(/\s+/g, ' ').trim()
}

it('tutti, nell’ordine del database, con posto, simbolo, nome, punteggio e variazione', async () => {
  await apri()
  expect(righe().map(visibile)).toEqual(['1°Lia Finta82 ▲ 12', '2°Pina Fintatu64 ▼ 6', '2°Ugo Finta64', '4°Ada Finta30 ▼ 20'])
  expect(righe().every((r) => r.querySelector('svg.simbolo'))).toBe(true)
  expect(righe().map((r) => r.querySelector('.variazione')?.className)).toEqual(['variazione su', 'variazione giu', undefined, 'variazione giu'])
  expect(righe()[0]!.textContent).toContain('82, in crescita di 12')
})

it('il nickname è fra parentesi, solo a chi ce l’ha', async () => {
  await apri({ generale: [{ ...GENERALE[0]!, nickname: 'Lilli' }, GENERALE[2]!] })
  expect(righe().map(visibile)).toEqual(['1°Lia Finta (Lilli)82 ▲ 12', '2°Ugo Finta64'])
})

const conFoto: Risultato = {
  persona: 'lia', nome: 'Lia', cognome: 'Finta', nickname: null, foto: 'lia.jpg', presente: true, punti_top5: 43, posto_top5: 1,
  punti_gioco2: null, nome_gioco2: null, totale: null, posto: null,
}
const conSerate = (...anni: number[]): Partial<StatoFinto> => ({
  edizioni: [edizioneFinta(), ...anni.map((anno) => edizioneFinta({ id: `ed-${anno}`, anno, stato: 'conclusa' }))],
  partecipazioni: [{ ...mia }, ...anni.map((anno) => ({ ...mia, edizione: `ed-${anno}` }))],
  risultati: { 'ed-2026': [conFoto] }, file: { 'lia.jpg': 'https://foto/lia.jpg', 'pina.jpg': 'https://foto/pina.jpg' },
})
const ritratti = () => [...elenco().querySelectorAll('img')].map((i) => i.getAttribute('src'))

it('la foto c’è per chi ha fatto una serata con me', async () => {
  await apri({ persone: [{ ...PINA, foto: 'pina.jpg' }], ...conSerate(2026) })
  await waitFor(() => expect(ritratti()).toEqual(['https://foto/lia.jpg', 'https://foto/pina.jpg']))
})

it('se le foto di un anno non arrivano la classifica c’è lo stesso; le già lette non si richiedono a ogni avviso', async () => {
  const api = apiFinta({ io: 'pina', persone: [{ ...PINA }], generale: GENERALE, ...conSerate(2025, 2026) })
  const vera = api.risultati
  let rotto = true
  const legge = vi.spyOn(api, 'risultati').mockImplementation(async (ed) => {
    if (rotto && ed === 'ed-2026') throw new ErroreApi('rete')
    return vera(ed)
  })
  render(<App api={api} />)
  await screen.findByRole('list', { name: 'Classifica complessiva' })
  expect(righe()).toHaveLength(4)
  expect(ritratti()).toEqual([])
  expect(screen.queryByRole('alert')).toBeNull()
  rotto = false
  legge.mockClear()
  await act(async () => api.avvisa())
  await waitFor(() => expect(ritratti()).toEqual(['https://foto/lia.jpg']))
  await act(async () => api.avvisa())
  expect(legge.mock.calls).toEqual([['ed-2026']])
})

it('la mia riga è in evidenza e si apre sui miei anni; le altre no', async () => {
  const { api } = await apri()
  expect(righe().map((r) => r.classList.contains('mia'))).toEqual([false, true, false, false])
  const bottoni = within(elenco()).getAllByRole('button')
  expect(bottoni).toHaveLength(1)
  expect(bottoni[0]!.getAttribute('aria-expanded')).toBe('false')
  expect(elenco().textContent).not.toMatch(/2025|2026/)
  fireEvent.click(bottoni[0]!)
  const anni = () => within(screen.getByRole('list', { name: 'I tuoi anni' })).getAllByRole('listitem').map((a) => a.textContent)
  expect(anni()).toEqual(['2025: 1° posto, punteggio 70', '2026: 4° posto, punteggio 64'])
  await act(async () => api.avvisa())
  expect(anni()).toHaveLength(2)
  fireEvent.click(bottoni[0]!)
  expect(screen.queryByRole('list', { name: 'I tuoi anni' })).toBeNull()
})

it('prima della prima serata niente elenco, ma la regola si legge', async () => {
  await apri({ generale: [] })
  screen.getByText('Si parte tutti da 50: la classifica arriva dopo la prima serata.')
  expect(screen.queryByRole('list', { name: 'Classifica complessiva' })).toBeNull()
  screen.getByRole('heading', { name: 'Come si calcola' })
})

it('chi non è ancora in classifica sa perché', async () => {
  await apri({ generale: GENERALE.filter((r) => r.persona !== 'pina') })
  screen.getByText('Tu non ci sei ancora: si entra con la prima serata in cui il voto della top 5 è completo.')
})

it('spiega il calcolo, con gli esempi', async () => {
  await apri()
  const regola = screen.getByRole('region', { name: 'Come si calcola' }).textContent!
  for (const pezzo of [
    'Si parte da 50', 'solo la sfida Eurovision, non il gioco dell’anno', 'anche per chi è da casa',
    'da 0 (ultimo posto) a 100 (primo posto)', '40%', 'Chi salta un anno resta fermo',
    'Da 50: vincendo si va a 70, arrivando all’ultimo posto a 30.', 'Da 70: vincendo ancora si va a 82, arrivando all’ultimo posto a 42.',
  ]) expect(regola).toContain(pezzo)
})

it('durante lo show non rilegge la classifica a ogni avviso', async () => {
  const { api } = await apri({ edizioni: [edizioneFinta({ in_rivelazione: 'top5' })] })
  const legge = vi.spyOn(api, 'classificaGenerale')
  await act(async () => api.avvisa())
  expect(legge).not.toHaveBeenCalled()
  api.stato.edizioni[0]!.in_rivelazione = null
  api.stato.generale = [riga('Pina', 70, 20, 1)]
  await act(async () => api.avvisa())
  await waitFor(() => expect(righe()).toHaveLength(1))
})
