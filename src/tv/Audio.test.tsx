import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { AzioneShow, Edizione } from '../api/tipi'
import { CANZONI, ED, parte, persona } from '../regia/banco'
import { Sito } from '../Sito'
import { altoparlanti, AltoparlantiFinti, conAudio, FESTA_FINTA, preparati } from './audio/audioFinto'
import { SUONI, type BancoEffetti, type Suono } from './audio/suoni'
import { CLASSIFICA_PIATTI, ULTIMO_PIATTO } from './Scena'

let suonati: [Suono, number][] = []
beforeEach(() => {
  localStorage.clear()
  // Prima di qualunque finale in elenco: il conto alla rovescia qui non interessa.
  vi.useFakeTimers({ now: new Date('2027-05-15T23:30:00+02:00') })
  conAudio()
  suonati = []
  for (const suono of Object.keys(SUONI) as Suono[]) {
    const vero = SUONI[suono]
    vi.spyOn(SUONI, suono).mockImplementation((banco: BancoEffetti, quando: number, posto?: number, frase?: string) => {
      suonati.push([suono, Math.round((quando - banco.ctx.currentTime) * 10) / 10])
      vero(banco, quando, posto, frase)
    })
  }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const GIUSTO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
// Pina 52, Gino 12, Lia 12.
const DI_GINO = ['c1', 'c6', 'c2', 'c3', 'c4', 'c5', 'c8']
const festa: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia')],
  partecipazioni: [parte('pina'), parte('gino'), parte('lia')],
  voti: { [ED]: DI_GINO },
  votiAltrui: { [ED]: { pina: GIUSTO, lia: ['c1', 'c6', 'c2', 'c5', 'c4', 'c3', 'c8'] } },
  ufficiali: { [ED]: GIUSTO },
}
const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
const pulsante = () => screen.queryByRole('button', { name: "Attiva l'audio" })

async function apri(edizione: Partial<Edizione> = {}, pagina = 'tv', altro: Partial<StatoFinto> = {}) {
  history.replaceState(null, '', `/#/${pagina}`)
  const ospite = apiFinta({
    io: 'gino', regiaDentro: true, edizioni: [edizioneFinta(edizione)], canzoni: { [ED]: CANZONI }, ...structuredClone(festa), ...altro,
  })
  const api = regiaFinta(ospite)
  const monta = () => render(<Sito api={(ruolo) => (ruolo === 'regia' ? api : ospite)} />)
  const passo = async (azione: AzioneShow, chi?: string) =>
    act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
  const pagina_ = monta()
  await passano(0)
  return {
    api, monta, passo, ...pagina_,
    svela: async (chi: string) => {
      await passo('scegli', chi)
      await passo('mostra')
    },
    /** Se non si dice altro, la voce segue gli effetti. */
    audio: async (effetti: boolean, musica: boolean, voce = effetti) => {
      await act(() => api.impostaAudio(ED, { effetti, musica }))
      await act(() => api.impostaVoce(ED, { voce }))
    },
  }
}
async function accendi() {
  fireEvent.click(pulsante()!)
  await passano(0)
  return altoparlanti.at(-1)!
}
const nomi = () => suonati.map(([suono]) => suono)
/** Un concorrente in scena, poi le sue sette nazioni; dopo gli effetti, la voce. */
const ENTRA = ['chiamata', ...Array(7).fill('nazione'), ...Array(7).fill(['annuncio', 'legge']).flat()]
const perTempo = (chi: [Suono, number][]) => [...chi].sort(([, a], [, b]) => a - b)
const daCapo = () => void (suonati = [])

it('prima del clic non suona nulla e lo show va avanti; quello che è già passato non suona nemmeno dopo', async () => {
  const { passo, svela } = await apri()
  await passo('avvia_top5')
  await svela('gino')
  screen.getByText('12 punti')
  expect(altoparlanti).toEqual([])
  await accendi()
  await passano(10)
  expect(nomi()).toEqual([])
  await passo('scegli', 'lia')
  expect(nomi()).toEqual(ENTRA)
})

it('il pulsante sparisce dopo il clic e torna se il browser sospende l’audio', async () => {
  await apri()
  const tv = await accendi()
  expect(pulsante()).toBeNull()
  act(() => tv.passaA('suspended'))
  expect(pulsante()).not.toBeNull()
  expect(await accendi()).toBe(tv)
  expect(pulsante()).toBeNull()
  expect(altoparlanti).toHaveLength(1)
})

it('ogni passo suona una volta sola, anche se la vista si rilegge, e segue le animazioni', async () => {
  const { api, passo } = await apri()
  await accendi()
  await passo('avvia_top5')
  expect(nomi()).toEqual(['apertura'])
  daCapo()
  await passo('scegli', 'gino')
  await act(async () => api.avvisa())
  await passano(20)
  expect(perTempo(suonati)).toEqual(perTempo([
    ['chiamata', 0], ['annuncio', 23], ['nazione', 24.6], ['legge', 24.8], ['annuncio', 19.8], ['nazione', 21.4], ['legge', 21.6],
    ['annuncio', 16.6], ['nazione', 18.2], ['legge', 18.4], ['annuncio', 13.4], ['nazione', 15], ['legge', 15.2],
    ['annuncio', 10.2], ['nazione', 11.8], ['legge', 12], ['annuncio', 7], ['nazione', 8.6], ['legge', 8.8], ['annuncio', 3.8], ['nazione', 5.4], ['legge', 5.6],
  ]))
  daCapo()
  await passo('mostra')
  await act(async () => api.avvisa())
  await passano(9)
  expect(perTempo(suonati)).toEqual(perTempo([
    ['giusto', 7.5], ['legge', 7.8], ['sbagliato', 6.3], ['sbagliato', 5.1], ['sbagliato', 3.9], ['sbagliato', 2.7], ['sbagliato', 1.5], ['sbagliato', 0.3], ['legge', 8.7], ['applausi', 8.8], ['arrivo', 9.8],
  ]))
})

it('ricaricata a metà show non risuona i passi già fatti', async () => {
  const { passo, svela, monta, unmount } = await apri()
  await passo('avvia_top5')
  await svela('gino')
  const prima = await accendi()
  unmount()
  expect(prima.close).toHaveBeenCalled()
  monta()
  await passano(0)
  await accendi()
  await passano(9)
  expect(nomi()).toEqual([])
})

it('«Indietro» e «Ricomincia» non suonano, e fermano ciò che stava suonando', async () => {
  const { passo, svela } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  await svela('gino')
  await passano(5)
  await svela('pina')
  expect(nomi()).toContain('primo')
  await passano(0.5)
  expect(tv.effetti().length).toBeGreaterThan(0)
  daCapo()
  await passo('indietro')
  await passano(1)
  expect(tv.effetti()).toEqual([])
  await passo('indietro')
  await passo('ricomincia')
  await passano(9)
  expect(nomi()).toEqual([])
})

it('dopo gli ultimi punti l’annuncio del vincitore, il rullo, poi il podio quando compare', async () => {
  const { passo, svela } = await apri()
  await accendi()
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  daCapo()
  await passano(12.4)
  expect(nomi()).toEqual([])
  await passano(0.3)
  expect(nomi()).toEqual(['vincitore'])
  await passano(3.6)
  expect(nomi()).toEqual(['vincitore', 'rullo'])
  expect(document.querySelector('.podio')).toBeNull()
  await passano(3.2)
  expect(nomi()).toEqual(['vincitore', 'rullo', 'podio'])
  expect(document.querySelector('.podio')).not.toBeNull()
  // «Indietro» ferma gli applausi; svelando di nuovo si risente tutto.
  daCapo()
  await passo('indietro')
  await passano(21)
  expect(altoparlanti[0]!.effetti()).toEqual([])
  expect(nomi()).toEqual([])
  await passo('mostra')
  await passano(21)
  expect(nomi().slice(-2)).toEqual(['rullo', 'podio'])
})

it.each([['durante il rullo', 18], ['durante gli applausi', 23]])(
  'a serata già salvata gli interruttori valgono ancora subito: %s', async (_caso, secondi) => {
    const { api, passo, svela, audio } = await apri()
    const tv = await accendi()
    await passo('avvia_top5')
    for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
    await passano(5)
    await act(() => api.salvaEdizione(ED))
    await passano(secondi - 5)
    expect(nomi()).toContain(secondi < 19 ? 'rullo' : 'podio')
    expect(tv.effetti().length).toBeGreaterThan(0)
    await audio(false, true)
    expect(tv.effetti()).toEqual([])
  },
)

it('«Indietro» prima del podio annulla anche il rullo', async () => {
  const { passo, svela } = await apri()
  await accendi()
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  await passano(5)
  await passo('indietro')
  daCapo()
  await passano(25)
  expect(nomi()).toEqual([])
})

it('aperta a show finito mostra il podio con la musica della festa, senza rifare gli applausi', async () => {
  const { passo, svela, monta, unmount } = await apri()
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  unmount()
  monta()
  await passano(0)
  const tv = await accendi()
  await passano(20)
  expect(nomi()).toEqual([])
  expect(tv.musica()).toHaveLength(1)
})

it('la musica: leggera a serata aperta, tesa durante lo show, zitta dal rullo, di festa dopo gli applausi', async () => {
  const { api, passo, svela } = await apri()
  const tv = await accendi()
  expect(tv.musica()).toHaveLength(1)
  const leggera = tv.musica()[0]
  await act(async () => api.avvisa())
  await passano(60)
  expect(tv.musica()).toEqual([leggera])
  await passo('avvia_top5')
  await passano(0)
  expect(tv.musica()).toHaveLength(1)
  expect(tv.musica()[0]).not.toBe(leggera)
  // Tornando indietro la prima è già pronta.
  const quanti = preparati.length
  await passo('indietro')
  await passano(0)
  expect(tv.musica()).toHaveLength(1)
  expect(preparati).toHaveLength(quanti)
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  await passano(15.5)
  expect(tv.musica()).toHaveLength(1)
  await passano(1)
  expect(tv.musica()).toEqual([])
  // Il podio compare 19 secondi dopo gli ultimi punti: per un po' ci sono solo gli applausi.
  await passano(5)
  expect(nomi()).toContain('podio')
  expect(tv.musica()).toEqual([])
  await passano(8)
  const festa = tv.musica()[0]
  expect(festa?.buffer?.length).toBe(FESTA_FINTA)
  screen.getByText(/Kevin MacLeod/)
  // Salvare la serata non la ferma: il podio è ancora lì.
  await act(() => api.salvaEdizione(ED))
  await passano(120)
  expect(tv.musica()).toEqual([festa])
  // «Musica» spenta la ferma.
  await act(() => api.impostaAudio(ED, { effetti: true, musica: false }))
  expect(tv.musica()).toEqual([])
  expect(screen.queryByText(/Kevin MacLeod/)).toBeNull()
})

it('dopo gli applausi la classifica complessiva: un suono per ogni punteggio, poi le righe che si spostano', async () => {
  const { api, passo, svela } = await apri()
  // Gino scende e Lia, che è alla prima volta, entra; Pina sale.
  api.stato.generale = [['gino', 80, 1], ['pina', 40, 2]].map(([persona, punteggio, posto]) => ({
    persona: String(persona), nome: '', punteggio: Number(punteggio), variazione: 0, posto: Number(posto), anni: [],
  }))
  await accendi()
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  await passano(19.4)
  daCapo()
  await passano(13.9)
  expect(nomi()).toEqual([])
  await passano(0.3)
  await passano(0)
  expect(suonati.sort(([, a], [, b]) => a - b)).toEqual([['sale', 2.5], ['sale', 3.3], ['scende', 4.1], ['arrivo', 5.7], ['primo', 6.7]])
  // Annullando l'ultimo passo sparisce e tace.
  await passo('indietro')
  expect(document.querySelector('.complessiva')).toBeNull()
  daCapo()
  await passano(30)
  expect(nomi()).toEqual([])
})

it('senza effetti non ci sono applausi: la musica della festa parte con il podio', async () => {
  const { passo, svela, audio } = await apri()
  const tv = await accendi()
  await audio(false, true)
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  await passano(20)
  expect(document.querySelector('.podio')).not.toBeNull()
  expect(tv.musica()[0]?.buffer?.length).toBe(FESTA_FINTA)
  // «Indietro» riporta la musica dello show.
  await passo('indietro')
  await passano(1)
  expect(tv.musica()).toHaveLength(1)
  expect(tv.musica()[0]!.buffer!.length).not.toBe(FESTA_FINTA)
})

it.each<Edizione['stato']>(['preparazione', 'conclusa'])('a edizione %s non c’è musica', async (stato) => {
  const { api } = await apri()
  const tv = await accendi()
  expect(tv.musica()).toHaveLength(1)
  api.stato.edizioni[0]!.stato = stato
  await act(async () => api.avvisa())
  expect(tv.musica()).toEqual([])
})

it('sotto un effetto la musica si abbassa, poi torna', async () => {
  const { passo } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  await passano(5)
  // Dal giro al suo volume, e da lì a quello comune a tutta la musica.
  const volume = () => tv.musica()[0]!.uscite[0]!.uscite[0]!.gain.meta(tv.currentTime)
  expect(volume()).toBe(1)
  await passo('scegli', 'gino')
  await passano(0.5)
  expect(volume()).toBeLessThan(0.5)
  await passano(6)
  expect(volume()).toBe(1)
})

it('«Effetti» spento: tace subito, anche a metà, e la musica resta', async () => {
  const { passo, svela, audio } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  await svela('gino')
  await passano(1)
  expect(tv.effetti().length).toBeGreaterThan(0)
  await audio(false, true)
  expect(tv.effetti()).toEqual([])
  expect(tv.musica()).toHaveLength(1)
  // Riacceso subito, il resto dei punti non torna.
  await audio(true, true)
  expect(tv.effetti()).toEqual([])
  await audio(false, true)
  daCapo()
  await svela('lia')
  await passano(9)
  expect(nomi()).toEqual([])
  // Riacceso, si sente dal passo dopo.
  await audio(true, true)
  await passano(5)
  expect(nomi()).toEqual([])
  await passo('scegli', 'pina')
  expect(nomi()).toEqual(ENTRA)
})

it('«Voce» e «Effetti» sono indipendenti: si sente l’una senza gli altri', async () => {
  const { passo, svela, audio } = await apri()
  const tv = await accendi()
  await audio(true, true, false)
  await passo('avvia_top5')
  daCapo()
  await passo('scegli', 'gino')
  expect(nomi()).toEqual(ENTRA.filter((n) => n !== 'annuncio' && n !== 'legge'))
  await audio(false, true, true)
  expect(tv.effetti()).toEqual([])
  await passo('mostra')
  daCapo()
  await passo('scegli', 'lia')
  expect(nomi()).toEqual(ENTRA.filter((n) => n === 'annuncio' || n === 'legge'))
  await passo('mostra')
  await svela('pina')
  daCapo()
  await passano(20)
  expect(nomi()).toEqual(['vincitore'])
})

it('«Musica» spenta: tace subito, gli effetti restano, e riaccesa torna', async () => {
  const { passo, audio } = await apri()
  const tv = await accendi()
  await audio(true, false)
  expect(tv.musica()).toEqual([])
  await passo('avvia_top5')
  await passo('scegli', 'gino')
  expect(nomi()).toEqual(['apertura', ...ENTRA])
  expect(tv.musica()).toEqual([])
  await audio(true, true)
  expect(tv.musica()).toHaveLength(1)
})

it('«Musica» spenta mentre una base sta già sfumando: tace subito anche quella', async () => {
  const { passo, svela, audio } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  // Al rullo la base dello show comincia a spegnersi piano.
  const base = tv.musica()[0]!
  await passano(17.3)
  expect(nomi()).toContain('rullo')
  const aperti = () => {
    const volumi = [base.uscite[0]!]
    while (volumi[0]!.uscite[0]?.tipo === 'volume') volumi.unshift(volumi[0]!.uscite[0])
    // Il primo dal giro è il suo, che sfuma; gli altri sono comuni a tutta la musica.
    return volumi.slice(0, -1).every((v) => v.gain.meta(tv.currentTime) > 0)
  }
  expect(aperti()).toBe(true)
  await audio(true, false)
  expect(aperti()).toBe(false)
})

it('se non riesce ad aprirsi del tutto non lascia aperto nulla, a ogni clic', async () => {
  await apri()
  vi.stubGlobal('AudioContext', class extends AltoparlantiFinti {
    override createConvolver = () => {
      throw new Error('memoria')
    }
  })
  for (let i = 0; i < 3; i++) fireEvent.click(pulsante()!)
  expect(altoparlanti).toHaveLength(3)
  for (const tv of altoparlanti) expect(tv.close).toHaveBeenCalledOnce()
})

it('con le animazioni ridotte i punti compaiono insieme, e così suonano', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { passo } = await apri()
  await accendi()
  await passo('avvia_top5')
  await passo('scegli', 'gino')
  daCapo()
  await passo('mostra')
  expect(suonati).toHaveLength(10)
  expect(Math.max(...suonati.map(([, tra]) => tra))).toBeLessThanOrEqual(0.5)
})

it('spenta e riaccesa mentre si prepara, la musica parte una volta sola', async () => {
  const { audio } = await apri()
  fireEvent.click(pulsante()!)
  await audio(true, false)
  await audio(true, true)
  await passano(1)
  expect(altoparlanti[0]!.musica()).toHaveLength(1)
})

it('con tutti e due spenti il pulsante non serve; riaccendendone uno torna', async () => {
  const { audio } = await apri()
  await audio(false, false)
  expect(pulsante()).toBeNull()
  await audio(true, false)
  expect(pulsante()).not.toBeNull()
})

it('a sospensione finita non suonano i passi fatti intanto', async () => {
  const { passo } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  daCapo()
  act(() => tv.passaA('suspended'))
  await passo('scegli', 'gino')
  await accendi()
  await passano(5)
  expect(nomi()).toEqual([])
})

it('per quante volte si ripetano, gli effetti finiti non restano attaccati', async () => {
  const { passo } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  await passano(8)
  daCapo()
  const collegati = () => tv.nodi.filter((n) => n.tipo === 'volume' && tv.siSente(n)).length
  const prima = collegati()
  for (let i = 0; i < 20; i++) {
    await passo('scegli', 'gino')
    await passano(14)
    await passo('indietro')
  }
  expect(nomi()).toHaveLength(20 * ENTRA.length)
  await passano(8)
  expect(collegati()).toBe(prima)
})

it('senza Web Audio, o se non si apre, la TV funziona in silenzio', async () => {
  vi.stubGlobal('AudioContext', class {
    constructor() {
      throw new Error('nessuna uscita')
    }
  })
  const { passo, unmount } = await apri()
  fireEvent.click(pulsante()!)
  await passo('avvia_top5')
  screen.getByRole('heading', { name: 'Chi apre la classifica?' })
  unmount()
  Reflect.deleteProperty(globalThis, 'AudioContext')
  const altra = await apri()
  expect(pulsante()).toBeNull()
  await altra.passo('avvia_top5')
  await altra.svela('gino')
  screen.getByText('12 punti')
})

it('se la musica non si riesce a preparare restano gli effetti', async () => {
  vi.stubGlobal('OfflineAudioContext', class {
    constructor() {
      throw new RangeError('memoria')
    }
  })
  const { passo } = await apri()
  const tv = await accendi()
  expect(tv.musica()).toEqual([])
  await passo('avvia_top5')
  await passo('scegli', 'gino')
  expect(nomi()).toEqual(['apertura', ...ENTRA])
})

it('il telefono di chi è a casa vede la stessa scena ma non suona e non ha il pulsante', async () => {
  const { passo, svela } = await apri({}, 'show')
  await passo('avvia_top5')
  for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  expect(pulsante()).toBeNull()
  await passano(20)
  expect(document.querySelector('.podio')).not.toBeNull()
  expect(altoparlanti).toEqual([])
  expect(nomi()).toEqual([])
})

it('se la regia ha fretta, i suoni delle nazioni che mancano si fermano', async () => {
  const { passo } = await apri()
  const tv = await accendi()
  await passo('avvia_top5')
  await passo('scegli', 'gino')
  await passano(3)
  const inProgramma = tv.effetti()
  expect(inProgramma.length).toBeGreaterThan(0)
  await passo('mostra')
  await passano(1)
  expect(inProgramma.filter((n) => tv.siSente(n))).toEqual([])
})

describe('il pubblico del podio', () => {
  const alPodio = async () => {
    const { passo, svela } = await apri()
    const tv = await accendi()
    await passo('avvia_top5')
    for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
    await passano(21)
    expect(nomi()).toContain('podio')
    return tv.nodi.map((n) => n.buffer)
  }
  const vera = { length: 1150, sampleRate: 100, numberOfChannels: 2 }
  beforeEach(() => void Object.assign(AltoparlantiFinti.prototype, { decodeAudioData: async () => vera }))
  afterEach(() => void Reflect.deleteProperty(AltoparlantiFinti.prototype, 'decodeAudioData'))

  it('è quello registrato', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(8))))
    expect(await alPodio()).toContain(vera)
  })
  it.each([
    ['non si scarica', async () => Promise.reject(new TypeError('rete'))],
    ['non c’è', async () => new Response('', { status: 404 })],
  ])('se %s ci sono gli applausi di riserva', async (_caso, rete) => {
    vi.stubGlobal('fetch', vi.fn(rete))
    const suonati = await alPodio()
    expect(suonati).not.toContain(vera)
    expect(suonati.some((b) => b?.length === 650)).toBe(true)
  })
})

describe('il presentatore', () => {
  beforeEach(() => void Object.assign(AltoparlantiFinti.prototype, {
    decodeAudioData: async (dati: ArrayBuffer) => ({ nome: new TextDecoder().decode(dati), length: 100, sampleRate: 100, numberOfChannels: 2 }),
  }))
  afterEach(() => void Reflect.deleteProperty(AltoparlantiFinti.prototype, 'decodeAudioData'))
  const conAnno = async (anno: number) => {
    vi.stubGlobal('fetch', vi.fn(async (da: string) => new Response(da)))
    const { passo, svela } = await apri({ anno })
    const tv = await accendi()
    await passo('avvia_top5')
    await passo('scegli', 'gino')
    const dette = () => tv.nodi.flatMap((n) => (n.buffer as unknown as { nome?: string })?.nome?.match(/voce\/en\/(.+)\.mp3/)?.[1] ?? [])
    const posti = dette()
    await passo('mostra')
    const punti = dette().slice(posti.length)
    for (const chi of ['lia', 'pina']) await svela(chi)
    await passano(13)
    return { posti, punti, vincitore: dette().at(-1) }
  }

  it('annuncia i sette posti con le nazioni, i punti presi, il totale e il vincitore dell’anno', async () => {
    expect(await conAnno(2026)).toEqual({ 
      posti: ['posto-1', 'paese-malta', 'posto-2', 'paese-belgium', 'posto-3', 'paese-iceland', 'posto-4', 'paese-albania', 'posto-5', 'paese-cyprus', 'posto-6', 'paese-norway', 'posto-7', 'paese-sweden'],
      punti: ['punti-12', 'punti-12'], vincitore: 'vincitore-2026',
    })
  })
  it('un anno senza la sua frase usa quella che non lo dice', async () => {
    expect((await conAnno(2050)).vincitore).toBe('vincitore')
  })
})

describe('con il gioco dei piatti', () => {
  const opzioni = ['Menta', 'Curry', 'Anice', 'Aneto', 'Timo'].map((testo, i) => ({ id: `o${i}`, testo }))
  const piatto = (n: number) => ({
    id: `p${n}`, ordine: n, nome: `Piatto ${n}`, ingredienti: ['Riso'], allergeni: 'nessuno', immagine: null, giusta: 'o0',
    opzioni,
  })
  // Lia indovina il primo piatto, il secondo nessuno: Lia 12 + 50, Pina 52, Gino 12. Si uniscono Lia, Gino e Pina.
  const conPiatti = (edizione: Partial<Edizione> = {}) => apri({ piatti_esclusa: false, punti_piatto: 50, ...edizione }, 'tv', {
    piatti: { [ED]: [piatto(1), piatto(2)] },
    risposte: { [ED]: { lia: { p1: 'o0', p2: 'o1' }, gino: { p1: 'o1' }, pina: { p2: 'o2' } } },
  })
  type Tv = Awaited<ReturnType<typeof conPiatti>>
  const eurovision = async ({ passo, svela }: Tv) => {
    await passo('avvia_top5')
    for (const chi of ['gino', 'lia', 'pina']) await svela(chi)
  }
  const fai = async ({ passo }: Tv, ...azioni: AzioneShow[]) => {
    for (const azione of azioni) await passo(azione)
  }
  const TUTTI_I_PIATTI: AzioneShow[] = ['avvia_piatti', 'piatto', 'svela', 'piatto', 'svela']
  const laFesta = (tv: AltoparlantiFinti) => tv.musica().map((n) => n.buffer?.length === FESTA_FINTA)

  it('ogni passo ha i suoi suoni, una volta sola, con la musica dello show', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    const passi: [AzioneShow, [Suono, number][]][] = [
      ['avvia_piatti', [['apertura', 0]]],
      ['piatto', [['chiamata', 0]]],
      ['svela', [['giusto', 0], ['applausi', 0.6]]],
      ['piatto', [['chiamata', 0]]],
      ['svela', [['sbagliato', 0]]],
    ]
    for (const [azione, attesi] of passi) {
      daCapo()
      await pagina.passo(azione)
      await act(async () => pagina.api.avvisa())
      await passano(10)
      expect(suonati).toEqual(attesi)
      expect(laFesta(tv)).toEqual([false])
    }
  })

  it('dal podio Eurovision, avviando i piatti o l’unione torna la musica dello show', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await passano(32)
    expect(laFesta(tv)).toEqual([true])
    await pagina.passo('avvia_piatti')
    // Il tempo di sfumare.
    await passano(8)
    expect(laFesta(tv)).toEqual([false])
    cleanup()

    const altra = await conPiatti()
    await fai(altra, ...TUTTI_I_PIATTI)
    const nuova = await accendi()
    await eurovision(altra)
    await passano(32)
    expect(nomi().filter((n) => n === 'vincitore')).toHaveLength(2)
    expect(laFesta(nuova)).toEqual([true])
    daCapo()
    await altra.passo('avvia_finale')
    await passano(8)
    expect(nomi()).toEqual(['apertura'])
    expect(laFesta(nuova)).toEqual([false])
  })

  it.each<[string, (pagina: Tv) => Promise<void>]>([
    ['spegnendo il gioco a metà', async (p) => {
      await fai(p, 'avvia_piatti', 'piatto', 'svela')
      await passano(5)
      daCapo()
      await act(() => p.api.escludiGioco(ED, 'piatti', true))
    }],
    ['spegnendo il gioco finito', async (p) => {
      await fai(p, ...TUTTI_I_PIATTI)
      await passano(10)
      daCapo()
      await act(() => p.api.escludiGioco(ED, 'piatti', true))
    }],
    ['con «Indietro» dall’avvio dei piatti', async (p) => {
      await p.passo('avvia_piatti')
      await passano(5)
      daCapo()
      await p.passo('indietro')
    }],
  ])('%s torna il podio Eurovision con la musica della festa, senza rifare vincitore, rullo e applausi', async (_caso, torna) => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await passano(32)
    expect(nomi()).toContain('vincitore')
    await torna(pagina)
    await passano(8)
    expect(document.querySelector('.podio')).not.toBeNull()
    expect(laFesta(tv)).toEqual([true])
    await passano(40)
    expect(nomi()).toEqual([])
  })

  it('spento a metà e riacceso dal podio Eurovision: si torna al piatto in silenzio, con la musica dello show', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await fai(pagina, 'avvia_piatti', 'piatto', 'svela', 'piatto')
    await act(() => pagina.api.escludiGioco(ED, 'piatti', true))
    await passano(12)
    expect(document.querySelector('.podio')).not.toBeNull()
    expect(laFesta(tv)).toEqual([true])
    daCapo()
    await act(() => pagina.api.escludiGioco(ED, 'piatti', false))
    await passano(12)
    screen.getByRole('heading', { name: 'Piatto 2' })
    expect(laFesta(tv)).toEqual([false])
    expect(nomi()).toEqual([])
  })

  it('l’unione: chi si sposta, poi il rullo e il podio della serata, senza il vincitore dell’Eurovision', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await fai(pagina, ...TUTTI_I_PIATTI, 'avvia_finale')
    await passano(8)
    daCapo()
    await pagina.passo('prossimo')
    expect(suonati).toEqual([['sale', 0], ['arrivo', 2]])
    await act(async () => pagina.api.avvisa())
    await passano(5)
    await pagina.passo('prossimo')
    await passano(5)
    daCapo()
    await pagina.passo('prossimo')
    // La sua riga è già seconda da quando Lia l'ha superata: adesso non si muove.
    expect(suonati).toEqual([['scende', 0]])
    expect(laFesta(tv)).toEqual([false])
    daCapo()
    await passano(4.7)
    expect(nomi()).toEqual([])
    await passano(0.2)
    expect(nomi()).toEqual(['rullo'])
    expect(document.querySelector('.podio')).toBeNull()
    await passano(3.2)
    expect(nomi()).toEqual(['rullo', 'podio'])
    expect(document.querySelector('.podio')).not.toBeNull()
    await passano(12)
    expect(laFesta(tv)).toEqual([true])
    // Salvare la serata non la ferma e non rifà nulla.
    await act(() => pagina.api.salvaEdizione(ED))
    await passano(40)
    expect(laFesta(tv)).toEqual([true])
    expect(nomi()).toEqual(['rullo', 'podio'])
  })

  it('«Indietro» prima del podio della serata annulla il rullo; rifatto l’ultimo passo si risente tutto', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await fai(pagina, ...TUTTI_I_PIATTI, 'avvia_finale', 'prossimo', 'prossimo', 'prossimo')
    await passano(4)
    daCapo()
    await pagina.passo('indietro')
    await passano(20)
    expect(nomi()).toEqual([])
    expect(laFesta(tv)).toEqual([false])
    await pagina.passo('prossimo')
    await passano(8.1)
    expect(nomi()).toEqual(['scende', 'rullo', 'podio'])
  })

  it('l’arrivo che deve ancora suonare si ferma con il passo dopo e con «Indietro»', async () => {
    const pagina = await conPiatti()
    const tv = await accendi()
    await eurovision(pagina)
    await fai(pagina, ...TUTTI_I_PIATTI, 'avvia_finale')
    await passano(8)
    expect(tv.effetti()).toEqual([])
    for (const poi of ['prossimo', 'indietro'] as const) {
      await pagina.passo('prossimo')
      await passano(1)
      const inProgramma = tv.effetti()
      expect(inProgramma.length).toBeGreaterThan(0)
      await pagina.passo(poi)
      await passano(0.5)
      expect(inProgramma.filter((n) => tv.siSente(n))).toEqual([])
    }
  })

  it('aperta a classifiche unite c’è subito la musica della festa, senza applausi', async () => {
    const pagina = await conPiatti({ top5_esclusa: true })
    await fai(pagina, ...TUTTI_I_PIATTI, 'avvia_finale', 'prossimo', 'prossimo', 'prossimo')
    pagina.unmount()
    pagina.monta()
    await passano(0)
    const tv = await accendi()
    await passano(20)
    expect(nomi()).toEqual([])
    expect(laFesta(tv)).toEqual([true])
  })

  describe('giocati prima dello show Eurovision', () => {
    /** Uno alla volta: in un solo act la pagina si ridisegnerebbe soltanto alla fine. */
    const aPassi = async (secondi: number) => {
      for (let i = 0; i < secondi; i++) await passano(1)
    }
    const attesa = () => document.querySelector('.vigilia')
    const graduatoria = () => screen.queryByRole('heading', { name: 'La classifica dei piatti' })
    const brano = (tv: AltoparlantiFinti) => tv.musica().map((n) => n.buffer)
    const FINO_ALL_ATTESA = (ULTIMO_PIATTO + CLASSIFICA_PIATTI) / 1000

    it('dopo un minuto di classifica la TV torna all’attesa con la sua musica, senza risalutare nessuno', async () => {
      const pagina = await conPiatti()
      const tv = await accendi()
      const leggera = brano(tv)
      expect(attesa()).not.toBeNull()
      await fai(pagina, ...TUTTI_I_PIATTI)
      await aPassi(ULTIMO_PIATTO / 1000)
      expect(graduatoria()).not.toBeNull()
      // Una rilettura uguale non fa ripartire il minuto.
      await aPassi(30)
      await act(async () => pagina.api.avvisa())
      await aPassi(CLASSIFICA_PIATTI / 1000 - 31)
      expect(graduatoria()).not.toBeNull()
      expect(brano(tv)).not.toEqual(leggera)
      daCapo()
      await aPassi(1)
      expect(graduatoria()).toBeNull()
      expect(attesa()).not.toBeNull()
      screen.getByRole('list', { name: 'Chi partecipa' })
      expect(document.body.textContent).not.toContain('Ciao')
      await aPassi(8)
      expect(brano(tv)).toEqual(leggera)
      expect(nomi()).toEqual([])

      await pagina.passo('avvia_top5')
      screen.getByRole('heading', { name: 'Chi apre la classifica?' })
      expect(nomi()).toEqual(['apertura'])
      await aPassi(8)
      expect(brano(tv)).toHaveLength(1)
      expect(brano(tv)).not.toEqual(leggera)
      // Annullato l'avvio si torna dov'era.
      await pagina.passo('indietro')
      expect(attesa()).not.toBeNull()
      await aPassi(8)
      expect(brano(tv)).toEqual(leggera)
    })

    it('aperta a piatti finiti è subito in attesa, con la sua musica', async () => {
      const pagina = await conPiatti()
      const leggera = brano(await accendi())
      await fai(pagina, ...TUTTI_I_PIATTI)
      pagina.unmount()
      pagina.monta()
      await passano(0)
      expect(attesa()).not.toBeNull()
      expect(graduatoria()).toBeNull()
      const tv = await accendi()
      expect(brano(tv).map((b) => b?.length)).toEqual(leggera.map((b) => b?.length))
      expect(nomi().filter((n) => n === 'sbagliato')).toHaveLength(1)
    })

    it('«Indietro» riporta al piatto, dalla classifica e dall’attesa, e il minuto riparte da capo', async () => {
      const pagina = await conPiatti()
      await fai(pagina, ...TUTTI_I_PIATTI)
      await aPassi(20)
      expect(graduatoria()).not.toBeNull()
      await pagina.passo('indietro')
      await aPassi(FINO_ALL_ATTESA)
      screen.getByRole('heading', { name: 'Piatto 2' })
      await pagina.passo('svela')
      await aPassi(FINO_ALL_ATTESA - 1)
      expect(graduatoria()).not.toBeNull()
      await aPassi(1)
      expect(attesa()).not.toBeNull()
      await pagina.passo('indietro')
      screen.getByRole('heading', { name: 'Piatto 2' })
    })

    it('lo show Eurovision si avvia anche dalla classifica', async () => {
      const pagina = await conPiatti()
      await fai(pagina, ...TUTTI_I_PIATTI)
      await aPassi(20)
      await pagina.passo('avvia_top5')
      await aPassi(FINO_ALL_ATTESA)
      screen.getByRole('heading', { name: 'Chi apre la classifica?' })
    })

    it('l’ultimo ingrediente svelato non aspetta le letture della schermata d’attesa', async () => {
      const pagina = await conPiatti()
      await fai(pagina, 'avvia_piatti', 'piatto', 'svela', 'piatto')
      const spia = vi.spyOn(pagina.api, 'statoSerata').mockReturnValue(new Promise(() => {}))
      await pagina.passo('svela')
      screen.getByText("Nessuno l'ha indovinato!")
      spia.mockRestore()
    })

    it.each<[string, Partial<Edizione>, boolean]>([
      ['se lo show Eurovision c’è già stato', {}, true],
      ['se quest’anno lo show Eurovision non c’è', { top5_esclusa: true }, false],
    ])('%s la classifica resta fino all’unione', async (_caso, edizione, dopoLoShow) => {
      const pagina = await conPiatti(edizione)
      const tv = await accendi()
      const leggera = brano(tv)
      if (dopoLoShow) await eurovision(pagina)
      await fai(pagina, ...TUTTI_I_PIATTI)
      await aPassi(FINO_ALL_ATTESA + 10)
      expect(graduatoria()).not.toBeNull()
      expect(brano(tv)).toHaveLength(1)
      expect(brano(tv)).not.toEqual(leggera)
    })
  })
})
