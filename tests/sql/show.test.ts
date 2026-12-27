import { describe, expect, it } from 'vitest'
import { apriFesta, ESTRANEO, piatto, REGIA, righe, uid } from './aiuti'

const TELEFONI = [11, 12, 13, 14, 15].map(uid)
const [A, B, C, D, E] = TELEFONI

const { db, chiama, leggi, concludi, creaConPiatti, codici, entra, opzioni, canzoni, votaTop5 } = await apriFesta(TELEFONI)

type Mini = { id: string; nome: string; foto: string | null; presente: boolean }
type Riga = Mini & { posto: number; punti: number }
type VistaShow = {
  versione: number
  fase: 'fermo' | 'top5' | 'piatti' | 'finale'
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
    opzioni: string[]
    misterioso: string | null
    indovinato: Mini[]
    classifica: Riga[]
  }
  finale?: {
    svelati: (Riga & { puntiTop5: number | null; puntiGioco2: number | null })[]
    mancanti: number
    vincitori: Mini[]
  }
}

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

/** Quello che deve vedere chi partecipa: la vista della regia senza ciò che serve solo al telecomando. */
const daOspite = (v: VistaShow): VistaShow => ({
  ...v,
  azioni: [],
  ...(v.top5 && { top5: { ...v.top5, restanti: [] } }),
})

const senzaVersione = ({ versione: _, ...resto }: VistaShow) => resto
const nomi = (r: Mini[]) => r.map((x) => x.nome)
const punteggi = (r: Riga[]) => r.map((x) => [x.posto, x.nome, x.punti])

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

/** Festa con Anna (52 e 4 punti), Bruno (12 e 8), Carla (solo piatti, 0). */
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

/** Edizione appena creata, con la sola top 5: Anna alla festa (12 punti), Bruno da casa (52). */
async function festaEurovision() {
  const f = await preparaTop5(await chiama<string>(REGIA, 'crea_edizione', 2027, false))
  const a = await entra(A, f.id, 'Anna')
  const b = await entra(B, f.id, 'Bruno', 'casa')
  await f.top5(A, 1, 6, 7, 8, 2, 3, 4)
  await f.top5(B, 1, 2, 3, 4, 5, 6, 7)
  return { ...f, a, b }
}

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

describe('punteggi', () => {
  const punti = (f: string, id: string) =>
    db.admin(`select persona, punti::int from private.${f}($1) order by punti desc`, [id])

  it('top 5: 12, 10, 8, 7, 6, 5, 4 solo per il posto esatto', async () => {
    await db.prova(async () => {
      const f = await festa()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      const c = await entra(C, f.id, 'Carla')
      await entra(D, f.id, 'Dario')
      await f.top5(A, 1, 2, 3, 4, 5, 6, 7)
      await f.top5(B, 1, 6, 7, 8, 2, 3, 4)
      await f.top5(C, 2, 3, 4, 5, 1, 7, 6) // paesi giusti, posti sbagliati
      await f.top5(D, 1, 2, 3, 4) // incompleto
      expect(await punti('punti_top5', f.id)).toEqual([
        { persona: a, punti: 52 },
        { persona: b, punti: 12 },
        { persona: c, punti: 0 },
      ])
      // Per Anna un solo posto giusto alla volta.
      const casi: [number[], number][] = [
        [[1, 6, 7, 8, 2, 3, 4], 12],
        [[6, 2, 7, 8, 1, 3, 4], 10],
        [[6, 7, 3, 8, 1, 2, 4], 8],
        [[6, 7, 8, 4, 1, 2, 3], 7],
        [[6, 7, 8, 1, 5, 2, 3], 6],
        [[7, 1, 2, 3, 4, 6, 8], 5],
        [[2, 1, 4, 3, 6, 5, 7], 4],
      ]
      for (const [ufficiale, punteggio] of casi) {
        await chiama(REGIA, 'imposta_risultato', f.id, ufficiale.map((n) => f.c[n - 1]))
        expect(await punti('punti_top5', f.id)).toContainEqual({ persona: a, punti: punteggio })
      }
    })
  })

  it('classifica della top 5: tutti i voti validi, presenti e da casa, con parità 1, 1, 3', async () => {
    await db.prova(async () => {
      const f = await festa()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno', 'casa')
      const c = await entra(C, f.id, 'Carla', 'casa')
      await entra(D, f.id, 'Dario')
      await f.top5(A, 1, 6, 7, 8, 2, 3, 4) // 12
      await f.top5(B, 1, 7, 8, 6, 2, 3, 4) // 12
      await f.top5(C, 6, 2, 7, 8, 1, 3, 4) // 10
      await f.top5(D, 1, 2, 3, 4) // incompleto
      await f.mangia(A, 2) // l'altro gioco non conta
      const righe = await db.admin<{ persona: string }>('select * from private.classifica_top5($1)', [f.id])
      expect(righe).toHaveLength(3)
      expect(righe).toEqual(
        expect.arrayContaining([
          { persona: a, punti: 12, posto: 1 },
          { persona: b, punti: 12, posto: 1 },
          { persona: c, punti: 10, posto: 3 },
        ]),
      )
    })
  })

  it('piatti: 4 punti per risposta giusta, o quelli scelti dalla regia; solo chi ha risposto a tutti', async () => {
    await db.prova(async () => {
      const f = await festa(5)
      const a = await entra(A, f.id, 'Anna')
      await entra(B, f.id, 'Bruno')
      await f.mangia(A, 3)
      await rispondi(B, f.piatti[0], 'Cannella')
      expect(await punti('punti_piatti', f.id)).toEqual([{ persona: a, punti: 12 }])
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 5)
      expect(await punti('punti_piatti', f.id)).toEqual([{ persona: a, punti: 15 }])
    })
  })

  it('classifica: parità 1, 1, 3; gioco non fatto 0, escluso null; chi non gioca non compare', async () => {
    await db.prova(async () => {
      const f = await festa()
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      const c = await entra(C, f.id, 'Carla')
      await entra(D, f.id, 'Dario')
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 6)
      await f.top5(A, 1, 6, 7, 8, 2, 3, 4) // 12, voto completo ma non chiuso
      await f.mangia(B, 2) // 12
      await f.top5(B, 1, 2, 3, 4) // incompleto: resta con i punti del gioco 2
      await f.mangia(C, 1) // 6
      const classifica = () =>
        db.admin(
          `select persona, punti_top5::int, punti_gioco2::int, totale::int, posto::int
             from private.classifica($1) order by posto, punti_top5 desc`,
          [f.id],
        )
      expect(await classifica()).toEqual([
        { persona: a, punti_top5: 12, punti_gioco2: 0, totale: 12, posto: 1 },
        { persona: b, punti_top5: 0, punti_gioco2: 12, totale: 12, posto: 1 },
        { persona: c, punti_top5: 0, punti_gioco2: 6, totale: 6, posto: 3 },
      ])
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      expect(await classifica()).toEqual([
        { persona: b, punti_top5: null, punti_gioco2: 12, totale: 12, posto: 1 },
        { persona: c, punti_top5: null, punti_gioco2: 6, totale: 6, posto: 2 },
      ])
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      expect(await classifica()).toEqual([])
    })
  })
})

describe('gioco 1', () => {
  it('avvio, scelta, punti e classifica che cresce; alla fine in_rivelazione torna null', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      expect(await vista(f.id)).toEqual({
        versione: 0,
        fase: 'fermo',
        azioni: ['avvia_top5', 'avvia_piatti'],
        top5Finito: false,
        piattiFinito: false,
      })
      let v = await fai(f.id, 'avvia_top5')
      expect(v).toMatchObject({ versione: 1, fase: 'top5', azioni: ['scegli', 'indietro', 'ricomincia'] })
      expect(v.top5).toEqual({ corrente: null, classifica: [], restanti: [expect.anything(), expect.anything()] })
      expect(nomi(v.top5!.restanti)).toEqual(['Anna', 'Bruno'])
      expect(v.top5!.restanti[0]).toEqual({ id: f.a, nome: 'Anna', foto: null, presente: true })
      expect(await edizione(f.id)).toEqual({
        in_rivelazione: 'top5',
        piatti_svelati: false,
        top5_aperta: false,
        piatti_aperta: true,
      })

      v = await fai(f.id, 'scegli', f.b)
      expect(v.azioni).toEqual(['mostra', 'indietro', 'ricomincia'])
      const pronostici = [1, 6, 7, 8, 2, 3, 4].map((n, i) => ({ posto: i + 1, paese: `Paese ${n}`, punti: null }))
      expect(v.top5!.corrente).toEqual({
        id: f.b,
        nome: 'Bruno',
        foto: null,
        presente: true,
        pronostici,
        totale: null,
      })
      expect(v.top5!.classifica).toEqual([])
      expect(nomi(v.top5!.restanti)).toEqual(['Anna'])

      v = await fai(f.id, 'mostra')
      expect(v.azioni).toEqual(['scegli', 'indietro', 'ricomincia'])
      expect(v.top5!.corrente!.pronostici.map((p) => p.punti)).toEqual([12, 0, 0, 0, 0, 0, 0])
      expect(v.top5!.corrente!.totale).toBe(12)
      expect(punteggi(v.top5!.classifica)).toEqual([[1, 'Bruno', 12]])

      v = await fai(f.id, 'scegli', f.a)
      expect(punteggi(v.top5!.classifica)).toEqual([[1, 'Bruno', 12]])
      expect(v.top5Finito).toBe(false)
      v = await fai(f.id, 'mostra')
      expect(punteggi(v.top5!.classifica)).toEqual([[1, 'Anna', 52], [2, 'Bruno', 12]])
      // La TV resta sull'ultima schermata, ma per i telefoni la rivelazione è finita.
      expect(v).toMatchObject({ fase: 'top5', top5Finito: true, azioni: ['avvia_piatti', 'indietro'] })
      expect((await edizione(f.id)).in_rivelazione).toBeNull()
    })
  })

  it('si avvia solo con il risultato e almeno un voto valido', async () => {
    await db.prova(async () => {
      const f = await festa(2, false)
      await entra(A, f.id, 'Anna')
      expect((await vista(f.id)).azioni).toEqual([])
      await f.top5(A, 1, 2, 3, 4, 5, 6, 7)
      expect((await vista(f.id)).azioni).toEqual([])
      await expect(chiama(REGIA, 'show_azione', f.id, 0, 'avvia_top5')).rejects.toThrow('azione_non_permessa')
      await chiama(REGIA, 'imposta_risultato', f.id, f.c.slice(0, 7))
      expect((await vista(f.id)).azioni).toEqual(['avvia_top5'])
      await chiama(A, 'vota_top5', f.id, 5, null)
      expect((await vista(f.id)).azioni).toEqual([])
    })
  })

  it('scegli vuole un concorrente ancora da svelare', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', f.a)
      await expect(chiama(REGIA, 'show_azione', f.id, 2, 'scegli', f.b)).rejects.toThrow('azione_non_permessa')
      await fai(f.id, 'mostra')
      for (const persona of [f.a, f.carla, uid(99), null]) {
        await expect(chiama(REGIA, 'show_azione', f.id, 3, 'scegli', persona)).rejects.toThrow('dati_non_validi')
      }
      expect((await vista(f.id)).versione).toBe(3)
    })
  })
})

describe('gioco 2', () => {
  it('un piatto alla volta: possibilità, poi ingrediente e chi ha indovinato', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      let v = await fai(f.id, 'avvia_piatti')
      expect(v).toMatchObject({ fase: 'piatti', azioni: ['piatto', 'indietro', 'ricomincia'] })
      const vuoto = { misterioso: null, indovinato: [], classifica: [] }
      expect(v.piatti).toEqual({ numero: 0, totale: 2, nome: '', opzioni: [], ...vuoto })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_aperta: false, top5_aperta: true })

      v = await fai(f.id, 'piatto')
      const mostrate = (await opzioni(A, f.piatti[0])).map((o) => o.testo)
      expect(v.azioni).toEqual(['svela', 'indietro', 'ricomincia'])
      expect(v.piatti).toEqual({ numero: 1, totale: 2, nome: 'Piatto 1', opzioni: mostrate, ...vuoto })

      v = await fai(f.id, 'svela')
      expect(v.piatti!.misterioso).toBe('Cannella')
      expect(nomi(v.piatti!.indovinato)).toEqual(['Anna', 'Bruno'])
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 4], [1, 'Bruno', 4], [3, 'Carla', 0]])
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })
      expect(await leggi(A, 'select * from piatti_segreti')).toEqual([])

      v = await fai(f.id, 'piatto')
      expect(v.piatti).toMatchObject({ numero: 2, nome: 'Piatto 2', misterioso: null, indovinato: [] })
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 4], [1, 'Bruno', 4], [3, 'Carla', 0]])

      v = await fai(f.id, 'svela')
      expect(nomi(v.piatti!.indovinato)).toEqual(['Bruno'])
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Bruno', 8], [2, 'Anna', 4], [3, 'Carla', 0]])
      expect(v).toMatchObject({ fase: 'piatti', piattiFinito: true, azioni: ['avvia_top5', 'indietro'] })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })
      expect(await leggi(A, 'select * from piatti_segreti')).toHaveLength(2)

      // Annullato l'ultimo «svela», agli ospiti le risposte spariscono di nuovo.
      await fai(f.id, 'indietro')
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })
      expect(await leggi(A, 'select * from piatti_segreti')).toEqual([])
      await fai(f.id, 'ricomincia')
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })
    })
  })

  it('si avvia solo con almeno un voto valido', async () => {
    await db.prova(async () => {
      const f = await festa()
      await entra(A, f.id, 'Anna')
      await rispondi(A, f.piatti[0], 'Cannella')
      expect((await vista(f.id)).azioni).toEqual([])
      await rispondi(A, f.piatti[1], 'Menta')
      expect((await vista(f.id)).azioni).toEqual(['avvia_piatti'])
    })
  })

  it('a show avviato si correggono i testi; spostare un piatto non svela gli altri', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_piatti')
      await fai(f.id, 'piatto')
      await fai(f.id, 'svela')
      const corretto = piatto(9, { id: f.piatti[0], nome: 'Torta', allergeni: 'latte' })
      await chiama(REGIA, 'salva_piatto', f.id, corretto)
      const v = await vista(f.id)
      expect(v.piatti).toMatchObject({ numero: 1, nome: 'Torta', misterioso: 'Cannella' })
      expect(nomi(v.piatti!.indovinato)).toEqual(['Anna', 'Bruno'])
      expect((await fai(f.id, 'piatto')).piatti).toMatchObject({ numero: 2, nome: 'Piatto 2', misterioso: null })
      expect((await fai(f.id, 'svela')).piattiFinito).toBe(true)
    })
  })

  it('con il gioco avviato i piatti restano bloccati anche senza più votanti', async () => {
    await db.prova(async () => {
      const f = await festa()
      const a = await entra(A, f.id, 'Anna')
      await f.mangia(A, 2)
      await fai(f.id, 'avvia_piatti')
      await fai(f.id, 'piatto')
      await chiama(REGIA, 'rimuovi_partecipante', f.id, a)
      await expect(chiama(REGIA, 'elimina_piatto', f.piatti[0])).rejects.toThrow('piatti_gia_votati')
      await expect(chiama(REGIA, 'salva_piatto', f.id, piatto(3))).rejects.toThrow('piatti_gia_votati')
      const v = await fai(f.id, 'svela')
      expect(v.piatti).toMatchObject({ misterioso: 'Cannella', indovinato: [], classifica: [] })
      await fai(f.id, 'indietro')
      await fai(f.id, 'indietro')
      await fai(f.id, 'indietro')
      await chiama(REGIA, 'elimina_piatto', f.piatti[0])
    })
  })
})

describe('finale', () => {
  it('dall’ultimo posto al primo, i pari merito insieme', async () => {
    await db.prova(async () => {
      const f = await festa()
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 6)
      for (const [tel, nome] of [[A, 'Anna'], [B, 'Bruno'], [C, 'Carla'], [D, 'Dario']]) await entra(tel, f.id, nome)
      await entra(E, f.id, 'Elena') // non gioca
      await f.top5(A, 1, 6, 7, 8, 2, 3, 4) // 12
      await f.mangia(B, 2) // 12
      await f.mangia(C, 1) // 6
      await f.mangia(D, 1) // 6
      expect((await tuttaTop5(f.id)).azioni).not.toContain('avvia_finale')
      expect((await tuttiPiatti(f.id)).azioni).toEqual(['avvia_finale', 'indietro'])

      let v = await fai(f.id, 'avvia_finale')
      expect(v).toMatchObject({ fase: 'finale', azioni: ['prossimo', 'indietro'] })
      expect(v.finale).toEqual({ svelati: [], mancanti: 4, vincitori: [] })
      expect((await edizione(f.id)).in_rivelazione).toBe('finale')

      v = await fai(f.id, 'prossimo')
      expect(punteggi(v.finale!.svelati)).toEqual([[3, 'Carla', 6], [3, 'Dario', 6]])
      expect(v.finale).toMatchObject({ mancanti: 2, vincitori: [] })
      expect(JSON.stringify(v)).not.toMatch(/Anna|Bruno/)

      v = await fai(f.id, 'prossimo')
      expect(punteggi(v.finale!.svelati)).toEqual([
        [1, 'Anna', 12],
        [1, 'Bruno', 12],
        [3, 'Carla', 6],
        [3, 'Dario', 6],
      ])
      expect(v.finale!.svelati[0]).toMatchObject({ puntiTop5: 12, puntiGioco2: 0 })
      expect(v.finale!.mancanti).toBe(0)
      expect(nomi(v.finale!.vincitori)).toEqual(['Anna', 'Bruno'])
      expect(v.azioni).toEqual(['indietro'])
      expect((await edizione(f.id)).in_rivelazione).toBe('finale')

      await fai(f.id, 'indietro')
      await fai(f.id, 'indietro')
      v = await fai(f.id, 'indietro')
      expect(v).toMatchObject({ fase: 'piatti', azioni: ['avvia_finale', 'indietro'] })
      expect((await edizione(f.id)).in_rivelazione).toBeNull()
    })
  })

  it('con i piatti esclusi non c’è finale: lo show termina con la top 5', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      const { versione, azioni } = await vista(f.id)
      expect(azioni).toEqual(['indietro'])
      await expect(chiama(REGIA, 'show_azione', f.id, versione, 'avvia_finale')).rejects.toThrow('azione_non_permessa')
      // Nemmeno se erano già stati svelati.
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', false)
      await tuttiPiatti(f.id)
      expect((await vista(f.id)).azioni).toContain('avvia_finale')
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      expect((await vista(f.id)).azioni).toEqual(['indietro'])
    })
  })

  it('con la top 5 esclusa bastano i piatti', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      await tuttiPiatti(f.id)
      for (const a of ['avvia_finale', 'prossimo', 'prossimo']) await fai(f.id, a)
      const v = await fai(f.id, 'prossimo')
      expect(v.finale!.svelati.map((r) => [r.nome, r.puntiTop5, r.puntiGioco2])).toEqual([
        ['Bruno', null, 8],
        ['Anna', null, 4],
        ['Carla', null, 0],
      ])
    })
  })

  it('con entrambi i giochi esclusi non c’è finale', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      expect((await vista(f.id)).azioni).toEqual([])
    })
  })

  it('dal finale in poi non si esclude un gioco né si rimuove un ospite: show_iniziato', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await tuttiPiatti(f.id)
      await fai(f.id, 'avvia_finale')
      const prima = await fai(f.id, 'prossimo')
      for (const escluso of [true, false]) {
        await expect(chiama(REGIA, 'escludi_gioco', f.id, 'top5', escluso)).rejects.toThrow('show_iniziato')
      }
      await expect(chiama(REGIA, 'rimuovi_partecipante', f.id, f.a)).rejects.toThrow('show_iniziato')
      await expect(chiama(REGIA, 'elimina_persona', f.a)).rejects.toThrow('show_iniziato')
      expect(await vista(f.id)).toEqual(prima)
      await fai(f.id, 'indietro')
      await fai(f.id, 'indietro')
      await chiama(REGIA, 'rimuovi_partecipante', f.id, f.a)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
    })
  })
})

describe('indietro, ricomincia e versione', () => {
  it('due azioni con la stessa versione: un solo passo; una versione vecchia rende la vista attuale', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const prima = await chiama<VistaShow>(REGIA, 'show_azione', f.id, 0, 'avvia_top5')
      expect(await chiama(REGIA, 'show_azione', f.id, 0, 'avvia_top5')).toEqual(prima)
      expect(await chiama(REGIA, 'show_azione', f.id, null, 'indietro')).toEqual(prima)
      expect(await chiama(REGIA, 'show_azione', f.id, 9, 'indietro')).toEqual(prima)
      const [show] = await leggi<{ versione: number; passi: unknown[] }>(REGIA, 'select * from show')
      expect(show.versione).toBe(1)
      expect(show.passi).toHaveLength(1)
    })
  })

  it('indietro ripercorre lo show passo per passo, senza riaprire le votazioni', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const viste = [senzaVersione(await vista(f.id))]
      const passi: [string, string?][] = [
        ['avvia_piatti'], ['piatto'], ['svela'], ['piatto'], ['svela'],
        ['avvia_top5'], ['scegli', f.a], ['mostra'], ['scegli', f.b], ['mostra'],
        ['avvia_finale'], ['prossimo'], ['prossimo'], ['prossimo'],
      ]
      for (const [azione, persona] of passi) viste.push(senzaVersione(await fai(f.id, azione, persona)))
      viste.pop()
      while (viste.length) expect(senzaVersione(await fai(f.id, 'indietro'))).toEqual(viste.pop())
      expect(await edizione(f.id)).toEqual({
        in_rivelazione: null,
        piatti_svelati: false,
        top5_aperta: false,
        piatti_aperta: false,
      })
      await expect(chiama(REGIA, 'show_azione', f.id, 28, 'indietro')).rejects.toThrow('azione_non_permessa')
      // Annullati gli avvii, la regia può riaprire a mano.
      await chiama(REGIA, 'imposta_votazione', f.id, 'top5', true)
      await chiama(REGIA, 'imposta_votazione', f.id, 'piatti', true)
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 5)
    })
  })

  it('ricomincia torna all’avvio di quel gioco, con i voti intatti e l’altro gioco com’era', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttiPiatti(f.id)
      const avviata = senzaVersione(await fai(f.id, 'avvia_top5'))
      await fai(f.id, 'scegli', f.a)
      await fai(f.id, 'mostra')
      expect(senzaVersione(await fai(f.id, 'ricomincia'))).toEqual(avviata)
      expect((await edizione(f.id)).top5_aperta).toBe(false)
      expect((await vista(f.id)).piattiFinito).toBe(true)
      await fai(f.id, 'scegli', f.a)
      expect(punteggi((await fai(f.id, 'mostra')).top5!.classifica)).toEqual([[1, 'Anna', 52]])
    })
  })

  it('azioni sconosciute: dati_non_validi; fuori posto: azione_non_permessa', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      for (const a of ['balla', '', null]) {
        await expect(chiama(REGIA, 'show_azione', f.id, 0, a)).rejects.toThrow('dati_non_validi')
      }
      for (const a of ['mostra', 'scegli', 'piatto', 'svela', 'avvia_finale', 'prossimo', 'indietro', 'ricomincia']) {
        await expect(chiama(REGIA, 'show_azione', f.id, 0, a), a).rejects.toThrow('azione_non_permessa')
      }
      await fai(f.id, 'avvia_top5')
      // Un gioco non parte con l'altro a metà.
      await expect(chiama(REGIA, 'show_azione', f.id, 1, 'avvia_piatti')).rejects.toThrow('azione_non_permessa')
      await expect(chiama(REGIA, 'show_azione', f.id, 1, 'avvia_top5')).rejects.toThrow('azione_non_permessa')
    })
  })
})

describe('che cosa si può cambiare durante lo show', () => {
  it('l’altro gioco resta votabile; quello avviato no, nemmeno quando è finito', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      const riapri = async (gioco: string) => chiama(REGIA, 'imposta_votazione', f.id, gioco, true)
      const voti = async () => {
        await rispondi(A, f.piatti[0], 'Cannella')
        await expect(chiama(A, 'vota_top5', f.id, 1, f.c[7])).rejects.toThrow('votazione_chiusa')
        await expect(riapri('top5')).rejects.toThrow('show_iniziato')
        await expect(chiama(REGIA, 'imposta_risultato', f.id, f.c.slice(1, 8))).rejects.toThrow('show_iniziato')
        await chiama(REGIA, 'imposta_votazione', f.id, 'top5', false)
        await chiama(REGIA, 'imposta_votazione', f.id, 'piatti', false)
        await riapri('piatti')
        await chiama(REGIA, 'imposta_punti_piatto', f.id, 4)
      }
      await voti()
      for (const p of [f.a, f.b]) {
        await fai(f.id, 'scegli', p)
        await fai(f.id, 'mostra')
      }
      await voti()
      await fai(f.id, 'avvia_piatti')
      await expect(riapri('piatti')).rejects.toThrow('show_iniziato')
      await expect(chiama(REGIA, 'imposta_punti_piatto', f.id, 9)).rejects.toThrow('show_iniziato')
      // Escludere e riammettere non è una scorciatoia.
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      await expect(chiama(REGIA, 'imposta_risultato', f.id, f.c.slice(1, 8))).rejects.toThrow('show_iniziato')
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', false)
      await expect(riapri('top5')).rejects.toThrow('show_iniziato')
    })
  })

  it('a edizione conclusa: risultato correggibile, show fermo dov’è', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await tuttiPiatti(f.id)
      for (const a of ['avvia_finale', 'prossimo', 'prossimo']) await fai(f.id, a)
      await concludi(f.id)
      const { versione, azioni } = await vista(f.id)
      expect(azioni).toEqual([])
      await expect(chiama(REGIA, 'show_azione', f.id, versione, 'indietro')).rejects.toThrow('edizione_conclusa')
      // La correzione può creare posti nuovi: la vista è comunque tutta svelata.
      await chiama(REGIA, 'imposta_risultato', f.id, [f.c[5], f.c[0], f.c[6], f.c[7], f.c[1], f.c[2], f.c[3]])
      const v = await vista(f.id)
      expect(v.finale!.mancanti).toBe(0)
      expect(v.finale!.svelati).toHaveLength(3)
      expect(nomi(v.finale!.vincitori)).toEqual(['Bruno'])
    })
  })

  it('escludere il gioco a metà ferma lo show; l’altro va avanti; riammesso, riprende da lì', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttiPiatti(f.id)
      await fai(f.id, 'avvia_top5')
      const aMeta = await fai(f.id, 'scegli', f.a)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      let v = await vista(f.id)
      expect(v).toEqual({
        versione: aMeta.versione + 1,
        fase: 'fermo',
        azioni: ['avvia_finale', 'indietro'],
        top5Finito: false,
        piattiFinito: true,
      })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })

      // Un tocco arrivato con la vista di prima non fa nulla.
      expect(await chiama(REGIA, 'show_azione', f.id, aMeta.versione, 'indietro')).toEqual(v)

      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', false)
      expect(senzaVersione(await vista(f.id))).toEqual(senzaVersione(aMeta))
      expect((await edizione(f.id)).in_rivelazione).toBe('top5')

      // Da escluso, «indietro» salta i suoi passi: due giochi non sono mai a metà insieme.
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      v = await fai(f.id, 'indietro')
      expect(v).toMatchObject({ fase: 'piatti', piattiFinito: false, azioni: ['svela', 'indietro', 'ricomincia'] })
      await expect(chiama(REGIA, 'escludi_gioco', f.id, 'top5', false)).rejects.toThrow('show_iniziato')
      await fai(f.id, 'svela')
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', false)
      v = await vista(f.id)
      expect(senzaVersione(v)).toEqual(senzaVersione(aMeta))
      expect(senzaVersione(await fai(f.id, 'indietro')).top5!.corrente).toBeNull()
    })
  })

  it('escludere o riammettere un gioco che lo è già non cambia nulla', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const uguale = async (gioco: string, escluso: boolean) => {
        const prima = [await vista(f.id), await edizione(f.id)]
        await chiama(REGIA, 'escludi_gioco', f.id, gioco, escluso)
        expect([await vista(f.id), await edizione(f.id)]).toEqual(prima)
      }
      // La votazione aperta resta aperta, anche prima che lo show cominci.
      await uguale('top5', false)
      expect((await edizione(f.id)).top5_aperta).toBe(true)
      await fai(f.id, 'avvia_top5')
      await uguale('top5', false)
      await uguale('piatti', false)
      expect((await edizione(f.id)).piatti_aperta).toBe(true)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      await uguale('top5', true)
    })
  })

  it('i piatti finiti e poi esclusi restano svelati; riammessi, si rivede la stessa vista', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const finiti = await tuttiPiatti(f.id)
      const escludi = (escluso: boolean) => chiama(REGIA, 'escludi_gioco', f.id, 'piatti', escluso)
      await escludi(true)
      expect(await vista(f.id)).toEqual({
        versione: finiti.versione + 1,
        fase: 'fermo',
        azioni: ['avvia_top5'],
        top5Finito: false,
        piattiFinito: true,
      })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })
      expect(await leggi(A, 'select * from piatti_segreti')).toHaveLength(2)
      await escludi(false)
      expect(senzaVersione(await vista(f.id))).toEqual(senzaVersione(finiti))

      // Riammesso con l'altro gioco a metà: è già finito, quindi la scena non cambia.
      await escludi(true)
      const aMeta = await fai(f.id, 'avvia_top5')
      await escludi(false)
      expect(senzaVersione(await vista(f.id))).toEqual(senzaVersione(aMeta))
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'top5', piatti_svelati: true })
    })
  })

  it('i giochi e il finale si avviano solo a serata in corso; ciò che è avviato prosegue', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const stato = (s: string) => chiama(REGIA, 'imposta_stato', f.id, s)
      const negata = async (azione: string) => {
        const { versione, azioni } = await vista(f.id)
        expect(azioni).not.toContain(azione)
        await expect(chiama(REGIA, 'show_azione', f.id, versione, azione)).rejects.toThrow('azione_non_permessa')
      }
      await stato('preparazione')
      expect((await vista(f.id)).azioni).toEqual([])
      await negata('avvia_top5')
      await negata('avvia_piatti')
      await stato('in_corso')
      await fai(f.id, 'avvia_top5')
      await stato('preparazione')
      for (const p of [f.a, f.b]) {
        await fai(f.id, 'scegli', p)
        await fai(f.id, 'mostra')
      }
      await negata('avvia_piatti')
      await stato('in_corso')
      await tuttiPiatti(f.id)
      await stato('preparazione')
      await negata('avvia_finale')
      await stato('in_corso')
      await fai(f.id, 'avvia_finale')
    })
  })

  it('escluso un gioco a metà, si può avviare l’altro', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', f.a)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      expect(await vista(f.id)).toMatchObject({ fase: 'fermo', azioni: ['avvia_piatti'] })
      const v = await tuttiPiatti(f.id)
      expect(v.azioni).toEqual(['avvia_finale', 'indietro'])
      await fai(f.id, 'avvia_finale')
    })
  })

  it('rimosso chi è in scena: si sceglie un altro; se era l’ultimo, il gioco è finito', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      const inScena = await fai(f.id, 'scegli', f.b)
      await chiama(REGIA, 'rimuovi_partecipante', f.id, f.b)
      let v = await vista(f.id)
      expect(v.versione).toBe(inScena.versione + 1)
      expect(v.azioni).toEqual(['scegli', 'indietro', 'ricomincia'])
      expect(v.top5).toMatchObject({ corrente: null, classifica: [] })
      expect(nomi(v.top5!.restanti)).toEqual(['Anna'])

      // Chi rientra, o arriva tardi, non ha un voto valido: lo show non cambia.
      await entra(B, f.id, 'Bruno')
      await entra(D, f.id, 'Dario')
      expect(await vista(f.id)).toEqual(v)

      await chiama(REGIA, 'rimuovi_partecipante', f.id, f.a)
      v = await vista(f.id)
      expect(v).toMatchObject({ fase: 'top5', top5Finito: true })
      expect(v.top5).toEqual({ corrente: null, classifica: [], restanti: [] })
      expect((await edizione(f.id)).in_rivelazione).toBeNull()
    })
  })

  it('i passi di chi è stato rimosso non tornano in vita se rigioca', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', f.b)
      await fai(f.id, 'mostra')
      await chiama(REGIA, 'rimuovi_partecipante', f.id, f.b)
      await fai(f.id, 'indietro')
      await chiama(REGIA, 'imposta_votazione', f.id, 'top5', true)
      await entra(B, f.id, 'Bruno')
      await f.top5(B, 1, 2, 3, 4, 5, 6, 7)
      const v = await fai(f.id, 'avvia_top5')
      expect(v.top5!.classifica).toEqual([])
      expect(nomi(v.top5!.restanti)).toEqual(['Anna', 'Bruno'])
    })
  })
})

describe('presenti e da casa', () => {
  it('edizione nuova: solo la top 5; chi è da casa vota, chiude e può arrivare primo', async () => {
    await db.prova(async () => {
      const f = await festaEurovision()
      await expect(chiama(REGIA, 'imposta_votazione', f.id, 'piatti', true)).rejects.toThrow('gioco_escluso')
      await chiama(B, 'chiudi_voto', f.id, 'top5')
      const v = await tuttaTop5(f.id)
      expect(v).toMatchObject({ fase: 'top5', top5Finito: true, piattiFinito: false, azioni: ['indietro'] })
      expect(v.top5!.classifica).toEqual([
        { id: f.b, nome: 'Bruno', foto: null, presente: false, posto: 1, punti: 52 },
        { id: f.a, nome: 'Anna', foto: null, presente: true, posto: 2, punti: 12 },
      ])
      expect((await edizione(f.id)).in_rivelazione).toBeNull()
      await expect(chiama(REGIA, 'show_azione', f.id, v.versione, 'avvia_finale')).rejects.toThrow(
        'azione_non_permessa',
      )
    })
  })

  it('il QR della festa rende presente chi era da casa, con i voti intatti, fino all’avvio del finale', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const presente = async (tel: string) => (await leggi(tel, 'select presente from partecipazioni'))[0].presente
      const voti = () => leggi(D, 'select posto, canzone from voti_top5 order by posto')
      await entra(D, f.id, 'Dario', 'casa')
      await entra(E, f.id, 'Elena', 'casa')
      await f.top5(D, 1, 2, 3, 4, 5, 6, 7)
      const prima = await voti()

      // Anche a giochi avviati e finiti: conta solo il finale.
      await tuttaTop5(f.id)
      await tuttiPiatti(f.id)
      await entra(D, f.id, 'Dario')
      expect(await presente(D)).toBe(true)
      expect(await voti()).toEqual(prima)
      expect(prima).toHaveLength(7)

      await fai(f.id, 'avvia_finale')
      await entra(E, f.id, 'Elena')
      expect(await presente(E)).toBe(false)
      await fai(f.id, 'indietro')
      await entra(E, f.id, 'Elena')
      expect(await presente(E)).toBe(true)
    })
  })
})

describe('salvataggio con il gioco dell’anno', () => {
  const risultati = (id: string) =>
    db.admin(
      `select p.nome, r.presente, r.punti_top5, r.punti_gioco2, r.nome_gioco2, r.posto_top5, r.totale, r.posto
         from risultati r join persone p on p.id = r.persona where r.edizione = $1 order by p.nome`,
      [id],
    )
  const gioco2 = { nome_gioco2: 'Ingrediente misterioso' }
  const salva = (id: string) => chiama(REGIA, 'salva_edizione', id)

  it('solo a finale terminato; podio della serata fra i soli presenti, podio Eurovision fra tutti', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await entra(D, f.id, 'Dario', 'casa')
      await f.top5(D, 1, 2, 3, 4, 5, 6, 7)
      await entra(E, f.id, 'Elena') // non gioca
      await tuttaTop5(f.id)
      await expect(salva(f.id)).rejects.toThrow('show_non_finito')
      await tuttiPiatti(f.id)
      await expect(salva(f.id)).rejects.toThrow('show_non_finito')
      let v = await fai(f.id, 'avvia_finale')
      while (v.azioni.includes('prossimo')) {
        await expect(salva(f.id)).rejects.toThrow('show_non_finito')
        v = await fai(f.id, 'prossimo')
      }
      await salva(f.id)
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })
      expect(await risultati(f.id)).toEqual([
        { nome: 'Anna', presente: true, punti_top5: 52, punti_gioco2: 4, posto_top5: 1, totale: 56, posto: 1, ...gioco2 },
        { nome: 'Bruno', presente: true, punti_top5: 12, punti_gioco2: 8, posto_top5: 3, totale: 20, posto: 2, ...gioco2 },
        { nome: 'Carla', presente: true, punti_top5: 0, punti_gioco2: 0, posto_top5: null, totale: 0, posto: 3, ...gioco2 },
        { nome: 'Dario', presente: false, punti_top5: 52, punti_gioco2: null, posto_top5: 1, totale: null, posto: null, ...gioco2 },
        { nome: 'Elena', presente: true, punti_top5: null, punti_gioco2: null, posto_top5: null, totale: null, posto: null, ...gioco2 },
      ])

      // La correzione rifà i due podi; i punti del gioco dell'anno restano quelli fotografati.
      await db.admin('update edizioni set punti_piatto = 50 where id = $1', [f.id])
      await chiama(REGIA, 'imposta_risultato', f.id, [f.c[0], f.c[5], f.c[6], f.c[7], f.c[1], f.c[2], f.c[3]])
      expect(await risultati(f.id)).toMatchObject([
        { nome: 'Anna', punti_top5: 12, punti_gioco2: 4, posto_top5: 2, totale: 16, posto: 2 },
        { nome: 'Bruno', punti_top5: 52, punti_gioco2: 8, posto_top5: 1, totale: 60, posto: 1 },
        { nome: 'Carla', punti_top5: 0, posto_top5: null, totale: 0, posto: 3 },
        { nome: 'Dario', punti_top5: 12, posto_top5: 2, totale: null, posto: null },
        { nome: 'Elena', punti_top5: null, posto_top5: null, totale: null, posto: null },
      ])
    })
  })

  it('il gioco dell’anno escluso dopo averlo svelato: basta la top 5 e non se ne salva nulla', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttiPiatti(f.id)
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      await expect(salva(f.id)).rejects.toThrow('show_non_finito')
      await tuttaTop5(f.id)
      await salva(f.id)
      const vuoti = { punti_gioco2: null, nome_gioco2: null, totale: null, posto: null }
      expect(await risultati(f.id)).toMatchObject([
        { nome: 'Anna', punti_top5: 52, posto_top5: 1, ...vuoti },
        { nome: 'Bruno', punti_top5: 12, posto_top5: 2, ...vuoti },
        { nome: 'Carla', punti_top5: null, posto_top5: null, ...vuoti },
      ])
    })
  })

  it('con la top 5 esclusa si salva il podio della serata, senza punteggio personale', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      await tuttiPiatti(f.id)
      let v = await fai(f.id, 'avvia_finale')
      while (v.azioni.includes('prossimo')) v = await fai(f.id, 'prossimo')
      await salva(f.id)
      const attesi = [
        { nome: 'Anna', punti_top5: null, posto_top5: null, punti_gioco2: 4, totale: 4, posto: 2 },
        { nome: 'Bruno', punti_top5: null, posto_top5: null, punti_gioco2: 8, totale: 8, posto: 1 },
        { nome: 'Carla', punti_top5: null, posto_top5: null, punti_gioco2: 0, totale: 0, posto: 3 },
      ]
      expect(await risultati(f.id)).toMatchObject(attesi)
      await chiama(REGIA, 'imposta_risultato', f.id, f.c.slice(1, 8))
      expect(await risultati(f.id)).toMatchObject(attesi)
      expect(await chiama(REGIA, 'classifica_generale')).toEqual([])
    })
  })

  it('con entrambi i giochi esclusi non c’è nulla da salvare: show_non_finito', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      await expect(salva(f.id)).rejects.toThrow('show_non_finito')
    })
  })

  it('la copia comprende i voti del gioco dell’anno', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await concludi(f.id)
      const copia = await chiama<{ voti_piatti: unknown[] }>(REGIA, 'copia_serata', f.id)
      expect(copia.voti_piatti).toHaveLength(6)
      expect(copia.voti_piatti.slice(0, 2)).toEqual([
        { persona: f.a, piatto: 'Piatto 1', risposta: 'Cannella', giusta: true },
        { persona: f.a, piatto: 'Piatto 2', risposta: 'Menta', giusta: false },
      ])
    })
  })
})

describe('accessi', () => {
  it('chi partecipa segue lo show in ogni fase e vede solo ciò che è già svelato', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await entra(E, f.id, 'Elena', 'casa')
      const segreti = Object.values(await codici(f.id))
      /** Confronta la vista dell'ospite con quella della regia; `ignoti` non devono comparirvi. */
      const segui = async (ignoti: RegExp | null) => {
        const v = await chiama<VistaShow>(E, 'show_vista', f.id)
        expect(v).toEqual(daOspite(await vista(f.id)))
        const testo = JSON.stringify(v)
        for (const s of segreti) expect(testo).not.toContain(s)
        if (ignoti) expect(testo).not.toMatch(ignoti)
        return v
      }
      const passo = async (azione: string, persona: string | undefined, ignoti: RegExp | null) => {
        await fai(f.id, azione, persona)
        return segui(ignoti)
      }

      await segui(/Anna|Bruno|Carla/)
      // Chi ha votato lo dice la regia, uno alla volta: né nomi né quanti restano.
      let v = await passo('avvia_top5', undefined, /Anna|Bruno|Carla/)
      expect(v.top5).toEqual({ corrente: null, classifica: [], restanti: [] })
      v = await passo('scegli', f.b, /Anna|Carla/)
      expect(v.top5!.corrente!.pronostici.map((p) => p.punti)).toEqual([null, null, null, null, null, null, null])
      expect(v.top5!.corrente!.totale).toBeNull()
      v = await passo('mostra', undefined, /Anna|Carla/)
      // Il posto è fra i soli svelati: non dice che qualcuno sta sopra.
      expect(punteggi(v.top5!.classifica)).toEqual([[1, 'Bruno', 12]])
      await passo('scegli', f.a, /Carla/)
      await passo('mostra', undefined, /Carla/)

      await passo('avvia_piatti', undefined, /Anna|Bruno|Carla|Piatto|Cannella/)
      v = await passo('piatto', undefined, /Anna|Bruno|Carla|Piatto 2/)
      expect(v.piatti).toMatchObject({ misterioso: null, indovinato: [], classifica: [] })
      v = await passo('svela', undefined, /Piatto 2/)
      const dopoUno = v.piatti!.classifica
      v = await passo('piatto', undefined, null)
      expect(v.piatti).toMatchObject({ misterioso: null, indovinato: [], classifica: dopoUno })
      await passo('svela', undefined, null)

      v = await passo('avvia_finale', undefined, /Anna|Bruno|Carla/)
      expect(v.finale).toEqual({ svelati: [], mancanti: 3, vincitori: [] })
      await passo('prossimo', undefined, /Anna|Bruno/)
      v = await passo('prossimo', undefined, /Anna/)
      expect(v.finale!.vincitori).toEqual([])
      v = await passo('prossimo', undefined, null)
      expect(nomi(v.finale!.vincitori)).toEqual(['Anna'])

      // «Indietro» nasconde di nuovo, anche a chi segue da casa.
      await passo('indietro', undefined, /Anna/)
      await fai(f.id, 'prossimo')
      await concludi(f.id)
      await segui(null)
    })
  })

  it('show_vista solo per chi partecipa a quell’edizione; azioni e tabella solo per la regia', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await fai(f.id, 'avvia_top5')
      await fai(f.id, 'scegli', f.a)
      for (const chi of [A, D, ESTRANEO]) {
        expect(await leggi(chi, 'select * from show')).toEqual([])
        await expect(chiama(chi, 'show_vista', uid(99))).rejects.toThrow('non_autorizzato')
        await expect(chiama(chi, 'show_vista', null)).rejects.toThrow('non_autorizzato')
        await expect(chiama(chi, 'show_azione', f.id, 2, 'mostra')).rejects.toThrow('non_autorizzato')
        // Nemmeno con una versione vecchia, che restituirebbe la vista della regia.
        await expect(chiama(chi, 'show_azione', f.id, 0, 'mostra')).rejects.toThrow('non_autorizzato')
      }
      for (const chi of [D, ESTRANEO]) {
        await expect(chiama(chi, 'show_vista', f.id)).rejects.toThrow('non_autorizzato')
      }
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      await expect(chiama(A, 'show_vista', altra)).rejects.toThrow('non_autorizzato')
      expect(await leggi(REGIA, 'select versione from show')).toEqual([{ versione: 2 }])
      expect(await leggi(A, 'select in_rivelazione from edizioni')).toEqual([{ in_rivelazione: 'top5' }])
      expect(await leggi(D, 'select in_rivelazione from edizioni')).toEqual([])
    })
  })

  it('anon non legge show e non esegue le funzioni', async () => {
    await expect(leggi(null, 'select * from show')).rejects.toThrow('permission denied')
    await expect(chiama(null, 'show_vista', uid(99))).rejects.toThrow('permission denied')
    await expect(chiama(null, 'show_azione', uid(99), 0, 'avvia_top5')).rejects.toThrow('permission denied')
  })

  it('edizione inesistente: dati_non_validi', async () => {
    for (const id of [null, uid(99)]) {
      await expect(chiama(REGIA, 'show_vista', id)).rejects.toThrow('dati_non_validi')
      await expect(chiama(REGIA, 'show_azione', id, 0, 'avvia_top5')).rejects.toThrow('dati_non_validi')
    }
  })

  it('i passi dello show non toccano le righe che gli ospiti leggono', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const passi: [string, string?][] = [['scegli', f.a], ['mostra'], ['scegli', f.b], ['indietro']]
      await fai(f.id, 'avvia_top5')
      const righe = async () => [
        await db.admin('select id, xmin::text, xmax::text, ctid::text from persone order by id'),
        await db.admin('select persona, xmin::text, xmax::text, ctid::text from partecipazioni order by persona'),
        await db.admin('select ctid::text from edizioni'),
      ]
      const prima = await righe()
      for (const [azione, persona] of passi) await fai(f.id, azione, persona)
      expect(await righe()).toEqual(prima)
    })
  })
})
