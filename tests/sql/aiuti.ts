import { expect } from 'vitest'
import { apriDb } from './base'

export const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
export const REGIA = uid(1)
export const ESTRANEO = uid(2) // account con email, non in private.host

/** Database con la regia, un account estraneo e i telefoni degli ospiti, più le chiamate comuni ai test. */
export async function apriFesta(telefoni: string[]) {
  const db = await apriDb()
  await db.admin(
    `insert into auth.users (id, email, is_anonymous)
     select id, null, true from unnest($1::uuid[]) id`,
    [telefoni],
  )
  await db.admin(
    "insert into auth.users (id, email) values ($1, 'regia@example.com'), ($2, 'estraneo@example.com')",
    [REGIA, ESTRANEO],
  )
  await db.admin('insert into private.host values ($1)', [REGIA])

  /** Una chiamata a funzione come quell'utente; restituisce il valore. */
  async function chiama<T = unknown>(chi: string | null, fn: string, ...args: unknown[]): Promise<T> {
    const segni = args.map((_, i) => `$${i + 1}`).join(', ')
    const [r] = await db.come(chi, (q) => q<{ v: T }>(`select public.${fn}(${segni}) as v`, args))
    return r.v
  }

  const leggi = <T = Record<string, unknown>>(chi: string | null, sql: string, params?: unknown[]) =>
    db.come(chi, (q) => q<T>(sql, params))

  // Scorciatoia: conclude senza passare dallo show né scrivere i risultati, come farebbe salva_edizione.
  const concludi = (id: string) => db.admin("update edizioni set stato = 'conclusa' where id = $1", [id])

  /** Edizione nuova, in preparazione, con il gioco dell'anno riammesso: di suo parte escluso. */
  async function creaConPiatti(anno: number) {
    const id = await chiama<string>(REGIA, 'crea_edizione', anno, false)
    await chiama(REGIA, 'escludi_gioco', id, 'piatti', false)
    return id
  }

  const codici = async (id: string) =>
    (await leggi<Codici>(REGIA, 'select codice, codice_casa from edizioni_segreti where edizione = $1', [id]))[0]

  /** Ingresso riuscito di un ospite, di cognome «Prova»; restituisce la persona. */
  async function entra(tel: string, id: string, nome: string, da: 'festa' | 'casa' = 'festa') {
    const { codice, codice_casa } = await codici(id)
    const usato = da === 'festa' ? codice : codice_casa
    const r = await chiama<{ esito: string; persona: string }>(tel, 'entra', usato, nome, 'Prova', '1234')
    expect(r.esito).toBe('ok')
    return r.persona
  }

  const opzioni = (chi: string, piatto: string) =>
    leggi<Opzione>(chi, 'select id, testo, ordine from piatti_opzioni where piatto = $1 order by ordine', [piatto])

  const canzoni = async (chi: string, id: string) =>
    (await leggi<{ id: string }>(chi, 'select id from canzoni where edizione = $1 order by ordine', [id])).map(
      (r) => r.id,
    )

  const votaTop5 = async (chi: string, id: string, scelte: string[]) => {
    for (const [i, c] of scelte.entries()) await chiama(chi, 'vota_top5', id, i + 1, c)
  }

  return { db, chiama, leggi, concludi, creaConPiatti, codici, entra, opzioni, canzoni, votaTop5 }
}

/** `codice` è quello del QR esposto alla festa, `codice_casa` quello del link per chi è da casa. */
export interface Codici {
  codice: string
  codice_casa: string
}

export interface Opzione {
  id: string
  testo: string
  ordine: number
}

export const riga = (n: number) => ({
  ordine: n,
  paese: `Paese ${n}`,
  artista: `Artista ${n}`,
  titolo: `Titolo ${n}`,
})
export const righe = (quante: number) => Array.from({ length: quante }, (_, i) => riga(i + 1))

export const piatto = (ordine: number, altro: object = {}) => ({
  ordine,
  nome: `Piatto ${ordine}`,
  ingredienti: ['Farina', 'Uova'],
  allergeni: 'glutine, uova',
  misterioso: 'Cannella',
  sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice'],
  ...altro,
})
