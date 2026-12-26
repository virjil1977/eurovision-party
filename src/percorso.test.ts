import { expect, it } from 'vitest'
import { leggiPercorso } from './percorso'

it.each([
  ['', '', null],
  ['#/', '', null],
  ['#/profilo', 'profilo', null],
  ['#/entra/FESTA234', '', 'FESTA234'],
  // Le app di messaggi a volte attaccano al link la punteggiatura che lo segue.
  ['#/entra/festa234.', '', 'festa234'],
  ['#/entra/FESTA234/', '', 'FESTA234'],
  ['#/entra/', '', null],
  ['#/entra/%E0%A4%A', '', null],
  ['#/regia', 'regia', null],
  ['#/regia/serata', 'regia/serata', null],
  ['#/regia/', 'regia', null],
])('legge %s', (hash, sezione, codice) => {
  expect(leggiPercorso(hash)).toEqual({ sezione, codice })
})
