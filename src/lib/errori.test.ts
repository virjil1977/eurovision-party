import { readdirSync, readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { codiceDi, ErroreApi, messaggio } from './errori'

const CARTELLA = 'supabase/migrations'
const sql = readdirSync(CARTELLA).map((f) => readFileSync(`${CARTELLA}/${f}`, 'utf8')).join('\n')
const trova = (forma: RegExp) => [...new Set([...sql.matchAll(forma)].map((m) => m[1]!))]
const GENERICO = messaggio('codice che non esiste')

it('ogni errore sollevato dalle migrazioni ha un testo suo', () => {
  const codici = trova(/raise\s+exception\s+'([^']+)'/gi)
  expect(codici.length).toBeGreaterThanOrEqual(20)
  // Nessun errore scritto in una forma che la ricerca qui sopra non vede.
  expect(sql.match(/raise\s+exception/gi)).toHaveLength([...sql.matchAll(/raise\s+exception\s+'[a-z0-9_]+'/gi)].length)
  expect(codici.filter((c) => messaggio(c) === GENERICO)).toEqual([])
})

it('ogni esito negativo di entra() ha un testo suo', () => {
  const esiti = trova(/v_esito\s*:=\s*'([^']+)'/g).filter((e) => e !== 'ok')
  expect(esiti).toHaveLength(7)
  expect(esiti.filter((e) => messaggio(e) === GENERICO)).toEqual([])
})

it('usa i testi decisi nel design', () => {
  expect(messaggio('bloccato')).toBe('Troppi tentativi. Riprova fra 10 minuti o chiedi alla regia')
  expect(messaggio('archivio_in_pausa')).toBe("L'archivio sta dormendo, avvisa la regia")
  expect(messaggio('pin_richiesto')).toBe(
    'Sei già stato qui? Scrivi il tuo PIN. Se è la prima volta, questo nickname è già di un altro: scegline uno diverso',
  )
})

it('di un errore sconosciuto non mostra nulla di tecnico', () => {
  for (const codice of ['relation "x" does not exist', 'toString', '__proto__']) {
    expect(messaggio(codice)).toBe(GENERICO)
  }
  expect(GENERICO).toMatch(/Riprova/)
})

it("riconosce il codice di un ErroreApi e nient'altro", () => {
  expect(codiceDi(new ErroreApi('rete'))).toBe('rete')
  const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
  const difetto = new TypeError('x is undefined')
  expect(codiceDi(difetto)).toBe('sconosciuto')
  expect(console_).toHaveBeenCalledWith(difetto)
  console_.mockRestore()
})
