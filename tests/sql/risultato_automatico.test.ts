import { expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, uid } from './aiuti'

const A = uid(11)
const { db, chiama, leggi, entra } = await apriFesta([A])

const serata = async () => {
  const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
  await chiama(REGIA, 'imposta_canzoni', id, JSON.stringify(
    Array.from({ length: 8 }, (_, i) => ({ paese: `Paese ${i}`, artista: 'A', titolo: 'T', ordine: i + 1, video: null })),
  ))
  const c = (await leggi<{ id: string }>(REGIA, 'select id from canzoni where edizione = $1 order by ordine', [id])).map((r) => r.id)
  return { id, c }
}
const segreti = async (id: string) =>
  (await leggi<{ risultato: string[] | null; risultato_auto: boolean; letto: boolean }>(
    REGIA, 'select risultato, risultato_auto, risultato_letto is not null as letto from edizioni_segreti where edizione = $1', [id],
  ))[0]!

it('parte spento e non fa nulla; acceso, quello automatico segna quando è arrivato, quello a mano lo spegne e resta', async () => {
  await db.prova(async () => {
    const { id, c } = await serata()
    expect(await segreti(id)).toEqual({ risultato: null, risultato_auto: false, letto: false })
    await chiama(REGIA, 'risultato_automatico', id, c.slice(0, 7))
    expect(await segreti(id)).toMatchObject({ risultato: null, letto: false })
    await chiama(REGIA, 'imposta_risultato_auto', id, true)
    await chiama(REGIA, 'risultato_automatico', id, c.slice(0, 7))
    expect(await segreti(id)).toEqual({ risultato: c.slice(0, 7), risultato_auto: true, letto: true })
    await chiama(REGIA, 'imposta_risultato', id, c.slice(1))
    expect(await segreti(id)).toEqual({ risultato: c.slice(1), risultato_auto: false, letto: false })
    await chiama(REGIA, 'risultato_automatico', id, c.slice(0, 7))
    expect(await segreti(id)).toEqual({ risultato: c.slice(1), risultato_auto: false, letto: false })
    await chiama(REGIA, 'imposta_risultato_auto', id, true)
    await chiama(REGIA, 'risultato_automatico', id, c.slice(0, 7))
    expect(await segreti(id)).toMatchObject({ risultato: c.slice(0, 7), letto: true })
  })
})

it('solo la regia, solo con dati buoni', async () => {
  await db.prova(async () => {
    const { id, c } = await serata()
    await chiama(REGIA, 'imposta_stato', id, 'in_corso')
    await entra(A, id, 'Anna')
    for (const chi of [A, ESTRANEO]) {
      await expect(chiama(chi, 'risultato_automatico', id, c.slice(0, 7))).rejects.toThrow('non_autorizzato')
      await expect(chiama(chi, 'imposta_risultato_auto', id, false)).rejects.toThrow('non_autorizzato')
    }
    await chiama(REGIA, 'imposta_risultato_auto', id, true)
    await expect(chiama(REGIA, 'risultato_automatico', id, c.slice(0, 6))).rejects.toThrow('dati_non_validi')
    await expect(chiama(REGIA, 'imposta_risultato_auto', id, null)).rejects.toThrow('dati_non_validi')
    expect(await leggi(A, 'select * from edizioni_segreti')).toEqual([])
  })
})
