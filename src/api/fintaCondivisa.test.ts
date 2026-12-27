import { beforeEach, expect, it } from 'vitest'
import { apiFinta, edizioneFinta } from './finta'
import { condividi } from './fintaCondivisa'
import { regiaFinta } from './fintaRegia'

const ED = 'ed-2027'

function scheda() {
  const api = apiFinta({ regiaDentro: true, edizioni: [edizioneFinta({ stato: 'preparazione' })] })
  const regia = regiaFinta(api)
  condividi('prova', api, [regia], false)
  return { api, regia }
}

beforeEach(() => localStorage.clear())

it('una scheda che legge soltanto non rimette al suo posto lo stato vecchio', async () => {
  const telecomando = scheda()
  const tv = scheda()
  await telecomando.regia.impostaStato(ED, 'in_corso')
  const dopo = localStorage.getItem('ep-finta-prova')
  // L'avviso alla TV non è ancora arrivato, e la TV finisce una lettura.
  await tv.regia.mieEdizioni()
  expect(localStorage.getItem('ep-finta-prova')).toBe(dopo)
})

it('piatti e risposte passano da una scheda all’altra, senza id ripetuti', async () => {
  const pina = { edizione: ED, persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }
  const apri = () => {
    const api = apiFinta({
      io: 'pina', regiaDentro: true, partecipazioni: [pina],
      persone: [{ id: 'pina', nome: 'Pina', foto: null, pin: '1234' }],
      edizioni: [edizioneFinta({ piatti_esclusa: false, piatti_aperta: true })],
    })
    const regia = regiaFinta(api)
    condividi('piatti', api, [api, regia], false)
    return { api, regia }
  }
  const riga = (ordine: number) => ({
    ordine, nome: `Piatto ${ordine}`, ingredienti: ['Uova'], allergeni: 'uova',
    misterioso: 'Curry', sbagliate: ['Menta', 'Aneto', 'Anice', 'Timo'],
  })
  /** L'avviso del browser, che qui non parte da solo. */
  const avvisa = () => window.dispatchEvent(new StorageEvent('storage', {
    key: 'ep-finta-piatti', newValue: localStorage.getItem('ep-finta-piatti'),
  }))
  const regia = apri()
  const telefono = apri()
  const primo = await regia.regia.salvaPiatto(ED, riga(1))
  avvisa()
  const [piatto] = await telefono.api.piatti(ED)
  expect(piatto!.id).toBe(primo)
  await telefono.api.votaPiatto(primo, piatto!.opzioni[0]!.id)
  avvisa()
  expect((await regia.regia.statoSerata(ED))[0]!.piatti_scelti).toBe(1)
  // Una scheda appena aperta conta da capo: i suoi piatti non devono coprire quelli delle altre.
  const altra = apri()
  expect(await altra.regia.salvaPiatto(ED, riga(2))).not.toBe(primo)
  expect(await altra.regia.piatti(ED)).toHaveLength(2)
})
