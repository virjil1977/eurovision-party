import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { apri, campo, ED, PAESI, premi, scrivi, titolo, vai } from './banco'

beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2027-05-15T23:14:00Z') }))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const INGLESE: Record<string, string> = {
  Malta: 'Malta', Islanda: 'Iceland', Albania: 'Albania', Cipro: 'Cyprus', Norvegia: 'Norway', Belgio: 'Belgium', Grecia: 'Greece', Svezia: 'Sweden',
}
const pagina = (paesi: string[]) => `=== Final ===
{| class="wikitable"
! scope="col" | Country
! scope="col" | Points
! scope="col" | Place
${paesi.map((p, i) => `|-\n| {{Esc|${INGLESE[p] ?? p}|y=2027}}\n| ${300 - i}\n| ${i + 1}`).join('\n')}
|}`
const PAGINA = pagina(PAESI)
const SETTE = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const passa = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
const interruttore = () => screen.getByRole('switch', { name: 'Aggiornamento automatico' })
const fascia = () => document.querySelector('.esito.ricevuta')?.textContent
const apriRegia = async (sezione = 'risultato', stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const aperta = apri(sezione, { pagina: PAGINA, autoAcceso: { [ED]: true }, ...stato }, edizione)
  await passa(0.2)
  return aperta
}

describe('la classifica che arriva da sola', () => {
  it('da qualunque pagina: salva i primi sette alla seconda lettura uguale e lo dice in alto', async () => {
    const { api } = await apriRegia('serata', { pagina: '' })
    await passa(60)
    expect(api.stato.ufficiali[ED]).toBeUndefined()
    api.stato.pagina = PAGINA
    await passa(20)
    expect(api.stato.ufficiali[ED]).toBeUndefined()
    expect(fascia()).toBeUndefined()
    await passa(20)
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
    expect(fascia()).toMatch(/^Classifica ricevuta alle \d\d:\d\d: confrontala con la TV\. Vedi i primi 7$/)
    vai('risultato')
    await titolo('Risultato della finale')
    await screen.findByText(/^Classifica ricevuta alle \d\d:\d\d: confrontala con la TV\.$/)
    expect(fascia()).toBeUndefined()
    expect(campo(/^1° posto/).value).toBe('c1')
    screen.getByText('Il risultato è salvato.')
  })

  it('i posti compaiono da soli anche se la pagina è già aperta', async () => {
    await apriRegia()
    await passa(21)
    expect(campo(/^7° posto/).value).toBe('c7')
  })

  it('se fra le due letture la pagina cambia, ricomincia', async () => {
    const { api } = await apriRegia()
    api.stato.pagina = pagina([...PAESI].reverse())
    await passa(20)
    expect(api.stato.ufficiali[ED]).toBeUndefined()
    await passa(20)
    expect(api.stato.ufficiali[ED]).toEqual(['c8', 'c7', 'c6', 'c5', 'c4', 'c3', 'c2'])
  })

  it('chi salva a mano la spegne, e le sue scelte restano', async () => {
    const { api } = await apriRegia()
    await passa(21)
    scrivi(/^7° posto/, 'c8')
    premi('Salva il risultato')
    await passa(1)
    expect(interruttore().getAttribute('aria-checked')).toBe('false')
    screen.getByText('Spento: vale il risultato scritto qui sotto.')
    await passa(200)
    expect(api.stato.ufficiali[ED]).toEqual([...SETTE.slice(0, 6), 'c8'])
  })

  it('di partenza è spenta e non legge nulla; accesa sostituisce', async () => {
    const { api } = await apriRegia('risultato', { ufficiali: { [ED]: [...SETTE].reverse() }, autoAcceso: {} })
    const pagina = vi.spyOn(api, 'paginaFinale')
    const segreti = vi.spyOn(api, 'segreti')
    await passa(100)
    expect(pagina).not.toHaveBeenCalled()
    expect(segreti).not.toHaveBeenCalled()
    act(() => interruttore().click())
    await passa(1)
    await passa(21)
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
  })

  it('dopo averla ricevuta segue le correzioni, ma non una pagina rotta', async () => {
    const { api } = await apriRegia()
    await passa(21)
    api.stato.pagina = 'vandali'
    await passa(130)
    expect(api.stato.ufficiali[ED]).toEqual(SETTE)
    api.stato.pagina = pagina([PAESI[1]!, PAESI[0]!, ...PAESI.slice(2)])
    await passa(125)
    expect(api.stato.ufficiali[ED]).toEqual(['c2', 'c1', ...SETTE.slice(2)])
  })

  it('a show partito e a serata conclusa non c’è più', async () => {
    for (const edizione of [{ in_rivelazione: 'top5' }, { stato: 'conclusa' }] as Partial<Edizione>[]) {
      const { api, unmount } = await apriRegia('risultato', {}, edizione)
      await passa(60)
      expect(api.stato.ufficiali[ED]).toBeUndefined()
      expect(screen.queryByRole('switch')).toBeNull()
      unmount()
    }
  })

  it('dice a che punto è', async () => {
    const { api, unmount } = await apriRegia('risultato', { pagina: '' })
    screen.getByText(/^Aspetto la classifica/)
    vi.spyOn(api, 'paginaFinale').mockRejectedValueOnce(new ErroreApi('rete'))
    await passa(20)
    screen.getByText(/^Non riesco a leggere la classifica/)
    api.stato.pagina = pagina(['Italy', ...PAESI])
    await passa(20)
    screen.getByText(/nel tuo elenco non trovo Italy/)
    api.stato.pagina = PAGINA
    await passa(20)
    screen.getByText(/^Classifica trovata/)
    unmount()
    const altra = await apriRegia('risultato', {}, { stato: 'preparazione' })
    screen.getByText('Comincia quando metti la serata in corso.')
    altra.unmount()
    vi.setSystemTime(new Date('2027-05-15T18:00:00Z'))
    await apriRegia()
    screen.getByText(/^Comincia da solo la sera della finale/)
  })
})
