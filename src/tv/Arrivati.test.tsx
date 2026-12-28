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
  ({ persona: nome, nome, foto: null, presente: true, votato: false, ...altro })
const tanti = (n: number) => Array.from({ length: n }, (_, i) => ospite(`P${i + 1}`))
const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
const conteggio = () => document.querySelector('.conteggio')!.textContent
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
  expect(inScena()).toEqual(['Ada', 'Ginoda casa'])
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
  expect(inScena()).toEqual(['Lia', 'Ciao, Ada!', 'Ciao, Gino!da casa'])
  await passano(3)
  await rilegge(ospite('Ada'), ospite('Bea'), ospite('Gino', { presente: false }), ospite('Lia'))
  expect(inScena()).toEqual(['Lia', 'Ciao, Ada!', 'Ciao, Gino!da casa', 'Ciao, Bea!'])
  await passano(3)
  expect(inScena()).toEqual(['Lia', 'Ada', 'Ginoda casa', 'Ciao, Bea!'])
  await passano(3)
  expect(inScena()).toEqual(['Lia', 'Ada', 'Ginoda casa', 'Bea'])
})

it('«voto completato» compare quando l’ospite chiude il voto e sparisce se la regia lo riapre', async () => {
  const { rilegge } = apri(ospite('Ada'), ospite('Lia'))
  await rilegge(ospite('Ada', { votato: true }), ospite('Lia'))
  expect(inScena()).toEqual(['Adavoto completato', 'Lia'])
  await rilegge(ospite('Ada'), ospite('Lia'))
  expect(inScena()).toEqual(['Ada', 'Lia'])
})

it('a quanti piatti ha risposto chi gioca, e quando li ha fatti tutti', async () => {
  const { rilegge } = apri(ospite('Ada', { piatti: { scelti: 3, quanti: 5 } }), ospite('Lia', { piatti: null }))
  expect(inScena()).toEqual(['Adapiatti 3/5', 'Lia'])
  await rilegge(ospite('Ada', { votato: true, piatti: { scelti: 5, quanti: 5 } }), ospite('Lia', { votato: true }))
  expect(inScena()).toEqual(['Adavoto completatopiatti completati', 'Liavoto completato'])
})

it('chi da casa arriva alla festa cambia aspetto da solo, senza un altro saluto', async () => {
  const { container, rilegge } = apri(ospite('Gino', { presente: false }))
  const anello = container.querySelector('.anello')!
  expect(anello.className).toBe('anello casa')
  await rilegge(ospite('Gino'))
  expect(inScena()).toEqual(['Gino'])
  expect(container.querySelector('.anello')).toBe(anello)
  expect(anello.className).toBe('anello')
  expect(conteggio()).toBe('1 alla festa')
})

it('l’anello e l’etichetta con la scritta stanno insieme sul ritratto, anche nel saluto', async () => {
  const { container, rilegge } = apri(ospite('Ada'))
  await rilegge(ospite('Ada'), ospite('Gino', { presente: false }))
  const [ada, gino] = container.querySelectorAll('.anello')
  expect(ada!.className).toBe('anello')
  expect(ada!.querySelector('.da-casa')).toBeNull()
  expect(gino!.className).toBe('anello casa')
  expect(gino!.querySelector('.da-casa.scritta')!.textContent).toBe('da casa')
  expect(gino!.querySelector('.solo-voce')).toBeNull()
})

it.each([
  ['misti', 8, 3, '8 alla festa · 3 da casa'],
  ['uno e uno', 1, 1, '1 alla festa · 1 da casa'],
  ['tutti alla festa', 5, 0, '5 alla festa'],
  ['tutti da casa', 0, 2, '2 da casa'],
  ['anche chi non ci sta', 20, 10, '20 alla festa · 10 da casa'],
])('conta chi è alla festa e chi è da casa: %s', (_caso, festa, casa, atteso) => {
  apri(...tanti(festa + casa).map((o, i) => ({ ...o, presente: i >= casa })))
  expect(conteggio()).toBe(atteso)
})

it('chi viene tolto sparisce; se rientra è salutato, in coda', async () => {
  const { rilegge } = apri(ospite('Ada'), ospite('Lia'))
  await rilegge(ospite('Lia'))
  expect(inScena()).toEqual(['Lia'])
  await rilegge(ospite('Ada'), ospite('Lia'))
  expect(inScena()).toEqual(['Lia', 'Ciao, Ada!'])
})

it('se non ci stanno tutti si vedono gli ultimi arrivati e gli altri sono contati', async () => {
  const { rilegge } = apri(...tanti(24))
  expect(inScena()).toHaveLength(24)
  expect(screen.queryByText(/altri/)).toBeNull()
  await rilegge(ospite('Ada'), ...tanti(24))
  expect(inScena()).toHaveLength(24)
  expect(inScena()[0]).toBe('P3')
  expect(inScena().slice(-2)).toEqual(['Ciao, Ada!', 'e altri 2'])
  // Chi torna in vista perché altri se ne vanno non è appena entrato.
  await rilegge(ospite('Ada'), ...tanti(23))
  expect(inScena()[0]).toBe('P1')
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
