import { expect, it } from 'vitest'
import { larghezza, larghezzaACapo, sta } from './larghezza'

it('su una riga conta tutto il testo', () => {
  expect(larghezza('Maria Antonietta')).toEqual({ '--lettere': 16 })
  expect(larghezza('')).toEqual({ '--lettere': 1 })
})

it.each([
  ['Ada', 3, 3],
  ['Ciao, Ada!', 10, 5],
  ['Maria Antonietta', 16, 10],
  ['Ciao, Maria Antonietta!', 23, 11],
  // La parola più lunga non basta: a quella misura questo testo andrebbe su tre righe.
  ['Quasivero di Nessunluogo', 24, 12],
  ['', 1, 1],
])('se può andare a capo conta la più lunga delle due righe: %s', (testo, intero, aCapo) => {
  expect(larghezzaACapo(testo)).toEqual({ '--lettere': intero, '--a-capo': aCapo })
})

it('le righe possono essere più di due', () => {
  expect(larghezzaACapo('Gino Immaginario (Gigi)', 3)).toEqual({ '--lettere': 23, '--a-capo': 11 })
})

it.each([
  ['Massimiliana I. (Regina dei Lustrini!)', 22, 2, true],
  ['Massimiliana I. (Regina dei Lustrini!)', 21, 2, false],
  ['Massimiliana I. (Regina dei Lustrini!)', 15, 3, true],
  ['Massimiliana Inventatissimi della Prova (Regina dei Lustrini!)', 30, 2, false],
  ['Ada', 3, 1, true],
])('dice se un testo sta in tante righe di tanti caratteri: %s, %i per %i', (testo, perRiga, righe, siSta) => {
  expect(sta(testo, perRiga, righe)).toBe(siSta)
})
