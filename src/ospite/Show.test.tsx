import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { AzioneShow } from '../api/tipi'
import { App } from '../App'
import { ErroreApi } from '../lib/errori'
import { CANZONI, ED, parte, persona } from '../regia/banco'

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/show')
})
afterEach(cleanup)

const GIUSTO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
/** Gino segue da casa; lo show è avviato. */
async function apri(stato: Partial<StatoFinto> = {}) {
  const api = apiFinta({
    io: 'gino', regiaDentro: true, edizioni: [edizioneFinta()], canzoni: { [ED]: CANZONI },
    persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia')],
    partecipazioni: [parte('pina'), parte('gino', { presente: false }), parte('lia')],
    voti: { [ED]: ['c1', 'c6', 'c2', 'c3', 'c4'] }, votiAltrui: { [ED]: { pina: GIUSTO, lia: GIUSTO } },
    ufficiali: { [ED]: GIUSTO }, ...stato,
  })
  const regia = regiaFinta(api)
  const passo = (azione: AzioneShow, chi?: string) =>
    act(async () => void (await regia.showAzione(ED, (await regia.showVista(ED)).versione, azione, chi)))
  return { api, passo, ...render(<App api={api} />) }
}
const testo = () => screen.getByRole('main').textContent!

it('prima che cominci lo dice, senza mostrare il codice della festa', async () => {
  const { passo } = await apri()
  await screen.findByText('Lo show non è ancora iniziato. Quando comincia lo vedi qui.')
  expect(document.body.innerHTML).not.toContain('FESTA234')
  await passo('avvia_top5')
  await screen.findByRole('heading', { name: 'Chi apre la classifica?' })
})

it('vede la stessa scena della TV, mai i nomi ancora da svelare', async () => {
  const { passo } = await apri()
  await passo('avvia_top5')
  await passo('scegli', 'pina')
  await screen.findByRole('heading', { name: 'Pina' })
  expect(testo()).not.toMatch(/Lia|Gino|\d+ punti/)
  await passo('mostra')
  await screen.findByText('52 punti')
  await screen.findByText('Apre la classifica.')
  within(screen.getByRole('list', { name: 'Classifica' })).getByText('Pina')
  expect(testo()).not.toMatch(/Lia|Gino/)
})

it('senza rete tiene l’ultima scena e lo dice', async () => {
  const { api, passo } = await apri()
  await passo('avvia_top5')
  await screen.findByRole('heading', { name: 'Chi apre la classifica?' })
  vi.spyOn(api, 'showVista').mockRejectedValue(new ErroreApi('rete'))
  await act(async () => api.avvisa())
  screen.getByText('Manca il collegamento. Controlla la rete e riprova')
  screen.getByRole('heading', { name: 'Chi apre la classifica?' })
})

it('se la regia lo toglie dalla serata torna all’ingresso', async () => {
  const { api, passo } = await apri()
  await passo('avvia_top5')
  await screen.findByRole('heading', { name: 'Chi apre la classifica?' })
  api.stato.partecipazioni = []
  await act(async () => api.avvisa())
  await waitFor(() => screen.getByRole('heading', { name: 'Entra alla festa' }))
})
