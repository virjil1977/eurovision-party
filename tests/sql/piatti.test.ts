import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  apriFesta, conShow, ESTRANEO, nomi, piatto, punteggi, REGIA, senzaVersione, uid, type VistaShow,
} from './aiuti'

const TELEFONI = [11, 12, 13, 14, 15].map(uid)
const [A, B, C, D, E] = TELEFONI

const aperta = await apriFesta(TELEFONI)
const { db, chiama, leggi, creaConPiatti, entra, opzioni } = aperta
const {
  vista, fai, edizione, rispondi, festa, festaPiena, soloPiatti, tuttaTop5, tuttiPiatti,
} = conShow(aperta, TELEFONI)

const elenco = (id: string) =>
  db.admin<{ id: string; ordine: number }>('select id, ordine from piatti where edizione = $1 order by ordine', [id])
const caricaFoto = async (id: string, n: number) => {
  const percorso = `${id}/${uid(n)}.jpg`
  await db.admin("insert into storage.objects (bucket_id, name) values ('piatti', $1)", [percorso])
  return percorso
}
const cancella = (...piatti: string[]) => ({ foto: [], profili: [], piatti })
/** Le stesse cinque possibilità di `piatto()`, con un'altra giusta. */
const altraGiusta = { misterioso: 'Curry', sbagliate: ['Cannella', 'Zenzero', 'Menta', 'Anice'] }
const altriPossibili = { sbagliate: ['Zenzero', 'Curry', 'Menta', 'Aneto'] }

describe('rispondere', () => {
  it('chi è da casa non vota i piatti; entrato con il QR sì', async () => {
    await db.prova(async () => {
      const f = await festa()
      await entra(A, f.id, 'Anna', 'casa')
      const [o] = await opzioni(A, f.piatti[0])
      const tentativi = [
        () => chiama(A, 'vota_piatto', f.piatti[0], o.id),
        () => chiama(A, 'vota_piatto', f.piatti[0], null),
        () => chiama(A, 'chiudi_voto', f.id, 'piatti'),
      ]
      for (const t of tentativi) await expect(t()).rejects.toThrow('solo_alla_festa')
      // Il motivo resta quello anche a risposte chiuse; chi non partecipa invece non è autorizzato.
      await chiama(REGIA, 'imposta_votazione', f.id, 'piatti', false)
      for (const t of tentativi) await expect(t()).rejects.toThrow('solo_alla_festa')
      await expect(chiama(B, 'vota_piatto', f.piatti[0], o.id)).rejects.toThrow('non_autorizzato')
      await chiama(REGIA, 'imposta_votazione', f.id, 'piatti', true)
      // La top 5 si vota anche da casa.
      await f.top5(A, 1)

      await entra(A, f.id, 'Anna')
      await chiama(A, 'vota_piatto', f.piatti[0], o.id)
      expect(await leggi(A, 'select opzione from voti_piatti')).toEqual([{ opzione: o.id }])
    })
  })

  it('chi non gioca lo segna solo la regia; le risposte restano e la top 7 si vota lo stesso', async () => {
    await db.prova(async () => {
      const f = await festa()
      const anna = await entra(A, f.id, 'Anna')
      const [o] = await opzioni(A, f.piatti[0])
      await chiama(A, 'vota_piatto', f.piatti[0], o.id)
      const segna = (chi: string | null, persona: string | null, fuori: boolean | null) =>
        chiama(chi, 'imposta_fuori_piatti', f.id, persona, fuori)
      await expect(segna(A, anna, true)).rejects.toThrow('non_autorizzato')
      await expect(segna(null, anna, true)).rejects.toThrow('permission denied')
      await expect(segna(REGIA, uid(99), true)).rejects.toThrow('dati_non_validi')
      await expect(segna(REGIA, anna, null)).rejects.toThrow('dati_non_validi')

      await segna(REGIA, anna, true)
      await expect(chiama(A, 'vota_piatto', f.piatti[0], null)).rejects.toThrow('fuori_dal_gioco')
      await expect(chiama(A, 'chiudi_voto', f.id, 'piatti')).rejects.toThrow('fuori_dal_gioco')
      await f.top5(A, 1)
      await soloPiatti(f.id)
      // Rientrare con il QR non la rimette in gioco, e la sua risposta da sola non basta per partire.
      await entra(A, f.id, 'Anna')
      expect(await leggi(A, 'select fuori_piatti from partecipazioni')).toEqual([{ fuori_piatti: true }])
      expect((await vista(f.id)).azioni).not.toContain('avvia_piatti')

      await segna(REGIA, anna, false)
      expect(await leggi(A, 'select opzione from voti_piatti')).toEqual([{ opzione: o.id }])
      expect((await vista(f.id)).azioni).toContain('avvia_piatti')
    })
  })

  it('acceso il gioco si può rispondere subito; spento no; riacceso le risposte ci sono ancora', async () => {
    await db.prova(async () => {
      const id = await creaConPiatti(2027)
      await chiama(REGIA, 'imposta_stato', id, 'in_corso')
      const p = await chiama<string>(REGIA, 'salva_piatto', id, piatto(1))
      await entra(A, id, 'Anna')
      await rispondi(A, p, 'Cannella')
      const mie = () => leggi(A, 'select piatto, opzione from voti_piatti')
      const prima = await mie()
      expect(prima).toHaveLength(1)

      await chiama(REGIA, 'escludi_gioco', id, 'piatti', true)
      expect((await edizione(id)).piatti_aperta).toBe(false)
      await expect(rispondi(A, p, 'Menta')).rejects.toThrow('votazione_chiusa')
      await chiama(REGIA, 'escludi_gioco', id, 'piatti', false)
      expect(await mie()).toEqual(prima)
      await rispondi(A, p, 'Menta')

      // A gioco già partito, riaccenderlo non riapre le risposte.
      await soloPiatti(id)
      await fai(id, 'avvia_piatti')
      await chiama(REGIA, 'escludi_gioco', id, 'piatti', true)
      await chiama(REGIA, 'escludi_gioco', id, 'piatti', false)
      expect((await edizione(id)).piatti_aperta).toBe(false)
      await expect(rispondi(A, p, 'Cannella')).rejects.toThrow('votazione_chiusa')
    })
  })
})

describe('preparare i piatti', () => {
  it('cinque possibilità esatte', async () => {
    await db.prova(async () => {
      const id = await creaConPiatti(2027)
      const con = (...sbagliate: string[]) => chiama<string>(REGIA, 'salva_piatto', id, piatto(1, { sbagliate }))
      await expect(con('Zenzero', 'Curry', 'Menta')).rejects.toThrow('dati_non_validi')
      await expect(con('Zenzero', 'Curry', 'Menta', 'Anice', 'Aneto')).rejects.toThrow('dati_non_validi')
      expect(await opzioni(REGIA, await con('Zenzero', 'Curry', 'Menta', 'Anice'))).toHaveLength(5)
    })
  })

  it('il blocco vale piatto per piatto', async () => {
    await db.prova(async () => {
      const f = await festa()
      const [p1, p2] = f.piatti
      await entra(A, f.id, 'Anna')
      await rispondi(A, p1, 'Menta')
      const salva = (p: object) => chiama<string>(REGIA, 'salva_piatto', f.id, p)
      for (const cambio of [altriPossibili, altraGiusta]) {
        await expect(salva(piatto(1, { id: p1, ...cambio }))).rejects.toThrow('piatti_gia_votati')
        expect(await salva(piatto(2, { id: p2, ...cambio }))).toBe(p2)
      }
      await salva(piatto(1, { id: p1, nome: 'Torta', ingredienti: ['Latte'] }))
      expect(await leggi(A, 'select nome, ingredienti from piatti where id = $1', [p1])).toEqual([
        { nome: 'Torta', ingredienti: ['Latte'] },
      ])
      const p3 = await salva(piatto(3))
      expect((await elenco(f.id)).map((x) => x.id)).toEqual([p1, p2, p3])
      expect(await leggi(A, 'select piatto from voti_piatti')).toEqual([{ piatto: p1 }])

      // Tolta l'unica risposta, il piatto è di nuovo libero.
      await chiama(A, 'vota_piatto', p1, null)
      await salva(piatto(1, { id: p1, ...altriPossibili }))
    })
  })

  it("eliminare un piatto toglie le sue risposte, chiude il buco nell'ordine e restituisce la foto", async () => {
    await db.prova(async () => {
      const f = await festa(4)
      const [p1, p2, p3, p4] = f.piatti
      await entra(A, f.id, 'Anna')
      await f.mangia(A, 1)
      const foto = await caricaFoto(f.id, 50)
      await chiama(REGIA, 'imposta_foto_piatto', p2, foto)

      expect(await chiama(REGIA, 'elimina_piatto', p2)).toEqual(cancella(foto))
      expect(await elenco(f.id)).toEqual([{ id: p1, ordine: 1 }, { id: p3, ordine: 2 }, { id: p4, ordine: 3 }])
      expect((await leggi(A, 'select piatto from voti_piatti')).map((v) => v.piatto).sort()).toEqual([p1, p3, p4].sort())
      expect(await chiama(REGIA, 'elimina_piatto', p1)).toEqual(cancella())
      expect(await elenco(f.id)).toEqual([{ id: p3, ordine: 1 }, { id: p4, ordine: 2 }])
      for (const p of [p1, uid(99), null]) {
        await expect(chiama(REGIA, 'elimina_piatto', p)).rejects.toThrow('dati_non_validi')
      }
    })
  })

  it('riordinare: elenco completo sì, incompleto o con piatti altrui dati_non_validi', async () => {
    await db.prova(async () => {
      const f = await festa(3)
      const [p1, p2, p3] = f.piatti
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      const estraneo = await chiama<string>(REGIA, 'salva_piatto', altra, piatto(1))
      const ordina = (id: string, piatti: unknown) => chiama(REGIA, 'ordina_piatti', id, piatti)
      const nuovo = [p3, p1, p2].map((id, i) => ({ id, ordine: i + 1 }))
      await ordina(f.id, [p3, p1, p2])
      expect(await elenco(f.id)).toEqual(nuovo)
      for (const p of [null, [], [p1, p2], [p1, p2, p2], [p1, p2, p3, p3], [p1, p2, null], [p1, p2, estraneo],
        [p1, p2, p3, estraneo]]) {
        await expect(ordina(f.id, p), JSON.stringify(p)).rejects.toThrow('dati_non_validi')
      }
      await expect(ordina(uid(99), [])).rejects.toThrow('dati_non_validi')
      expect(await elenco(f.id)).toEqual(nuovo)
      expect(await elenco(altra)).toEqual([{ id: estraneo, ordine: 1 }])
    })
  })

  it("foto del piatto: solo un file caricato di quell'edizione; la nuova restituisce la vecchia; null la toglie", async () => {
    await db.prova(async () => {
      const f = await festa(1)
      const [p] = f.piatti
      const altra = await chiama<string>(REGIA, 'crea_edizione', 2028, false)
      const imposta = (percorso: string | null, chi = p) => chiama(REGIA, 'imposta_foto_piatto', chi, percorso)
      const immagine = async () => (await leggi(REGIA, 'select immagine from piatti where id = $1', [p]))[0].immagine

      const [una, due, altrui] = [await caricaFoto(f.id, 50), await caricaFoto(f.id, 51), await caricaFoto(altra, 52)]
      await db.admin("insert into storage.objects (bucket_id, name) values ('foto', $1)", [`${f.id}/${uid(53)}.jpg`])
      for (const no of ['', 'torta.jpg', altrui, `${f.id}/${uid(53)}.jpg`, `${f.id}/${uid(54)}.jpg`]) {
        await expect(imposta(no), no).rejects.toThrow('dati_non_validi')
      }
      for (const no of [uid(99), null]) await expect(imposta(una, no!)).rejects.toThrow('dati_non_validi')
      expect(await immagine()).toBeNull()

      expect(await imposta(una)).toEqual(cancella())
      expect(await imposta(una)).toEqual(cancella()) // ripetuta dopo una risposta persa: il file serve ancora
      expect(await imposta(due)).toEqual(cancella(una))
      expect(await immagine()).toBe(due)
      // Salvare i testi non tocca la foto.
      await chiama(REGIA, 'salva_piatto', f.id, piatto(1, { id: p, nome: 'Torta' }))
      expect(await immagine()).toBe(due)
      expect(await imposta(null)).toEqual(cancella(due))
      expect(await immagine()).toBeNull()
      expect(await imposta(null)).toEqual(cancella())
    })
  })

  it('a gioco partito: niente piatti nuovi, eliminazioni o cambio punti (show_iniziato); nome e foto sì', async () => {
    await db.prova(async () => {
      const f = await festa()
      const [p1, p2] = f.piatti
      const a = await entra(A, f.id, 'Anna')
      await rispondi(A, p1, 'Cannella')
      await soloPiatti(f.id)
      await fai(f.id, 'avvia_piatti')
      const bloccato = async () => {
        await expect(chiama(REGIA, 'salva_piatto', f.id, piatto(3))).rejects.toThrow('show_iniziato')
        for (const p of f.piatti) await expect(chiama(REGIA, 'elimina_piatto', p)).rejects.toThrow('show_iniziato')
        await expect(chiama(REGIA, 'imposta_punti_piatto', f.id, 3)).rejects.toThrow('show_iniziato')
        // Anche il piatto senza risposte.
        for (const cambio of [altriPossibili, altraGiusta]) {
          await expect(chiama(REGIA, 'salva_piatto', f.id, piatto(2, { id: p2, ...cambio }))).rejects.toThrow(
            'piatti_gia_votati',
          )
        }
      }
      await bloccato()
      await chiama(REGIA, 'salva_piatto', f.id, piatto(1, { id: p1, nome: 'Torta' }))
      const foto = await caricaFoto(f.id, 50)
      await chiama(REGIA, 'imposta_foto_piatto', p1, foto)
      expect((await fai(f.id, 'piatto')).piatti).toMatchObject({ numero: 1, nome: 'Torta', immagine: foto })

      // Anche a gioco spento o senza più chi aveva risposto; annullato l'avvio, tutto torna libero.
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      await bloccato()
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', false)
      await chiama(REGIA, 'rimuovi_partecipante', f.id, a)
      await bloccato()
      expect((await fai(f.id, 'svela')).piatti).toMatchObject({ misterioso: 'Cannella', indovinato: [], classifica: [] })
      for (let i = 0; i < 3; i++) await fai(f.id, 'indietro')
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 3)
      await chiama(REGIA, 'salva_piatto', f.id, piatto(3))
      await chiama(REGIA, 'elimina_piatto', p1)
    })
  })

  it('a edizione conclusa: edizione_conclusa', async () => {
    await db.prova(async () => {
      const f = await festa(1)
      await aperta.concludi(f.id)
      await expect(chiama(REGIA, 'ordina_piatti', f.id, f.piatti)).rejects.toThrow('edizione_conclusa')
      await expect(chiama(REGIA, 'imposta_foto_piatto', f.piatti[0], null)).rejects.toThrow('edizione_conclusa')
    })
  })
})

describe('chi vede che cosa', () => {
  it("un ospite non legge la risposta giusta né le risposte altrui prima dell'ultimo svela", async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const mie = [f.a]
      const controlla = async (segreti: number, misterioso: string | null | undefined) => {
        expect(await leggi(A, 'select * from piatti_segreti')).toHaveLength(segreti)
        expect((await leggi(A, 'select distinct persona from voti_piatti')).map((v) => v.persona)).toEqual(mie)
        const v = await chiama<VistaShow>(A, 'show_vista', f.id)
        expect(v.piatti?.misterioso).toBe(misterioso)
        if (misterioso === null) expect(v.piatti!.indovinato).toEqual([])
        return v
      }
      await soloPiatti(f.id)
      await controlla(0, undefined)
      await fai(f.id, 'avvia_piatti')
      await controlla(0, null)
      await fai(f.id, 'piatto')
      await controlla(0, null)
      await fai(f.id, 'svela')
      const primo = await controlla(0, 'Cannella')
      await fai(f.id, 'piatto')
      expect((await controlla(0, null)).piatti!.classifica).toEqual(primo.piatti!.classifica)
      await fai(f.id, 'svela')
      expect(nomi((await controlla(2, 'Cannella')).piatti!.indovinato)).toEqual(['Bruno'])
      // Annullato l'ultimo «svela», le risposte spariscono di nuovo.
      await fai(f.id, 'indietro')
      await controlla(0, null)
    })
  })

  it('le funzioni di regia rifiutano ospite e anon', async () => {
    await db.prova(async () => {
      const f = await festa()
      await entra(A, f.id, 'Anna')
      const chiamate: [string, ...unknown[]][] = [
        ['salva_piatto', f.id, piatto(3)],
        ['elimina_piatto', f.piatti[0]],
        ['elimina_piatto', uid(99)],
        ['ordina_piatti', f.id, [...f.piatti].reverse()],
        ['imposta_foto_piatto', f.piatti[0], null],
        ['imposta_foto_piatto', uid(99), null],
      ]
      for (const [fn, ...args] of chiamate) {
        for (const chi of [A, ESTRANEO]) await expect(chiama(chi, fn, ...args), fn).rejects.toThrow('non_autorizzato')
        await expect(chiama(null, fn, ...args), fn).rejects.toThrow('permission denied')
      }
      await expect(chiama(null, 'vota_piatto', f.piatti[0], null)).rejects.toThrow('permission denied')
    })
  })
})

describe('il gioco in TV', () => {
  it('un punto a risposta giusta anche con risposte incomplete; la classifica parte da zero per chi ha risposto', async () => {
    await db.prova(async () => {
      const f = await festa(3)
      const a = await entra(A, f.id, 'Anna')
      const b = await entra(B, f.id, 'Bruno')
      await entra(C, f.id, 'Carla') // non risponde
      await f.mangia(A, 2)
      await rispondi(B, f.piatti[2], 'Cannella')
      const punti = () => db.admin('select persona, punti from private.punti_piatti($1) order by punti desc', [f.id])
      expect(await punti()).toEqual([{ persona: a, punti: 2 }, { persona: b, punti: 1 }])
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 5)
      expect(await punti()).toEqual([{ persona: a, punti: 10 }, { persona: b, punti: 5 }])
      await chiama(REGIA, 'imposta_punti_piatto', f.id, 1)

      await soloPiatti(f.id)
      const classifica = async (azione: string) => punteggi((await fai(f.id, azione)).piatti!.classifica)
      expect(await classifica('avvia_piatti')).toEqual([[1, 'Anna', 0], [1, 'Bruno', 0]])
      expect(await classifica('piatto')).toEqual([[1, 'Anna', 0], [1, 'Bruno', 0]])
      expect(await classifica('svela')).toEqual([[1, 'Anna', 1], [2, 'Bruno', 0]])
      await fai(f.id, 'piatto')
      expect(await classifica('svela')).toEqual([[1, 'Anna', 2], [2, 'Bruno', 0]])
      expect(await classifica('piatto')).toEqual([[1, 'Anna', 2], [2, 'Bruno', 0]])
      const v = await fai(f.id, 'svela')
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 2], [2, 'Bruno', 1]])
      expect(nomi(v.piatti!.indovinato)).toEqual(['Bruno'])
    })
  })

  it('un piatto alla volta: possibilità, poi ingrediente, chi ha indovinato e i punti sulla classifica Eurovision', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const d = await entra(D, f.id, 'Dario', 'casa')
      const e = await entra(E, f.id, 'Elsa')
      await f.top5(D, 1, 2, 3, 4, 5, 6, 7)
      await f.top5(E, 1, 6, 7, 8, 2, 3, 4)
      await chiama(REGIA, 'imposta_fuori_piatti', f.id, e, true)
      const foto = await caricaFoto(f.id, 50)
      await chiama(REGIA, 'imposta_foto_piatto', f.piatti[1], foto)
      await tuttaTop5(f.id)
      let v = await fai(f.id, 'avvia_piatti')
      expect(v).toMatchObject({ fase: 'piatti', azioni: ['piatto', 'indietro', 'ricomincia'] })
      const riga = (id: string, nome: string, posto: number, punti: number, presente = true) =>
        ({ id, nome, foto: null, presente, posto, punti })
      // All'avvio la classifica Eurovision c'è tutta; in quella della serata né chi è da casa né chi non gioca.
      const eurovision = [
        riga(f.a, 'Anna', 1, 52), riga(d, 'Dario', 1, 52, false), riga(f.b, 'Bruno', 3, 12), riga(e, 'Elsa', 3, 12),
      ]
      const partenza = [riga(f.a, 'Anna', 1, 52), riga(f.b, 'Bruno', 2, 12), riga(f.carla, 'Carla', 3, 0)]
        .map((r) => ({ ...r, puntiTop5: r.punti }))
      const coperto = { misterioso: null, indovinato: [], vale: 1, classifica: partenza }
      expect(v.piatti).toEqual({ numero: 0, totale: 2, nome: '', immagine: null, opzioni: [], eurovision, ...coperto })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_aperta: false, top5_aperta: false })

      v = await fai(f.id, 'piatto')
      const mostrate = (await opzioni(A, f.piatti[0])).map((o) => o.testo)
      expect(v.azioni).toEqual(['svela', 'indietro', 'ricomincia'])
      expect(v.piatti).toEqual({
        numero: 1, totale: 2, nome: 'Piatto 1', immagine: null, opzioni: mostrate, eurovision: [], ...coperto,
      })

      v = await fai(f.id, 'svela')
      expect(v.piatti!.misterioso).toBe('Cannella')
      expect(nomi(v.piatti!.indovinato)).toEqual(['Anna', 'Bruno'])
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 53], [2, 'Bruno', 13], [3, 'Carla', 0]])
      expect(v.piatti!.classifica.map((r) => r.puntiTop5)).toEqual([52, 12, 0])
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })

      v = await fai(f.id, 'piatto')
      expect(v.piatti).toMatchObject({ numero: 2, nome: 'Piatto 2', immagine: foto, misterioso: null, indovinato: [] })
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 53], [2, 'Bruno', 13], [3, 'Carla', 0]])

      v = await fai(f.id, 'svela')
      expect(nomi(v.piatti!.indovinato)).toEqual(['Bruno'])
      expect(punteggi(v.piatti!.classifica)).toEqual([[1, 'Anna', 53], [2, 'Bruno', 14], [3, 'Carla', 0]])
      expect(v).toMatchObject({ fase: 'piatti', piattiFinito: true, azioni: ['indietro'] })
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })

      await fai(f.id, 'indietro')
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })
      await fai(f.id, 'ricomincia')
      expect(await edizione(f.id)).toMatchObject({ in_rivelazione: 'piatti', piatti_svelati: false })
    })
  })

  it('si avvia con almeno una risposta, anche se non a tutti i piatti', async () => {
    await db.prova(async () => {
      const f = await festa()
      await entra(A, f.id, 'Anna')
      expect((await vista(f.id)).azioni).toEqual([])
      await rispondi(A, f.piatti[1], 'Menta')
      // Prima viene la classifica Eurovision, anche se non l'ha ancora votata nessuno.
      expect((await vista(f.id)).azioni).toEqual([])
      await soloPiatti(f.id)
      expect((await vista(f.id)).azioni).toEqual(['avvia_piatti'])
    })
  })

  it('a show avviato si correggono i testi; spostare un piatto non svela gli altri', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await soloPiatti(f.id)
      await fai(f.id, 'avvia_piatti')
      await fai(f.id, 'piatto')
      await fai(f.id, 'svela')
      const corretto = piatto(9, { id: f.piatti[0], nome: 'Torta' })
      await chiama(REGIA, 'salva_piatto', f.id, corretto)
      const v = await vista(f.id)
      expect(v.piatti).toMatchObject({ numero: 1, nome: 'Torta', misterioso: 'Cannella' })
      expect(nomi(v.piatti!.indovinato)).toEqual(['Anna', 'Bruno'])
      expect((await fai(f.id, 'piatto')).piatti).toMatchObject({ numero: 2, nome: 'Piatto 2', misterioso: null })
      expect((await fai(f.id, 'svela')).piattiFinito).toBe(true)
    })
  })
})

/** Tre piatti e la top 5 finita. Eurovision: Anna ed Elsa 52, Bruno e Carla 21, Dario non ha votato.
 *  Piatti: Bruno 3, Dario 2, Anna e Carla 0. Elsa è da casa. */
async function dueGiochi(puntiPiatto = 1) {
  const f = await festa(3)
  await chiama(REGIA, 'imposta_punti_piatto', f.id, puntiPiatto)
  const a = await entra(A, f.id, 'Anna')
  const b = await entra(B, f.id, 'Bruno')
  const c = await entra(C, f.id, 'Carla')
  const d = await entra(D, f.id, 'Dario')
  await entra(E, f.id, 'Elsa', 'casa')
  for (const chi of [A, E]) await f.top5(chi, 1, 2, 3, 4, 5, 6, 7)
  await f.top5(B, 1, 3, 2, 5, 4, 6, 7)
  await f.top5(C, 2, 1, 3, 4, 5, 7, 6)
  await f.mangia(A, 0)
  await f.mangia(B, 3)
  await f.mangia(C, 0)
  await f.mangia(D, 2)
  expect((await tuttaTop5(f.id)).azioni).toEqual(['avvia_piatti', 'indietro'])
  return { ...f, a, b, carla: c, d }
}

describe('la classifica della serata', () => {
  it('a ogni piatto svelato chi indovina prende i suoi punti e può superare gli altri', async () => {
    await db.prova(async () => {
      const f = await dueGiochi(20)
      let v = await fai(f.id, 'avvia_piatti')
      expect(v.piatti!.vale).toBe(20)
      expect(punteggi(v.piatti!.eurovision)).toEqual([[1, 'Anna', 52], [1, 'Elsa', 52], [3, 'Bruno', 21], [3, 'Carla', 21]])
      const attese = [
        [[1, 'Anna', 52], [2, 'Bruno', 21], [2, 'Carla', 21], [4, 'Dario', 0]],
        [[1, 'Anna', 52], [2, 'Bruno', 41], [3, 'Carla', 21], [4, 'Dario', 20]],
        [[1, 'Bruno', 61], [2, 'Anna', 52], [3, 'Dario', 40], [4, 'Carla', 21]],
        [[1, 'Bruno', 81], [2, 'Anna', 52], [3, 'Dario', 40], [4, 'Carla', 21]],
      ]
      expect(punteggi(v.piatti!.classifica)).toEqual(attese[0])
      for (const attesa of attese.slice(1)) {
        await fai(f.id, 'piatto')
        v = await fai(f.id, 'svela')
        expect(punteggi(v.piatti!.classifica)).toEqual(attesa)
      }
    })
  })

  it('il gioco si avvia solo quando la classifica Eurovision è finita', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const negato = async () => {
        const { versione, azioni } = await vista(f.id)
        expect(azioni).not.toContain('avvia_piatti')
        await expect(chiama(REGIA, 'show_azione', f.id, versione, 'avvia_piatti')).rejects.toThrow('azione_non_permessa')
      }
      await negato()
      await fai(f.id, 'avvia_top5')
      await negato()
      for (const chi of [f.a, f.b]) {
        await fai(f.id, 'scegli', chi)
        await negato()
        await fai(f.id, 'mostra')
      }
      await fai(f.id, 'avvia_piatti')
    })
  })

  it('ricomincia riporta al primo piatto; a gioco finito c’è solo «indietro»', async () => {
    await db.prova(async () => {
      const f = await dueGiochi()
      const avviata = senzaVersione(await fai(f.id, 'avvia_piatti'))
      await fai(f.id, 'piatto')
      await fai(f.id, 'svela')
      expect(senzaVersione(await fai(f.id, 'ricomincia'))).toEqual(avviata)
      for (let i = 0; i < 3; i++) for (const a of ['piatto', 'svela']) await fai(f.id, a)
      const { versione, azioni } = await vista(f.id)
      expect(azioni).toEqual(['indietro'])
      await expect(chiama(REGIA, 'show_azione', f.id, versione, 'ricomincia')).rejects.toThrow('azione_non_permessa')
    })
  })

  it('con la top 5 esclusa si parte tutti da zero, senza classifica Eurovision', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await soloPiatti(f.id)
      const prima = await fai(f.id, 'avvia_piatti')
      expect(prima.piatti!.eurovision).toEqual([])
      expect(prima.piatti!.classifica.map((r) => [r.posto, r.nome, r.punti, r.puntiTop5])).toEqual([
        [1, 'Anna', 0, null],
        [1, 'Bruno', 0, null],
        [1, 'Carla', 0, null],
      ])
    })
  })

  it('con i piatti esclusi lo show termina con la top 5; esclusi entrambi non c’è nulla da avviare', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      expect((await vista(f.id)).azioni).toEqual(['indietro'])
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
      expect((await vista(f.id)).azioni).toEqual([])
    })
  })

  it('a gioco partito la top 5 non si esclude più, i piatti sì; tolto un ospite, sparisce dalla classifica', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      await tuttaTop5(f.id)
      await fai(f.id, 'avvia_piatti')
      await fai(f.id, 'piatto')
      const prima = await fai(f.id, 'svela')
      await expect(chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)).rejects.toThrow('show_iniziato')
      expect(await vista(f.id)).toEqual(prima)
      await chiama(REGIA, 'rimuovi_partecipante', f.id, f.a)
      const { piatti } = await vista(f.id)
      expect(punteggi(piatti!.classifica)).toEqual([[1, 'Bruno', 13], [2, 'Carla', 0]])
      expect(nomi(piatti!.indovinato)).toEqual(['Bruno'])
      // Con i piatti spenti la loro classifica non è più in TV.
      await chiama(REGIA, 'escludi_gioco', f.id, 'piatti', true)
      await chiama(REGIA, 'escludi_gioco', f.id, 'top5', true)
    })
  })
})

describe('salvataggio', () => {
  it('spento dopo averlo giocato per ultimo: la vista torna alla top 5 finita e si salva', async () => {
    await db.prova(async () => {
      const f = await festaPiena()
      const top5 = await tuttaTop5(f.id)
      const conPiatti = await tuttiPiatti(f.id)
      const spegni = (spento: boolean) => chiama(REGIA, 'escludi_gioco', f.id, 'piatti', spento)
      await spegni(true)
      const v = await vista(f.id)
      expect(v).toEqual({ ...top5, versione: conPiatti.versione + 1, azioni: ['indietro'], piattiFinito: true })
      await spegni(false)
      expect(senzaVersione(await vista(f.id))).toEqual(senzaVersione(conPiatti))

      // Anche spento a metà; e «indietro» lavora sulla top 5, lasciando i piatti dove sono.
      const aMeta = await fai(f.id, 'indietro')
      await spegni(true)
      expect(await vista(f.id)).toMatchObject({ fase: 'top5', top5: top5.top5, azioni: ['indietro'] })
      expect((await edizione(f.id)).in_rivelazione).toBeNull()
      expect(await fai(f.id, 'indietro')).toMatchObject({ fase: 'top5', azioni: ['mostra', 'indietro', 'ricomincia'] })
      expect((await fai(f.id, 'mostra')).top5).toEqual(top5.top5)
      await spegni(false)
      expect(senzaVersione(await vista(f.id))).toEqual(senzaVersione(aMeta))
      await spegni(true)

      await chiama(REGIA, 'salva_edizione', f.id)
      expect(await vista(f.id)).toMatchObject({ fase: 'top5', top5: top5.top5, azioni: [] })
      expect(await db.admin('select distinct punti_gioco2, totale, posto from risultati')).toEqual([
        { punti_gioco2: null, totale: null, posto: null },
      ])
    })
  })

  it("totale e posto di chi gioca uguali all'ultima classifica in TV; chi è da casa null", async () => {
    await db.prova(async () => {
      const f = await dueGiochi()
      await expect(chiama(REGIA, 'salva_edizione', f.id)).rejects.toThrow('show_non_finito')
      const v = await tuttiPiatti(f.id)
      await chiama(REGIA, 'salva_edizione', f.id)
      const salvati = await db.admin(
        `select p.nome, r.punti_top5, r.punti_gioco2, r.totale, r.posto
           from risultati r join persone p on p.id = r.persona where r.edizione = $1
          order by r.posto nulls last, p.nome`,
        [f.id],
      )
      expect(salvati).toEqual([
        ...v.piatti!.classifica.map((r) => ({
          nome: r.nome, punti_top5: r.puntiTop5, punti_gioco2: r.punti - r.puntiTop5!, totale: r.punti, posto: r.posto,
        })),
        { nome: 'Elsa', punti_top5: 52, punti_gioco2: null, totale: null, posto: null },
      ])
      expect((await vista(f.id)).piatti).toEqual(v.piatti)
    })
  })
})

it('la migrazione non cambia le serate esistenti', async () => {
  const cartella = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  const copia = await mkdtemp(join(tmpdir(), 'migrazioni-'))
  try {
    for (const nome of (await readdir(cartella)).filter((n) => n < '012')) await cp(join(cartella, nome), join(copia, nome))
    const vecchia = await apriFesta(TELEFONI, copia, '1234')
    const show = conShow(vecchia, TELEFONI)

    // Una serata salvata, una a metà dello show della top 5 con un ospite da casa, una con i punti scelti dalla regia.
    const eurovision = async (anno: number) => {
      const s = await show.preparaTop5(await vecchia.chiama<string>(REGIA, 'crea_edizione', anno, false))
      await vecchia.entra(A, s.id, 'Anna')
      await vecchia.entra(B, s.id, 'Bruno', 'casa')
      await s.top5(A, 1, 2, 3, 4, 5, 6, 7)
      await s.top5(B, 1, 6, 7, 8, 2, 3, 4)
      return s.id
    }
    const salvata = await eurovision(2025)
    await show.tuttaTop5(salvata)
    await vecchia.chiama(REGIA, 'salva_edizione', salvata)
    const scelti = await vecchia.chiama<string>(REGIA, 'crea_edizione', 2028, false)
    await vecchia.chiama(REGIA, 'imposta_punti_piatto', scelti, 7)
    const aMeta = await eurovision(2026)
    const { top5 } = await show.fai(aMeta, 'avvia_top5')
    await show.fai(aMeta, 'scegli', top5!.restanti[0].id)
    await show.fai(aMeta, 'mostra')
    await show.fai(aMeta, 'scegli', top5!.restanti[1].id)

    const tutto = async () => {
      const righe: Record<string, unknown> = {}
      for (const t of ['voti_top5', 'show', 'partecipazioni', 'risultati', 'edizioni_segreti', 'persone']) {
        righe[t] = await vecchia.db.admin(`select * from ${t} t order by t::text`)
      }
      righe.edizioni = await vecchia.db.admin("select to_jsonb(e) - 'punti_piatto' as e from edizioni e order by anno")
      for (const id of [salvata, aMeta, scelti]) {
        righe[id] = [await show.vista(id)]
      }
      righe.ospite = await vecchia.chiama(B, 'show_vista', aMeta)
      return righe
    }
    const punti = () => vecchia.db.admin('select anno, punti_piatto from edizioni order by anno')
    const prima = await tutto()
    await vecchia.db.esegui(await readFile(join(cartella, '012_piatti.sql'), 'utf8'))
    expect(await tutto()).toEqual(prima)
    expect(await punti()).toEqual([
      { anno: 2025, punti_piatto: 4 },
      { anno: 2026, punti_piatto: 1 },
      { anno: 2028, punti_piatto: 7 },
    ])

    // E lo show riprende da dov'era.
    expect(await show.fai(aMeta, 'mostra')).toMatchObject({ top5Finito: true, azioni: ['indietro'] })
    await vecchia.chiama(REGIA, 'salva_edizione', aMeta)
  } finally {
    await rm(copia, { recursive: true })
  }
})

it('la 014 rimette in ordine le serate già cominciate', async () => {
  const cartella = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  const copia = await mkdtemp(join(tmpdir(), 'migrazioni-'))
  try {
    for (const nome of (await readdir(cartella)).filter((n) => n < '014')) await cp(join(cartella, nome), join(copia, nome))
    const vecchia = await apriFesta(TELEFONI, copia, '1234')
    // Fino alla 015 gli allergeni erano obbligatori: i piatti di queste prove non li hanno più.
    await vecchia.db.admin('alter table piatti alter column allergeni drop not null')
    const show = conShow(vecchia, TELEFONI)
    const passi = async (id: string) =>
      (await vecchia.db.admin<{ passi: { azione: string }[] }>('select passi from show where edizione = $1', [id]))[0]!
        .passi.map((p) => p.azione)

    await vecchia.db.prova(async () => {
      // I piatti prima, poi la top 5 e l'unione a metà.
      const f = await show.festaPiena()
      await show.tuttiPiatti(f.id)
      await show.tuttaTop5(f.id)
      for (const a of ['avvia_finale', 'prossimo']) await show.fai(f.id, a)
      await vecchia.db.esegui(await readFile(join(cartella, '014_gioco_della_serata.sql'), 'utf8'))
      expect(await passi(f.id)).toEqual([
        'avvia_top5', 'scegli', 'mostra', 'scegli', 'mostra', 'avvia_piatti', 'piatto', 'svela', 'piatto', 'svela',
      ])
      expect(await show.vista(f.id)).toMatchObject({ fase: 'piatti', piattiFinito: true, azioni: ['indietro'] })
      expect(await show.edizione(f.id)).toMatchObject({ in_rivelazione: null, piatti_svelati: true })
      expect(await vecchia.db.admin('select nome_gioco2 from edizioni')).toEqual([{ nome_gioco2: 'Gioco della serata' }])
      await vecchia.chiama(REGIA, 'salva_edizione', f.id)
    })
    await vecchia.db.prova(async () => {
      // I piatti finiti e la top 5 a metà: quelli ripartono da capo.
      const f = await show.festaPiena()
      await show.tuttiPiatti(f.id)
      await show.fai(f.id, 'avvia_top5')
      await vecchia.db.esegui(await readFile(join(cartella, '014_gioco_della_serata.sql'), 'utf8'))
      expect(await passi(f.id)).toEqual(['avvia_top5'])
      expect(await show.edizione(f.id)).toMatchObject({ in_rivelazione: 'top5', piatti_svelati: false })
    })
  } finally {
    await rm(copia, { recursive: true })
  }
})
