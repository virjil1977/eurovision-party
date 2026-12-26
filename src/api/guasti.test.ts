import { afterEach, expect, it, vi } from 'vitest'
import { diagnosi } from './guasti'

const cerca = vi.fn<(indirizzo: string) => Promise<Response>>()
vi.stubGlobal('fetch', cerca)
afterEach(() => vi.restoreAllMocks())

const chiedi = (archivio: number | null, sito: number | null) => {
  cerca.mockImplementation(async (indirizzo) => {
    const stato = indirizzo.startsWith('https://archivio') ? archivio : sito
    if (stato === null) throw new TypeError('Failed to fetch')
    return new Response(null, { status: stato })
  })
  return diagnosi('https://archivio', 'chiave')
}

it("distingue la rete assente dall'archivio che dorme", async () => {
  expect(await chiedi(540, 200)).toBe('archivio_in_pausa')
  expect(await chiedi(null, 200)).toBe('archivio_in_pausa')
  expect(await chiedi(null, null)).toBe('rete')
  expect(await chiedi(200, 200)).toBeNull()
})

it('senza rete non prova nemmeno', async () => {
  cerca.mockClear()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  expect(await chiedi(200, 200)).toBe('rete')
  expect(cerca).not.toHaveBeenCalled()
})
