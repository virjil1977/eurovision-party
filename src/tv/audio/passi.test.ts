import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { InClassifica, VistaShow } from '../../api/tipi'
import { suoniDelPasso, TEMPI } from './passi'
import { GRADINI } from './suoni'

type Riga = [id: string, posto: number]
const riga = ([id, posto]: Riga): InClassifica => ({ id, nome: id, foto: null, presente: true, posto, punti: 0 })
/** `chi` è in scena; `punti` sono quelli dei suoi sette posti, null se non ancora svelati. */
function vista(chi: string | null, punti: number[] | null, classifica: Riga[] = []): VistaShow {
  return {
    versione: 1, fase: 'top5', azioni: [], top5Finito: false, piattiFinito: false,
    top5: {
      corrente: chi === null ? null : {
        id: chi, nome: chi, foto: null, presente: true, totale: punti && punti.reduce((a, b) => a + b),
        pronostici: [1, 2, 3, 4, 5, 6, 7].map((posto) => ({ posto, paese: 'Malta', punti: punti?.[posto - 1] ?? null })),
      },
      classifica: classifica.map(riga), restanti: [],
    },
  }
}
const fermo: VistaShow = { versione: 0, fase: 'fermo', azioni: [], top5Finito: false, piattiFinito: false }
const ENTRA = ['chiamata', ...Array(7).fill(['annuncio', 'nazione', 'legge']).flat()]
const PUNTI = [12, 0, 8, 0, 0, 0, 0]
const suoni = (prima: VistaShow | null, dopo: VistaShow) => suoniDelPasso(prima, dopo).map((e) => e.suono)

it('chi entra in scena si sente una volta', () => {
  expect(suoni(vista(null, null), vista('ada', null))).toEqual(ENTRA)
  expect(suoni(vista('ada', PUNTI, [['ada', 1]]), vista('ugo', null, [['ada', 1]]))).toEqual(ENTRA)
})

it('l’apertura si sente quando parte lo show', () => {
  expect(suoni(fermo, vista(null, null))).toEqual(['apertura'])
  expect(suoni(vista(null, null), vista(null, null))).toEqual([])
})

it('ogni concorrente ha il suo stacco, e dopo il quarto si ricomincia', () => {
  const stacco = (gia: number) => {
    const righe = Array.from({ length: gia }, (_, i): Riga => [`p${i}`, i + 1])
    return suoniDelPasso(vista(null, null, righe), vista('ada', null, righe))[0]!.frase
  }
  expect([0, 1, 2, 3, 4].map(stacco)).toEqual(['ingresso-1', 'ingresso-2', 'ingresso-3', 'ingresso-4', 'ingresso-1'])
})

it('le nazioni compaiono dalla settima alla prima, anche con le animazioni ridotte', () => {
  for (const ridotte of [false, true]) {
    const nazioni = suoniDelPasso(vista(null, null), vista('ada', null), ridotte).filter((e) => e.suono === 'nazione')
    expect(nazioni.sort((a, b) => a.tra - b.tra).map((e) => e.posto)).toEqual([7, 6, 5, 4, 3, 2, 1])
    expect(nazioni.map((e) => e.tra)).toEqual([5.4, 8.6, 11.8, 15, 18.2, 21.4, 24.6].map((t) => expect.closeTo(t)))
    // Ogni posto è annunciato prima, dopo che la nazione di prima si è vista.
    const annunci = suoniDelPasso(vista(null, null), vista('ada', null), ridotte).filter((e) => e.suono === 'annuncio')
    expect(annunci.sort((a, b) => a.tra - b.tra).map((e) => [e.posto, e.tra])).toEqual([[7, 3.8], [6, 7], [5, 10.2], [4, 13.4], [3, 16.6], [2, 19.8], [1, 23]].map(([p, t]) => [p, expect.closeTo(t!)]))
  }
})

it('di un paese che non è in elenco compare solo il nome', () => {
  const dopo = vista('ada', null)
  dopo.top5!.corrente!.pronostici[0]!.paese = 'Atlantide'
  dopo.top5!.corrente!.pronostici[1]!.paese = ' regno  UNITO'
  const lette = suoniDelPasso(vista(null, null), dopo).filter((e) => e.suono === 'legge').flatMap((e) => e.frase ?? [])
  expect(lette).toEqual(['paese-united-kingdom', ...Array(5).fill('paese-malta')])
})

it('i punti suonano dal settimo posto al primo, poi il nome arriva in classifica', () => {
  const eventi = suoniDelPasso(vista('ada', null), vista('ada', PUNTI, [['ada', 1]]))
  expect([...eventi].sort((a, b) => a.tra - b.tra).map((e) => [e.suono, e.posto ?? e.frase])).toEqual([
    ['sbagliato', 7], ['sbagliato', 6], ['sbagliato', 5], ['sbagliato', 4], ['giusto', 3], ['legge', 'punti-8'], ['sbagliato', 2], ['giusto', 1], ['legge', 'punti-12'], ['legge', 'punti-20'], ['applausi', undefined], ['arrivo', undefined],
  ])
  // Una frase per volta.
  const voce = eventi.filter((e) => e.suono === 'legge').map((e) => e.tra).sort((a, b) => a - b)
  expect(voce).toEqual([5.35, 7.75, 8.7].map((t) => expect.closeTo(t)))
})

it('letto il totale il pubblico applaude chi ha preso punti, anche pochi, e fischia chi non ne ha presi', () => {
  const pubblico = (punti: number[], ridotte = false) =>
    suoniDelPasso(vista('ada', null), vista('ada', punti, [['ada', 1]]), ridotte).filter((e) => e.suono === 'applausi' || e.suono === 'buu')
  const zero = Array<number>(7).fill(0)
  expect(pubblico([0, 0, 0, 0, 0, 0, 4])).toEqual([{ suono: 'applausi', tra: expect.closeTo(8.8) }])
  expect(pubblico(zero)).toEqual([{ suono: 'buu', tra: expect.closeTo(8.8) }])
  expect(pubblico(zero, true)).toEqual([{ suono: 'buu', tra: expect.closeTo(0.5) }])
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
  expect(eventi).toHaveLength(12)
  expect(eventi).not.toContain('chiamata')
})

it('con le animazioni ridotte tutto sta in un attimo, nello stesso ordine', () => {
  const [prima, dopo] = [vista('ugo', null, [['ada', 1]]), vista('ugo', PUNTI, [['ugo', 1], ['ada', 2]])]
  const ordine = (ridotte: boolean) => suoniDelPasso(prima, dopo, ridotte).sort((a, b) => a.tra - b.tra)
  const punti = ordine(true).filter((e) => e.posto)
  expect(punti).toEqual(ordine(false).filter((e) => e.posto).map((e) => ({ ...e, tra: expect.any(Number) })))
  // La voce dice solo il totale.
  expect(ordine(true).filter((e) => e.suono === 'legge').map((e) => e.frase)).toEqual(['punti-20'])
  expect(Math.max(...punti.map((e) => e.tra))).toBeLessThan(0.4)
  expect(ordine(true).at(-1)).toMatchObject({ suono: 'primo', tra: expect.closeTo(0.6) })
})

it('i tempi sono quelli delle animazioni in tv.css', () => {
  const css = readFileSync('src/tv/tv.css', 'utf8').replaceAll('\r', '')
  expect(css).toContain(`--quando: calc(${TEMPI.primoPunto}s + (7 - var(--n)) * ${TEMPI.fraIPunti}s)`)
  // Una volta con il movimento e una senza.
  expect(css.split(`calc(${TEMPI.primaNazione}s + (7 - var(--n)) * ${TEMPI.fraLeNazioni}s)`)).toHaveLength(3)
  expect(css).toMatch(new RegExp(`\\.svelato ~ \\.classifica \\.evidenza \\{\\s*animation-delay: ${TEMPI.riga}s`))
  expect(css).toContain(`.svelato .totale strong {\n  animation: scatto 0.5s ${TEMPI.totale}s`)
  for (const [posto, quando] of Object.entries(GRADINI)) {
    expect(css).toMatch(new RegExp(`\\.posto-${posto} \\{\\s*animation-delay: ${quando}s`))
  }
})
