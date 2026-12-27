import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collega } from '../api/clienti'
import type { Api } from '../api/tipi'
import { Sito } from '../Sito'
import { Accesso } from './Accesso'
import { bottone, campo, premi, titolo } from './banco'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('modulo', () => {
  const apri = () => {
    const accediRegia = vi.fn(async (_email: string, _password: string) => {})
    render(<Accesso api={{ accediRegia } as unknown as Api} entrato={() => {}} />)
    return accediRegia
  }
  /** Scrive senza avvisare la pagina, come possono fare i riempimenti automatici. */
  const riempi = (nome: string, valore: string) => (campo(nome).value = valore)

  it('i campi hanno nomi fissi, che il portachiavi riconosce', () => {
    apri()
    expect(['Email', 'Password'].map((c) => [campo(c).id, campo(c).name, campo(c).autocomplete, campo(c).type])).toEqual([
      ['email', 'email', 'username', 'email'], ['password', 'password', 'current-password', 'password'],
    ])
  })

  it('«Mostra password» la fa vedere senza svuotarla né inviare', async () => {
    const accedi = apri()
    riempi('Password', 'dal portachiavi')
    premi('Mostra password')
    expect([campo('Password').type, campo('Password').value]).toEqual(['text', 'dal portachiavi'])
    premi('Nascondi password')
    expect([campo('Password').type, campo('Password').value]).toEqual(['password', 'dal portachiavi'])
    bottone('Mostra password')
    expect(accedi).not.toHaveBeenCalled()
    expect(screen.queryAllByRole('alert')).toEqual([])
  })

  it.each([
    ['riempiti senza avvisare la pagina', riempi],
    ['incollati', (nome: string, valore: string) => fireEvent.input(campo(nome), { target: { value: valore } })],
  ])('manda i valori %s', async (_caso, metti) => {
    const accedi = apri()
    metti('Email', ' regia@esempio.test ')
    metti('Password', ' con spazi ')
    premi('Entra')
    await waitFor(() => expect(accedi.mock.calls).toEqual([['regia@esempio.test', ' con spazi ']]))
  })

  it('inviando la password torna nascosta', async () => {
    const accedi = apri()
    riempi('Email', 'regia@esempio.test')
    riempi('Password', 'parola')
    premi('Mostra password')
    premi('Entra')
    await waitFor(() => expect(accedi).toHaveBeenCalledTimes(1))
    expect(campo('Password').type).toBe('password')
  })
})

// Con supabase-js vero e la sola rete finta: ogni apertura è una pagina nuova con la stessa memoria del browser.
describe('riaprendo il sito', () => {
  const ORA = 60 * 60 * 1000
  const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null }
  let connesso = true
  let revocato = false
  const accessi: string[] = []
  const rete = async (indirizzo: string) => {
    if (!connesso) throw new TypeError('Failed to fetch')
    if (indirizzo.includes('/token?')) {
      accessi.push(new URL(indirizzo).searchParams.get('grant_type')!)
      if (revocato) return Response.json({ code: 'refresh_token_not_found', message: 'no' }, { status: 400 })
    }
    if (indirizzo.includes('/auth/')) {
      const scade = Math.floor(Date.now() / 1000) + 3600
      return Response.json({
        access_token: `x.${btoa(JSON.stringify({ exp: scade }))}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600,
        user: { id: 'u' },
      })
    }
    if (indirizzo.includes('/rpc/spazio_usato')) return Response.json(0)
    if (indirizzo.includes('persone%28') || indirizzo.includes('persone(')) return Response.json([{ persone: PINA }])
    return Response.json([])
  }
  beforeEach(() => {
    localStorage.clear()
    connesso = true
    revocato = false
    accessi.length = 0
    vi.stubGlobal('fetch', vi.fn(rete))
    // supabase-js annota le memorie condivise fra due collegamenti e i rinnovi non riusciti: qui sono voluti.
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    history.replaceState(null, '', '/#/regia')
  })
  const apri = () => {
    cleanup()
    const archivio = { url: 'https://archivio.test', chiave: 'chiave' }
    const api = { ospite: collega(archivio, 'ospite'), regia: collega(archivio, 'regia') }
    render(<Sito api={(ruolo) => api[ruolo]} />)
    return api
  }
  const login = () => screen.findByRole('heading', { name: 'Regia' })
  const entra = async () => {
    await login()
    fireEvent.change(campo('Email'), { target: { value: 'regia@esempio.test' } })
    fireEvent.change(campo('Password'), { target: { value: 'parola' } })
    premi('Entra')
    await titolo('Prepara')
  }

  it('si entra senza login; dopo «Esci» il login ritorna', async () => {
    apri()
    await entra()
    apri()
    await titolo('Prepara')
    expect(accessi).toEqual(['password'])
    premi('Esci')
    await login()
    await waitFor(() => expect(localStorage).toHaveLength(0))
    apri()
    await login()
  })

  it("senza rete non torna al login: lo dice e, appena c'è, entra da solo", async () => {
    apri()
    await entra()
    connesso = false
    apri()
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova')
    expect(screen.queryByLabelText('Email')).toBeNull()
    connesso = true
    premi('Riprova')
    await titolo('Prepara')
    expect(accessi).toEqual(['password'])
  })

  it.each([
    ['senza rete aspetta', false],
    ["se l'accesso è stato revocato torna al login", true],
  ])('con l’accesso scaduto, %s', async (_caso, revoca) => {
    apri()
    await entra()
    cleanup()
    vi.useFakeTimers({ shouldAdvanceTime: true, now: Date.now() + 2 * ORA })
    revocato = revoca
    connesso = revoca
    apri()
    // supabase-js riprova per una trentina di secondi prima di dire che la rete manca.
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    if (revoca) {
      await login()
      return
    }
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova')
    expect(localStorage.getItem('ep-host')).not.toBeNull()
    connesso = true
    await act(() => vi.advanceTimersByTimeAsync(40_000))
    await titolo('Prepara')
    expect(accessi).toContain('refresh_token')
  })

  it("andando alla pagina degli ospiti e tornando restano tutti e due gli accessi, ognuno nella sua memoria", async () => {
    const { ospite } = apri()
    await ospite.entra('ABC', 'Pina', 'Finta')
    await entra()
    const memoria = () => Object.keys(localStorage).filter((c) => c.startsWith('ep-')).sort().map((c) => [c, localStorage.getItem(c)])
    const prima = memoria()
    expect(prima.map(([chiave]) => chiave)).toEqual(['ep-host', 'ep-ospite'])
    await act(async () => screen.getByRole('link', { name: 'Vai alla pagina degli ospiti' }).click())
    // Le sezioni le vede solo chi è entrato.
    await screen.findByRole('link', { name: 'Profilo' })
    await act(async () => {
      location.hash = '#/regia'
    })
    await titolo('Prepara')
    expect(memoria()).toEqual(prima)
  })
})
