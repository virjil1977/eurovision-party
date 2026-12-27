import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { AzioneShow, Edizione, VistaShow } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, bottone, ED, parte, persona, premi, rispostaPersa, titolo } from './banco'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const GIUSTO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const festa: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia')],
  partecipazioni: [parte('pina'), parte('gino', { presente: false }), parte('lia')],
  votiAltrui: { [ED]: { pina: GIUSTO, gino: ['c1', 'c6', 'c2', 'c3', 'c4', 'c5', 'c8'], lia: ['c1', 'c2', null, null, null, null, null] } },
  ufficiali: { [ED]: GIUSTO },
}
const apriShow = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const aperta = apri('show', { ...structuredClone(festa), ...stato }, edizione)
  await titolo('Show')
  return aperta
}
type Finta = Awaited<ReturnType<typeof apriShow>>['api']
const fai = async (api: Finta, azione: AzioneShow, chi?: string) =>
  act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
/** Preme appena si può: dopo un passo i pulsanti restano fermi un attimo. */
const tocca = async (nome: string) => {
  await waitFor(() => expect(bottone(nome).disabled).toBe(false))
  premi(nome)
}
const comandi = () =>
  within(screen.getByRole('main')).queryAllByRole('button').filter((b) => !b.closest('.suoni')).map((b) => b.textContent)
const inTv = () => screen.getByRole('region', { name: 'In TV adesso' }).textContent

describe('prima di partire', () => {
  it('avvia solo dopo la conferma, e a votazione aperta dice che la chiude e chi resta fuori', async () => {
    const { api } = await apriShow({}, { top5_aperta: true })
    premi('Avvia lo show')
    expect(avvisi()[0]).toContain('La votazione è ancora aperta: si chiude per tutti')
    expect(avvisi()[0]).toContain('Lia non ha un voto completo')
    expect((await api.showVista(ED)).fase).toBe('fermo')
    premi('Sì, avvia')
    await screen.findByText('Chi apre la classifica?')
    expect(api.stato.edizioni[0]).toMatchObject({ top5_aperta: false, in_rivelazione: 'top5' })
  })

  it.each<[string, Partial<StatoFinto>, Partial<Edizione>, RegExp]>([
    ['senza risultato', { ufficiali: {} }, {}, /Inserisci i primi 7 della finale/],
    ['senza voti completi', { votiAltrui: {} }, {}, /Nessuno ha ancora un voto completo/],
    ['in preparazione', {}, { stato: 'preparazione' }, /Metti la serata in corso/],
  ])('%s non parte e dice che cosa manca', async (_caso, stato, edizione, testo) => {
    await apriShow(stato, edizione)
    expect(bottone('Avvia lo show').disabled).toBe(true)
    screen.getByText(testo)
  })

  it('spiega quando usare lo schermo TV e quando avviare, nell’ordine in cui servono', async () => {
    const { api } = await apriShow({ ufficiali: {} })
    const nota = (comando: HTMLElement) => document.getElementById(comando.getAttribute('aria-describedby')!)!.textContent
    const tv = screen.getByRole('link', { name: 'Apri lo schermo TV' })
    const avvia = bottone('Avvia lo show')
    expect(nota(tv)).toBe(
      'Aprilo a inizio serata, dal computer collegato alla TV e con questo stesso accesso. Mostra il codice per entrare ' +
      'e le foto della festa; quando avvii lo show passa da solo ai punti.',
    )
    const quando = 'Premilo a fine serata, quando l\'Eurovision è finito, hai salvato i primi 7 ufficiali in Risultato e tutti sono davanti alla TV.'
    expect(nota(avvia)).toBe(quando)
    const manca = screen.getByRole('heading', { name: 'Prima di partire' })
    expect(tv.compareDocumentPosition(manca)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(manca.compareDocumentPosition(avvia)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // Resta anche a domanda aperta, e sparisce a show partito.
    api.stato.ufficiali[ED] = GIUSTO
    await act(async () => api.avvisa())
    await tocca('Avvia lo show')
    screen.getByText(quando)
    premi('Sì, avvia')
    await screen.findByText('Chi apre la classifica?')
    expect(screen.queryByText(quando)).toBeNull()
  })

  it('porta allo schermo TV', async () => {
    await apriShow()
    expect(screen.getByRole('link', { name: 'Apri lo schermo TV' }).getAttribute('href')).toBe('#/tv')
  })
})

describe('telecomando', () => {
  it('uno show intero: a ogni passo ci sono solo i comandi permessi', async () => {
    const { api } = await apriShow()
    premi('Avvia lo show')
    premi('Sì, avvia')
    await screen.findByText('Chi apre la classifica?')
    expect(comandi()).toEqual(['Vai in automatico', 'Gino da casa', 'Pina', 'Indietro', 'Ricomincia'])

    await tocca('Gino da casa')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    expect(comandi()).toEqual(['Mostra i punti', 'Continua in automatico', 'Indietro', 'Ricomincia'])
    expect(inTv()).toContain('Gino')
    expect(inTv()).not.toContain('12')

    await tocca('Mostra i punti')
    await screen.findByText('12 punti. Apre la classifica.')
    expect(comandi()).toEqual(['Continua in automatico', 'Pina', 'Indietro', 'Ricomincia'])

    await tocca('Pina')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    await tocca('Mostra i punti')
    await screen.findByText(/Vince Pina!/)
    expect(comandi()).toEqual(['Salva nello storico', 'Indietro'])

    await tocca('Salva nello storico')
    expect(avvisi()[0]).toContain('non si può più tornare indietro')
    premi('Sì, salva')
    await screen.findByText(/La serata è salvata/)
    expect(comandi()).toEqual([])
    expect(api.stato.edizioni[0]!.stato).toBe('conclusa')
    expect(api.stato.risultati[ED]).toHaveLength(3)
  })

  describe('i pronostici di chi è in scena', () => {
    const pronostici = () =>
      within(screen.getByRole('list', { name: 'I suoi pronostici' })).getAllByRole('listitem')
        .map((r) => [...r.children].map((c) => c.textContent))
    const inScena = async (chi: string, stato: Partial<StatoFinto> = {}) => {
      const { api } = await apriShow(stato)
      await fai(api, 'avvia_top5')
      await fai(api, 'scegli', chi)
      await screen.findByRole('button', { name: 'Mostra i punti' })
      return api
    }
    const DI_GINO = [['1', 'Malta'], ['2', 'Belgio'], ['3', 'Islanda'], ['4', 'Albania'], ['5', 'Cipro'], ['6', 'Norvegia'], ['7', 'Svezia']]

    it('scelto l’ospite sono senza punti; mostrati, ognuno ha i suoi; «Indietro» li toglie', async () => {
      const api = await inScena('gino')
      expect(pronostici()).toEqual(DI_GINO)
      expect(inTv()).not.toMatch(/punti|\+/)
      await tocca('Mostra i punti')
      await screen.findByText('12 punti. Apre la classifica.')
      expect(pronostici()).toEqual(DI_GINO.map((r, i) => [...r, i === 0 ? '+12' : '0']))
      await tocca('Indietro')
      await screen.findByRole('button', { name: 'Mostra i punti' })
      expect(pronostici()).toEqual(DI_GINO)
      expect(inTv()).not.toMatch(/punti|\+/)
      expect(api.stato.show[ED]!.passi).toHaveLength(2)
    })

    it('chi li ha indovinati tutti ha i punti di ogni posto', async () => {
      await inScena('pina')
      await tocca('Mostra i punti')
      await screen.findByText(/^52 punti/)
      expect(pronostici().map((r) => r[2])).toEqual(['+12', '+10', '+8', '+7', '+6', '+5', '+4'])
    })

    it('chi non ne ha indovinato nessuno vede solo zeri', async () => {
      await inScena('gino', { votiAltrui: { [ED]: { gino: ['c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'] } } })
      await tocca('Mostra i punti')
      await screen.findByText(/^0 punti/)
      expect(pronostici().map((r) => r[2])).toEqual(Array(7).fill('0'))
    })

    it('vengono solo dalla vista: nessun’altra lettura', async () => {
      const { api } = await apriShow()
      await fai(api, 'avvia_top5')
      const letture = (['canzoni', 'segreti', 'statoSerata'] as const).map((metodo) => vi.spyOn(api, metodo))
      await fai(api, 'scegli', 'gino')
      await waitFor(() => expect(pronostici()).toEqual(DI_GINO))
      for (const lettura of letture) expect(lettura).not.toHaveBeenCalled()
    })
  })

  it('un comando che non conosce non compare', async () => {
    const vista: VistaShow = {
      versione: 4, fase: 'fermo', azioni: ['avvia_piatti', 'piatto', 'svela', 'avvia_finale', 'prossimo'], top5Finito: false, piattiFinito: false,
    }
    await apriShow({ viste: { [ED]: vista } })
    expect(comandi()).toEqual(['Avvia lo show'])
    expect(screen.getByRole('main').textContent).not.toMatch(/piatt|finale della serata/i)
  })

  it('dopo il tocco tutto si disattiva fino alla risposta', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    const vero = api.showAzione
    let arriva = () => {}
    const spia = vi.spyOn(api, 'showAzione').mockImplementation(async (...a) => {
      await new Promise<void>((si) => (arriva = si))
      return vero(...a)
    })
    premi('Mostra i punti')
    premi('Mostra i punti')
    for (const nome of ['Mostra i punti', 'Indietro', 'Ricomincia']) expect(bottone(nome).disabled).toBe(true)
    await act(async () => arriva())
    await screen.findByText('12 punti. Apre la classifica.')
    expect(spia).toHaveBeenCalledOnce()
    await waitFor(() => expect(bottone('Pina').disabled).toBe(false))
  })

  it("se un'altra regia è andata avanti si allinea, senza errori né passi doppi", async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    const versione = (await api.showVista(ED)).versione
    // L'altra regia preme, ma qui l'avviso della diretta non è ancora arrivato.
    api.stato.show[ED]!.passi.push({ azione: 'mostra', persona: 'gino' })
    api.stato.show[ED]!.versione++
    premi('Mostra i punti')
    await screen.findByText('12 punti. Apre la classifica.')
    expect(api.stato.show[ED]!.versione).toBe(versione + 1)
    expect(avvisi()).toEqual([])
  })

  it('risposta persa ma passo fatto: mostra il passo, senza errori', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    rispostaPersa(api, 'showAzione')
    premi('Mostra i punti')
    await screen.findByText('12 punti. Apre la classifica.')
    expect(avvisi()).toEqual([])
  })

  it('passo non arrivato: lo dice e il comando resta', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    vi.spyOn(api, 'showAzione').mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Mostra i punti')
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    await tocca('Mostra i punti')
    await screen.findByText('12 punti. Apre la classifica.')
    expect(avvisi()).toEqual([])
  })

  it('«Indietro» dice che cosa toglie e lo toglie', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await fai(api, 'mostra')
    await screen.findByText('Indietro toglie dalla TV i punti di Gino.')
    await tocca('Indietro')
    await screen.findByText('Indietro annulla la scelta di Gino.')
    await tocca('Indietro')
    await screen.findByText('Indietro annulla l\'avvio dello show. La votazione resta chiusa.')
    await tocca('Indietro')
    await screen.findByRole('button', { name: 'Avvia lo show' })
    expect(comandi()).toEqual(['Avvia lo show'])
  })

  it('«Ricomincia» chiede conferma, e se lo show va avanti la domanda si chiude', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await fai(api, 'mostra')
    await tocca('Ricomincia')
    expect(avvisi()[0]).toContain('I voti restano')
    await fai(api, 'scegli', 'pina')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Sì, ricomincia' })).toBeNull())
    await tocca('Ricomincia')
    premi('Sì, ricomincia')
    await screen.findByText('Chi apre la classifica?')
    expect(api.stato.show[ED]!.passi).toEqual([{ azione: 'avvia_top5' }])
  })

  it('mentre salva nello storico gli altri comandi restano fermi', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    for (const chi of ['gino', 'pina']) {
      await fai(api, 'scegli', chi)
      await fai(api, 'mostra')
    }
    let fallisce = () => {}
    vi.spyOn(api, 'salvaEdizione').mockImplementation(() => new Promise((_, no) => (fallisce = () => no(new ErroreApi('rete')))))
    await tocca('Salva nello storico')
    expect(bottone('Indietro').disabled).toBe(false)
    premi('Sì, salva')
    expect(bottone('Indietro').disabled).toBe(true)
    await act(async () => fallisce())
    await waitFor(() => expect(bottone('Indietro').disabled).toBe(false))
  })

  it('dopo un passo confermato i comandi tornano solo a rilettura finita', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await tocca('Ricomincia')
    const vera = api.showVista
    let arriva = () => {}
    const spia = vi.spyOn(api, 'showVista').mockImplementation(async (ed) => {
      await new Promise<void>((si) => {
        const prima = arriva
        arriva = () => (prima(), si())
      })
      return vera(ed)
    })
    premi('Sì, ricomincia')
    await waitFor(() => expect(spia).toHaveBeenCalled())
    // Più dei 400 ms di pausa dopo un passo.
    await act(() => new Promise((si) => setTimeout(si, 600)))
    expect(bottone('Mostra i punti').disabled).toBe(true)
    expect(bottone('Indietro').disabled).toBe(true)
    spia.mockRestore()
    await act(async () => arriva())
    await screen.findByText('Chi apre la classifica?')
    await waitFor(() => expect(bottone('Indietro').disabled).toBe(false))
  })

  it('i nomi da scegliere sono in ordine alfabetico di nome', async () => {
    const nomi = ['Zoe', 'Ada', 'Mia', 'Bea']
    const { api } = await apriShow({
      persone: nomi.map((n) => persona(n, n)), partecipazioni: nomi.map((n) => parte(n)),
      votiAltrui: { [ED]: Object.fromEntries(nomi.map((n) => [n, GIUSTO])) },
    })
    await fai(api, 'avvia_top5')
    await screen.findByText('Chi apre la classifica?')
    expect(comandi().slice(1, 5)).toEqual(['Ada', 'Bea', 'Mia', 'Zoe'])
  })

  it('salvataggio con la risposta persa: dice che è fatto', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    for (const chi of ['gino', 'pina']) {
      await fai(api, 'scegli', chi)
      await fai(api, 'mostra')
    }
    rispostaPersa(api, 'salvaEdizione')
    await tocca('Salva nello storico')
    premi('Sì, salva')
    await screen.findByText('Fatto: la serata è salvata.')
    expect(document.body.textContent).not.toContain('Manca il collegamento')
  })
})

describe('in automatico', () => {
  afterEach(() => void vi.useRealTimers())
  // A mezzi secondi: dentro un solo `act` lo schermo si aggiorna alla fine, e un'attesa nata a metà non partirebbe.
  const passano = async (secondi: number) => {
    for (let passati = 0; passati < secondi; passati += 0.5) await act(() => vi.advanceTimersByTimeAsync(500))
  }
  const pronto = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await screen.findByText('Chi apre la classifica?')
    const spia = vi.spyOn(api, 'showAzione')
    return { api, spia, passi: () => spia.mock.calls.map(([, , azione, chi]) => (chi ? `${azione} ${chi}` : azione)) }
  }

  it('sorteggia chi tocca, dà i punti cinque secondi dopo le nazioni e alla fine si ferma', async () => {
    const { passi } = await pronto()
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    premi('Vai in automatico')
    expect(comandi()).toEqual(['Metti in pausa', 'Indietro', 'Ricomincia'])
    await passano(6)
    expect(passi()).toHaveLength(1)
    const primo = passi()[0]!
    // In TV la prima nazione compare dopo 24,6 secondi.
    await passano(28)
    expect(passi()).toHaveLength(1)
    await passano(4)
    expect(passi()).toEqual([primo, 'mostra'])
    await passano(18)
    expect(passi()).toHaveLength(3)
    expect(new Set([primo, passi()[2]])).toEqual(new Set(['scegli pina', 'scegli gino']))
    await passano(36)
    screen.getByText(/Vince Pina!/)
    await passano(60)
    expect(passi()).toHaveLength(4)
    expect(comandi()).not.toContain('Metti in pausa')
  })

  it('il sorteggio segue il caso', async () => {
    const primi = []
    for (const caso of [0, 0.99]) {
      const { passi } = await pronto()
      vi.spyOn(Math, 'random').mockReturnValue(caso)
      premi('Vai in automatico')
      await passano(6)
      primi.push(passi()[0])
      cleanup()
      vi.restoreAllMocks()
      vi.useRealTimers()
    }
    expect(new Set(primi).size).toBe(2)
  })

  it('in pausa non va avanti, e «Indietro» mette in pausa', async () => {
    const { passi } = await pronto()
    premi('Vai in automatico')
    premi('Metti in pausa')
    await passano(60)
    expect(passi()).toEqual([])
    premi('Vai in automatico')
    await passano(2)
    expect(passi()).toHaveLength(1)
    await tocca('Indietro')
    await passano(60)
    expect(passi()).toHaveLength(2)
    expect(bottone('Vai in automatico').disabled).toBe(false)
  })

  it('se un passo non arriva riprova da solo', async () => {
    const { spia, passi } = await pronto()
    spia.mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Vai in automatico')
    await passano(6)
    expect(passi()).toHaveLength(1)
    await passano(4)
    expect(passi()).toHaveLength(2)
    await screen.findByRole('button', { name: 'Mostra i punti' })
  })
})

describe('i suoni della TV', () => {
  const interruttore = (nome: string) => screen.getByRole('switch', { name: nome }) as HTMLButtonElement
  const accesi = () => ['Effetti', 'Musica'].map((nome) => interruttore(nome).getAttribute('aria-checked') === 'true')
  const nelDatabase = ({ audio_effetti, audio_musica }: Edizione) => [audio_effetti, audio_musica]
  const cambia = async (nome: string) => {
    await waitFor(() => expect(interruttore(nome).disabled).toBe(false))
    fireEvent.click(interruttore(nome))
  }

  it('«Effetti» e «Musica» si spengono e si riaccendono ognuno per conto suo, senza toccare lo show', async () => {
    const { api } = await apriShow()
    await fai(api, 'avvia_top5')
    await fai(api, 'scegli', 'gino')
    await screen.findByRole('button', { name: 'Mostra i punti' })
    const versione = (await api.showVista(ED)).versione
    expect(accesi()).toEqual([true, true])
    await cambia('Musica')
    await waitFor(() => expect(nelDatabase(api.stato.edizioni[0]!)).toEqual([true, false]))
    expect(accesi()).toEqual([true, false])
    expect(bottone('Mostra i punti').disabled).toBe(false)
    await cambia('Effetti')
    await waitFor(() => expect(nelDatabase(api.stato.edizioni[0]!)).toEqual([false, false]))
    await cambia('Musica')
    await waitFor(() => expect(nelDatabase(api.stato.edizioni[0]!)).toEqual([false, true]))
    expect(accesi()).toEqual([false, true])
    expect((await api.showVista(ED)).versione).toBe(versione)
  })

  it.each<Edizione['stato']>(['preparazione', 'conclusa'])('ci sono anche a serata %s', async (stato) => {
    const { api } = await apriShow({}, { stato })
    await cambia('Effetti')
    await waitFor(() => expect(nelDatabase(api.stato.edizioni[0]!)).toEqual([false, true]))
    await waitFor(() => expect(accesi()).toEqual([false, true]))
  })

  it('«Voce» si spegne e si riaccende da sola', async () => {
    const { api } = await apriShow()
    await cambia('Voce')
    await waitFor(() => expect(api.stato.edizioni[0]).toMatchObject({ audio_voce: false, audio_effetti: true, audio_musica: true }))
    await waitFor(() => expect(interruttore('Voce').getAttribute('aria-checked')).toBe('false'))
    await cambia('Voce')
    await waitFor(() => expect(api.stato.edizioni[0]!.audio_voce).toBe(true))
  })

  it('risponde subito al tocco e aspetta la risposta prima di prenderne un altro', async () => {
    const { api } = await apriShow()
    const vero = api.impostaAudio
    let arriva = () => {}
    const spia = vi.spyOn(api, 'impostaAudio').mockImplementation(async (...a) => {
      await new Promise<void>((si) => (arriva = si))
      return vero(...a)
    })
    await cambia('Effetti')
    expect(accesi()).toEqual([false, true])
    expect(interruttore('Musica').disabled).toBe(true)
    fireEvent.click(interruttore('Effetti'))
    expect(spia).toHaveBeenCalledOnce()
    await act(async () => arriva())
    await waitFor(() => expect(interruttore('Musica').disabled).toBe(false))
    expect(accesi()).toEqual([false, true])
  })

  it('se non riesce torna com’era e lo dice; se si è persa solo la risposta, nessun errore', async () => {
    const { api } = await apriShow()
    vi.spyOn(api, 'impostaAudio').mockRejectedValueOnce(new ErroreApi('rete'))
    await cambia('Musica')
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    expect(accesi()).toEqual([true, true])
    rispostaPersa(api, 'impostaAudio')
    await cambia('Musica')
    await waitFor(() => expect(accesi()).toEqual([true, false]))
    await waitFor(() => expect(interruttore('Musica').disabled).toBe(false))
    expect(avvisi()).toEqual([])
  })
})
