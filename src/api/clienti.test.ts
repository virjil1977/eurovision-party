import { beforeEach, expect, it, vi } from 'vitest'
import { collega } from './clienti'

// supabase-js vero, con la sola rete finta.
const archivio = { url: 'https://archivio.test', chiave: 'chiave' }
const sessione = {
  access_token: 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: 'u' },
}
const rete = vi.fn(async (indirizzo: string) => {
  if (indirizzo.includes('/logout')) return new Promise<Response>(() => {})
  return Response.json(indirizzo.includes('/auth/') ? sessione : { esito: 'pin_da_creare', persona: null, edizione: null })
})
vi.stubGlobal('fetch', rete)
beforeEach(() => localStorage.clear())

it("l'ospite e la regia hanno memorie separate sullo stesso telefono", async () => {
  await collega(archivio, 'ospite').entra('ABC', 'Pina', 'Finta')
  expect(Object.keys(localStorage)).toEqual(['ep-ospite'])
  const ospite = localStorage.getItem('ep-ospite')
  const regia = collega(archivio, 'regia')
  await regia.accediRegia('regia@esempio.test', 'parola')
  expect(Object.keys(localStorage).sort()).toEqual(['ep-host', 'ep-ospite'])
  await regia.esci()
  expect(Object.keys(localStorage)).toEqual(['ep-ospite'])
  expect(localStorage.getItem('ep-ospite')).toBe(ospite)
})

it("uscendo toglie l'accesso dal telefono anche se la revoca sul server non finisce mai", async () => {
  const api = collega(archivio, 'ospite')
  await api.entra('ABC', 'Pina', 'Finta')
  await api.esci()
  expect(localStorage).toHaveLength(0)
  await vi.waitFor(() => expect(rete.mock.calls.some(([indirizzo]) => indirizzo.includes('/logout'))).toBe(true))
  expect(await api.mioProfilo()).toBeNull()
})
