import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { edizioneFinta } from '../api/finta'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, campo, ED, parte, persona, premi, PROVA, scrivi, titolo } from './banco'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const accesso = () => screen.findByRole('heading', { name: 'Regia' })
const entra = async (email: string, password: string) => {
  await accesso()
  scrivi('Email', email)
  scrivi('Password', password)
  premi('Entra')
}
const fuori = { regiaDentro: false }

describe('accesso', () => {
  it('senza accesso mostra solo il login, da ogni indirizzo della regia', async () => {
    for (const sezione of ['', 'prepara', 'piatti', 'serata', 'risultato', 'show', 'dopo']) {
      const { api, unmount } = apri(sezione, fuori)
      const letture = vi.spyOn(api, 'mieEdizioni')
      await accesso()
      expect(screen.queryByRole('navigation')).toBeNull()
      expect(document.body.textContent).not.toMatch(/2027|Malta/)
      expect(letture).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('con email e password giuste apre Prepara', async () => {
    apri('', fuori)
    await entra(' regia@esempio.test ', 'parola-finta')
    await titolo('Prepara')
    const voci = within(screen.getByRole('navigation', { name: 'Sezioni' })).getAllByRole('link')
    expect(voci.map((v) => [v.textContent, v.getAttribute('href')])).toEqual([
      ['Prepara', '#/regia/prepara'], ['Piatti', '#/regia/piatti'], ['Votazione', '#/regia/serata'],
      ['Risultato', '#/regia/risultato'], ['Show', '#/regia/show'], ['Dopo', '#/regia/dopo'],
    ])
    expect(document.body.textContent).not.toMatch(/host/i)
    expect(screen.getByRole('main').textContent).not.toMatch(/piatt|ingrediente|allergen/i)
  })

  it.each([
    ['password sbagliata', 'regia@esempio.test', 'no', 'Email o password non sono giuste'],
    ['un altro account', 'altro@esempio.test', 'parola-finta', 'Questo account non è quello della regia'],
  ])('%s: lo dice e resta al login', async (_caso, email, password, testo) => {
    apri('', fuori)
    await entra(email, password)
    await waitFor(() => expect(avvisi()).toEqual([testo]))
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(campo('Email').value).toBe(email)
  })

  it('con i campi vuoti non manda nulla', async () => {
    const { api } = apri('', fuori)
    vi.spyOn(api, 'accediRegia')
    await accesso()
    premi('Entra')
    expect(avvisi()).toEqual(["Scrivi l'email.", 'Scrivi la password.'])
    expect(api.accediRegia).not.toHaveBeenCalled()
  })

  it("se non riesce a controllare l'accesso lo dice, senza mostrare il login", async () => {
    apri('', {}, {}, { accessoRegia: () => Promise.reject(new ErroreApi('archivio_in_pausa')) })
    await screen.findByText("L'archivio sta dormendo: riattivalo dal sito di Supabase")
    expect(screen.queryByLabelText('Email')).toBeNull()
  })

  it("«Esci» torna al login e non tocca l'ospite dello stesso telefono", async () => {
    const { ospite } = apri('', { io: 'pina', persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina')] })
    await titolo('Prepara')
    premi('Esci')
    await accesso()
    act(() => {
      location.hash = '#/profilo'
      window.dispatchEvent(new Event('hashchange'))
    })
    await screen.findByRole('heading', { name: 'Ciao, Pina!' })
    expect(ospite.stato.io).toBe('pina')
  })

  it("se l'accesso non vale più torna al login", async () => {
    const { api } = apri('serata')
    await titolo('Votazione')
    api.stato.regiaDentro = false
    act(() => api.avvisa())
    await accesso()
  })
})

describe('edizione su cui si lavora', () => {
  const due = { edizioni: [edizioneFinta({ stato: 'preparazione' }), edizioneFinta({ id: PROVA, prova: true })] }
  const scelta = () => campo('Edizione') as unknown as HTMLSelectElement

  it('parte da quella in corso e la prova si riconosce', async () => {
    apri('serata', due)
    await titolo('Votazione')
    expect([...scelta().options].map((o) => o.text)).toEqual(['2027, in preparazione', 'Prova 2027, in corso'])
    expect(scelta().value).toBe(PROVA)
    screen.getByText('Edizione di prova: non entra nello storico.')
    scrivi('Edizione', ED)
    await waitFor(() => expect(screen.queryByText(/Edizione di prova/)).toBeNull())
  })

  it("resta la stessa cambiando sezione, e anche se un'altra va in corso", async () => {
    const { api } = apri('serata', due)
    await titolo('Votazione')
    Object.assign(api.stato.edizioni[1]!, { stato: 'preparazione' })
    Object.assign(api.stato.edizioni[0]!, { stato: 'in_corso' })
    act(() => api.avvisa())
    await waitFor(() => expect(scelta().selectedOptions[0]!.text).toBe('Prova 2027, in preparazione'))
    act(() => {
      location.hash = '#/regia/risultato'
      window.dispatchEvent(new Event('hashchange'))
    })
    await titolo('Risultato della finale')
    expect(scelta().value).toBe(PROVA)
  })

  it('senza edizioni si può solo crearne una', async () => {
    apri('serata', { edizioni: [] })
    await screen.findByRole('button', { name: 'Crea una prova' })
    expect(screen.queryByLabelText('Edizione')).toBeNull()
  })
})
