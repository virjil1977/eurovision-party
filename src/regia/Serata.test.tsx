import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import { scenario } from '../api/scenari'
import type { AzioneShow, Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { Sito } from '../Sito'
import { apri, avvisi, bottone, campo, ED, parte, persona, premi, premiPronto, rispostaPersa, scrivi, senzaEdizioni, titolo } from './banco'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const TUTTI = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const ospiti: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia')],
  partecipazioni: [parte('pina', { top5_chiuso: true }), parte('gino', { presente: false }), parte('lia')],
  votiAltrui: { [ED]: { pina: TUTTI, gino: TUTTI, lia: ['c1', 'c2', null, null, null, null, null] } },
}
const apriSerata = async (edizione: Partial<Edizione> = { top5_aperta: true }, stato = ospiti) => {
  const aperta = apri('serata', structuredClone(stato), edizione)
  await titolo('Votazione')
  return aperta
}
const riga = (nome: string) =>
  screen.getByRole('heading', { name: `${nome}` }).closest('li') as HTMLElement
const gestisci = (nome: string) => premi(`Gestisci ${nome}`)

describe('ospiti', () => {
  it('di ognuno dice se è presente o da casa e quante scelte ha fatto, mai quali', async () => {
    await apriSerata()
    expect(riga('Pina').textContent).toContain('Presente, voto completo e chiuso')
    expect(riga('Gino').textContent).toContain('Da casa, voto completo')
    expect(riga('Lia').textContent).toContain('Presente, 2 scelte su 7')
    screen.getByText('3 ospiti, 2 con il voto completo.')
    expect(document.body.textContent).not.toMatch(/Malta|Islanda|Artista|Titolo \d/)
  })

  it('se c’è il gioco dei piatti dice a quanti ha risposto chi lo fa', async () => {
    const piatti = [1, 2].map((n) => ({
      id: `p${n}`, ordine: n, nome: `Piatto ${n}`, ingredienti: ['Sale'], allergeni: 'nessuno', immagine: null,
      opzioni: ['A', 'B', 'C', 'D', 'E'].map((testo) => ({ id: `p${n}-${testo}`, testo })), giusta: `p${n}-A`,
    }))
    const stato = {
      ...ospiti, persone: [...ospiti.persone!, persona('ada', 'Ada')], partecipazioni: [...ospiti.partecipazioni!, parte('ada', { fuori_piatti: true })],
      piatti: { [ED]: piatti }, risposte: { [ED]: { pina: { p1: 'p1-A', p2: 'p2-B' }, lia: { p1: 'p1-C' } } },
    }
    await apriSerata({ top5_aperta: true, piatti_esclusa: false }, stato)
    expect(riga('Pina').textContent).toContain('Piatti completati')
    expect(riga('Lia').textContent).toContain('Piatti: 1 su 2')
    expect(riga('Ada').textContent).toContain('Non gioca ai piatti')
    expect(riga('Gino').textContent).not.toContain('iatti')
    cleanup()
    await apriSerata({ top5_aperta: true, piatti_esclusa: true }, stato)
    expect(riga('Pina').textContent).not.toContain('iatti')
  })

  it('mostra la foto del profilo di chi ce l’ha, il simbolo per gli altri', async () => {
    const [pina, ...altri] = ospiti.persone!
    await apriSerata(undefined, { ...ospiti, persone: [{ ...pina!, foto: 'pina.jpg' }, ...altri], file: { 'pina.jpg': 'data:pina' } })
    await waitFor(() => expect(riga('Pina').querySelector('img')?.getAttribute('src')).toBe('data:pina'))
    expect(riga('Gino').querySelector('img')).toBeNull()
    expect(riga('Gino').querySelector('svg')).not.toBeNull()
  })

  it('nello scenario finto della regia qualcuno ha la foto e qualcuno no', async () => {
    history.replaceState(null, '', '/#/regia/serata')
    const finti = scenario('regia', false)
    render(<Sito api={(ruolo) => finti[ruolo]} />)
    await titolo('Votazione')
    const ritratti = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.closest('li')!.querySelector('img'))
    await waitFor(() => expect(ritratti().filter(Boolean)).toHaveLength(3))
    expect(ritratti()).toHaveLength(6)
    expect(ritratti().find(Boolean)!.getAttribute('src')).toMatch(/^data:image/)
  })

  it('i voti non passano dalla diretta: si rileggono da soli', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = await apriSerata()
    api.stato.votiAltrui[ED]!.lia = TUTTI
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(riga('Lia').textContent).toContain('voto completo')
  })

  it('senza ospiti lo dice', async () => {
    await apriSerata({}, {})
    screen.getByText('Non è ancora entrato nessuno.')
  })

  it('azzera il PIN solo dopo la conferma', async () => {
    const { api } = await apriSerata()
    gestisci('Pina')
    premi('Azzera il PIN')
    expect(avvisi()[0]).toContain('ne sceglie uno nuovo')
    premi('Annulla')
    expect(api.stato.persone[0]!.pin).toBe('1234')
    premi('Azzera il PIN')
    premi('Sì, azzera')
    await screen.findByText('PIN azzerato.')
    expect(api.stato.persone.map((p) => p.pin)).toEqual([null, '1234', '1234'])
  })

  it('toglie un ospite solo dopo la conferma', async () => {
    const { api } = await apriSerata()
    gestisci('Lia')
    premi('Togli dalla serata')
    expect(avvisi()[0]).toContain('i suoi voti e le sue foto')
    expect(api.stato.partecipazioni).toHaveLength(3)
    premi('Sì, togli')
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Lia' })).toBeNull())
    expect(api.stato.partecipazioni.map((p) => p.persona)).toEqual(['pina', 'gino'])
  })

  it('cambia il nickname, e se non va bene o è già preso lo dice', async () => {
    await apriSerata()
    gestisci('Lia')
    premi('Cambia nickname')
    expect(campo('Nickname').value).toBe('Lia')
    scrivi('Nickname', 'a'.repeat(21))
    expect(avvisi()).toEqual(['Il nickname può avere al massimo 20 caratteri.'])
    expect(bottone('Salva').disabled).toBe(true)
    scrivi('Nickname', 'gino')
    premi('Salva')
    await screen.findByText('Questo nickname è già di un altro ospite. Scegline uno diverso.')
    scrivi('Nickname', ' La Rosalia ')
    premi('Salva')
    await screen.findByRole('heading', { name: 'La Rosalia' })
    premi('Azzera il PIN')
    expect(avvisi()[0]).toContain('Vuoi azzerare il PIN di La Rosalia?')
  })

  it('a serata conclusa non si tolgono ospiti', async () => {
    await apriSerata({ stato: 'conclusa' })
    gestisci('Lia')
    expect(within(riga('Lia')).queryByRole('button', { name: 'Togli dalla serata' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apri la votazione' })).toBeNull()
  })
})

describe('riaprire il voto di chi l’ha chiuso', () => {
  const RIAPRI = 'Riapri il voto'
  const PRIMA_TUTTI = 'Per riaprire il suo voto, prima riapri la votazione per tutti.'
  const TROPPO_TARDI = 'Lo show è iniziato: per riaprire il suo voto premi prima «Annulla lo show e riapri la votazione».'
  const dentro = (nome: string) => within(riga(nome))

  it('chiede conferma, poi lo dice e lo stato cambia; le scelte restano', async () => {
    const { api } = await apriSerata()
    gestisci('Pina')
    premi(RIAPRI)
    expect(avvisi()).toEqual([
      'Vuoi riaprire il voto di Pina? Le sue scelte restano e potrà cambiarle finché la votazione è aperta.',
    ])
    expect(api.stato.partecipazioni[0]!.top5_chiuso).toBe(true)
    premi('Sì, riapri')
    await dentro('Pina').findByText('Voto riaperto.')
    dentro('Pina').getByText('Presente, voto completo')
    expect(dentro('Pina').queryByRole('button', { name: RIAPRI })).toBeNull()
    expect(api.stato.votiAltrui[ED]!.pina).toEqual(TUTTI)
  })

  it('se poi l’ospite richiude, «Voto riaperto.» sparisce e si può riaprire di nuovo', async () => {
    const { api } = await apriSerata()
    gestisci('Pina')
    premi(RIAPRI)
    premi('Sì, riapri')
    await screen.findByText('Voto riaperto.')
    api.stato.partecipazioni[0]!.top5_chiuso = true
    await act(async () => api.avvisa())
    await screen.findByRole('button', { name: RIAPRI })
    expect(screen.queryByText('Voto riaperto.')).toBeNull()
  })

  it('a chi non ha chiuso non si propone nulla', async () => {
    await apriSerata()
    gestisci('Gino')
    dentro('Gino').getByRole('button', { name: 'Azzera il PIN' })
    expect(riga('Gino').textContent).not.toMatch(/riapri/i)
  })

  it('a votazione chiusa per tutti dice che cosa fare prima', async () => {
    await apriSerata({})
    gestisci('Pina')
    dentro('Pina').getByText(PRIMA_TUTTI)
    expect(screen.queryByRole('button', { name: RIAPRI })).toBeNull()
    gestisci('Gino')
    expect(riga('Gino').textContent).not.toContain(PRIMA_TUTTI)
  })

  it('a show avviato, e anche finito, dice che non si può più', async () => {
    const { api } = await apriSerata({}, { ...ospiti, ufficiali: { [ED]: TUTTI } })
    gestisci('Pina')
    const passo = async (azione: AzioneShow, chi?: string) =>
      act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
    await passo('avvia_top5')
    await dentro('Pina').findByText(TROPPO_TARDI)
    expect(riga('Pina').textContent).not.toContain(PRIMA_TUTTI)
    for (const chi of ['pina', 'gino']) {
      await passo('scegli', chi)
      await passo('mostra')
    }
    expect(api.stato.edizioni[0]!.in_rivelazione).toBeNull()
    dentro('Pina').getByText(TROPPO_TARDI)
    expect(screen.queryByRole('button', { name: RIAPRI })).toBeNull()
  })

  it('a serata conclusa non se ne parla', async () => {
    await apriSerata({ stato: 'conclusa', top5_aperta: true })
    gestisci('Pina')
    dentro('Pina').getByRole('button', { name: 'Azzera il PIN' })
    expect(riga('Pina').textContent).not.toMatch(/riapri/i)
  })

  it('se intanto la votazione si è chiusa, la domanda lascia il posto alla spiegazione', async () => {
    const { api } = await apriSerata()
    gestisci('Pina')
    premi(RIAPRI)
    // Qui l'avviso della diretta non è ancora arrivato.
    api.stato.edizioni[0]!.top5_aperta = false
    premi('Sì, riapri')
    await screen.findByText(PRIMA_TUTTI)
    expect(api.stato.partecipazioni[0]!.top5_chiuso).toBe(true)
  })

  it('senza rete lo dice, e si può ritentare', async () => {
    const { api } = await apriSerata()
    vi.spyOn(api, 'riapriVoto').mockRejectedValueOnce(new ErroreApi('rete'))
    gestisci('Pina')
    premi(RIAPRI)
    premi('Sì, riapri')
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    premi('Sì, riapri')
    await screen.findByText('Voto riaperto.')
  })
})

describe('votazione', () => {
  it('per chiudere chiede conferma e dice chi resterebbe fuori', async () => {
    const { api } = await apriSerata()
    const aperta = () => api.stato.edizioni[0]!.top5_aperta
    premi('Chiudi la votazione')
    expect(avvisi()[0]).toContain('Lia non ha un voto completo')
    premi('Annulla')
    expect(aperta()).toBe(true)
    premi('Chiudi la votazione')
    premi('Sì, chiudi')
    await screen.findByRole('button', { name: 'Apri la votazione' })
    expect(aperta()).toBe(false)
  })

  it('per aprire chiede conferma', async () => {
    const { api } = await apriSerata({})
    premi('Apri la votazione')
    expect(api.stato.edizioni[0]!.top5_aperta).toBe(false)
    premi('Sì, apri')
    await premiPronto('Chiudi la votazione')
    expect(api.stato.edizioni[0]!.top5_aperta).toBe(true)
  })

  it('non si apre in preparazione né con meno di sette canzoni, e dice perché', async () => {
    await apriSerata({ stato: 'preparazione' })
    expect(bottone('Apri la votazione').disabled).toBe(true)
    screen.getByText(/Prima metti la serata in corso/)
    cleanup()
    await apriSerata({}, { ...ospiti, canzoni: {} })
    expect(bottone('Apri la votazione').disabled).toBe(true)
    screen.getByText(/Prima servono almeno 7 canzoni/)
  })

  it('a show iniziato il database rifiuta e qui si legge perché', async () => {
    const { api } = await apriSerata({})
    api.stato.edizioni[0]!.in_rivelazione = 'top5'
    premi('Apri la votazione')
    premi('Sì, apri')
    await screen.findByText('Lo show è già iniziato: ora non si può fare.')
  })

  it('a show finito si può annullare tutto e riaprire: i voti restano e chi ha chiuso si riapre da «Gestisci»', async () => {
    const { api } = await apriSerata({}, { ...ospiti, ufficiali: { [ED]: TUTTI } })
    const passo = async (azione: AzioneShow, chi?: string) =>
      act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
    await passo('avvia_top5')
    for (const chi of ['pina', 'gino']) {
      await passo('scegli', chi)
      await passo('mostra')
    }
    await premiPronto('Annulla lo show e riapri la votazione')
    expect(screen.queryByRole('button', { name: 'Apri la votazione' })).toBeNull()
    expect((await api.showVista(ED)).top5Finito).toBe(true)
    premi('Sì, annulla e riapri')
    await screen.findByRole('button', { name: 'Chiudi la votazione' })
    expect((await api.showVista(ED)).fase).toBe('fermo')
    expect(api.stato.edizioni[0]!.top5_aperta).toBe(true)
    expect(api.stato.votiAltrui[ED]!.pina).toEqual(TUTTI)
    gestisci('Pina')
    screen.getByRole('button', { name: 'Riapri il voto' })
  })

  describe('con il gioco dei piatti', () => {
    const TOP5: [AzioneShow, string?][] = [['avvia_top5'], ['scegli', 'pina'], ['mostra'], ['scegli', 'gino'], ['mostra']]
    const PIATTI: [AzioneShow][] = [['avvia_piatti'], ['piatto'], ['svela']]
    const ANCHE = "Anche il gioco dei piatti, che è venuto dopo, torna all'inizio: le risposte restano."
    const ANNULLA = 'Annulla lo show e riapri la votazione'
    const giocati = async (...passi: [AzioneShow, string?][]) => {
      const possibili = ['Uvetta', 'Capperi', 'Pinoli', 'Alici', 'Menta'].map((testo, i) => ({ id: `o${i}`, testo }))
      const { api } = await apriSerata({ piatti_esclusa: false }, {
        ...ospiti, ufficiali: { [ED]: TUTTI }, risposte: { [ED]: { pina: { p1: 'o0' } } },
        piatti: { [ED]: [{ id: 'p1', ordine: 1, nome: 'Torta', ingredienti: ['Uova'], allergeni: 'uova', immagine: null, opzioni: possibili, giusta: 'o0' }] },
      })
      for (const [azione, chi] of passi) {
        await act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
      }
      return api
    }
    const annulla = async () => {
      premi('Sì, annulla e riapri')
      await screen.findByRole('button', { name: 'Chiudi la votazione' })
    }

    it('giocato prima: resta com’è, anche a classifiche unite', async () => {
      const api = await giocati(...PIATTI, ...TOP5)
      await premiPronto(ANNULLA)
      expect(avvisi()[0]).not.toContain('piatti')
      premi('Annulla')
      await act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, 'avvia_finale')))
      await premiPronto(ANNULLA)
      await waitFor(() => expect(avvisi()[0]).toContain(
        "Si annulla anche l'unione delle classifiche. Se il gioco dei piatti è venuto dopo lo show, torna all'inizio anche lui: le risposte restano.",
      ))
      await annulla()
      expect(api.stato.show[ED]!.passi.map((p) => p.azione)).toEqual(['avvia_piatti', 'piatto', 'svela'])
      expect(await api.showVista(ED)).toMatchObject({ fase: 'piatti', piattiFinito: true, top5Finito: false })
    })

    it('se a metà si perde una risposta la pagina rilegge, e ritentando si finisce; i piatti giocati prima restano', async () => {
      const api = await giocati(...PIATTI, ...TOP5, ['avvia_finale'], ['prossimo'])
      await premiPronto(ANNULLA)
      const vero = api.showAzione
      let passi = 0
      const spia = vi.spyOn(api, 'showAzione').mockImplementation(async (...a) => {
        const vista = await vero(...a)
        if (++passi === 4) throw new ErroreApi('rete')
        return vista
      })
      premi('Sì, annulla e riapri')
      // Tolta l'unione, la rilettura cambia la domanda.
      await screen.findByText(/Manca il collegamento/)
      await waitFor(() => expect(avvisi()[0]).not.toContain('piatti'))
      expect(api.stato.edizioni[0]!.top5_aperta).toBe(false)
      expect(api.stato.show[ED]!.passi.map((p) => p.azione)).toEqual(['avvia_piatti', 'piatto', 'svela', 'avvia_top5', 'scegli', 'mostra'])
      await annulla()
      expect(spia.mock.calls.map((c) => c[2])).toEqual(Array(7).fill('indietro'))
      expect(api.stato.edizioni[0]!.top5_aperta).toBe(true)
      expect(await api.showVista(ED)).toMatchObject({ fase: 'piatti', piattiFinito: true, top5Finito: false })
    })

    it.each<[string, [AzioneShow][]]>([['finito', PIATTI], ['a metà', PIATTI.slice(0, 2)]])('giocato dopo, %s: torna all’inizio e la domanda lo dice', async (_caso, passi) => {
      const api = await giocati(...TOP5, ...passi)
      await premiPronto(ANNULLA)
      await waitFor(() => expect(avvisi()[0]).toContain(ANCHE))
      await annulla()
      expect(api.stato.show[ED]!.passi).toEqual([])
      expect(api.stato.risposte[ED]).toEqual({ pina: { p1: 'o0' } })
      expect(api.stato.edizioni[0]!.top5_aperta).toBe(true)
    })

    it('se è solo lui a essere partito, lo show Eurovision non risulta iniziato', async () => {
      await giocati(...PIATTI)
      await screen.findByRole('button', { name: 'Apri la votazione' })
      expect(screen.queryByRole('button', { name: ANNULLA })).toBeNull()
    })
  })
})

describe('una domanda aperta non cambia significato', () => {
  it.each([
    ['chiudere', { top5_aperta: true }, 'Chiudi la votazione', 'Sì, chiudi', 'Fatto: la votazione è chiusa.', 'Apri la votazione'],
    ['aprire', {}, 'Apri la votazione', 'Sì, apri', 'Fatto: la votazione è aperta.', 'Chiudi la votazione'],
  ])('risposta persa nel %s: dice che è fatto, senza chiedere il contrario', async (_c, campi, testo, si, esito, dopo) => {
    const { api } = await apriSerata(campi)
    rispostaPersa(api, 'impostaVotazione')
    premi(testo)
    premi(si)
    await screen.findByText(esito)
    bottone(dopo)
    expect(screen.queryByRole('button', { name: /^Sì, / })).toBeNull()
    expect(document.body.textContent).not.toContain('Manca il collegamento')
  })

  it('se manca anche la rilettura lo dice, e dà l’esito quando la rete torna', async () => {
    const { api } = await apriSerata()
    rispostaPersa(api, 'impostaVotazione')
    premi('Chiudi la votazione')
    const torna = senzaEdizioni(api)
    premi('Sì, chiudi')
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    torna()
    await act(async () => api.avvisa())
    await screen.findByText('Fatto: la votazione è chiusa.')
    expect(screen.queryByRole('button', { name: /^Sì, / })).toBeNull()
  })

  it('chiusa da un altro dispositivo a domanda aperta: la domanda sparisce', async () => {
    const { api } = await apriSerata()
    premi('Chiudi la votazione')
    api.stato.edizioni[0]!.top5_aperta = false
    await act(async () => api.avvisa())
    await screen.findByRole('button', { name: 'Apri la votazione' })
    expect(screen.queryByRole('button', { name: /^Sì, / })).toBeNull()
  })
})

it("se la rilettura a intervalli viene negata ricontrolla l'accesso", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const { api } = await apriSerata()
  vi.spyOn(api, 'statoSerata').mockRejectedValue(new ErroreApi('non_autorizzato'))
  vi.spyOn(api, 'accessoRegia').mockResolvedValue(false)
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  await screen.findByRole('heading', { name: 'Regia' })
})
