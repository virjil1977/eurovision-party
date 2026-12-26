import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { Edizione, VistaShow } from '../api/tipi'
import { useSpettacolo } from './useSpettacolo'

const vista = (versione: number, fase: VistaShow['fase'] = 'top5'): VistaShow => ({
  versione, fase, azioni: [], top5Finito: false, piattiFinito: false, top5: { corrente: null, classifica: [], restanti: [] },
})
const nulla = async () => null
const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** `diretta`: come avvisa; da sola tace, come una interrotta senza che nessuno se ne accorga. */
async function apri(
  fase: VistaShow['fase'], diretta: (quando: () => void) => () => void = () => () => {},
  stato: Edizione['stato'] = 'in_corso', primaDelloShow?: number, ancheConclusa?: boolean,
) {
  const api = regiaFinta(apiFinta({ regiaDentro: true, edizioni: [edizioneFinta({ stato })] }))
  api.segui = (_edizione, quando) => diretta(quando)
  const leggi = vi.spyOn(api, 'showVista').mockResolvedValue(vista(1, fase))
  const { result } = renderHook(() => useSpettacolo(api, nulla, primaDelloShow, ancheConclusa))
  await passano(0)
  leggi.mockClear()
  return { api, leggi, versione: () => result.current.spettacolo?.vista.versione }
}

it('durante lo show rilegge ogni 3 secondi anche se la diretta tace', async () => {
  const { leggi, versione } = await apri('top5')
  leggi.mockResolvedValue(vista(2))
  await passano(3)
  expect(versione()).toBe(2)
  await passano(6)
  expect(leggi).toHaveBeenCalledTimes(3)
})

it('fuori dallo show bastano 15 secondi', async () => {
  const { leggi } = await apri('fermo')
  await passano(14)
  expect(leggi).not.toHaveBeenCalled()
  await passano(1)
  expect(leggi).toHaveBeenCalledOnce()
})

it.each<[Edizione['stato'], number]>([['in_corso', 5], ['preparazione', 15]])(
  'chi prima dello show vuole rileggere ogni 5 secondi, a serata %s ne aspetta %i',
  async (stato, secondi) => {
    const { leggi } = await apri('fermo', undefined, stato, 5000)
    await passano(secondi - 1)
    expect(leggi).not.toHaveBeenCalled()
    await passano(1)
    expect(leggi).toHaveBeenCalledOnce()
  },
)

it('se la diretta fa già rileggere ogni 3 secondi, le letture non raddoppiano', async () => {
  const { leggi } = await apri('top5', (quando) => {
    const orologio = setInterval(quando, 3000)
    return () => clearInterval(orologio)
  })
  await passano(9)
  expect(leggi).toHaveBeenCalledTimes(3)
})

it('a un avviso della diretta, o quando si ricollega, rilegge subito', async () => {
  let avvisa = () => {}
  const { leggi, versione } = await apri('top5', (quando) => {
    avvisa = quando
    return () => {}
  })
  leggi.mockResolvedValue(vista(2))
  await act(async () => avvisa())
  expect(versione()).toBe(2)
})

it.each([[true, 1], [undefined, 0]])('a edizione conclusa segue la diretta solo se richiesto (%s)', async (anche, volte) => {
  const segui = vi.fn(() => () => {})
  await apri('top5', segui, 'conclusa', undefined, anche)
  expect(segui).toHaveBeenCalledTimes(volte)
})

it('una lettura appesa non ferma lo schermo, e se arriva tardi non copre quella nuova', async () => {
  const { leggi, versione } = await apri('top5')
  let tardi = (_: VistaShow) => {}
  leggi.mockImplementationOnce(() => new Promise((si) => (tardi = si))).mockResolvedValue(vista(5))
  await passano(3)
  expect(versione()).toBe(1)
  await passano(3)
  expect(versione()).toBe(5)
  await act(async () => tardi(vista(2)))
  expect(versione()).toBe(5)
})
