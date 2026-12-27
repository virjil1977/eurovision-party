import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AltoparlantiFinti, conAudio } from './audioFinto'
import { creaBancoEffetti } from './impianto'
import { preparaBase } from './musica'
import { DURATA, SUONI, type Suono } from './suoni'

beforeEach(conAudio)
afterEach(() => void vi.unstubAllGlobals())

it.each(Object.keys(SUONI) as Suono[])('%s: ogni nota si spegne da sé, entro i tre secondi che l’impianto le concede', (suono) => {
  const ctx = new AltoparlantiFinti()
  const vero = ctx as unknown as BaseAudioContext
  const banco = creaBancoEffetti(vero, vero.destination)
  const pubblico = ctx.createBuffer(2, 390, 100) as unknown as AudioBuffer
  // Le frasi più lunghe che possono capitare; quelle vere le misura voce.test.ts.
  banco.voci = { applausi: pubblico, buu: pubblico, prova: ctx.createBuffer(2, 145, 100) as unknown as AudioBuffer, 'posto-1': ctx.createBuffer(2, 160, 100) as unknown as AudioBuffer, vincitore: ctx.createBuffer(2, 360, 100) as unknown as AudioBuffer }
  SUONI[suono](banco, 1, 1, 'prova')
  const sorgenti = ctx.nodi.filter((n) => n.inizio !== null)
  expect(sorgenti.length).toBeGreaterThan(0)
  for (const { inizio, fine, loop, buffer } of sorgenti) {
    expect(inizio).toBeGreaterThanOrEqual(1)
    // Una registrazione non ripetuta finisce con sé stessa.
    const finisce = Number.isFinite(fine) || loop || !buffer ? fine : inizio! + buffer.length / buffer.sampleRate
    expect(finisce).toBeLessThanOrEqual(1 + DURATA[suono] + 3)
  }
})

it.each([['vigilia', 24 * 4 * 0.6], ['show', (16 * 4 * 60) / 116]] as const)(
  'la base «%s» ricomincia senza stacchi: ciò che risuona oltre la fine torna all’inizio', async (base, durata) => {
    // Ogni pezzo preparato è fatto di soli 1: nel giro devono esserci tutti, ugualmente ripartiti.
    let campioni = 0
    const Finto = globalThis.OfflineAudioContext
    vi.stubGlobal('OfflineAudioContext', class extends Finto {
      override async startRendering() {
        const pezzo = await super.startRendering()
        campioni += pezzo.length
        return Object.assign(pezzo, { getChannelData: () => new Float32Array(pezzo.length).fill(1) })
      }
    })
    const giro = await preparaBase(base)
    expect(giro.length / giro.sampleRate).toBeCloseTo(durata, 3)
    const dati = giro.getChannelData(1)
    expect(dati.reduce((somma, v) => somma + v, 0)).toBe(campioni)
    expect(dati[0]).toBeGreaterThan(1)
  },
)
