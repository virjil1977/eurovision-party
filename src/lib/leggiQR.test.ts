import { afterEach, expect, it, vi } from 'vitest'
import { indirizzoInvito } from './indirizzi'
import { codiceDaQR } from './leggiQR'

afterEach(() => vi.unstubAllGlobals())

const base = `${location.origin}${import.meta.env.BASE_URL}`

it.each([
  ["l'indirizzo d'invito", indirizzoInvito('FESTA234'), 'FESTA234'],
  ['anche minuscolo e con della punteggiatura dopo, come fa il sito', `${base}#/entra/festa234.`, 'festa234'],
  ['con degli spazi attorno', ` ${indirizzoInvito('CASA2345')}\n`, 'CASA2345'],
  ['il codice da solo', 'FESTA234', 'FESTA234'],
  ['il codice da solo, minuscolo', ' festa234 ', 'festa234'],
])('riconosce %s', (_caso, testo, codice) => {
  expect(codiceDaQR(testo)).toBe(codice)
})

it.each([
  ['niente', ''],
  ['un altro sito', 'https://esempio.test/eurovision-party/#/entra/FESTA234'],
  ['un sito che comincia come questo', `${location.origin}.esempio.test${import.meta.env.BASE_URL}#/entra/FESTA234`],
  ["un'altra pagina dello stesso indirizzo", `${location.origin}/altro/#/entra/FESTA234`],
  ['la regia', `${base}#/regia`],
  ["l'invito senza codice", `${base}#/entra/`],
  ['il sito e basta', base],
  ['un testo qualunque', 'Ciao a tutti'],
  ['una parola lunga come un codice, con lettere che i codici non usano', 'BIGLIOLI'],
  ['un numero', '12345678'],
  ['un codice troppo lungo', 'FESTA2345'],
  ['un wifi', 'WIFI:T:WPA;S:Casa;P:FESTA234;;'],
  ['un indirizzo che esegue', 'javascript:alert(1)//#/entra/FESTA234'],
])('rifiuta %s', (_caso, testo) => {
  expect(codiceDaQR(testo)).toBeNull()
})

it('funziona anche dove URL.canParse non c’è, come sugli iPhone con iOS 16', () => {
  class Vecchio extends URL {}
  Object.defineProperty(Vecchio, 'canParse', { value: undefined })
  vi.stubGlobal('URL', Vecchio)
  expect(codiceDaQR(indirizzoInvito('FESTA234'))).toBe('FESTA234')
  expect(codiceDaQR('Ciao a tutti')).toBeNull()
})
