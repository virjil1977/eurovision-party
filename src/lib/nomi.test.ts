import { expect, it } from 'vitest'
import { erroreNickname } from './nomi'

const LUNGO = 'Il nickname può avere al massimo 20 caratteri.'
const MANCA = 'Scrivi un nickname: è il nome che vedranno tutti.'

it.each([
  ['🎤'.repeat(20), undefined], [`  ${'à'.repeat(10)}   ${'è'.repeat(9)} `, undefined], ['Il Re del Glitter', undefined],
  ['🎤'.repeat(21), LUNGO], ['a'.repeat(21), LUNGO], ['', MANCA], [' \u00a0', MANCA],
])('da 1 a 20 caratteri, contati come nel database: %s', (testo, errore) => {
  expect(erroreNickname(testo)).toBe(errore)
})
