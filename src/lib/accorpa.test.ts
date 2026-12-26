import { expect, it } from 'vitest'
import { accorpa } from './accorpa'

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
