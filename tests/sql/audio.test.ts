import { expect, it } from 'vitest'
import { apriFesta, ESTRANEO, REGIA, righe, uid } from './aiuti'

const A = uid(11) // telefono dell'ospite

const { db, chiama, leggi, concludi, entra, canzoni, votaTop5 } = await apriFesta([A])

/** Serata in corso, con un voto completo e il risultato: lo show può partire. */
async function serata() {
  const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await chiama(REGIA, 'imposta_canzoni', id, righe(6))
  await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
  await entra(A, id, 'Anna')
  const c = (await canzoni(REGIA, id)).slice(0, 5)
  await votaTop5(A, id, c)
  await chiama(REGIA, 'imposta_risultato', id, c)
  return id
}
const imposta = (id: string | null, effetti: boolean | null, musica: boolean | null, chi: string | null = REGIA) =>
  chiama(chi, 'imposta_audio', id, effetti, musica)
const audio = async (chi: string, id: string) => {
  const [e] = await leggi<{ audio_effetti: boolean; audio_musica: boolean }>(
    chi, 'select audio_effetti, audio_musica from edizioni where id = $1', [id],
  )
  return [e!.audio_effetti, e!.audio_musica]
}
/** Se resta uguale nessuno ha riscritto la riga, e la diretta non avvisa. */
const versione = (id: string) => db.admin('select xmin::text, ctid::text from edizioni where id = $1', [id])

it('di partenza effetti e musica sono accesi; la regia spegne e riaccende ognuno per conto suo', async () => {
  await db.prova(async () => {
    const id = await serata()
    expect(await audio(REGIA, id)).toEqual([true, true])
    await imposta(id, false, true)
    expect(await audio(REGIA, id)).toEqual([false, true])
    await imposta(id, true, false)
    expect(await audio(REGIA, id)).toEqual([true, false])
  })
})

it('non li cambia un ospite, né un altro account o senza accesso', async () => {
  await db.prova(async () => {
    const id = await serata()
    for (const chi of [A, ESTRANEO]) await expect(imposta(id, false, false, chi)).rejects.toThrow('non_autorizzato')
    await expect(imposta(id, false, false, null)).rejects.toThrow('permission denied')
    expect(await audio(REGIA, id)).toEqual([true, true])
  })
})

it('respinge i valori mancanti e un’edizione che non c’è', async () => {
  await db.prova(async () => {
    const id = await serata()
    await expect(imposta(id, null, true)).rejects.toThrow('dati_non_validi')
    await expect(imposta(id, true, null)).rejects.toThrow('dati_non_validi')
    for (const altra of [null, uid(99)]) await expect(imposta(altra, true, true)).rejects.toThrow('dati_non_validi')
    expect(await audio(REGIA, id)).toEqual([true, true])
  })
})

it('a serata conclusa si può ancora spegnere', async () => {
  await db.prova(async () => {
    const id = await serata()
    await concludi(id)
    await imposta(id, false, false)
    expect(await audio(REGIA, id)).toEqual([false, false])
  })
})

it('a metà show cambia solo l’audio: la vista, con la sua versione, resta la stessa', async () => {
  await db.prova(async () => {
    const id = await serata()
    const vista = () => chiama<{ versione: number; fase: string }>(REGIA, 'show_vista', id)
    await chiama(REGIA, 'show_azione', id, (await vista()).versione, 'avvia_top5', null)
    const prima = await vista()
    expect(prima.fase).toBe('top5')
    const altro = () => db.admin("select to_jsonb(e) - 'audio_effetti' - 'audio_musica' as e from edizioni e where id = $1", [id])
    const edizione = await altro()
    await imposta(id, false, false)
    expect(await vista()).toEqual(prima)
    expect(await altro()).toEqual(edizione)
  })
})

// PGlite non ha la diretta: si controlla ciò da cui dipende, cioè che la tabella vi sia trasmessa con le modifiche
// e che la riga cambi.
it('la modifica arriva in diretta alla TV; ripetuta uguale non avvisa nessuno', async () => {
  await db.prova(async () => {
    const id = await serata()
    expect(
      await db.admin(
        `select p.pubupdate from pg_publication p join pg_publication_tables t using (pubname)
          where p.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = 'edizioni'
            and t.attnames @> array['audio_effetti', 'audio_musica']::name[]`,
      ),
    ).toEqual([{ pubupdate: true }])
    const prima = await versione(id)
    await imposta(id, true, true)
    expect(await versione(id)).toEqual(prima)
    await imposta(id, true, false)
    expect(await versione(id)).not.toEqual(prima)
  })
})
