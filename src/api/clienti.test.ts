import { expect, it, vi } from 'vitest'
import { collega } from './clienti'

it("l'ospite e la regia hanno memorie separate sullo stesso telefono", async () => {
  const sessione = {
    access_token: 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: 'u' },
  }
  vi.stubGlobal('fetch', vi.fn(async (indirizzo: string) =>
    Response.json(indirizzo.includes('/auth/') ? sessione : { esito: 'pin_da_creare', persona: null, edizione: null })))
  const archivio = { url: 'https://archivio.test', chiave: 'chiave' }

  await collega(archivio, 'ospite').entra('ABC', 'Pina', 'Finta')
  expect(Object.keys(localStorage)).toEqual(['ep-ospite'])
  await collega(archivio, 'regia').entra('ABC', 'Pina', 'Finta')
  expect(Object.keys(localStorage).sort()).toEqual(['ep-host', 'ep-ospite'])
})
