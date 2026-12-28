import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { PiattoFinto } from '../api/fintaPiatti'
import type { Edizione, VistaShow } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { riduci } from '../lib/foto'
import { apri, avvisi, campo, ED, parte, persona, premi, premiPronto, rispostaPersa, scrivi, titolo, vai } from './banco'

vi.mock('../lib/foto', () => ({ riduci: vi.fn(), riduciPerGalleria: vi.fn() }))

const ridotta = new Blob(['ridotta'])
beforeEach(() => void vi.mocked(riduci).mockReset().mockResolvedValue(ridotta))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const POSSIBILI = ['Uvetta', 'Capperi', 'Pinoli', 'Alici', 'Menta']
const piatto = (n: number, nome: string, altro: Partial<PiattoFinto> = {}): PiattoFinto => ({
  id: `p${n}`, ordine: n, nome, ingredienti: ['Farina', 'Uova'], immagine: null,
  opzioni: POSSIBILI.map((testo, i) => ({ id: `p${n}-${i}`, testo })), giusta: `p${n}-2`, ...altro,
})
const TRE = () => [piatto(1, 'Lasagne'), piatto(2, 'Torta'), piatto(3, 'Zuppa')]
const ospiti = {
  persone: [persona('gigi', 'Gigi'), persona('ada', 'Ada'), persona('casimiro', 'Casimiro')],
  partecipazioni: [parte('gigi'), parte('ada'), parte('casimiro', { presente: false })],
}
const RISPOSTE = { [ED]: { gigi: { p1: 'p1-2', p2: 'p2-0' } } }
const ACCESO = { piatti_esclusa: false, piatti_aperta: true }
const vista = (altro: Partial<VistaShow>): StatoFinto['viste'] =>
  ({ [ED]: { versione: 1, fase: 'fermo', azioni: [], top5Finito: false, piattiFinito: false, ...altro } })
const PARTITO = { viste: vista({ fase: 'piatti' }) }

async function pronti(piatti: PiattoFinto[] = TRE(), stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = ACCESO) {
  const tutto = apri('piatti', { ...ospiti, piatti: { [ED]: piatti }, ...stato }, edizione)
  await titolo('Gioco della serata')
  return tutto
}

const riquadro = (nome: string) => within(screen.getByRole('region', { name: nome }))
const interruttore = () => screen.getByRole('switch', { name: 'Gioco della serata' }) as HTMLButtonElement
const acceso = () => interruttore().getAttribute('aria-checked') === 'true'
const nomi = () => riquadro('I piatti').getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const del = (nome: string) => within(screen.getByRole('heading', { level: 3, name: nome }).closest('li')!)
const premiDi = (nome: string, tasto: string | RegExp) => fireEvent.click(del(nome).getByRole('button', { name: tasto }))
const giusto = (n: number) => screen.getByRole('radio', { name: new RegExp(`È quello giusto.*${n}`) }) as HTMLInputElement
const nonCe = (tasto: string | RegExp) => expect(screen.queryByRole('button', { name: tasto })).toBeNull()

function compila({ nome = 'Focaccia', ingredienti = 'Farina\n\n  Olio  \n', possibili = POSSIBILI, giusta = 3 } = {}) {
  scrivi('Nome del piatto', nome)
  scrivi(/Ingredienti visibili/, ingredienti)
  possibili.forEach((testo, i) => scrivi(`Possibile ingrediente ${i + 1}`, testo))
  if (giusta) fireEvent.click(giusto(giusta))
}
const scegliFoto = (nome = /foto/) =>
  act(async () => void fireEvent.change(campo(nome), { target: { files: [new File(['x'], 'cena.jpg', { type: 'image/jpeg' })] } }))

describe('interruttore', () => {
  it('spento e acceso dicono che cosa succede; senza risposte non chiede conferma', async () => {
    const { api } = await pronti(TRE(), {}, {})
    expect(acceso()).toBe(false)
    screen.getByText('Spento: gli ospiti non lo vedono e la serata finisce con il podio Eurovision.')
    expect(screen.queryByRole('region', { name: 'Risposte' })).toBeNull()
    fireEvent.click(interruttore())
    await screen.findByText('Acceso: chi è alla festa può già rispondere.')
    expect(acceso()).toBe(true)
    expect(api.stato.edizioni[0]).toMatchObject(ACCESO)
    await waitFor(() => expect(interruttore().disabled).toBe(false))
    fireEvent.click(interruttore())
    await screen.findByText(/^Spento:/)
    expect(api.stato.edizioni[0]!.piatti_esclusa).toBe(true)
  })

  it('a serata non in corso non dice che si può già rispondere', async () => {
    await pronti(TRE(), {}, { ...ACCESO, stato: 'preparazione' })
    screen.getByText('Acceso: si risponde quando la serata è in corso.')
  })

  it('con delle risposte chiede conferma, e i piatti restano', async () => {
    const { api } = await pronti(TRE(), { risposte: structuredClone(RISPOSTE) })
    fireEvent.click(interruttore())
    expect(avvisi()).toEqual(['Vuoi spegnere il gioco? Piatti e risposte restano: se lo riaccendi li ritrovi.'])
    premi('Annulla')
    expect(avvisi()).toEqual([])
    expect(acceso()).toBe(true)
    fireEvent.click(interruttore())
    premi('Sì, spegni')
    await screen.findByText(/^Spento:/)
    expect(avvisi()).toEqual([])
    expect(api.stato.risposte).toEqual(RISPOSTE)
    expect(nomi()).toEqual(['Lasagne', 'Torta', 'Zuppa'])
  })

  it('spento ma risposta persa: lo dice', async () => {
    const { api } = await pronti()
    rispostaPersa(api, 'escludiGioco')
    fireEvent.click(interruttore())
    await screen.findByText('Fatto: «Gioco della serata» è spento.')
    await waitFor(() => expect(screen.queryByText(/Manca il collegamento/)).toBeNull())
  })

  it('se le risposte sono chiuse e il gioco non è partito si riaprono', async () => {
    const { api } = await pronti(TRE(), {}, { piatti_esclusa: false })
    screen.getByText('Le risposte sono chiuse.')
    expect(screen.queryByText(/può già rispondere/)).toBeNull()
    premi('Riapri le risposte')
    await screen.findByText('Acceso: chi è alla festa può già rispondere.')
    expect(api.stato.edizioni[0]!.piatti_aperta).toBe(true)
    nonCe('Riapri le risposte')
  })

  it('a gioco partito le risposte non si riaprono', async () => {
    await pronti(TRE(), PARTITO, { piatti_esclusa: false })
    nonCe('Riapri le risposte')
    expect(screen.queryByText(/può già rispondere/)).toBeNull()
  })

  it('finito in TV si annulla: riparte da capo, le risposte restano e si possono cambiare', async () => {
    const { api } = await pronti([piatto(1, 'Lasagne')], { risposte: { [ED]: { gigi: { p1: 'p1-2' } } } }, { ...ACCESO, top5_esclusa: true })
    for (const azione of ['avvia_piatti', 'piatto', 'svela'] as const) {
      await act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione)))
    }
    await premiPronto('Annulla il gioco e riapri le risposte')
    premi('Sì, annulla e riapri')
    await screen.findByText('Acceso: chi è alla festa può già rispondere.')
    expect((await api.showVista(ED)).fase).toBe('fermo')
    expect(api.stato.risposte[ED]).toEqual({ gigi: { p1: 'p1-2' } })
    nonCe('Annulla il gioco e riapri le risposte')
  })

  it('finito ma con altro in TV rimanda a «Votazione»', async () => {
    await pronti(TRE(), { viste: vista({ fase: 'top5', piattiFinito: true }) }, { piatti_esclusa: false })
    nonCe('Annulla il gioco e riapri le risposte')
    screen.getByText(/Per rifarlo da capo premi/)
  })
})

describe('nome del gioco', () => {
  it('si cambia, e la pagina lo mostra subito', async () => {
    const { api } = await pronti()
    const salva = () => fireEvent.click(riquadro('Nome del gioco').getByRole('button', { name: 'Salva' }))
    expect(campo('Come si chiama').value).toBe('Gioco della serata')
    scrivi('Come si chiama', '  ')
    salva()
    screen.getByText('Scrivi il nome del gioco.')
    scrivi('Come si chiama', ' Indovina  il sapore ')
    salva()
    await screen.findByText('Nome salvato.')
    expect(api.stato.edizioni[0]!.nome_gioco2).toBe('Indovina il sapore')
    await titolo('Indovina il sapore')
    screen.getByRole('switch', { name: 'Indovina il sapore' })
  })

  it('a serata conclusa non si cambia più', async () => {
    await pronti(TRE(), {}, { ...ACCESO, stato: 'conclusa' })
    expect(screen.queryByRole('region', { name: 'Nome del gioco' })).toBeNull()
  })
})

describe('punti', () => {
  it('si cambiano, da 1 a 100', async () => {
    const { api } = await pronti()
    const salva = () => fireEvent.click(riquadro('Punti').getByRole('button', { name: 'Salva' }))
    const punti = 'Quanti punti, da 1 a 100'
    expect(campo(punti).value).toBe('1')
    expect(riquadro('Punti').getByRole('button', { name: 'Salva' })).toHaveProperty('disabled', true)
    for (const no of ['0', '101', '2,5', '']) {
      scrivi(punti, no)
      salva()
      screen.getByText('Scrivi un numero da 1 a 100.')
    }
    expect(api.stato.edizioni[0]!.punti_piatto).toBe(1)
    scrivi(punti, '3')
    salva()
    await screen.findByText('Punti salvati.')
    expect(api.stato.edizioni[0]!.punti_piatto).toBe(3)
    expect(campo(punti).value).toBe('3')
  })

  it('a gioco partito si leggono soltanto', async () => {
    await pronti(TRE(), PARTITO, { piatti_esclusa: false, punti_piatto: 2 })
    screen.getByText('Ogni ingrediente indovinato vale 2 punti.')
    expect(riquadro('Punti').queryByRole('button', { name: 'Salva' })).toBeNull()
  })
})

describe('elenco', () => {
  it('mostra tutto di ogni piatto, e quello giusto a parole', async () => {
    await pronti([piatto(1, 'Lasagne', { immagine: 'l.jpg' }), piatto(2, 'Torta')], { file: { 'l.jpg': 'finta:l' } })
    const lasagne = del('Lasagne')
    lasagne.getByText('Ingredienti: Farina, Uova')
    expect(lasagne.getAllByRole('listitem').map((r) => r.textContent)).toEqual(['Uvetta', 'Capperi', 'Pinoli (giusto)', 'Alici', 'Menta'])
    await waitFor(() => expect(document.querySelector('img.foto-piatto')?.getAttribute('src')).toBe('finta:l'))
    expect(document.querySelectorAll('span.foto-piatto')).toHaveLength(1)
    expect(document.querySelector('span.foto-piatto')!.textContent).toBe('Torta')
  })

  it('si sposta su e giù', async () => {
    const { api } = await pronti()
    expect(del('Lasagne').getByRole('button', { name: 'Sposta su' })).toHaveProperty('disabled', true)
    expect(del('Zuppa').getByRole('button', { name: 'Sposta giù' })).toHaveProperty('disabled', true)
    premiDi('Lasagne', /Sposta giù/)
    await waitFor(() => expect(nomi()).toEqual(['Torta', 'Lasagne', 'Zuppa']))
    await waitFor(() => expect(del('Zuppa').getByRole('button', { name: /Sposta su/ })).toHaveProperty('disabled', false))
    premiDi('Zuppa', /Sposta su/)
    await waitFor(() => expect(nomi()).toEqual(['Torta', 'Zuppa', 'Lasagne']))
    expect(api.stato.piatti[ED]!.map((p) => [p.ordine, p.id])).toEqual([[1, 'p2'], [2, 'p3'], [3, 'p1']])
  })

  it('se spostarlo non riesce lo dice accanto a quel piatto', async () => {
    const { api } = await pronti()
    vi.spyOn(api, 'ordinaPiatti').mockRejectedValueOnce(new ErroreApi('rete'))
    premiDi('Torta', /Sposta su/)
    await waitFor(() => expect(del('Torta').getByRole('alert').textContent).toContain('Manca il collegamento'))
    expect(nomi()).toEqual(['Lasagne', 'Torta', 'Zuppa'])
  })

  it('si elimina solo dopo la conferma, con le sue risposte', async () => {
    const { api } = await pronti(TRE(), { risposte: structuredClone(RISPOSTE) })
    premiDi('Lasagne', /Elimina/)
    expect(avvisi()).toEqual(['Vuoi eliminare Lasagne? Spariscono anche le risposte già date a questo piatto.'])
    expect(api.stato.piatti[ED]).toHaveLength(3)
    premi('Sì, elimina')
    await waitFor(() => expect(nomi()).toEqual(['Torta', 'Zuppa']))
    expect(api.stato.risposte[ED]).toEqual({ gigi: { p2: 'p2-0' } })
  })

  it('dieci piatti: non se ne aggiungono altri', async () => {
    await pronti(Array.from({ length: 10 }, (_, i) => piatto(i + 1, `Piatto ${i + 1}`)))
    nonCe('Aggiungi un piatto')
    screen.getByText('Sono 10: di più non se ne possono mettere.')
  })

  it('a gioco partito non si aggiunge e non si elimina, ma si corregge', async () => {
    const { api } = await pronti(TRE(), PARTITO, { piatti_esclusa: false })
    nonCe('Aggiungi un piatto')
    nonCe(/Elimina/)
    premiDi('Torta', /Modifica/)
    expect(campo('Possibile ingrediente 1').matches(':disabled')).toBe(true)
    scrivi('Nome del piatto', 'Torta di mele')
    premi('Salva il piatto')
    await waitFor(() => expect(nomi()).toEqual(['Lasagne', 'Torta di mele', 'Zuppa']))
    expect(api.stato.piatti[ED]![1]!.giusta).toBe('p2-2')
  })

  it('a serata conclusa si legge soltanto', async () => {
    await pronti(TRE(), { risposte: RISPOSTE }, { ...ACCESO, stato: 'conclusa' })
    expect(nomi()).toEqual(['Lasagne', 'Torta', 'Zuppa'])
    expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([])
    expect(within(screen.getByRole('main')).queryAllByRole('switch')).toEqual([])
    expect(within(screen.getByRole('main')).queryAllByRole('textbox')).toEqual([])
    screen.getByText('La serata è conclusa: qui si può solo leggere.')
  })
})

describe('modulo', () => {
  it('aggiunge un piatto completo', async () => {
    const { api } = await pronti([])
    vi.spyOn(api, 'salvaPiatto')
    screen.getByText(/Non ci sono ancora piatti/)
    premi('Aggiungi un piatto')
    compila()
    premi('Salva il piatto')
    await waitFor(() => expect(nomi()).toEqual(['Focaccia']))
    expect(vi.mocked(api.salvaPiatto).mock.calls).toEqual([[ED, {
      id: undefined, ordine: 1, nome: 'Focaccia', ingredienti: ['Farina', 'Olio'],
      misterioso: 'Pinoli', sbagliate: ['Uvetta', 'Capperi', 'Alici', 'Menta'],
    }]])
    await premiPronto('Aggiungi un piatto')
    expect(campo('Nome del piatto').value).toBe('')
  })

  it.each([
    ['il nome', { nome: '  ' }, 'Scrivi il nome del piatto.'],
    ['gli ingredienti', { ingredienti: ' \n ' }, 'Scrivi almeno un ingrediente.'],
    ['un possibile', { possibili: ['Uvetta', 'Capperi', ' ', 'Alici', 'Menta'] }, 'Scrivi un ingrediente.'],
    ['quello giusto', { giusta: 0 }, 'Segna quello giusto.'],
    ['doppione', { possibili: ['Caffè', 'Capperi', ' CAFFE ', 'Alici', 'Menta'] }, 'È uguale al possibile ingrediente 1.'],
    ['già visibile', { possibili: ['Uvetta', 'Capperi', 'Pinoli', 'Alici', 'farina'] }, 'È già fra gli ingredienti visibili.'],
  ])('manca o non va %s: lo dice e non chiama il database', async (_caso, dati, testo) => {
    const { api } = await pronti([])
    vi.spyOn(api, 'salvaPiatto')
    premi('Aggiungi un piatto')
    compila(dati)
    expect(avvisi()).toEqual([])
    premi('Salva il piatto')
    expect(avvisi()).toEqual([testo])
    expect(api.salvaPiatto).not.toHaveBeenCalled()
    compila()
    expect(avvisi()).toEqual([])
  })

  it('modifica: tutto è già scritto, e «Lascia com’era» non cambia nulla', async () => {
    const { api } = await pronti()
    vi.spyOn(api, 'salvaPiatto')
    premiDi('Torta', /Modifica/)
    expect(campo('Nome del piatto').value).toBe('Torta')
    expect(campo(/Ingredienti visibili/).value).toBe('Farina\nUova')
    expect(campo('Possibile ingrediente 3').value).toBe('Pinoli')
    expect([1, 2, 3, 4, 5].map((n) => giusto(n).checked)).toEqual([false, false, true, false, false])
    scrivi('Nome del piatto', 'Altro')
    premi("Lascia com'era")
    expect(nomi()).toEqual(['Lasagne', 'Torta', 'Zuppa'])
    premiDi('Torta', /Modifica/)
    fireEvent.click(giusto(1))
    premi('Salva il piatto')
    await waitFor(() => expect(del('Torta').getByText(/giusto/).closest('li')!.textContent).toContain('Uvetta'))
    expect(vi.mocked(api.salvaPiatto).mock.calls[0]![1]).toMatchObject({ id: 'p2', ordine: 2, misterioso: 'Uvetta' })
  })

  it('se qualcuno ha già risposto spiega come rifarlo, e ciò che si è scritto resta', async () => {
    await pronti(TRE(), { risposte: RISPOSTE })
    premiDi('Lasagne', /Modifica/)
    scrivi('Possibile ingrediente 1', 'Zafferano')
    premi('Salva il piatto')
    await waitFor(() => expect(avvisi()[0]).toMatch(/^Qualcuno ha già risposto a questo piatto.*«Elimina»/))
    expect(campo('Possibile ingrediente 1').value).toBe('Zafferano')
  })

  it('la bozza resta cambiando sezione, e un aggiornamento non la copre', async () => {
    const { api } = await pronti()
    premi('Aggiungi un piatto')
    compila()
    premiDi('Torta', /Modifica/)
    vai('serata')
    await titolo('Votazione')
    vai('piatti')
    await titolo('Gioco della serata')
    await act(async () => api.avvisa())
    const nuovo = within(screen.getByRole('form', { name: 'Nuovo piatto' }))
    expect((nuovo.getByLabelText('Nome del piatto') as HTMLInputElement).value).toBe('Focaccia')
    expect((nuovo.getAllByRole('radio')[2] as HTMLInputElement).checked).toBe(true)
    screen.getByRole('form', { name: 'Torta' })
  })

  it('risposta persa su un piatto nuovo: premendo di nuovo non si duplica', async () => {
    const { api } = await pronti()
    rispostaPersa(api, 'salvaPiatto')
    premi('Aggiungi un piatto')
    compila()
    premi('Salva il piatto')
    await screen.findByText(/È già in elenco/)
    expect(screen.queryByText(/Manca il collegamento/)).toBeNull()
    premi('Salva il piatto')
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    expect(api.stato.piatti[ED]!.map((p) => p.nome)).toEqual(['Lasagne', 'Torta', 'Zuppa', 'Focaccia'])
  })

  it('risposta persa, poi un altro nome e un altro errore: resta un piatto solo, con il nome nuovo', async () => {
    const { api } = await pronti()
    rispostaPersa(api, 'salvaPiatto')
    premi('Aggiungi un piatto')
    compila()
    premi('Salva il piatto')
    await screen.findByText(/È già in elenco/)
    scrivi('Nome del piatto', 'Focaccia ligure')
    vi.mocked(api.salvaPiatto).mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Salva il piatto')
    await waitFor(() => expect(api.salvaPiatto).toHaveBeenCalledTimes(2))
    await screen.findByText(/È già in elenco/)
    premi('Salva il piatto')
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    expect(api.stato.piatti[ED]!.map((p) => p.nome)).toEqual(['Lasagne', 'Torta', 'Zuppa', 'Focaccia ligure'])
  })

  it('un piatto nuovo con il nome di uno che c’è già non lo sostituisce', async () => {
    const { api } = await pronti()
    premi('Aggiungi un piatto')
    compila({ nome: 'Torta' })
    premi('Salva il piatto')
    await waitFor(() => expect(nomi()).toEqual(['Lasagne', 'Torta', 'Zuppa', 'Torta']))
    expect(api.stato.piatti[ED]).toHaveLength(4)
  })
})

describe('foto', () => {
  it('di un piatto nuovo si carica dopo il salvataggio', async () => {
    const { api } = await pronti([])
    const carica = vi.spyOn(api, 'caricaFotoPiatto')
    premi('Aggiungi un piatto')
    compila()
    await scegliFoto()
    expect(vi.mocked(riduci).mock.calls[0]!.slice(1)).toEqual([1600, false])
    screen.getByText('Foto scelta: si carica quando salvi il piatto.')
    expect(carica).not.toHaveBeenCalled()
    premi('Salva il piatto')
    await waitFor(() => expect(nomi()).toEqual(['Focaccia']))
    expect(carica).toHaveBeenCalledExactlyOnceWith(ED, api.stato.piatti[ED]![0]!.id, ridotta)
    expect(api.stato.piatti[ED]![0]!.immagine).not.toBeNull()
    expect(avvisi()).toEqual([])
  })

  it('se non arriva il piatto resta salvato, e lo dice', async () => {
    const { api } = await pronti([])
    vi.spyOn(api, 'caricaFotoPiatto').mockRejectedValueOnce(new ErroreApi('rete'))
    premi('Aggiungi un piatto')
    compila()
    await scegliFoto()
    premi('Salva il piatto')
    await screen.findByText(/^Il piatto è salvato, ma la foto non è arrivata\./)
    expect(screen.queryByRole('form')).toBeNull()
    expect(api.stato.piatti[ED]).toHaveLength(1)
    vai('serata')
    await titolo('Votazione')
    vai('piatti')
    await titolo('Gioco della serata')
    screen.getByText(/^Il piatto è salvato, ma la foto non è arrivata\./)
    premiDi('Focaccia', /Modifica/)
    await scegliFoto()
    premi("Lascia com'era")
    expect(screen.queryByText(/la foto non è arrivata/)).toBeNull()
  })

  it('di un piatto salvato si aggiunge, si cambia e si toglie subito', async () => {
    const { api } = await pronti()
    const immagine = () => api.stato.piatti[ED]![0]!.immagine
    premiDi('Lasagne', /Modifica/)
    scrivi('Nome del piatto', 'Lasagne verdi')
    await scegliFoto(/Aggiungi una foto/)
    const prima = immagine()
    expect(prima).not.toBeNull()
    await scegliFoto(/Cambia foto/)
    expect(immagine()).not.toBe(prima)
    premi('Togli la foto')
    await screen.findByLabelText(/Aggiungi una foto/)
    expect(immagine()).toBeNull()
    expect(campo('Nome del piatto').value).toBe('Lasagne verdi')
  })

  it('una foto che non si apre lo dice', async () => {
    await pronti([])
    vi.mocked(riduci).mockRejectedValueOnce(new ErroreApi('foto_illeggibile'))
    premi('Aggiungi un piatto')
    await scegliFoto()
    expect(avvisi()).toEqual(["Questa foto non si apre. Provane un'altra."])
  })
})

describe('chi gioca', () => {
  const gioca = (nome: string) => riquadro('Chi gioca').getByRole('switch', { name: nome }) as HTMLButtonElement
  const stato = (nome: string) => gioca(nome).getAttribute('aria-checked')

  it('la regia spegne chi non gioca e lo riaccende; chi è da casa non è in elenco', async () => {
    const { api } = await pronti(TRE(), { ...structuredClone(ospiti), risposte: structuredClone(RISPOSTE) })
    expect(riquadro('Chi gioca').getAllByRole('switch').map((b) => b.textContent)).toEqual(['Ada', 'Gigi'])
    fireEvent.click(gioca('Gigi'))
    await waitFor(() => expect(stato('Gigi')).toBe('false'))
    expect(api.stato.partecipazioni.find((p) => p.persona === 'gigi')!.fuori_piatti).toBe(true)
    expect(riquadro('Risposte').getAllByRole('listitem').map((r) => r.textContent)).toEqual(['Ada: 0 piatti su 3'])
    await waitFor(() => expect(gioca('Ada').disabled).toBe(false))
    fireEvent.click(gioca('Ada'))
    await riquadro('Risposte').findByText('Per ora non gioca nessuno.')
    await waitFor(() => expect(gioca('Gigi').disabled).toBe(false))
    fireEvent.click(gioca('Gigi'))
    await waitFor(() => expect(stato('Gigi')).toBe('true'))
    expect(api.stato.risposte[ED]!.gigi).toEqual(RISPOSTE[ED]!.gigi)
  })

  it('a gioco partito non si cambia più; a gioco spento e a serata conclusa non c’è', async () => {
    await pronti(TRE(), PARTITO)
    expect(gioca('Gigi').disabled).toBe(true)
    riquadro('Chi gioca').getByText('Il gioco è già partito in TV: chi gioca non si cambia più.')
    cleanup()
    await pronti(TRE(), {}, {})
    expect(screen.queryByRole('region', { name: 'Chi gioca' })).toBeNull()
    cleanup()
    await pronti(TRE(), {}, { ...ACCESO, stato: 'conclusa' })
    expect(screen.queryByRole('region', { name: 'Chi gioca' })).toBeNull()
  })

  it('se non riesce lo dice e resta com’era', async () => {
    const { api } = await pronti()
    vi.spyOn(api, 'impostaFuoriPiatti').mockRejectedValueOnce(new ErroreApi('rete'))
    fireEvent.click(gioca('Gigi'))
    await riquadro('Chi gioca').findByRole('alert')
    expect(stato('Gigi')).toBe('true')
  })
})

describe('risposte', () => {
  const righe = () => riquadro('Risposte').getAllByRole('listitem').map((r) => r.textContent)

  it('quante ne ha date chi è alla festa, mai quali; si rileggono ogni 10 secondi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = await pronti(TRE(), { risposte: structuredClone(RISPOSTE) })
    expect(righe()).toEqual(['Ada: 0 piatti su 3', 'Gigi: 2 piatti su 3'])
    api.stato.risposte[ED]!.ada = { p1: 'p1-0' }
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    await waitFor(() => expect(righe()).toEqual(['Ada: 1 piatto su 3', 'Gigi: 2 piatti su 3']))
  })

  it('senza nessuno alla festa lo dice', async () => {
    await pronti(TRE(), { persone: [], partecipazioni: [] })
    riquadro('Risposte').getByText('Alla festa non è ancora entrato nessuno.')
  })
})
