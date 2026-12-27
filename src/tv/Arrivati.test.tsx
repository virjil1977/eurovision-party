import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta } from '../api/finta'
import { Arrivati, type Arrivato } from './Arrivati'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const ospite = (nome: string, altro: Partial<Arrivato> = {}): Arrivato =>
  ({ persona: nome, nome, cognome: 'Finta', nickname: null, foto: null, presente: true, ...altro })
const tanti = (n: number) => Array.from({ length: n }, (_, i) => ospite(`P${i + 1}`))
const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
const inScena = () => screen.queryAllByRole('listitem').map((r) => r.textContent)

function apri(...ospiti: Arrivato[]) {
  const api = apiFinta({ file: { '1.jpg': 'https://foto/1', '2.jpg': 'https://foto/2' } })
  const { container, rerender } = render(<Arrivati api={api} ospiti={ospiti} />)
  return {
    container,
    /** Una rilettura: dati sempre nuovi, anche se dicono le stesse cose. */
    rilegge: async (...nuovi: Arrivato[]) => {
      rerender(<Arrivati api={api} ospiti={nuovi.map((o) => ({ ...o }))} />)
      await passano(0)
    },
  }
}

it('chi c’era già compare subito e senza saluto, con «da casa» accanto a chi lo è', () => {
  apri(ospite('Ada'), ospite('Gino', { presente: false }))
  expect(inScena()).toEqual(['AdaFinta', 'GinoFintada casa'])
})

it('il nickname sta accanto al nome, anche nel saluto', async () => {
  const { rilegge } = apri(ospite('Ada', { nickname: 'Dada' }), ospite('Gino'))
  expect(inScena()).toEqual(['Ada (Dada)Finta', 'GinoFinta'])
  await rilegge(ospite('Ada', { nickname: 'Dada' }), ospite('Gino'), ospite('Lia', { nickname: 'Lilli' }))
  expect(inScena()).toEqual(['Ada (Dada)Finta', 'GinoFinta', 'Ciao, Lia (Lilli)!'])
})

it('se nome e nickname non ci stanno si accorcia il cognome, e chi ascolta sente tutto', () => {
  const lunga = ospite('Massimiliana', { cognome: 'Inventata', nickname: 'Regina dei Lustrini!', presente: false })
  const { container } = apri(lunga, ospite('Lia', { nickname: 'Lilli' }), ...tanti(20))
  const [prima, seconda] = container.querySelectorAll('li')
  expect(prima!.querySelector('[aria-hidden="true"]:not(svg)')!.textContent).toBe('Massimiliana I. (Regina dei Lustrini!)')
  expect(prima!.querySelector('.nome .solo-voce')!.textContent).toBe('Massimiliana Inventata (Regina dei Lustrini!)')
  expect(prima!.querySelector('.cognome')).toBeNull()
  expect(seconda!.textContent).toBe('Lia (Lilli)Finta')
})

it('senza nessuno non lascia un riquadro vuoto, e il primo che entra è salutato', async () => {
  const { container, rilegge } = apri()
  expect(container.innerHTML).toBe('')
  await rilegge(ospite('Ada'))
  screen.getByText('Ciao, Ada!')
})

it('chi entra va in coda ed è salutato per qualche secondo, anche se intanto si rilegge', async () => {
  const { rilegge } = apri(ospite('Lia'))
  await rilegge(ospite('Ada'), ospite('Gino', { presente: false }), ospite('Lia'))
  expect(inScena()).toEqual(['LiaFinta', 'Ciao, Ada!', 'Ciao, Gino!da casa'])
  await passano(3)
  await rilegge(ospite('Ada'), ospite('Bea'), ospite('Gino', { presente: false }), ospite('Lia'))
  expect(inScena()).toEqual(['LiaFinta', 'Ciao, Ada!', 'Ciao, Gino!da casa', 'Ciao, Bea!'])
  await passano(3)
  expect(inScena()).toEqual(['LiaFinta', 'AdaFinta', 'GinoFintada casa', 'Ciao, Bea!'])
  await passano(3)
  expect(inScena()).toEqual(['LiaFinta', 'AdaFinta', 'GinoFintada casa', 'BeaFinta'])
})

it('chi da casa arriva alla festa perde «da casa» senza un altro saluto', async () => {
  const { rilegge } = apri(ospite('Gino', { presente: false }))
  await rilegge(ospite('Gino'))
  expect(inScena()).toEqual(['GinoFinta'])
})

it('chi viene tolto sparisce; se rientra è salutato, in coda', async () => {
  const { rilegge } = apri(ospite('Ada'), ospite('Lia'))
  await rilegge(ospite('Lia'))
  expect(inScena()).toEqual(['LiaFinta'])
  await rilegge(ospite('Ada'), ospite('Lia'))
  expect(inScena()).toEqual(['LiaFinta', 'Ciao, Ada!'])
})

it('se non ci stanno tutti si vedono gli ultimi arrivati e gli altri sono contati', async () => {
  const { rilegge } = apri(...tanti(24))
  expect(inScena()).toHaveLength(24)
  expect(screen.queryByText(/altri/)).toBeNull()
  await rilegge(ospite('Ada'), ...tanti(24))
  expect(inScena()).toHaveLength(24)
  expect(inScena()[0]).toBe('P3Finta')
  expect(inScena().slice(-2)).toEqual(['Ciao, Ada!', 'e altri 2'])
  // Chi torna in vista perché altri se ne vanno non è appena entrato.
  await rilegge(ospite('Ada'), ...tanti(23))
  expect(inScena()[0]).toBe('P1Finta')
  expect(inScena().at(-1)).toBe('Ciao, Ada!')
})

it('una foto nuova prende il posto di quella di prima solo quando è arrivata; tolta, torna il simbolo', async () => {
  const { container, rilegge } = apri(ospite('Ada', { foto: '1.jpg' }))
  await passano(0)
  const visibili = () => [...container.querySelectorAll('.volto > :not(.in-arrivo) > *')]
    .map((v) => v.getAttribute('src') ?? 'simbolo')
  const arriva = () => fireEvent.load(container.querySelector('.in-arrivo img')!)
  expect(visibili()).toEqual(['simbolo'])
  arriva()
  expect(visibili()).toEqual(['https://foto/1'])
  const prima = container.querySelector('img')

  await rilegge(ospite('Ada', { foto: '1.jpg' }))
  expect(container.querySelector('img')).toBe(prima)

  await rilegge(ospite('Ada', { foto: '2.jpg' }))
  expect(visibili()).toEqual(['https://foto/1'])
  arriva()
  expect(visibili()).toEqual(['https://foto/2'])

  await rilegge(ospite('Ada'))
  expect(visibili()).toEqual(['simbolo'])
  await rilegge(ospite('Ada', { foto: '1.jpg' }))
  expect(visibili()).toEqual(['simbolo'])
  arriva()
  expect(visibili()).toEqual(['https://foto/1'])
})
