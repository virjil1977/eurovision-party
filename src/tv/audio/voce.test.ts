import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PUNTI } from '../../lib/punti'
import { FRASI_DEI_PAESI } from './paesi'
import { DURATA, type Suono } from './suoni'

/** I file sono mp3 a 80 kbit al secondo costanti: dal peso si ricava la durata, tolto il silenzio che il formato aggiunge in testa e in coda. */
const secondi = (file: string) => (statSync(file).size * 8) / 80_000 - 0.07

const DI: Record<string, Suono> = { posto: 'annuncio', vincitore: 'vincitore', apre: 'proclama', chiude: 'proclama' }

describe('la voce', () => {
  const CARTELLA = join(import.meta.dirname, 'voce', 'en')
  it.each(readdirSync(CARTELLA))('%s: la frase finisce prima di ciò che annuncia', (file) => {
    expect(secondi(join(CARTELLA, file))).toBeLessThanOrEqual(DURATA[DI[file.split(/[-.]/)[0]!] ?? 'legge'])
  })

  it('c’è una frase per ogni posto, per ogni paese e per ogni punteggio possibile', () => {
    const somme = PUNTI.reduce((fin, p) => [...fin, ...fin.map((s) => s + p)], [0])
    expect([...PUNTI.map((_, i) => `posto-${i + 1}`), ...['vincitore', 'apre'].flatMap((f) => [f, `${f}-2026`, `${f}-2027`]), 'chiude', ...FRASI_DEI_PAESI, ...somme.map((n) => `punti-${n}`)].filter((nome) => !readdirSync(CARTELLA).includes(`${nome}.mp3`))).toEqual([])
  })
})
