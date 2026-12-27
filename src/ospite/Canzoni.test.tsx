import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'

const ED = 'ed-2027'
const CANZONI = ['Malta', 'Islanda', 'Albania'].map((paese, i) => ({
  id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista & ${i + 1}`, titolo: `Titolo ${i + 1}`, video: null,
}))

beforeEach(() => history.replaceState(null, '', '/#/canzoni'))
afterEach(cleanup)

const apri = async (stato: Partial<StatoFinto> = {}) => {
  const api = apiFinta({
    io: 'pina', persone: [{ id: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null, pin: '1234' }],
    partecipazioni: [{ edizione: ED, persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }],
    canzoni: { [ED]: CANZONI }, ...stato,
  })
  render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'Le canzoni' })
  return api
}

it('sono in ordine di esibizione, con artista e titolo', async () => {
  await apri()
  expect(screen.getAllByRole('listitem').map((v) => v.firstElementChild!.textContent)).toEqual([
    'MaltaArtista & 1, Titolo 1', 'IslandaArtista & 2, Titolo 2', 'AlbaniaArtista & 3, Titolo 3',
  ])
})

it('ognuna si cerca su YouTube in una scheda nuova, senza dire da dove si arriva', async () => {
  await apri()
  const link = screen.getByRole('link', { name: 'Ascolta Titolo 2 su YouTube (nuova scheda)' }) as HTMLAnchorElement
  const url = new URL(link.href)
  expect(url.origin + url.pathname).toBe('https://www.youtube.com/results')
  expect(url.searchParams.get('search_query')).toBe('Artista & 2 Titolo 2 Eurovision 2027')
  expect([link.target, link.rel]).toEqual(['_blank', 'noreferrer'])
})

it('segna quelle nel proprio voto, con il posto', async () => {
  const api = await apri({ voti: { [ED]: ['c3', null, null, 'c1', null] } })
  const segni = () => screen.getAllByRole('listitem').map((v) => /Nel tuo voto: \d° posto/.exec(v.textContent!)?.[0])
  expect(segni()).toEqual(['Nel tuo voto: 4° posto', undefined, 'Nel tuo voto: 1° posto'])
  api.stato.voti[ED] = [null, 'c2', null, null, null]
  act(() => api.avvisa())
  await screen.findByText('Nel tuo voto: 2° posto')
  expect(segni()).toEqual([undefined, 'Nel tuo voto: 2° posto', undefined])
})

it('se non ci sono ancora lo spiega', async () => {
  await apri({ canzoni: {} })
  screen.getByText('Le canzoni non ci sono ancora: arrivano pochi giorni prima della finale.')
})

it('anche a serata conclusa si riascoltano', async () => {
  await apri({ edizioni: [edizioneFinta({ stato: 'conclusa' })] })
  screen.getByText('Le canzoni della finale 2027, in ordine di esibizione.')
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
})
