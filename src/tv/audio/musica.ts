import { accordo, campana, creaRiverbero, creaRumore, creaSala, filtro, soffio, tamburo, tono, nota, type Banco } from './strumenti'

// Le due basi, composte per questo sito. Ognuna è un giro che ricomincia da capo senza stacco; si prepara una volta
// sola e poi si ripete, così in ore di festa non si accumula nulla.

export type Base = 'vigilia' | 'show'

interface Brano {
  /** Quanto dura un battito, in secondi. */
  battito: number
  battute: number
  volume: number
  /** Scrive la battuta `i`, che comincia a `da` secondi. */
  scrivi: (b: Banco, i: number, da: number) => void
}

/** Basso e accordo di ogni battuta: due frasi da otto, poi la prima con un altro finale. */
const FRASE_A: [number, number[]][] = [
  [41, [57, 60, 64, 67]], [45, [55, 60, 64, 67]], [38, [57, 60, 64, 65]], [46, [57, 60, 62, 65]],
  [43, [58, 62, 65, 69]], [48, [58, 62, 65, 69]], [41, [57, 60, 64, 67]], [48, [58, 62, 64, 69]],
]
const FRASE_B: [number, number[]][] = [
  [46, [57, 60, 62, 65]], [45, [55, 60, 64, 67]], [43, [58, 62, 65, 69]], [38, [57, 60, 64, 65]],
  [46, [57, 60, 62, 65]], [45, [55, 60, 64, 67]], [43, [58, 62, 65, 69]], [48, [58, 62, 65, 67]],
]
/** Poche note, con molto respiro: battuta, battito, nota. */
const CANTO: [number, number, number][] = [
  [0, 1.5, 76], [0, 2.5, 79], [1, 1, 72], [2, 2.5, 77], [2, 3.5, 76], [3, 1, 74],
  [4, 1.5, 69], [4, 2.5, 74], [5, 0.5, 77], [6, 2.5, 72], [6, 3.5, 74], [7, 1, 76],
  [8, 0.5, 81], [8, 2, 77], [9, 0.5, 79], [9, 2.5, 76], [10, 1, 74], [10, 3.5, 77], [11, 1.5, 76],
  [12, 0.5, 74], [12, 2, 77], [13, 0.5, 76], [13, 2.5, 72], [14, 1.5, 70], [15, 1, 74],
  [16, 2.5, 79], [17, 1, 76], [18, 1.5, 77], [18, 3.5, 72], [20, 2.5, 74], [21, 1, 77], [21, 2.5, 74], [22, 1.5, 72],
]

const VIGILIA: Brano = {
  battito: 60 / 100,
  battute: 24,
  volume: 0.5,
  scrivi(b, i, da) {
    const a = (quale: number) => da + quale * VIGILIA.battito
    const [basso, note] = [...FRASE_A, ...FRASE_B, ...FRASE_A][i]!
    accordo(b, a(0), note, 1100, { vol: 0.013, attacco: 0.5, tiene: 1.3, cala: 0.4, eco: 0.5 })
    // Il piano elettrico: sul battere e, più piano, in levare.
    for (const [quando, vol] of [[0, 0.055], [1.5, 0.04], [i % 2 ? 3 : 2.5, 0.034]] as const) {
      note.forEach((n, k) => campana(b, a(quando) + k * 0.012, n, { vol, cala: 0.32, eco: 0.35, lato: (k - 1.5) / 4 }, 0.6))
    }
    for (const [quando, n, vol] of [[0, basso, 0.1], [1.5, basso, 0.06], [2.5, basso + 7, 0.065], [3.5, basso + 12, 0.05]] as const) {
      tono(b, a(quando), nota(n), { vol, attacco: 0.012, tiene: 0.12, cala: 0.11 })
      // Con la sua ottava si sente anche dagli altoparlanti piccoli.
      tono(b, a(quando), nota(n + 12), { vol: vol * 0.6, attacco: 0.012, tiene: 0.08, cala: 0.09 })
    }
    for (const quando of [0, 2]) tamburo(b, a(quando), 120, 55, { vol: 0.09, cala: 0.06 })
    for (const quando of [1, 3]) soffio(b, a(quando), 'bandpass', 1900, { vol: 0.07, attacco: 0.004, cala: 0.045, eco: 0.35 })
    for (let k = 0; k < 8; k++) {
      soffio(b, a(k / 2), 'bandpass', 4200, { vol: k % 2 ? 0.03 : 0.015, attacco: 0.012, cala: 0.02, lato: 0.35 })
    }
    for (const [battuta, quando, n] of CANTO) {
      if (battuta === i) campana(b, a(quando), n, { vol: 0.065, attacco: 0.008, cala: 0.5, eco: 0.8, lato: -0.25 }, 0.4)
    }
  },
}

/** Ogni accordo dura due battute, sopra un re che non si muove mai. */
const TENSIONE = [
  [53, 57, 64], [53, 58, 62], [55, 58, 64], [55, 57, 64],
  [53, 57, 60], [53, 58, 62], [55, 58, 62], [55, 61, 64],
]

const SHOW: Brano = {
  battito: 60 / 84,
  battute: 16,
  volume: 0.55,
  scrivi(b, i, da) {
    const a = (quale: number) => da + quale * SHOW.battito
    if (i % 2 === 0) {
      const note = TENSIONE[i / 2]!
      accordo(b, a(0), note, 1100, { vol: 0.034, attacco: 1.4, tiene: 2.6, cala: 0.5, eco: 0.6 })
      tono(b, a(0), nota(38), { vol: 0.035, attacco: 0.8, tiene: 3.6, cala: 0.4 })
      // Una luce lontana, sempre in un punto diverso della battuta.
      campana(b, a(2.5 + (i % 8) / 4), note[2]! + 12, { vol: 0.045, attacco: 0.01, cala: 0.6, eco: 1, lato: i % 4 ? 0.4 : -0.4 }, 0.4)
      campana(b, a(5 + (i % 3) / 2), note[1]! + 24, { vol: 0.03, attacco: 0.01, cala: 0.6, eco: 1, lato: i % 4 ? -0.4 : 0.4 }, 0.4)
    }
    // Il cuore che batte.
    tamburo(b, a(0), 95, 52, { vol: 0.12, cala: 0.08, eco: 0.15 })
    tamburo(b, a(0.42), 88, 50, { vol: 0.07, cala: 0.08, eco: 0.15 })
    // Il re ripetuto cresce e torna indietro ogni quattro battute.
    for (let k = 0; k < 8; k++) {
      const onda = 0.65 + 0.35 * Math.sin((2 * Math.PI * (i * 8 + k)) / 32)
      const n = k === 7 && i % 2 ? 48 : 50
      campana(b, a(k / 2), n, { vol: 0.08 * onda * (k % 2 ? 0.7 : 1), attacco: 0.008, cala: 0.09, eco: 0.2, lato: k % 2 ? 0.2 : -0.2 }, 1)
    }
    for (const quando of [1, 3]) soffio(b, a(quando), 'bandpass', 2600, { vol: 0.035, attacco: 0.003, cala: 0.018, eco: 0.5, lato: 0.3 })
  },
}

const BRANI: Record<Base, Brano> = { vigilia: VIGILIA, show: SHOW }

/** Quante battute si preparano alla volta: tutte insieme il browser ci metterebbe dieci volte tanto. */
const INSIEME = 2
/** Campioni al secondo: sopra i 5500 Hz qui non c'è nulla, quindi bastano, in metà tempo e metà memoria. */
const FREQUENZA = 24_000
/** Quanto possono risuonare le ultime note, in secondi. */
const CODA = 5

/** Suona la base in anticipo, fuori dal tempo vero, e la restituisce pronta da ripetere. */
export async function preparaBase(base: Base): Promise<AudioBuffer> {
  const { battito, battute, volume, scrivi } = BRANI[base]
  const battuta = battito * 4
  const giro = new AudioBuffer({ length: Math.round(battuta * battute * FREQUENZA), numberOfChannels: 2, sampleRate: FREQUENZA })
  let materiali: { rumore: AudioBuffer; riverbero: AudioBuffer } | undefined
  for (let prima = 0; prima < battute; prima += INSIEME) {
    const ctx = new OfflineAudioContext(2, Math.ceil((battuta * INSIEME + CODA) * FREQUENZA), FREQUENZA)
    const uscita = ctx.createGain()
    uscita.gain.value = volume
    materiali ??= { rumore: creaRumore(ctx), riverbero: creaRiverbero(ctx) }
    const sala = creaSala(ctx, materiali.riverbero)
    const banco: Banco = { ctx, uscita, eco: sala, rumore: materiali.rumore }
    sala.connect(uscita).connect(filtro(banco, 'lowpass', 5500)).connect(ctx.destination)
    for (let i = 0; i < INSIEME; i++) scrivi(banco, prima + i, i * battuta)
    aggiungi(giro, await ctx.startRendering(), Math.round(prima * battuta * FREQUENZA))
  }
  return giro
}

/** Somma un pezzo al giro. Ciò che va oltre la fine torna all'inizio: ricominciando non si sente nessuno stacco. */
function aggiungi(giro: AudioBuffer, pezzo: AudioBuffer, da: number) {
  for (let c = 0; c < giro.numberOfChannels; c++) {
    const a = giro.getChannelData(c)
    pezzo.getChannelData(c).forEach((v, i) => (a[(da + i) % a.length]! += v))
  }
}
