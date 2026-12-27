import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, piatto, REGIA, righe, uid } from './aiuti'

const TELEFONI = [11, 12, 13, 14].map(uid)
const [A, B, C, D] = TELEFONI

const { db, chiama, leggi, concludi, codici, entra, opzioni, canzoni, votaTop5 } = await apriFesta(TELEFONI)

type DaCancellare = { foto: string[]; profili: string[]; piatti: string[] }
type Generale = {
  persona: string
  nome: string
  cognome: string
  nickname: string | null
  punteggio: number
  variazione: number
  posto: number
  anni: { anno: number; posto_top5: number; punteggio: number }[]
}

const nessuno: DaCancellare = { foto: [], profili: [], piatti: [] }

/** Edizione in corso con 8 canzoni, top 5 aperta e il risultato ufficiale: canzoni da 1 a 5. */
async function serata(anno = 2027, prova = false) {
  const id = await chiama<string>(REGIA, 'crea_edizione', anno, prova)
  await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  await chiama(REGIA, 'imposta_canzoni', id, righe(8))
  await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
  const c = await canzoni(REGIA, id)
  await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 5))
  /** I pronostici per numero di canzone. */
  const top5 = (chi: string, ...numeri: number[]) => votaTop5(chi, id, numeri.map((n) => c[n - 1]))
  return { id, c, top5 }
}

type Vista = { versione: number; azioni: string[]; top5?: { restanti: { id: string }[] } }

async function fai(id: string, azione: string, ...persona: string[]) {
  const { versione } = await chiama<Vista>(REGIA, 'show_vista', id)
  return chiama<Vista>(REGIA, 'show_azione', id, versione, azione, ...persona)
}

async function svelaTutti(id: string) {
  let v = await fai(id, 'avvia_top5')
  while (v.top5!.restanti.length) {
    await fai(id, 'scegli', v.top5!.restanti[0].id)
    v = await fai(id, 'mostra')
  }
}

/** Serata 2027 salvata: Anna alla festa 12 punti, Bruno da casa 43, Carla alla festa senza voto. */
async function salvata(anno = 2027, prova = false) {
  const f = await serata(anno, prova)
  const a = await entra(A, f.id, 'Anna')
  const b = await entra(B, f.id, 'Bruno', 'casa')
  const carla = await entra(C, f.id, 'Carla')
  await f.top5(A, 1, 6, 7, 8, 2)
  await f.top5(B, 1, 2, 3, 4, 5)
  await svelaTutti(f.id)
  await chiama(REGIA, 'salva_edizione', f.id)
  return { ...f, a, b, carla }
}

const risultati = (chi: string, id: string) =>
  leggi(
    chi,
    `select p.nome, r.presente, r.punti_top5, r.punti_gioco2, r.nome_gioco2, r.posto_top5, r.totale, r.posto
       from risultati r join persone p on p.id = r.persona where r.edizione = $1 order by p.nome`,
    [id],
  )

const soloTop5 = { punti_gioco2: null, nome_gioco2: null, totale: null, posto: null }

// File ------------------------------------------------------------------

const nuovo = () => crypto.randomUUID()

/** Quello che fa l'Api dello spazio foto quando carica un file. */
const carica = (chi: string | null, spazio: string, nome: string | null, size = 1000) =>
  leggi(chi, 'insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)', [
    spazio,
    nome,
    JSON.stringify({ size, mimetype: 'image/jpeg' }),
  ])
const vede = async (chi: string | null, spazio: string) =>
  (await leggi<{ name: string }>(chi, 'select name from storage.objects where bucket_id = $1 order by name', [spazio])).map(
    (r) => r.name,
  )
const cancella = async (chi: string | null, nome: string) =>
  (await leggi(chi, 'delete from storage.objects where name = $1 returning name', [nome])).length

const negato = 'row-level security'

/** Carica foto e miniatura e le registra. */
async function scatta(chi: string, edizione: string, persona: string) {
  const base = `${edizione}/${persona}/${nuovo()}`
  const file = [`${base}.jpg`, `${base}_m.jpg`]
  for (const f of file) await carica(chi, 'foto', f)
  return { id: await chiama<string>(chi, 'registra_foto', edizione, ...file), file }
}

async function ritratto(chi: string, persona: string) {
  const file = `${persona}/${nuovo()}.jpg`
  await carica(chi, 'profili', file)
  return { file, tolti: await chiama<DaCancellare>(chi, 'imposta_foto_profilo', file) }
}

describe('salvataggio con la sola top 5', () => {
  it('prima della fine: show_non_finito; a top 5 finita si salva, senza podio della serata', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      await entra(B, f.id, 'Bruno', 'casa')
      await entra(C, f.id, 'Carla')
      await f.top5(A, 1, 6, 7, 8, 2)
      await f.top5(B, 1, 2, 3, 4, 5)
      const nonFinito = () => expect(chiama(REGIA, 'salva_edizione', f.id)).rejects.toThrow('show_non_finito')
      await nonFinito()
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', a)
      await fai(f.id, 'mostra')
      await nonFinito()
      const v = await chiama<Vista>(REGIA, 'show_vista', f.id)
      await fai(f.id, 'scegli', v.top5!.restanti[0].id)
      await fai(f.id, 'mostra')
      await chiama(REGIA, 'salva_edizione', f.id)

      expect(await leggi(A, 'select stato, in_rivelazione from edizioni')).toEqual([
        { stato: 'conclusa', in_rivelazione: null },
      ])
      expect(await risultati(REGIA, f.id)).toEqual([
        { nome: 'Anna', presente: true, punti_top5: 12, posto_top5: 2, ...soloTop5 },
        { nome: 'Bruno', presente: false, punti_top5: 43, posto_top5: 1, ...soloTop5 },
        { nome: 'Carla', presente: true, punti_top5: null, posto_top5: null, ...soloTop5 },
      ])
      await expect(chiama(REGIA, 'salva_edizione', f.id)).rejects.toThrow('edizione_conclusa')
      for (const id of [null, uid(99)]) {
        await expect(chiama(REGIA, 'salva_edizione', id)).rejects.toThrow('dati_non_validi')
      }
    })
  })

  it('chi c’era legge risultati, canzoni ufficiali e i propri voti; chi c’era solo un altro anno nulla', async () => {
    await db.prova(async () => {
      const f = await salvata()
      const altra = await serata(2028)
      await entra(D, altra.id, 'Dario')
      for (const chi of [A, B, C]) {
        expect(await risultati(chi, f.id)).toHaveLength(3)
        expect(await chiama(chi, 'risultato_ufficiale', f.id)).toEqual(f.c.slice(0, 5))
        expect(await leggi(chi, 'select * from edizioni_segreti')).toEqual([])
      }
      expect(await leggi(A, 'select posto, canzone from voti_top5 order by posto')).toHaveLength(5)
      for (const chi of [D, ESTRANEO]) {
        expect(await leggi(chi, 'select * from risultati')).toEqual([])
        await expect(chiama(chi, 'risultato_ufficiale', f.id)).rejects.toThrow('non_autorizzato')
      }
      // A serata in corso il risultato non esce, nemmeno per chi partecipa.
      await expect(chiama(D, 'risultato_ufficiale', altra.id)).rejects.toThrow('non_autorizzato')
      await expect(chiama(A, 'risultato_ufficiale', null)).rejects.toThrow('non_autorizzato')
      expect(await chiama(REGIA, 'risultato_ufficiale', f.id)).toEqual(f.c.slice(0, 5))
    })
  })

  it('imposta_risultato dopo la conclusione ricalcola punti, posti e punteggio personale', async () => {
    await db.prova(async () => {
      const f = await salvata()
      const punteggi = async () =>
        Object.fromEntries((await chiama<Generale[]>(A, 'classifica_generale')).map((r) => [r.nome, r.punteggio]))
      expect(await punteggi()).toEqual({ Bruno: 70, Anna: 30 })
      const { c } = f
      await chiama(REGIA, 'imposta_risultato', f.id, [c[0], c[5], c[6], c[7], c[1]])
      expect(await risultati(A, f.id)).toMatchObject([
        { nome: 'Anna', punti_top5: 43, posto_top5: 1 },
        { nome: 'Bruno', punti_top5: 12, posto_top5: 2 },
        { nome: 'Carla', punti_top5: null, posto_top5: null },
      ])
      expect(await punteggi()).toEqual({ Anna: 70, Bruno: 30 })
    })
  })
})

describe('punteggio personale', () => {
  const persone = async (quante: number) =>
    (
      await db.admin<{ id: string }>(
        `insert into persone (nome, cognome, chiave)
         select 'P' || lpad(n::text, 2, '0'), 'Prova', 'p' || n from generate_series(1, $1::int) n
         returning id`,
        [quante],
      )
    ).map((r) => r.id)

  /** Un'edizione conclusa con questi posti nella top 5 (null: senza voto valido). */
  async function anno(quale: number, posti: [string, number | null][], prova = false) {
    const [{ id }] = await db.admin<{ id: string }>(
      "insert into edizioni (anno, prova, stato) values ($1, $2, 'conclusa') returning id",
      [quale, prova],
    )
    for (const [persona, posto] of posti) {
      await db.admin('insert into risultati (edizione, persona, presente, posto_top5) values ($1, $2, true, $3)', [
        id,
        persona,
        posto,
      ])
    }
    return id
  }

  const di = async (persona: string) =>
    (
      await db.admin<Record<string, string | null>>(
        `select anno, voto::float8 as voto, punteggio::float8 as punteggio, variazione::float8 as variazione
           from private.punteggi() where persona = $1 order by anno`,
        [persona],
      )
    ).map((r) => ({ ...r }) as unknown as { anno: number; voto: number | null; punteggio: number; variazione: number })

  it('12 classificati, da 50: 70, 63, 52, 30; gli anni si concatenano senza arrotondare', async () => {
    await db.prova(async () => {
      const p = await persone(12)
      await anno(2027, p.map((x, i) => [x, i + 1]))
      const primo = async (i: number) => (await di(p[i]))[0].punteggio
      expect([await primo(0), await primo(2), await primo(5), await primo(11)].map(Math.round)).toEqual([70, 63, 52, 30])
      expect(await primo(2)).toBeCloseTo(30 + (40 * 9) / 11, 10)

      // Il primo arriva 6° e poi 3°: scambia il posto con chi c'era.
      const scambia = (posto: number) =>
        p.map((x, i): [string, number] => [x, i === 0 ? posto : i === posto - 1 ? 1 : i + 1])
      await anno(2028, scambia(6))
      await anno(2029, scambia(3))
      const s = await di(p[0])
      expect(s.map((r) => Math.round(r.punteggio))).toEqual([70, 64, 71])
      const secondo = 42 + (40 * 6) / 11
      expect(s[2].punteggio).toBeCloseTo(0.6 * secondo + (40 * 9) / 11, 10)
      expect(s[2].variazione).toBeCloseTo(s[2].punteggio - secondo, 10)
    })
  })

  it('pari merito, un solo classificato, anno saltato, voto non valido, edizioni senza nessuno in comune', async () => {
    await db.prova(async () => {
      const [a, b, c, solo, altro] = await persone(5)
      await anno(2027, [[a, 1], [b, 1], [c, 3], [altro, null]])
      expect(await di(a)).toEqual([{ anno: 2027, voto: 75, punteggio: 60, variazione: 10 }])
      expect(await di(b)).toEqual(await di(a))
      expect(await di(c)).toEqual([{ anno: 2027, voto: 0, punteggio: 30, variazione: -20 }])
      expect(await di(altro)).toEqual([])

      await anno(2028, [[solo, 1], [a, null]])
      expect(await di(solo)).toEqual([{ anno: 2028, voto: null, punteggio: 50, variazione: 0 }])
      expect(await di(a)).toHaveLength(1)

      // Il 2028 non conta per a: si riparte da 60.
      await anno(2029, [[a, 1], [c, 2]])
      expect((await di(a))[1]).toEqual({ anno: 2029, voto: 100, punteggio: 76, variazione: 16 })
    })
  })

  it('gli anni contano in ordine di anno, non di inserimento; prove ed edizioni non concluse mai', async () => {
    await db.prova(async () => {
      const [a, b] = await persone(2)
      await anno(2029, [[a, 1], [b, 2]])
      await anno(2027, [[a, 2], [b, 1]])
      await anno(2028, [[a, 1], [b, 2]], true)
      const aperta = await anno(2030, [[a, 1], [b, 2]])
      await db.admin("update edizioni set stato = 'in_corso' where id = $1", [aperta])
      expect((await di(a)).map((r) => [r.anno, r.punteggio])).toEqual([[2027, 30], [2029, 58]])
    })
  })

  it('classifica generale: tutti con nome e punteggio, il dettaglio solo per i propri anni', async () => {
    await db.prova(async () => {
      const [p1, p2, p3, p4] = await persone(4)
      await anno(2027, [[p1, 1], [p2, 1], [p3, 3], [p4, null]])
      await chiama(REGIA, 'crea_edizione', 2028, false)
      const [{ id }] = await leggi<{ id: string }>(REGIA, 'select id from edizioni where anno = 2028')
      await chiama(REGIA, 'imposta_stato', id, 'in_corso')
      const dario = await entra(D, id, 'Dario')
      await db.admin(
        'insert into risultati (edizione, persona, presente, posto_top5) values ($1, $2, true, 1), ($1, $3, true, 2)',
        [id, p1, dario],
      )
      // Non ancora conclusa: Dario vede gli altri anni solo come punteggio, e del 2028 nulla.
      expect((await chiama<Generale[]>(D, 'classifica_generale')).map((r) => [r.nome, r.punteggio, r.anni])).toEqual([
        ['P01', 60, []],
        ['P02', 60, []],
        ['P03', 30, []],
      ])
      await concludi(id)

      const generale = await chiama<Generale[]>(D, 'classifica_generale')
      expect(generale).toEqual([
        {
          persona: p1, nome: 'P01', cognome: 'Prova', nickname: null, punteggio: 76, variazione: 16, posto: 1,
          anni: [{ anno: 2028, posto_top5: 1, punteggio: 76 }],
        },
        { persona: p2, nome: 'P02', cognome: 'Prova', nickname: null, punteggio: 60, variazione: 10, posto: 2, anni: [] },
        {
          persona: dario, nome: 'Dario', cognome: 'Prova', nickname: null, punteggio: 30, variazione: -20, posto: 3,
          anni: [{ anno: 2028, posto_top5: 2, punteggio: 30 }],
        },
        { persona: p3, nome: 'P03', cognome: 'Prova', nickname: null, punteggio: 30, variazione: -20, posto: 3, anni: [] },
      ])
      // La regia vede tutti gli anni.
      expect((await chiama<Generale[]>(REGIA, 'classifica_generale'))[0].anni).toEqual([
        { anno: 2027, posto_top5: 1, punteggio: 60 },
        { anno: 2028, posto_top5: 1, punteggio: 76 },
      ])
      // Chi non ha mai partecipato non vede nulla.
      for (const chi of [A, ESTRANEO]) {
        await expect(chiama(chi, 'classifica_generale')).rejects.toThrow('non_autorizzato')
      }
    })
  })

  it('posti e variazione si calcolano sui valori arrotondati', async () => {
    await db.prova(async () => {
      const p = await persone(12)
      await anno(2027, p.map((x, i) => [x, i + 1]))
      await anno(2028, p.map((x, i): [string, number] => [x, i === 0 ? 6 : i === 5 ? 1 : i + 1]))
      const generale = await chiama<Generale[]>(REGIA, 'classifica_generale')
      for (const r of generale) {
        const [prima, dopo] = r.anni.map((x) => x.punteggio)
        expect(r).toMatchObject({ punteggio: dopo, variazione: dopo - prima })
        expect(r.posto).toBe(1 + generale.filter((x) => x.punteggio > r.punteggio).length)
      }
      expect(generale.find((r) => r.persona === p[0])).toMatchObject({ punteggio: 64, variazione: -6 })
    })
  })

  it('una prova salvata ha i suoi risultati ma non entra nella classifica generale', async () => {
    await db.prova(async () => {
      const f = await salvata(2027, true)
      expect(await risultati(A, f.id)).toHaveLength(3)
      expect(await chiama(A, 'classifica_generale')).toEqual([])
      expect(await chiama(REGIA, 'classifica_generale')).toEqual([])
    })
  })
})

describe('foto', () => {
  it('spazi privati, solo JPEG e con un peso massimo', async () => {
    const MB = 1024 * 1024
    const comuni = { public: false, allowed_mime_types: ['image/jpeg'] }
    expect(
      await db.admin(
        `select id, public, allowed_mime_types, file_size_limit::float8 as peso from storage.buckets order by id`,
      ),
    ).toEqual([
      { id: 'foto', peso: 5 * MB, ...comuni },
      { id: 'piatti', peso: 5 * MB, ...comuni },
      { id: 'profili', peso: 1 * MB, ...comuni },
    ])
  })

  it('carico solo nella mia cartella, in un’edizione mia, a foto aperte', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno', 'casa')
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await scatta(A, f.id, a)
      await scatta(B, f.id, b)

      const no = [
        `${f.id}/${b}/${nuovo()}.jpg`,
        `${altra}/${a}/${nuovo()}.jpg`,
        `${uid(99)}/${a}/${nuovo()}.jpg`,
        // Nomi malfatti: negati, senza errori di conversione.
        `${f.id}/${a}/ciao.jpg`,
        `${f.id}/${a}/${nuovo()}.png`,
        `${f.id}/${a}/sotto/${nuovo()}.jpg`,
        `/${f.id}/${a}/${nuovo()}.jpg`,
        `${f.id}/${a}/${nuovo()}.jpg\n`,
        `${f.id}/${nuovo()}.jpg`,
        `non-uuid/${a}/${nuovo()}.jpg`,
        'x.jpg',
        '',
        null,
      ]
      for (const nome of no) await expect(carica(A, 'foto', nome), String(nome)).rejects.toThrow(negato)
      for (const chi of [C, ESTRANEO, REGIA, null]) {
        await expect(carica(chi, 'foto', `${f.id}/${a}/${nuovo()}.jpg`)).rejects.toThrow(negato)
      }

      await chiama(REGIA, 'chiudi_foto', f.id, true)
      expect(await leggi(A, 'select foto_aperte from edizioni')).toEqual([{ foto_aperte: false }])
      await expect(carica(A, 'foto', `${f.id}/${a}/${nuovo()}.jpg`)).rejects.toThrow(negato)
      // Si carica anche nei giorni dopo la festa, finché la regia non chiude.
      await concludi(f.id)
      await chiama(REGIA, 'chiudi_foto', f.id, false)
      await scatta(A, f.id, a)
    })
  })

  it('registra_foto accetta solo file miei già caricati; ripetuta, non raddoppia', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      await entra(B, f.id, 'Bruno')
      const { id, file } = await scatta(A, f.id, a)
      expect(await chiama(A, 'registra_foto', f.id, ...file)).toBe(id)
      expect(await leggi(B, 'select * from foto')).toEqual([
        { id, edizione: f.id, autore: a, percorso: file[0], miniatura: file[1], creata: expect.any(Date) },
      ])

      const base = `${f.id}/${a}/${nuovo()}`
      const prova = (p: unknown, m: unknown) => chiama(A, 'registra_foto', f.id, p, m)
      await expect(prova(`${base}.jpg`, `${base}_m.jpg`)).rejects.toThrow('dati_non_validi') // mai caricati
      await carica(A, 'foto', `${base}.jpg`)
      await expect(prova(`${base}.jpg`, `${base}_m.jpg`)).rejects.toThrow('dati_non_validi') // manca la miniatura
      await expect(prova(`${base}.jpg`, file[1])).rejects.toThrow('dati_non_validi')
      await expect(prova(file[1], file[1])).rejects.toThrow('dati_non_validi')
      await expect(prova(null, null)).rejects.toThrow('dati_non_validi')
      await expect(chiama(B, 'registra_foto', f.id, ...file)).rejects.toThrow('dati_non_validi') // di Anna
      await expect(chiama(C, 'registra_foto', f.id, ...file)).rejects.toThrow('non_autorizzato')
      await expect(chiama(A, 'registra_foto', uid(99), ...file)).rejects.toThrow('non_autorizzato')
      await chiama(REGIA, 'chiudi_foto', f.id, true)
      await expect(chiama(A, 'registra_foto', f.id, ...file)).rejects.toThrow('foto_chiuse')
    })
  })

  it('vedo le foto solo delle mie edizioni; cancello le mie, la regia tutte', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      const mia = await scatta(A, f.id, a)
      const sua = await scatta(B, f.id, b)
      const altraSua = await scatta(B, f.id, b)
      await concludi(f.id)
      const altra = await serata(2028)
      await entra(D, altra.id, 'Dario')
      // Un nome malfatto già presente non rompe la lettura degli altri.
      await db.admin("insert into storage.objects (bucket_id, name) values ('foto', 'x/y/z.jpg'), ('foto', null)")

      const tutte = [...mia.file, ...sua.file, ...altraSua.file].sort()
      for (const chi of [A, B, REGIA]) {
        expect(await vede(chi, 'foto')).toEqual(tutte)
        expect(await leggi(chi, 'select 1 from foto')).toHaveLength(3)
      }
      for (const chi of [D, ESTRANEO]) {
        expect(await vede(chi, 'foto')).toEqual([])
        expect(await leggi(chi, 'select 1 from foto')).toEqual([])
      }
      expect(await vede(null, 'foto')).toEqual([])

      // Anche a foto chiuse.
      await chiama(REGIA, 'chiudi_foto', f.id, true)
      for (const chi of [A, D, ESTRANEO]) {
        await expect(chiama(chi, 'elimina_foto', sua.id)).rejects.toThrow('non_autorizzato')
        expect(await cancella(chi, sua.file[0])).toBe(0)
      }
      await expect(chiama(A, 'elimina_foto', uid(99))).rejects.toThrow('non_autorizzato')
      expect(await chiama(A, 'elimina_foto', mia.id)).toEqual({ ...nessuno, foto: mia.file })
      for (const file of mia.file) expect(await cancella(A, file)).toBe(1)
      expect(await chiama(REGIA, 'elimina_foto', sua.id)).toEqual({ ...nessuno, foto: sua.file })
      for (const file of sua.file) expect(await cancella(REGIA, file)).toBe(1)
      await expect(chiama(REGIA, 'elimina_foto', sua.id)).rejects.toThrow('dati_non_validi')
      expect(await leggi(A, 'select id from foto')).toEqual([{ id: altraSua.id }])
    })
  })

  it('nessuno sovrascrive un file, tranne la regia le immagini dei piatti', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      const { file } = await scatta(A, f.id, a)
      const sovrascrivi = async (chi: string, nome: string) =>
        (await leggi(chi, "update storage.objects set metadata = '{}' where name = $1 returning 1", [nome])).length
      expect(await sovrascrivi(A, file[0])).toBe(0)
      expect(await sovrascrivi(REGIA, file[0])).toBe(0)

      const immagine = `${f.id}/${nuovo()}.jpg`
      await expect(carica(A, 'piatti', immagine)).rejects.toThrow(negato)
      await expect(carica(REGIA, 'piatti', 'pasta.jpg')).rejects.toThrow(negato)
      await carica(REGIA, 'piatti', immagine)
      expect(await sovrascrivi(REGIA, immagine)).toBe(1)
      expect(await vede(A, 'piatti')).toEqual([immagine])
      expect(await vede(D, 'piatti')).toEqual([])
      expect(await sovrascrivi(A, immagine)).toBe(0)
      expect(await cancella(A, immagine)).toBe(0)
      expect(await cancella(REGIA, immagine)).toBe(1)
    })
  })

  it('foto profilo: solo la mia; la vede chi ha un’edizione in comune; restituisce quella vecchia', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      const prima = await ritratto(A, a)
      expect(prima.tolti).toEqual(nessuno)
      const dopo = await ritratto(A, a)
      expect(dopo.tolti).toEqual({ ...nessuno, profili: [prima.file] })
      // Ripetuta dopo una risposta persa: il file in uso non va cancellato.
      expect(await chiama(A, 'imposta_foto_profilo', dopo.file)).toEqual(nessuno)
      expect(await leggi(B, 'select foto from persone where id = $1', [a])).toEqual([{ foto: dopo.file }])

      await expect(carica(A, 'profili', `${b}/${nuovo()}.jpg`)).rejects.toThrow(negato)
      await expect(carica(A, 'profili', 'io.jpg')).rejects.toThrow(negato)
      const diBruno = await ritratto(B, b)
      for (const p of [diBruno.file, `${a}/${nuovo()}.jpg`, `${a}/../${b}/x.jpg`, '']) {
        await expect(chiama(A, 'imposta_foto_profilo', p), p).rejects.toThrow('dati_non_validi')
      }
      for (const chi of [C, ESTRANEO, REGIA]) {
        await expect(chiama(chi, 'imposta_foto_profilo', null)).rejects.toThrow('non_autorizzato')
      }

      expect(await vede(B, 'profili')).toEqual([prima.file, dopo.file, diBruno.file].sort())
      expect(await vede(D, 'profili')).toEqual([])
      expect(await cancella(A, diBruno.file)).toBe(0)
      expect(await cancella(A, prima.file)).toBe(1)
      expect(await chiama(A, 'imposta_foto_profilo', null)).toEqual({ ...nessuno, profili: [dopo.file] })
      expect(await leggi(A, 'select foto from persone where id = $1', [a])).toEqual([{ foto: null }])
      expect(await cancella(REGIA, dopo.file)).toBe(1)
    })
  })

  it('spazio_usato somma i file di tutti gli spazi', async () => {
    await db.prova(async () => {
      expect(Number(await chiama(REGIA, 'spazio_usato'))).toBe(0)
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      await carica(A, 'foto', `${f.id}/${a}/${nuovo()}.jpg`, 700)
      await carica(A, 'profili', `${a}/${nuovo()}.jpg`, 50)
      expect(Number(await chiama(REGIA, 'spazio_usato'))).toBe(750)
    })
  })
})

describe('eliminare', () => {
  it('rimuovi_partecipante toglie voti e foto della serata, non gli anni conclusi, e dà i file da cancellare', async () => {
    await db.prova(async () => {
      const vecchia = await salvata()
      const ricordo = await scatta(A, vecchia.id, vecchia.a)
      await ritratto(A, vecchia.a)
      const f = await serata(2028)
      await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      await f.top5(A, 1, 2, 3, 4, 5)
      const mia = await scatta(A, f.id, vecchia.a)
      const sua = await scatta(B, f.id, b)
      // Caricato ma mai registrato: va cancellato anche questo.
      const orfano = `${f.id}/${vecchia.a}/${nuovo()}.jpg`
      await carica(A, 'foto', orfano)

      expect(await chiama(REGIA, 'rimuovi_partecipante', f.id, vecchia.a)).toEqual({
        ...nessuno,
        foto: [...mia.file, orfano].sort(),
      })
      expect(await db.admin('select 1 from voti_top5 where edizione = $1', [f.id])).toEqual([])
      expect(await leggi(REGIA, 'select id from foto order by creata, id')).toHaveLength(2)
      expect((await leggi(B, 'select id from foto')).map((r) => r.id).sort()).toEqual([ricordo.id, sua.id].sort())
      expect(await risultati(A, vecchia.id)).toHaveLength(3)
      expect(await leggi(A, 'select 1 from voti_top5')).toHaveLength(5)
    })
  })

  it('elimina_persona toglie persona, PIN, passi e file; non chi è in un’edizione conclusa', async () => {
    await db.prova(async () => {
      const f = await serata()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      await f.top5(A, 1, 2, 3, 4, 5)
      await f.top5(B, 1, 2, 3, 4, 5)
      const foto = await scatta(A, f.id, a)
      const profilo = await ritratto(A, a)
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', a)
      await fai(f.id, 'mostra')

      expect(await chiama(REGIA, 'elimina_persona', a)).toEqual({ ...nessuno, foto: foto.file, profili: [profilo.file] })
      expect(await db.admin('select id from persone')).toEqual([{ id: b }])
      expect(await db.admin('select persona from private.persone_pin')).toEqual([{ persona: b }])
      expect(JSON.stringify(await db.admin('select passi from show'))).not.toContain(a)
      expect(await leggi(A, 'select 1 from edizioni')).toEqual([])
      await expect(chiama(REGIA, 'elimina_persona', a)).rejects.toThrow('dati_non_validi')

      await fai(f.id, 'scegli', b)
      await fai(f.id, 'mostra')
      await chiama(REGIA, 'salva_edizione', f.id)
      await expect(chiama(REGIA, 'elimina_persona', b)).rejects.toThrow('edizione_conclusa')
      expect(await risultati(REGIA, f.id)).toHaveLength(1)

      // Rimossa dalla sua sola serata resta senza edizioni: si può eliminare.
      const altra = await serata(2028)
      const c = await entra(C, altra.id, 'Carla')
      await chiama(REGIA, 'rimuovi_partecipante', altra.id, c)
      expect(await chiama(REGIA, 'elimina_persona', c)).toEqual(nessuno)
    })
  })

  it('elimina_persona da più edizioni aperte: i file di tutte', async () => {
    await db.prova(async () => {
      const f27 = await serata()
      const a = await entra(A, f27.id, 'Anna')
      const prima = await scatta(A, f27.id, a)
      await chiama(REGIA, 'imposta_stato', f27.id, 'preparazione')
      const f28 = await serata(2028)
      await entra(A, f28.id, 'Anna')
      const seconda = await scatta(A, f28.id, a)
      const profilo = await ritratto(A, a)

      const tolti = await chiama<DaCancellare>(REGIA, 'elimina_persona', a)
      expect({ ...tolti, foto: [...tolti.foto].sort() }).toEqual({
        ...nessuno,
        foto: [...prima.file, ...seconda.file].sort(),
        profili: [profilo.file],
      })
      for (const t of ['persone', 'partecipazioni', 'foto']) expect(await db.admin(`select 1 from ${t}`), t).toEqual([])
    })
  })

  it('elimina_persona con un’edizione aperta e una conclusa: edizione_conclusa, e non cambia nulla', async () => {
    await db.prova(async () => {
      const vecchia = await salvata()
      const f = await serata(2028)
      await entra(A, f.id, 'Anna')
      await f.top5(A, 1, 2, 3, 4, 5)
      await scatta(A, f.id, vecchia.a)
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', vecchia.a)
      const tutto = async () => {
        const righe: Record<string, unknown> = {}
        for (const t of ['persone', 'partecipazioni', 'voti_top5', 'foto', 'risultati', 'show']) {
          righe[t] = await db.admin(`select * from ${t} t order by t::text`)
        }
        return righe
      }
      const prima = await tutto()
      await expect(chiama(REGIA, 'elimina_persona', vecchia.a)).rejects.toThrow('edizione_conclusa')
      expect(await tutto()).toEqual(prima)
    })
  })

  it('elimina_prova toglie tutto della prova e chi ha fatto solo quella; su un’edizione vera: non_autorizzato', async () => {
    await db.prova(async () => {
      const vera = await salvata()
      const veraFoto = await scatta(A, vera.id, vera.a)
      const p = await serata(2027, true)
      await chiama(REGIA, 'escludi_gioco', p.id, 'piatti', false)
      const pasta = await chiama<string>(REGIA, 'salva_piatto', p.id, piatto(1))
      await chiama(REGIA, 'imposta_votazione', p.id, 'piatti', true)
      await entra(A, p.id, 'Anna')
      const finto = await entra(D, p.id, 'Finto')
      await p.top5(D, 1, 2, 3, 4, 5)
      await chiama(D, 'vota_piatto', pasta, (await opzioni(D, pasta))[0].id)
      const foto = await scatta(D, p.id, finto)
      const profilo = await ritratto(D, finto)
      const profiloAnna = await ritratto(A, vera.a)
      const immagine = `${p.id}/${pasta}.jpg`
      await carica(REGIA, 'piatti', immagine)
      await fai(p.id, 'avvia_top5')

      await expect(chiama(REGIA, 'elimina_prova', vera.id)).rejects.toThrow('non_autorizzato')
      await expect(chiama(REGIA, 'elimina_prova', uid(99))).rejects.toThrow('dati_non_validi')
      expect(await chiama(REGIA, 'elimina_prova', p.id)).toEqual({
        foto: foto.file,
        profili: [profilo.file],
        piatti: [immagine],
      })
      expect(await db.admin('select id from edizioni')).toEqual([{ id: vera.id }])
      for (const t of ['voti_piatti', 'piatti', 'piatti_opzioni']) {
        expect(await db.admin(`select 1 from ${t}`), t).toEqual([])
      }
      expect(await db.admin('select edizione from show')).toEqual([{ edizione: vera.id }])
      expect((await leggi(REGIA, 'select nome from persone order by nome')).map((r) => r.nome)).toEqual([
        'Anna',
        'Bruno',
        'Carla',
      ])
      expect(await leggi(A, 'select foto from persone where id = $1', [vera.a])).toEqual([{ foto: profiloAnna.file }])
      expect(await leggi(REGIA, 'select id from foto')).toEqual([{ id: veraFoto.id }])
      expect(await risultati(A, vera.id)).toHaveLength(3)
    })
  })

  it('una prova si elimina anche dopo averla salvata', async () => {
    await db.prova(async () => {
      const p = await salvata(2027, true)
      // Finché la prova conclusa c'è, chi vi ha partecipato non si elimina.
      await expect(chiama(REGIA, 'elimina_persona', p.a)).rejects.toThrow('edizione_conclusa')
      await chiama(REGIA, 'elimina_prova', p.id)
      for (const t of ['edizioni', 'persone', 'risultati']) expect(await db.admin(`select 1 from ${t}`), t).toEqual([])
    })
  })
})

describe('copia della serata', () => {
  it('persone, voti, punti e foto; niente PIN, codici o identificativi di accesso', async () => {
    await db.prova(async () => {
      const f = await salvata()
      const { id: foto, file } = await scatta(A, f.id, f.a)
      const copia = await chiama<Record<string, unknown[]>>(REGIA, 'copia_serata', f.id)
      expect(copia).toMatchObject({
        edizione: { anno: 2027, prova: false, top5_esclusa: false, piatti_esclusa: true },
        risultato: righe(5).map(({ ordine, ...canzone }) => ({ posto: ordine, ...canzone })),
        voti_piatti: [],
        foto: [{ id: foto, autore: f.a, percorso: file[0], miniatura: file[1], creata: expect.any(String) }],
      })
      expect(copia.persone).toEqual([
        { persona: f.a, nome: 'Anna', cognome: 'Prova', nickname: null, presente: true, punti_top5: 12, posto_top5: 2, ...soloTop5 },
        { persona: f.b, nome: 'Bruno', cognome: 'Prova', nickname: null, presente: false, punti_top5: 43, posto_top5: 1, ...soloTop5 },
        { persona: f.carla, nome: 'Carla', cognome: 'Prova', nickname: null, presente: true, punti_top5: null, posto_top5: null, ...soloTop5 },
      ])
      expect(copia.voti_top5).toHaveLength(10)
      expect(copia.voti_top5[1]).toEqual({
        persona: f.a, posto: 2, paese: 'Paese 6', artista: 'Artista 6', titolo: 'Titolo 6', punti: 0,
      })

      const chiavi = (x: unknown): string[] =>
        x && typeof x === 'object'
          ? Object.entries(x).flatMap(([k, v]) => [...(Array.isArray(x) ? [] : [k]), ...chiavi(v)])
          : []
      const usate = chiavi(copia)
      for (const k of ['pin', 'impronta', 'codice', 'codice_casa', 'uid']) expect(usate).not.toContain(k)
      const testo = JSON.stringify(copia)
      for (const s of [...Object.values(await codici(f.id)), ...TELEFONI, REGIA, '$2a$']) expect(testo).not.toContain(s)
    })
  })

  it('solo a edizione conclusa', async () => {
    await db.prova(async () => {
      const f = await serata()
      await expect(chiama(REGIA, 'copia_serata', f.id)).rejects.toThrow('edizione_non_conclusa')
      await expect(chiama(REGIA, 'copia_serata', uid(99))).rejects.toThrow('dati_non_validi')
    })
  })
})

describe('accessi', () => {
  it('le funzioni della regia rifiutano gli ospiti; anon non legge né chiama nulla', async () => {
    await db.prova(async () => {
      const f = await salvata(2027, true)
      const foto = await scatta(A, f.id, f.a)
      const regia: [string, ...unknown[]][] = [
        ['salva_edizione', f.id],
        ['chiudi_foto', f.id, true],
        ['spazio_usato'],
        ['copia_serata', f.id],
        ['elimina_prova', f.id],
        ['elimina_persona', f.a],
        ['rimuovi_partecipante', f.id, f.a],
      ]
      for (const chi of [A, ESTRANEO]) {
        for (const [fn, ...args] of regia) {
          await expect(chiama(chi, fn, ...args), fn).rejects.toThrow('non_autorizzato')
        }
      }
      const tutte: [string, ...unknown[]][] = [
        ...regia,
        ['classifica_generale'],
        ['risultato_ufficiale', f.id],
        ['registra_foto', f.id, ...foto.file],
        ['elimina_foto', foto.id],
        ['imposta_foto_profilo', null],
      ]
      for (const [fn, ...args] of tutte) {
        await expect(chiama(null, fn, ...args), fn).rejects.toThrow('permission denied')
      }
      for (const t of ['risultati', 'foto']) {
        await expect(leggi(null, `select * from ${t}`)).rejects.toThrow('permission denied')
      }
    })
  })

  it('chiudi_foto vuole un’edizione e un valore', async () => {
    await db.prova(async () => {
      const f = await serata()
      await expect(chiama(REGIA, 'chiudi_foto', f.id, null)).rejects.toThrow('dati_non_validi')
      await expect(chiama(REGIA, 'chiudi_foto', uid(99), true)).rejects.toThrow('dati_non_validi')
    })
  })

  it('la diretta trasmette solo queste tabelle, e la sola chiave di chi viene cancellato', async () => {
    expect(
      await db.admin(
        `select t.tablename as tabella, c.relreplident as identita
           from pg_publication_tables t join pg_class c on c.oid = format('%I.%I', t.schemaname, t.tablename)::regclass
          where t.pubname = 'supabase_realtime' order by 1`,
      ),
    ).toEqual(['edizioni', 'foto', 'partecipazioni', 'show'].map((tabella) => ({ tabella, identita: 'd' })))
  })
})
