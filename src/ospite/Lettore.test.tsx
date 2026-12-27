import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from '../App'
import { apiFinta } from '../api/finta'

const ED = 'ed-2027'
const CODICI = ['aB3_-x9ZkQ0', 'cD4_-y8ZkQ1', null]
const CANZONI = ['Malta', 'Islanda', 'Albania'].map((paese, i) => ({
  id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista ${i + 1}`, titolo: `Titolo ${i + 1}`, video: CODICI[i]!,
}))

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/canzoni')
})
afterEach(cleanup)

const apri = async () => {
  const api = apiFinta({
    io: 'pina', persone: [{ id: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null, pin: '1234' }],
    partecipazioni: [{ edizione: ED, persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }],
    canzoni: { [ED]: structuredClone(CANZONI) },
  })
  render(<App api={api} />)
  await screen.findByRole('button', { name: 'Aggiungi una nota su Malta' })
  return api
}
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
const lettori = () => [...document.querySelectorAll('iframe')]
const riga = (paese: string) => screen.getByRole('heading', { level: 2, name: paese }).closest('li')!
const paesi = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

it('il tocco apre il video sotto la canzone, un secondo lo toglie', async () => {
  await apri()
  // Prima del tocco niente deve partire verso YouTube, nemmeno un'immagine.
  expect(document.querySelectorAll('iframe, img, script, link[href*="youtu"]')).toHaveLength(0)
  premi('Ascolta Titolo 1')
  const [video] = lettori()
  expect(riga('Malta').contains(video!)).toBe(true)
  expect(video!.src).toBe('https://www.youtube-nocookie.com/embed/aB3_-x9ZkQ0?autoplay=1&playsinline=1')
  expect(video!.title).toBe('Artista 1, Titolo 1')
  expect(video!.getAttribute('allow')).toBe('autoplay; encrypted-media; fullscreen')
  expect(video!.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  const fuori = within(riga('Malta')).getByRole('link', { name: 'Apri su YouTube (nuova scheda)' }) as HTMLAnchorElement
  expect([fuori.href, fuori.target, fuori.rel]).toEqual(['https://www.youtube.com/watch?v=aB3_-x9ZkQ0', '_blank', 'noreferrer'])
  premi('Chiudi il video di Titolo 1')
  expect(lettori()).toEqual([])
  expect(screen.queryByRole('link', { name: /Apri su YouTube/ })).toBeNull()
})

it('ne resta aperto uno solo', async () => {
  await apri()
  premi('Ascolta Titolo 1')
  premi('Ascolta Titolo 2')
  expect(lettori().map((v) => v.title)).toEqual(['Artista 2, Titolo 2'])
  screen.getByRole('button', { name: 'Ascolta Titolo 1' })
})

it('senza video resta la ricerca su YouTube', async () => {
  await apri()
  within(riga('Albania')).getByRole('link', { name: 'Ascolta Titolo 3 su YouTube (nuova scheda)' })
  expect(screen.queryByRole('button', { name: 'Ascolta Titolo 3' })).toBeNull()
})

it('una rilettura o una nota salvata non fanno ripartire il video, nemmeno se cambia l’ordine', async () => {
  const api = await apri()
  premi('Ascolta Titolo 1')
  const [video] = lettori()
  // Togliere un iframe dalla pagina o spostarlo lo ricarica, anche se poi è lo stesso elemento.
  const mosse: Node[] = []
  const guarda = (cambi: MutationRecord[]) =>
    cambi.forEach((c) => [...c.addedNodes, ...c.removedNodes].forEach((n) => n.contains(video!) && mosse.push(n)))
  const osserva = new MutationObserver(guarda)
  osserva.observe(document.body, { childList: true, subtree: true })

  premi('Aggiungi una nota su Malta')
  fireEvent.change(screen.getByLabelText('La tua nota su Malta'), { target: { value: 'Bella' } })
  premi('Fatto')
  await screen.findByText('Salvata')
  const [malta, islanda, albania] = structuredClone(CANZONI)
  api.stato.canzoni[ED] = [
    { ...islanda!, ordine: 1 }, { ...albania!, ordine: 2, titolo: 'Corretto' }, { ...malta!, ordine: 3 },
    { ...malta!, id: 'c4', ordine: 4, paese: 'Cipro' },
  ]
  await act(async () => api.avvisa())
  await screen.findByText('Artista 3, Corretto')
  guarda(osserva.takeRecords())
  osserva.disconnect()
  expect(lettori()).toEqual([video])
  expect(mosse).toEqual([])

  // Chiuso il video, l'ordine è quello nuovo.
  premi('Chiudi il video di Titolo 1')
  expect(paesi()).toEqual(['Islanda', 'Albania', 'Malta', 'Cipro'])
})

it('se la regia toglie il video o la canzone, il lettore se ne va', async () => {
  const api = await apri()
  premi('Ascolta Titolo 1')
  api.stato.canzoni[ED]![0]!.video = null
  await act(async () => api.avvisa())
  await waitFor(() => expect(lettori()).toEqual([]))
  within(riga('Malta')).getByRole('link', { name: 'Ascolta Titolo 1 su YouTube (nuova scheda)' })
  // Se poi lo rimette non riparte da solo: serve un altro tocco.
  api.stato.canzoni[ED]![0]!.video = CODICI[0]!
  await act(async () => api.avvisa())
  await screen.findByRole('button', { name: 'Ascolta Titolo 1' })
  expect(lettori()).toEqual([])
})
