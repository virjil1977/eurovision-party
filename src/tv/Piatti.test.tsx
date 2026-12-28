import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta } from '../api/finta'
import type { Mini, RigaSerata, VistaShow } from '../api/tipi'
import { SERATA } from './audio/passi'
import { Scena, ULTIMO_PIATTO } from './Scena'

type Piatti = NonNullable<VistaShow['piatti']>
const mini = (nome: string): Mini => ({ id: nome.toLowerCase(), nome, foto: null, presente: true })
const riga = (nome: string, posto: number, punti: number, puntiTop5 = punti): RigaSerata => ({ ...mini(nome), posto, punti, puntiTop5 })
const OPZIONI = ['Capperi', 'Uvetta', 'Pinoli', 'Alici', 'Menta']
const PARTENZA = [riga('Ada', 1, 12), riga('Gigi', 2, 10), riga('Lia', 2, 10)]

const vista = (piatti: Partial<Piatti> = {}, altro: Partial<VistaShow> = {}): VistaShow => ({
  versione: 1, fase: 'piatti', azioni: [], top5Finito: true, piattiFinito: false,
  piatti: {
    numero: 2, totale: 5, nome: 'Torta Bis', immagine: null, opzioni: OPZIONI, misterioso: null, indovinato: [],
    vale: 5, eurovision: [], classifica: PARTENZA, ...piatti,
  }, ...altro,
})
const PRIMA = ['1Ada12 punti', '2Gigi10 punti', '2Lia10 punti']
const DOPO = ['1Lia15 punti+5', '2Ada12 punti', '3Gigi10 punti']
const SVELATO = { misterioso: 'Uvetta', indovinato: [mini('Lia')], classifica: [riga('Lia', 1, 15, 10), riga('Ada', 2, 12), riga('Gigi', 3, 10)] }

function apri(prima: VistaShow) {
  const api = apiFinta({ file: { 'torta.jpg': 'https://foto/torta' } })
  const scena = (v: VistaShow) => <Scena api={api} edizione={edizioneFinta({ nome_gioco2: 'Il palato' })} vista={v} accanto={<aside>Di fianco</aside>} />
  const { rerender } = render(scena(prima))
  return { api, passa: (v: VistaShow) => rerender(scena(v)) }
}
/** A piccoli passi: in un solo act la pagina si ridisegnerebbe soltanto alla fine. */
const passano = async (millisecondi: number) => {
  for (let i = 0; i < millisecondi; i += 500) await act(() => vi.advanceTimersByTimeAsync(Math.min(500, millisecondi - i)))
}
const possibili = () => within(screen.getByRole('list', { name: 'Possibili ingredienti' })).getAllByRole('listitem')
const classifica = () => screen.getByRole('list', { name: 'Classifica' })
const righe = () => within(classifica()).getAllByRole('listitem')
  .sort((a, b) => Number(a.style.getPropertyValue('--n')) - Number(b.style.getPropertyValue('--n'))).map((r) => r.textContent)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('all’avvio', () => {
  const fuori = [{ ...riga('Gino', 1, 52), presente: false }, riga('Ada', 2, 12), riga('Mara', 3, 11), riga('Gigi', 4, 10), riga('Lia', 4, 10)]
  const avvio = vista({ numero: 0, totale: 5, nome: '', opzioni: [], eurovision: fuori })
  const top5: VistaShow = { versione: 1, fase: 'top5', azioni: [], top5Finito: true, piattiFinito: false, top5: { corrente: null, classifica: fuori, restanti: [] } }

  it('c’è tutta la classifica Eurovision, poi chi è da casa o non gioca esce e gli altri ripartono da 1', async () => {
    const { passa } = apri(top5)
    passa(avvio)
    screen.getByRole('heading', { name: 'Il palato' })
    screen.getByText('Arriva il primo piatto.')
    const intera = ['1Ginoda casa52 punti', '2Ada12 punti', '3Mara11 punti', '4Gigi10 punti', '4Lia10 punti']
    expect(righe()).toEqual(intera)
    await passano(SERATA.escono * 1000)
    expect(righe()).toEqual(intera)
    expect([...classifica().querySelectorAll('.esce')].map((r) => r.querySelector('.nome')!.textContent)).toEqual(['Gino', 'Mara'])
    await passano((SERATA.ricompone - SERATA.escono) * 1000)
    expect(righe()).toEqual(PRIMA)
  })

  it('se la regia mostra subito il primo piatto la classifica è già quella di chi gioca', () => {
    const { passa } = apri(avvio)
    passa(vista({ numero: 1, eurovision: [] }))
    expect(righe()).toEqual(PRIMA)
  })
})

it('mostra il piatto, i cinque possibili e la classifica del gioco, senza dire qual è quello giusto', () => {
  apri(vista())
  screen.getByRole('heading', { level: 1, name: 'Che cosa manca?' })
  screen.getByText('Piatto 2 di 5')
  screen.getByRole('heading', { level: 2, name: 'Torta Bis' })
  expect(possibili().map((o) => o.textContent)).toEqual(OPZIONI)
  expect(document.querySelector('.giusta, .svelate')).toBeNull()
  expect(document.body.textContent).not.toContain('indovinato')
  expect(righe()).toEqual(PRIMA)
  screen.getByText('Di fianco')
})

it('senza foto al suo posto c’è uno spazio con il nome; con la foto la mostra e non la richiede a ogni rilettura', async () => {
  const { api, passa } = apri(vista())
  expect(document.querySelector('span.foto-piatto')!.textContent).toBe('Torta Bis')
  const collegamento = vi.spyOn(api, 'collegamentoFoto')
  passa(vista({ immagine: 'torta.jpg' }))
  await passano(0)
  await act(async () => {})
  expect(document.querySelector('img.foto-piatto')!.getAttribute('src')).toBe('https://foto/torta')
  passa(vista({ immagine: 'torta.jpg' }))
  await act(async () => {})
  expect(collegamento).toHaveBeenCalledOnce()
})

it('svelato: il giusto ha il segno, gli altri si spengono, sotto c’è chi l’ha indovinato; poi i punti arrivano in classifica', async () => {
  const { passa } = apri(vista())
  const nodi = [...classifica().children]
  passa(vista(SVELATO))
  expect(possibili().map((o) => o.textContent)).toEqual(['Capperi', '✓Uvetta (quello giusto)', 'Pinoli', 'Alici', 'Menta'])
  expect(possibili().map((o) => o.className)).toEqual(['', 'giusta', '', '', ''])
  screen.getByText("L'hanno indovinato:")
  expect(within(screen.getByRole('list', { name: "Chi l'ha indovinato" })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Lia'])
  expect(righe()).toEqual(PRIMA)
  await passano(SERATA.somma * 1000 - 500)
  expect(righe()).toEqual(PRIMA)
  await passano(500)
  expect(righe()).toEqual(DOPO)
  expect([...classifica().querySelectorAll('.prende')].map((r) => r.querySelector('.nome')!.textContent)).toEqual(['Lia'])
  // Nella pagina l'ordine resta fermo: a muovere le righe è il CSS.
  expect([...classifica().children]).toEqual(nodi)
  // Al piatto dopo la classifica resta così, senza più premi.
  passa(vista({ numero: 3, classifica: SVELATO.classifica }))
  expect(righe()).toEqual(DOPO.map((r) => r.replace('+5', '')))
})

it('aperta a ingrediente svelato ha già i punti al loro posto', () => {
  apri(vista(SVELATO))
  expect(righe()).toEqual(DOPO)
})

it('se nessuno l’ha indovinato lo dice', () => {
  apri(vista({ ...SVELATO, indovinato: [] }))
  screen.getByText("Nessuno l'ha indovinato!")
})

describe('la premiazione', () => {
  const FINALE = [riga('Lia', 1, 15, 10), riga('Ada', 2, 12), riga('Gigi', 3, 10), riga('Mara', 4, 9, 4), riga('Ugo', 5, 0)]
  const finita = vista({ ...SVELATO, numero: 5, classifica: FINALE }, { piattiFinito: true })
  const uscite = () => [...document.querySelectorAll('.esce .nome')].map((n) => n.textContent)
  const gradini = () => [...document.querySelectorAll('.gradino')].map((g) => [g.querySelector('.numero')!.textContent, g.querySelector('.nome')!.textContent])

  it('resta la soluzione, poi la classifica con i due giochi; escono dall’ultimo al quarto e chi resta va sul podio fra i coriandoli', async () => {
    const { passa } = apri(vista({ numero: 5 }))
    passa(finita)
    await passano(ULTIMO_PIATTO - 500)
    screen.getByText('Piatto 5 di 5')
    await passano(500)
    screen.getByRole('heading', { level: 1, name: 'La classifica della serata' })
    expect(righe()).toEqual([
      ['1Lia', 10, 5, 15], ['2Ada', 12, 0, 12], ['3Gigi', 10, 0, 10], ['4Mara', 4, 5, 9], ['5Ugo', 0, 0, 0],
    ].map(([chi, eurovision, gioco, totale]) => `${chi}Eurovision ${eurovision}Il palato ${gioco}${totale} punti`))
    expect([...document.querySelectorAll('.intestazioni span')].map((c) => c.textContent)).toEqual(['Eurovision', 'Il palato', 'Totale'])
    expect(screen.queryByText('Di fianco')).toBeNull()
    await passano(SERATA.lettura * 1000 - 500)
    expect(uscite()).toEqual([])
    await passano(500)
    expect(uscite()).toEqual(['Ugo'])
    await passano(1000)
    expect(uscite().sort()).toEqual(['Mara', 'Ugo'])
    expect(document.querySelector('.podio')).toBeNull()
    await passano(2000)
    screen.getByRole('heading', { name: 'Vince la serata Lia!' })
    expect(gradini()).toEqual([['2', 'Ada'], ['1', 'Lia'], ['3', 'Gigi']])
    expect(document.querySelectorAll('.coriandoli i').length).toBeGreaterThan(50)
    passa(vista({ numero: 5 }))
    screen.getByText('Piatto 5 di 5')
  })

  it('senza l’Eurovision c’è il solo totale', async () => {
    const { passa } = apri(vista({ numero: 5 }))
    passa(vista({ ...SVELATO, numero: 5, classifica: [{ ...riga('Ada', 1, 2), puntiTop5: null }] }, { piattiFinito: true }))
    await passano(ULTIMO_PIATTO)
    expect(righe()).toEqual(['1Ada2 punti'])
    expect(document.querySelector('.intestazioni')).toBeNull()
  })

  it('aperta a gioco finito c’è subito il podio, pari merito compresi, senza coriandoli', () => {
    apri(vista({ classifica: [riga('Ada', 1, 2), riga('Lia', 1, 2), riga('Gigi', 3, 0)] }, { piattiFinito: true }))
    screen.getByRole('heading', { name: 'Vincono la serata a pari merito Ada e Lia!' })
    expect(document.querySelector('.coriandoli')).toBeNull()
  })

  it('se dalla serata sono stati tolti tutti non resta un vuoto', () => {
    apri(vista({ classifica: [] }, { piattiFinito: true }))
    screen.getByText('Grazie a tutti!')
  })
})

it('spento il gioco dopo lo show Eurovision, torna subito il podio', () => {
  const { passa } = apri(vista(SVELATO, { piattiFinito: true, top5Finito: true }))
  passa({
    versione: 2, fase: 'top5', azioni: [], top5Finito: true, piattiFinito: true,
    top5: { corrente: null, classifica: [riga('Ada', 1, 43)], restanti: [] },
  })
  screen.getByRole('heading', { name: 'Vince Ada!' })
  screen.getByRole('region', { name: 'Podio' })
})
