import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta } from '../api/finta'
import type { Foto } from '../api/tipi'
import { FotoCheScorrono } from './FotoCheScorrono'

/** Le immagini arrivano quando lo decide il test. */
let inViaggio: (() => void)[]
class ImmagineFinta {
  onload = () => {}
  set src(_: string) {
    inViaggio.push(() => this.onload())
  }
}
const arriva = () => act(async () => inViaggio.shift()!())
const foto = (...nomi: string[]): Foto[] =>
  nomi.map((id) => ({ id, autore: 'pina', percorso: `${id}.jpg`, miniatura: `${id}_m.jpg`, creata: '' }))
const api = apiFinta({ file: Object.fromEntries(['a', 'b', 'c'].map((id) => [`${id}.jpg`, `https://foto/${id}`])) })
const inVista = () => document.querySelector('.foto-in-scena:not(.esce)')?.getAttribute('src')

beforeEach(() => {
  inViaggio = []
  vi.useFakeTimers()
  vi.stubGlobal('Image', ImmagineFinta)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function apri(...nomi: string[]) {
  const { rerender } = render(<FotoCheScorrono api={api} foto={foto(...nomi)} />)
  await act(async () => {})
  await arriva()
  return (...restano: string[]) => act(async () => rerender(<FotoCheScorrono api={api} foto={foto(...restano)} />))
}

it('eliminata la foto sullo schermo passa subito alla prossima, che poi resta il suo tempo', async () => {
  const restano = await apri('a', 'b', 'c')
  expect(inVista()).toBe('https://foto/a')
  await act(() => vi.advanceTimersByTimeAsync(5000))
  await restano('b', 'c')
  await arriva()
  expect(inVista()).toBe('https://foto/b')
  // L'orologio di prima non vale più.
  await act(() => vi.advanceTimersByTimeAsync(6000))
  expect(inViaggio).toHaveLength(0)
  await act(() => vi.advanceTimersByTimeAsync(1000))
  await arriva()
  expect(inVista()).toBe('https://foto/c')
})

it('una foto eliminata mentre arriva non va sullo schermo: si passa alla prossima', async () => {
  const restano = await apri('a', 'b', 'c')
  await act(() => vi.advanceTimersByTimeAsync(7000))
  await restano('a', 'c')
  await arriva()
  expect(inVista()).toBe('https://foto/a')
  await act(() => vi.advanceTimersByTimeAsync(0))
  await arriva()
  expect(inVista()).toBe('https://foto/c')
})

it('se la prossima è già in viaggio non ne chiede un’altra', async () => {
  const restano = await apri('a', 'b', 'c')
  await act(() => vi.advanceTimersByTimeAsync(7000))
  await restano('b', 'c')
  expect(inViaggio).toHaveLength(1)
  await arriva()
  expect(inVista()).toBe('https://foto/b')
})
