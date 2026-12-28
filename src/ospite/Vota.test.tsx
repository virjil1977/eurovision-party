import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { Edizione, VistaShow } from '../api/tipi'
import { ErroreApi } from '../lib/errori'

const ED = 'ed-2027'
const PAESI = ['Malta', 'Islanda', 'Albania', 'Cipro', 'Norvegia', 'Belgio', 'Grecia', 'Svezia', 'Lettonia']
const CANZONI = PAESI.map((paese, i) => ({
  id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista ${i + 1}`, titolo: `Titolo ${i + 1}`, video: null,
}))
const PIENO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const PINA = { id: 'pina', nome: 'Pina', foto: null, pin: '123456' }
const mia = { edizione: ED, persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }
const chiusaDaMe = { partecipazioni: [{ ...mia, top5_chiuso: true }] }

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/vota')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** I metodi com'erano prima delle spie. */
let vere: ApiFinta
const apri = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const api = apiFinta({
    io: 'pina', persone: [{ ...PINA }], partecipazioni: [{ ...mia }], canzoni: { [ED]: CANZONI },
    edizioni: [edizioneFinta({ top5_aperta: true, ...edizione })], ...stato,
  })
  vere = { ...api }
  vi.spyOn(api, 'votaTop5')
  vi.spyOn(api, 'chiudiVoto')
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'La tua top 7' })
  return { api, ...pagina }
}
const conVoto = (voto: (string | null)[]) => ({ voti: { [ED]: [...voto] } })
const posto = (n: number) => screen.getByLabelText(new RegExp(`^${n}° posto`)) as HTMLSelectElement
const scegli = (n: number, canzone: string) => fireEvent.change(posto(n), { target: { value: canzone } })
const proposte = (n: number) => [...posto(n).options].slice(1).map((o) => o.text)
const scelte = () => [1, 2, 3, 4, 5, 6, 7].map((n) => posto(n).value || null)
const accanto = (n: number) => within(posto(n).closest('.posto') as HTMLElement).getByRole('status').textContent
const chiamate = (api: ApiFinta) => vi.mocked(api.votaTop5).mock.calls.map(([, p, c]) => [p, c])
const bottone = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement
const conferma = () => screen.findByRole('button', { name: 'Sì, chiudi' })
const regia = (api: ApiFinta, campi: Partial<Edizione>) => act(async () => {
  Object.assign(api.stato.edizioni[0]!, campi)
  api.avvisa()
})
/** Le prossime `quante` chiamate restano in sospeso; restituisce come farle finire, nell'ordine. */
const inSospeso = (metodo: 'votaTop5' | 'mioVoto' | 'chiudiVoto', api: ApiFinta) => {
  const vera = vere[metodo] as (...a: unknown[]) => Promise<unknown>
  const attese: { va: () => Promise<void>; cade: (dopo?: boolean) => Promise<void> }[] = []
  const spia = vi.spyOn(api, metodo) as unknown as { mockImplementation(f: (...a: unknown[]) => Promise<unknown>): void }
  spia.mockImplementation((...a) => new Promise((si, no) => attese.push({
    va: () => act(async () => vera(...a).then(si, no)),
    cade: (arrivata = false) => act(async () => {
      if (arrivata) await vera(...a)
      no(new ErroreApi('rete'))
    }),
  })))
  return attese
}

describe('scelte', () => {
  it('ha sette posti con i punti, e le canzoni in ordine di paese', async () => {
    await apri()
    for (const [n, punti] of [[1, 12], [2, 10], [3, 8], [4, 7], [5, 6], [6, 5], [7, 4]] as const) {
      screen.getByLabelText(`${n}° posto, vale ${punti} punti`)
    }
    expect(proposte(1)).toEqual([
      'Albania – Artista 3', 'Belgio – Artista 6', 'Cipro – Artista 4', 'Grecia – Artista 7',
      'Islanda – Artista 2', 'Lettonia – Artista 9', 'Malta – Artista 1', 'Norvegia – Artista 5', 'Svezia – Artista 8',
    ])
  })

  it('una canzone scelta sparisce dagli altri posti, e torna quando si libera', async () => {
    await apri()
    scegli(1, 'c1')
    expect(proposte(1)).toContain('Malta – Artista 1')
    for (const n of [2, 3, 4, 5, 6, 7]) expect(proposte(n)).not.toContain('Malta – Artista 1')
    scegli(1, '')
    expect(proposte(2)).toContain('Malta – Artista 1')
    await waitFor(() => expect(accanto(1)).toBe('Salvato'))
  })

  it('manda subito la scelta e dice «Salvato» solo dopo la risposta', async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(2, 'c3')
    expect(chiamate(api)).toEqual([[2, 'c3']])
    expect([posto(2).value, accanto(2), accanto(1)]).toEqual(['c3', 'Salvo…', ''])
    await attese[0]!.va()
    expect(accanto(2)).toBe('Salvato')
    expect(api.stato.voti[ED]).toEqual([null, 'c3', null, null, null, null, null])
  })

  it("scelte veloci: partono una alla volta e resta l'ultima", async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(1, 'c1')
    scegli(1, 'c2')
    scegli(1, 'c3')
    scegli(2, 'c1')
    expect(attese).toHaveLength(1)
    await attese[0]!.va()
    expect([posto(1).value, accanto(1)]).toEqual(['c3', 'Salvo…'])
    while (attese.length < 3) await attese[attese.length - 1]!.va()
    await attese[2]!.va()
    expect(chiamate(api)).toEqual([[1, 'c1'], [1, 'c3'], [2, 'c1']])
    expect(api.stato.voti[ED]).toEqual(['c3', 'c1', null, null, null, null, null])
    expect([accanto(1), accanto(2)]).toEqual(['Salvato', 'Salvato'])
  })

  it('due canzoni si scambiano liberando un posto, anche più in fretta della rete', async () => {
    const { api } = await apri(conVoto(PIENO))
    scegli(1, '')
    scegli(2, 'c1')
    scegli(1, 'c2')
    expect(scelte()).toEqual(['c2', 'c1', 'c3', 'c4', 'c5', 'c6', 'c7'])
    await waitFor(() => expect([accanto(1), accanto(2)]).toEqual(['Salvato', 'Salvato']))
    expect(api.stato.voti[ED]).toEqual(['c2', 'c1', 'c3', 'c4', 'c5', 'c6', 'c7'])
  })

  it('lo scambio riesce anche se le due canzoni aspettano una il posto dell’altra', async () => {
    const { api } = await apri(conVoto(PIENO))
    const attese = inSospeso('votaTop5', api)
    scegli(5, 'c8')
    scegli(1, '')
    scegli(2, 'c1')
    scegli(1, 'c2')
    for (let i = 0; i < attese.length; i++) await attese[i]!.va()
    expect(api.stato.voti[ED]).toEqual(['c2', 'c1', 'c3', 'c4', 'c8', 'c6', 'c7'])
    expect([accanto(1), accanto(2), accanto(5)]).toEqual(['Salvato', 'Salvato', 'Salvato'])
  })

  it("ricaricando compare il voto dell'Api, non quello locale", async () => {
    const { api, unmount } = await apri()
    inSospeso('votaTop5', api)
    scegli(1, 'c1')
    unmount()
    api.stato.voti[ED] = [null, 'c6', null, null, null, null, null]
    render(<App api={api} />)
    await screen.findByLabelText(/^1° posto/)
    expect(scelte()).toEqual([null, 'c6', null, null, null, null, null])
    expect(accanto(2)).toBe('')
  })

  it('una rilettura partita prima non copre la scelta fatta nel frattempo', async () => {
    const { api } = await apri(conVoto(['c1', null, null, null, null, null, null]))
    const letture = inSospeso('mioVoto', api)
    act(() => api.avvisa())
    await waitFor(() => expect(letture).toHaveLength(1))
    scegli(1, 'c2')
    await letture[0]!.va()
    expect(posto(1).value).toBe('c2')
    await waitFor(() => expect(accanto(1)).toBe('Salvato'))
    expect(posto(1).value).toBe('c2')
  })

  it("mostra ciò che si è scelto da un altro telefono, e se è la stessa canzone vince l'ultimo posto", async () => {
    const { api } = await apri()
    api.stato.voti[ED] = [null, null, null, 'c4', 'c5', null, null]
    scegli(1, 'c4')
    await waitFor(() => expect(api.stato.voti[ED]).toEqual(['c4', null, null, null, 'c5', null, null]), { timeout: 5000 })
    await waitFor(() => expect(scelte()).toEqual(['c4', null, null, null, 'c5', null, null]))
  }, 8000)
})

describe('senza rete', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  const passano = (secondi: number) => act(() => vi.advanceTimersByTimeAsync(secondi * 1000))
  const giu = (api: ApiFinta, volte = 1) => {
    for (let i = 0; i < volte; i++) vi.mocked(api.votaTop5).mockRejectedValueOnce(new ErroreApi('rete'))
  }

  it('dice «Non salvato, riprovo» e riprova da solo', async () => {
    const { api } = await apri()
    giu(api, 2)
    scegli(1, 'c1')
    await waitFor(() => expect(accanto(1)).toBe('Non salvato, riprovo'))
    screen.getByText('Il tuo ultimo voto non è ancora salvato: manca il collegamento. Riprovo da solo, tieni aperta questa pagina.')
    expect(document.body.textContent).not.toMatch(/e riprova(?!o)/)
    expect(posto(1).value).toBe('c1')
    expect(api.stato.voti[ED]).toBeUndefined()
    await passano(3.1)
    expect(accanto(1)).toBe('Non salvato, riprovo')
    await passano(6.1)
    expect(accanto(1)).toBe('Salvato')
    expect(api.stato.voti[ED]![0]).toBe('c1')
    expect(screen.queryByText(/manca il collegamento/)).toBeNull()
  })

  it('riprova appena torna il collegamento', async () => {
    const { api } = await apri()
    giu(api)
    scegli(1, 'c1')
    await waitFor(() => expect(accanto(1)).toBe('Non salvato, riprovo'))
    await act(async () => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(accanto(1)).toBe('Salvato'), { timeout: 500 })
  })

  it("cambiando idea nel frattempo manda solo l'ultima scelta", async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(1, 'c1')
    scegli(1, 'c2')
    await attese[0]!.cade()
    await passano(3.1)
    expect(chiamate(api)).toEqual([[1, 'c1'], [1, 'c2']])
    await attese[1]!.va()
    expect(api.stato.voti[ED]![0]).toBe('c2')
  })

  it('se era caduta solo la risposta non manda la scelta due volte', async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(1, 'c1')
    await attese[0]!.cade(true)
    expect(accanto(1)).toBe('Non salvato, riprovo')
    await passano(3.1)
    expect(accanto(1)).toBe('Salvato')
    expect(attese).toHaveLength(1)
  })

  it('continua a riprovare anche da un’altra schermata, e lo dice', async () => {
    const { api } = await apri()
    // La seconda volta è il cambio di schermata a far riprovare.
    giu(api, 2)
    scegli(1, 'c1')
    await waitFor(() => expect(accanto(1)).toBe('Non salvato, riprovo'))
    act(() => void (location.hash = '#/profilo'))
    await screen.findByRole('heading', { name: 'Ciao, Pina!' })
    await screen.findByText('Il tuo ultimo voto non è ancora salvato: manca il collegamento. Riprovo da solo, tieni aperta questa pagina.')
    screen.getByText('Ascolta le canzoni e indovina i primi 7 posti della finale.')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await passano(6.1)
    expect(api.stato.voti[ED]![0]).toBe('c1')
    await screen.findByText('Hai scelto 1 posto su 7. Puoi cambiarlo finché non chiudi la votazione.')
    expect(screen.queryByText(/non è ancora salvato/)).toBeNull()
  })

  it('uscendo smette di riprovare', async () => {
    const { api } = await apri()
    giu(api)
    scegli(1, 'c1')
    await waitFor(() => expect(accanto(1)).toBe('Non salvato, riprovo'))
    fireEvent.click(bottone('Esci'))
    await passano(20)
    window.dispatchEvent(new Event('online'))
    expect(api.votaTop5).toHaveBeenCalledTimes(1)
  })

  it('uscendo con una scelta in viaggio non la ripete', async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(1, 'c1')
    scegli(2, 'c2')
    fireEvent.click(bottone('Esci'))
    await attese[0]!.cade()
    await passano(20)
    expect(attese).toHaveLength(1)
  })
})

describe('chiudi la votazione', () => {
  it.each([
    [[null, null, null, null, null, null, null], 'Mancano ancora 7 posti.'],
    [['c1', 'c2', 'c3', 'c4', 'c5', 'c6', null], 'Manca ancora 1 posto.'],
  ])('con %j non si può', async (voto, testo) => {
    await apri(conVoto(voto))
    expect(bottone('Chiudi la votazione').disabled).toBe(true)
    screen.getByText(testo)
  })

  it('aspetta che ogni scelta sia salvata', async () => {
    const { api } = await apri(conVoto(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', null]))
    const attese = inSospeso('votaTop5', api)
    scegli(7, 'c7')
    expect(bottone('Chiudi la votazione').disabled).toBe(true)
    screen.getByText('Aspetta che tutte le scelte siano salvate.')
    await attese[0]!.va()
    expect(bottone('Chiudi la votazione').disabled).toBe(false)
    screen.getByText('Hai scelto tutti e 7 i posti.')
  })

  it('chiede conferma, si può rinunciare, e poi è definitiva', async () => {
    const { api } = await apri(conVoto(PIENO))
    fireEvent.click(bottone('Chiudi la votazione'))
    await screen.findByText('Vuoi chiudere davvero? È definitivo: dopo non potrai più cambiare il voto.')
    fireEvent.click(bottone('Cambio ancora'))
    expect(document.activeElement).toBe(bottone('Chiudi la votazione'))
    expect(api.chiudiVoto).not.toHaveBeenCalled()
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
    await screen.findByText('La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.')
    expect(api.chiudiVoto).toHaveBeenCalledWith(ED, 'top5')
    expect(api.chiudiVoto).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getAllByRole('listitem').map((v) => v.textContent)).toEqual([
      '1MaltaArtista 1, Titolo 1', '2IslandaArtista 2, Titolo 2', '3AlbaniaArtista 3, Titolo 3',
      '4CiproArtista 4, Titolo 4', '5NorvegiaArtista 5, Titolo 5', '6BelgioArtista 6, Titolo 6', '7GreciaArtista 7, Titolo 7',
    ])
  })

  it('mentre chiude non si cambia nulla', async () => {
    const { api } = await apri(conVoto(PIENO))
    const attese = inSospeso('chiudiVoto', api)
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
    expect([posto(1).disabled, bottone('Chiudo…').disabled, bottone('Cambio ancora').disabled]).toEqual([true, true, true])
    await attese[0]!.va()
    await screen.findByText(/^La tua votazione è chiusa/)
  })

  it('prima della conferma rilegge il voto: se è cambiato da un altro telefono lo mostra e non chiude', async () => {
    const { api } = await apri(conVoto(PIENO))
    api.stato.voti[ED] = ['c8', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
    fireEvent.click(bottone('Chiudi la votazione'))
    await screen.findByText('Il tuo voto è cambiato da un altro telefono. Controllalo prima di chiudere.')
    expect(posto(1).value).toBe('c8')
    expect(screen.queryByRole('button', { name: 'Sì, chiudi' })).toBeNull()
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
    await screen.findByText(/^La tua votazione è chiusa/)
  })

  it('anche a conferma aperta, un voto cambiato altrove la fa sparire', async () => {
    const { api } = await apri(conVoto(PIENO))
    fireEvent.click(bottone('Chiudi la votazione'))
    await conferma()
    api.stato.voti[ED] = ['c8', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
    act(() => api.avvisa())
    await screen.findByText('Il tuo voto è cambiato da un altro telefono. Controllalo prima di chiudere.')
    expect(screen.queryByRole('button', { name: 'Sì, chiudi' })).toBeNull()
  })

  it('se non riesce a rileggere il voto non fa chiudere, e mentre rilegge non si cambia nulla', async () => {
    const { api } = await apri(conVoto(PIENO))
    const letture = inSospeso('mioVoto', api)
    fireEvent.click(bottone('Chiudi la votazione'))
    expect([bottone('Un momento…').disabled, posto(1).disabled]).toEqual([true, true])
    await letture[0]!.cade()
    screen.getByText('Non riesco a controllare il tuo voto. Controlla la rete e riprova.')
    expect([bottone('Chiudi la votazione').disabled, posto(1).disabled]).toEqual([false, false])
  })

  it('cambiando una scelta la conferma sparisce', async () => {
    await apri(conVoto(PIENO))
    fireEvent.click(bottone('Chiudi la votazione'))
    await conferma()
    scegli(1, 'c6')
    expect(screen.queryByRole('button', { name: 'Sì, chiudi' })).toBeNull()
    await waitFor(() => expect(accanto(1)).toBe('Salvato'))
    expect(screen.queryByRole('button', { name: 'Sì, chiudi' })).toBeNull()
  })

  it('se si perde la risposta lo dice; riprovando, «già chiuso» vale come fatto', async () => {
    const { api } = await apri(conVoto(PIENO))
    const attese = inSospeso('chiudiVoto', api)
    // Anche la rilettura non arriva: altrimenti la schermata scoprirebbe da sola che è chiusa.
    vi.spyOn(api, 'mieEdizioni').mockRejectedValue(new ErroreApi('rete'))
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
    await attese[0]!.cade(true)
    await screen.findByText('Non so se la chiusura è arrivata. Controlla la rete e riprova.')
    fireEvent.click(bottone('Sì, chiudi'))
    await attese[1]!.va()
    await screen.findByText(/^La tua votazione è chiusa/)
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('se si perde la risposta ma la rilettura arriva, risulta chiusa', async () => {
    const { api } = await apri(conVoto(PIENO))
    const attese = inSospeso('chiudiVoto', api)
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
    await attese[0]!.cade(true)
    await screen.findByText(/^La tua votazione è chiusa/)
  })
})

describe('la regia riapre il voto', () => {
  const riapre = (api: ApiFinta) => act(async () => regiaFinta(api).riapriVoto(ED, 'pina', 'top5'))
  const chiudi = async () => {
    fireEvent.click(bottone('Chiudi la votazione'))
    fireEvent.click(await conferma())
  }
  const CHIUSA = 'La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.'

  it.each([['chiuso prima', chiusaDaMe], ['chiuso su questa pagina', {}]])(
    '%s: senza ricaricare torna modificabile con le sue scelte, e si può richiudere',
    async (_caso, stato) => {
      const { api } = await apri({ ...conVoto(PIENO), regiaDentro: true, ...stato })
      if (!('partecipazioni' in stato)) await chiudi()
      await screen.findByText(CHIUSA)
      await riapre(api)
      await waitFor(() => expect(scelte()).toEqual(PIENO))
      expect(posto(5).disabled).toBe(false)
      scegli(5, 'c8')
      await waitFor(() => expect(accanto(5)).toBe('Salvato'))
      await chiudi()
      await screen.findByText(CHIUSA)
      expect(api.stato.voti[ED]).toEqual(['c1', 'c2', 'c3', 'c4', 'c8', 'c6', 'c7'])
      expect(api.stato.partecipazioni[0]!.top5_chiuso).toBe(true)
    },
  )

  it('anche se dopo la chiusura il telefono non è più riuscito a rileggere', async () => {
    const { api } = await apri({ ...conVoto(PIENO), regiaDentro: true })
    const mie = vi.spyOn(api, 'mieEdizioni').mockRejectedValue(new ErroreApi('rete'))
    await chiudi()
    await screen.findByText(CHIUSA)
    await riapre(api)
    screen.getByText(CHIUSA)
    mie.mockRestore()
    await act(async () => api.avvisa())
    await waitFor(() => expect(scelte()).toEqual(PIENO))
  })

  it('una lettura partita prima della chiusura non fa credere che sia riaperto', async () => {
    const { api } = await apri(conVoto(PIENO))
    let arriva = () => {}
    const vecchia = await api.mieEdizioni()
    vi.spyOn(api, 'mieEdizioni')
      .mockImplementationOnce(() => new Promise((si) => (arriva = () => si(vecchia))))
      .mockRejectedValue(new ErroreApi('rete'))
    await act(async () => api.avvisa())
    api.avvisa = () => {}
    await chiudi()
    await screen.findByText(CHIUSA)
    await act(async () => arriva())
    screen.getByText(CHIUSA)
  })
})

describe('quando la regia chiude', () => {
  it('la schermata si aggiorna da sola e lo spiega', async () => {
    const { api } = await apri(conVoto(PIENO))
    await regia(api, { top5_aperta: false })
    expect((await screen.findByRole('alert')).textContent).toBe(
      'La regia ha chiuso la votazione. Il tuo voto è completo. Ora aspetta la rivelazione dei punti.',
    )
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(7)
  })

  it('la scelta arrivata tardi è rifiutata, detta e tolta dal voto mostrato', async () => {
    const { api } = await apri(conVoto(['c1', null, null, null, null, null, null]))
    api.stato.edizioni[0]!.top5_aperta = false
    scegli(2, 'c2')
    await screen.findByText("L'ultima scelta non è stata salvata: la regia aveva già chiuso la votazione.")
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull())
    expect(document.body.textContent).toContain('Malta')
    expect(document.body.textContent).not.toContain('Islanda')
    await regia(api, { top5_aperta: true })
    await screen.findByLabelText(/^1° posto/)
    expect(scelte()).toEqual(['c1', null, null, null, null, null, null])
    scegli(2, 'c2')
    await waitFor(() => expect(accanto(2)).toBe('Salvato'))
    expect(screen.queryByText(/non è stata salvata/)).toBeNull()
  })
})

describe('scelte rifiutate', () => {
  it('una canzone tolta dalla regia si dice, e le altre scelte in attesa si salvano', async () => {
    const { api } = await apri(conVoto(['c1', 'c2', null, null, null, null, null]))
    const attese = inSospeso('votaTop5', api)
    // Il 2° posto prende la canzone che il 1° sta lasciando per quella tolta.
    scegli(5, 'c5')
    scegli(1, 'c7')
    scegli(2, 'c1')
    api.stato.canzoni[ED] = CANZONI.filter((c) => c.id !== 'c7')
    for (let i = 0; i < attese.length && i < 10; i++) await attese[i]!.va()
    await screen.findByText("L'ultima scelta non è stata salvata: quella canzone non è più in elenco. Scegline un'altra.")
    expect(api.stato.voti[ED]).toEqual([null, 'c1', null, null, 'c5', null, null])
    expect(scelte()).toEqual([null, 'c1', null, null, 'c5', null, null])
    expect([accanto(1), accanto(2), accanto(5)]).toEqual(['Salvato', 'Salvato', 'Salvato'])
    await waitFor(() => expect(proposte(1)).not.toContain('Grecia – Artista 7'))
  })

  it("se intanto si è scelta un'altra canzone per quel posto, resta quella e non c'è nulla da dire", async () => {
    const { api } = await apri()
    const attese = inSospeso('votaTop5', api)
    scegli(1, 'c7')
    scegli(1, 'c2')
    api.stato.canzoni[ED] = CANZONI.filter((c) => c.id !== 'c7')
    await attese[0]!.va()
    await waitFor(() => expect(attese).toHaveLength(2))
    await attese[1]!.va()
    expect([api.stato.voti[ED]![0], accanto(1)]).toEqual(['c2', 'Salvato'])
    expect(screen.queryByText(/non è stata salvata/)).toBeNull()
  })

  it("l'avviso si può togliere, e non torna cambiando sezione", async () => {
    const { api } = await apri()
    api.stato.edizioni[0]!.top5_aperta = false
    scegli(1, 'c1')
    await screen.findByText(/^La regia ha chiuso la votazione/)
    fireEvent.click(bottone('Ho capito'))
    expect(screen.queryByText(/non è stata salvata/)).toBeNull()
    act(() => void (location.hash = '#/canzoni'))
    await screen.findByRole('heading', { name: 'Le canzoni' })
    expect(screen.queryByText(/non è stata salvata/)).toBeNull()
  })
})

describe('stati', () => {
  const SVELATA: VistaShow = { versione: 3, fase: 'top5', azioni: [], top5Finito: true, piattiFinito: false }

  it.each<[string, Partial<Edizione>, Partial<StatoFinto>, string, number]>([
    ['non ancora aperta', { top5_aperta: false }, {}, 'In questo momento la votazione è chiusa. La apre la regia.', 0],
    ['chiusa, voto completo', { top5_aperta: false }, conVoto(PIENO), 'La votazione è chiusa e il tuo voto è completo. Ora aspetta la rivelazione dei punti.', 7],
    ['chiusa, voto incompleto', { top5_aperta: false }, conVoto(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', null]), 'In questo momento la votazione è chiusa. Hai scelto 6 posti su 7: per giocare servono tutti.', 7],
    ['chiusa da me', {}, { ...conVoto(PIENO), ...chiusaDaMe }, 'La tua votazione è chiusa. Ora aspetta la rivelazione dei punti.', 7],
    ['serata sospesa', { stato: 'preparazione' }, conVoto(['c1', null, null, null, null, null, null]), 'La serata del 2027 non è in corso. Aspetta la regia.', 7],
    ['esclusa', { top5_esclusa: true, top5_aperta: false }, conVoto(PIENO), 'Questa volta la top 7 non si gioca.', 0],
    ['svelata', { top5_aperta: false }, { ...conVoto(PIENO), viste: { [ED]: SVELATA } }, 'I punti della top 7 sono stati svelati.', 7],
    ['serata conclusa', { stato: 'conclusa' }, conVoto(PIENO), 'La serata del 2027 è conclusa.', 7],
  ])('%s', async (_caso, edizione, stato, testo, righe) => {
    await apri(stato, edizione)
    screen.getByText(testo)
    expect(screen.queryAllByRole('listitem')).toHaveLength(righe)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Chiudi la votazione' })).toBeNull()
  })

  it('durante lo show chi è alla festa guarda la TV, chi è a casa no', async () => {
    const { unmount } = await apri(conVoto(PIENO), { in_rivelazione: 'top5', top5_aperta: false })
    screen.getByRole('heading', { name: 'Guarda la TV!' })
    screen.getByText('La regia sta svelando i punti della top 7.')
    unmount()
    await apri({ partecipazioni: [{ ...mia, presente: false }] }, { in_rivelazione: 'top5', top5_aperta: false })
    screen.getByRole('heading', { name: 'Lo show è iniziato!' })
    expect(document.body.textContent).not.toContain('TV')
  })

  it('senza canzoni lo spiega', async () => {
    await apri({ canzoni: {} })
    screen.getByText('Le canzoni non ci sono ancora. Appena la regia le inserisce, scegli qui i tuoi primi 7.')
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('non parla del gioco dell’anno né di host', async () => {
    await apri({}, { piatti_esclusa: false, piatti_aperta: true })
    expect(screen.getByRole('main').textContent).not.toMatch(/ingrediente|piatt|allergen/i)
    expect(document.body.textContent).not.toMatch(/host/i)
  })

  it('tolto dalla serata torna all’ingresso', async () => {
    const { api } = await apri()
    api.stato.partecipazioni = []
    act(() => api.avvisa())
    await screen.findByRole('heading', { name: 'Entra alla festa' })
  })
})
