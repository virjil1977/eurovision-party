import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSchermoAcceso } from './useSchermoAcceso'

type Blocco = { released: boolean; release: () => Promise<void> }
let richieste: { si: (b: Blocco) => void; no: () => void }[]
const nuovo = (): Blocco => ({ released: false, release: vi.fn(async () => {}) })
const torna = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

beforeEach(() => {
  richieste = []
  const request = () => new Promise<Blocco>((si, no) => richieste.push({ si, no: () => no(new Error('negato')) }))
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

it('mentre una richiesta è in corso non ne fa un’altra, e uscendo non lascia blocchi in giro', async () => {
  const { unmount } = renderHook(() => useSchermoAcceso())
  await torna()
  await torna()
  expect(richieste).toHaveLength(1)
  const blocco = nuovo()
  await act(async () => richieste[0]!.si(blocco))
  expect(richieste).toHaveLength(1)
  unmount()
  expect(blocco.release).toHaveBeenCalledOnce()
})

it('se la richiesta in corso fallisce e intanto la pagina è tornata in vista, riprova', async () => {
  renderHook(() => useSchermoAcceso())
  await torna()
  await act(async () => richieste[0]!.no())
  expect(richieste).toHaveLength(2)
  // Un rifiuto e basta non fa insistere.
  await act(async () => richieste[1]!.no())
  expect(richieste).toHaveLength(2)
})
