import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { InClassifica, RigaSerata, VistaShow } from '../../api/tipi'
import { primaDelPiatto, scena, SERATA, suoniDelPasso, suoniPremiazione, TEMPI, tempiPremiazione } from './passi'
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
  expect(css).toContain(`.svelato .totale > span {\n  animation: compare 0.5s ${TEMPI.riga}s`)
  expect(css).toContain(`.svelato .totale strong {\n  animation: scatto 0.5s ${TEMPI.totale}s`)
  for (const [posto, quando] of Object.entries(GRADINI)) {
    expect(css).toMatch(new RegExp(`\\.posto-${posto} \\{\\s*animation-delay: ${quando}s`))
  }
})

describe('il Gioco della serata', () => {
  /** Punti già sommati, nell'ordine della classifica. */
  const righe = (punti: Record<string, number>): RigaSerata[] => Object.entries(punti)
    .map(([id, n]) => ({ ...riga([id, 1 + Object.values(punti).filter((altri) => altri > n).length]), punti: n, puntiTop5: n }))
    .sort((a, b) => a.posto - b.posto || a.nome.localeCompare(b.nome))
  /** Il piatto numero `numero`; `indovini` è null finché non è svelato. */
  const piatto = (numero: number, indovini: string[] | null = null, punti: Record<string, number> = { ada: 9, pina: 5 }, eurovision: InClassifica[] = []): VistaShow => ({
    versione: 1, azioni: [], top5Finito: true, piattiFinito: false, fase: 'piatti',
    piatti: {
      numero, totale: 6, nome: `Piatto ${numero}`, immagine: null, opzioni: ['Menta', 'Curry'], vale: 2, eurovision, classifica: righe(punti),
      misterioso: indovini && 'Menta', indovinato: (indovini ?? []).map((id) => ({ id, nome: id, foto: null, presente: true })),
    },
  })
  const podio = vista('ada', PUNTI, [['ada', 1]])
  const eventi = suoniDelPasso
  const APERTURA = { suono: 'apertura', tra: 0 }
  const BENE = [{ suono: 'giusto', tra: 0 }, { suono: 'applausi', tra: 0.6 }, { suono: 'sale', tra: SERATA.somma }]
  const arrivo = { suono: 'arrivo', tra: SERATA.somma + 0.1 }
  const primo = { suono: 'primo', tra: SERATA.somma + 0.8 }

  it('all’avvio l’apertura; se qualcuno lascia la classifica si sente uscire, e gli altri ricomporsi', () => {
    expect(eventi(podio, piatto(0))).toEqual([APERTURA])
    const conGino = piatto(0, null, { ada: 9 }, [riga(['gino', 1]), riga(['ada', 2])])
    expect(eventi(podio, conGino)).toEqual([APERTURA, { suono: 'scende', tra: SERATA.escono }, { suono: 'arrivo', tra: SERATA.ricompone }])
    expect(eventi(podio, conGino, true)).toEqual([APERTURA])
  })

  it('ogni piatto ha il suo stacco, e dopo il quarto si ricomincia', () => {
    const stacchi = [1, 2, 3, 4, 5].flatMap((n) => eventi(piatto(n - 1, n > 1 ? ['ada'] : null), piatto(n)))
    expect(stacchi).toEqual([1, 2, 3, 4, 1].map((n) => ({ suono: 'chiamata', tra: 0, frase: `ingresso-${n}` })))
  })

  it('svelato, si applaude chi ha indovinato e i suoi punti arrivano; se non c’è nessuno, solo un campanellino', () => {
    expect(eventi(piatto(1), piatto(1, ['ada']))).toEqual(BENE)
    expect(eventi(piatto(1), piatto(1, []))).toEqual([{ suono: 'sbagliato', tra: 0 }])
    // Se una lettura salta il piatto da indovinare si sente solo com'è andata.
    expect(eventi(piatto(1, ['ada']), piatto(2, []))).toEqual([{ suono: 'sbagliato', tra: 0 }])
  })

  it('se la classifica cambia ordine si sente, e chi va da solo in testa ha il suo squillo', () => {
    // Pina aveva 9 punti come Ada: ora è prima da sola.
    expect(eventi(piatto(1), piatto(1, ['pina'], { ada: 9, pina: 11 }))).toEqual([...BENE, arrivo, primo])
    // Lia supera Ugo, in fondo.
    expect(eventi(piatto(1), piatto(1, ['lia'], { ada: 20, lia: 6, ugo: 5 }))).toEqual([...BENE, arrivo])
    // Ada era già prima da sola.
    expect(eventi(piatto(1), piatto(1, ['ada'], { ada: 9, pina: 5 }))).not.toContainEqual(primo)
    expect(eventi(piatto(1), piatto(1, ['pina'], { ada: 9, pina: 11 }), true).at(-1)).toEqual({ suono: 'primo', tra: 0.8 })
  })

  it('la classifica di prima toglie i punti di questo piatto e rifà i posti', () => {
    const prima = primaDelPiatto(piatto(1, ['pina', 'lia'], { pina: 11, ada: 9, lia: 9 }).piatti!)
    expect(prima.map((r) => [r.posto, r.id, r.punti])).toEqual([[1, 'ada', 9], [1, 'pina', 9], [3, 'lia', 7]])
  })

  it('alla fine escono dall’ultimo al quarto, uno alla volta; chi è sul podio resta', () => {
    const cinque = righe({ a: 9, b: 8, c: 7, d: 6, e: 5 })
    const { uscite, podio: quando } = tempiPremiazione(cinque)
    expect([...uscite.keys()]).toEqual(['e', 'd'])
    expect(suoniPremiazione(cinque)).toEqual([{ suono: 'scende', tra: 6 }, { suono: 'scende', tra: expect.closeTo(6.8) }])
    expect(quando).toBeCloseTo(8.8)
    // In tanti non si aspetta di più di qualche secondo.
    const tanti = righe(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${i}`, 100 - i])))
    expect(tempiPremiazione(tanti).podio).toBeCloseTo(14.2)
    // Tutti sul podio: non esce nessuno.
    expect(tempiPremiazione(righe({ a: 1, b: 1, c: 1, d: 1 }))).toEqual({ uscite: new Map(), podio: 6 })
  })

  it.each<[string, VistaShow | null, VistaShow]>([
    ['la prima vista letta, un piatto', null, piatto(1)],
    ['lo stesso piatto riletto', piatto(1), piatto(1)],
    ['lo stesso piatto svelato, riletto', piatto(1, ['ada']), piatto(1, ['ada'])],
    ['«Indietro» sul piatto svelato', piatto(1, ['ada']), piatto(1)],
    ['«Indietro» sul piatto nuovo', piatto(2), piatto(1, ['ada'])],
    ['due «Indietro» sui piatti', piatto(2), piatto(1)],
    ['«Ricomincia» i piatti', piatto(3), piatto(0)],
    ['«Indietro» dall’avvio dei piatti al podio', piatto(0), podio],
    ['i piatti spenti: torna il podio', piatto(2, ['ada']), podio],
    ['i piatti riaccesi a metà', fermo, piatto(2, ['ada'])],
    ['i piatti annullati', piatto(0), fermo],
  ])('non suona nulla: %s', (_caso, prima, dopo) => {
    expect(eventi(prima, dopo)).toEqual([])
  })

  it('ogni passo è una scena nuova, una rilettura no', () => {
    const passi = [podio, piatto(0), piatto(1), piatto(1, []), piatto(2), piatto(2, ['ada'])]
    expect(new Set(passi.map(scena)).size).toBe(passi.length)
    expect(scena({ ...piatto(1), versione: 9 })).toBe(scena(piatto(1)))
  })
})
