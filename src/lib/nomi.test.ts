import { expect, it } from 'vitest'
import { erroreNickname, nomeBreve, nomeIntero, nomeMostrato } from './nomi'

const MARIO = { nome: 'Mario', cognome: 'Rossi' }

it('il nickname va fra parentesi, solo se c’è', () => {
  const conNickname = { ...MARIO, nickname: 'Ciccio' }
  expect([nomeMostrato(conNickname), nomeBreve(conNickname), nomeIntero(conNickname)]).toEqual([
    'Mario Rossi (Ciccio)', 'Mario (Ciccio)', 'Mario Rossi',
  ])
  const senza = { ...MARIO, nickname: null }
  expect([nomeMostrato(senza), nomeBreve(senza)]).toEqual(['Mario Rossi', 'Mario'])
})

it.each([
  ['', true], ['🎤'.repeat(20), true], [`  ${'à'.repeat(10)}   ${'è'.repeat(9)} `, true], ['🎤'.repeat(21), false], ['a'.repeat(21), false],
])('al massimo 20 caratteri, contati come nel database: %s', (testo, vaBene) => {
  expect(erroreNickname(testo)).toBe(vaBene ? undefined : 'Il nickname può avere al massimo 20 caratteri.')
})
