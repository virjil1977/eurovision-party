import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ContoAllaRovescia } from './ContoAllaRovescia'

const finale = { anno: 2027, inizio: new Date('2027-05-15T21:00:00+02:00') }

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const passano = (millisecondi: number) => act(() => vi.advanceTimersByTimeAsync(millisecondi))
const voci = () => [...document.querySelectorAll('.voce')].map((v) => v.textContent)
function apri(adesso: string) {
  vi.setSystemTime(new Date(adesso))
  const alloZero = vi.fn()
  render(<ContoAllaRovescia finale={finale} alloZero={alloZero} />)
  return alloZero
}

it.each([
  ['da dicembre, tre cifre di giorni', '2026-12-26T12:00:00+01:00', ['140 giorni', '8 ore', '0 minuti', '0 secondi']],
  ['uno di tutto', '2027-05-14T19:58:59+02:00', ['1 giorno', '1 ora', '1 minuto', '1 secondo']],
  ['il giorno stesso', '2027-05-15T09:29:30+02:00', ['0 giorni', '11 ore', '30 minuti', '30 secondi']],
  // Il 28 marzo si perde un'ora: da mezzogiorno del 27 alle 21 del 15 maggio sono 49 giorni e 8 ore, non 9.
  ["prima dell'ora legale", '2027-03-27T12:00:00+01:00', ['49 giorni', '8 ore', '0 minuti', '0 secondi']],
  ["dopo l'ora legale", '2027-03-28T12:00:00+02:00', ['48 giorni', '9 ore', '0 minuti', '0 secondi']],
])('conta giorni, ore, minuti e secondi: %s', (_caso, adesso, attese) => {
  apri(adesso)
  expect(voci()).toEqual(attese)
})

it('data e ora sono quelle italiane anche se il computer è in un altro fuso', () => {
  vi.stubEnv('TZ', 'Asia/Tokyo')
  expect(new Date().getTimezoneOffset()).toBe(-540)
  apri('2027-05-14T21:00:00+02:00')
  expect(screen.getByRole('timer').textContent).toContain('Finale Eurovision 2027 · sabato 15 maggio, ore 21:00')
  expect(voci()).toEqual(['1 giorno', '0 ore', '0 minuti', '0 secondi'])
})

it('scende ogni secondo e dopo una pausa del computer si rimette in pari', async () => {
  apri('2027-05-15T20:00:00.400+02:00')
  expect(voci().slice(1)).toEqual(['1 ora', '0 minuti', '0 secondi'])
  await passano(600)
  expect(voci().slice(1)).toEqual(['0 ore', '59 minuti', '59 secondi'])
  await passano(1000)
  expect(voci().slice(1)).toEqual(['0 ore', '59 minuti', '58 secondi'])
  vi.setSystemTime(new Date('2027-05-15T20:30:00+02:00'))
  await passano(1000)
  expect(voci().slice(1)).toEqual(['0 ore', '29 minuti', '59 secondi'])
})

it('arrivato a zero avvisa, una volta sola, e non mostra mai numeri negativi', async () => {
  const alloZero = apri('2027-05-15T20:59:58+02:00')
  await passano(1999)
  expect(voci()).toEqual(['0 giorni', '0 ore', '0 minuti', '1 secondo'])
  expect(alloZero).not.toHaveBeenCalled()
  await passano(1)
  expect(alloZero).toHaveBeenCalledOnce()
  await passano(5000)
  expect(alloZero).toHaveBeenCalledOnce()
})

it('avvisa anche se il computer dormiva quando è arrivato a zero', async () => {
  const alloZero = apri('2027-05-15T20:00:00+02:00')
  vi.setSystemTime(new Date('2027-05-15T23:00:00+02:00'))
  await passano(1000)
  expect(alloZero).toHaveBeenCalledOnce()
  expect(document.body.textContent).not.toContain('-')
})

it('per chi usa un lettore di schermo è un timer, che non si annuncia da solo', () => {
  apri('2027-05-15T20:00:00+02:00')
  expect(screen.getByRole('timer').closest('[aria-live]:not([aria-live="off"])')).toBeNull()
  expect(document.querySelector('[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"]')).toBeNull()
})
