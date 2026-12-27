import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { InClassifica, VistaShow } from '../../api/tipi'
import { suoniDelPasso, TEMPI } from './passi'
import { GRADINI } from './suoni'

type Riga = [id: string, posto: number]
const riga = ([id, posto]: Riga): InClassifica => ({ id, nome: id, cognome: 'Finta', nickname: null, foto: null, presente: true, posto, punti: 0 })
/** `chi` è in scena; `punti` sono quelli dei suoi cinque posti, null se non ancora svelati. */
function vista(chi: string | null, punti: number[] | null, classifica: Riga[] = []): VistaShow {
  return {
    versione: 1, fase: 'top5', azioni: [], top5Finito: false, piattiFinito: false,
    top5: {
      corrente: chi === null ? null : {
        id: chi, nome: chi, cognome: 'Finta', nickname: null, foto: null, presente: true, totale: punti && 0,
        pronostici: [1, 2, 3, 4, 5].map((posto) => ({ posto, paese: 'Malta', punti: punti?.[posto - 1] ?? null })),
      },
      classifica: classifica.map(riga), restanti: [],
    },
  }
}
const fermo: VistaShow = { versione: 0, fase: 'fermo', azioni: [], top5Finito: false, piattiFinito: false }
const ENTRA = ['chiamata', ...Array(5).fill(['annuncio', 'nazione']).flat()]
const PUNTI = [12, 0, 8, 0, 0]
const suoni = (prima: VistaShow | null, dopo: VistaShow) => suoniDelPasso(prima, dopo).map((e) => e.suono)

it('chi entra in scena si sente una volta', () => {
  expect(suoni(vista(null, null), vista('ada', null))).toEqual(ENTRA)
  expect(suoni(vista('ada', PUNTI, [['ada', 1]]), vista('ugo', null, [['ada', 1]]))).toEqual(ENTRA)
  expect(suoni(fermo, vista(null, null))).toEqual([])
})

it('le nazioni compaiono dalla quinta alla prima, anche con le animazioni ridotte', () => {
  for (const ridotte of [false, true]) {
    const nazioni = suoniDelPasso(vista(null, null), vista('ada', null), ridotte).filter((e) => e.suono === 'nazione')
    expect(nazioni.sort((a, b) => a.tra - b.tra).map((e) => e.posto)).toEqual([5, 4, 3, 2, 1])
    expect(nazioni.map((e) => e.tra)).toEqual([2.4, 5, 7.6, 10.2, 12.8].map((t) => expect.closeTo(t)))
    // Ogni posto è annunciato prima, dopo che la nazione di prima si è vista.
    const annunci = suoniDelPasso(vista(null, null), vista('ada', null), ridotte).filter((e) => e.suono === 'annuncio')
    expect(annunci.sort((a, b) => a.tra - b.tra).map((e) => [e.posto, e.tra])).toEqual([[5, 0.8], [4, 3.4], [3, 6], [2, 8.6], [1, 11.2]].map(([p, t]) => [p, expect.closeTo(t!)]))
  }
})

it('i punti suonano dal quinto posto al primo, poi il nome arriva in classifica', () => {
  const eventi = suoniDelPasso(vista('ada', null), vista('ada', PUNTI, [['ada', 1]]))
  expect([...eventi].sort((a, b) => a.tra - b.tra).map((e) => [e.suono, e.posto])).toEqual([
    ['sbagliato', 5], ['sbagliato', 4], ['giusto', 3], ['sbagliato', 2], ['giusto', 1], ['arrivo', undefined],
  ])
})

it.each<[string, Riga[], boolean]>([
  ['da solo in testa', [['ugo', 1], ['ada', 2]], true],
  ['apre la classifica', [['ugo', 1]], false],
  ['primo a pari merito', [['ada', 1], ['ugo', 1]], false],
  ['secondo', [['ada', 1], ['ugo', 2]], false],
])('un nuovo primo: %s', (_caso, dopo, si) => {
  const prima = dopo.filter(([id]) => id !== 'ugo').map(([id]): Riga => [id, 1])
  expect(suoni(vista('ugo', null, prima), vista('ugo', PUNTI, dopo)).includes('primo')).toBe(si)
})

it.each<[string, VistaShow | null, VistaShow]>([
  ['la prima vista letta', null, vista('ada', PUNTI, [['ada', 1]])],
  ['la stessa vista riletta, da svelare', vista('ada', null), vista('ada', null)],
  ['la stessa vista riletta, svelata', vista('ada', PUNTI, [['ada', 1]]), vista('ada', PUNTI, [['ada', 1]])],
  ['«Indietro» sui punti', vista('ada', PUNTI, [['ada', 1]]), vista('ada', null)],
  ['«Indietro» sulla scelta', vista('ugo', null, [['ada', 1]]), vista('ada', PUNTI, [['ada', 1]])],
  ['due «Indietro» fra una lettura e l’altra', vista('ugo', null, [['ada', 1]]), vista('ada', null)],
  ['«Ricomincia»', vista('ada', PUNTI, [['ada', 1]]), vista(null, null)],
  ['lo show annullato', vista('ada', PUNTI, [['ada', 1]]), fermo],
])('non suona nulla: %s', (_caso, prima, dopo) => {
  expect(suoni(prima, dopo)).toEqual([])
})

it('se una lettura salta la scelta, i punti svelati si sentono lo stesso, e solo i suoi', () => {
  const eventi = suoni(vista('ada', PUNTI, [['ada', 1]]), vista('ugo', PUNTI, [['ada', 1], ['ugo', 1]]))
  expect(eventi).toHaveLength(6)
  expect(eventi).not.toContain('chiamata')
})

it('con le animazioni ridotte tutto sta in un attimo, nello stesso ordine', () => {
  const [prima, dopo] = [vista('ugo', null, [['ada', 1]]), vista('ugo', PUNTI, [['ugo', 1], ['ada', 2]])]
  const ordine = (ridotte: boolean) => suoniDelPasso(prima, dopo, ridotte).sort((a, b) => a.tra - b.tra)
  const punti = ordine(true).filter((e) => e.posto)
  expect(punti).toEqual(ordine(false).filter((e) => e.posto).map((e) => ({ ...e, tra: expect.any(Number) })))
  expect(Math.max(...punti.map((e) => e.tra))).toBeLessThan(0.3)
  expect(ordine(true).at(-1)).toMatchObject({ suono: 'primo', tra: expect.closeTo(0.6) })
})

it('i tempi sono quelli delle animazioni in tv.css', () => {
  const css = readFileSync('src/tv/tv.css', 'utf8')
  expect(css).toContain(`--quando: calc(${TEMPI.primoPunto}s + (5 - var(--n)) * ${TEMPI.fraIPunti}s)`)
  // Una volta con il movimento e una senza.
  expect(css.split(`calc(${TEMPI.primaNazione}s + (5 - var(--n)) * ${TEMPI.fraLeNazioni}s)`)).toHaveLength(3)
  expect(css).toMatch(new RegExp(`\\.svelato ~ \\.classifica \\.evidenza \\{\\s*animation-delay: ${TEMPI.riga}s`))
  for (const [posto, quando] of Object.entries(GRADINI)) {
    expect(css).toMatch(new RegExp(`\\.posto-${posto} \\{\\s*animation-delay: ${quando}s`))
  }
})
