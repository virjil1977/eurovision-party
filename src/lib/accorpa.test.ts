import { afterEach, expect, it, vi } from 'vitest'
import { accorpa } from './accorpa'

afterEach(() => void vi.useRealTimers())

it('mentre una lettura è in corso le altre richieste diventano una sola, che parte dopo', async () => {
  const finisci: (() => void)[] = []
  const rileggi = accorpa(() => new Promise<void>((si) => finisci.push(si)))
  const prima = rileggi()
  const dopo = [rileggi(), rileggi(), rileggi()]
  expect(finisci).toHaveLength(1)
  finisci[0]!()
  await prima
  expect(finisci).toHaveLength(2)
  finisci[1]!()
  await Promise.all(dopo)
  expect(finisci).toHaveLength(2)
  void rileggi()
  expect(finisci).toHaveLength(3)
})

it('una lettura appesa cede il posto dopo 3 secondi; quando finisce non ne fa partire altre', async () => {
  vi.useFakeTimers()
  const finisci: (() => void)[] = []
  const rileggi = accorpa(() => new Promise<void>((si) => finisci.push(si)))
  void rileggi()
  void rileggi()
  await vi.advanceTimersByTimeAsync(2900)
  expect(finisci).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(100)
  expect(finisci).toHaveLength(2)
  void rileggi()
  finisci[0]!()
  await vi.advanceTimersByTimeAsync(0)
  // Quella nuova è ancora in corso: chi ha chiesto dopo aspetta lei.
  expect(finisci).toHaveLength(2)
  finisci[1]!()
  await vi.advanceTimersByTimeAsync(0)
  expect(finisci).toHaveLength(3)
  finisci[2]!()
  await vi.advanceTimersByTimeAsync(0)
  expect(vi.getTimerCount()).toBe(0)
})
