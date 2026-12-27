import { expect, it } from 'vitest'
import type { InClassifica } from '../api/tipi'
import { commento, spostamento, vittoria } from './commento'

/** «Gino 1 30»: nome, posto, punti. */
const classifica = (...righe: string[]): InClassifica[] => righe.map((riga) => {
  const [nome, posto, punti] = riga.split(' ') as [string, string, string]
  return { id: nome, nome, foto: null, presente: true, posto: +posto, punti: +punti }
})

it.each([
  ['il primo di tutti', ['Gino 1 0'], 'Apre la classifica.'],
  ['va in testa', ['Gino 1 30', 'Lia 2 12'], 'Scalza Lia e va in testa!'],
  ['va in testa a due pari', ['Gino 1 30', 'Lia 2 12', 'Ugo 2 12', 'Ada 4 0'], 'Scalza Lia e Ugo e va in testa!'],
  ['in mezzo', ['Ada 1 43', 'Gino 2 30', 'Lia 3 12'], 'Supera Lia ed è al 2° posto.'],
  ['in fondo', ['Ada 1 43', 'Lia 2 12', 'Gino 3 0'], 'Entra al 3° posto.'],
  ['pari in testa', ['Gino 1 30', 'Lia 1 30'], 'A pari merito con Lia, al 1° posto.'],
  ['pari con tanti', ['Ada 1 0', 'Gino 1 0', 'Lia 1 0', 'Pina 1 0', 'Ugo 1 0'], 'A pari merito con Ada, Lia e altri 2, al 1° posto.'],
  ['in mezzo, ottavo', ['Gino 8 30', 'Lia 9 12'], "Supera Lia ed è all'8° posto."],
  ['in fondo, undicesimo', ['Ada 1 43', 'Gino 11 0'], "Entra all'11° posto."],
  ['pari, ottavo', ['Gino 8 30', 'Lia 8 30'], "A pari merito con Lia, all'8° posto."],
])('%s', (_caso, righe, testo) => expect(commento(classifica(...righe), 'Gino')).toBe(testo))

it.each([
  [['Gino 1 30', 'Lia 2 12'], 'Vince Gino!'],
  [['Gino 1 30', 'Lia 1 30', 'Ugo 3 0'], 'Vincono a pari merito Gino e Lia!'],
  [['Ada 1 0', 'Gino 1 0', 'Lia 1 0', 'Ugo 1 0'], 'Vincono in 4 a pari merito!'],
])('vittoria %#', (righe, testo) => expect(vittoria(classifica(...righe))).toBe(testo))

it.each([
  [['Gino 1 30', 'Lia 2 12'], 'Vince la serata Gino!'],
  [['Gino 1 30', 'Lia 1 30', 'Ugo 3 0'], 'Vincono la serata a pari merito Gino e Lia!'],
  [['Ada 1 0', 'Gino 1 0', 'Lia 1 0', 'Ugo 1 0'], 'Vincono la serata in 4 a pari merito!'],
])('vittoria della serata %#', (righe, testo) => expect(vittoria(classifica(...righe), true)).toBe(testo))

it.each([
  [5, 3, 'Sale di 2 posti'],
  [2, 1, 'Sale di 1 posto'],
  [2, 3, 'Scende di 1 posto'],
  [1, 4, 'Scende di 3 posti'],
  [3, 3, 'Resta al 3° posto'],
  [8, 8, "Resta all'8° posto"],
  [11, 11, "Resta all'11° posto"],
  [18, 18, 'Resta al 18° posto'],
  [80, 80, "Resta all'80° posto"],
])('dal %i° al %i°', (partenza, posto, testo) => expect(spostamento({ partenza, posto })).toBe(testo))
