import { expect, it } from 'vitest'
import type { InClassifica, RigaGenerale } from '../../src/api/tipi'
import { conLaSerata, ESEMPI, PARTENZA, SPOSTAMENTO } from '../../src/lib/punteggio'
import { apriFesta, REGIA } from './aiuti'

// La regola scritta nella pagina «Classifica» si ricava qui dalle funzioni del database: se cambia il calcolo e non il
// testo, o viceversa, questo test non passa.

const { db, chiama } = await apriFesta([])

it('i numeri di «Come si calcola» sono quelli del database', async () => {
  await db.prova(async () => {
    // Tre persone, due anni: vince sempre Prima; Seconda vince e poi arriva ultima; Terza sempre dietro.
    const persone = await db.admin<{ id: string; nome: string }>(
      `insert into persone (nome, chiave)
       select n, n from unnest(array['Prima', 'Seconda', 'Terza']) n returning id, nome`,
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

it('la classifica mostrata sul podio è quella che il database darà dopo il salvataggio', async () => {
  await db.prova(async () => {
    const persone = await db.admin<{ id: string; nome: string }>(
      `insert into persone (nome, chiave)
       select 'P' || lpad(n::text, 2, '0'), 'q' || n from generate_series(1, 9) n returning id, nome`,
    )
    let caso = 11
    const tira = (quanti: number) => (caso = (caso * 16807) % 2147483647) % quanti
    let esordi = 0
    for (const anno of [2027, 2028, 2029, 2030, 2031, 2032]) {
      // Ogni anno manca qualcuno, e i pari merito sono frequenti.
      const inGara = persone.filter(() => tira(4) > 0).map((p) => ({ ...p, punti: tira(6) }))
      const serata = inGara.map((p): InClassifica => ({
        ...p, foto: null, presente: true, posto: 1 + inGara.filter((x) => x.punti > p.punti).length,
      }))
      const prima = await chiama<RigaGenerale[]>(REGIA, 'classifica_generale')
      const prevista = conLaSerata(prima, serata, anno)

      const [{ id }] = await db.admin<{ id: string }>(
        "insert into edizioni (anno, prova, stato) values ($1, false, 'conclusa') returning id", [anno],
      )
      for (const r of serata) {
        await db.admin('insert into risultati (edizione, persona, presente, posto_top5) values ($1, $2, true, $3)', [id, r.id, r.posto])
      }
      const vera = await chiama<RigaGenerale[]>(REGIA, 'classifica_generale')
      const breve = (r: { id: string; posto: number; dopo: number }) => [r.id, r.posto, r.dopo]
      expect(prevista.map(breve)).toEqual(vera.map((r) => [r.persona, r.posto, r.punteggio]))
      for (const r of prevista) {
        const era = prima.find((x) => x.persona === r.id)
        // Chi è alla prima volta parte da 50, e i posti di prima si contano anche con lui.
        expect(r.prima).toBe(era ? era.punteggio : PARTENZA)
        expect(r.postoPrima).toBe(1 + prevista.filter((x) => x.prima! > r.prima!).length)
        if (!era) esordi++
        else if (r.presente) expect(r.dopo - era.punteggio).toBe(vera.find((x) => x.persona === r.id)!.variazione)
      }
      // A serata salvata la TV può ricaricarsi: deve venire uguale.
      expect(conLaSerata(vera, serata, anno)).toEqual(prevista)
    }
    expect(esordi).toBeGreaterThan(5)
  })
})
