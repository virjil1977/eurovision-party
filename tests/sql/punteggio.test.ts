import { expect, it } from 'vitest'
import { ESEMPI, PARTENZA, SPOSTAMENTO } from '../../src/lib/punteggio'
import { apriFesta, REGIA } from './aiuti'

// La regola scritta nella pagina «Classifica» si ricava qui dalle funzioni del database: se cambia il calcolo e non il
// testo, o viceversa, questo test non passa.

const { db, chiama } = await apriFesta([])

it('i numeri di «Come si calcola» sono quelli del database', async () => {
  await db.prova(async () => {
    // Tre persone, due anni: vince sempre Prima; Seconda vince e poi arriva ultima; Terza sempre dietro.
    const persone = await db.admin<{ id: string; nome: string }>(
      `insert into persone (nome, cognome, chiave)
       select n, 'Prova', n from unnest(array['Prima', 'Seconda', 'Terza']) n returning id, nome`,
    )
    const id = (nome: string) => persone.find((p) => p.nome === nome)!.id
    const anno = async (quale: number, posti: Record<string, number>) => {
      const [{ id: edizione }] = await db.admin<{ id: string }>(
        "insert into edizioni (anno, prova, stato) values ($1, false, 'conclusa') returning id", [quale],
      )
      for (const [nome, posto] of Object.entries(posti)) {
        await db.admin('insert into risultati (edizione, persona, presente, posto_top5) values ($1, $2, false, $3)', [
          edizione, id(nome), posto,
        ])
      }
    }
    const punteggi = async () => Object.fromEntries(
      (await chiama<{ nome: string; punteggio: number }[]>(REGIA, 'classifica_generale')).map((r) => [r.nome, r.punteggio]),
    )

    // Per avere due persone a 70 bastano due anni diversi: il primo lo saltano a turno.
    await anno(2027, { Prima: 1, Terza: 2 })
    expect([{ da: PARTENZA, vincendo: (await punteggi()).Prima, ultimo: (await punteggi()).Terza }]).toEqual([ESEMPI[0]])
    await anno(2028, { Seconda: 1, Terza: 2 })
    const prima = await punteggi()
    expect([prima.Prima, prima.Seconda]).toEqual([ESEMPI[1].da, ESEMPI[1].da])
    await anno(2029, { Prima: 1, Seconda: 2 })
    const dopo = await punteggi()
    expect({ da: ESEMPI[1].da, vincendo: dopo.Prima, ultimo: dopo.Seconda }).toEqual(ESEMPI[1])
    // Chi salta un anno resta fermo.
    expect(dopo.Terza).toBe(prima.Terza)

    const passi = await db.admin<{ voto: number; punteggio: number; variazione: number }>(
      `select voto::float8 as voto, punteggio::float8 as punteggio, variazione::float8 as variazione
         from private.punteggi() where persona = $1 order by anno`,
      [id('Terza')],
    )
    expect(passi[0].voto).toBe(0)
    expect(passi[0].punteggio - passi[0].variazione).toBe(PARTENZA)
    for (const { voto, punteggio, variazione } of passi) {
      expect((100 * variazione) / (voto - (punteggio - variazione))).toBeCloseTo(SPOSTAMENTO, 8)
    }
  })
})
