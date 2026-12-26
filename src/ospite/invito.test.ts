import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { edizioneFinta } from '../api/finta'
import { dimenticaInvito, giaUsato, ricordaInvito } from './invito'

const mie = [{ ...edizioneFinta(), partecipazione: { presente: false, top5_chiuso: false, piatti_chiuso: false } }]
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('riconosce il codice già usato, comunque sia scritto', () => {
  expect(giaUsato('CASA2345', mie)).toBe(false)
  ricordaInvito(' casa2345 ', 'ed-2027')
  expect(giaUsato('CASA2345', mie)).toBe(true)
})

it.each(['{rotto', 'null', '5', '{}'])('una memoria rovinata (%s) vale come nessun invito', (testo) => {
  localStorage.setItem('ep-invito', testo)
  expect(giaUsato('CASA2345', mie)).toBe(false)
})

it('se il telefono nega la memoria non si rompe nulla', () => {
  for (const nome of ['getItem', 'setItem', 'removeItem'] as const) {
    vi.spyOn(Storage.prototype, nome).mockImplementation(() => {
      throw new DOMException('negato', 'SecurityError')
    })
  }
  ricordaInvito('CASA2345', 'ed-2027')
  expect(giaUsato('CASA2345', mie)).toBe(false)
  dimenticaInvito()
})
