import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import type { Risultato } from '../api/tipi'
import { ErroreApi } from '../lib/errori'

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/storico')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const PINA = { id: 'pina', nome: 'Pina', foto: null, pin: '123456' }
const partecipa = (anno: number) =>
  ({ edizione: `ed-${anno}`, persona: 'pina', presente: true, top5_chiuso: true, piatti_chiuso: false })
const edizione = (anno: number, altro = {}) => edizioneFinta({ id: `ed-${anno}`, anno, stato: 'conclusa', ...altro })
const canzoni = ['Italia', 'Svezia', 'Cipro', 'Grecia', 'Irlanda', 'Norvegia', 'Malta'].map((paese, i) =>
  ({ id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista ${i + 1}`, titolo: `Titolo ${i + 1}`, video: null }))
const riga = (nome: string, punti: number | null, posto: number | null): Risultato => ({
  persona: nome.toLowerCase(), nome, foto: null, presente: true, punti_top5: punti, posto_top5: posto,
  punti_gioco2: null, nome_gioco2: null, totale: null, posto: null,
})
const FINALE = {
  canzoni: { 'ed-2027': canzoni },
  ufficiali: { 'ed-2027': ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'] },
  voti: { 'ed-2027': ['c1', 'c3', 'c6', 'c4', 'c2', 'c7', 'c5'] },
  risultati: { 'ed-2027': [riga('Ugo', null, null), riga('Lia', 12, 3), riga('Pina', 20, 1), riga('Ada', 20, 1)] },
}

async function apri(stato: Partial<StatoFinto> = {}) {
  const api = apiFinta({
    io: 'pina', persone: [{ ...PINA }], edizioni: [edizione(2027)], partecipazioni: [partecipa(2027)], ...FINALE, ...stato,
  })
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'Lo storico' })
  return { api, ...pagina }
}
const anni = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const righe = (nome: string) =>
  within(screen.getByRole('list', { name: nome })).getAllByRole('listitem').map((r) => r.textContent!.replace(/\s+/g, ' ').trim())

it('elenca solo i miei anni conclusi, dal più recente; mai le prove', async () => {
  await apri({
    edizioni: [
      edizione(2025), edizione(2026), edizione(2027), edizione(2028, { prova: true }), edizione(2029, { stato: 'in_corso' }),
    ],
    partecipazioni: [2025, 2027, 2028, 2029].map(partecipa),
  })
  expect(anni()).toEqual(['2027', '2025'])
})

it.each([
  ['nessuna edizione conclusa', [edizione(2027, { stato: 'in_corso' })]],
  ['solo una prova conclusa', [edizione(2027, { prova: true })]],
])('%s: dice quando si riempie', async (_caso, edizioni) => {
  await apri({ edizioni })
  screen.getByText('Lo storico si riempie dopo la prima serata.')
  expect(anni()).toEqual([])
})

it('ha il podio Eurovision con i punti e i pari merito, senza chi non è in classifica', async () => {
  await apri()
  await screen.findByRole('list', { name: 'Podio Eurovision' })
  expect(righe('Podio Eurovision')).toEqual(['1°Ada20 punti', '1°Pinatu20 punti', '3°Lia12 punti'])
  // Senza il Gioco della serata non se ne parla.
  expect(document.body.textContent).not.toMatch(/podio della serata|ingrediente|piatti/i)
})

it('mostra il risultato ufficiale e quali miei pronostici erano giusti', async () => {
  await apri()
  await screen.findByRole('list', { name: 'Il risultato ufficiale' })
  expect(righe('Il risultato ufficiale')).toEqual([
    '1ItaliaArtista 1, Titolo 1Indovinato: 12 punti', '2SveziaArtista 2, Titolo 2Avevi scelto: Cipro',
    '3CiproArtista 3, Titolo 3Avevi scelto: Norvegia', '4GreciaArtista 4, Titolo 4Indovinato: 7 punti',
    '5IrlandaArtista 5, Titolo 5Avevi scelto: Svezia', '6NorvegiaArtista 6, Titolo 6Avevi scelto: Malta',
    '7MaltaArtista 7, Titolo 7Avevi scelto: Irlanda',
  ])
  screen.getByText('Hai indovinato 2 posti su 7: 20 punti, 1° posto.')
})

it.each([
  ['voto incompleto', ['c1', null, null, null, null, null, null], 'Il tuo voto non era completo: non è entrato in classifica.', '1ItaliaArtista 1, Titolo 1Indovinato, ma senza punti'],
  ['nessun voto', undefined, 'Quell’anno non avevi votato.', '1ItaliaArtista 1, Titolo 1'],
])('%s: lo dice, e non inventa punti', async (_caso, voto, testo, prima) => {
  await apri({ voti: voto ? { 'ed-2027': voto } : {}, risultati: { 'ed-2027': [riga('Pina', null, null), riga('Lia', 12, 1)] } })
  await screen.findByText(testo)
  expect(righe('Il risultato ufficiale')[0]).toBe(prima)
})

describe('con il Gioco della serata', () => {
  const conPiatti = (r: Risultato, piatti: number | null, posto: number | null): Risultato => ({
    ...r, nome_gioco2: 'Ingrediente misterioso', punti_gioco2: piatti, posto, totale: piatti === null ? null : (r.punti_top5 ?? 0) + piatti,
  })
  const acceso = { piatti_esclusa: false }
  const titoli = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

  it('dopo il podio Eurovision c’è quello della serata, con i punti dei due giochi; chi era da casa è solo nel primo', async () => {
    await apri({
      edizioni: [edizione(2027, acceso)],
      risultati: { 'ed-2027': [
        conPiatti(riga('Ugo', 0, null), 12, 4), conPiatti(riga('Lia', 12, 3), 1, 3), conPiatti({ ...riga('Gino', 43, 1), presente: false }, null, null),
        conPiatti(riga('Pina', 20, 2), 0, 1), conPiatti(riga('Ada', 9, 4), 11, 1),
      ] },
    })
    await screen.findByRole('list', { name: 'Podio della serata' })
    expect(titoli()).toEqual(['Podio Eurovision', 'Podio della serata', 'Il risultato ufficiale', 'Le foto'])
    expect(righe('Podio della serata')).toEqual([
      '1°Ada20 puntiEurovision 9 · Ingrediente misterioso 11', '1°Pinatu20 puntiEurovision 20 · Ingrediente misterioso 0',
      '3°Lia13 puntiEurovision 12 · Ingrediente misterioso 1', '4°Ugo12 puntiEurovision 0 · Ingrediente misterioso 12',
    ])
    expect(righe('Podio Eurovision')).toEqual(['1°Gino43 punti', '2°Pinatu20 punti', '3°Lia12 punti', '4°Ada9 punti'])
  })

  it.each([
    ['senza voti', {}],
    ['con i voti dati prima di spegnerlo', FINALE.voti],
  ])('senza il gioco Eurovision c’è solo il podio della serata, e del voto non si parla: %s', async (_caso, voti) => {
    await apri({
      edizioni: [edizione(2027, { ...acceso, top5_esclusa: true })], voti,
      risultati: { 'ed-2027': [conPiatti(riga('Pina', null, null), 1, 2), conPiatti(riga('Lia', null, null), 5, 1)] },
    })
    await screen.findByRole('list', { name: 'Podio della serata' })
    expect(titoli()).toEqual(['Podio della serata', 'Il risultato ufficiale', 'Le foto'])
    expect(righe('Podio della serata')).toEqual(['1°Lia5 puntiIngrediente misterioso 5', '2°Pinatu1 puntoIngrediente misterioso 1'])
    expect(righe('Il risultato ufficiale')[0]).toBe('1ItaliaArtista 1, Titolo 1')
    expect(screen.getByRole('main').textContent).not.toMatch(/voto|votato|indovinat|scelto/i)
  })
})

it('l’ultimo anno è aperto; gli altri si leggono solo aprendoli, e restano aperti alle riletture', async () => {
  const api = apiFinta({
    io: 'pina', persone: [{ ...PINA }], ...FINALE,
    edizioni: [edizione(2026), edizione(2027), edizione(2028, { stato: 'in_corso' })], partecipazioni: [2026, 2027, 2028].map(partecipa),
    risultati: { ...FINALE.risultati, 'ed-2026': [riga('Lia', 43, 1)] },
  })
  const legge = vi.spyOn(api, 'risultati')
  render(<App api={api} />)
  await screen.findByRole('list', { name: 'Podio Eurovision' })
  expect(legge.mock.calls).toEqual([['ed-2027']])
  const altro = screen.getByRole('button', { name: '2026' })
  expect(altro.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(altro)
  await screen.findByText('43 punti')
  await act(async () => api.avvisa())
  screen.getByText('43 punti')
  expect(altro.getAttribute('aria-expanded')).toBe('true')
  // Un anno concluso non si rilegge a ogni avviso della serata.
  expect(legge).toHaveBeenCalledTimes(2)
  fireEvent.click(altro)
  expect(screen.queryByText('43 punti')).toBeNull()
})

it('salvata la serata, il suo anno compare da solo', async () => {
  const { api } = await apri({ edizioni: [edizione(2027, { stato: 'in_corso' })] })
  expect(anni()).toEqual([])
  api.stato.edizioni[0]!.stato = 'conclusa'
  await act(async () => api.avvisa())
  await screen.findByRole('list', { name: 'Podio Eurovision' })
  expect(anni()).toEqual(['2027'])
})

it('ha le foto di quell’anno, con la grande solo al tocco', async () => {
  const foto = { id: 'f', autore: 'lia', percorso: 'f.jpg', miniatura: 'f_m.jpg', creata: '2027-05-15T19:40:00Z' }
  const { api } = await apri({ foto: { 'ed-2027': [foto] }, file: { 'f.jpg': 'https://foto/f.jpg', 'f_m.jpg': 'https://foto/f_m.jpg' } })
  const collega = vi.spyOn(api, 'collegamentoFoto')
  await screen.findByRole('button', { name: /^Apri la foto del 15 maggio/ })
  expect(collega.mock.calls.map(([, percorso]) => percorso)).not.toContain('f.jpg')
})

it('se un anno non si legge lo dice lì e fa riprovare', async () => {
  const api = apiFinta({ io: 'pina', persone: [{ ...PINA }], edizioni: [edizione(2027)], partecipazioni: [partecipa(2027)], ...FINALE })
  vi.spyOn(api, 'risultati').mockRejectedValueOnce(new ErroreApi('rete'))
  render(<App api={api} />)
  expect((await screen.findByRole('alert')).textContent).toBe('Manca il collegamento. Controlla la rete e riprova.')
  fireEvent.click(screen.getByRole('button', { name: 'Riprova' }))
  await waitFor(() => expect(righe('Podio Eurovision')).toHaveLength(3))
})
