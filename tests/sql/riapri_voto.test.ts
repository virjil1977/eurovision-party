import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, piatto, REGIA, righe, uid } from './aiuti'

const [A, B, C] = [uid(11), uid(12), uid(13)] // telefoni degli ospiti

const { db, chiama, leggi, concludi, creaConPiatti, entra, opzioni, canzoni, votaTop5 } = await apriFesta([A, B, C])

/** Votazioni aperte. Anna, alla festa, ha chiuso top 5 e piatti; Bruno, da casa, la top 5; Carla non ha votato. */
async function serata() {
  const id = await creaConPiatti(2027)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await chiama(REGIA, 'imposta_canzoni', id, righe(8))
  const p = await chiama<string>(REGIA, 'salva_piatto', id, piatto(1))
  await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
  await chiama(REGIA, 'imposta_votazione', id, 'piatti', true)
  const c = await canzoni(REGIA, id)
  const persone = {
    a: await entra(A, id, 'Anna'), b: await entra(B, id, 'Bruno', 'casa'), c: await entra(C, id, 'Carla'),
  }
  for (const chi of [A, B]) {
    await votaTop5(chi, id, c.slice(0, 7))
    await chiama(chi, 'chiudi_voto', id, 'top5')
  }
  await chiama(A, 'vota_piatto', p, (await opzioni(A, p))[0]!.id)
  await chiama(A, 'chiudi_voto', id, 'piatti')
  return { id, p, canzoni: c, persone }
}
const riapri = (id: string | null, persona: string | null, gioco: string | null = 'top5', chi: string | null = REGIA) =>
  chiama(chi, 'riapri_voto', id, persona, gioco)
const chiusure = async (id: string) =>
  Object.fromEntries(
    (
      await db.admin<{ nome: string; top5_chiuso: boolean; piatti_chiuso: boolean }>(
        `select nome, top5_chiuso, piatti_chiuso from partecipazioni join persone on persone.id = persona
          where edizione = $1`,
        [id],
      )
    ).map((r) => [r.nome, [r.top5_chiuso, r.piatti_chiuso]]),
  )
const voto = async (chi: string) =>
  (await leggi<{ canzone: string }>(chi, 'select canzone from voti_top5 order by posto')).map((r) => r.canzone)
/** Ogni riga delle partecipazioni con la sua versione: se resta uguale nessuno l'ha riscritta. */
const versioni = () => db.admin('select persona, xmin::text, ctid::text from partecipazioni order by persona')

describe('la regia riapre il voto di un ospite', () => {
  it.each([['alla festa', A, 'a', 'Anna'], ['da casa', B, 'b', 'Bruno']] as const)(
    '%s: le scelte restano, ne cambia una e richiude; per gli altri non cambia nulla',
    async (_dove, tel, chi, nome) => {
      await db.prova(async () => {
        const s = await serata()
        await expect(chiama(tel, 'vota_top5', s.id, 7, s.canzoni[7])).rejects.toThrow('voto_gia_chiuso')
        const tutti = { Anna: [true, true], Bruno: [true, false], Carla: [false, false] }
        expect(await chiusure(s.id)).toEqual(tutti)

        await riapri(s.id, s.persone[chi])
        expect(await chiusure(s.id)).toEqual({ ...tutti, [nome]: [false, tutti[nome][1]] })
        expect(await voto(tel)).toEqual(s.canzoni.slice(0, 7))
        await chiama(tel, 'vota_top5', s.id, 7, s.canzoni[7])
        await chiama(tel, 'chiudi_voto', s.id, 'top5')
        expect(await voto(tel)).toEqual([...s.canzoni.slice(0, 6), s.canzoni[7]])
        expect(await chiusure(s.id)).toEqual(tutti)
        expect(await voto(tel === A ? B : A)).toEqual(s.canzoni.slice(0, 7))
      })
    },
  )

  it('i piatti si riaprono da soli, senza la top 5', async () => {
    await db.prova(async () => {
      const s = await serata()
      await riapri(s.id, s.persone.a, 'piatti')
      expect(await chiusure(s.id)).toMatchObject({ Anna: [true, false], Bruno: [true, false] })
      await chiama(A, 'vota_piatto', s.p, (await opzioni(A, s.p))[1]!.id)
      await chiama(A, 'chiudi_voto', s.id, 'piatti')
    })
  })

  it('ripetuta, o su un voto mai chiuso, non dà errore e non cambia nulla', async () => {
    await db.prova(async () => {
      const s = await serata()
      await riapri(s.id, s.persone.a)
      const prima = await versioni()
      await riapri(s.id, s.persone.a)
      await riapri(s.id, s.persone.c)
      expect(await versioni()).toEqual(prima)
    })
  })
})

describe('non si riapre', () => {
  it('da un ospite, nemmeno il proprio, né da un altro account o senza accesso', async () => {
    await db.prova(async () => {
      const s = await serata()
      for (const chi of [A, B, ESTRANEO]) {
        await expect(riapri(s.id, s.persone.a, 'top5', chi)).rejects.toThrow('non_autorizzato')
      }
      await expect(riapri(s.id, s.persone.a, 'top5', null)).rejects.toThrow('permission denied')
      expect(await chiusure(s.id)).toMatchObject({ Anna: [true, true] })
    })
  })

  it('con un gioco sconosciuto, a chi non partecipa o in un’edizione che non c’è', async () => {
    await db.prova(async () => {
      const s = await serata()
      for (const gioco of [null, 'finale', '']) {
        await expect(riapri(s.id, s.persone.a, gioco)).rejects.toThrow('dati_non_validi')
      }
      for (const persona of [null, uid(99)]) await expect(riapri(s.id, persona)).rejects.toThrow('dati_non_validi')
      for (const id of [null, uid(99)]) await expect(riapri(id, s.persone.a)).rejects.toThrow('dati_non_validi')
    })
  })

  it('a votazione chiusa per tutti; riaperta quella, sì', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(REGIA, 'imposta_votazione', s.id, 'top5', false)
      await expect(riapri(s.id, s.persone.a)).rejects.toThrow('votazione_chiusa')
      // Conta la votazione di quel gioco, non dell'altro.
      await riapri(s.id, s.persone.a, 'piatti')
      await chiama(REGIA, 'imposta_votazione', s.id, 'top5', true)
      await riapri(s.id, s.persone.a)
      await chiama(REGIA, 'imposta_votazione', s.id, 'piatti', false)
      await expect(riapri(s.id, s.persone.b, 'piatti')).rejects.toThrow('votazione_chiusa')
      expect(await chiusure(s.id)).toMatchObject({ Anna: [false, false], Bruno: [true, false] })
    })
  })

  it('a show di quel gioco avviato, anche finito; annullato l’avvio e riaperta la votazione, sì', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(REGIA, 'imposta_risultato', s.id, s.canzoni.slice(0, 7))
      const passo = async (azione: string, persona: string | null = null) => {
        const { versione } = await chiama<{ versione: number }>(REGIA, 'show_vista', s.id)
        return chiama<{ top5Finito: boolean }>(REGIA, 'show_azione', s.id, versione, azione, persona)
      }
      await passo('avvia_top5')
      await expect(riapri(s.id, s.persone.a)).rejects.toThrow('show_iniziato')
      await riapri(s.id, s.persone.a, 'piatti')

      await passo('indietro')
      await expect(riapri(s.id, s.persone.a)).rejects.toThrow('votazione_chiusa')
      await chiama(REGIA, 'imposta_votazione', s.id, 'top5', true)
      await riapri(s.id, s.persone.a)

      await passo('avvia_top5')
      let finito = false
      for (const chi of [s.persone.a, s.persone.b]) {
        await passo('scegli', chi)
        finito = (await passo('mostra')).top5Finito
      }
      expect(finito).toBe(true)
      await expect(riapri(s.id, s.persone.b)).rejects.toThrow('show_iniziato')
      await passo('avvia_piatti')
      await expect(riapri(s.id, s.persone.b, 'piatti')).rejects.toThrow('show_iniziato')
    })
  })

  it('a edizione conclusa', async () => {
    await db.prova(async () => {
      const s = await serata()
      await concludi(s.id)
      await expect(riapri(s.id, s.persone.a)).rejects.toThrow('edizione_conclusa')
    })
  })
})

// PGlite non ha la diretta: si controlla ciò da cui dipende, cioè che la tabella vi sia trasmessa con le modifiche,
// che la riga cambi e che la veda, fra gli ospiti, solo il suo.
it('la modifica arriva in diretta al telefono dell’ospite, e solo al suo', async () => {
  await db.prova(async () => {
    const s = await serata()
    expect(
      await db.admin(
        `select p.pubupdate from pg_publication p join pg_publication_tables t using (pubname)
          where p.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = 'partecipazioni'`,
      ),
    ).toEqual([{ pubupdate: true }])
    const righe = (chi: string) => leggi(chi, 'select persona, top5_chiuso from partecipazioni where edizione = $1', [s.id])
    const prima = await versioni()
    await riapri(s.id, s.persone.a)
    const dopo = await versioni()
    expect(dopo.filter((r, i) => r.ctid !== prima[i]!.ctid).map((r) => r.persona)).toEqual([s.persone.a])
    expect(await righe(A)).toEqual([{ persona: s.persone.a, top5_chiuso: false }])
    expect(await righe(B)).toEqual([{ persona: s.persone.b, top5_chiuso: true }])
  })
})
