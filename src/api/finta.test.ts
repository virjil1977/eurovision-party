import { expect, it } from 'vitest'
import { apiFinta, edizioneFinta } from './finta'

it('a foto chiuse rifiuta prima di conservare i file, come lo spazio vero', async () => {
  const api = apiFinta({
    io: 'pina',
    persone: [{ id: 'pina', nome: 'Pina', cognome: 'Finta', foto: null, pin: '1234' }],
    edizioni: [edizioneFinta({ foto_aperte: false })],
    partecipazioni: [{ edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }],
  })
  await expect(api.caricaFoto('ed-2027', 'u', new Blob(), new Blob())).rejects.toMatchObject({ codice: 'foto_chiuse' })
  expect(api.stato.file).toEqual({})
})
