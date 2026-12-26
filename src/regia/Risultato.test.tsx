import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { Edizione } from '../api/tipi'
import { apri, avvisi, bottone, campo, ED, premi, scrivi, titolo } from './banco'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const posto = (n: number) => campo(new RegExp(`^${n}° posto`)) as unknown as HTMLSelectElement
const scegli = (n: number, canzone: string) => scrivi(new RegExp(`^${n}° posto`), canzone)
const scelte = () => [1, 2, 3, 4, 5].map((n) => posto(n).value)
const CINQUE = ['c5', 'c4', 'c3', 'c2', 'c1']
const apriRisultato = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const aperta = apri('risultato', stato, edizione)
  await titolo('Risultato della finale')
  return aperta
}

describe('risultato della finale', () => {
  it('salva i primi cinque solo quando ci sono tutti, senza doppioni', async () => {
    const { api } = await apriRisultato()
    screen.getByText(/Non è lo show/)
    CINQUE.slice(0, 4).forEach((id, i) => scegli(i + 1, id))
    expect([...posto(5).options].map((o) => o.value)).toEqual(['', 'c6', 'c1'])
    expect(bottone('Salva il risultato').disabled).toBe(true)
    screen.getByText('Manca ancora 1 posto.')
    scegli(5, 'c1')
    premi('Salva il risultato')
    await screen.findByText('Il risultato è salvato.')
    expect(api.stato.ufficiali[ED]).toEqual(CINQUE)
    expect(bottone('Salva il risultato').disabled).toBe(true)
  })

  it('mostra quello già salvato; una rilettura non copre le scelte non salvate', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: CINQUE } })
    expect(scelte()).toEqual(CINQUE)
    scegli(1, 'c6')
    screen.getByText('Non ancora salvato.')
    await act(async () => api.avvisa())
    expect(scelte()).toEqual(['c6', ...CINQUE.slice(1)])
  })

  it('a show iniziato dice come fare e tiene le scelte', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: CINQUE } })
    api.stato.edizioni[0]!.in_rivelazione = 'top5'
    scegli(1, 'c6')
    premi('Salva il risultato')
    await screen.findByText(/Lo show è già iniziato/)
    expect(posto(1).value).toBe('c6')
    expect(api.stato.ufficiali[ED]).toEqual(CINQUE)
  })

  it('a serata conclusa cambia classifica e storico: chiede conferma', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: CINQUE } }, { stato: 'conclusa' })
    scegli(1, 'c6')
    premi('Salva il risultato')
    expect(avvisi()[0]).toContain('si ricalcolano')
    expect(api.stato.ufficiali[ED]).toEqual(CINQUE)
    premi('Sì, correggi')
    await waitFor(() => expect(api.stato.ufficiali[ED]![0]).toBe('c6'))
  })

  it('senza canzoni rimanda a Prepara', async () => {
    await apriRisultato({ canzoni: {} })
    screen.getByText(/Prima servono almeno 5 canzoni/)
    expect(screen.queryByRole('button', { name: 'Salva il risultato' })).toBeNull()
  })
})
