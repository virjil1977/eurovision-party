import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { apriDb, type Db } from './base'

const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'

let db: Db

beforeAll(async () => {
  db = await apriDb()
  await db.admin('create table note (autore uuid not null, testo text not null)')
  await db.admin('grant select, insert on note to authenticated')
  await db.admin('grant select on note to anon')
  await db.admin('alter table note enable row level security')
  await db.admin('create policy mie on note using (autore = auth.uid()) with check (autore = auth.uid())')
  await db.admin("insert into note values ($1, 'di A'), ($2, 'di B')", [A, B])
})

const chiSono = 'select current_user as ruolo, auth.uid() as uid'

describe('come', () => {
  it('fa leggere solo le righe di chi è entrato', async () => {
    const righe = await db.come(A, (q) => q('select testo from note'))
    expect(righe).toEqual([{ testo: 'di A' }])
  })

  it('senza uid è anon e non vede righe', async () => {
    await db.come(null, async (q) => {
      expect(await q(chiSono)).toEqual([{ ruolo: 'anon', uid: null }])
      expect(await q('select * from note')).toEqual([])
    })
  })

  it('ripristina ruolo e uid, anche se fn fallisce', async () => {
    const [prima] = await db.admin(chiSono)
    await expect(
      db.come(A, async () => {
        throw new Error('rotto')
      }),
    ).rejects.toThrow('rotto')
    expect(await db.admin(chiSono)).toEqual([prima])

    await db.prova(async () => {
      await db.come(A, (q) => q('select 1'))
      expect(await db.admin(chiSono)).toEqual([prima])
      await expect(db.come(B, (q) => q('select 1/0'))).rejects.toThrow('division by zero')
      expect(await db.admin(chiSono)).toEqual([prima])
    })
  })

  it('dentro prova(), dopo un errore SQL la transazione resta usabile', async () => {
    await db.prova(async () => {
      await db.come(A, (q) => q("insert into note values ($1, 'seconda')", [A]))
      await expect(
        db.come(A, (q) => q("insert into note values ($1, 'abusiva')", [B])),
      ).rejects.toThrow('row-level security')
      const righe = await db.come(A, (q) => q('select testo from note order by testo'))
      expect(righe).toEqual([{ testo: 'di A' }, { testo: 'seconda' }])
    })
  })

  it('non lascia passare un errore SQL ingoiato da fn', async () => {
    await db.prova(async () => {
      await expect(db.come(A, (q) => q('select 1/0').catch(() => []))).rejects.toThrow()
      expect(await db.admin('select 1 as uno')).toEqual([{ uno: 1 }])
    })
  })

  it('rifiuta di annidarsi, anche in parallelo, e poi torna a funzionare', async () => {
    const leggi = () => db.come(A, (q) => q('select testo from note'))

    await expect(db.come(A, () => db.come(B, (q) => q('select 1')))).rejects.toThrow(
      'come() non si annida',
    )
    expect(await leggi()).toEqual([{ testo: 'di A' }])

    await db.prova(async () => {
      await expect(db.come(A, () => db.come(B, (q) => q('select 1')))).rejects.toThrow(
        'come() non si annida',
      )
      expect(await leggi()).toEqual([{ testo: 'di A' }])
    })

    const [primo, secondo] = await Promise.allSettled([leggi(), leggi()])
    expect(primo).toEqual({ status: 'fulfilled', value: [{ testo: 'di A' }] })
    expect(secondo.status).toBe('rejected')
    expect(await leggi()).toEqual([{ testo: 'di A' }])
  })
})

describe('prova', () => {
  it('non lascia righe, né scritte da admin né da come()', async () => {
    await db.prova(async () => {
      await db.admin("insert into note values ($1, 'x')", [A])
      await db.come(A, (q) => q("insert into note values ($1, 'y')", [A]))
    })
    expect(await db.admin('select testo from note order by testo')).toEqual([
      { testo: 'di A' },
      { testo: 'di B' },
    ])
  })
})

describe('somiglianza con Supabase', () => {
  it('su tabelle e sequenze nuove di public non concede ai ruoli dell’API di leggere o scrivere', async () => {
    await db.prova(async () => {
      await db.admin('create table nuova (id serial)')
      await db.admin('create function nuova_fn() returns int language sql as $$ select 1 $$')
      for (const ruolo of ['anon', 'authenticated', 'service_role']) {
        const [r] = await db.admin(
          `select has_table_privilege($1, 'public.nuova', 'select, insert, update, delete') as dati,
                  has_table_privilege($1, 'public.nuova', 'truncate') as svuota,
                  has_sequence_privilege($1, 'public.nuova_id_seq', 'usage, select, update') as sequenza,
                  has_function_privilege($1, 'public.nuova_fn()', 'execute') as funzione`,
          [ruolo],
        )
        // funzione: resta l'execute che Postgres dà a PUBLIC.
        expect(r).toEqual({ dati: false, svuota: true, sequenza: false, funzione: true })
      }
    })
  })

  it('senza grant una tabella con RLS e policy è negata, con grant select si legge', async () => {
    await db.prova(async () => {
      await db.admin('create table chiusa (n int)')
      await db.admin('alter table chiusa enable row level security')
      await db.admin('create policy tutti on chiusa for select using (true)')
      await db.admin('insert into chiusa values (1)')
      const leggi = () => db.come(A, (q) => q('select n from chiusa'))

      await expect(leggi()).rejects.toThrow('permission denied')
      await db.admin('grant select on chiusa to authenticated')
      expect(await leggi()).toEqual([{ n: 1 }])
    })
  })

  it('ha pgcrypto nello schema extensions, usabile dagli ospiti', async () => {
    const [r] = await db.come(A, (q) =>
      q<{ ok: boolean }>(
        "select extensions.crypt('123456', h) = h as ok from (select extensions.crypt('123456', extensions.gen_salt('bf')) as h) s",
      ),
    )
    expect(r.ok).toBe(true)
  })

  it('ha utenti, deposito foto con RLS e la pubblicazione in diretta', async () => {
    await db.prova(async () => {
      await db.admin("insert into auth.users (id, email, is_anonymous) values ($1, null, true)", [A])
      await db.admin("insert into storage.buckets (id, name, public) values ('altro', 'altro', false)")
      await db.admin(
        "insert into storage.objects (bucket_id, name, owner_id, metadata) values ('altro', 'e/p/x.jpg', $1, '{\"size\": 1}')",
        [A],
      )
      expect(await db.come(A, (q) => q('select * from storage.objects'))).toEqual([])
      expect(
        await db.come(A, (q) => q('select storage.foldername($1) as parti', ['e/p/x.jpg'])),
      ).toEqual([{ parti: ['e', 'p'] }])
      expect(await db.admin('select pubname from pg_publication')).toEqual([
        { pubname: 'supabase_realtime' },
      ])
    })
  })

  it('ad anon nega le foto con la RLS, non con i permessi', async () => {
    await db.prova(async () => {
      await db.admin("insert into storage.buckets (id, name) values ('altro', 'altro')")
      await db.admin("insert into storage.objects (bucket_id, name) values ('altro', 'e/p/x.jpg')")
      expect(await db.come(null, (q) => q('select * from storage.objects'))).toEqual([])
      expect(await db.come(null, (q) => q('select * from storage.buckets'))).toEqual([])
    })
  })
})

describe('migrazioni', () => {
  it('applica i file .sql in ordine di nome', async () => {
    const cartella = await mkdtemp(join(tmpdir(), 'migrazioni-'))
    try {
      await writeFile(join(cartella, '002_b.sql'), 'insert into passi values (2);')
      await writeFile(join(cartella, '001_a.sql'), 'create table passi (n int); insert into passi values (1);')
      await writeFile(join(cartella, 'leggimi.txt'), 'non è sql')
      const altro = await apriDb(cartella)
      expect(await altro.admin('select n from passi')).toEqual([{ n: 1 }, { n: 2 }])
    } finally {
      await rm(cartella, { recursive: true, force: true })
    }
  })

  it('accetta una cartella che non esiste', async () => {
    const altro = await apriDb(join(tmpdir(), 'migrazioni-che-non-ci-sono'))
    expect(await altro.admin('select 1 as uno')).toEqual([{ uno: 1 }])
  })
})
