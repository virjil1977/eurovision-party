import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { DURATA } from './suoni'

const CARTELLA = join(import.meta.dirname, 'voce')
/** I file sono mp3 a 80 kbit al secondo costanti: dal peso si ricava la durata, tolto il silenzio che il formato aggiunge in testa e in coda. */
const secondi = (file: string) => (statSync(join(CARTELLA, file)).size * 8) / 80_000 - 0.07

it.each(readdirSync(CARTELLA))('%s: la frase finisce prima di ciò che annuncia', (file) => {
  expect(secondi(file)).toBeLessThanOrEqual(file.startsWith('posto') ? DURATA.annuncio : DURATA.vincitore)
})
