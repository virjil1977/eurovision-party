import { beforeAll, describe, expect, it } from 'vitest'
import { apriDb, type Db } from './base'

const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const REGIA = uid(1)
const ESTRANEO = uid(2) // account con email, non in private.host
const [A, B, C] = [uid(11), uid(12), uid(13)] // telefoni degli ospiti

let db: Db

beforeAll(async () => {
  db = await apriDb()
  await db.admin(
    `insert into auth.users (id, email)
     values ($1, 'regia@example.com'), ($2, 'estraneo@example.com'), ($3, null), ($4, null), ($5, null)`,
    [REGIA, ESTRANEO, A, B, C],
  )
  await db.admin('insert into private.host values ($1)', [REGIA])
})

/** Una chiamata a funzione come quell'utente; restituisce il valore. */
async function chiama<T = unknown>(chi: string | null, fn: string, ...args: unknown[]): Promise<T> {
  const segni = args.map((_, i) => `$${i + 1}`).join(', ')
  const [r] = await db.come(chi, (q) => q<{ v: T }>(`select public.${fn}(${segni}) as v`, args))
  return r.v
}

const leggi = <T = Record<string, unknown>>(chi: string | null, sql: string, params?: unknown[]) =>
  db.come(chi, (q) => q<T>(sql, params))

// La conclusione vera arriva con una migrazione successiva.
const concludi = (id: string) => db.admin("update edizioni set stato = 'conclusa' where id = $1", [id])

async function entra(tel: string, id: string, nome: string) {
  const [{ codice }] = await leggi<{ codice: string }>(
    REGIA,
    'select codice from edizioni_segreti where edizione = $1',
    [id],
  )
  const r = await chiama<{ esito: string; persona: string }>(tel, 'entra', codice, nome, 'Prova', '1234')
  expect(r.esito).toBe('ok')
  return r.persona
}

const riga = (n: number) => ({ ordine: n, paese: `Paese ${n}`, artista: `Artista ${n}`, titolo: `Titolo ${n}` })
const righe = (quante: number) => Array.from({ length: quante }, (_, i) => riga(i + 1))

const piatto = (ordine: number, altro: object = {}) => ({
  ordine,
  nome: `Piatto ${ordine}`,
  ingredienti: ['Farina', 'Uova'],
  allergeni: 'glutine, uova',
  misterioso: 'Cannella',
  sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice'],
  ...altro,
})

interface Opzione {
  id: string
  testo: string
  ordine: number
}
const opzioni = (chi: string, p: string) =>
  leggi<Opzione>(chi, 'select id, testo, ordine from piatti_opzioni where piatto = $1 order by ordine', [p])

const canzoni = async (chi: string, id: string) =>
  (await leggi<{ id: string }>(chi, 'select id from canzoni where edizione = $1 order by ordine', [id])).map(
    (r) => r.id,
  )

const segreto = async (p: string) =>
  (
    await leggi<{ testo: string }>(
      REGIA,
      'select o.testo from piatti_segreti s join piatti_opzioni o on o.id = s.opzione where s.piatto = $1',
      [p],
    )
  )[0]?.testo

/** Edizione in corso con 6 canzoni, 2 piatti, gli ospiti A e B, votazioni aperte. */
async function serata(anno = 2027) {
  const id = await chiama<string>(REGIA, 'crea_edizione', anno, false)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await chiama(REGIA, 'imposta_canzoni', id, righe(6))
  const p1 = await chiama<string>(REGIA, 'salva_piatto', id, piatto(1))
  const p2 = await chiama<string>(REGIA, 'salva_piatto', id, piatto(2))
  await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
  await chiama(REGIA, 'imposta_votazione', id, 'piatti', true)
  const persone = { a: await entra(A, id, 'Anna'), b: await entra(B, id, 'Bruno') }
  return { id, p1, p2, persone, canzoni: await canzoni(REGIA, id) }
}

const votaTop5 = async (chi: string, id: string, scelte: string[]) => {
  for (const [i, c] of scelte.entries()) await chiama(chi, 'vota_top5', id, i + 1, c)
}
const miaTop5 = (chi: string) => leggi(chi, 'select posto, canzone from voti_top5 order by posto')

describe('voto top 5', () => {
  it('salva, cambia e toglie una scelta', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await chiama(A, 'vota_top5', id, 1, c[0])
      await chiama(A, 'vota_top5', id, 5, c[1])
      await chiama(A, 'vota_top5', id, 1, c[2])
      await chiama(A, 'vota_top5', id, 1, c[2])
      expect(await miaTop5(A)).toEqual([
        { posto: 1, canzone: c[2] },
        { posto: 5, canzone: c[1] },
      ])
      await chiama(A, 'vota_top5', id, 5, null)
      expect(await miaTop5(A)).toEqual([{ posto: 1, canzone: c[2] }])
    })
  })

  it('la stessa canzone in due posti: canzone_gia_scelta; due ospiti invece possono sceglierla', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await votaTop5(A, id, [c[0], c[1]])
      await expect(chiama(A, 'vota_top5', id, 3, c[0])).rejects.toThrow('canzone_gia_scelta')
      await expect(chiama(A, 'vota_top5', id, 2, c[0])).rejects.toThrow('canzone_gia_scelta')
      expect(await miaTop5(A)).toHaveLength(2)
      await chiama(B, 'vota_top5', id, 1, c[0])
    })
  })

  it('canzone di un’altra edizione: non_autorizzato; posto inesistente: dati_non_validi', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await chiama(REGIA, 'imposta_canzoni', altra, righe(1))
      const [estranea] = await canzoni(REGIA, altra)
      await expect(chiama(A, 'vota_top5', id, 1, estranea)).rejects.toThrow('non_autorizzato')
      await expect(chiama(A, 'vota_top5', id, 1, uid(99))).rejects.toThrow('non_autorizzato')
      for (const posto of [0, 6, null]) {
        await expect(chiama(A, 'vota_top5', id, posto, c[0])).rejects.toThrow('dati_non_validi')
        await expect(chiama(A, 'vota_top5', id, posto, null)).rejects.toThrow('dati_non_validi')
      }
    })
  })
})

describe('voto dei piatti', () => {
  it('salva, cambia e toglie una risposta', async () => {
    await db.prova(async () => {
      const { p1 } = await serata()
      const o = await opzioni(A, p1)
      await chiama(A, 'vota_piatto', p1, o[0].id)
      await chiama(A, 'vota_piatto', p1, o[3].id)
      expect(await leggi(A, 'select piatto, opzione from voti_piatti')).toEqual([{ piatto: p1, opzione: o[3].id }])
      await chiama(A, 'vota_piatto', p1, null)
      expect(await leggi(A, 'select * from voti_piatti')).toEqual([])
    })
  })

  it('possibilità di un altro piatto, o piatto inesistente: non_autorizzato', async () => {
    await db.prova(async () => {
      const { p1, p2 } = await serata()
      const [altra] = await opzioni(A, p2)
      await expect(chiama(A, 'vota_piatto', p1, altra.id)).rejects.toThrow('non_autorizzato')
      await expect(chiama(A, 'vota_piatto', p1, uid(99))).rejects.toThrow('non_autorizzato')
      await expect(chiama(A, 'vota_piatto', uid(99), altra.id)).rejects.toThrow('non_autorizzato')
    })
  })
})

describe('quando si può votare', () => {
  /** Le tre funzioni dell'ospite per il gioco indicato, con dati validi. */
  async function tentativi(chi: string, s: Awaited<ReturnType<typeof serata>>, gioco: 'top5' | 'piatti') {
    const [o] = await opzioni(REGIA, s.p1)
    return gioco === 'top5'
      ? [
          () => chiama(chi, 'vota_top5', s.id, 1, s.canzoni[0]),
          () => chiama(chi, 'vota_top5', s.id, 1, null),
          () => chiama(chi, 'chiudi_voto', s.id, 'top5'),
        ]
      : [
          () => chiama(chi, 'vota_piatto', s.p1, o.id),
          () => chiama(chi, 'vota_piatto', s.p1, null),
          () => chiama(chi, 'chiudi_voto', s.id, 'piatti'),
        ]
  }

  it('votazione chiusa dalla regia: votazione_chiusa, solo per quel gioco', async () => {
    await db.prova(async () => {
      const s = await serata()
      for (const [chiuso, aperto] of [['top5', 'piatti'], ['piatti', 'top5']] as const) {
        await chiama(REGIA, 'imposta_votazione', s.id, chiuso, false)
        for (const t of await tentativi(A, s, chiuso)) await expect(t()).rejects.toThrow('votazione_chiusa')
        await (await tentativi(A, s, aperto))[0]()
        await chiama(REGIA, 'imposta_votazione', s.id, chiuso, true)
      }
    })
  })

  it('edizione non in corso: votazione_chiusa anche con la votazione aperta', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(REGIA, 'imposta_stato', s.id, 'preparazione')
      for (const g of ['top5', 'piatti'] as const) {
        for (const t of await tentativi(A, s, g)) await expect(t()).rejects.toThrow('votazione_chiusa')
      }
      await concludi(s.id)
      for (const g of ['top5', 'piatti'] as const) {
        for (const t of await tentativi(A, s, g)) await expect(t()).rejects.toThrow('votazione_chiusa')
      }
    })
  })

  it('chi non partecipa: non_autorizzato, regia compresa', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(REGIA, 'rimuovi_partecipante', s.id, s.persone.b)
      for (const chi of [B, C, ESTRANEO, REGIA]) {
        for (const g of ['top5', 'piatti'] as const) {
          for (const t of await tentativi(chi, s, g)) await expect(t()).rejects.toThrow('non_autorizzato')
        }
      }
      await expect(chiama(A, 'vota_top5', uid(99), 1, s.canzoni[0])).rejects.toThrow('non_autorizzato')
    })
  })

  it('chiudi_voto top5: serve la cinquina intera, poi voto_gia_chiuso anche se la regia riapre', async () => {
    await db.prova(async () => {
      const s = await serata()
      await votaTop5(A, s.id, s.canzoni.slice(0, 4))
      await expect(chiama(A, 'chiudi_voto', s.id, 'top5')).rejects.toThrow('voto_incompleto')
      await chiama(A, 'vota_top5', s.id, 5, s.canzoni[4])
      await chiama(A, 'chiudi_voto', s.id, 'top5')
      expect(await leggi(A, 'select top5_chiuso, piatti_chiuso from partecipazioni')).toEqual([
        { top5_chiuso: true, piatti_chiuso: false },
      ])

      await chiama(REGIA, 'imposta_votazione', s.id, 'top5', false)
      await chiama(REGIA, 'imposta_votazione', s.id, 'top5', true)
      for (const t of await tentativi(A, s, 'top5')) await expect(t()).rejects.toThrow('voto_gia_chiuso')
      expect(await miaTop5(A)).toHaveLength(5)
      // Il secondo gioco e gli altri ospiti restano aperti.
      await (await tentativi(A, s, 'piatti'))[0]()
      await (await tentativi(B, s, 'top5'))[0]()
    })
  })

  it('chiudi_voto piatti: una risposta per ogni piatto', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(A, 'vota_piatto', s.p1, (await opzioni(A, s.p1))[0].id)
      await expect(chiama(A, 'chiudi_voto', s.id, 'piatti')).rejects.toThrow('voto_incompleto')
      await chiama(A, 'vota_piatto', s.p2, (await opzioni(A, s.p2))[0].id)
      await chiama(A, 'chiudi_voto', s.id, 'piatti')
      for (const t of await tentativi(A, s, 'piatti')) await expect(t()).rejects.toThrow('voto_gia_chiuso')
      await (await tentativi(A, s, 'top5'))[0]()
    })
  })

  it('chiudi_voto senza piatti: voto_incompleto; gioco inesistente: dati_non_validi', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(REGIA, 'elimina_piatto', s.p1)
      await chiama(REGIA, 'elimina_piatto', s.p2)
      await expect(chiama(A, 'chiudi_voto', s.id, 'piatti')).rejects.toThrow('voto_incompleto')
      for (const g of ['finale', null]) {
        await expect(chiama(A, 'chiudi_voto', s.id, g)).rejects.toThrow('dati_non_validi')
      }
    })
  })
})

describe('chi legge che cosa', () => {
  it('i voti li legge solo chi li ha dati, nemmeno la regia', async () => {
    await db.prova(async () => {
      const s = await serata()
      await votaTop5(A, s.id, s.canzoni.slice(0, 5))
      await chiama(A, 'vota_piatto', s.p1, (await opzioni(A, s.p1))[0].id)
      for (const [t, sue] of [['voti_top5', 5], ['voti_piatti', 1]] as const) {
        expect(await leggi(A, `select * from ${t}`)).toHaveLength(sue)
        for (const chi of [B, C, REGIA]) expect(await leggi(chi, `select * from ${t}`), t).toEqual([])
      }
    })
  })

  it('la risposta giusta non arriva agli ospiti finché i piatti non sono svelati', async () => {
    await db.prova(async () => {
      const s = await serata()
      expect(await leggi(A, 'select * from piatti_segreti')).toEqual([])
      expect(await leggi(REGIA, 'select * from piatti_segreti')).toHaveLength(2)
      expect(Object.keys((await leggi(A, 'select * from piatti'))[0]).sort()).toEqual(
        ['allergeni', 'edizione', 'id', 'immagine', 'ingredienti', 'nome', 'ordine'],
      )
      expect(Object.keys((await leggi(A, 'select * from piatti_opzioni'))[0]).sort()).toEqual(
        ['id', 'ordine', 'piatto', 'testo'],
      )
      await db.admin('update edizioni set piatti_svelati = true where id = $1', [s.id])
      expect(await leggi(A, 'select * from piatti_segreti')).toHaveLength(2)
      expect(await leggi(C, 'select * from piatti_segreti')).toEqual([])
    })
  })

  it('le colonne di sistema, che tradirebbero la risposta e i voti altrui, non si leggono', async () => {
    await db.prova(async () => {
      const s = await serata()
      await chiama(B, 'vota_top5', s.id, 1, s.canzoni[0])
      // Il motivo del divieto: la chiave esterna blocca la riga indicata e lascia il segno in xmax.
      const segnate = await db.admin<{ testo: string }>(
        "select testo from piatti_opzioni where piatto = $1 and xmax::text <> '0'",
        [s.p1],
      )
      expect(segnate).toEqual([{ testo: 'Cannella' }])
      for (const t of ['canzoni', 'piatti', 'piatti_opzioni']) {
        for (const colonna of ['xmax', 'xmin', 'ctid']) {
          for (const chi of [A, REGIA]) {
            await expect(leggi(chi, `select ${colonna} from ${t}`), `${t}.${colonna}`).rejects.toThrow(
              'permission denied',
            )
          }
        }
      }
    })
  })

  it('canzoni e piatti: solo chi partecipa a quell’edizione e la regia', async () => {
    await db.prova(async () => {
      await serata()
      const conta = async (chi: string) => {
        const n = []
        for (const t of ['canzoni', 'piatti', 'piatti_opzioni']) n.push((await leggi(chi, `select * from ${t}`)).length)
        return n
      }
      expect(await conta(A)).toEqual([6, 2, 10])
      expect(await conta(REGIA)).toEqual([6, 2, 10])
      expect(await conta(C)).toEqual([0, 0, 0])
      expect(await conta(ESTRANEO)).toEqual([0, 0, 0])
    })
  })

  it('anon non legge le tabelle e non esegue le funzioni', async () => {
    for (const t of ['canzoni', 'voti_top5', 'piatti', 'piatti_opzioni', 'piatti_segreti', 'voti_piatti']) {
      await expect(leggi(null, `select * from ${t}`), t).rejects.toThrow('permission denied')
    }
    await expect(chiama(null, 'vota_top5', uid(99), 1, null)).rejects.toThrow('permission denied')
    await expect(chiama(null, 'stato_serata', uid(99))).rejects.toThrow('permission denied')
  })

  it('le funzioni della regia rifiutano ospiti e account con email qualsiasi', async () => {
    await db.prova(async () => {
      const s = await serata()
      const chiamate: [string, ...unknown[]][] = [
        ['imposta_canzoni', s.id, []],
        ['salva_piatto', s.id, piatto(3)],
        ['elimina_piatto', s.p1],
        ['elimina_piatto', uid(99)],
        ['imposta_risultato', s.id, s.canzoni.slice(0, 5)],
        ['stato_serata', s.id],
      ]
      for (const chi of [A, ESTRANEO]) {
        for (const [fn, ...args] of chiamate) {
          await expect(chiama(chi, fn, ...args), fn).rejects.toThrow('non_autorizzato')
        }
      }
    })
  })

  it('stato_serata: conteggi e chiusure, mai le scelte', async () => {
    await db.prova(async () => {
      const s = await serata()
      await votaTop5(B, s.id, s.canzoni.slice(0, 5))
      await chiama(B, 'chiudi_voto', s.id, 'top5')
      await chiama(B, 'vota_piatto', s.p1, (await opzioni(B, s.p1))[0].id)
      const vuoto = { cognome: 'Prova', foto: null, top5_scelti: 0, top5_chiuso: false, piatti_scelti: 0, piatti_chiuso: false }
      expect(await chiama(REGIA, 'stato_serata', s.id)).toEqual([
        { ...vuoto, persona: s.persone.a, nome: 'Anna' },
        { ...vuoto, persona: s.persone.b, nome: 'Bruno', top5_scelti: 5, top5_chiuso: true, piatti_scelti: 1 },
      ])
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      expect(await chiama(REGIA, 'stato_serata', altra)).toEqual([])
    })
  })
})

describe('canzoni', () => {
  const elenco = (id: string) =>
    leggi(REGIA, 'select id, ordine, paese, artista, titolo from canzoni where edizione = $1 order by ordine', [id])

  it('sostituisce l’elenco: tiene chi ha l’id, riordina, aggiunge e toglie', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      await votaTop5(A, id, [c[0]])
      await chiama(REGIA, 'imposta_canzoni', id, [
        { ...riga(1), id: c[1] },
        { ...riga(2), id: c[0], titolo: ' Titolo  corretto ' },
        riga(3),
      ])
      expect(await elenco(id)).toEqual([
        { ...riga(1), id: c[1] },
        { ...riga(2), id: c[0], titolo: 'Titolo corretto' },
        { ...riga(3), id: expect.any(String) },
      ])
      expect(await miaTop5(A)).toEqual([{ posto: 1, canzone: c[0] }])
    })
  })

  it('non toglie una canzone votata o nel risultato, e non cambia nulla', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      const prima = await elenco(id)
      const senza = (n: number) => prima.filter((_, i) => i !== n)
      await votaTop5(A, id, [c[5]])
      await expect(chiama(REGIA, 'imposta_canzoni', id, senza(5))).rejects.toThrow('canzone_votata')
      await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 5))
      await expect(chiama(REGIA, 'imposta_canzoni', id, senza(0))).rejects.toThrow('canzone_nel_risultato')
      expect(await elenco(id)).toEqual(prima)
    })
  })

  it('righe non valide: dati_non_validi, e l’elenco resta quello di prima', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      const prima = await elenco(id)
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await chiama(REGIA, 'imposta_canzoni', altra, righe(1))
      const [estranea] = await canzoni(REGIA, altra)
      const sbagliate: unknown[] = [
        null,
        {},
        [1],
        [riga(1), riga(1)],
        [riga(0)],
        [{ ...riga(1), ordine: 'primo' }],
        [{ ...riga(1), paese: ' ' }],
        [{ ...riga(1), artista: null }],
        [{ ordine: 1, paese: 'Paese', artista: 'Artista' }],
        [{ ...riga(1), id: estranea }],
        [{ ...riga(1), id: 'boh' }],
        [{ ...riga(1), id: c[0] }, { ...riga(2), id: c[0] }],
      ]
      for (const r of sbagliate) {
        await expect(chiama(REGIA, 'imposta_canzoni', id, r), JSON.stringify(r)).rejects.toThrow('dati_non_validi')
      }
      await expect(chiama(REGIA, 'imposta_canzoni', uid(99), righe(1))).rejects.toThrow('dati_non_validi')
      expect(await elenco(id)).toEqual(prima)
      expect(await canzoni(REGIA, altra)).toEqual([estranea])
    })
  })
})

describe('risultato', () => {
  it('cinque canzoni diverse di quell’edizione, mai leggibili dagli ospiti', async () => {
    await db.prova(async () => {
      const { id, canzoni: c } = await serata()
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await chiama(REGIA, 'imposta_canzoni', altra, righe(1))
      const [estranea] = await canzoni(REGIA, altra)
      const quattro = c.slice(0, 4)
      for (const r of [null, [], quattro, c, [...quattro, c[0]], [...quattro, null], [...quattro, estranea]]) {
        await expect(chiama(REGIA, 'imposta_risultato', id, r)).rejects.toThrow('dati_non_validi')
      }
      await expect(chiama(REGIA, 'imposta_risultato', uid(99), c.slice(0, 5))).rejects.toThrow('dati_non_validi')

      const scelto = [c[4], c[0], c[5], c[1], c[2]]
      await chiama(REGIA, 'imposta_risultato', id, scelto)
      const sql = 'select risultato from edizioni_segreti where edizione = $1'
      expect(await leggi(REGIA, sql, [id])).toEqual([{ risultato: scelto }])
      expect(await leggi(A, sql, [id])).toEqual([])
      // Si può correggere anche dopo, a edizione conclusa.
      await concludi(id)
      await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 5))
      expect(await leggi(REGIA, sql, [id])).toEqual([{ risultato: c.slice(0, 5) }])
      expect(await leggi(A, sql, [id])).toEqual([])
    })
  })
})

describe('piatti', () => {
  it('salva il piatto con le possibilità mescolate e una sola risposta', async () => {
    await db.prova(async () => {
      const { id, p1 } = await serata()
      expect(await leggi(A, 'select * from piatti where id = $1', [p1])).toEqual([
        {
          id: p1,
          edizione: id,
          ordine: 1,
          nome: 'Piatto 1',
          ingredienti: ['Farina', 'Uova'],
          allergeni: 'glutine, uova',
          immagine: null,
        },
      ])
      const o = await opzioni(A, p1)
      expect(o.map((x) => x.ordine)).toEqual([1, 2, 3, 4, 5])
      expect(o.map((x) => x.testo).sort()).toEqual(['Anice', 'Cannella', 'Curry', 'Menta', 'Zenzero'])
      expect(await segreto(p1)).toBe('Cannella')
    })
  })

  it('la posizione della risposta è casuale, e le righe sono scritte nell’ordine mostrato', async () => {
    await db.prova(async () => {
      const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
      const posizioni = new Set<number>()
      for (let i = 0; i < 40; i++) {
        const p = await chiama<string>(REGIA, 'salva_piatto', id, piatto(1))
        const o = await opzioni(REGIA, p)
        posizioni.add(o.findIndex((x) => x.testo === 'Cannella'))
        expect(await db.admin('select id from piatti_opzioni order by ctid')).toEqual(o.map((x) => ({ id: x.id })))
        await chiama(REGIA, 'elimina_piatto', p)
      }
      expect(posizioni.size).toBeGreaterThan(2)
    })
  })

  it('l’ordine è uguale per tutti e non cambia se le possibilità restano le stesse', async () => {
    await db.prova(async () => {
      const { id, p1 } = await serata()
      const prima = await opzioni(A, p1)
      expect(await opzioni(B, p1)).toEqual(prima)
      for (let i = 0; i < 5; i++) {
        const stesso = await chiama(REGIA, 'salva_piatto', id, piatto(1, { id: p1, nome: 'Torta', allergeni: 'nessuno' }))
        expect(stesso).toBe(p1)
      }
      expect(await opzioni(A, p1)).toEqual(prima)
      // Stesse possibilità, altra risposta: agli ospiti non deve risultare nulla.
      await chiama(
        REGIA,
        'salva_piatto',
        id,
        piatto(1, { id: p1, misterioso: 'Curry', sbagliate: ['Cannella', 'Zenzero', 'Menta', 'Anice'] }),
      )
      expect(await opzioni(A, p1)).toEqual(prima)
      expect(await segreto(p1)).toBe('Curry')

      await chiama(
        REGIA,
        'salva_piatto',
        id,
        piatto(1, { id: p1, sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice', 'Aneto'] }),
      )
      expect(await opzioni(A, p1)).toHaveLength(6)
      expect(await segreto(p1)).toBe('Cannella')
    })
  })

  it('ingrediente misterioso fra i dichiarati: ingrediente_gia_dichiarato', async () => {
    await db.prova(async () => {
      const { id, p1 } = await serata()
      for (const [dichiarato, misterioso] of [
        ['Cannella', ' cannella'],
        ['caffè  nero', 'CAFFE\u0300 Nero'],
        ['Caffe', 'caffè'],
      ]) {
        const p = { ingredienti: ['Farina', dichiarato], misterioso }
        await expect(chiama(REGIA, 'salva_piatto', id, piatto(3, p))).rejects.toThrow('ingrediente_gia_dichiarato')
        await expect(chiama(REGIA, 'salva_piatto', id, piatto(1, { ...p, id: p1 }))).rejects.toThrow(
          'ingrediente_gia_dichiarato',
        )
      }
      expect(await leggi(REGIA, 'select 1 from piatti')).toHaveLength(2)
    })
  })

  it('piatti non validi: dati_non_validi', async () => {
    await db.prova(async () => {
      const { id } = await serata()
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      const estraneo = await chiama<string>(REGIA, 'salva_piatto', altra, piatto(1))
      const sbagliati: unknown[] = [
        null,
        [],
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta'] }),
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice', 'Aneto', 'Pepe'] }),
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta', ' CANNELLA '] }),
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta', 'menta'] }),
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta', ' '] }),
        piatto(3, { sbagliate: ['Zenzero', 'Curry', 'Menta', null] }),
        piatto(3, { sbagliate: null }),
        piatto(3, { misterioso: '' }),
        piatto(3, { misterioso: null }),
        piatto(3, { allergeni: '' }),
        piatto(3, { allergeni: ' \u00a0' }),
        piatto(3, { allergeni: null }),
        piatto(3, { nome: ' ' }),
        piatto(3, { ingredienti: null }),
        piatto(3, { ingredienti: ['Farina', ' '] }),
        piatto(3, { ingredienti: 'Farina' }),
        piatto(3, { ordine: null }),
        piatto(0),
        piatto(1), // posto già occupato
        piatto(1, { id: estraneo }),
        piatto(3, { id: uid(99) }),
      ]
      for (const p of sbagliati) {
        await expect(chiama(REGIA, 'salva_piatto', id, p), JSON.stringify(p)).rejects.toThrow('dati_non_validi')
      }
      await expect(chiama(REGIA, 'salva_piatto', uid(99), piatto(1))).rejects.toThrow('dati_non_validi')
      await expect(chiama(REGIA, 'elimina_piatto', uid(99))).rejects.toThrow('dati_non_validi')
      expect(await leggi(REGIA, 'select 1 from piatti')).toHaveLength(3)
    })
  })

  it('al massimo dieci piatti', async () => {
    await db.prova(async () => {
      const { id } = await serata()
      for (let n = 3; n <= 10; n++) await chiama(REGIA, 'salva_piatto', id, piatto(n))
      for (const n of [1, 11]) {
        await expect(chiama(REGIA, 'salva_piatto', id, piatto(n))).rejects.toThrow('dati_non_validi')
      }
    })
  })

  it('dopo il primo voto si correggono solo i testi, non le possibilità né l’elenco dei piatti', async () => {
    await db.prova(async () => {
      const { id, p1, p2 } = await serata()
      const prima = await opzioni(A, p1)
      await chiama(A, 'vota_piatto', p1, prima[0].id)
      const rifiutati = [
        piatto(3),
        piatto(1, { id: p1, sbagliate: ['Zenzero', 'Curry', 'Menta', 'Aneto'] }),
        piatto(1, { id: p1, misterioso: 'Curry', sbagliate: ['Cannella', 'Zenzero', 'Menta', 'Anice'] }),
        piatto(2, { id: p2, sbagliate: ['Zenzero', 'Curry', 'Menta', 'Aneto'] }), // non ancora votato
      ]
      for (const p of rifiutati) {
        await expect(chiama(REGIA, 'salva_piatto', id, p)).rejects.toThrow('piatti_gia_votati')
      }
      for (const p of [p1, p2]) {
        await expect(chiama(REGIA, 'elimina_piatto', p)).rejects.toThrow('piatti_gia_votati')
      }
      await chiama(REGIA, 'salva_piatto', id, piatto(1, { id: p1, allergeni: 'glutine, uova, latte' }))
      expect(await leggi(A, 'select allergeni from piatti where id = $1', [p1])).toEqual([
        { allergeni: 'glutine, uova, latte' },
      ])
      expect(await opzioni(A, p1)).toEqual(prima)
      expect(await leggi(A, 'select opzione from voti_piatti')).toEqual([{ opzione: prima[0].id }])
      expect(await segreto(p1)).toBe('Cannella')
    })
  })
})

describe('fine e rimozioni', () => {
  it('a edizione conclusa canzoni e piatti non si toccano: edizione_conclusa', async () => {
    await db.prova(async () => {
      const { id, p1 } = await serata()
      await concludi(id)
      await expect(chiama(REGIA, 'imposta_canzoni', id, righe(6))).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'salva_piatto', id, piatto(1, { id: p1 }))).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'elimina_piatto', p1)).rejects.toThrow('edizione_conclusa')
    })
  })

  it('rimuovere un partecipante cancella i suoi voti; eliminare l’edizione cancella tutto', async () => {
    await db.prova(async () => {
      const s = await serata()
      for (const chi of [A, B]) {
        await votaTop5(chi, s.id, s.canzoni.slice(0, 5))
        await chiama(chi, 'vota_piatto', s.p1, (await opzioni(chi, s.p1))[0].id)
      }
      await chiama(REGIA, 'rimuovi_partecipante', s.id, s.persone.a)
      for (const t of ['voti_top5', 'voti_piatti']) {
        expect(await db.admin(`select distinct persona from ${t}`), t).toEqual([{ persona: s.persone.b }])
      }
      await db.admin('delete from edizioni where id = $1', [s.id])
      for (const t of ['canzoni', 'piatti', 'piatti_opzioni', 'piatti_segreti', 'voti_top5', 'voti_piatti']) {
        expect(await db.admin(`select * from ${t}`), t).toEqual([])
      }
    })
  })
})
