import { vi } from 'vitest'

// Solo per i test: jsdom non ha Web Audio. Non suona, ma tiene il filo di nodi, volumi e sorgenti.

type Comando = [metodo: string, valore: number, quando: number]

/** Un volume (o una frequenza) con i cambiamenti che gli sono stati chiesti. */
export class ParametroFinto {
  value = 0
  comandi: Comando[] = []
  constructor(value = 0) {
    this.value = value
  }
  private scrivi(metodo: string, valore: number, quando: number) {
    if (!Number.isFinite(valore) || !Number.isFinite(quando) || quando < 0) throw new TypeError(`${metodo}(${valore}, ${quando})`)
    this.comandi.push([metodo, valore, quando])
  }
  setValueAtTime = (v: number, t: number) => this.scrivi('valore', v, t)
  linearRampToValueAtTime = (v: number, t: number) => this.scrivi('rampa', v, t)
  exponentialRampToValueAtTime = (v: number, t: number) => {
    if (v <= 0) throw new RangeError('rampa esponenziale verso zero')
    this.scrivi('rampa', v, t)
  }
  setTargetAtTime = (v: number, t: number, _quanto: number) => this.scrivi('verso', v, t)
  cancelScheduledValues = (t: number) => void (this.comandi = this.comandi.filter(([, , quando]) => quando < t))
  /** Dove sta andando, a quell'ora. */
  meta = (ora: number) => this.comandi.filter(([, , quando]) => quando <= ora + 1e-6).at(-1)?.[1] ?? this.value
}

export class NodoFinto {
  uscite: NodoFinto[] = []
  gain = new ParametroFinto(1)
  frequency = new ParametroFinto(350)
  detune = new ParametroFinto()
  Q = new ParametroFinto(1)
  pan = new ParametroFinto()
  threshold = new ParametroFinto()
  knee = new ParametroFinto()
  ratio = new ParametroFinto()
  attack = new ParametroFinto()
  release = new ParametroFinto()
  buffer: BufferFinto | null = null
  loop = false
  type = ''
  onended: (() => void) | null = null
  inizio: number | null = null
  fine = Infinity
  constructor(readonly tipo: string) {}
  connect(a: NodoFinto) {
    this.uscite.push(a)
    return a
  }
  disconnect() {
    this.uscite = []
  }
  start(quando = 0) {
    this.inizio = quando
  }
  stop(quando = 0) {
    this.fine = quando
  }
}

class BufferFinto {
  private readonly canali: Float32Array[]
  readonly length: number
  readonly sampleRate: number
  readonly numberOfChannels: number
  constructor({ length, sampleRate, numberOfChannels = 1 }: { length: number; sampleRate: number; numberOfChannels?: number }) {
    this.length = Math.floor(length)
    this.sampleRate = sampleRate
    this.numberOfChannels = numberOfChannels
    this.canali = Array.from({ length: numberOfChannels }, () => new Float32Array(this.length))
  }
  getChannelData = (c: number) => this.canali[c]!
}

class ContestoFinto {
  // Bassa, perché i test non passino il tempo a riempire rumore.
  sampleRate = 100
  destination = new NodoFinto('altoparlanti')
  nodi: NodoFinto[] = []
  get currentTime() {
    return 0
  }
  private nodo = (tipo: string) => () => {
    const nodo = new NodoFinto(tipo)
    this.nodi.push(nodo)
    return nodo
  }
  createGain = this.nodo('volume')
  createOscillator = this.nodo('onda')
  createBufferSource = this.nodo('registrazione')
  createBiquadFilter = this.nodo('filtro')
  createConvolver = this.nodo('sala')
  createStereoPanner = this.nodo('posizione')
  createDynamicsCompressor = this.nodo('limite')
  createBuffer = (numberOfChannels: number, length: number, sampleRate: number) => new BufferFinto({ numberOfChannels, length, sampleRate })
}

/** Gli altoparlanti finti aperti finora, dal più vecchio. */
export const altoparlanti: AltoparlantiFinti[] = []

export class AltoparlantiFinti extends ContestoFinto {
  state = 'suspended'
  onstatechange: (() => void) | null = null
  private readonly nato = Date.now()
  constructor() {
    super()
    altoparlanti.push(this)
  }
  override get currentTime() {
    return (Date.now() - this.nato) / 1000
  }
  /** Il browser li accende, li sospende o li chiude. */
  passaA(stato: string) {
    this.state = stato
    this.onstatechange?.()
  }
  resume = vi.fn(async () => this.passaA('running'))
  close = vi.fn(async () => this.passaA('closed'))

  /** I giri di musica che si sentono adesso: collegati fino in fondo e con ogni volume aperto. */
  musica = () => this.nodi.filter((n) => n.loop && n.fine === Infinity && n.inizio !== null && this.siSente(n) && !n.uscite.some((u) => u.tipo === 'filtro'))
  /** Vero se almeno una delle sorgenti fatte partire arriva agli altoparlanti. */
  siSente(nodo: NodoFinto): boolean {
    if (nodo === this.destination) return true
    if (nodo.tipo === 'volume' && nodo.gain.meta(this.currentTime) === 0 && !nodo.gain.comandi.some(([m]) => m === 'rampa')) return false
    return nodo.uscite.some((u) => this.siSente(u))
  }
  /** Le sorgenti degli effetti ancora collegate, suonate o in programma. */
  effetti = () => this.nodi.filter((n) => n.inizio !== null && n.fine >= this.currentTime && this.siSente(n) && !this.musica().includes(n))
}

/** Quanti campioni ha la musica della festa: basta a riconoscerla. */
export const FESTA_FINTA = 151

/** Quanti giri sono stati preparati, e con che durata. */
export const preparati: number[] = []

class FuoriTempoFinto extends ContestoFinto {
  constructor(private readonly canali: number, private readonly lungo: number, sampleRate: number) {
    super()
    this.sampleRate = sampleRate
  }
  async startRendering() {
    preparati.push(this.lungo / this.sampleRate)
    return new BufferFinto({ length: this.lungo, sampleRate: this.sampleRate, numberOfChannels: this.canali })
  }
}

/** Da chiamare in un test con gli orologi finti: il tempo dell'audio è quello di Date. */
export function conAudio() {
  altoparlanti.length = 0
  preparati.length = 0
  vi.stubGlobal('AudioContext', AltoparlantiFinti)
  vi.stubGlobal('OfflineAudioContext', FuoriTempoFinto)
  vi.stubGlobal('AudioBuffer', BufferFinto)
  // Delle registrazioni arriva solo la musica della festa.
  Object.assign(AltoparlantiFinti.prototype, { decodeAudioData: async () => new BufferFinto({ length: FESTA_FINTA, sampleRate: 1 }) })
  vi.stubGlobal('fetch', vi.fn(async (da: string) => ({ ok: String(da).includes('festa'), arrayBuffer: async () => new ArrayBuffer(0) })))
}
