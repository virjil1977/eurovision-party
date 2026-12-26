import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { edizioneFinta } from '../api/finta'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, bottone, campo, ED, parte, persona, premi, premiPronto, PROVA, scrivi, titolo } from './banco'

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

  it('correggendo tiene gli id: i voti restano', async () => {
    const { api } = apri('prepara')
    vi.spyOn(api, 'impostaCanzoni')
    await pronta()
    premi("Modifica l'elenco")
    const righe = testo().value.split('\n')
    expect(righe[0]).toBe('Malta; Artista 1; Titolo 1')
    screen.getByText('6 canzoni, come quelle già salvate.')
    expect(bottone('Salva le canzoni').disabled).toBe(true)
    incolla([righe[1], 'Malta; Artista 1; Titolo giusto', ...righe.slice(2), 'Grecia; X; Y'].join('\n'))
    screen.getByText('7 canzoni: 1 nuova, 1 corretta, ordine cambiato.')
    premi('Salva le canzoni')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(vi.mocked(api.impostaCanzoni).mock.calls[0]![1].map((r) => r.id))
      .toEqual(['c2', 'c1', 'c3', 'c4', 'c5', 'c6', undefined])
  })

  it('prima di togliere una canzone chiede conferma e dice quale', async () => {
    const { api } = apri('prepara')
    await pronta()
    premi("Modifica l'elenco")
    incolla(testo().value.split('\n').slice(1).join('\n'))
    premi('Salva le canzoni')
    expect(avvisi()[0]).toContain('Togli Malta')
    expect(api.stato.canzoni[ED]).toHaveLength(6)
    premi('Annulla')
    premi('Salva le canzoni')
    premi('Sì, togli e salva')
    await screen.findByRole('button', { name: "Modifica l'elenco" })
    expect(api.stato.canzoni[ED]!.map((c) => c.id)).toEqual(['c2', 'c3', 'c4', 'c5', 'c6'])
  })

  it('una canzone votata non si toglie: lo dice e il testo resta', async () => {
    const { api } = apri('prepara', {
      persone: [persona('gino', 'Gino')], partecipazioni: [parte('gino')],
      votiAltrui: { [ED]: { gino: ['c1', null, null, null, null] } },
    })
    await pronta()
    premi("Modifica l'elenco")
    const corto = testo().value.split('\n').slice(1).join('\n')
    incolla(corto)
    premi('Salva le canzoni')
    premi('Sì, togli e salva')
    await screen.findByText('Non puoi togliere una canzone che qualcuno ha già votato.')
    expect(testo().value).toBe(corto)
    expect(api.stato.canzoni[ED]).toHaveLength(6)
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
    screen.getByText('FESTA234')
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
    await waitFor(() => expect(screen.queryByText('FESTA234')).toBeNull())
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
