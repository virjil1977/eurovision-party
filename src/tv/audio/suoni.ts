import type { Voci } from './voce'
import { accordo, campana, caso, soffio, tamburo, tono, type Banco } from './strumenti'

// Gli effetti, tutti in fa maggiore come la musica della vigilia, così ci stanno sopra. I tempi della scena sono in passi.ts.

/** Quanto dura il rullo: finisce quando compare il podio. */
export const RULLO = 3.2
/** Quanto dura la frase più lunga che annuncia il vincitore. */
export const VINCITORE = 3.6
/** Quanto dura la nazione, o il punteggio, più lungo da dire. */
const LEGGE = 1.45
/** Quanto dura la più lunga delle frasi che aprono e chiudono la votazione. */
const PROCLAMA = 4.4
/** Quando sale ogni gradino del podio, dal terzo posto al primo; come in tv.css. */
export const GRADINI = { 3: 0.2, 2: 0.9, 1: 1.7 }

/**
 * Quanto dura folla.mp3; gli applausi di riserva sono più corti. È montato da tre registrazioni di Freesound, tutte
 * CC0 (pubblico dominio): 480691 di craigsmith, 764273 di ShangusBurger, 397434 di FoolBoyMedia.
 */
const FOLLA = 11.5
const APPLAUSO = 6.5
/**
 * Quanto durano applausi.mp3 e buu.mp3, che finiscono prima dell'annuncio del vincitore. Da Freesound, CC0: 360620 di
 * Ev-Dawg; 264378 di HowardV con i fischi di 764356 di ShangusBurger.
 */
const PUBBLICO = 3.7

export interface BancoEffetti extends Banco {
  /** Il pubblico vero, folla.mp3; finché non è arrivato, o se non arriva, gli applausi fatti qui. */
  applauso: AudioBuffer
  /** Le frasi del presentatore già arrivate: vedi voce.ts. */
  voci: Voci
}

/** Dal settimo posto al primo si sale. */
const SCALA = [84, 81, 79, 77, 72, 69, 65]

/** Una registrazione, con la sala attorno; se non è arrivata, silenzio. */
function parla(b: BancoEffetti, quando: number, frase: AudioBuffer | undefined, sala: number) {
  if (!frase) return
  const voce = b.ctx.createBufferSource()
  voce.buffer = frase
  const eco = b.ctx.createGain()
  eco.gain.value = sala
  voce.connect(b.uscita)
  voce.connect(eco).connect(b.eco)
  voce.start(quando)
}

function arpeggio(b: BancoEffetti, quando: number) {
  tamburo(b, quando, 120, 58, { vol: 0.3, cala: 0.14, eco: 0.3 })
  soffio(b, quando, 'bandpass', 500, { vol: 0.08, attacco: 0.4, cala: 0.12, eco: 0.5 }, { a: 2200, durante: 0.5 })
  ;[53, 60, 65, 69, 72, 77].forEach((n, i) =>
    campana(b, quando + 0.08 + i * 0.075, n, { vol: 0.13 + i * 0.012, cala: 0.4, eco: 0.5, lato: (i - 2.5) / 5 }, 0.5))
}

export const SUONI = {
  /** Il presentatore annuncia il posto, un attimo prima che compaia la nazione. */
  annuncio(b: BancoEffetti, quando: number, posto = 1) {
    parla(b, quando, b.voci[`posto-${posto}`], 0.25)
  },
  /** La nazione appena comparsa, i punti di un pronostico azzeccato o il totale: «Italy!», «Twelve points!», «Italia!», «Dodici punti!». */
  legge(b: BancoEffetti, quando: number, _posto?: number, frase = '') {
    parla(b, quando, b.voci[frase], 0.25)
  },
  /** «And the winner of…», «E il vincitore…»: prima del rullo. */
  vincitore(b: BancoEffetti, quando: number) {
    parla(b, quando, b.voci.vincitore, 0.4)
  },
  /** La votazione si apre o si chiude: «Let the Eurovision Song Contest…», «Stop voting now!». */
  proclama(b: BancoEffetti, quando: number, _posto?: number, frase = '') {
    parla(b, quando, b.voci[frase], 0.4)
  },
  /** Lo show comincia. */
  apertura(b: BancoEffetti, quando: number) {
    if (b.voci.apertura) parla(b, quando, b.voci.apertura, 0)
    else arpeggio(b, quando)
  },
  /** Un concorrente entra in scena, ognuno con lo stacco che gli tocca; se non c'è, un arpeggio. */
  chiamata(b: BancoEffetti, quando: number, _posto?: number, stacco = '') {
    if (b.voci[stacco]) parla(b, quando, b.voci[stacco], 0)
    else arpeggio(b, quando)
  },
  /** Compare una nazione scelta: un colpo sordo e una nota, più forti a ogni posto; il primo è il più atteso. */
  nazione(b: BancoEffetti, quando: number, posto = 1) {
    const forza = 1 - (posto - 1) * 0.11
    const n = [74, 70, 69, 65, 62, 58, 57][posto - 1]!
    tamburo(b, quando, 130, 46, { vol: 0.5 * forza, cala: 0.2, eco: 0.35 })
    soffio(b, quando, 'lowpass', 1600, { vol: 0.14 * forza, attacco: 0.002, cala: 0.04, eco: 0.5 })
    campana(b, quando, n, { vol: 0.2 * forza, cala: 0.35, eco: 0.6 }, 0.7)
    accordo(b, quando, posto === 1 ? [38, 50, 57, 62, 65] : [38, 50, n - 12], 1500, {
      vol: 0.07 * forza, attacco: 0.02, tiene: posto === 1 ? 0.6 : 0.15, cala: 0.22, eco: 0.5,
    })
  },
  /** Un pronostico giusto: tre campane squillanti che salgono, sopra un colpo d'ottoni. */
  giusto(b: BancoEffetti, quando: number, posto = 1) {
    const n = SCALA[posto - 1]!
    const vol = 0.3 - posto * 0.01
    ;[n, n + 7, n + 12].forEach((nota, i) =>
      campana(b, quando + i * 0.065, nota, { vol: vol * (0.75 + i * 0.125), cala: i === 2 ? 0.32 : 0.12, eco: 0.5, lato: (i - 1) * 0.35 }, 1.6))
    campana(b, quando + 0.2, n + 19, { vol: vol * 0.3, cala: 0.3, eco: 0.8, lato: 0.4 }, 1)
    accordo(b, quando, [n - 24, n - 12, n - 5, n], 4200, { vol: 0.07, attacco: 0.012, tiene: 0.12, cala: 0.12, eco: 0.5 })
    soffio(b, quando, 'highpass', 6000, { vol: 0.08, attacco: 0.002, cala: 0.05, eco: 0.5 })
  },
  /** Un pronostico sbagliato: un campanellino solo, leggero, «blimp». Non deve prendere in giro nessuno. */
  sbagliato(b: BancoEffetti, quando: number, posto = 1) {
    const n = SCALA[posto - 1]! + 7
    campana(b, quando, n - 5, { vol: 0.12, cala: 0.03, eco: 0.3 }, 0.6)
    campana(b, quando + 0.055, n, { vol: 0.22, cala: 0.16, eco: 0.5 }, 0.6)
  },
  /** Letto il totale il pubblico applaude chi ha preso almeno un punto, e fischia chi non ne ha presi. */
  applausi(b: BancoEffetti, quando: number) {
    parla(b, quando, b.voci.applausi, 0)
  },
  buu(b: BancoEffetti, quando: number) {
    parla(b, quando, b.voci.buu, 0)
  },
  /** Il nome scivola in classifica e arriva al suo posto. */
  arrivo(b: BancoEffetti, quando: number) {
    soffio(b, quando, 'bandpass', 350, { vol: 0.2, attacco: 0.38, cala: 0.05, eco: 0.3 }, { a: 1900, durante: 0.42 })
    const colpo = quando + 0.42
    tamburo(b, colpo, 170, 55, { vol: 0.5, cala: 0.13, eco: 0.25 })
    soffio(b, colpo, 'lowpass', 1400, { vol: 0.16, attacco: 0.002, cala: 0.03, eco: 0.4 })
    accordo(b, colpo, [53, 60, 65], 1300, { vol: 0.06, attacco: 0.02, tiene: 0.1, cala: 0.25, eco: 0.5 })
  },
  /** Un punteggio personale che cresce, uno che cala e uno che resta com'era. */
  sale(b: BancoEffetti, quando: number) {
    ;[72, 77, 81].forEach((n, i) => campana(b, quando + i * 0.07, n, { vol: 0.2 + i * 0.03, cala: 0.25, eco: 0.45 }, 0.8))
  },
  scende(b: BancoEffetti, quando: number) {
    ;[69, 65, 60].forEach((n, i) => campana(b, quando + i * 0.09, n, { vol: 0.2, cala: 0.14, eco: 0.35 }, 0.5))
  },
  resta(b: BancoEffetti, quando: number) {
    campana(b, quando, 65, { vol: 0.2, cala: 0.15, eco: 0.35 }, 0.5)
  },
  /** In testa c'è un nome nuovo. */
  primo(b: BancoEffetti, quando: number) {
    accordo(b, quando, [58, 65, 70, 74], 1800, { vol: 0.065, attacco: 0.05, tiene: 0.2, cala: 0.1, eco: 0.5 })
    accordo(b, quando + 0.36, [53, 60, 65, 69, 72], 2200, { vol: 0.075, attacco: 0.05, tiene: 0.5, cala: 0.3, eco: 0.6 })
    tamburo(b, quando + 0.36, 150, 87, { vol: 0.35, cala: 0.2, eco: 0.3 })
    ;[77, 81, 84, 89, 93].forEach((n, i) =>
      campana(b, quando + 0.4 + i * 0.08, n, { vol: 0.09, cala: 0.35, eco: 0.8, lato: i % 2 ? 0.4 : -0.4 }))
  },
  /** L'attesa del podio: un rullo che cresce, e all'ultimo si ferma. */
  rullo(b: BancoEffetti, quando: number) {
    const passo = 0.055
    const colpi = Math.floor((RULLO - 0.05) / passo)
    const tira = caso(5)
    for (let i = 0; i < colpi; i++) {
      const cresce = 0.18 + 0.82 * (i / colpi) ** 1.8
      // Due mani: mai uguali.
      const t = quando + i * passo + tira() * 0.006
      const lato = i % 2 ? 0.15 : -0.15
      soffio(b, t, 'bandpass', 1500, { vol: 0.75 * cresce * (i % 2 ? 0.85 : 1), attacco: 0.002, cala: 0.022, eco: 0.35, lato })
      if (i % 2 === 0) tamburo(b, t, 105, 87, { vol: 0.24 * cresce, cala: 0.05, eco: 0.15 })
    }
  },
  /** Un accordo per ogni gradino che sale, poi il pubblico: applausi, fischi e urla. */
  podio(b: BancoEffetti, quando: number) {
    const [terzo, secondo, primo] = [quando + GRADINI[3], quando + GRADINI[2], quando + GRADINI[1]]
    accordo(b, terzo, [46, 58, 62, 65], 1500, { vol: 0.07, attacco: 0.05, tiene: 0.32, cala: 0.1, eco: 0.5 })
    accordo(b, secondo, [48, 60, 64, 67, 70], 1800, { vol: 0.07, attacco: 0.05, tiene: 0.4, cala: 0.1, eco: 0.5 })
    accordo(b, primo, [41, 53, 60, 65, 69, 72, 79], 2600, { vol: 0.075, attacco: 0.06, tiene: 1.5, cala: 0.5, eco: 0.6 })
    tamburo(b, terzo, 140, 58, { vol: 0.35, cala: 0.18, eco: 0.3 })
    tamburo(b, secondo, 150, 65, { vol: 0.4, cala: 0.18, eco: 0.3 })
    tamburo(b, primo, 170, 44, { vol: 0.5, cala: 0.3, eco: 0.3 })
    soffio(b, primo, 'bandpass', 4200, { vol: 0.12, attacco: 0.01, cala: 0.45, eco: 0.4 }, { q: 0.5 })
    ;[77, 81, 84, 86, 89, 93].forEach((n, i) =>
      campana(b, primo + 0.55 + i * 0.09, n, { vol: 0.08, cala: 0.45, eco: 0.8, lato: i % 2 ? 0.5 : -0.5 }))
    tono(b, primo, 87.31, { vol: 0.14, attacco: 0.05, tiene: 1.5, cala: 0.4 })

    const applauso = b.ctx.createBufferSource()
    applauso.buffer = b.applauso
    const volume = b.ctx.createGain()
    volume.gain.value = 1.25
    applauso.connect(volume).connect(b.uscita)
    applauso.start(primo + 0.1)
  },
}
export type Suono = keyof typeof SUONI

/** Quanto dura ogni effetto, riverbero escluso: per quel tempo la musica resta bassa. */
export const DURATA: Record<Suono, number> = {
  annuncio: 1.6, legge: LEGGE, vincitore: VINCITORE, proclama: PROCLAMA, apertura: 4.1, chiamata: 5, nazione: 1, giusto: 0.8, sbagliato: 0.5, applausi: PUBBLICO, buu: PUBBLICO, arrivo: 1, sale: 0.6, scende: 0.5, resta: 0.3, primo: 2, rullo: RULLO, podio: GRADINI[1] + 0.1 + FOLLA,
}

/** Il pubblico si spegne piano: la musica risale già sopra la sua coda, di questi secondi, e non resta un vuoto. */
export const CODA_PUBBLICO = 2.5

/** La riserva se folla.mp3 non si carica: una quarantina di persone che battono le mani, ognuna al suo ritmo; alla fine smettono una alla volta. */
export function creaApplauso(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const buffer = ctx.createBuffer(2, APPLAUSO * sr, sr)
  const canali = [buffer.getChannelData(0), buffer.getChannelData(1)]
  const tira = caso(7)
  for (let persona = 0; persona < 44; persona++) {
    const passo = 0.2 + tira() * 0.11
    const lato = 0.15 + tira() * 0.7
    const forza = 0.4 + tira() * 0.6
    const smette = 3.2 + tira() * 2.9
    // Mani più o meno grandi: ognuna risuona a modo suo.
    const giro = (2 * Math.PI * (650 + tira() * 1100)) / sr
    const raggio = Math.exp((-Math.PI * 500) / sr)
    for (let t = tira() * 0.7; t < smette; t += passo * (0.9 + tira() * 0.2)) {
      const inizio = Math.floor(t * sr)
      const vol = forza * (0.75 + tira() * 0.25) * Math.min(1, 0.3 + t) * Math.min(1, (smette - t) / 1.2)
      const cade = Math.exp(-1 / (0.007 * sr))
      let [uno, due, spinta] = [0, 0, vol]
      for (let i = 0; i < 0.045 * sr && inizio + i < buffer.length; i++) {
        const y = (tira() * 2 - 1) * spinta * 0.05 + 2 * raggio * Math.cos(giro) * uno - raggio * raggio * due
        due = uno
        uno = y
        spinta *= cade
        canali[0]![inizio + i]! += y * (1 - lato)
        canali[1]![inizio + i]! += y * lato
      }
    }
  }
  return buffer
}
