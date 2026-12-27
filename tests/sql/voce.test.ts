import { expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, uid } from './aiuti'

const A = uid(11) // telefono dell'ospite

const { db, chiama, leggi, concludi, entra } = await apriFesta([A])

const serata = async () => {
  const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await entra(A, id, 'Anna')
  return id
}
const imposta = (id: string | null, voce: boolean | null, lingua: string | null, chi: string | null = REGIA) =>
  chiama(chi, 'imposta_voce', id, voce, lingua)
const voce = async (chi: string, id: string) => {
  const [e] = await leggi<{ audio_voce: boolean; audio_lingua: string }>(chi, 'select audio_voce, audio_lingua from edizioni where id = $1', [id])
  return [e!.audio_voce, e!.audio_lingua]
}

it('di partenza parla inglese; la regia la spegne e le cambia lingua, anche a serata conclusa, senza toccare gli altri suoni', async () => {
  await db.prova(async () => {
    const id = await serata()
    expect(await voce(A, id)).toEqual([true, 'en'])
    await imposta(id, true, 'it')
    expect(await voce(A, id)).toEqual([true, 'it'])
    const altro = () => db.admin("select to_jsonb(e) - 'audio_voce' - 'audio_lingua' as e from edizioni e where id = $1", [id])
    await concludi(id)
    const prima = await altro()
    await imposta(id, false, 'it')
    expect(await voce(A, id)).toEqual([false, 'it'])
    expect(await altro()).toEqual(prima)
  })
})

it('la cambia solo la regia, e solo con valori che esistono', async () => {
  await db.prova(async () => {
    const id = await serata()
    for (const chi of [A, ESTRANEO]) await expect(imposta(id, false, 'it', chi)).rejects.toThrow('non_autorizzato')
    await expect(imposta(id, false, 'it', null)).rejects.toThrow('permission denied')
    await expect(imposta(id, null, 'it')).rejects.toThrow('dati_non_validi')
    for (const lingua of [null, 'fr', '']) await expect(imposta(id, true, lingua)).rejects.toThrow('dati_non_validi')
    for (const altra of [null, uid(99)]) await expect(imposta(altra, true, 'it')).rejects.toThrow('dati_non_validi')
    expect(await voce(REGIA, id)).toEqual([true, 'en'])
  })
})

it('ripetuta uguale non riscrive la riga, e la diretta non avvisa nessuno', async () => {
  await db.prova(async () => {
    const id = await serata()
    const versione = () => db.admin('select xmin::text, ctid::text from edizioni where id = $1', [id])
    const prima = await versione()
    await imposta(id, true, 'en')
    expect(await versione()).toEqual(prima)
    await imposta(id, true, 'it')
    expect(await versione()).not.toEqual(prima)
  })
})
