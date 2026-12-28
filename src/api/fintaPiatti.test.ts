import { describe, expect, it } from 'vitest'
import { apiFinta, edizioneFinta, type StatoFinto } from './finta'
import { regiaFinta } from './fintaRegia'
import { scenario } from './scenari'
import type { Api, RigaPiatto } from './tipi'

const ED = 'ed-2027'
const riga = (ordine: number, altro: Partial<RigaPiatto> = {}): RigaPiatto => ({
  ordine, nome: `Piatto ${ordine}`, ingredienti: ['Farina', 'Uova'], allergeni: 'glutine, uova',
  misterioso: 'Cannella', sbagliate: ['Zenzero', 'Curry', 'Menta', 'Anice'], ...altro,
})
const rifiuta = (cosa: Promise<unknown>, codice: string) => expect(cosa).rejects.toMatchObject({ codice })

/** Pina è alla festa, Gino segue da casa; c'è solo il gioco, con tre piatti. */
async function festa(io = 'pina', stato: Partial<StatoFinto> = {}) {
  const ospite = apiFinta({
    io, regiaDentro: true,
    edizioni: [edizioneFinta({ top5_esclusa: true, piatti_esclusa: false, piatti_aperta: true })],
    persone: ['pina', 'gino'].map((id) => ({ id, nome: id, foto: null, pin: '1234' })),
    partecipazioni: ['pina', 'gino'].map((persona) =>
      ({ edizione: ED, persona, presente: persona === 'pina', top5_chiuso: false, piatti_chiuso: false })),
    ...stato,
  })
  const regia = regiaFinta(ospite)
  const piatti: string[] = []
  for (const n of [1, 2, 3]) piatti.push(await regia.salvaPiatto(ED, riga(n)))
  const opzione = async (piatto: string, testo: string) =>
    (await ospite.piatti(ED)).find((p) => p.id === piatto)!.opzioni.find((o) => o.testo === testo)!.id
  const rispondi = async (piatto: string, testo: string) => ospite.votaPiatto(piatto, await opzione(piatto, testo))
  const fai = async (...azioni: Parameters<Api['showAzione']>[2][]) => {
    for (const a of azioni) await regia.showAzione(ED, (await regia.showVista(ED)).versione, a)
  }
  return { ospite, regia, piatti: piatti as [string, string, string], opzione, rispondi, fai }
}

describe('rispondere', () => {
  it('si salva, si cambia e si toglie', async () => {
    const { ospite, regia, piatti: [p1, p2], opzione, rispondi } = await festa()
    await rispondi(p1, 'Menta')
    await rispondi(p1, 'Curry')
    await rispondi(p2, 'Anice')
    await ospite.votaPiatto(p2, null)
    expect(await ospite.mieRisposte(ED)).toEqual({ [p1]: await opzione(p1, 'Curry') })
    expect(await regia.mieRisposte(ED)).toEqual({})
    expect((await regia.statoSerata(ED)).map((s) => [s.nome, s.piatti_scelti])).toEqual([['gino', 0], ['pina', 1]])
    await rifiuta(ospite.votaPiatto(p1, await opzione(p2, 'Curry')), 'non_autorizzato')
    await rifiuta(ospite.votaPiatto('nessuno', null), 'non_autorizzato')
    await rifiuta(regia.votaPiatto(p1, null), 'non_autorizzato')
  })

  it('solo chi è alla festa, e solo finché è aperto', async () => {
    const casa = await festa('gino')
    await rifiuta(casa.rispondi(casa.piatti[0], 'Menta'), 'solo_alla_festa')
    await rifiuta(casa.ospite.votaPiatto(casa.piatti[0], null), 'solo_alla_festa')
    const { regia, piatti, rispondi } = await festa()
    await regia.impostaVotazione(ED, 'piatti', false)
    await rifiuta(rispondi(piatti[0], 'Menta'), 'votazione_chiusa')
  })

  it('l’ospite non riceve la risposta giusta prima dell’ultimo «svela»', async () => {
    const { ospite, regia, piatti, opzione, rispondi, fai } = await festa()
    const giuste = Object.fromEntries(await Promise.all(piatti.map(async (p) => [p, await opzione(p, 'Cannella')])))
    expect(JSON.stringify(await ospite.piatti(ED))).not.toContain('giusta')
    expect(await regia.soluzioni(ED)).toEqual(giuste)
    await rispondi(piatti[0], 'Cannella')
    await fai('avvia_piatti', 'piatto', 'svela', 'piatto', 'svela', 'piatto')
    expect(await ospite.soluzioni(ED)).toEqual({})
    await fai('svela')
    expect(await ospite.soluzioni(ED)).toEqual(giuste)
    await fai('indietro')
    expect(await ospite.soluzioni(ED)).toEqual({})
    expect(await regia.soluzioni(ED)).toEqual(giuste)
  })
})

describe('preparare i piatti', () => {
  it('cinque possibilità diverse, allergeni obbligatori, nessuna già visibile', async () => {
    const { regia } = await festa()
    const no = (altro: Partial<RigaPiatto>, codice = 'dati_non_validi') => rifiuta(regia.salvaPiatto(ED, riga(4, altro)), codice)
    await no({ sbagliate: ['Zenzero', 'Curry', 'Menta'] })
    await no({ sbagliate: ['Zenzero', 'Curry', 'Menta', ' cannèlla '] })
    await no({ sbagliate: ['Zenzero', 'Curry', 'Menta', ' '] })
    await no({ ingredienti: [] })
    await no({ nome: ' ' })
    await no({ allergeni: '' })
    await no({ ordine: 11 })
    await no({ ordine: 1 })
    await no({ id: 'nessuno' })
    await no({ ingredienti: ['Farina', 'MENTA'] }, 'ingrediente_gia_dichiarato')
    expect(await regia.piatti(ED)).toHaveLength(3)
  })

  it('le risposte bloccano solo il loro piatto: possibilità e giusta no, il resto sì', async () => {
    const { regia, ospite, piatti: [p1, p2], rispondi } = await festa()
    await rispondi(p1, 'Menta')
    const altre = { sbagliate: ['Zenzero', 'Curry', 'Menta', 'Aneto'] }
    const altraGiusta = { misterioso: 'Curry', sbagliate: ['Cannella', 'Zenzero', 'Menta', 'Anice'] }
    for (const cambio of [altre, altraGiusta]) {
      await rifiuta(regia.salvaPiatto(ED, riga(1, { id: p1, ...cambio })), 'piatti_gia_votati')
      expect(await regia.salvaPiatto(ED, riga(2, { id: p2, ...cambio }))).toBe(p2)
    }
    const prima = (await ospite.piatti(ED))[0]!
    await regia.salvaPiatto(ED, riga(1, { id: p1, nome: ' Torta  buona ', ingredienti: ['Latte'], allergeni: 'latte' }))
    expect((await ospite.piatti(ED))[0]).toEqual({ ...prima, nome: 'Torta buona', ingredienti: ['Latte'], allergeni: 'latte' })
    await ospite.votaPiatto(p1, null)
    await regia.salvaPiatto(ED, riga(1, { id: p1, ...altre }))
  })

  it('se cambia la sola risposta giusta le possibilità restano dov’erano', async () => {
    const { regia, piatti: [p1], opzione } = await festa()
    const prima = await regia.piatti(ED)
    await regia.salvaPiatto(ED, riga(1, { id: p1, misterioso: 'Curry', sbagliate: ['Cannella', 'Zenzero', 'Menta', 'Anice'] }))
    expect(await regia.piatti(ED)).toEqual(prima)
    expect((await regia.soluzioni(ED))[p1]).toBe(await opzione(p1, 'Curry'))
  })

  it('si riordinano, si eliminano con risposte e foto, e l’ordine non ha buchi', async () => {
    const { regia, ospite, piatti: [p1, p2, p3], rispondi } = await festa()
    const ordine = async () => (await ospite.piatti(ED)).map((p) => [p.id, p.ordine])
    for (const no of [[p1, p2], [p1, p2, p2], [p1, p2, 'altro'], [p1, p2, p3, p3]]) {
      await rifiuta(regia.ordinaPiatti(ED, no), 'dati_non_validi')
    }
    await regia.ordinaPiatti(ED, [p3, p1, p2])
    expect(await ordine()).toEqual([[p3, 1], [p1, 2], [p2, 3]])

    await rispondi(p1, 'Menta')
    const foto = await regia.caricaFotoPiatto(ED, p1, new Blob())
    expect(await ospite.collegamentoFoto('piatti', foto)).toBeTruthy()
    await regia.eliminaPiatto(p1)
    expect(await ordine()).toEqual([[p3, 1], [p2, 2]])
    expect(await ospite.mieRisposte(ED)).toEqual({})
    await rifiuta(ospite.collegamentoFoto('piatti', foto), 'sconosciuto')
    await rifiuta(regia.eliminaPiatto(p1), 'dati_non_validi')
  })

  it('la foto nuova sostituisce la vecchia; toglierla lascia il piatto senza', async () => {
    const { regia, piatti: [p1] } = await festa()
    const una = await regia.caricaFotoPiatto(ED, p1, new Blob())
    const due = await regia.caricaFotoPiatto(ED, p1, new Blob())
    expect(due).not.toBe(una)
    expect(Object.keys(regia.stato.file)).toEqual([due])
    await regia.salvaPiatto(ED, riga(1, { id: p1, nome: 'Torta' }))
    expect((await regia.piatti(ED))[0]!.immagine).toBe(due)
    await regia.togliFotoPiatto(p1)
    expect((await regia.piatti(ED))[0]!.immagine).toBeNull()
    expect(regia.stato.file).toEqual({})
    await rifiuta(regia.caricaFotoPiatto(ED, 'nessuno', new Blob()), 'dati_non_validi')
    expect(regia.stato.file).toEqual({})
  })

  it('a gioco partito restano solo testi, foto e ordine', async () => {
    const { regia, piatti: [p1, p2], rispondi, fai } = await festa()
    await regia.impostaPuntiPiatto(ED, 3)
    await rifiuta(regia.impostaPuntiPiatto(ED, 101), 'dati_non_validi')
    await rispondi(p1, 'Cannella')
    await fai('avvia_piatti')
    await rifiuta(regia.salvaPiatto(ED, riga(4)), 'show_iniziato')
    await rifiuta(regia.eliminaPiatto(p2), 'show_iniziato')
    await rifiuta(regia.impostaPuntiPiatto(ED, 1), 'show_iniziato')
    await rifiuta(regia.impostaVotazione(ED, 'piatti', true), 'show_iniziato')
    await rifiuta(regia.salvaPiatto(ED, riga(2, { id: p2, sbagliate: ['Zenzero', 'Curry', 'Menta', 'Aneto'] })), 'piatti_gia_votati')
    await regia.salvaPiatto(ED, riga(1, { id: p1, nome: 'Torta' }))
    await regia.caricaFotoPiatto(ED, p1, new Blob())
    await fai('piatto', 'svela')
    expect((await regia.showVista(ED)).piatti).toMatchObject({ nome: 'Torta', misterioso: 'Cannella', classifica: [{ punti: 3 }] })
  })

  it('senza la regia dentro non si tocca nulla', async () => {
    const { regia, ospite, piatti } = await festa()
    ospite.stato.regiaDentro = false
    await rifiuta(regia.salvaPiatto(ED, riga(4)), 'non_autorizzato')
    await rifiuta(regia.eliminaPiatto(piatti[0]), 'non_autorizzato')
    await rifiuta(regia.eliminaPiatto('nessuno'), 'non_autorizzato')
    await rifiuta(regia.impostaPuntiPiatto(ED, 0), 'non_autorizzato')
  })
})

describe('scenari', () => {
  it.each([['showpiatti', 12, 5], ['showpiattifesta', 12, 5], ['showpiatti10', 12, 10], ['showpiatti17', 17, 5]])(
    '%s: %i ospiti e %i piatti, dal primo avvio al salvataggio', async (nome, ospiti, piatti) => {
      localStorage.clear()
      const { regia, ospite } = scenario(nome, true)
      const fai = async (azione: Parameters<Api['showAzione']>[2], chi?: string) =>
        regia.showAzione(ED, (await regia.showVista(ED)).versione, azione, chi)
      await rifiuta(fai('avvia_piatti'), 'azione_non_permessa')
      let v = await fai('avvia_top5')
      while (v.top5!.restanti.length) {
        await fai('scegli', v.top5!.restanti[0]!.id)
        v = await fai('mostra')
      }
      v = await fai('avvia_piatti')
      expect(v.piatti!.eurovision.some((r) => !r.presente)).toBe(true)
      expect(v.piatti).toMatchObject({ totale: piatti })
      expect(v.piatti!.classifica).toHaveLength(ospiti)
      while (v.azioni.includes('piatto')) {
        await fai('piatto')
        v = await fai('svela')
        expect(v.piatti!.opzioni).toHaveLength(5)
      }
      expect(new Set(v.piatti!.classifica.map((r) => r.punti)).size).toBeGreaterThan(2)
      expect(Object.keys(await ospite.soluzioni(ED))).toHaveLength(piatti)
      expect(v.piatti!.classifica.every((r) => r.presente && r.punti >= r.puntiTop5!)).toBe(true)
      await regia.salvaEdizione(ED)
      expect((await regia.risultati(ED)).filter((r) => r.posto !== null)).toHaveLength(ospiti)
    })

  it('le schermate dell’ospite e della regia', async () => {
    const { ospite } = scenario('piatti', false)
    expect(await ospite.piatti(ED)).toHaveLength(5)
    expect(Object.keys(await ospite.mieRisposte(ED))).toHaveLength(2)
    expect(await ospite.soluzioni(ED)).toEqual({})
    const [primo] = await ospite.piatti(ED)
    await ospite.votaPiatto(primo!.id, primo!.opzioni[0]!.id)

    const casa = scenario('piatticasa', false).ospite
    const [suo] = await casa.piatti(ED)
    await rifiuta(casa.votaPiatto(suo!.id, suo!.opzioni[0]!.id), 'solo_alla_festa')

    const svelati = scenario('piattisvelati', false).ospite
    expect(Object.keys(await svelati.soluzioni(ED))).toHaveLength(5)
    expect(await svelati.showVista(ED)).toMatchObject({ fase: 'piatti', piattiFinito: true })
    expect((await svelati.mieEdizioni())[0]).toMatchObject({ piatti_svelati: true, piatti_aperta: false, in_rivelazione: null })

    localStorage.clear()
    const daCasa = scenario('showpiatti', true)
    const festa = scenario('showpiattifesta', true)
    expect((await daCasa.ospite.mieEdizioni())[0]!.partecipazione!.presente).toBe(false)
    expect((await festa.ospite.mieEdizioni())[0]!.partecipazione!.presente).toBe(true)
    const io = (await festa.ospite.mioProfilo())!.id
    const quante = Object.keys(await festa.ospite.mieRisposte(ED)).length
    expect(quante).toBeGreaterThan(0)
    // Chi guarda cambia, la serata no: stessi voti e stesse risposte per tutti.
    expect(await festa.regia.statoSerata(ED)).toEqual(await daCasa.regia.statoSerata(ED))
    expect((await festa.regia.statoSerata(ED)).find((s) => s.persona === io)).toMatchObject({ presente: true, piatti_scelti: quante })

    const { regia } = scenario('regiapiatti', false)
    const piatti = await regia.piatti(ED)
    expect(piatti).toHaveLength(3)
    expect(piatti.some((p) => p.immagine) && piatti.some((p) => !p.immagine)).toBe(true)
    expect((await regia.statoSerata(ED)).some((s) => s.piatti_scelti > 0)).toBe(true)
  })
})
