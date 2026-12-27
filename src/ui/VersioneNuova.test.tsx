import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { VersioneNuova } from './VersioneNuova'

const pagina = (nome: string) => `<script type="module" src="/eurovision-party/assets/index-${nome}.js"></script>`
const online = vi.fn<() => Promise<Response>>()
const apri = async (ricarica = vi.fn()) => {
  await act(async () => void render(<VersioneNuova ricarica={ricarica} />))
  return ricarica
}
const avviso = () => screen.queryByRole('button', { name: 'Aggiorna' })

beforeEach(() => {
  const programma = document.createElement('script')
  programma.type = 'prova'
  programma.setAttribute('src', '/eurovision-party/assets/index-Vecchio1.js')
  document.head.append(programma)
  online.mockReset().mockImplementation(async () => new Response(pagina('Vecchio1')))
  vi.stubGlobal('fetch', online)
})
afterEach(() => {
  cleanup()
  document.head.replaceChildren()
  vi.unstubAllGlobals()
})

it('tace se la pagina è quella pubblicata, e tornando in primo piano ricontrolla', async () => {
  const ricarica = await apri()
  expect(online).toHaveBeenCalledTimes(1)
  expect(avviso()).toBeNull()
  online.mockImplementation(async () => new Response(pagina('Nuovo-_2')))
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  expect(ricarica).not.toHaveBeenCalled()
  fireEvent.click(avviso()!)
  expect(ricarica).toHaveBeenCalledTimes(1)
})

it.each([
  ['senza rete', async () => { throw new TypeError('rete') }],
  ['se il sito risponde male', async () => new Response('', { status: 503 })],
  ['se risponde la pagina di un altro (wifi con accesso)', async () => new Response('<html>Accedi</html>')],
])('tace %s', async (_, risposta) => {
  online.mockImplementation(risposta)
  await apri()
  expect(online).toHaveBeenCalledTimes(1)
  expect(avviso()).toBeNull()
})

it('durante lo sviluppo non chiede nulla', async () => {
  document.head.replaceChildren()
  await apri()
  expect(online).not.toHaveBeenCalled()
})
