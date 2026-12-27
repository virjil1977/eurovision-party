import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>

export interface Db {
  /** Esegue come proprietario del database (salta la RLS). Non usarla dentro come(). */
  admin: Query
  /** Esegue come `authenticated` con quell'uid, o come `anon` se null. Non si annida. */
  come<T>(uid: string | null, fn: (q: Query) => Promise<T>): Promise<T>
  /** Esegue fn in una transazione che alla fine viene annullata. Non si annida. */
  prova<T>(fn: () => Promise<T>): Promise<T>
  /** Esegue un file SQL intero da proprietario, come una migrazione. */
  esegui(sql: string): Promise<void>
}

const MIGRAZIONI = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))

// Il minimo di Supabase su cui poggiano le migrazioni.
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema extensions;
  create extension pgcrypto schema extensions;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    is_anonymous boolean not null default false
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner_id text,
    metadata jsonb,
    created_at timestamptz not null default now(),
    unique (bucket_id, name)
  );
  alter table storage.buckets enable row level security;
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1 : cardinality(string_to_array(name, '/')) - 1] $$;

  create publication supabase_realtime;

  grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;

  -- Come sul progetto vero: sugli oggetti nuovi di public niente lettura né scrittura,
  -- ogni migrazione deve dare i suoi grant.
  alter default privileges in schema public
    grant truncate, references, trigger, maintain on tables to anon, authenticated, service_role;
`

async function fileSql(cartella: string): Promise<string[]> {
  try {
    const nomi = await readdir(cartella)
    return nomi.filter((n) => n.endsWith('.sql')).sort()
  } catch (errore) {
    if ((errore as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw errore
  }
}

export async function apriDb(migrazioni = MIGRAZIONI): Promise<Db> {
  const pg = new PGlite({ extensions: { pgcrypto } })
  await pg.exec(SUPABASE)
  for (const nome of await fileSql(migrazioni)) {
    await pg.exec(await readFile(join(migrazioni, nome), 'utf8'))
  }

  const query: Query = async <T>(sql: string, params?: unknown[]) =>
    (await pg.query<T>(sql, params)).rows

  let inProva = false
  let inCome = false

  return {
    admin: query,

    async esegui(sql) {
      await pg.exec(sql)
    },

    async come(uid, fn) {
      // Un secondo come() chiuderebbe la transazione del primo, che proseguirebbe da proprietario.
      if (inCome) throw new Error('come() non si annida (né in parallelo)')
      inCome = true
      // Dentro prova() serve un savepoint: un errore SQL annullerebbe tutta la transazione.
      await pg.exec(inProva ? 'savepoint come' : 'begin').catch((errore) => {
        inCome = false
        throw errore
      })
      const annulla = inProva ? 'rollback to savepoint come; release savepoint come' : 'rollback'
      try {
        await pg.exec(`set local role ${uid === null ? 'anon' : 'authenticated'}`)
        await query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? ''])
        const esito = await fn(query)
        // Il ripristino fallisce se fn ha ingoiato un errore SQL: si passa dal catch.
        await pg.exec("reset role; select set_config('request.jwt.claim.sub', '', true)")
        await pg.exec(inProva ? 'release savepoint come' : 'commit')
        return esito
      } catch (errore) {
        await pg.exec(annulla)
        throw errore
      } finally {
        inCome = false
      }
    },

    async prova(fn) {
      await pg.exec('begin')
      inProva = true
      try {
        return await fn()
      } finally {
        inProva = false
        await pg.exec('rollback')
      }
    },
  }
}
