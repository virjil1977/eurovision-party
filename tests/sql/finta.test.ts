import { expect, it } from 'vitest'
import { apiFinta, edizioneFinta } from '../../src/api/finta'
import { regiaFinta } from '../../src/api/fintaRegia'
import type { AzioneShow, Mini, VistaShow } from '../../src/api/tipi'
import { apriFesta, REGIA, righe, uid } from './aiuti'

// La modalità finta serve a provare lo show senza database: qui si controlla che dia le stesse viste.

const TELEFONI = [11, 12, 13, 14, 15].map(uid)
const { db, chiama, entra, canzoni, votaTop5 } = await apriFesta(TELEFONI)

it('lo show finto dà, passo per passo, le stesse viste e gli stessi rifiuti del database', async () => {
  await db.prova(async () => {
    const id = await chiama<string>(REGIA, 'crea_edizione', 2027, false)
    await chiama(REGIA, 'imposta_stato', id, 'in_corso')
    await chiama(REGIA, 'imposta_canzoni', id, righe(8))
    await chiama(REGIA, 'imposta_votazione', id, 'top5', true)
    const c = await canzoni(REGIA, id)
    // Anna 43, Bruno e Carla pari a 12, Dario 0, Elsa incompleta.
    const scelte = [[1, 2, 3, 4, 5], [1, 6, 7, 8, 2], [1, 7, 6, 8, 3], [2, 3, 4, 5, 1], [1, 2, 3]]
    const persone: string[] = []
    for (const [i, nome] of ['Anna', 'Bruno', 'Carla', 'Dario', 'Elsa'].entries()) {
      persone.push(await entra(TELEFONI[i]!, id, nome, i === 1 ? 'casa' : 'festa'))
      await votaTop5(TELEFONI[i]!, id, scelte[i]!.map((n) => c[n - 1]!))
    }

    // Bruno ha un nickname, gli altri no.
    await chiama(TELEFONI[1]!, 'imposta_nickname', 'Bru')

    const ospite = apiFinta({
      regiaDentro: true,
      io: persone[0]!,
      edizioni: [edizioneFinta({ id, top5_aperta: true })],
      persone: ['Anna', 'Bruno', 'Carla', 'Dario', 'Elsa'].map((nome, i) =>
        ({ id: persone[i]!, nome, cognome: 'Prova', nickname: i === 1 ? 'Bru' : null, foto: null, pin: '1234' })),
      partecipazioni: persone.map((persona, i) =>
        ({ edizione: id, persona, presente: i !== 1, top5_chiuso: false, piatti_chiuso: false })),
      canzoni: { [id]: righe(8).map((r, i) => ({ ...r, id: c[i]!, video: null })) },
      voti: { [id]: scelte[0]!.map((n) => c[n - 1]!) },
      votiAltrui: {
        [id]: Object.fromEntries(persone.slice(1).map((p, i) =>
          [p, [0, 1, 2, 3, 4].map((n) => c[(scelte[i + 1]![n] ?? 0) - 1] ?? null)])),
      },
    })
    const regia = regiaFinta(ospite)
    expect(await regia.statoSerata(id)).toEqual(await chiama(REGIA, 'stato_serata', id))

    const uguali = async () => {
      const vera = await chiama<VistaShow>(REGIA, 'show_vista', id)
      expect(await regia.showVista(id)).toEqual(vera)
      expect(await ospite.showVista(id)).toEqual(await chiama(TELEFONI[0]!, 'show_vista', id))
      const [e] = await db.admin<{ in_rivelazione: string | null; top5_aperta: boolean }>(
        'select in_rivelazione, top5_aperta from edizioni where id = $1', [id],
      )
      expect(regia.stato.edizioni[0]).toMatchObject(e!)
      return vera
    }
    const esito = (cosa: Promise<unknown>) =>
      cosa.catch((e: Error & { codice?: string }) => ({ rifiuto: e.codice ?? e.message }))
    const passo = async (azione: AzioneShow, persona?: string, versione?: number) => {
      const v = versione ?? (await uguali()).versione
      const vero = await esito(chiama(REGIA, 'show_azione', id, v, azione, persona ?? null))
      expect(await esito(regia.showAzione(id, v, azione, persona))).toEqual(vero)
      await uguali()
      return vero
    }
    const [anna, bruno, carla, dario, elsa] = persone as [string, string, string, string, string]

    expect(await passo('avvia_top5')).toEqual({ rifiuto: 'azione_non_permessa' })
    await chiama(REGIA, 'imposta_risultato', id, c.slice(0, 5))
    await regia.impostaRisultato(id, c.slice(0, 5))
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
    await chiama(REGIA, 'salva_edizione', id)
    await regia.salvaEdizione(id)
    expect(await regia.copiaSerata(id)).toEqual(await chiama(REGIA, 'copia_serata', id))
    const colonne = 'persona, presente, punti_top5, posto_top5, punti_gioco2, nome_gioco2, totale, posto'
    const vere = await db.admin<{ persona: string }>(`select ${colonne} from risultati where edizione = $1`, [id])
    expect(vere).toHaveLength(5)
    for (const riga of vere) expect(regia.stato.risultati[id]!.find((r) => r.persona === riga.persona)).toMatchObject(riga)
    const [salvata] = await db.admin('select stato, in_rivelazione from edizioni where id = $1', [id])
    expect(regia.stato.edizioni[0]).toMatchObject(salvata!)
    await uguali()
    expect(await passo('indietro')).toEqual({ rifiuto: 'edizione_conclusa' })
  })
})
