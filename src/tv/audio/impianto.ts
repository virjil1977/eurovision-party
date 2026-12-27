import type { Lingua } from '../../api/tipi'
import folla from './folla.mp3'
import { caricaFesta, GIRO_DELLA_FESTA, preparaBase, type Base } from './musica'
import type { Evento } from './passi'
import { caricaVoci, senzaFrasi, type Voci } from './voce'
import { creaRiverbero, creaRumore, creaSala } from './strumenti'
import { CODA_PUBBLICO, creaApplauso, DURATA, SUONI, type Suono } from './suoni'

/** Quanto si abbassa la musica sotto un effetto. */
const SOTTO = 0.3
// Costanti di tempo, in secondi: dopo tre volte tanto il cambiamento è quasi finito.
const SUBITO = 0.05
const PIANO = 0.7
/** Questi non coprono la musica: sotto le nazioni che compaiono la tensione deve restare. Nemmeno la voce: vedi SOTTO_LA_VOCE. */
const SOPRA_LA_MUSICA: Suono[] = ['nazione']
/** Le frasi del presentatore: la musica fa posto solo mentre parla. */
const PARLATE: Suono[] = ['annuncio', 'legge', 'vincitore']
const SOTTO_LA_VOCE = 0.45
/** Un attimo di margine, perché la prima nota non cominci nel passato. */
const PRONTI = 0.03

/** L'ultimo tratto prima degli altoparlanti: tiene a freno i momenti in cui suona tutto insieme. */
export function creaUscita(ctx: BaseAudioContext): AudioNode {
  const limite = ctx.createDynamicsCompressor()
  limite.threshold.value = -6
  limite.knee.value = 3
  limite.ratio.value = 20
  limite.attack.value = 0.002
  limite.release.value = 0.2
  // Il compressore del browser rialza da sé ciò che esce: qui torna al livello di prima.
  const volume = ctx.createGain()
  volume.gain.value = 0.65
  limite.connect(volume).connect(ctx.destination)
  return limite
}

/** Il banco degli effetti, che escono da `uscita` con il loro riverbero. */
export function creaBancoEffetti(ctx: BaseAudioContext, uscita: AudioNode) {
  const eco = creaSala(ctx, creaRiverbero(ctx))
  eco.connect(uscita)
  return { ctx, uscita, eco, rumore: creaRumore(ctx), applauso: creaApplauso(ctx), voci: {} as Voci }
}

/** Gli altoparlanti della TV. Va creato dentro un clic: prima il browser non lascia suonare. */
export class Impianto {
  private readonly ctx = new AudioContext()
  private readonly effetti = this.ctx.createGain()
  /** Il presentatore, con la sua sala: parla anche a effetti spenti, e tace anche se sono accesi. */
  private readonly voce = this.ctx.createGain()
  private readonly salaDellaVoce: AudioNode
  /** Si abbassa sotto gli effetti. */
  private readonly musica = this.ctx.createGain()
  /** L'interruttore: vale anche per una base che sta ancora sfumando. */
  private readonly conMusica = this.ctx.createGain()
  private readonly banco: ReturnType<typeof creaBancoEffetti>
  private readonly inCorso = new Map<() => void, 'effetti' | 'voce'>()
  private readonly basi = new Map<Base, Promise<AudioBuffer>>()
  /** Si abbassa un poco mentre il presentatore parla. */
  private readonly sottoVoce = this.ctx.createGain()
  private presentata = ''
  private conEffetti = false
  private conVoce = false
  private base: Base | null = null
  private sfuma: ((quanto: number) => void) | null = null
  /** Fino a quando la musica resta bassa. */
  private bassaFino = 0

  /** `cambiato` sa se si sente davvero: il browser può sospendere tutto quando vuole. */
  constructor(cambiato: (acceso: boolean) => void) {
    try {
      const uscita = creaUscita(this.ctx)
      this.effetti.connect(uscita)
      this.musica.connect(this.sottoVoce).connect(this.conMusica).connect(uscita)
      this.banco = creaBancoEffetti(this.ctx, this.effetti)
      this.voce.connect(uscita)
      this.salaDellaVoce = creaSala(this.ctx, creaRiverbero(this.ctx))
      this.salaDellaVoce.connect(this.voce)
    } catch (errore) {
      // Il browser ne concede pochi: uno riuscito a metà non deve restare aperto.
      this.ctx.close().catch(() => {})
      throw errore
    }
    void this.caricaFolla()
    this.ctx.onstatechange = () => {
      // Al risveglio non devono ripartire effetti di passi ormai vecchi.
      if (!this.acceso) this.interrompi()
      cambiato(this.acceso)
    }
  }

  get acceso() {
    return this.ctx.state === 'running'
  }

  riprendi() {
    this.ctx.resume().catch(() => {})
  }

  chiudi() {
    this.ctx.onstatechange = null
    this.interrompi()
    this.base = null
    this.ctx.close().catch(() => {})
  }

  /** Il presentatore dice l'anno: le sue frasi si scaricano quando si sa di che edizione si tratta. */
  presenta(anno: number, lingua: Lingua) {
    if (this.presentata === `${anno} ${lingua}`) return
    this.presentata = `${anno} ${lingua}`
    // Un elenco nuovo: le frasi dell'altra lingua che stanno ancora arrivando finiscono in quello vecchio.
    this.banco.voci = senzaFrasi(this.banco.voci)
    void caricaVoci(this.ctx, anno, lingua, this.banco.voci)
  }

  regola(effetti: boolean, voce: boolean, base: Base | null, musica: boolean) {
    this.conEffetti = effetti
    this.conVoce = voce
    // Anche il riverbero di ciò che ha appena suonato.
    this.effetti.gain.setTargetAtTime(effetti ? 1 : 0, this.ctx.currentTime, SUBITO)
    this.voce.gain.setTargetAtTime(voce ? 1 : 0, this.ctx.currentTime, SUBITO)
    if (!effetti) this.interrompi('effetti')
    if (!voce) this.interrompi('voce')
    this.conMusica.gain.setTargetAtTime(musica ? 1 : 0, this.ctx.currentTime, SUBITO)
    const voluta = musica ? base : null
    if (voluta === this.base) return
    this.base = voluta
    this.sfuma?.(musica ? PIANO : SUBITO)
    this.sfuma = null
    if (voluta) void this.comincia(voluta)
  }

  suona(eventi: Evento[]) {
    if (!this.acceso) return
    if (this.conEffetti) this.inProgramma('effetti', eventi.filter((e) => !PARLATE.includes(e.suono)))
    if (this.conVoce) this.inProgramma('voce', eventi.filter((e) => PARLATE.includes(e.suono)))
  }

  private inProgramma(di: 'effetti' | 'voce', eventi: Evento[]) {
    if (!eventi.length) return
    const { ctx } = this
    // Ogni gruppo ha i suoi due ingressi: staccandoli si ferma tutto, anche le note già in programma.
    const uscita = ctx.createGain()
    const eco = ctx.createGain()
    uscita.connect(this[di])
    eco.connect(di === 'voce' ? this.salaDellaVoce : this.banco.eco)
    const inizio = ctx.currentTime + PRONTI
    let durata = 0
    let bassa = 0
    for (const { suono, tra, posto, frase } of eventi) {
      SUONI[suono]({ ...this.banco, uscita, eco }, inizio + tra, posto, frase)
      if (di === 'voce') {
        const { gain } = this.sottoVoce
        gain.setTargetAtTime(SOTTO_LA_VOCE, inizio + tra, 0.06)
        gain.setTargetAtTime(1, inizio + tra + DURATA[suono], 0.2)
      }
      durata = Math.max(durata, tra + DURATA[suono])
      if (!SOPRA_LA_MUSICA.includes(suono)) bassa = durata - (suono === 'podio' ? CODA_PUBBLICO : 0)
    }
    if (di === 'effetti') this.abbassa(inizio, inizio + bassa)

    const stacca = () => {
      uscita.disconnect()
      eco.disconnect()
    }
    const ferma = () => {
      clearTimeout(orologio)
      this.inCorso.delete(ferma)
      for (const { gain } of [uscita, eco]) gain.setTargetAtTime(0, ctx.currentTime, SUBITO)
      setTimeout(stacca, SUBITO * 8000)
    }
    // Un po' oltre la durata, perché anche l'ultima nota si spenga da sé.
    const orologio = setTimeout(() => {
      this.inCorso.delete(ferma)
      stacca()
    }, (durata + 3) * 1000)
    this.inCorso.set(ferma, di)
  }

  /** Ferma a metà gli effetti, la voce o tutti e due, e rialza la musica. */
  interrompi(quali?: 'effetti' | 'voce') {
    const fermati = [...this.inCorso].filter(([, di]) => !quali || di === quali)
    for (const [ferma] of fermati) ferma()
    const ora = this.ctx.currentTime
    if (fermati.some(([, di]) => di === 'voce')) {
      const { gain } = this.sottoVoce
      gain.cancelScheduledValues(ora)
      gain.setTargetAtTime(1, ora, SUBITO)
    }
    if (fermati.some(([, di]) => di === 'effetti')) {
      this.bassaFino = 0
      this.abbassa(ora, ora)
    }
  }

  /** Pochi secondi dopo il clic, molto prima che serva. Se non arriva restano gli applausi di riserva. */
  private async caricaFolla() {
    try {
      const risposta = await fetch(folla)
      if (risposta.ok) this.banco.applauso = await this.ctx.decodeAudioData(await risposta.arrayBuffer())
    } catch {
      // Senza rete, o con un browser che non legge il file.
    }
  }

  private abbassa(da: number, a: number) {
    const { gain } = this.musica
    this.bassaFino = Math.max(this.bassaFino, a)
    gain.cancelScheduledValues(da)
    if (a > da) gain.setTargetAtTime(SOTTO, da, 0.08)
    gain.setTargetAtTime(1, this.bassaFino, PIANO)
  }

  private prepara(base: Base) {
    let pronta = this.basi.get(base)
    if (!pronta) {
      this.basi.set(base, (pronta = base === 'festa' ? caricaFesta(this.ctx) : preparaBase(base)))
      // Senza rete o senza memoria la serata va avanti senza musica; la prossima volta si riprova.
      pronta.catch(() => this.basi.delete(base))
    }
    return pronta
  }

  private async comincia(base: Base) {
    const { ctx } = this
    const pronta = this.prepara(base)
    // Durante lo show c'è tutto il tempo di scaricare quella del podio.
    if (base === 'show') void this.prepara('festa')
    let volume: GainNode | null = ctx.createGain()
    // Finché non è pronta non c'è nulla da sfumare: basta non farla partire.
    this.sfuma = () => (volume = null)
    try {
      const buffer = await pronta
      if (!volume || ctx.state === 'closed') return
      const giro = ctx.createBufferSource()
      giro.buffer = buffer
      giro.loop = true
      if (base === 'festa') {
        giro.loopStart = GIRO_DELLA_FESTA.da
        giro.loopEnd = GIRO_DELLA_FESTA.a
      }
      const mio = volume
      giro.connect(mio).connect(this.musica)
      mio.gain.setValueAtTime(0, ctx.currentTime)
      mio.gain.setTargetAtTime(1, ctx.currentTime, PIANO)
      giro.onended = () => mio.disconnect()
      giro.start()
      this.sfuma = (quanto) => {
        mio.gain.cancelScheduledValues(ctx.currentTime)
        mio.gain.setTargetAtTime(0, ctx.currentTime, quanto)
        giro.stop(ctx.currentTime + quanto * 8)
      }
    } catch {
      // Vedi prepara().
    }
  }
}
