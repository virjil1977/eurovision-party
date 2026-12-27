// Gli strumenti con cui sono fatti effetti e musica: tutto è sintetizzato qui. Di registrato c'è solo il pubblico: vedi folla.mp3 in suoni.ts.

/** Dove suona una nota, e ciò che le serve. Vale sia dal vivo sia per preparare un brano in anticipo. */
export interface Banco {
  ctx: BaseAudioContext
  uscita: AudioNode
  /** Ingresso della sala: ciò che vi entra torna con il riverbero. */
  eco: AudioNode
  rumore: AudioBuffer
}

/** Dal numero della nota alla frequenza; 69 è il la a 440 Hz. */
export const nota = (n: number) => 440 * 2 ** ((n - 69) / 12)

/** Numeri a caso ma sempre gli stessi: suoni e musica sono identici a ogni apertura. */
export function caso(seme: number): () => number {
  return () => {
    seme = (seme + 0x6d2b79f5) | 0
    let n = Math.imul(seme ^ (seme >>> 15), 1 | seme)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32
  }
}

export function creaRumore(ctx: BaseAudioContext): AudioBuffer {
  const rumore = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate)
  const dati = rumore.getChannelData(0)
  const tira = caso(1)
  for (let i = 0; i < dati.length; i++) dati[i] = tira() * 2 - 1
  return rumore
}

const SALA = 1.8

/** Il riverbero di una sala calda: rumore che si spegne, sempre più scuro. */
export function creaRiverbero(ctx: BaseAudioContext): AudioBuffer {
  const risposta = ctx.createBuffer(2, SALA * ctx.sampleRate, ctx.sampleRate)
  for (const lato of [0, 1]) {
    const dati = risposta.getChannelData(lato)
    const tira = caso(2 + lato)
    let scuro = 0
    for (let i = 0; i < dati.length; i++) {
      const t = i / ctx.sampleRate
      scuro += (0.35 * Math.exp(-2 * t) + 0.04) * (tira() * 2 - 1 - scuro)
      dati[i] = scuro * Math.exp(-4 * t) * Math.min(1, t / 0.01) * Math.min(1, (SALA - t) / 0.2)
    }
  }
  return risposta
}

export function creaSala(ctx: BaseAudioContext, riverbero: AudioBuffer): ConvolverNode {
  const sala = ctx.createConvolver()
  sala.buffer = riverbero
  return sala
}

interface Forma {
  vol: number
  attacco?: number
  /** Quanto resta al massimo. */
  tiene?: number
  /** Quanto in fretta si spegne, in secondi: dopo otto volte tanto è silenzio. */
  cala: number
  /** Quanto ne va nella sala. */
  eco?: number
  /** Da -1, sinistra, a 1. */
  lato?: number
}

/** Un volume che parte e finisce a zero, così nessuna nota scatta. Restituisce anche quando è finita. */
function voce({ ctx, uscita, eco }: Banco, quando: number, { vol, attacco = 0.004, tiene = 0, cala, eco: sala = 0, lato = 0 }: Forma) {
  const volume = ctx.createGain()
  const cade = quando + attacco + tiene
  volume.gain.setValueAtTime(0, quando)
  volume.gain.linearRampToValueAtTime(vol, quando + attacco)
  volume.gain.setTargetAtTime(0, cade, cala)
  let esce: AudioNode = volume
  if (lato) {
    const posizione = ctx.createStereoPanner()
    posizione.pan.value = lato
    esce = volume.connect(posizione)
  }
  esce.connect(uscita)
  if (sala) {
    const manda = ctx.createGain()
    manda.gain.value = sala
    esce.connect(manda).connect(eco)
  }
  return { volume, fine: cade + cala * 8 }
}

export function filtro({ ctx }: Banco, tipo: BiquadFilterType, frequenza: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter()
  f.type = tipo
  f.frequency.value = frequenza
  f.Q.value = q
  return f
}

function onda({ ctx }: Banco, forma: OscillatorType, frequenza: number, quando: number, fine: number): OscillatorNode {
  const o = ctx.createOscillator()
  o.type = forma
  o.frequency.setValueAtTime(frequenza, quando)
  o.start(quando)
  o.stop(fine)
  return o
}

/** Una nota pura. */
export function tono(b: Banco, quando: number, frequenza: number, forma: Forma) {
  const { volume, fine } = voce(b, quando, forma)
  onda(b, 'sine', frequenza, quando, fine).connect(volume)
}

/** Una campana morbida, come un vibrafono; con `brio` ha più luce. */
export function campana(b: Banco, quando: number, n: number, forma: Forma, brio = 0) {
  const f = nota(n)
  tono(b, quando, f, forma)
  tono(b, quando, f * 4, { ...forma, vol: forma.vol * (0.1 + 0.1 * brio), cala: forma.cala * 0.3 })
  if (brio) tono(b, quando, f * 2, { ...forma, vol: forma.vol * 0.3 * brio, cala: forma.cala * 0.7 })
}

/** Un colpo basso, che scende: `alto` e `basso` sono le frequenze da cui parte e a cui arriva. */
export function tamburo(b: Banco, quando: number, alto: number, basso: number, forma: Forma) {
  const { volume, fine } = voce(b, quando, forma)
  const o = onda(b, 'sine', alto, quando, fine)
  o.frequency.exponentialRampToValueAtTime(basso, quando + 0.09)
  o.connect(volume)
}

/** Più note insieme, larghe e calde, che si aprono da scure a `luce` hertz: ottoni se veloci, archi se lente. */
export function accordo(b: Banco, quando: number, note: number[], luce: number, forma: Forma) {
  const { volume, fine } = voce(b, quando, forma)
  const f = filtro(b, 'lowpass', luce / 4, 0.5)
  const { attacco = 0.004, tiene = 0, cala } = forma
  f.frequency.setValueAtTime(luce / 4, quando)
  f.frequency.linearRampToValueAtTime(luce, quando + attacco * 1.5)
  f.frequency.setTargetAtTime(luce / 4, quando + attacco * 1.5 + tiene, cala)
  f.connect(volume)
  for (const n of note) {
    for (const stona of [-5, 5]) {
      const o = onda(b, 'sawtooth', nota(n), quando, fine)
      o.detune.value = stona
      o.connect(f)
    }
  }
}

/** Il rumore filtrato: fruscii, spazzole, piatti. `a` sposta il filtro fino a quella frequenza in `durante` secondi. */
export function soffio(
  b: Banco, quando: number, tipo: BiquadFilterType, da: number, forma: Forma, { a = da, durante = 0.1, q = 0.8 } = {},
) {
  const { volume, fine } = voce(b, quando, forma)
  const sorgente = b.ctx.createBufferSource()
  sorgente.buffer = b.rumore
  sorgente.loop = true
  const f = filtro(b, tipo, da, q)
  f.frequency.setValueAtTime(da, quando)
  if (a !== da) f.frequency.exponentialRampToValueAtTime(a, quando + durante)
  sorgente.connect(f).connect(volume)
  // Ogni soffio parte da un punto diverso, ma sempre lo stesso.
  sorgente.start(quando, (quando * 0.37) % 1.5)
  sorgente.stop(fine)
}
