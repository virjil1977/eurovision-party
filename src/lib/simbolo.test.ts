import { expect, it } from 'vitest'
import { simbolo } from './simbolo'

// Valori prodotti eseguendo symbol() del prototipo, design/Main.dc.html.
it.each([
  ['Giulia Rossi', {
    a: 'M0.0 -13.0L0.0 -23.4M7.6 -10.5L16.8 -23.1M12.4 -4.0L17.3 -5.6M12.4 4.0L37.1 12.1M7.6 10.5L15.3 21.0M0.0 13.0L0.0 20.8M-7.6 10.5L-19.9 27.3M-12.4 -4.0L-14.8 -4.8M-7.6 -10.5L-18.3 -25.2',
    b: 'M-12.4 4.0L-42.0 13.7',
  }],
  ["Nicolò D'Àvila 😀", {
    a: 'M7.6 -10.5L13.8 -18.9M12.4 -4.0L32.1 -10.4M12.4 4.0L14.8 4.8M7.6 10.5L15.3 21.0M0.0 13.0L0.0 18.2M-7.6 10.5L-22.9 31.6M-12.4 4.0L-29.7 9.6M-12.4 -4.0L-19.8 -6.4M-7.6 -10.5L-16.8 -23.1',
    b: 'M0.0 -13.0L0.0 -44.2',
  }],
])('disegna per %s lo stesso simbolo del prototipo', (nome, atteso) => {
  expect(simbolo(nome)).toEqual(atteso)
})

it('non distingue maiuscole e minuscole', () => {
  expect(simbolo('GIULIA rossi')).toEqual(simbolo('Giulia Rossi'))
})
