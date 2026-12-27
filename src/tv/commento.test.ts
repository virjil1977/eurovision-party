import { expect, it } from 'vitest'
import type { InClassifica } from '../api/tipi'
import { commento, vittoria } from './commento'

/** «Gino 1 30»: nome, posto, punti. */
const classifica = (...righe: string[]): InClassifica[] => righe.map((riga) => {
  const [nome, posto, punti] = riga.split(' ') as [string, string, string]
  return { id: nome, nome, cognome: 'Finta', nickname: null, foto: null, presente: true, posto: +posto, punti: +punti }
})

it.each([
  ['il primo di tutti', ['Gino 1 0'], 'Apre la classifica.'],
  ['va in testa', ['Gino 1 30', 'Lia 2 12'], 'Scalza Lia e va in testa!'],
  ['va in testa a due pari', ['Gino 1 30', 'Lia 2 12', 'Ugo 2 12', 'Ada 4 0'], 'Scalza Lia e Ugo e va in testa!'],
  ['in mezzo', ['Ada 1 43', 'Gino 2 30', 'Lia 3 12'], 'Supera Lia ed è al 2° posto.'],
  ['in fondo', ['Ada 1 43', 'Lia 2 12', 'Gino 3 0'], 'Entra al 3° posto.'],
  ['pari in testa', ['Gino 1 30', 'Lia 1 30'], 'A pari merito con Lia, al 1° posto.'],
  ['pari con tanti', ['Ada 1 0', 'Gino 1 0', 'Lia 1 0', 'Pina 1 0', 'Ugo 1 0'], 'A pari merito con Ada, Lia e altri 2, al 1° posto.'],
])('%s', (_caso, righe, testo) => expect(commento(classifica(...righe), 'Gino')).toBe(testo))

it('a due persone con lo stesso nome aggiunge il cognome', () => {
  const [gino, lia, altra] = classifica('Gino 1 30', 'Lia 2 12', 'Lia 3 0')
  Object.assign(altra!, { id: 'altra', cognome: 'Inventata' })
  expect(commento([gino!, lia!, altra!], 'Gino')).toBe('Scalza Lia Finta e va in testa!')
})

it.each([
  [['Gino 1 30', 'Lia 2 12'], 'Vince Gino Finta!'],
  [['Gino 1 30', 'Lia 1 30', 'Ugo 3 0'], 'Vincono a pari merito Gino e Lia!'],
  [['Ada 1 0', 'Gino 1 0', 'Lia 1 0', 'Ugo 1 0'], 'Vincono in 4 a pari merito!'],
])('vittoria %#', (righe, testo) => expect(vittoria(classifica(...righe))).toBe(testo))

it('il nickname sta fra parentesi, accanto al nome o al nome intero', () => {
  const [gino, lia] = classifica('Gino 1 30', 'Lia 2 12')
  gino!.nickname = 'Gigi'
  lia!.nickname = 'Lilli'
  expect(vittoria([gino!, lia!])).toContain('Gino Finta (Gigi)')
  lia!.posto = 1
  expect(vittoria([gino!, lia!])).toContain('Gino (Gigi) e Lia (Lilli)')
})
