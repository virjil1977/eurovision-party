import { describe, expect, it } from 'vitest'
import { apiFinta, edizioneFinta, type StatoFinto } from './finta'
import { regiaFinta } from './fintaRegia'

const ED = 'ed-2027'
const persona = (id: string) => ({ id, nome: id, foto: null, pin: '1234' })
const parte = (id: string, altro = {}) =>
  ({ edizione: ED, persona: id, presente: true, top5_chiuso: false, piatti_chiuso: false, ...altro })
const canzoni = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ id, ordine: i + 1, paese: id, artista: id, titolo: id, video: null }))
const crea = (stato: Partial<StatoFinto> = {}) => {
  const ospite = apiFinta({
    regiaDentro: true,
    persone: [persona('pina'), persona('gino')],
    partecipazioni: [parte('pina'), parte('gino')],
    canzoni: { [ED]: canzoni },
    votiAltrui: { [ED]: { gino: ['a', 'b', null, null, null, null, null] } },
    ...stato,
  })
  return { ospite, regia: regiaFinta(ospite) }
}
const rifiuta = (cosa: Promise<unknown>, codice: string) => expect(cosa).rejects.toMatchObject({ codice })

it("dà alla regia tutte le edizioni e lascia all'ospite le sue", async () => {
  const { ospite, regia } = crea({ io: 'pina', edizioni: [edizioneFinta(), edizioneFinta({ id: 'p', prova: true })] })
  expect((await regia.mieEdizioni()).map((e) => [e.id, e.partecipazione])).toEqual([[ED, null], ['p', null]])
  expect((await ospite.mieEdizioni()).map((e) => e.id)).toEqual([ED])
  expect(await regia.mioProfilo()).toBeNull()
})

it('uscendo dalla regia si resta ospiti', async () => {
  const { ospite, regia } = crea({ io: 'pina' })
  await regia.esci()
  expect(await regia.accessoRegia()).toBe(false)
  expect((await ospite.mioProfilo())!.id).toBe('pina')
})

describe('come il database', () => {
  it('un anno vero solo, una serata in corso sola', async () => {
    const { regia } = crea()
    await rifiuta(regia.creaEdizione(2027, false), 'anno_gia_presente')
    const prova = await regia.creaEdizione(2027, true)
    await rifiuta(regia.impostaStato(prova, 'in_corso'), 'altra_serata_in_corso')
    const { codice, codice_casa } = await regia.segreti(prova)
    expect(codice).not.toBe(codice_casa)
  })

  it('la prova si elimina con chi ha fatto solo quella, la vera no', async () => {
    const { regia } = crea({ edizioni: [edizioneFinta({ prova: true })] })
    await regia.eliminaProva(ED)
    expect(regia.stato.persone).toEqual([])
    await rifiuta(crea().regia.eliminaProva(ED), 'non_autorizzato')
  })

  it('le canzoni con id restano, e una votata non si toglie', async () => {
    const { regia } = crea()
    await rifiuta(regia.impostaCanzoni(ED, canzoni.slice(1)), 'canzone_votata')
    await regia.impostaCanzoni(ED, [...canzoni.slice(0, 7), { ordine: 8, paese: 'x', artista: 'x', titolo: 'x' }])
    expect((await regia.canzoni(ED)).slice(0, 7).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    await regia.impostaRisultato(ED, ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    await rifiuta(regia.impostaCanzoni(ED, canzoni.filter((c) => c.id !== 'e')), 'canzone_nel_risultato')
  })

  it('il video è facoltativo; se non è un codice si rifiuta tutto', async () => {
    const { regia } = crea()
    const con = (video?: string | null) => canzoni.map((c) => (c.id === 'a' ? { ...c, video } : c))
    await regia.impostaCanzoni(ED, con(' aB3_-x9ZkQ0 '))
    await rifiuta(regia.impostaCanzoni(ED, con('https://youtu.be/aB3_-x9ZkQ0')), 'dati_non_validi')
    expect((await regia.canzoni(ED)).slice(0, 2).map((c) => c.video)).toEqual(['aB3_-x9ZkQ0', null])
    await regia.impostaCanzoni(ED, con(' '))
    expect((await regia.canzoni(ED))[0]!.video).toBeNull()
  })

  it('le note non impediscono di togliere una canzone, la regia non le legge, e se ne vanno con l’ospite', async () => {
    const { ospite, regia } = crea({ io: 'pina' })
    await ospite.annotaCanzone('e', 'Allegra')
    await ospite.annotaCanzone('f', 'Lenta')
    expect(await regia.mieNote(ED)).toEqual({})
    await rifiuta(regia.annotaCanzone('e', 'x'), 'non_autorizzato')
    await regia.impostaCanzoni(ED, canzoni.slice(0, 5))
    expect(await ospite.mieNote(ED)).toEqual({ e: 'Allegra' })
    await regia.rimuoviPartecipante(ED, 'pina')
    expect(Object.values(ospite.stato.note.pina ?? {})).not.toContain('Allegra')
  })

  it('lo stato della serata dà i conteggi, senza le scelte', async () => {
    const { regia } = crea()
    const stato = await regia.statoSerata(ED)
    expect(stato.map((s) => [s.persona, s.top5_scelti])).toEqual([['gino', 2], ['pina', 0]])
    expect(JSON.stringify(stato)).not.toContain('"a"')
  })

  it('a show iniziato non si riapre il voto e non si cambia il risultato', async () => {
    const { regia } = crea({ edizioni: [edizioneFinta({ in_rivelazione: 'top5' })] })
    await rifiuta(regia.impostaVotazione(ED, 'top5', true), 'show_iniziato')
    await rifiuta(regia.impostaRisultato(ED, ['a', 'b', 'c', 'd', 'e', 'f', 'g']), 'show_iniziato')
  })

  it('riapre il voto di un ospite solo a votazione aperta e prima dello show', async () => {
    const chiuse = () => regia.stato.partecipazioni.map((p) => p.top5_chiuso)
    const { ospite, regia } = crea({
      edizioni: [edizioneFinta({ top5_aperta: true })],
      partecipazioni: [parte('pina', { top5_chiuso: true }), parte('gino', { top5_chiuso: true })],
    })
    await rifiuta(regia.riapriVoto(ED, 'nessuno', 'top5'), 'dati_non_validi')
    await rifiuta(regia.riapriVoto(ED, 'pina', 'piatti'), 'votazione_chiusa')
    await regia.riapriVoto(ED, 'pina', 'top5')
    await regia.riapriVoto(ED, 'pina', 'top5')
    expect(chiuse()).toEqual([false, true])
    const [e] = ospite.stato.edizioni
    e!.top5_aperta = false
    await rifiuta(regia.riapriVoto(ED, 'gino', 'top5'), 'votazione_chiusa')
    e!.in_rivelazione = 'top5'
    await rifiuta(regia.riapriVoto(ED, 'gino', 'top5'), 'show_iniziato')
    e!.stato = 'conclusa'
    await rifiuta(regia.riapriVoto(ED, 'gino', 'top5'), 'edizione_conclusa')
    expect(chiuse()).toEqual([false, true])
  })

  it('effetti e musica della TV si cambiano anche a serata conclusa, e lo show resta dov’era', async () => {
    const { ospite, regia } = crea({ edizioni: [edizioneFinta({ stato: 'conclusa' })] })
    const prima = await regia.showVista(ED)
    let avvisi = 0
    regia.segui(ED, () => avvisi++)
    expect((await regia.mieEdizioni())[0]).toMatchObject({ audio_effetti: true, audio_musica: true })
    await regia.impostaAudio(ED, { effetti: true, musica: false })
    expect((await regia.mieEdizioni())[0]).toMatchObject({ audio_effetti: true, audio_musica: false })
    expect(avvisi).toBe(1)
    expect((await regia.mieEdizioni())[0]).toMatchObject({ audio_voce: true, audio_lingua: 'en' })
    await regia.impostaVoce(ED, { voce: false, lingua: 'it' })
    expect((await regia.mieEdizioni())[0]).toMatchObject({ audio_musica: false, audio_voce: false, audio_lingua: 'it' })
    expect(await regia.showVista(ED)).toEqual(prima)
    ospite.stato.regiaDentro = false
    await rifiuta(regia.impostaAudio(ED, { effetti: true, musica: true }), 'non_autorizzato')
  })

  it('azzera il PIN, rinomina e rimuove', async () => {
    const { ospite, regia } = crea({ io: 'pina' })
    await rifiuta(regia.rinominaPersona('pina', ' GINO'), 'nickname_occupato')
    await rifiuta(regia.rinominaPersona('gino', 'a'.repeat(21)), 'dati_non_validi')
    await rifiuta(regia.rinominaPersona('gino', ' '), 'dati_non_validi')
    await regia.rinominaPersona('gino', ' Il  Lino ')
    expect((await regia.statoSerata(ED)).map((s) => s.nome)).toEqual(['Il Lino', 'pina'])
    await rifiuta(regia.impostaNickname('Regia'), 'non_autorizzato')
    await regia.azzeraPin('pina')
    expect(await ospite.mioProfilo()).toBeNull()
    await regia.rimuoviPartecipante(ED, 'gino')
    expect((await regia.statoSerata(ED)).map((s) => s.persona)).toEqual(['pina'])
  })
})
