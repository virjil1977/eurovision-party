import { expect } from 'vitest'
import { apriDb } from './base'

export const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
export const REGIA = uid(1)
export const ESTRANEO = uid(2) // account con email, non in private.host

/** Database con la regia, un account estraneo e i telefoni degli ospiti, più le chiamate comuni ai test. */
export async function apriFesta(telefoni: string[], migrazioni?: string, pinSolito = '123456') {
  const db = await apriDb(migrazioni)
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

  /** Ingresso riuscito di un ospite; restituisce la persona. */
  async function entra(tel: string, id: string, nome: string, da: 'festa' | 'casa' = 'festa', pin = pinSolito) {
    const { codice, codice_casa } = await codici(id)
    const usato = da === 'festa' ? codice : codice_casa
    const r = await chiama<{ esito: string; persona: string }>(tel, 'entra', usato, nome, pin)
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
  misterioso: 'Cannella',
  sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice'],
  ...altro,
})

// Show ------------------------------------------------------------------

export type Mini = { id: string; nome: string; foto: string | null; presente: boolean }
export type Riga = Mini & { posto: number; punti: number }
export type VistaShow = {
  versione: number
  fase: 'fermo' | 'top5' | 'piatti'
  azioni: string[]
  top5Finito: boolean
  piattiFinito: boolean
  top5?: {
    corrente:
      | (Mini & { pronostici: { posto: number; paese: string; punti: number | null }[]; totale: number | null })
      | null
    classifica: Riga[]
    restanti: Mini[]
  }
  piatti?: {
    numero: number
    totale: number
    nome: string
    immagine: string | null
    opzioni: string[]
    misterioso: string | null
    indovinato: Mini[]
    eurovision: Riga[]
    vale: number
    classifica: (Riga & { puntiTop5: number | null })[]
  }
}

export const senzaVersione = ({ versione: _, ...resto }: VistaShow) => resto
export const nomi = (r: Mini[]) => r.map((x) => x.nome)
export const punteggi = (r: Riga[]) => r.map((x) => [x.posto, x.nome, x.punti])

/** Le chiamate dello show su una festa aperta con almeno tre telefoni. */
export function conShow(aperta: Awaited<ReturnType<typeof apriFesta>>, [A, B, C]: string[]) {
  const { db, chiama, creaConPiatti, entra, opzioni, canzoni, votaTop5 } = aperta

  const vista = (id: string) => chiama<VistaShow>(REGIA, 'show_vista', id)

  /** Un passo dalla versione attuale; senza la persona se non serve. */
  async function fai(id: string, azione: string, persona?: string) {
    const { versione } = await vista(id)
    const v = await chiama<VistaShow>(REGIA, 'show_azione', id, versione, azione, ...(persona ? [persona] : []))
    expect(v.versione).toBe(versione + 1)
    // Quello che torna dall'azione è sempre la vista che si rilegge.
    expect(await vista(id)).toEqual(v)
    return v
  }

  const edizione = async (id: string) =>
    (
      await db.admin(
        'select in_rivelazione, piatti_svelati, top5_aperta, piatti_aperta from edizioni where id = $1',
        [id],
      )
    )[0]

  async function rispondi(chi: string, p: string, testo: string) {
    const o = (await opzioni(chi, p)).find((x) => x.testo === testo)
    await chiama(chi, 'vota_piatto', p, o?.id)
  }

  /** Mette in corso l'edizione, con 8 canzoni e la top 5 aperta. Il risultato ufficiale è: canzoni da 1 a 7. */
  async function preparaTop5(id: string, risultato = true) {
    await chiama(REGIA, 'imposta_stato', id, 'in_corso')
    await chiama(REGIA, 'imposta_canzoni', id, righe(8))
    await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
    const c = await canzoni(REGIA, id)
    if (risultato) await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 7))
    /** I pronostici per numero di canzone. */
    const top5 = (chi: string, ...numeri: number[]) => votaTop5(chi, id, numeri.map((n) => c[n - 1]))
    return { id, c, top5 }
  }

  /** Serata con i due giochi e le votazioni aperte. */
  async function festa(quantiPiatti = 2, risultato = true) {
    const id = await creaConPiatti(2027)
    const f = await preparaTop5(id, risultato)
    const piatti: string[] = []
    for (let n = 1; n <= quantiPiatti; n++) piatti.push(await chiama<string>(REGIA, 'salva_piatto', id, piatto(n)))
    await chiama(REGIA, 'imposta_votazione', id, 'piatti', true)
    /** Risponde a tutti i piatti, indovinando solo i primi `giusti`. */
    const mangia = async (chi: string, giusti: number) => {
      for (const [i, p] of piatti.entries()) await rispondi(chi, p, i < giusti ? 'Cannella' : 'Menta')
    }
    return { ...f, piatti, mangia }
  }

  /** Festa con Anna (52 punti e 1 piatto), Bruno (12 e 2), Carla (solo piatti, 0). */
  async function festaPiena() {
    const f = await festa()
    const a = await entra(A, f.id, 'Anna')
    const b = await entra(B, f.id, 'Bruno')
    const c = await entra(C, f.id, 'Carla')
    await f.top5(A, 1, 2, 3, 4, 5, 6, 7)
    await f.top5(B, 1, 6, 7, 8, 2, 3, 4)
    await f.mangia(A, 1)
    await f.mangia(B, 2)
    await f.mangia(C, 0)
    return { ...f, a, b, carla: c }
  }

  /** Senza l'Eurovision il gioco della serata si avvia subito, e la sua classifica parte da zero. */
  const soloPiatti = (id: string) => chiama(REGIA, 'escludi_gioco', id, 'top5', true)

  async function tuttaTop5(id: string) {
    let v = await fai(id, 'avvia_top5')
    while (v.top5?.restanti.length) {
      await fai(id, 'scegli', v.top5.restanti[0].id)
      v = await fai(id, 'mostra')
    }
    return v
  }

  async function tuttiPiatti(id: string) {
    let v = await fai(id, 'avvia_piatti')
    while (v.azioni.includes('piatto')) {
      await fai(id, 'piatto')
      v = await fai(id, 'svela')
    }
    return v
  }

  return { vista, fai, edizione, rispondi, preparaTop5, festa, festaPiena, soloPiatti, tuttaTop5, tuttiPiatti }
}
