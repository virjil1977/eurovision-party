import { describe, expect, it } from 'vitest'
import { apiFinta, edizioneFinta, type ApiFinta } from '../../src/api/finta'
import { regiaFinta } from '../../src/api/fintaRegia'
import type { AzioneShow, Mini, VistaShow } from '../../src/api/tipi'
import { apriFesta, piatto, REGIA, righe, uid } from './aiuti'

// La modalità finta serve a provare lo show senza database: qui si controlla che dia le stesse viste.

const TELEFONI = [11, 12, 13, 14, 15].map(uid)
const { db, chiama, leggi, entra, canzoni, votaTop5, creaConPiatti } = await apriFesta(TELEFONI)

const esito = (cosa: Promise<unknown>) =>
  cosa.catch((e: Error & { codice?: string }) => ({ rifiuto: e.codice ?? e.message }))

/** Le stesse mosse sul database e sulla finta, con il confronto di ciò che ne vedono la regia e il primo telefono. */
function affianca(id: string, ospite: ApiFinta, regia: ApiFinta) {
  const uguali = async () => {
    const vera = await chiama<VistaShow>(REGIA, 'show_vista', id)
    expect(await regia.showVista(id)).toEqual(vera)
    expect(await ospite.showVista(id)).toEqual(await chiama(TELEFONI[0]!, 'show_vista', id))
    const [e] = await db.admin(
      `select stato, in_rivelazione, top5_aperta, piatti_aperta, top5_esclusa, piatti_esclusa, piatti_svelati
         from edizioni where id = $1`, [id],
    )
    expect(regia.stato.edizioni[0]).toMatchObject(e!)
    return vera
  }
  const passo = async (azione: AzioneShow, persona?: string, versione?: number) => {
    const v = versione ?? (await uguali()).versione
    const vero = await esito(chiama(REGIA, 'show_azione', id, v, azione, persona ?? null))
    expect(await esito(regia.showAzione(id, v, azione, persona))).toEqual(vero)
    await uguali()
    return vero
  }
  /** Una mossa della regia fuori dallo show: conta solo se riesce o con che codice è rifiutata. */
  const mossa = async (vera: Promise<unknown>, finta: Promise<unknown>) => {
    const rifiuto = async (cosa: Promise<unknown>) => ((await esito(cosa)) as { rifiuto?: string } | null)?.rifiuto ?? null
    const vero = await rifiuto(vera)
    expect(await rifiuto(finta)).toBe(vero)
    await uguali()
    return vero
  }
  const salva = () => mossa(chiama(REGIA, 'salva_edizione', id), regia.salvaEdizione(id))
  const risultatiUguali = async (quanti: number) => {
    expect(await regia.copiaSerata(id)).toEqual(await chiama(REGIA, 'copia_serata', id))
    const colonne = 'persona, presente, punti_top5, posto_top5, punti_gioco2, nome_gioco2, totale, posto'
    const vere = await db.admin<{ persona: string }>(`select ${colonne} from risultati where edizione = $1`, [id])
    expect(vere).toHaveLength(quanti)
    for (const riga of vere) expect(regia.stato.risultati[id]!.find((r) => r.persona === riga.persona)).toMatchObject(riga)
    return vere
  }
  return { uguali, passo, mossa, salva, risultatiUguali }
}

it('lo show finto dà, passo per passo, le stesse viste e gli stessi rifiuti del database', async () => {
  await db.prova(async () => {
    const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
    await chiama(REGIA, 'imposta_stato', id, 'in_corso')
    await chiama(REGIA, 'imposta_canzoni', id, righe(8))
    await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
    const c = await canzoni(REGIA, id)
    // Anna 52, Bruno e Carla pari a 12, Dario 0, Elsa incompleta.
    const scelte = [[1, 2, 3, 4, 5, 6, 7], [1, 6, 7, 8, 2, 3, 4], [1, 7, 6, 8, 3, 2, 4], [2, 3, 4, 5, 1, 7, 6], [1, 2, 3]]
    const persone: string[] = []
    for (const [i, nome] of ['Anna', 'Bruno', 'Carla', 'Dario', 'Elsa'].entries()) {
      persone.push(await entra(TELEFONI[i]!, id, nome, i === 1 ? 'casa' : 'festa'))
      await votaTop5(TELEFONI[i]!, id, scelte[i]!.map((n) => c[n - 1]!))
    }

    const ospite = apiFinta({
      regiaDentro: true,
      io: persone[0]!,
      edizioni: [edizioneFinta({ id, top5_aperta: true })],
      persone: ['Anna', 'Bruno', 'Carla', 'Dario', 'Elsa'].map((nome, i) =>
        ({ id: persone[i]!, nome, foto: null, pin: '1234' })),
      partecipazioni: persone.map((persona, i) =>
        ({ edizione: id, persona, presente: i !== 1, top5_chiuso: false, piatti_chiuso: false })),
      canzoni: { [id]: righe(8).map((r, i) => ({ ...r, id: c[i]!, video: null })) },
      voti: { [id]: scelte[0]!.map((n) => c[n - 1]!) },
      votiAltrui: {
        [id]: Object.fromEntries(persone.slice(1).map((p, i) =>
          [p, [0, 1, 2, 3, 4, 5, 6].map((n) => c[(scelte[i + 1]![n] ?? 0) - 1] ?? null)])),
      },
    })
    const regia = regiaFinta(ospite)
    expect(await regia.statoSerata(id)).toEqual(await chiama(REGIA, 'stato_serata', id))

    const { uguali, passo, salva, risultatiUguali } = affianca(id, ospite, regia)
    const [anna, bruno, carla, dario, elsa] = persone as [string, string, string, string, string]

    expect(await passo('avvia_top5')).toEqual({ rifiuto: 'azione_non_permessa' })
    await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 7))
    await regia.impostaRisultato(id, c.slice(0, 7))
    await passo('avvia_top5')
    expect(await passo('mostra')).toEqual({ rifiuto: 'azione_non_permessa' })
    expect(await passo('scegli', elsa)).toEqual({ rifiuto: 'dati_non_validi' })
    expect(await passo('avvia_piatti')).toEqual({ rifiuto: 'azione_non_permessa' })
    await passo('scegli', bruno)
    await passo('mostra', undefined, 1) // versione vecchia: non cambia nulla
    await passo('mostra')
    expect(await passo('scegli', bruno)).toEqual({ rifiuto: 'dati_non_validi' })
    await passo('scegli', dario)
    await passo('indietro')
    await passo('scegli', carla)
    await passo('mostra')
    await passo('ricomincia')
    for (const chi of [dario, carla, anna, bruno]) {
      await passo('scegli', chi)
      await passo('mostra')
    }
    const fine = await uguali()
    expect(fine.top5Finito).toBe(true)
    expect(fine.top5!.classifica.map((r: Mini & { posto: number }) => [r.nome, r.posto])).toEqual(
      [['Anna', 1], ['Bruno', 2], ['Carla', 2], ['Dario', 4]],
    )
    await passo('ricomincia') // a gioco finito non si può
    await passo('indietro')
    await passo('mostra')
    expect(await esito(regia.copiaSerata(id))).toEqual(await esito(chiama(REGIA, 'copia_serata', id)))
    expect(await salva()).toBeNull()
    await risultatiUguali(5)
    await uguali()
    expect(await passo('indietro')).toEqual({ rifiuto: 'edizione_conclusa' })
  })
})

describe('con il gioco dei piatti', () => {
  const NOMI = ['Anna', 'Bruno', 'Carla', 'Dario', 'Elsa']
  // Anna fa tutto. Bruno è da casa. Carla salta un piatto e Dario non vota l'Eurovision; Elsa vota solo quello.
  const SCELTE = [[1, 2, 3, 4, 5, 6, 7], [1, 6, 7, 8, 2, 3, 4], [1, 7, 6, 8, 3, 2, 4], [1, 2], [2, 3, 4, 5, 1, 7, 6]]
  const RISPOSTE = [['Cannella', 'Menta', 'Curry'], [], ['Cannella', null, 'Cannella'], ['Cannella', 'Cannella', 'Cannella'], []]

  /** La stessa serata nel database e nella finta, con gli stessi id. */
  async function serata() {
    const id = await creaConPiatti(2027)
    await chiama(REGIA, 'imposta_stato', id, 'in_corso')
    await chiama(REGIA, 'imposta_canzoni', id, righe(8))
    await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
    const c = await canzoni(REGIA, id)
    await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 7))
    for (const n of [1, 2, 3]) await chiama(REGIA, 'salva_piatto', id, piatto(n))
    const piatti = (await leggi<{ id: string; ordine: number; nome: string; ingredienti: string[]; allergeni: string; immagine: null }>(
      REGIA, 'select id, ordine, nome, ingredienti, allergeni, immagine from piatti where edizione = $1 order by ordine', [id]))
    const giuste = Object.fromEntries((await leggi<{ piatto: string; opzione: string }>(
      REGIA, 'select piatto, opzione from piatti_segreti')).map((s) => [s.piatto, s.opzione]))
    const opzioni = await leggi<{ id: string; testo: string; piatto: string }>(
      REGIA, 'select id, testo, piatto from piatti_opzioni order by ordine')
    const persone: string[] = []
    for (const [i, nome] of NOMI.entries()) {
      persone.push(await entra(TELEFONI[i]!, id, nome, nome === 'Bruno' ? 'casa' : 'festa'))
      await votaTop5(TELEFONI[i]!, id, SCELTE[i]!.map((n) => c[n - 1]!))
    }

    const ospite = apiFinta({
      regiaDentro: true,
      io: persone[0]!,
      edizioni: [edizioneFinta({ id, top5_aperta: true, piatti_aperta: true, piatti_esclusa: false })],
      persone: NOMI.map((nome, i) => ({ id: persone[i]!, nome, foto: null, pin: '1234' })),
      partecipazioni: persone.map((persona, i) =>
        ({ edizione: id, persona, presente: i !== 1, top5_chiuso: false, piatti_chiuso: false })),
      canzoni: { [id]: righe(8).map((r, i) => ({ ...r, id: c[i]!, video: null })) },
      ufficiali: { [id]: c.slice(0, 7) },
      voti: { [id]: SCELTE[0]!.map((n) => c[n - 1]!) },
      votiAltrui: {
        [id]: Object.fromEntries(persone.slice(1).map((p, i) =>
          [p, [0, 1, 2, 3, 4, 5, 6].map((n) => c[(SCELTE[i + 1]![n] ?? 0) - 1] ?? null)])),
      },
      piatti: {
        [id]: piatti.map((p) => ({
          ...p, giusta: giuste[p.id]!,
          opzioni: opzioni.filter((o) => o.piatto === p.id).map(({ id: opzione, testo }) => ({ id: opzione, testo })),
        })),
      },
    })
    const regia = regiaFinta(ospite)
    const fianco = affianca(id, ospite, regia)

    /** Ognuno risponde dal suo telefono; nella finta il telefono è uno solo e cambia mano. */
    const vota = async (chi: number, n: number, testo: string | null) => {
      const p = piatti[n]!.id
      const opzione = opzioni.find((o) => o.piatto === p && o.testo === testo)?.id ?? null
      const io = ospite.stato.io
      const voti = ospite.stato.voti[id]
      ospite.stato.io = persone[chi]!
      const finta = await esito(ospite.votaPiatto(p, opzione))
      ospite.stato.io = io
      ospite.stato.voti[id] = voti!
      const vera = (await esito(chiama(TELEFONI[chi]!, 'vota_piatto', p, opzione))) as { rifiuto?: string } | null
      expect((finta as { rifiuto?: string } | undefined)?.rifiuto).toBe(vera?.rifiuto)
      return vera?.rifiuto
    }
    for (const [chi, sue] of RISPOSTE.entries()) {
      for (const [n, testo] of sue.entries()) if (testo) expect(await vota(chi, n, testo)).toBeUndefined()
    }
    expect(await vota(1, 0, 'Cannella')).toBe('solo_alla_festa')
    expect(await regia.statoSerata(id)).toEqual(await chiama(REGIA, 'stato_serata', id))

    /** Ciò che un ospite legge delle risposte giuste, e delle sue. */
    const letture = async () => {
      const vere = await leggi<{ piatto: string; opzione: string }>(TELEFONI[0]!, 'select piatto, opzione from piatti_segreti')
      expect(await ospite.soluzioni(id)).toEqual(Object.fromEntries(vere.map((s) => [s.piatto, s.opzione])))
      const mie = await leggi<{ piatto: string; opzione: string }>(TELEFONI[0]!, 'select piatto, opzione from voti_piatti')
      expect(await ospite.mieRisposte(id)).toEqual(Object.fromEntries(mie.map((s) => [s.piatto, s.opzione])))
      return vere.length
    }
    const escludi = (gioco: 'top5' | 'piatti', escluso: boolean) =>
      fianco.mossa(chiama(REGIA, 'escludi_gioco', id, gioco, escluso), regia.escludiGioco(id, gioco, escluso))
    const rimuovi = (chi: number) =>
      fianco.mossa(chiama(REGIA, 'rimuovi_partecipante', id, persone[chi]), regia.rimuoviPartecipante(id, persone[chi]!))
    const tuttaTop5 = async (...chi: number[]) => {
      await fianco.passo('avvia_top5')
      for (const n of chi) {
        await fianco.passo('scegli', persone[n])
        await fianco.passo('mostra')
      }
      expect((await fianco.uguali()).top5Finito).toBe(true)
    }
    const servi = async (quanti: number) => {
      for (let n = 0; n < quanti; n++) {
        await fianco.passo('piatto')
        await fianco.passo('svela')
      }
    }
    const righeFinali = async () => (await fianco.uguali()).finale!.righe.map((r) => [r.nome, r.puntiTop5, r.puntiGioco2])
    return { id, ospite, regia, persone, piatti, vota, letture, escludi, rimuovi, tuttaTop5, servi, righeFinali, ...fianco }
  }

  it('prima dello show Eurovision, poi l’unione fino al salvataggio', async () => {
    await db.prova(async () => {
      const s = await serata()
      const { passo } = s
      expect((await s.uguali()).azioni).toEqual(['avvia_top5', 'avvia_piatti'])
      expect(await passo('avvia_finale')).toEqual({ rifiuto: 'azione_non_permessa' })
      await s.mossa(chiama(REGIA, 'imposta_punti_piatto', s.id, 15), s.regia.impostaPuntiPiatto(s.id, 15))

      await passo('avvia_piatti')
      expect(await s.vota(0, 0, 'Menta')).toBe('votazione_chiusa')
      expect(await passo('svela')).toEqual({ rifiuto: 'azione_non_permessa' })
      expect(await passo('avvia_top5')).toEqual({ rifiuto: 'azione_non_permessa' })
      await passo('piatto')
      expect(await passo('piatto')).toEqual({ rifiuto: 'azione_non_permessa' })
      await passo('svela', undefined, 1) // versione vecchia: non cambia nulla
      await passo('svela')
      await passo('indietro')
      await passo('indietro')
      await passo('piatto')
      await passo('svela')
      // I piatti ancora da servire seguono il nuovo ordine; quello già visto resta il primo.
      const nuovo = [2, 1, 0].map((n) => s.piatti[n]!.id)
      await s.mossa(chiama(REGIA, 'ordina_piatti', s.id, nuovo), s.regia.ordinaPiatti(s.id, nuovo))
      await passo('piatto')
      await passo('ricomincia')
      await s.servi(2)
      expect(await s.letture()).toBe(0)
      await s.servi(1)
      expect(await s.letture()).toBe(3)
      const finiti = await s.uguali()
      expect(finiti).toMatchObject({ fase: 'piatti', piattiFinito: true, azioni: ['avvia_top5', 'indietro'] })
      expect(finiti.piatti!.classifica.map((r) => [r.posto, r.nome, r.punti])).toEqual([[1, 'Dario', 45], [2, 'Carla', 30], [3, 'Anna', 15]])
      await passo('indietro')
      expect(await s.letture()).toBe(0)
      await passo('svela')

      await s.tuttaTop5(1, 4, 2, 0)
      expect(await s.salva()).toBe('show_non_finito')
      await passo('avvia_finale')
      expect(await passo('ricomincia')).toEqual({ rifiuto: 'azione_non_permessa' })
      await passo('prossimo')
      await passo('prossimo')
      await passo('indietro')
      await passo('prossimo')
      await passo('ricomincia')
      await passo('prossimo')
      expect(await s.escludi('piatti', true)).toBe('show_iniziato')
      expect(await s.rimuovi(2)).toBe('show_iniziato')
      expect(await s.salva()).toBe('show_non_finito')
      // Rinominata a metà, chi è già unito resta quello.
      await s.mossa(chiama(REGIA, 'rinomina_persona', s.persone[3], 'Abele'), s.regia.rinominaPersona(s.persone[3]!, 'Abele'))
      for (let n = 0; n < 3; n++) await passo('prossimo')
      expect(await passo('prossimo')).toEqual({ rifiuto: 'azione_non_permessa' })
      expect(await s.righeFinali()).toEqual([['Anna', 52, 15], ['Abele', 0, 45], ['Carla', 12, 30], ['Elsa', 0, 0]])

      expect(await s.salva()).toBeNull()
      const righe = await s.risultatiUguali(5)
      expect(righe.find((r) => r.persona === s.persone[1])).toMatchObject({ punti_top5: 12, totale: null, posto: null })
      await s.uguali()
      expect(await s.letture()).toBe(3)
    })
  })

  it('chi non gioca resta nella top 7 ma non nei piatti né nella serata', async () => {
    await db.prova(async () => {
      const s = await serata()
      const fuori = (chi: number, no: boolean) =>
        s.mossa(chiama(REGIA, 'imposta_fuori_piatti', s.id, s.persone[chi], no), s.regia.impostaFuoriPiatti(s.id, s.persone[chi]!, no))
      expect(await fuori(2, true)).toBeNull()
      expect(await fuori(0, true)).toBeNull()
      expect(await s.vota(2, 0, 'Menta')).toBe('fuori_dal_gioco')
      expect(await fuori(0, false)).toBeNull()
      expect(await s.regia.statoSerata(s.id)).toEqual(await chiama(REGIA, 'stato_serata', s.id))

      await s.passo('avvia_piatti')
      expect(await fuori(2, false)).toBe('show_iniziato')
      await s.servi(3)
      expect((await s.uguali()).piatti!.classifica.map((r) => r.nome)).toEqual(['Dario', 'Anna'])
      await s.tuttaTop5(1, 4, 2, 0)
      await s.passo('avvia_finale')
      for (let n = 0; n < 3; n++) await s.passo('prossimo')
      expect((await s.righeFinali()).map((r) => r[0])).not.toContain('Carla')
      expect(await s.salva()).toBeNull()
      const righe = await s.risultatiUguali(5)
      expect(righe.find((r) => r.persona === s.persone[2]))
        .toMatchObject({ presente: true, punti_top5: 12, punti_gioco2: null, totale: null, posto: null })
    })
  })

  it('dopo lo show Eurovision, poi spenti: si torna alla top 7 e si salva', async () => {
    await db.prova(async () => {
      const s = await serata()
      const { passo } = s
      // Spento e riacceso: le risposte restano e il voto si riapre.
      await s.escludi('piatti', true)
      expect(await s.vota(0, 0, 'Menta')).toBe('votazione_chiusa')
      await s.escludi('piatti', false)
      expect(await s.vota(0, 0, 'Menta')).toBeUndefined()

      await s.tuttaTop5(1, 2, 4, 0)
      await passo('avvia_piatti')
      await s.servi(1)
      await passo('piatto')
      expect(await s.escludi('piatti', true)).toBeNull()
      expect(await s.uguali()).toMatchObject({ fase: 'top5', azioni: ['indietro'] })
      await passo('indietro')
      // Due giochi a metà insieme non possono stare.
      expect(await s.escludi('piatti', false)).toBe('show_iniziato')
      await passo('mostra')
      expect(await s.escludi('piatti', false)).toBeNull()
      expect((await s.uguali()).azioni).toEqual(['svela', 'indietro', 'ricomincia'])
      expect(await s.rimuovi(2)).toBeNull()
      await passo('svela')
      await s.servi(2)
      expect((await s.uguali()).azioni).toEqual(['avvia_finale', 'indietro'])

      // Senza l'Eurovision contano i soli piatti.
      await s.escludi('top5', true)
      await passo('avvia_finale')
      await passo('prossimo')
      await passo('indietro')
      await passo('indietro')
      await s.escludi('top5', false)

      await s.escludi('piatti', true)
      expect(await s.uguali()).toMatchObject({ fase: 'top5', top5Finito: true, piattiFinito: true })
      expect(await s.salva()).toBeNull()
      const righe = await s.risultatiUguali(4)
      expect(righe.every((r) => (r as { totale?: number | null }).totale === null)).toBe(true)
      await s.uguali()
      expect(await passo('indietro')).toEqual({ rifiuto: 'edizione_conclusa' })
    })
  })

  it('con la top 7 esclusa la serata finisce con l’unione dei soli piatti', async () => {
    await db.prova(async () => {
      const s = await serata()
      await s.escludi('top5', true)
      await s.passo('avvia_piatti')
      await s.servi(3)
      await s.passo('avvia_finale')
      for (let n = 0; n < 3; n++) await s.passo('prossimo')
      expect(await s.righeFinali()).toEqual([['Dario', null, 3], ['Carla', null, 2], ['Anna', null, 1]])
      expect(await s.salva()).toBeNull()
      await s.risultatiUguali(5)
      await s.uguali()
    })
  })
})
