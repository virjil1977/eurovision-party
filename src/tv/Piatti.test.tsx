import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta } from '../api/finta'
import type { InClassifica, Mini, VistaShow } from '../api/tipi'
import { CLASSIFICA_PIATTI, Scena, ULTIMO_PIATTO } from './Scena'

type Piatti = NonNullable<VistaShow['piatti']>
const mini = (nome: string): Mini => ({ id: nome.toLowerCase(), nome, foto: null, presente: true })
const riga = (nome: string, posto: number, punti: number): InClassifica => ({ ...mini(nome), posto, punti })
const OPZIONI = ['Capperi', 'Uvetta', 'Pinoli', 'Alici', 'Menta']
const PARTENZA = [riga('Ada', 1, 0), riga('Gigi', 1, 0), riga('Lia', 1, 0)]

const vista = (piatti: Partial<Piatti> = {}, altro: Partial<VistaShow> = {}): VistaShow => ({
  versione: 1, fase: 'piatti', azioni: [], top5Finito: false, piattiFinito: false,
  piatti: {
    numero: 2, totale: 5, nome: 'Torta Bis', immagine: null, opzioni: OPZIONI, misterioso: null, indovinato: [],
    classifica: PARTENZA, ...piatti,
  }, ...altro,
})
const SVELATO = { misterioso: 'Uvetta', indovinato: [mini('Lia')], classifica: [riga('Lia', 1, 1), riga('Ada', 2, 0), riga('Gigi', 2, 0)] }

function apri(prima: VistaShow) {
  const api = apiFinta({ file: { 'torta.jpg': 'https://foto/torta' } })
  const scena = (v: VistaShow) => <Scena api={api} edizione={edizioneFinta()} vista={v} accanto={<aside>Di fianco</aside>} />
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

it('prima del primo piatto lo annuncia', () => {
  apri(vista({ numero: 0, nome: '', opzioni: [] }))
  screen.getByRole('heading', { name: "Indovina l'ingrediente" })
  screen.getByText('Arriva il primo piatto.')
})

it('mostra il piatto, i cinque possibili e la classifica del gioco, senza dire qual è quello giusto', () => {
  apri(vista())
  screen.getByRole('heading', { level: 1, name: 'Che cosa manca?' })
  screen.getByText('Piatto 2 di 5')
  screen.getByRole('heading', { level: 2, name: 'Torta Bis' })
  expect(possibili().map((o) => o.textContent)).toEqual(OPZIONI)
  expect(document.querySelector('.giusta, .svelate')).toBeNull()
  expect(document.body.textContent).not.toContain('indovinato')
  expect(righe()).toEqual(['1Ada0 punti', '1Gigi0 punti', '1Lia0 punti'])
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

it('svelato: il giusto ha il segno, gli altri si spengono, e sotto c’è chi l’ha indovinato', () => {
  const { passa } = apri(vista())
  const nodi = [...classifica().children]
  passa(vista(SVELATO))
  expect(possibili().map((o) => o.textContent)).toEqual(['Capperi', '✓Uvetta (quello giusto)', 'Pinoli', 'Alici', 'Menta'])
  expect(possibili().map((o) => o.className)).toEqual(['', 'giusta', '', '', ''])
  screen.getByText("L'hanno indovinato:")
  expect(within(screen.getByRole('list', { name: "Chi l'ha indovinato" })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Lia'])
  expect(righe()).toEqual(['1Lia1 punti', '2Ada0 punti', '2Gigi0 punti'])
  // Nella pagina l'ordine resta fermo: a muovere le righe è il CSS.
  expect([...classifica().children]).toEqual(nodi)
})

it('se nessuno l’ha indovinato lo dice', () => {
  apri(vista({ ...SVELATO, indovinato: [] }))
  screen.getByText("Nessuno l'ha indovinato!")
})

it('dopo l’ultimo piatto resta la soluzione, poi arriva la classifica a tutto schermo; «Indietro» la toglie', async () => {
  const { passa } = apri(vista({ numero: 5 }))
  const finita = vista({ ...SVELATO, numero: 5 }, { piattiFinito: true })
  passa(finita)
  await passano(ULTIMO_PIATTO - 500)
  screen.getByText('Piatto 5 di 5')
  await passano(500)
  screen.getByRole('heading', { level: 1, name: 'La classifica dei piatti' })
  screen.getByText('Vince Lia!')
  expect(righe()).toEqual(['1Lia1 punti', '2Ada0 punti', '2Gigi0 punti'])
  expect(screen.queryByText('Di fianco')).toBeNull()
  // Sul telefono di chi è a casa resta: è la TV a tornare all'attesa.
  await passano(CLASSIFICA_PIATTI + 5000)
  screen.getByRole('heading', { level: 1, name: 'La classifica dei piatti' })
  passa(vista({ numero: 5 }))
  screen.getByText('Piatto 5 di 5')
})

it('aperta a gioco finito mostra subito la classifica, pari merito compresi', () => {
  apri(vista({ classifica: [riga('Ada', 1, 2), riga('Lia', 1, 2), riga('Gigi', 3, 0)] }, { piattiFinito: true }))
  screen.getByRole('heading', { name: 'La classifica dei piatti' })
  screen.getByText('Vincono a pari merito Ada e Lia!')
})

it('a gioco finito, se dalla serata sono stati tolti tutti, non resta un vuoto', () => {
  apri(vista({ classifica: [] }, { piattiFinito: true }))
  screen.getByText('Lo show continua fra poco.')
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
