import { describe, expect, it } from 'vitest'
import { apiFinta, edizioneFinta } from './finta'
import type { Edizione } from './tipi'

it('a foto chiuse rifiuta prima di conservare i file, come lo spazio vero', async () => {
  const api = apiFinta({
    io: 'pina',
    persone: [{ id: 'pina', nome: 'Pina', foto: null, pin: '123456' }],
    edizioni: [edizioneFinta({ foto_aperte: false })],
    partecipazioni: [{ edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }],
  })
  await expect(api.caricaFoto('ed-2027', 'u', new Blob(), new Blob())).rejects.toMatchObject({ codice: 'foto_chiuse' })
  expect(api.stato.file).toEqual({})
})

it('note, come annota_canzone', async () => {
  const canzone = (id: string) => ({ id, ordine: 1, paese: id, artista: id, titolo: id, video: null })
  const api = apiFinta({
    io: 'pina',
    persone: [{ id: 'pina', nome: 'Pina', foto: null, pin: '123456' }],
    edizioni: [edizioneFinta({ stato: 'conclusa' }), edizioneFinta({ id: 'altra' })],
    partecipazioni: [{ edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: true, piatti_chiuso: false }],
    canzoni: { 'ed-2027': [canzone('a'), canzone('b')], altra: [canzone('z')] },
  })
  await api.annotaCanzone('a', '  Bella\ndavvero ')
  await api.annotaCanzone('b', '🎤'.repeat(300))
  await expect(api.annotaCanzone('a', 'x'.repeat(301))).rejects.toMatchObject({ codice: 'dati_non_validi' })
  await expect(api.annotaCanzone('z', 'x')).rejects.toMatchObject({ codice: 'non_autorizzato' })
  expect(await api.mieNote('ed-2027')).toEqual({ a: 'Bella\ndavvero', b: '🎤'.repeat(300) })
  await api.annotaCanzone('b', ' ')
  expect(await api.mieNote('ed-2027')).toEqual({ a: 'Bella\ndavvero' })
  api.stato.io = null
  expect(await api.mieNote('ed-2027')).toEqual({})
})

describe('voto, come vota_top5 e chiudi_voto', () => {
  const ED = 'ed-2027'
  const conCanzoni = (campi: Partial<Edizione> = {}, top5_chiuso = false) => apiFinta({
    io: 'pina',
    persone: [{ id: 'pina', nome: 'Pina', foto: null, pin: '123456' }],
    edizioni: [edizioneFinta({ top5_aperta: true, ...campi })],
    partecipazioni: [{ edizione: ED, persona: 'pina', presente: true, top5_chiuso, piatti_chiuso: false }],
    canzoni: { [ED]: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ id, ordine: i + 1, paese: id, artista: id, titolo: id, video: null })) },
  })
  const rifiuta = (cosa: Promise<void>, codice: string) => expect(cosa).rejects.toMatchObject({ codice })

  it('salva, cambia e libera un posto, senza canzoni doppie', async () => {
    const api = conCanzoni()
    await api.votaTop5(ED, 1, 'a')
    await rifiuta(api.votaTop5(ED, 2, 'a'), 'canzone_gia_scelta')
    await api.votaTop5(ED, 1, null)
    await api.votaTop5(ED, 2, 'a')
    expect(await api.mioVoto(ED)).toEqual([null, 'a', null, null, null, null, null])
  })

  it('rifiuta posti e canzoni che non esistono', async () => {
    await rifiuta(conCanzoni().votaTop5(ED, 8, 'a'), 'dati_non_validi')
    await rifiuta(conCanzoni().votaTop5(ED, 1, 'z'), 'non_autorizzato')
  })

  it.each([
    ['chiusa dalla regia', { top5_aperta: false }, false, 'votazione_chiusa'],
    ['serata non in corso', { stato: 'preparazione' }, false, 'votazione_chiusa'],
    ['chiusa da me', {}, true, 'voto_gia_chiuso'],
    ['chiusa da entrambi', { top5_aperta: false }, true, 'votazione_chiusa'],
  ] as const)('%s: rifiuta voto e chiusura', async (_caso, campi, mia, codice) => {
    await rifiuta(conCanzoni(campi, mia).votaTop5(ED, 1, 'a'), codice)
    await rifiuta(conCanzoni(campi, mia).chiudiVoto(ED, 'top5'), codice)
  })

  it('si chiude solo con sette scelte', async () => {
    const api = conCanzoni()
    for (const [i, id] of ['a', 'b', 'c', 'd', 'e', 'f'].entries()) await api.votaTop5(ED, i + 1, id)
    await rifiuta(api.chiudiVoto(ED, 'top5'), 'voto_incompleto')
    await api.votaTop5(ED, 7, 'g')
    await api.chiudiVoto(ED, 'top5')
    expect(api.stato.partecipazioni[0]!.top5_chiuso).toBe(true)
  })
})

it('nickname, come entra e imposta_nickname; chi legge vede quello di adesso', async () => {
  const api = apiFinta({ persone: [{ id: 'lia', nome: 'La Lia', foto: null, pin: '123456' }] })
  const entra = async (nickname: string, pin?: string) => (await api.entra('FESTA234', nickname, pin)).esito
  const mio = async () => (await api.mioProfilo())!.nome
  for (const no of ['a'.repeat(21), ' ']) expect(await entra(no)).toBe('dati_non_validi')
  expect(await entra(' la  LIA ')).toBe('pin_richiesto')
  expect(await entra(' Pi  na ')).toBe('pin_da_creare')
  expect(await entra(' Pi  na ', '123456')).toBe('ok')
  expect(await mio()).toBe('Pi na')
  expect(await entra('pi na', '999999')).toBe('pin_errato')

  const { id } = (await api.mioProfilo())!
  api.stato.generale = [{ persona: id, nome: 'Pi na', punteggio: 1, variazione: 0, posto: 1, anni: [] }]
  for (const no of ['a'.repeat(21), '']) await expect(api.impostaNickname(no)).rejects.toMatchObject({ codice: 'dati_non_validi' })
  await expect(api.impostaNickname('la lia')).rejects.toMatchObject({ codice: 'nickname_occupato' })
  await api.impostaNickname(' Pinella ')
  expect((await api.classificaGenerale())[0]!.nome).toBe('Pinella')
  expect(await entra('Pinella', '123456')).toBe('ok')
})
