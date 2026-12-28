import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { apriFesta, type Codici, ESTRANEO, REGIA, uid } from './aiuti'

const [T1, T2, T3, T4] = [uid(11), uid(12), uid(13), uid(14)] // telefoni

interface Ingresso {
  esito: string
  persona: string | null
  edizione: string | null
}

const { db, chiama, leggi, concludi, codici } = await apriFesta([T1, T2, T3, T4])

const entra = (tel: string, cod: string | null, nickname: string, ...pin: string[]) =>
  chiama<Ingresso>(tel, 'entra', cod, nickname, ...pin)

const esito = async (...a: Parameters<typeof entra>) => (await entra(...a)).esito

async function edizione(anno: number, stato = 'in_corso', prova = false) {
  const id = await chiama<string>(REGIA, 'crea_edizione', anno, prova)
  if (stato !== 'preparazione') await chiama(REGIA, 'imposta_stato', id, 'in_corso')
  const { codice, codice_casa } = await codici(id)
  return { id, cod: codice, casa: codice_casa }
}

describe('ingresso', () => {
  it('nickname nuovo senza PIN: pin_da_creare, e non crea nulla', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      expect(await entra(T1, cod, 'Nicolò Rossi')).toEqual({
        esito: 'pin_da_creare',
        persona: null,
        edizione: null,
      })
      expect(await db.admin('select 1 from persone')).toEqual([])
    })
  })

  it('nickname nuovo con PIN: ok, crea persona e partecipazione', async () => {
    await db.prova(async () => {
      const { id, cod } = await edizione(2027)
      const r = await entra(T1, ` ${cod.toLowerCase()} `, ' Nicolò  De\u00a0Rossi ', '123456')
      expect(r).toEqual({ esito: 'ok', persona: expect.any(String), edizione: id })
      expect(await leggi(T1, 'select id, nome from persone')).toEqual([
        { id: r.persona, nome: 'Nicolò De Rossi' },
      ])
      expect(await leggi(T1, 'select * from partecipazioni')).toEqual([
        { edizione: id, persona: r.persona, top5_chiuso: false, piatti_chiuso: false, fuori_piatti: false, presente: true },
      ])
    })
  })

  it('da un altro telefono, con maiuscole, accenti e spazi diversi: ok, stessa persona', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      const primo = await entra(T1, cod, 'Nicolò Rossi', '123456')
      expect(await entra(T2, cod, 'nicolò   ROSSI ', '123456')).toEqual(primo)
      expect(await entra(T3, cod, 'NICOLO\u0300\u00a0rossi', '123456')).toEqual(primo)
      expect(await entra(T4, cod, 'Nicolo Rossi', '123456')).toEqual(primo)
      expect(await db.admin('select 1 as p from persone')).toHaveLength(1)
      expect(await leggi(T2, 'select persona from partecipazioni')).toEqual([{ persona: primo.persona }])
    })
  })

  it('l’apostrofo può essere dritto o tipografico: stessa persona', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      const primo = await entra(T1, cod, 'Anna D’Angelo', '123456')
      expect(primo.esito).toBe('ok')
      for (const segno of ["'", '‘', 'ʼ', '`', '´', '′']) {
        expect(await entra(T2, cod, `Anna D${segno}Angelo`, '123456'), segno).toEqual(primo)
      }
      // Il nome resta scritto come l'ha scritto la persona.
      expect(await leggi(T2, 'select nome from persone')).toEqual([{ nome: 'Anna D’Angelo' }])

      const altra = await entra(T3, cod, 'Anna Rossi', '123456')
      await expect(chiama(REGIA, 'rinomina_persona', altra.persona, "anna D'Angelo")).rejects.toThrow(
        'nickname_occupato',
      )
    })
  })

  it('nickname esistente senza PIN: pin_richiesto', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      expect(await esito(T2, cod, 'Nicolò Rossi')).toBe('pin_richiesto')
    })
  })

  it('cinque PIN errati, da telefoni diversi, bloccano il nickname per 10 minuti', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      await entra(T4, cod, 'Anna Bianchi', '567890')
      for (const tel of [T2, T3, T2, T3, T2]) {
        expect(await entra(tel, cod, 'Nicolò Rossi', '000000')).toEqual({
          esito: 'pin_errato',
          persona: null,
          edizione: null,
        })
      }
      expect(await esito(T2, cod, 'Nicolò Rossi', '123456')).toBe('bloccato')
      expect(await esito(T2, cod, 'Nicolò Rossi')).toBe('bloccato')
      expect(await leggi(T2, 'select * from persone')).toEqual([])
      expect(await esito(T4, cod, 'Anna Bianchi', '567890')).toBe('ok')

      const passano = (t: string) =>
        db.admin('update private.persone_pin set bloccato_fino = bloccato_fino - $1::interval', [t])
      await passano('9 minutes')
      expect(await esito(T2, cod, 'Nicolò Rossi', '123456')).toBe('bloccato')
      await passano('1 minute')
      // Il conteggio riparte da zero: un altro errore non riblocca.
      expect(await esito(T2, cod, 'Nicolò Rossi', '000000')).toBe('pin_errato')
      expect(await esito(T2, cod, 'Nicolò Rossi', '123456')).toBe('ok')
    })
  })

  it('un ingresso riuscito azzera gli errori precedenti', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      for (let giro = 0; giro < 2; giro++) {
        for (let i = 0; i < 4; i++) await entra(T2, cod, 'Nicolò Rossi', '000000')
        expect(await esito(T2, cod, 'Nicolò Rossi', '123456')).toBe('ok')
      }
    })
  })

  it('codice sbagliato, vuoto o sostituito: codice_errato', async () => {
    await db.prova(async () => {
      const { id, cod, casa } = await edizione(2027)
      expect(await esito(T1, 'SBAGLIAT', 'A')).toBe('codice_errato')
      expect(await esito(T1, '', 'A')).toBe('codice_errato')
      expect(await esito(T1, null, 'A')).toBe('codice_errato')
      // I due codici cambiano insieme.
      const nuovi = await chiama<Codici>(REGIA, 'rigenera_codice', id)
      expect(nuovi).toEqual(await codici(id))
      for (const c of [cod, casa]) expect(await esito(T1, c, 'A')).toBe('codice_errato')
      for (const c of [nuovi.codice, nuovi.codice_casa]) expect(await esito(T1, c, 'A')).toBe('pin_da_creare')
    })
  })

  const presenti = async (tel: string) =>
    (await leggi(tel, 'select presente from partecipazioni')).map((r) => r.presente)

  it('il codice della festa fa entrare come presente, quello del link da casa', async () => {
    await db.prova(async () => {
      const { cod, casa } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      expect(await esito(T2, ` ${casa.toLowerCase()} `, 'Anna Bianchi', '567890')).toBe('ok')
      expect(await presenti(T1)).toEqual([true])
      expect(await presenti(T2)).toEqual([false])
    })
  })

  it('da casa e poi il QR della festa: presente; il contrario non succede', async () => {
    await db.prova(async () => {
      const { cod, casa } = await edizione(2027)
      const daCasa = await entra(T1, casa, 'Nicolò Rossi', '123456')
      // Riaprire il link, o sbagliare PIN con il QR, non basta.
      expect(await entra(T1, casa, 'Nicolò Rossi', '123456')).toEqual(daCasa)
      expect(await esito(T1, cod, 'Nicolò Rossi', '000000')).toBe('pin_errato')
      expect(await presenti(T1)).toEqual([false])
      expect(await entra(T1, cod, 'Nicolò Rossi', '123456')).toEqual(daCasa)
      expect(await presenti(T1)).toEqual([true])
      expect(await entra(T1, casa, 'Nicolò Rossi', '123456')).toEqual(daCasa)
      expect(await presenti(T1)).toEqual([true])
    })
  })

  it('PIN o nickname non validi: dati_non_validi', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      for (const pin of ['1234a6', '1234', '12345', '1234567', '', '123456\n', '١٢٣٤٥٦']) {
        expect(await esito(T1, cod, 'A', pin)).toBe('dati_non_validi')
      }
    })
  })

  it('edizione in preparazione: serata_chiusa', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027, 'preparazione')
      expect(await esito(T1, cod, 'A', '123456')).toBe('serata_chiusa')
      expect(await db.admin('select 1 from persone')).toEqual([])
    })
  })

  it('edizione conclusa: ok solo per chi aveva partecipato', async () => {
    await db.prova(async () => {
      const vecchia = await edizione(2027)
      await entra(T1, vecchia.cod, 'Nicolò Rossi', '123456')
      await concludi(vecchia.id)
      const nuova = await edizione(2028)
      await entra(T2, nuova.cod, 'Anna Bianchi', '567890')

      expect(await esito(T3, vecchia.cod, 'Nicolò Rossi')).toBe('pin_richiesto')
      expect(await esito(T3, vecchia.cod, 'Nicolò Rossi', '123456')).toBe('ok')
      expect(await esito(T4, vecchia.cod, 'Persona Nuova', '123456')).toBe('serata_chiusa')
      // Esiste, ma quell'anno non c'era.
      expect(await esito(T4, vecchia.cod, 'Anna Bianchi', '567890')).toBe('serata_chiusa')
      expect(await db.admin('select 1 from persone')).toHaveLength(2)
    })
  })

  it('a edizione conclusa anche il link fa rientrare solo chi c’era, e nessuno cambia fra presente e da casa', async () => {
    await db.prova(async () => {
      const { id, cod, casa } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      await entra(T2, casa, 'Anna Bianchi', '567890')
      await concludi(id)
      for (const c of [cod, casa]) {
        expect(await esito(T1, c, 'Nicolò Rossi', '123456')).toBe('ok')
        expect(await esito(T2, c, 'Anna Bianchi', '567890')).toBe('ok')
        expect(await esito(T3, c, 'Persona Nuova', '123456')).toBe('serata_chiusa')
      }
      expect(await presenti(T1)).toEqual([true])
      expect(await presenti(T2)).toEqual([false])
    })
  })

  it('azzera_pin scollega i telefoni, toglie il blocco e fa scegliere un PIN nuovo', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      const { persona } = await entra(T1, cod, 'Nicolò Rossi', '123456')
      for (let i = 0; i < 5; i++) await entra(T2, cod, 'Nicolò Rossi', '000000')
      await chiama(REGIA, 'azzera_pin', persona)

      expect(await leggi(T1, 'select * from persone')).toEqual([])
      expect(await esito(T1, cod, 'Nicolò Rossi')).toBe('pin_da_creare')
      expect(await entra(T1, cod, 'Nicolò Rossi', '654321')).toMatchObject({ esito: 'ok', persona })
      expect(await esito(T2, cod, 'Nicolò Rossi', '123456')).toBe('pin_errato')
    })
  })

  it('nome sparito per una rinomina contemporanea: pin_da_creare, senza errori', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      // Un solo collegamento non permette due richieste insieme: qui l'inserimento non lascia la riga.
      await db.admin("create function pg_temp.salta() returns trigger language plpgsql as 'begin return null; end'")
      await db.admin('create trigger salta before insert on persone for each row execute function pg_temp.salta()')
      expect(await entra(T1, cod, 'Nicolò Rossi', '123456')).toEqual({
        esito: 'pin_da_creare',
        persona: null,
        edizione: null,
      })
    })
  })

  it('il PIN è conservato solo come impronta', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      const [{ impronta }] = await db.admin<{ impronta: string }>('select impronta from private.persone_pin')
      expect(impronta).toMatch(/^\$2a\$/)
    })
  })
})

it('la 017 toglie i PIN di 4 cifre: chi è collegato resta, chi rientra ne sceglie uno di 6', async () => {
  const cartella = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  const copia = await mkdtemp(join(tmpdir(), 'migrazioni-'))
  try {
    for (const nome of (await readdir(cartella)).filter((n) => n < '017')) await cp(join(cartella, nome), join(copia, nome))
    const f = await apriFesta([T1, T2], copia)
    const id = await f.chiama<string>(REGIA, 'crea_edizione', 2027, false)
    await f.chiama(REGIA, 'imposta_stato', id, 'in_corso')
    const persona = await f.entra(T1, id, 'Pina', 'festa', '1234')
    await f.db.esegui(await readFile(join(cartella, '017_pin_sei_cifre.sql'), 'utf8'))

    expect(await f.leggi(T1, 'select id from persone')).toEqual([{ id: persona }])
    const { codice } = await f.codici(id)
    expect(await f.chiama(T2, 'entra', codice, 'Pina', '1234')).toMatchObject({ esito: 'dati_non_validi' })
    expect(await f.chiama(T2, 'entra', codice, 'Pina')).toMatchObject({ esito: 'pin_da_creare' })
    expect(await f.entra(T2, id, 'Pina')).toBe(persona)
  } finally {
    await rm(copia, { recursive: true, force: true })
  }
})

describe('accessi', () => {
  it('le tabelle private e il codice della festa non arrivano agli ospiti, in nessuno stato', async () => {
    await db.prova(async () => {
      const { id, cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      for (const chi of [T1, REGIA]) {
        for (const t of ['persone_pin', 'dispositivi', 'host']) {
          await expect(leggi(chi, `select * from private.${t}`)).rejects.toThrow('permission denied')
        }
      }
      expect(await leggi(T1, 'select * from edizioni_segreti')).toEqual([])
      await concludi(id)
      expect(await leggi(T1, 'select * from edizioni_segreti')).toEqual([])
      expect(await leggi(REGIA, 'select edizione from edizioni_segreti')).toEqual([{ edizione: id }])
    })
  })

  it('ogni ospite vede solo le edizioni sue e le persone che c’erano; la regia tutto', async () => {
    await db.prova(async () => {
      const e27 = await edizione(2027)
      await entra(T1, e27.cod, 'Ventisette', '123456')
      await entra(T3, e27.cod, 'Tutti', '123456')
      await concludi(e27.id)
      const e28 = await edizione(2028)
      await entra(T2, e28.cod, 'Ventotto', '123456')
      await entra(T3, e28.cod, 'Tutti', '123456')

      const vede = async (chi: string) => ({
        anni: (await leggi(chi, 'select anno from edizioni order by anno')).map((r) => r.anno),
        persone: (await leggi(chi, 'select nome from persone order by nome')).map((r) => r.nome),
        partecipazioni: (await leggi(chi, 'select 1 from partecipazioni')).length,
      })
      expect(await vede(T1)).toEqual({ anni: [2027], persone: ['Tutti', 'Ventisette'], partecipazioni: 1 })
      expect(await vede(T2)).toEqual({ anni: [2028], persone: ['Tutti', 'Ventotto'], partecipazioni: 1 })
      const tutto = { anni: [2027, 2028], persone: ['Tutti', 'Ventisette', 'Ventotto'] }
      expect(await vede(T3)).toEqual({ ...tutto, partecipazioni: 2 })
      expect(await vede(REGIA)).toEqual({ ...tutto, partecipazioni: 4 })
    })
  })

  const TABELLE = ['persone', 'edizioni', 'partecipazioni', 'edizioni_segreti']

  it('chi non è legato a una persona non legge nulla, anche se registrato con email', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      await entra(T1, cod, 'Nicolò Rossi', '123456')
      for (const chi of [ESTRANEO, T2]) {
        for (const t of TABELLE) expect(await leggi(chi, `select * from ${t}`)).toEqual([])
      }
    })
  })

  it('anon non legge nessuna tabella e non esegue funzioni', async () => {
    for (const t of TABELLE) {
      await expect(leggi(null, `select * from ${t}`)).rejects.toThrow('permission denied')
    }
    await expect(entra(null as never, 'X', 'A')).rejects.toThrow('permission denied')
  })

  it('le funzioni della regia rifiutano ospiti e account con email qualsiasi', async () => {
    await db.prova(async () => {
      const { id, cod } = await edizione(2027)
      const { persona } = await entra(T1, cod, 'Nicolò Rossi', '123456')
      const chiamate: [string, ...unknown[]][] = [
        ['crea_edizione', 2030, true],
        ['imposta_stato', id, 'preparazione'],
        ['rigenera_codice', id],
        ['azzera_pin', persona],
        ['rinomina_persona', persona, 'X'],
        ['rimuovi_partecipante', id, persona],
        ['imposta_votazione', id, 'top5', true],
        ['escludi_gioco', id, 'top5', true],
        ['imposta_punti_piatto', id, 9],
        ['imposta_nome_gioco', id, 'Quiz'],
      ]
      for (const chi of [T1, ESTRANEO]) {
        for (const [fn, ...args] of chiamate) {
          await expect(chiama(chi, fn, ...args), fn).rejects.toThrow('non_autorizzato')
        }
      }
    })
  })

  it('nessuno scrive direttamente nelle tabelle, nemmeno la regia', async () => {
    // Permessi sull'intera tabella (colonna null) e sulle singole colonne.
    const permessi = await db.admin<{ tabella: string; colonna: string | null; lecito: boolean }>(
      `select c.relname as tabella, p.colonna, a.grantee::regrole::text as ruolo, a.privilege_type as permesso,
              a.privilege_type = 'SELECT' and a.grantee = 'authenticated'::regrole
                and c.relnamespace = 'public'::regnamespace as lecito
         from pg_class c
        cross join lateral (
          select null::name as colonna, c.relacl as acl
          union all
          select attname, attacl from pg_attribute where attrelid = c.oid) p
        cross join lateral aclexplode(p.acl) a
        where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind = 'r'
          and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole)`,
    )
    expect(permessi.filter((p) => !p.lecito)).toEqual([])
    // Per queste la lettura è concessa solo colonna per colonna: xmax tradirebbe risposta e voti.
    const perColonne = ['canzoni', 'piatti', 'piatti_opzioni']
    expect(permessi.filter((p) => p.colonna === null && perColonne.includes(p.tabella))).toEqual([])
    expect([...new Set(permessi.filter((p) => p.colonna !== null).map((p) => p.tabella))].sort()).toEqual(perColonne)
  })

  it('ogni tabella ha la RLS attiva', async () => {
    expect(
      await db.admin(
        `select relname from pg_class
          where relnamespace in ('public'::regnamespace, 'private'::regnamespace)
            and relkind = 'r' and not relrowsecurity`,
      ),
    ).toEqual([])
  })

  it('funzioni: anon nessuna, schema private chiuso, search_path fissato', async () => {
    const funzioni = await db.admin<Record<string, unknown>>(
      `select p.proname as nome, n.nspname as schema,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as ospite,
              p.prosecdef as definer, p.proconfig as config
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private')`,
    )
    expect(funzioni.length).toBeGreaterThan(10)
    expect(funzioni.filter((f) => f.anon)).toEqual([])
    expect(funzioni.filter((f) => !(f.config as string[] | null)?.includes('search_path=""'))).toEqual([])
    expect(funzioni.filter((f) => f.ospite && !f.definer)).toEqual([])
    // Le sole interne eseguibili sono quelle chiamate dalle policy.
    const interne = funzioni.filter((f) => f.schema === 'private' && f.ospite).map((f) => f.nome)
    expect(interne.sort()).toEqual([
      'carico_file',
      'elimino_file',
      'mia_persona',
      'partecipo',
      'sono_host',
      'stessa_edizione',
      'vedo_file',
    ])
    await expect(leggi(T1, 'select private.sono_host()')).rejects.toThrow('permission denied')
  })
})

describe('regia', () => {
  it('crea un’edizione in preparazione, con i valori di partenza e due codici leggibili', async () => {
    await db.prova(async () => {
      const { id, cod, casa } = await edizione(2027, 'preparazione')
      expect(await leggi(REGIA, 'select * from edizioni')).toMatchObject([
        {
          id,
          anno: 2027,
          prova: false,
          stato: 'preparazione',
          top5_aperta: false,
          piatti_aperta: false,
          top5_esclusa: false,
          piatti_esclusa: true, // il gioco dell'anno si aggiunge
          foto_aperte: true,
          punti_piatto: 1,
          in_rivelazione: null,
          piatti_svelati: false,
          nome_gioco2: expect.any(String),
        },
      ])
      const usciti = [cod, casa]
      for (let i = 0; i < 30; i++) {
        const { codice, codice_casa } = await chiama<Codici>(REGIA, 'rigenera_codice', id)
        usciti.push(codice, codice_casa)
      }
      for (const c of usciti) expect(c).toMatch(/^[A-HJKMNP-Z2-9]{8}$/)
      expect(new Set(usciti).size).toBe(usciti.length)
    })
  })

  it('un codice nuovo è diverso dall’altro e da ogni codice esistente, dei due tipi', async () => {
    await db.prova(async () => {
      const prima = await edizione(2027, 'preparazione')
      // Il caso non ripete mai un codice: qui escono in fila quelli voluti.
      const fila = (...c: string[]) =>
        db.admin(`create or replace function private.genera_codice() returns text language sql volatile
          set search_path = '' as $$ select (array['${c.join("','")}'])[nextval('public.fila')::int] $$`)
      await db.admin('create sequence public.fila')
      // Coppie da scartare: codice già dato a chi è da casa, codice da casa già dato alla festa, due uguali.
      await fila(prima.casa, 'NUOVO222', 'NUOVO333', prima.cod, 'NUOVO444', 'NUOVO444', 'NUOVO555', 'NUOVO666')
      const seconda = await edizione(2028, 'preparazione')
      expect([seconda.cod, seconda.casa]).toEqual(['NUOVO555', 'NUOVO666'])
    })
  })

  it('un anno vale una sola volta, tranne che per le prove', async () => {
    await db.prova(async () => {
      await edizione(2027, 'preparazione')
      await expect(chiama(REGIA, 'crea_edizione', 2027, false)).rejects.toThrow('anno_gia_presente')
      await chiama(REGIA, 'crea_edizione', 2027, true)
      await chiama(REGIA, 'crea_edizione', 2027, true)
      await expect(chiama(REGIA, 'crea_edizione', 27, false)).rejects.toThrow('dati_non_validi')
      await expect(chiama(REGIA, 'crea_edizione', null, false)).rejects.toThrow('dati_non_validi')
    })
  })

  it('una sola edizione in corso: altra_serata_in_corso', async () => {
    await db.prova(async () => {
      const prima = await edizione(2027)
      const seconda = await edizione(2028, 'preparazione', true)
      await expect(chiama(REGIA, 'imposta_stato', seconda.id, 'in_corso')).rejects.toThrow(
        'altra_serata_in_corso',
      )
      await chiama(REGIA, 'imposta_stato', prima.id, 'preparazione')
      await chiama(REGIA, 'imposta_stato', seconda.id, 'in_corso')
      expect(await leggi(REGIA, "select id from edizioni where stato = 'in_corso'")).toEqual([
        { id: seconda.id },
      ])
    })
  })

  it('imposta_stato non conclude e non riapre un’edizione conclusa', async () => {
    await db.prova(async () => {
      const { id } = await edizione(2027)
      for (const stato of ['conclusa', 'boh', null]) {
        await expect(chiama(REGIA, 'imposta_stato', id, stato)).rejects.toThrow('dati_non_validi')
      }
      await expect(chiama(REGIA, 'imposta_stato', uid(99), 'in_corso')).rejects.toThrow('dati_non_validi')
      await concludi(id)
      await expect(chiama(REGIA, 'imposta_stato', id, 'in_corso')).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'imposta_votazione', id, 'top5', true)).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'escludi_gioco', id, 'top5', true)).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'imposta_punti_piatto', id, 5)).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'imposta_nome_gioco', id, 'Quiz')).rejects.toThrow('edizione_conclusa')
    })
  })

  it('rinomina_persona cambia il nickname con cui si entra', async () => {
    await db.prova(async () => {
      const { cod } = await edizione(2027)
      const { persona } = await entra(T1, cod, 'Nicolò Rossi', '123456')
      await entra(T2, cod, 'Anna Bianchi', '567890')
      await expect(chiama(REGIA, 'rinomina_persona', persona, 'ANNA  bianchi')).rejects.toThrow(
        'nickname_occupato',
      )
      await expect(chiama(REGIA, 'rinomina_persona', persona, ' ')).rejects.toThrow('dati_non_validi')
      await chiama(REGIA, 'rinomina_persona', persona, ' Nicolò  Verdi ')
      expect(await entra(T3, cod, 'nicolo verdi', '123456')).toMatchObject({ esito: 'ok', persona })
      expect(await esito(T3, cod, 'Nicolò Rossi')).toBe('pin_da_creare')
      // Anche solo per correggere le maiuscole.
      await chiama(REGIA, 'rinomina_persona', persona, 'NICOLÒ Verdi')
      expect(await leggi(T3, "select nome from persone where nome <> 'Anna Bianchi'")).toEqual([{ nome: 'NICOLÒ Verdi' }])
    })
  })

  it('rimuovi_partecipante toglie solo quell’edizione', async () => {
    await db.prova(async () => {
      const e27 = await edizione(2027)
      await entra(T1, e27.cod, 'Nicolò Rossi', '123456')
      await concludi(e27.id)
      const e28 = await edizione(2028)
      const { persona } = await entra(T1, e28.cod, 'Nicolò Rossi', '123456')
      await entra(T2, e28.cod, 'Anna Bianchi', '567890')

      await chiama(REGIA, 'rimuovi_partecipante', e28.id, persona)
      expect(await leggi(T1, 'select anno from edizioni')).toEqual([{ anno: 2027 }])
      expect(await leggi(T1, 'select nome from persone')).toEqual([{ nome: 'Nicolò Rossi' }])
      expect(await leggi(T2, 'select nome from persone')).toEqual([{ nome: 'Anna Bianchi' }])
      expect(await leggi(REGIA, 'select 1 from persone')).toHaveLength(2)
    })
  })

  it('rimuovi_partecipante rifiuta le edizioni concluse o inesistenti e chi non c’è', async () => {
    await db.prova(async () => {
      const { id, cod } = await edizione(2027)
      const { persona } = await entra(T1, cod, 'Nicolò Rossi', '123456')
      const altra = await edizione(2028, 'preparazione')
      await expect(chiama(REGIA, 'rimuovi_partecipante', altra.id, persona)).rejects.toThrow('dati_non_validi')
      await expect(chiama(REGIA, 'rimuovi_partecipante', uid(99), persona)).rejects.toThrow('dati_non_validi')
      await concludi(id)
      await expect(chiama(REGIA, 'rimuovi_partecipante', id, persona)).rejects.toThrow('edizione_conclusa')
      expect(await leggi(T1, 'select anno from edizioni')).toEqual([{ anno: 2027 }])
    })
  })

  it('apre e chiude ciascuna votazione; escludere un gioco la chiude, riammettere i piatti la apre', async () => {
    await db.prova(async () => {
      const { id } = await edizione(2027)
      const stato = async () =>
        (await leggi(REGIA, 'select top5_aperta, top5_esclusa, piatti_aperta, piatti_esclusa from edizioni'))[0]
      const chiusi = { top5_aperta: false, top5_esclusa: false, piatti_aperta: false, piatti_esclusa: false }
      expect(await stato()).toEqual({ ...chiusi, piatti_esclusa: true })
      await chiama(REGIA, 'escludi_gioco', id, 'piatti', false)
      expect(await stato()).toEqual({ ...chiusi, piatti_aperta: true })
      await chiama(REGIA, 'imposta_votazione', id, 'piatti', false)

      await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
      expect(await stato()).toEqual({ ...chiusi, top5_aperta: true })
      await chiama(REGIA, 'imposta_votazione', id, 'piatti', true)
      await chiama(REGIA, 'imposta_votazione', id, 'top5', false)
      expect(await stato()).toEqual({ ...chiusi, piatti_aperta: true })

      await chiama(REGIA, 'escludi_gioco', id, 'piatti', true)
      expect(await stato()).toEqual({ ...chiusi, piatti_esclusa: true })
      await expect(chiama(REGIA, 'imposta_votazione', id, 'piatti', true)).rejects.toThrow('gioco_escluso')
      await chiama(REGIA, 'escludi_gioco', id, 'piatti', false)
      expect(await stato()).toEqual({ ...chiusi, piatti_aperta: true })
      await chiama(REGIA, 'escludi_gioco', id, 'top5', true)
      expect(await stato()).toEqual({ ...chiusi, piatti_aperta: true, top5_esclusa: true })

      for (const fn of ['imposta_votazione', 'escludi_gioco']) {
        await expect(chiama(REGIA, fn, id, 'finale', true)).rejects.toThrow('dati_non_validi')
        await expect(chiama(REGIA, fn, id, null, true)).rejects.toThrow('dati_non_validi')
        await expect(chiama(REGIA, fn, id, 'top5', null)).rejects.toThrow('dati_non_validi')
      }
    })
  })

  it('imposta_nome_gioco: da 1 a 40 caratteri, senza spazi di troppo', async () => {
    await db.prova(async () => {
      const { id } = await edizione(2027)
      await chiama(REGIA, 'imposta_nome_gioco', id, "  Indovina  l'ingrediente ")
      expect(await leggi(REGIA, 'select nome_gioco2 from edizioni')).toEqual([{ nome_gioco2: "Indovina l'ingrediente" }])
      await chiama(REGIA, 'imposta_nome_gioco', id, 'è'.repeat(40))
      for (const nome of ['', '   ', 'x'.repeat(41), null]) {
        await expect(chiama(REGIA, 'imposta_nome_gioco', id, nome)).rejects.toThrow('dati_non_validi')
      }
    })
  })

  it('imposta_punti_piatto accetta solo punti positivi', async () => {
    await db.prova(async () => {
      const { id } = await edizione(2027)
      await chiama(REGIA, 'imposta_punti_piatto', id, 5)
      expect(await leggi(REGIA, 'select punti_piatto from edizioni')).toEqual([{ punti_piatto: 5 }])
      for (const punti of [0, -1, 101, null]) {
        await expect(chiama(REGIA, 'imposta_punti_piatto', id, punti)).rejects.toThrow('dati_non_validi')
      }
    })
  })
})
