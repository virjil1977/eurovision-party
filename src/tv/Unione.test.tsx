import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFinta, edizioneFinta } from '../api/finta'
import type { RigaUnione, VistaShow } from '../api/tipi'
import { SPOSTA } from './audio/passi'
import { SOLO_PODIO } from './Podio'
import { Scena, ULTIMA_UNIONE } from './Scena'

/** Punti Eurovision e dei piatti: alla fine Lia 27, Ada 24, Gigi 21, Ugo 2. */
const PUNTI: Record<string, [number, number]> = { Ada: [21, 3], Gigi: [20, 1], Lia: [12, 15], Ugo: [0, 2] }

/** La vista con questi uniti, nell'ordine; come nel database, i punti dei piatti ci sono solo per loro. */
function vista(uniti: string[], { senzaTop5 = false } = {}): VistaShow {
  const conPunti = Object.entries(PUNTI).map(([nome, [top5, piatti]]) => {
    const unito = uniti.includes(nome)
    const puntiTop5 = senzaTop5 ? null : top5
    return { nome, unito, puntiTop5, puntiGioco2: unito ? piatti : null, punti: (puntiTop5 ?? 0) + (unito ? piatti : 0) }
  })
  const righe = conPunti.map((r): RigaUnione => ({
    ...r, id: r.nome.toLowerCase(), foto: null, presente: true,
    partenza: 1 + conPunti.filter((a) => (a.puntiTop5 ?? 0) > (r.puntiTop5 ?? 0)).length,
    posto: 1 + conPunti.filter((a) => a.punti > r.punti).length,
  })).sort((a, b) => a.posto - b.posto || a.nome.localeCompare(b.nome))
  return {
    versione: 1, fase: 'finale', azioni: [], top5Finito: true, piattiFinito: true,
    finale: { righe, corrente: uniti.at(-1)?.toLowerCase() ?? null, mancanti: righe.length - uniti.length },
  }
}
const TUTTI = ['Ugo', 'Lia', 'Gigi', 'Ada']

function apri(prima: VistaShow) {
  const api = apiFinta()
  const generale = vi.spyOn(api, 'classificaGenerale').mockResolvedValue([])
  const scena = (v: VistaShow) => <Scena api={api} edizione={edizioneFinta()} vista={v} accanto={<aside>Di fianco</aside>} />
  const { rerender } = render(scena(prima))
  return { generale, passa: (v: VistaShow) => rerender(scena(v)) }
}
const passano = async (millisecondi: number) => {
  for (let i = 0; i < millisecondi; i += 500) await act(() => vi.advanceTimersByTimeAsync(Math.min(500, millisecondi - i)))
}
const classifica = () => screen.getByRole('list', { name: 'Classifica' })
const righe = () => within(classifica()).getAllByRole('listitem')
  .sort((a, b) => Number(a.style.getPropertyValue('--n')) - Number(b.style.getPropertyValue('--n'))).map((r) => r.textContent)
const scheda = () => screen.getByRole('region', { name: 'Chi si aggiunge' })
const podio = () => screen.queryByRole('region', { name: 'Podio' })

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('comincia dalla classifica Eurovision dei presenti', () => {
  apri(vista([]))
  screen.getByRole('heading', { level: 1, name: 'La classifica della serata' })
  expect(righe()).toEqual(['1Ada21 punti', '2Gigi20 punti', '3Lia12 punti', '4Ugo0 punti'])
  expect(screen.queryByRole('region')).toBeNull()
  screen.getByText('Di fianco')
})

it('a ogni unito prima si legge la somma, poi la riga scivola al posto nuovo con la freccia', async () => {
  const { passa } = apri(vista(['Ugo']))
  expect(righe()[3]).toBe('4Ugo2 punti=Resta al 4° posto')
  const nodi = [...classifica().children]

  passa(vista(['Ugo', 'Lia']))
  within(scheda()).getByRole('heading', { level: 2, name: 'Lia' })
  expect(within(scheda()).getByText('12 + 15 = 27').getAttribute('aria-hidden')).toBe('true')
  within(scheda()).getByText('12 più 15 uguale 27')
  within(scheda()).getByText('Sale di 2 posti')
  await passano(SPOSTA - 500)
  // Una rilettura uguale, come quelle di ogni 3 secondi, non cambia nulla.
  passa(vista(['Ugo', 'Lia']))
  expect(righe()).toEqual(['1Ada21 punti', '2Gigi20 punti', '3Lia12 punti', '4Ugo2 punti=Resta al 4° posto'])
  await passano(500)
  expect(righe()).toEqual(['1Lia27 punti▲2Sale di 2 posti', '2Ada21 punti', '3Gigi20 punti', '4Ugo2 punti=Resta al 4° posto'])
  expect(classifica().querySelector('.evidenza')!.textContent).toContain('Lia')
  expect([...classifica().children]).toEqual(nodi)

  passa(vista(['Ugo', 'Lia', 'Gigi']))
  within(scheda()).getByText('Resta al 2° posto')
  await passano(SPOSTA)
  expect(righe()).toEqual(['1Lia27 punti▲2Sale di 2 posti', '2Ada21 punti', '2Gigi21 punti=Resta al 2° posto', '4Ugo2 punti=Resta al 4° posto'])
})

it('aperta a metà, e tornando indietro, è già tutto al suo posto', async () => {
  const { passa } = apri(vista(['Ugo', 'Lia']))
  const uniti = righe()
  expect(uniti[0]).toBe('1Lia27 punti▲2Sale di 2 posti')
  passa(vista(['Ugo', 'Lia', 'Gigi']))
  await passano(SPOSTA)
  passa(vista(['Ugo', 'Lia']))
  expect(righe()).toEqual(uniti)
  within(scheda()).getByRole('heading', { name: 'Lia' })
})

it('«Indietro» mentre qualcuno arriva non fa ripetere l’arrivo di chi era già unito; riandando avanti si riparte', async () => {
  const { passa } = apri(vista([]))
  passa(vista(['Ugo']))
  passa(vista(['Ugo', 'Lia']))
  passa(vista(['Ugo']))
  const conUgo = ['1Ada21 punti', '2Gigi20 punti', '3Lia12 punti', '4Ugo2 punti=Resta al 4° posto']
  expect(righe()).toEqual(conUgo)
  await passano(SPOSTA)
  expect(righe()).toEqual(conUgo)
  passa(vista(['Ugo', 'Lia']))
  expect(righe()).toEqual(conUgo)
  await passano(SPOSTA)
  expect(righe()[0]).toBe('1Lia27 punti▲2Sale di 2 posti')
})

describe('chi è a pari punti non si scambia di posto mentre si legge la somma', () => {
  const riga = (id: string, nome: string, posto: number, unito = false): RigaUnione =>
    ({ id, nome, foto: null, presente: true, posto, partenza: 1, puntiTop5: 5, puntiGioco2: unito ? 1 : null, punti: unito ? 6 : 5, unito })
  const con = (righe: RigaUnione[], corrente: string | null): VistaShow =>
    ({ ...vista([]), finale: { righe, corrente, mancanti: righe.filter((r) => !r.unito).length } })
  // Il database può ordinare i nomi in un altro modo: qui «Zoe» viene prima di «ada».
  const inizio = con([riga('z', 'Zoe', 1), riga('a', 'ada', 1), riga('b', 'bea', 1)], null)

  it('nell’ordine che dà il database', () => {
    const { passa } = apri(inizio)
    passa(con([riga('a', 'ada', 1, true), riga('z', 'Zoe', 2), riga('b', 'bea', 2)], 'a'))
    expect(righe()).toEqual(['1Zoe5 punti', '1ada5 punti', '1bea5 punti'])
  })

  it('nemmeno con chi è entrato dopo che lo schermo era aperto', () => {
    const { passa } = apri(inizio)
    passa(con([riga('z', 'Zoe', 1), riga('a', 'ada', 1), riga('c', 'aldo', 1), riga('b', 'bea', 1)], null))
    passa(con([riga('a', 'ada', 1, true), riga('z', 'Zoe', 2), riga('c', 'aldo', 2), riga('b', 'bea', 2)], 'a'))
    expect(righe()).toEqual(['1Zoe5 punti', '1ada5 punti', '1aldo5 punti', '1bea5 punti'])
  })

  it('e se l’elenco cambia mentre qualcuno arriva, il suo arrivo continua', async () => {
    const { passa } = apri(inizio)
    passa(con([riga('a', 'ada', 1, true), riga('z', 'Zoe', 2), riga('b', 'bea', 2)], 'a'))
    await passano(SPOSTA - 500)
    passa(con([riga('a', 'ada', 1, true), riga('z', 'Zoe', 2)], 'a'))
    expect(righe()).toEqual(['1Zoe5 punti', '1ada5 punti'])
    await passano(500)
    expect(righe()).toEqual(['1ada6 punti=Resta al 1° posto', '2Zoe5 punti'])
  })
})

it('la zona letta ad alta voce c’è da subito e cambia solo il contenuto', () => {
  const { passa } = apri(vista([]))
  const zona = document.querySelector('[aria-live]')!
  passa(vista(['Ugo']))
  expect(zona.textContent).toContain('0 più 2 uguale 2')
  passa(vista(['Ugo', 'Lia']))
  expect(zona.isConnected).toBe(true)
  expect(zona.textContent).toContain('12 più 15 uguale 27')
  expect(document.querySelectorAll('[aria-live]')).toHaveLength(1)
})

it('con le animazioni ridotte la riga è subito al posto nuovo', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { passa } = apri(vista(['Ugo']))
  passa(vista(['Ugo', 'Lia']))
  expect(righe()[0]).toBe('1Lia27 punti▲2Sale di 2 posti')
})

it('senza il gioco Eurovision ci sono solo i punti dei piatti', () => {
  const { passa } = apri(vista([], { senzaTop5: true }))
  expect(righe()).toEqual(['1Ada', '1Gigi', '1Lia', '1Ugo'])
  passa(vista(['Ugo'], { senzaTop5: true }))
  within(scheda()).getByText('2 punti')
  expect(scheda().textContent).not.toMatch(/\+|=|più|posto/)
  cleanup()
  apri(vista(['Ugo'], { senzaTop5: true }))
  expect(righe()).toEqual(['1Ugo2 punti', '2Ada', '2Gigi', '2Lia'])
})

it('dopo l’ultimo unito arriva il podio della serata, senza la classifica complessiva; «Indietro» lo toglie', async () => {
  const { generale, passa } = apri(vista(TUTTI.slice(0, 3)))
  passa(vista(TUTTI))
  await passano(ULTIMA_UNIONE - 500)
  within(scheda()).getByText('Scende di 1 posto')
  expect(podio()).toBeNull()
  await passano(500)
  screen.getByRole('heading', { level: 1, name: 'Vince la serata Lia!' })
  expect([...document.querySelectorAll('.gradino')].map((g) => g.textContent)).toEqual(['Ada224 punti', 'Lia127 punti', 'Gigi321 punti'])
  expect(righe()).toEqual(['4Ugo2 punti'])
  expect(screen.queryByText('Di fianco')).toBeNull()
  await passano(SOLO_PODIO + 1000)
  expect(screen.queryByRole('region', { name: 'Classifica complessiva' })).toBeNull()
  expect(generale).not.toHaveBeenCalled()

  passa(vista(TUTTI.slice(0, 3)))
  expect(podio()).toBeNull()
  within(scheda()).getByRole('heading', { name: 'Gigi' })
})

it('aperta a classifiche unite mostra subito il podio', () => {
  apri(vista(TUTTI))
  screen.getByRole('heading', { name: 'Vince la serata Lia!' })
})

it('il podio Eurovision ha ancora la classifica complessiva', async () => {
  const { righe: classificati } = vista([]).finale!
  apri({
    versione: 1, fase: 'top5', azioni: [], top5Finito: true, piattiFinito: false,
    top5: { corrente: null, classifica: classificati, restanti: [] },
  })
  await passano(500)
  screen.getByRole('heading', { name: 'Vince Ada!' })
  screen.getByRole('region', { name: 'Classifica complessiva' })
})

it('senza nessuno da unire non resta un vuoto', () => {
  apri({ ...vista([]), finale: { righe: [], corrente: null, mancanti: 0 } })
  screen.getByText('Lo show continua fra poco.')
})
