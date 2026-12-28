import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { edizioneFinta } from '../api/finta'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, bottone, campo, CANZONI, ED, parte, persona, premi, premiPronto, PROVA, rispostaPersa, scrivi, senzaEdizioni, titolo, vai } from './banco'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const riquadro = (nome: string) => within(screen.getByRole('region', { name: nome }))
const testo = () => campo(/Una riga per canzone/)
const incolla = (valore: string) => scrivi(/Una riga per canzone/, valore)
const pronta = () => titolo('Prepara')
const senzaCanzoni = () => ({ canzoni: {} })

describe('canzoni', () => {
  it('incolla, mostra in anteprima e salva', async () => {
    const { api } = apri('prepara', senzaCanzoni())
    await pronta()
    expect(bottone('Salva le canzoni').disabled).toBe(true)
    incolla('Italia; Tizio ; Canzone\n\n Malta;Aidan;Bella')
    screen.getByText('2 canzoni: 2 nuove.')
    premi('Salva le canzoni')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(api.stato.canzoni[ED]!.map((c) => [c.ordine, c.paese, c.artista, c.titolo])).toEqual([
      [1, 'Italia', 'Tizio', 'Canzone'], [2, 'Malta', 'Aidan', 'Bella'],
    ])
    expect(riquadro('Canzoni').getAllByRole('listitem').map((r) => r.textContent)).toEqual([
      '1ItaliaTizio, Canzone', '2MaltaAidan, Bella',
    ])
  })

  it('con un errore indica la riga e non lascia salvare', async () => {
    const { api } = apri('prepara', senzaCanzoni())
    vi.spyOn(api, 'impostaCanzoni')
    await pronta()
    incolla('Italia; Tizio\nMalta;Aidan;Bella')
    screen.getByText('Riga 1: manca il titolo.')
    expect(bottone('Salva le canzoni').disabled).toBe(true)
    premi('Salva le canzoni')
    expect(api.impostaCanzoni).not.toHaveBeenCalled()
  })

  it('il link YouTube si aggiunge, si rivede e si toglie; uno sbagliato si segnala con la riga', async () => {
    const { api } = apri('prepara')
    vi.spyOn(api, 'impostaCanzoni')
    await pronta()
    premi("Modifica l'elenco")
    const [prima, ...altre] = testo().value.split('\n')
    incolla([`${prima}; https://youtu.be/aB3_-x9ZkQ0?si=x`, `${altre[0]}; https://esempio.test/video`, ...altre.slice(1)].join('\n'))
    screen.getByText('Riga 2: il link non è quello di un video di YouTube.')
    expect(bottone('Salva le canzoni').disabled).toBe(true)
    expect(api.impostaCanzoni).not.toHaveBeenCalled()

    incolla([`${prima}; https://youtu.be/aB3_-x9ZkQ0?si=x`, ...altre].join('\n'))
    screen.getByText('8 canzoni: 1 corretta.')
    premi('Salva le canzoni')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(api.stato.canzoni[ED]!.map((c) => [c.id, c.video]).slice(0, 2)).toEqual([['c1', 'aB3_-x9ZkQ0'], ['c2', null]])
    const link = screen.getByRole('link', { name: 'Video di Titolo 1 (nuova scheda)' }) as HTMLAnchorElement
    expect(link.href).toBe('https://www.youtube.com/watch?v=aB3_-x9ZkQ0')

    premi("Modifica l'elenco")
    expect(testo().value.split('\n')[0]).toBe('Malta; Artista 1; Titolo 1; https://youtu.be/aB3_-x9ZkQ0')
  })

  it('correggendo tiene gli id: i voti restano', async () => {
    const { api } = apri('prepara')
    vi.spyOn(api, 'impostaCanzoni')
    await pronta()
    premi("Modifica l'elenco")
    const righe = testo().value.split('\n')
    expect(righe[0]).toBe('Malta; Artista 1; Titolo 1')
    screen.getByText('8 canzoni, come quelle già salvate.')
    expect(bottone('Salva le canzoni').disabled).toBe(true)
    incolla([righe[1], 'Malta; Artista 1; Titolo giusto', ...righe.slice(2), 'Lettonia; X; Y'].join('\n'))
    screen.getByText('9 canzoni: 1 nuova, 1 corretta, ordine cambiato.')
    premi('Salva le canzoni')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(vi.mocked(api.impostaCanzoni).mock.calls[0]![1].map((r) => r.id))
      .toEqual(['c2', 'c1', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', undefined])
  })

  it('prima di togliere una canzone chiede conferma e dice quale', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi("Modifica l'elenco")
    incolla(testo().value.split('\n').slice(1).join('\n'))
    premi('Salva le canzoni')
    expect(avvisi()[0]).toContain('Togli Malta')
    expect(api.stato.canzoni[ED]).toHaveLength(8)
    premi('Annulla')
    premi('Salva le canzoni')
    premi('Sì, togli e salva')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(api.stato.canzoni[ED]!.map((c) => c.id)).toEqual(['c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'])
  })

  it('una canzone votata non si toglie: lo dice e il testo resta', async () => {
    const { api } = apri('prepara', {
      persone: [persona('gino', 'Gino')], partecipazioni: [parte('gino')],
      votiAltrui: { [ED]: { gino: ['c1', null, null, null, null, null, null] } },
    })
    await pronta()
    premi("Modifica l'elenco")
    const corto = testo().value.split('\n').slice(1).join('\n')
    incolla(corto)
    premi('Salva le canzoni')
    premi('Sì, togli e salva')
    await screen.findByText('Non puoi togliere una canzone che qualcuno ha già votato.')
    expect(testo().value).toBe(corto)
    expect(api.stato.canzoni[ED]).toHaveLength(8)
  })

  it('un aggiornamento in arrivo non copre ciò che si sta scrivendo', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi("Modifica l'elenco")
    incolla('Italia; A; B')
    await act(async () => api.avvisa())
    expect(testo().value).toBe('Italia; A; B')
  })

  it('a serata conclusa non si modificano', async () => {
    apri('prepara', {}, { stato: 'conclusa' })
    await pronta()
    expect(screen.queryByRole('button', { name: "Modifica l'elenco" })).toBeNull()
  })
})

describe('inviti', () => {
  it('il QR porta alla festa, il link a chi è da casa', async () => {
    apri('prepara')
    await pronta()
    const base = `${location.origin}${import.meta.env.BASE_URL}`
    screen.getByRole('img', { name: `Codice QR di ${base}#/entra/FESTA234` })
    expect(screen.queryByText('FESTA234')).toBeNull()
    screen.getByText('CASA2345')
    expect(campo('Link per chi è da casa').value).toBe(`${base}#/entra/CASA2345`)
  })

  it('stampa', async () => {
    const stampa = vi.fn()
    vi.stubGlobal('print', stampa)
    apri('prepara')
    await pronta()
    premi('Stampa il QR')
    expect(stampa).toHaveBeenCalledOnce()
  })

  it('copia e condivide solo il link da casa', async () => {
    const writeText = vi.fn(async () => {})
    const share = vi.fn(async (_: ShareData) => {})
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText }, share }))
    apri('prepara')
    await pronta()
    premi('Copia il link')
    await screen.findByText('Link copiato.')
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#\/entra\/CASA2345$/))
    premi('Condividi il link')
    expect(share.mock.calls[0]![0].url).toMatch(/#\/entra\/CASA2345$/)
  })

  it('se non può copiare lo dice; dove non si può condividere il pulsante non c’è', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: undefined, share: undefined }))
    apri('prepara')
    await pronta()
    premi('Copia il link')
    await screen.findByText('Non riesco a copiarlo: selezionalo e copialo a mano.')
    expect(screen.queryByRole('button', { name: 'Condividi il link' })).toBeNull()
  })

  it('cambia i codici solo dopo la conferma', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi('Cambia i codici')
    expect(avvisi()[0]).toContain('smettono di funzionare')
    expect(api.stato.codici[0]!.codice).toBe('FESTA234')
    premi('Sì, cambia')
    await waitFor(() => expect(screen.queryByText('CASA2345')).toBeNull())
    expect(campo('Link per chi è da casa').value).toContain(api.stato.codici[0]!.codice_casa)
  })
})

describe('edizioni', () => {
  it('crea una prova senza conferma, e ci lavora subito', async () => {
    const { api } = apri('prepara')
    await pronta()
    scrivi('Anno', '2028')
    premi('Crea una prova')
    await waitFor(() => expect((campo('Edizione') as unknown as HTMLSelectElement).selectedOptions[0]!.text)
      .toBe('Prova 2028, in preparazione'))
    expect(api.stato.edizioni).toHaveLength(2)
  })

  it("l'edizione vera non si potrà eliminare: chiede conferma", async () => {
    const { api } = apri('prepara', { edizioni: [] })
    await screen.findByRole('button', { name: 'Crea una prova' })
    scrivi('Anno', '2027')
    premi("Crea l'edizione vera")
    expect(avvisi()[0]).toContain('non si può eliminare')
    expect(api.stato.edizioni).toHaveLength(0)
    premi('Sì, crea')
    await pronta()
    expect(api.stato.edizioni.map((e) => [e.anno, e.prova])).toEqual([[2027, false]])
  })

  it.each([['2027-02-01', '2027'], ['2026-12-26', '2027']])('il %s propone la finale del %s', async (oggi, anno) => {
    vi.useFakeTimers({ now: new Date(oggi), toFake: ['Date'] })
    apri('prepara', { edizioni: [] })
    await screen.findByRole('button', { name: 'Crea una prova' })
    expect(campo('Anno').value).toBe(anno)
  })

  it('non crea due prove dello stesso anno, né un anno impossibile', async () => {
    const { api } = apri('prepara', {}, { prova: true })
    vi.spyOn(api, 'creaEdizione')
    await pronta()
    scrivi('Anno', '2027')
    premi('Crea una prova')
    screen.getByText("C'è già una prova per il 2027: usa quella, o eliminala.")
    scrivi('Anno', '27')
    premi('Crea una prova')
    screen.getByText("Scrivi l'anno con quattro cifre, per esempio 2027.")
    expect(api.creaEdizione).not.toHaveBeenCalled()
  })

  it('mette in corso; per tornare in preparazione chiede conferma', async () => {
    const { api } = apri('prepara', {}, { stato: 'preparazione' })
    const stato = () => api.stato.edizioni[0]!.stato
    await pronta()
    premi('Metti in corso')
    await premiPronto('Rimetti in preparazione')
    expect(stato()).toBe('in_corso')
    premi('Sì, rimetti')
    await screen.findByRole('button', { name: 'Metti in corso' })
    expect(stato()).toBe('preparazione')
  })

  describe('rimettere in preparazione riporta tutto all’inizio', () => {
    const TUTTI = CANZONI.slice(0, 7).map((c) => c.id)
    const conVoti = { canzoni: { [ED]: CANZONI.slice(0, 7) }, votiAltrui: { [ED]: { pina: TUTTI } }, ufficiali: { [ED]: TUTTI }, persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina')] }
    const rimetti = async () => {
      await premiPronto('Rimetti in preparazione')
      const domanda = avvisi()[0]
      premi('Sì, rimetti')
      await screen.findByRole('button', { name: 'Metti in corso' })
      return domanda
    }

    it('se è chiusa, senza doverlo chiedere', async () => {
      const { api } = apri('prepara', conVoti, { top5_aperta: false, foto_aperte: false })
      await pronta()
      expect(await rimetti()).toContain('Voti, risposte, note e foto restano.')
      expect(api.stato.edizioni[0]).toMatchObject({ stato: 'preparazione', top5_aperta: true, piatti_aperta: false, foto_aperte: true })
      expect(api.stato.votiAltrui[ED]!.pina).toEqual(TUTTI)
    })

    it('anche a show partito, che riparte da capo, con le risposte del Gioco della serata', async () => {
      const { api } = apri('prepara', conVoti, { piatti_esclusa: false })
      for (const [azione, chi] of [['avvia_top5'], ['scegli', 'pina'], ['mostra']] as const) {
        await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)
      }
      await pronta()
      await rimetti()
      expect(api.stato.edizioni[0]).toMatchObject({ stato: 'preparazione', top5_aperta: true, piatti_aperta: true })
      expect((await api.showVista(ED)).fase).toBe('fermo')
    })

    it('se era già aperta resta aperta; senza abbastanza canzoni resta chiusa', async () => {
      const aperta = apri('prepara', conVoti, { top5_aperta: true })
      await pronta()
      await rimetti()
      expect(aperta.api.stato.edizioni[0]!.top5_aperta).toBe(true)
      cleanup()
      const vuota = apri('prepara', { canzoni: { [ED]: CANZONI.slice(0, 3) } }, { top5_aperta: false })
      await pronta()
      await rimetti()
      expect(vuota.api.stato.edizioni[0]!.top5_aperta).toBe(false)
    })

    it.each([true, false])('chi aveva chiuso il suo voto può cambiarlo, con la votazione aperta: %s', async (top5_aperta) => {
      const { api } = apri('prepara', {
        ...conVoti, persone: [persona('pina', 'Pina'), persona('gino', 'Gino')],
        partecipazioni: [parte('pina', { top5_chiuso: true }), parte('gino')],
      }, { top5_aperta })
      await pronta()
      await rimetti()
      expect(api.stato.partecipazioni.map((p) => p.top5_chiuso)).toEqual([false, false])
      expect(api.stato.edizioni[0]).toMatchObject({ stato: 'preparazione', top5_aperta: true })
      expect(api.stato.votiAltrui[ED]!.pina).toEqual(TUTTI)
    })

    it('il gioco della serata si riapre per conto suo, anche senza canzoni', async () => {
      const { api } = apri('prepara', { canzoni: {} }, { top5_aperta: false, piatti_esclusa: false, piatti_aperta: false })
      await pronta()
      await rimetti()
      expect(api.stato.edizioni[0]).toMatchObject({ stato: 'preparazione', top5_aperta: false, piatti_aperta: true })
    })
  })

  it("se un'altra serata è in corso lo spiega", async () => {
    const { api } = apri('prepara', {
      edizioni: [edizioneFinta({ stato: 'preparazione' }), edizioneFinta({ id: PROVA, prova: true })],
    })
    await pronta()
    scrivi('Edizione', ED)
    await premiPronto('Metti in corso')
    await screen.findByText("C'è già un'altra serata in corso.")
    expect(api.stato.edizioni[0]!.stato).toBe('preparazione')
  })

  it('elimina solo una prova, dopo la conferma', async () => {
    const { api } = apri('prepara', {
      edizioni: [edizioneFinta({ stato: 'preparazione' }), edizioneFinta({ id: PROVA, prova: true })],
      persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina', { edizione: PROVA })],
    })
    await pronta()
    premi('Elimina la prova')
    expect(avvisi()[0]).toContain('Non si torna indietro')
    expect(api.stato.edizioni).toHaveLength(2)
    premi('Sì, elimina')
    await waitFor(() => expect(api.stato.edizioni.map((e) => e.id)).toEqual([ED]))
    await screen.findByRole('button', { name: 'Metti in corso' })
    expect(screen.queryByRole('button', { name: 'Elimina la prova' })).toBeNull()
  })

  it('due tocchi veloci fanno una richiesta sola, e se cade la rete lo dice', async () => {
    const { api } = apri('prepara', {}, { stato: 'preparazione' })
    await pronta()
    let cade = (_: unknown) => {}
    const prova = vi.spyOn(api, 'impostaStato').mockImplementation(() => new Promise((_, no) => (cade = no)))
    const tasto = bottone('Metti in corso')
    fireEvent.click(tasto)
    fireEvent.click(tasto)
    expect(prova).toHaveBeenCalledOnce()
    await act(async () => cade(new ErroreApi('rete')))
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
  })
})

describe('risposte perse', () => {
  const scelta = () => (campo('Edizione') as unknown as HTMLSelectElement).selectedOptions[0]!.text
  const creazioni = [
    ['prova', true, ['Crea una prova'], 'Prova 2028, in preparazione', 'Fatto: la prova 2028 è creata.'],
    ['vera', false, ["Crea l'edizione vera", 'Sì, crea'], '2028, in preparazione', "Fatto: l'edizione 2028 è creata."],
  ] as const
  const apriCon2028 = async () => {
    const { api } = apri('prepara')
    await pronta()
    // Il 2028 è l'anno proposto, non scritto: deve restare fermo anche così.
    vi.spyOn(api, 'creaEdizione')
    return api
  }
  const oggi = () => vi.useFakeTimers({ now: new Date('2027-12-01'), toFake: ['Date'] })

  it.each(creazioni)('edizione %s creata ma risposta persa: lo dice e la apre', async (_c, _prova, passi, nome, esito) => {
    oggi()
    const api = await apriCon2028()
    rispostaPersa(api, 'creaEdizione')
    passi.forEach(premi)
    await screen.findByText(esito)
    expect(scelta()).toBe(nome)
    expect(api.stato.edizioni).toHaveLength(2)
    expect(screen.queryByText(/Manca il collegamento/)).toBeNull()
  })

  it.each(creazioni)('edizione %s, senza rilettura: tiene anno e messaggio, e riprovando non ne crea un’altra', async (_c, _prova, passi, nome, esito) => {
    oggi()
    const api = await apriCon2028()
    rispostaPersa(api, 'creaEdizione')
    const torna = senzaEdizioni(api)
    passi.forEach(premi)
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    expect(campo('Anno').value).toBe('2028')
    torna()
    premi(passi.at(-1)!)
    await screen.findByText(esito)
    expect(scelta()).toBe(nome)
    expect(api.stato.edizioni.map((e) => e.anno)).toEqual([2027, 2028])
  })

  it.each(creazioni)('edizione %s mai arrivata: il messaggio resta e l’anno non si muove', async (_c, _prova, passi) => {
    oggi()
    const api = await apriCon2028()
    vi.mocked(api.creaEdizione).mockRejectedValueOnce(new ErroreApi('rete'))
    passi.forEach(premi)
    await screen.findByText('Manca il collegamento. Controlla la rete e riprova.')
    expect(campo('Anno').value).toBe('2028')
    expect(api.stato.edizioni).toHaveLength(1)
  })

  it('creata, ma le edizioni non si rileggono: appena tornano apre quella nuova', async () => {
    vi.useFakeTimers({ now: new Date('2027-12-01'), shouldAdvanceTime: true })
    const { api } = apri('prepara', { edizioni: [] })
    await screen.findByRole('button', { name: 'Crea una prova' })
    const vere = api.mieEdizioni.bind(api)
    // La lettura prima di creare riesce, quelle dopo no.
    const letture = vi.spyOn(api, 'mieEdizioni').mockImplementationOnce(vere).mockRejectedValue(new ErroreApi('rete'))
    premi('Crea una prova')
    await screen.findByText('Edizione creata. La apro appena torna il collegamento.')
    expect(screen.queryByText(/Non c'è ancora nessuna edizione/)).toBeNull()
    api.stato.edizioni.unshift(edizioneFinta())
    letture.mockImplementation(vere)
    await act(() => vi.advanceTimersByTimeAsync(3000))
    await waitFor(() => expect(scelta()).toBe('Prova 2028, in preparazione'))
    expect(screen.queryByText(/La apro appena/)).toBeNull()
  })

  it.each([
    ['in corso', 'preparazione', ['Metti in corso'], 'Fatto: la serata è in corso.', 'Rimetti in preparazione'],
    ['in preparazione', 'in_corso', ['Rimetti in preparazione', 'Sì, rimetti'], 'Fatto: la serata è in preparazione.', 'Metti in corso'],
  ] as const)('serata messa %s', async (_c, stato, passi, esito, dopo) => {
    const { api } = apri('prepara', {}, { stato })
    await pronta()
    rispostaPersa(api, 'impostaStato')
    passi.forEach(premi)
    await screen.findByText(esito)
    bottone(dopo)
    expect(screen.queryByText(/Manca il collegamento/)).toBeNull()
  })

  it('prova eliminata', async () => {
    const { api } = apri('prepara', { edizioni: [edizioneFinta({ id: PROVA, prova: true }), edizioneFinta({ stato: 'preparazione' })] })
    await pronta()
    rispostaPersa(api, 'eliminaProva')
    premi('Elimina la prova')
    premi('Sì, elimina')
    await screen.findByText('Fatto: la prova 2027 è eliminata.')
    expect(scelta()).toBe('2027, in preparazione')
  })

  it('codici cambiati: non invita a cambiarli di nuovo', async () => {
    const { api } = apri('prepara')
    await pronta()
    rispostaPersa(api, 'rigeneraCodice')
    premi('Cambia i codici')
    premi('Sì, cambia')
    await screen.findByText('Fatto: i codici sono cambiati.')
    bottone('Cambia i codici')
    expect(screen.queryByText(/Manca il collegamento/)).toBeNull()
  })

  it('canzoni salvate', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi("Modifica l'elenco")
    incolla(`${testo().value}\nLettonia; X; Y`)
    rispostaPersa(api, 'impostaCanzoni')
    premi('Salva le canzoni')
    await screen.findByText('9 canzoni, come quelle già salvate.')
    await waitFor(() => expect(screen.queryByText('Salvo…')).toBeNull())
    expect(screen.queryByText(/Manca il collegamento/)).toBeNull()
  })
})

describe('bozza e domande delle canzoni', () => {
  it('cambiando sezione o edizione il testo non salvato resta alla sua edizione', async () => {
    apri('prepara', { edizioni: [edizioneFinta(), edizioneFinta({ id: PROVA, prova: true, stato: 'preparazione' })] })
    await pronta()
    premi("Modifica l'elenco")
    incolla('Italia; A; B')
    vai('serata')
    await titolo('Votazione')
    vai('prepara')
    await pronta()
    expect(testo().value).toBe('Italia; A; B')
    scrivi('Edizione', PROVA)
    await waitFor(() => expect(testo().value).toBe(''))
    scrivi('Edizione', ED)
    await waitFor(() => expect(testo().value).toBe('Italia; A; B'))
    premi("Lascia com'era")
    bottone("Modifica l'elenco")
  })

  it('se da un altro dispositivo cambia ciò che si toglierebbe, la domanda si chiude', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi("Modifica l'elenco")
    incolla(testo().value.split('\n').slice(1).join('\n'))
    premi('Salva le canzoni')
    api.stato.canzoni[ED]!.push({ id: 'c9', ordine: 9, paese: 'Lettonia', artista: 'X', titolo: 'Y', video: null })
    await act(async () => api.avvisa())
    await screen.findByText(/2 da togliere/)
    expect(screen.queryByRole('button', { name: 'Sì, togli e salva' })).toBeNull()
  })

  it('se fra più canzoni tolte una è votata, suggerisce di toglierle una alla volta', async () => {
    apri('prepara', {
      persone: [persona('gino', 'Gino')], partecipazioni: [parte('gino')],
      votiAltrui: { [ED]: { gino: ['c1', null, null, null, null, null, null] } },
    })
    await pronta()
    premi("Modifica l'elenco")
    incolla(testo().value.split('\n').slice(2).join('\n'))
    premi('Salva le canzoni')
    premi('Sì, togli e salva')
    await screen.findByText(/già votato\. Per scoprire quale, toglile una alla volta\./)
  })
})
