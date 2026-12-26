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
