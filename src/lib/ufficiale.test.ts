import { describe, expect, it } from 'vitest'
import type { Canzone } from '../api/tipi'
import { classificaFinale, finaleCominciata, primiSette } from './ufficiale'

type Riga = [paese: string, punti?: string, posto?: string]
/** Come la scrive Wikipedia: prima della fine senza le ultime due colonne, poi con. */
const pagina = (righe: Riga[], colonne = ['Points', 'Place']) => `== Contest overview ==
=== Semi-final 1 ===
{| class="wikitable"
! scope="col" | Country
! scope="col" | Points
! scope="col" | Place
|-
| {{Esc|Estonia|y=2026}}
| 1
| 1
|}
=== Final ===
The final took place on 16 May.
{| class="sortable wikitable plainrowheaders"
|+ class="nowrap" |Final of the Eurovision Song Contest 2026<ref name="ro"/>
${['{{Abbr|R/O|Running order}}', 'Country', 'Artist', 'Song', ...colonne].map((t) => `! scope="col" | ${t}`).join('\n')}
${righe.map(([paese, ...numeri], i) => `|- style="background:gold;"
! scope="row" style="text-align:center;" | ${i + 1}
| {{Esc|${paese}|name=${paese}|y=2026}}
| [[Dara (singer)|Dara]]
| "{{lang|da|[[Song (2026 song)|Song]]|i=no}}"
${numeri.map((n) => `| ${n}`).join('\n')}`).join('\n')}
|}
== Detailed voting results ==
=== Final ===
{| class="wikitable"
! Altro
|}
`
const FINE: Riga[] = [
  ['Denmark', '243', '7'], ['Israel', '343', '2'], ['Australia', '287', '4'], ['Czech Republic', '113', '9'],
  ['Bulgaria', "'''516'''<ref name=\"finalresults2\"/>", '1'], ['United Kingdom', '226', '8'], ['Finland', '279', '6'],
  ['Italy', '281', '5'], ['Romania', '296', '3'],
]
const cambia = (i: number, riga: Riga) => FINE.map((r, n) => (n === i ? riga : r))
const ORDINE = ['Bulgaria', 'Israel', 'Romania', 'Australia', 'Italy', 'Finland', 'Denmark', 'United Kingdom', 'Czech Republic']

describe('la classifica della finale su Wikipedia', () => {
  it('dà i paesi in ordine di posto', () => expect(classificaFinale(pagina(FINE))).toEqual(ORDINE))

  it.each([
    ['prima della finale, senza punti né posti', pagina(FINE.map(([p]) => [p]), [])],
    ['un paese senza posto', pagina(cambia(3, ['Czech Republic', '113', '']))],
    ['un paese senza punti', pagina(cambia(3, ['Czech Republic', '', '9']))],
    ['due allo stesso posto', pagina(cambia(3, ['Czech Republic', '113', '8']))],
    ['un posto che salta', pagina(cambia(3, ['Czech Republic', '113', '10']))],
    ['più punti a chi sta sotto', pagina(cambia(3, ['Czech Republic', '513', '9']))],
    ['pochi paesi', pagina([['Israel', '343', '2'], ['Bulgaria', '516', '1']])],
    ['una pagina senza finale', '== Location ==\nVienna'],
    ['niente', ''],
  ])('non si fida: %s', (_, testo) => expect(classificaFinale(testo)).toBeNull())
})

describe('i primi sette', () => {
  const canzoni = (...paesi: string[]): Canzone[] =>
    paesi.map((paese, i) => ({ id: `c${i + 1}`, ordine: i + 1, paese, artista: 'A', titolo: 'T' }))
  const TUTTI = canzoni('Danimarca', 'Israele', 'Australia', 'Repubblica Ceca', 'Bulgaria', 'Regno Unito', 'Finlandia', 'Italia', 'Romania')

  it('ritrova i paesi scritti in italiano', () => {
    expect(primiSette(ORDINE, TUTTI, false)).toEqual({ sette: ['c5', 'c2', 'c9', 'c3', 'c8', 'c7', 'c1'] })
    expect(primiSette([...ORDINE].reverse(), TUTTI, false)).toMatchObject({ sette: expect.arrayContaining(['c4', 'c6']) })
  })

  it('se in elenco ne manca uno lo dice; in una prova contano solo quelli in elenco', () => {
    const senza = TUTTI.filter((c) => c.paese !== 'Romania')
    expect(primiSette(ORDINE, senza, false)).toEqual({ manca: 'Romania' })
    expect(primiSette(ORDINE, senza, true)).toEqual({ sette: ['c5', 'c2', 'c3', 'c8', 'c7', 'c1', 'c6'] })
    expect(primiSette(ORDINE, senza.slice(0, 6), true)).toHaveProperty('manca')
  })
})

it('si comincia a leggere quando comincia la finale', () => {
  expect(finaleCominciata(2027, new Date('2027-05-15T18:59:59Z'))).toBe(false)
  expect(finaleCominciata(2027, new Date('2027-05-15T19:00:00Z'))).toBe(true)
  expect(finaleCominciata(2026, new Date('2026-12-28T12:00:00Z'))).toBe(true)
  expect(finaleCominciata(2099, new Date('2098-12-28T12:00:00Z'))).toBe(false)
})
