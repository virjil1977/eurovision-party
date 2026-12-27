import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { edizioneFinta } from '../api/finta'
import { apri, campo, CANZONI, ED, parte, persona, premi, PROVA, scrivi, titolo } from './banco'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const TITOLI = [
  ['prepara', 'Prepara'], ['serata', 'Votazione'], ['risultato', 'Risultato della finale'], ['show', 'Show'], ['dopo', 'Dopo'],
] as const
const manda = () => screen.getByRole('link', { name: 'Manda su WhatsApp' }) as HTMLAnchorElement
const ospiti = () => screen.getByRole('link', { name: 'Vai alla pagina degli ospiti' }) as HTMLAnchorElement
const segui = (link: HTMLAnchorElement) => act(async () => link.click())
const torna = () => act(async () => {
  location.hash = '#/regia/risultato'
})

describe('regia sul cellulare', () => {
  it.each(TITOLI)('in %s manda su WhatsApp il solo indirizzo della regia', async (sezione, nome) => {
    apri(sezione)
    await titolo(nome)
    const scheda = within(screen.getByRole('region', { name: 'Regia sul cellulare' }))
    scheda.getByText(
      'Scegli la chat con te stesso. Sul cellulare entri con la tua email e la tua password: nel messaggio non ci sono.',
    )
    scheda.getByText(/^Sito di sviluppo: questo link porta a questo computer/)
    const link = manda()
    expect(link.target).toBe('_blank')
    expect(link.rel).toBe('noopener noreferrer')
    expect(link.href).toMatch(/^https:\/\/wa\.me\/\?text=[^&=#]+$/)
    expect(new URL(link.href).searchParams.get('text')).toBe(`Regia Eurovision Party: ${location.origin}/#/regia`)
  })

  it('anche entrando con email e password, nel link non ci sono dati di nessuno', async () => {
    history.replaceState(null, '', '/?finta=regia')
    localStorage.setItem('ep-host', JSON.stringify({ access_token: 'gettone-finto' }))
    apri('serata', { regiaDentro: false })
    await screen.findByRole('heading', { name: 'Regia' })
    expect(screen.queryByRole('link', { name: 'Manda su WhatsApp' })).toBeNull()
    scrivi('Email', 'regia@esempio.test')
    scrivi('Password', 'parola-finta')
    premi('Entra')
    await titolo('Votazione')
    expect(decodeURIComponent(manda().href)).not.toMatch(/esempio|@|parola|FESTA234|CASA2345|gettone|token|finta|ed-2027|serata/i)
  })

  it('c’è anche senza nessuna edizione', async () => {
    apri('', { edizioni: [] })
    await screen.findByRole('button', { name: 'Crea una prova' })
    expect(manda().href).toContain('wa.me')
    expect(ospiti().getAttribute('href')).toBe('#/')
  })
})

describe('pagina degli ospiti', () => {
  it.each(TITOLI)('in %s c’è il link, prima del contenuto', async (sezione, nome) => {
    apri(sezione)
    const testo = await titolo(nome)
    expect(ospiti().getAttribute('href')).toBe('#/')
    expect(ospiti().compareDocumentPosition(testo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("si va e si torna senza uscire, e il lavoro sulla regia resta com'era", async () => {
    const { api, ospite } = apri('risultato', {
      edizioni: [edizioneFinta(), edizioneFinta({ id: PROVA, prova: true, stato: 'preparazione' })],
      canzoni: { [ED]: structuredClone(CANZONI), [PROVA]: structuredClone(CANZONI) },
      io: 'pina', persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina')],
    })
    const uscite = [vi.spyOn(api, 'esci'), vi.spyOn(ospite, 'esci')]
    await titolo('Risultato della finale')
    scrivi('Edizione', PROVA)
    await waitFor(() => expect(campo(/^1° posto/).value).toBe(''))
    scrivi(/^1° posto/, 'c6')
    await segui(ospiti())
    await screen.findByRole('heading', { name: 'Ciao, Pina!' })
    await torna()
    await titolo('Risultato della finale')
    expect(campo('Edizione').value).toBe(PROVA)
    expect(campo(/^1° posto/).value).toBe('c6')
    await segui(ospiti())
    await screen.findByRole('heading', { name: 'Ciao, Pina!' })
    uscite.forEach((esci) => expect(esci).not.toHaveBeenCalled())
  })

  it('dopo «Esci» le scelte non salvate non ricompaiono', async () => {
    apri('risultato')
    await titolo('Risultato della finale')
    scrivi(/^1° posto/, 'c6')
    premi('Esci')
    await screen.findByRole('heading', { name: 'Regia' })
    scrivi('Email', 'regia@esempio.test')
    scrivi('Password', 'parola-finta')
    premi('Entra')
    await titolo('Risultato della finale')
    expect(campo(/^1° posto/).value).toBe('')
  })
})
