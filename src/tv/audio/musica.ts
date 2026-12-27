import { accordo, campana, creaRiverbero, creaRumore, creaSala, filtro, soffio, tamburo, tono, nota, type Banco } from './strumenti'

// Le tre basi, scritte per questo sito; quella della festa riprende un tema del Seicento, libero da diritti. Ognuna è un giro che ricomincia da capo senza stacco; si prepara una volta
// sola e poi si ripete, così in ore di festa non si accumula nulla.

export type Base = 'vigilia' | 'show' | 'festa'

interface Brano {
  /** Quanto dura un battito, in secondi. */
  battito: number
  battute: number
  volume: number
  /** Sopra questi hertz non resta nulla. */
  luce: number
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
  luce: 5500,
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

/** Il basso di ogni coppia di battute: scende, e alla fine resta sospeso su un la che vuole tornare a re. */
const DISCESA = [38, 38, 34, 34, 31, 31, 33, 33]
/** Le note tenute sopra: ogni giro stringe di più. */
const TENSIONE = [
  [50, 57, 62], [50, 57, 65], [50, 58, 65], [53, 58, 64],
  [50, 58, 67], [51, 58, 67], [49, 57, 67], [49, 58, 67],
]
/** Gli archi che corrono: di quanto salgono, a ogni sedicesimo, sopra il basso dell'accordo. */
const CORSA = [0, 0, 12, 0, 0, 13, 0, 12, 0, 0, 15, 0, 0, 13, 12, 13]

const SHOW: Brano = {
  battito: 60 / 116,
  battute: 16,
  volume: 0.62,
  luce: 5500,
  scrivi(b, i, da) {
    const a = (quale: number) => da + quale * SHOW.battito
    const coppia = Math.floor(i / 2)
    const basso = DISCESA[coppia]!
    // Ogni otto battute si carica da capo: da 0 a 1.
    const carica = (i % 8) / 7
    const ultima = i % 8 === 7
    if (i % 2 === 0) {
      const note = TENSIONE[coppia]!
      accordo(b, a(0), note, 1300 + 900 * carica, { vol: 0.026 + 0.014 * carica, attacco: 1.2, tiene: 2.2, cala: 0.35, eco: 0.6 })
      // Un colpo di ottoni bassi, come nelle anteprime dei film.
      accordo(b, a(0), [basso, basso + 7, basso + 12], 900, { vol: 0.075, attacco: 0.03, tiene: 0.5, cala: 0.5, eco: 0.7 })
      tamburo(b, a(0), 110, 40, { vol: 0.4, cala: 0.3, eco: 0.5 })
      tono(b, a(0), nota(basso), { vol: 0.1, attacco: 0.05, tiene: 3.2, cala: 0.3 })
    }
    for (let k = 0; k < 16; k++) {
      // Nell'ultimo quarto prima di ricominciare il fiato si ferma.
      if (ultima && k >= 14) continue
      const n = basso + 12 + CORSA[k]!
      const forza = (k % 4 === 0 ? 1 : 0.62) * (0.7 + 0.5 * carica)
      accordo(b, a(k / 4), [n], 2400, { vol: 0.075 * forza, attacco: 0.006, tiene: 0.03, cala: 0.035, eco: 0.25, lato: k % 2 ? 0.25 : -0.25 })
    }
    // Il cuore che batte, sempre più fitto.
    for (const quando of carica > 0.5 ? [0, 0.5, 2, 2.5] : [0, 0.5]) {
      tamburo(b, a(quando), 100, 48, { vol: quando % 1 ? 0.17 : 0.27, cala: 0.09, eco: 0.2 })
    }
    // L'orologio.
    for (let k = 0; k < 8; k++) {
      soffio(b, a(k / 2), 'bandpass', k % 2 ? 3400 : 4300, { vol: 0.09, attacco: 0.002, cala: 0.012, eco: 0.4, lato: k % 2 ? 0.4 : -0.4 }, { q: 4 })
    }
    if (i % 8 === 6) {
      soffio(b, a(0), 'bandpass', 300, { vol: 0.13, attacco: 7.2 * SHOW.battito, cala: 0.05, eco: 0.4 }, { a: 4200, durante: 7.2 * SHOW.battito })
    }
    if (ultima) {
      for (let k = 0; k < 14; k++) tamburo(b, a(k / 4), 150, 72, { vol: 0.08 + 0.2 * (k / 14) ** 2, cala: 0.05, eco: 0.3 })
    }
  },
}

/**
 * Il preludio del «Te Deum» di Charpentier (1690 circa), la sigla dell'Eurovisione: per ogni battuta battito, nota,
 * durata. Qui è in fa; la prima nota sta nella battuta che precede.
 */
const TEMA: [number, number, number][][] = [
  [[0, 77, 1], [1, 77, 0.5], [1.5, 79, 0.5], [2, 81, 1], [3, 77, 1]],
  [[0, 84, 2], [2, 81, 1.5], [3.5, 81, 0.5]],
  [[0, 82, 1], [1, 84, 0.5], [1.5, 82, 0.5], [2, 81, 0.5], [2.5, 82, 0.5], [3, 84, 1]],
  [[0, 79, 0.5], [0.5, 77, 0.5], [1, 79, 0.5], [1.5, 81, 0.5], [2, 79, 1], [3, 72, 1]],
  [[0, 77, 1], [1, 77, 0.5], [1.5, 79, 0.5], [2, 81, 1], [3, 77, 1]],
  [[0, 84, 2], [2, 81, 1.5], [3.5, 81, 0.5]],
  [[0, 82, 0.5], [0.5, 84, 0.5], [1, 81, 0.5], [1.5, 82, 0.5], [2, 79, 1.5], [3.5, 77, 0.5]],
  [[0, 77, 2.5]],
]
/** Il ritornello, nostro, che gli risponde. L'ultima battuta è tutta del rullante. */
const RITORNELLO: [number, number, number][][] = [
  [[0, 81, 0.5], [0.75, 81, 0.5], [1.5, 79, 0.4], [2, 77, 0.8], [3, 74, 0.8]],
  [[0, 77, 0.5], [0.75, 77, 0.5], [1.5, 79, 0.8], [2.5, 77, 1]],
  [[0, 84, 0.5], [0.75, 84, 0.5], [1.5, 81, 0.4], [2, 79, 0.8], [3, 77, 0.8]],
  [[0, 79, 0.5], [0.75, 79, 0.5], [1.5, 81, 0.8], [2.5, 79, 0.6], [3.25, 76, 0.5]],
  [[0, 81, 0.5], [0.75, 81, 0.5], [1.5, 79, 0.4], [2, 77, 0.8], [3, 74, 0.8]],
  [[0, 77, 0.5], [0.75, 77, 0.5], [1.5, 79, 0.4], [2, 81, 0.8], [3, 82, 0.8]],
  [[0, 84, 0.5], [0.75, 86, 0.5], [1.5, 84, 0.4], [2, 81, 0.8], [3, 79, 0.8]],
  [],
]
const [FA, SIB, DO, RE_MINORE] = [[41, 65, 69, 72], [46, 65, 70, 74], [48, 64, 67, 72], [38, 65, 69, 74]]
/** Gli accordi, un basso e tre note, uno per battito. */
const SOTTO_IL_TEMA = [
  [FA, FA, FA, FA], [DO, DO, FA, FA], [SIB, SIB, FA, FA], [DO, DO, DO, DO],
  [FA, FA, FA, FA], [DO, DO, FA, FA], [SIB, FA, DO, DO], [FA, FA, FA, FA],
]
const SOTTO_IL_RITORNELLO = [RE_MINORE, SIB, FA, DO, RE_MINORE, SIB, FA, DO].map((a) => [a, a, a, a])

/** Tema e ritornello, poi di nuovo un tono sopra: il cambio di tonalità che all'Eurovision non manca mai. */
const FESTA: Brano = {
  battito: 60 / 128,
  battute: 32,
  volume: 0.6,
  luce: 9000,
  scrivi(b, i, da) {
    const a = (quale: number) => da + quale * FESTA.battito
    const k = i % 8
    const ritornello = i % 16 >= 8
    const lancio = ritornello && k === 7
    const su = i < 16 ? 0 : 2
    // Chi lancia sta già nella tonalità che arriva: un tono sopra, o di nuovo quella di prima.
    const mio = lancio ? 2 - su : su
    const accordi = (ritornello ? SOTTO_IL_RITORNELLO : SOTTO_IL_TEMA)[k]!

    for (let q = 0; q < 4; q++) {
      const [basso, ...note] = accordi[q]!.map((n) => n + mio)
      tamburo(b, a(q), 160, 48, { vol: 0.42, cala: 0.075 })
      soffio(b, a(q), 'bandpass', 3000, { vol: 0.05, attacco: 0.001, cala: 0.006 })
      // Il basso salta d'ottava, come nella disco.
      for (const [quando, n, vol] of [[q, basso!, 0.08], [q + 0.5, basso! + 12, 0.1]] as const) {
        accordo(b, a(quando), [n], 1100, { vol, attacco: 0.006, tiene: 0.12, cala: 0.035 })
        tono(b, a(quando), nota(n), { vol: vol * 0.9, attacco: 0.006, tiene: 0.12, cala: 0.035 })
      }
      accordo(b, a(q + 0.5), note, 3200, { vol: 0.042, attacco: 0.005, tiene: 0.07, cala: 0.04, eco: 0.3, lato: 0.2 })
      soffio(b, a(q + 0.5), 'highpass', 6000, { vol: 0.14, attacco: 0.002, cala: 0.035, lato: 0.25 })
      for (const s of [0.25, 0.75]) soffio(b, a(q + s), 'highpass', 7000, { vol: 0.05, attacco: 0.004, cala: 0.012, lato: -0.35 })
      // Le mani: tre schiocchi vicinissimi.
      if (q % 2) [0, 0.011, 0.023].forEach((t) => soffio(b, a(q) + t, 'bandpass', 1500, { vol: 0.2, attacco: 0.001, cala: t > 0.02 ? 0.05 : 0.005, eco: 0.35 }))
    }
    if (k === 0) soffio(b, a(0), 'highpass', 4500, { vol: 0.12, attacco: 0.003, cala: 0.4, eco: 0.4 })

    const canto = (ritornello ? RITORNELLO : TEMA)[k]!.map(([q, n, dura]) => [q, n + mio, dura] as const)
    // La nota che porta al tema.
    if (lancio) canto.push([3, 72 + mio, 1])
    for (const [q, n, dura] of canto) {
      const tiene = dura * FESTA.battito * 0.7
      if (ritornello && !lancio) {
        accordo(b, a(q), [n - 12, n], 3600, { vol: 0.06, attacco: 0.008, tiene, cala: 0.05, eco: 0.4, lato: -0.15 })
        campana(b, a(q), n, { vol: 0.09, cala: 0.16, eco: 0.4 }, 0.9)
      } else {
        // Le trombe, e la seconda volta anche le campane sopra.
        accordo(b, a(q), [n - 12, n], 4200, { vol: 0.08, attacco: 0.014, tiene, cala: 0.05, eco: 0.4 })
        if (su) campana(b, a(q), n + 12, { vol: 0.05, cala: 0.2, eco: 0.6, lato: 0.3 }, 0.8)
      }
    }
    // Nel ritornello un arpeggio che luccica in fondo.
    if (ritornello) {
      for (let s = 0; s < 16; s++) {
        const n = accordi[0]![1 + (s % 3)]! + mio + 12
        campana(b, a(s / 4), n, { vol: 0.022, cala: 0.07, eco: 0.5, lato: s % 2 ? 0.5 : -0.5 }, 0.5)
      }
    }
    if (lancio) {
      for (let s = 0; s < 14; s++) soffio(b, a(s / 4), 'bandpass', 1900, { vol: 0.05 + 0.16 * (s / 14) ** 2, attacco: 0.001, cala: 0.03, eco: 0.25 })
      soffio(b, a(0), 'bandpass', 500, { vol: 0.12, attacco: 3.6 * FESTA.battito, cala: 0.04, eco: 0.4 }, { a: 6000, durante: 3.6 * FESTA.battito })
    }
  },
}

const BRANI: Record<Base, Brano> = { vigilia: VIGILIA, show: SHOW, festa: FESTA }

/** Quante battute si preparano alla volta: tutte insieme il browser ci metterebbe dieci volte tanto. */
const INSIEME = 2
/** Campioni al secondo: di molto acuto qui non c'è nulla, quindi bastano, in metà tempo e metà memoria. */
const FREQUENZA = 24_000
/** Quanto possono risuonare le ultime note, in secondi. */
const CODA = 5

/** Suona la base in anticipo, fuori dal tempo vero, e la restituisce pronta da ripetere. */
export async function preparaBase(base: Base): Promise<AudioBuffer> {
  const { battito, battute, volume, luce, scrivi } = BRANI[base]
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
    sala.connect(uscita).connect(filtro(banco, 'lowpass', luce)).connect(ctx.destination)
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
