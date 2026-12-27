import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { Edizione } from '../api/tipi'
import { apri, avvisi, bottone, campo, ED, premi, rispostaPersa, scrivi, titolo, vai } from './banco'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const posto = (n: number) => campo(new RegExp(`^${n}° posto`)) as unknown as HTMLSelectElement
const scegli = (n: number, canzone: string) => scrivi(new RegExp(`^${n}° posto`), canzone)
const scelte = () => [1, 2, 3, 4, 5, 6, 7].map((n) => posto(n).value)
const SETTE = ['c7', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1']
const apriRisultato = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const aperta = apri('risultato', stato, edizione)
  await titolo('Risultato della finale')
  return aperta
}

describe('risultato della finale', () => {
  it('accanto a ogni posto dice quanti punti prende chi lo indovina', async () => {
    await apriRisultato()
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => posto(n).labels[0]!.textContent)).toEqual([
      '1° posto, 12 punti a chi indovina', '2° posto, 10 punti a chi indovina', '3° posto, 8 punti a chi indovina',
      '4° posto, 7 punti a chi indovina', '5° posto, 6 punti a chi indovina',
      '6° posto, 5 punti a chi indovina', '7° posto, 4 punti a chi indovina',
    ])
  })

  it('salva i primi sette solo quando ci sono tutti, senza doppioni', async () => {
    const { api } = await apriRisultato()
    screen.getByText(/Non è lo show/)
    SETTE.slice(0, 6).forEach((id, i) => scegli(i + 1, id))
    expect([...posto(7).options].map((o) => o.value)).toEqual(['', 'c1', 'c8'])
    expect(bottone('Salva il risultato').disabled).toBe(true)
    screen.getByText('Manca ancora 1 posto.')
    scegli(7, 'c1')
    premi('Salva il risultato')
    await screen.findByText('Il risultato è salvato.')
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
    expect(bottone('Salva il risultato').disabled).toBe(true)
  })

  it('mostra quello già salvato; una rilettura non copre le scelte non salvate', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: SETTE } })
    expect(scelte()).toEqual(SETTE)
    scegli(1, 'c8')
    screen.getByText('Non ancora salvato.')
    await act(async () => api.avvisa())
    expect(scelte()).toEqual(['c8', ...SETTE.slice(1)])
  })

  it('a show iniziato dice come fare e tiene le scelte', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: SETTE } })
    api.stato.edizioni[0]!.in_rivelazione = 'top5'
    scegli(1, 'c8')
    premi('Salva il risultato')
    await screen.findByText(/Lo show è già iniziato/)
    expect(posto(1).value).toBe('c8')
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
  })

  it('a serata conclusa cambia classifica e storico: chiede conferma', async () => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: SETTE } }, { stato: 'conclusa' })
    scegli(1, 'c8')
    premi('Salva il risultato')
    expect(avvisi()[0]).toContain('si ricalcolano')
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
    premi('Sì, correggi')
    await waitFor(() => expect(api.stato.ufficiali[ED]![0]).toBe('c8'))
  })

  it('senza canzoni rimanda a Prepara', async () => {
    await apriRisultato({ canzoni: {} })
    screen.getByText(/Prima servono almeno 7 canzoni/)
    expect(screen.queryByRole('button', { name: 'Salva il risultato' })).toBeNull()
  })
})

describe('bozza e risposte perse', () => {
  it('le scelte non salvate restano cambiando sezione; una canzone sparita si libera', async () => {
    const { api } = await apriRisultato()
    scegli(1, 'c8')
    scegli(2, 'c1')
    vai('serata')
    await titolo('Votazione')
    api.stato.canzoni[ED] = api.stato.canzoni[ED]!.filter((c) => c.id !== 'c8')
    vai('risultato')
    await titolo('Risultato della finale')
    expect(scelte()).toEqual(['', 'c1', '', '', '', '', ''])
  })

  it.each([
    ['in corso', 'in_corso', ['Salva il risultato']],
    ['conclusa', 'conclusa', ['Salva il risultato', 'Sì, correggi']],
  ] as const)('a serata %s, salvato con risposta persa: dice solo che è salvato', async (_c, stato, passi) => {
    const { api } = await apriRisultato({ ufficiali: { [ED]: SETTE } }, { stato })
    scegli(1, 'c8')
    rispostaPersa(api, 'impostaRisultato')
    passi.forEach(premi)
    await screen.findByText('Il risultato è salvato.')
    await waitFor(() => bottone('Salva il risultato'))
    expect(avvisi()).toEqual([])
    expect(scelte()[0]).toBe('c8')
  })
})
