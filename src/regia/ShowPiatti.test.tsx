import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { PiattoFinto } from '../api/fintaPiatti'
import type { AzioneShow, Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, bottone, ED, parte, persona, premi, rispostaPersa, titolo, vai } from './banco'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const GIUSTO = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']
const POSSIBILI = ['Uvetta', 'Capperi', 'Pinoli', 'Alici', 'Menta']
const piatto = (n: number, nome: string, giusta: number): PiattoFinto => ({
  id: `p${n}`, ordine: n, nome, ingredienti: ['Farina'], allergeni: 'glutine', immagine: null,
  opzioni: POSSIBILI.map((testo, i) => ({ id: `p${n}-${i}`, testo })), giusta: `p${n}-${giusta}`,
})
/** Pina è prima nell'Eurovision (52 a 12), ma Lia indovina i due piatti, da 50 punti l'uno. Ada non fa nulla, Gino è da casa. */
const festa: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina'), persona('gino', 'Gino'), persona('lia', 'Lia'), persona('ada', 'Ada')],
  partecipazioni: [parte('pina'), parte('gino', { presente: false }), parte('lia'), parte('ada')],
  votiAltrui: { [ED]: { pina: GIUSTO, gino: GIUSTO, lia: ['c1', 'c6', 'c2', 'c3', 'c4', 'c5', 'c8'] } },
  ufficiali: { [ED]: GIUSTO },
  piatti: { [ED]: [piatto(1, 'Lasagne', 0), piatto(2, 'Torta', 2)] },
  risposte: { [ED]: { pina: { p1: 'p1-1' }, lia: { p1: 'p1-0', p2: 'p2-2' } } },
}
const ACCESO: Partial<Edizione> = { piatti_esclusa: false, piatti_aperta: true, punti_piatto: 50 }
const TOP5: [AzioneShow, string?][] = [
  ['avvia_top5'], ...['gino', 'lia', 'pina'].flatMap((chi): [AzioneShow, string?][] => [['scegli', chi], ['mostra']]),
]
const PIATTI: [AzioneShow, string?][] = [['avvia_piatti'], ['piatto'], ['svela'], ['piatto'], ['svela']]

const apriShow = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}) => {
  const aperta = apri('show', { ...structuredClone(festa), ...stato }, { ...ACCESO, ...edizione })
  await titolo('Show')
  return aperta
}
type Finta = Awaited<ReturnType<typeof apriShow>>['api']
/** Passi fatti da un'altra regia. */
const fai = async (api: Finta, ...passi: [AzioneShow, string?][]) => {
  for (const [azione, chi] of passi) {
    await act(async () => void (await api.showAzione(ED, (await api.showVista(ED)).versione, azione, chi)))
  }
}
/** Preme appena si può: dopo un passo i pulsanti restano fermi un attimo. */
const tocca = async (nome: string) => {
  await waitFor(() => expect(bottone(nome).disabled).toBe(false))
  premi(nome)
}
const comandi = () =>
  within(screen.getByRole('main')).queryAllByRole('button').filter((b) => !b.closest('.suoni')).map((b) => b.textContent)
const siVede = (...attesi: string[]) => waitFor(() => expect(comandi()).toEqual(attesi))
const inTv = () => screen.getByRole('region', { name: 'In TV adesso' }).textContent
const ANNULLA_AVVIO = "Indietro annulla l'avvio del gioco dei piatti. Le risposte restano chiuse: si riaprono in Piatti."

async function giocaTop5() {
  await tocca('Avvia lo show')
  premi('Sì, avvia')
  for (const nome of ['Gino da casa', 'Lia', 'Pina']) {
    await screen.findByRole('button', { name: nome })
    await tocca(nome)
    await screen.findByRole('button', { name: 'Mostra i punti' })
    await tocca('Mostra i punti')
  }
  await screen.findByText(/Dopo gli ultimi punti arriva il podio/)
}
async function giocaPiatti() {
  await tocca('Avvia il gioco dei piatti')
  premi('Sì, avvia')
  await screen.findByRole('button', { name: 'Mostra il primo piatto' })
  await tocca('Mostra il primo piatto')
  await screen.findByRole('button', { name: "Svela l'ingrediente" })
  await tocca("Svela l'ingrediente")
  await screen.findByRole('button', { name: 'Mostra il prossimo piatto' })
  await tocca('Mostra il prossimo piatto')
  await screen.findByRole('button', { name: "Svela l'ingrediente" })
  await tocca("Svela l'ingrediente")
  await screen.findByText(/Dopo l'ultimo piatto arriva la classifica/)
}
async function unisciESalva(api: Finta) {
  await tocca('Unisci le classifiche')
  expect(avvisi()).toEqual(['Vuoi unire le classifiche? Da qui il gioco dei piatti non si può più spegnere.'])
  premi('Sì, unisci')
  await siVede('Unisci il prossimo', 'Vai in automatico', 'Indietro')
  screen.getByText('Ne mancano 2.')
  await tocca('Unisci il prossimo')
  await screen.findByText('12 + 100 = 112. Sale di 1 posto.')
  screen.getByText('Ne manca 1.')
  await siVede('Unisci il prossimo', 'Continua in automatico', 'Indietro', 'Ricomincia')
  await tocca('Unisci il prossimo')
  await screen.findByText('52 + 0 = 52. Scende di 1 posto.')
  expect(inTv()).toContain('Vince la serata Lia!')
  await siVede('Salva nello storico', 'Indietro', 'Ricomincia')
  await tocca('Salva nello storico')
  premi('Sì, salva')
  await screen.findByText(/La serata è salvata/)
  expect(comandi()).toEqual([])
  expect(inTv()).toContain('Il podio. Vince la serata Lia!')
  expect(api.stato.edizioni[0]!.stato).toBe('conclusa')
  expect(api.stato.risultati[ED]!.find((r) => r.persona === 'lia')).toMatchObject({ totale: 112, posto: 1 })
}

describe('una serata intera', () => {
  it('prima i piatti, poi lo show Eurovision, l’unione e il salvataggio', async () => {
    const { api } = await apriShow()
    expect(comandi()).toEqual(['Avvia lo show', 'Avvia il gioco dei piatti'])
    await giocaPiatti()
    screen.getByText('Manca lo show Eurovision.')
    await siVede('Avvia lo show', 'Indietro')
    await giocaTop5()
    expect(screen.queryByText(/^Manca /)).toBeNull()
    await siVede('Unisci le classifiche', 'Indietro')
    await unisciESalva(api)
  }, 20_000)

  it('prima lo show Eurovision, poi i piatti', async () => {
    const { api } = await apriShow()
    await giocaTop5()
    const manca = screen.getByText(/^Manca il gioco dei piatti/)
    expect(manca.textContent).toBe('Manca il gioco dei piatti. Se non lo fate, spegnilo in Piatti e potrai salvare.')
    expect(within(manca).getByRole('link', { name: 'Piatti' }).getAttribute('href')).toBe('#/regia/piatti')
    await siVede('Avvia il gioco dei piatti', 'Indietro')
    await giocaPiatti()
    await siVede('Unisci le classifiche', 'Indietro')
    await unisciESalva(api)
  }, 20_000)
})

describe('avviare il gioco dei piatti', () => {
  it('chiede conferma, dice chi fra i presenti non ha risposto a nulla e chiude le risposte', async () => {
    const { api } = await apriShow()
    premi('Avvia il gioco dei piatti')
    expect(avvisi()).toEqual([
      'Vuoi avviare il gioco dei piatti? Le risposte si chiudono per tutti. Ada non ha risposto a nessun piatto.',
    ])
    expect((await api.showVista(ED)).fase).toBe('fermo')
    premi('Sì, avvia')
    await siVede('Mostra il primo piatto', 'Vai in automatico', 'Indietro', 'Ricomincia')
    expect(inTv()).toContain('Arriva il primo piatto.')
    expect(api.stato.edizioni[0]).toMatchObject({ piatti_aperta: false, in_rivelazione: 'piatti' })
  })

  it.each<[string, Record<string, Record<string, string>>, string]>([
    ['più d’uno', { lia: { p1: 'p1-0' } }, 'Non hanno risposto a nessun piatto: Ada, Pina.'],
    ['nessuno', { lia: { p1: 'p1-0' }, pina: { p1: 'p1-0' }, ada: { p2: 'p2-0' } }, 'Tutti hanno risposto almeno a un piatto.'],
  ])('senza risposte %s', async (_caso, risposte, frase) => {
    await apriShow({ risposte: { [ED]: risposte } })
    premi('Avvia il gioco dei piatti')
    expect(avvisi()[0]).toMatch(new RegExp(`Le risposte si chiudono per tutti\\. ${frase}$`))
  })

  it.each<[string, Partial<StatoFinto>, Partial<Edizione>, string]>([
    ['senza risposte', { risposte: {} }, {}, 'Nessuno ha ancora risposto.'],
    ['in preparazione', {}, { stato: 'preparazione' }, 'Metti la serata in corso, in Prepara.'],
  ])('%s non parte e dice perché', async (_caso, stato, edizione, testo) => {
    await apriShow(stato, edizione)
    expect(bottone('Avvia il gioco dei piatti').disabled).toBe(true)
    const gioco = within(screen.getByRole('region', { name: 'Gioco dei piatti' }))
    expect(gioco.getAllByRole('listitem').map((r) => r.textContent)).toEqual([testo])
  })

  it('dopo lo show Eurovision le risposte arrivate si vedono da sole', async () => {
    const { api } = await apriShow({ risposte: {} })
    await fai(api, ...TOP5)
    await screen.findByText('Nessuno ha ancora risposto.')
    api.stato.risposte[ED] = { lia: { p1: 'p1-0' } }
    await act(async () => api.avvisa())
    await waitFor(() => expect(bottone('Avvia il gioco dei piatti').disabled).toBe(false))
  })

  it('mentre un avvio lavora l’altro resta fermo', async () => {
    const { api } = await apriShow()
    let fallisce = () => {}
    vi.spyOn(api, 'showAzione').mockImplementation(() => new Promise((_, no) => (fallisce = () => no(new ErroreApi('rete')))))
    premi('Avvia il gioco dei piatti')
    premi('Sì, avvia')
    expect(bottone('Avvia lo show').disabled).toBe(true)
    await act(async () => fallisce())
    await waitFor(() => expect(bottone('Avvia lo show').disabled).toBe(false))
    expect(avvisi()).toContain('Manca il collegamento. Controlla la rete e riprova.')
  })
})

describe('durante il gioco e l’unione', () => {
  it('«In TV adesso» dice il piatto e, svelato, qual era e chi l’ha indovinato; mai prima', async () => {
    const { api } = await apriShow()
    await fai(api, ['avvia_piatti'], ['piatto'])
    await screen.findByText('Piatto 1 di 2')
    expect(inTv()).toContain('Lasagne')
    expect(inTv()).not.toMatch(/Uvetta|Lia/)
    await fai(api, ['svela'])
    await screen.findByText("Era: Uvetta. L'ha indovinato Lia.")
  })

  it.each<[string, Record<string, Record<string, string>>, string]>([
    ['nessuno', { lia: { p1: 'p1-1' } }, "Era: Uvetta. Nessuno l'ha indovinato."],
    ['più d’uno', { lia: { p1: 'p1-0' }, pina: { p1: 'p1-0' }, ada: { p1: 'p1-0' } }, "Era: Uvetta. L'hanno indovinato Ada, Lia e Pina."],
  ])('l’ha indovinato %s', async (_caso, risposte, frase) => {
    const { api } = await apriShow({ risposte: { [ED]: risposte } })
    await fai(api, ...PIATTI.slice(0, 3))
    await screen.findByText(frase)
  })

  it('«Indietro» dice sempre che cosa annulla', async () => {
    const { api } = await apriShow()
    await fai(api, ...TOP5, ...PIATTI, ['avvia_finale'], ['prossimo'])
    for (const frase of [
      'Indietro toglie dalla somma i punti dei piatti di Lia.',
      "Indietro annulla l'unione delle classifiche.",
      "Indietro copre di nuovo l'ingrediente di «Torta».",
      'Indietro toglie dalla TV il piatto «Torta».',
      "Indietro copre di nuovo l'ingrediente di «Lasagne».",
      'Indietro toglie dalla TV il piatto «Lasagne».',
      ANNULLA_AVVIO,
      'Indietro toglie dalla TV i punti di Pina.',
    ]) {
      await screen.findByText(frase)
      await tocca('Indietro')
    }
  }, 15_000)

  it('«Ricomincia» nomina il gioco giusto e tocca solo quello', async () => {
    const { api } = await apriShow()
    await fai(api, ['avvia_top5'])
    await tocca('Ricomincia')
    expect(avvisi()).toEqual(['Vuoi ricominciare lo show Eurovision dall\'inizio? La classifica in TV si svuota. I voti restano.'])
    await fai(api, ...TOP5.slice(1), ...PIATTI.slice(0, 2))
    await screen.findByText('Piatto 1 di 2')
    await tocca('Ricomincia')
    expect(avvisi()).toEqual(["Vuoi ricominciare il gioco dei piatti dall'inizio? Si riparte dal primo piatto. Le risposte restano."])
    premi('Sì, ricomincia')
    await screen.findByRole('button', { name: 'Mostra il primo piatto' })
    expect((await api.showVista(ED)).top5Finito).toBe(true)
    await fai(api, ...PIATTI.slice(1), ['avvia_finale'], ['prossimo'])
    await screen.findByText('Ne manca 1.')
    await tocca('Ricomincia')
    expect(avvisi()).toEqual(["Vuoi ricominciare l'unione delle classifiche? Si riparte dai soli punti Eurovision."])
    premi('Sì, ricomincia')
    await screen.findByText('Ne mancano 2.')
  })

  it.each<[string, [AzioneShow, string?][], string, string]>([
    ['svela', PIATTI.slice(0, 2), "Svela l'ingrediente", 'Mostra il prossimo piatto'],
    ['piatto', PIATTI.slice(0, 3), 'Mostra il prossimo piatto', "Svela l'ingrediente"],
    ['prossimo', [...TOP5, ...PIATTI, ['avvia_finale']], 'Unisci il prossimo', 'Unisci il prossimo'],
  ])('due tocchi veloci su «%s» fanno un passo solo, e il comando dopo resta fermo un attimo', async (azione, passi, comando, dopo) => {
    const { api } = await apriShow()
    await fai(api, ...passi)
    await screen.findByRole('button', { name: comando })
    const spia = vi.spyOn(api, 'showAzione')
    const { versione } = await api.showVista(ED)
    premi(comando)
    premi(comando)
    await waitFor(() => expect(api.stato.show[ED]!.versione).toBe(versione + 1))
    await screen.findByRole('button', { name: dopo })
    premi(dopo)
    await waitFor(() => expect(bottone(dopo).disabled).toBe(false))
    expect(spia.mock.calls.map((c) => c[2])).toEqual([azione])
  })

  it('risposta persa ma passo fatto: nessun errore', async () => {
    const { api } = await apriShow()
    await fai(api, ['avvia_piatti'], ['piatto'])
    await screen.findByRole('button', { name: "Svela l'ingrediente" })
    rispostaPersa(api, 'showAzione')
    premi("Svela l'ingrediente")
    await screen.findByText(/^Era: Uvetta/)
    expect(avvisi()).toEqual([])
  })

  it('finiti i due giochi, a serata non più in corso dice perché non si unisce', async () => {
    const { api } = await apriShow()
    await fai(api, ...TOP5, ...PIATTI)
    await screen.findByRole('button', { name: 'Unisci le classifiche' })
    await act(async () => api.impostaStato(ED, 'preparazione'))
    await screen.findByText(/^Per unire le classifiche metti la serata in corso/)
    expect(comandi()).toEqual(['Indietro'])
  })
})

describe('spegnere il gioco dopo l’inizio', () => {
  const spegni = (api: Finta) => act(async () => api.escludiGioco(ED, 'piatti', true))

  it.each([['finito', PIATTI], ['a metà', PIATTI.slice(0, 2)]])('%s, dopo lo show Eurovision: torna il podio e si salva', async (_caso, passi) => {
    const { api } = await apriShow()
    await fai(api, ...TOP5, ...passi)
    await waitFor(() => expect(inTv()).toMatch(/piatto/i))
    expect(screen.queryByRole('button', { name: 'Salva nello storico' })).toBeNull()
    await spegni(api)
    await siVede('Salva nello storico', 'Indietro')
    expect(inTv()).toContain('Dopo gli ultimi punti arriva il podio. Vincono a pari merito Gino e Pina!')
    expect(screen.getByRole('main').textContent).not.toMatch(/piatt/i)
    await tocca('Salva nello storico')
    premi('Sì, salva')
    await screen.findByText(/La serata è salvata/)
    expect(api.stato.risultati[ED]![0]!.punti_gioco2).toBeNull()
  })

  it('prima dello show Eurovision: si torna all’avvio di sempre', async () => {
    const { api } = await apriShow()
    await fai(api, ...PIATTI)
    await screen.findByText('Manca lo show Eurovision.')
    await spegni(api)
    await siVede('Avvia lo show')
    expect(screen.getByRole('main').textContent).not.toMatch(/piatt/i)
  })
})

describe('in automatico', () => {
  // A mezzi secondi: dentro un solo `act` lo schermo si aggiorna alla fine, e un'attesa nata a metà non partirebbe.
  const passano = async (secondi: number) => {
    for (let passati = 0; passati < secondi; passati += 0.5) await act(() => vi.advanceTimersByTimeAsync(500))
  }
  const pronto = async (...passi: [AzioneShow, string?][]) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = await apriShow()
    await fai(api, ...passi)
    await screen.findByRole('button', { name: /in automatico$/ })
    const spia = vi.spyOn(api, 'showAzione')
    return { api, passi: () => spia.mock.calls.map((c) => c[2]) }
  }

  it('i piatti: 5 secondi dall’avvio, 10 per pensare, 7 per il risultato; poi si ferma', async () => {
    const { passi } = await pronto(['avvia_piatti'])
    screen.getByText(/^Ogni piatto resta 10 secondi, poi si svela l'ingrediente\. Dopo altri 7 secondi arriva il prossimo\./)
    premi('Vai in automatico')
    screen.getByText(/^Il primo piatto fra/)
    await passano(3.5)
    expect(passi()).toEqual([])
    await passano(2)
    expect(passi()).toEqual(['piatto'])
    screen.getByText(/^L'ingrediente di «Lasagne» fra/)
    await passano(8)
    expect(passi()).toHaveLength(1)
    await passano(2.5)
    expect(passi()).toEqual(['piatto', 'svela'])
    screen.getByText(/^Il prossimo piatto fra/)
    await passano(5)
    expect(passi()).toHaveLength(2)
    await passano(2.5)
    expect(passi()).toEqual(['piatto', 'svela', 'piatto'])
    await passano(11)
    expect(passi()).toHaveLength(4)
    await passano(40)
    expect(passi()).toHaveLength(4)
    expect(comandi()).not.toContain('Metti in pausa')
  })

  it('l’unione: uno ogni 5 secondi', async () => {
    const { passi } = await pronto(...TOP5, ...PIATTI, ['avvia_finale'])
    screen.getByText(/^Gli ospiti si uniscono da soli, uno ogni 5 secondi\./)
    premi('Vai in automatico')
    await passano(3.5)
    expect(passi()).toEqual([])
    await passano(2)
    expect(passi()).toEqual(['prossimo'])
    await passano(3)
    expect(passi()).toHaveLength(1)
    await passano(2.5)
    expect(passi()).toEqual(['prossimo', 'prossimo'])
    await passano(20)
    expect(passi()).toHaveLength(2)
  })

  it('ogni avvio riparte con l’automatico spento, anche se avvia un’altra regia', async () => {
    const { api, passi } = await pronto(...PIATTI, ...TOP5.slice(0, -1))
    premi('Continua in automatico')
    await passano(32)
    expect(passi()).toEqual(['mostra'])
    await fai(api, ['avvia_finale'])
    await screen.findByRole('button', { name: 'Vai in automatico' })
    await passano(20)
    expect(passi()).toEqual(['mostra', 'avvia_finale'])
  })

  it('un tocco a mano non fa un passo doppio, e l’attesa riparte da lì', async () => {
    const { passi } = await pronto(['avvia_piatti'], ['piatto'])
    premi('Continua in automatico')
    await passano(6)
    await tocca("Svela l'ingrediente")
    await waitFor(() => expect(passi()).toEqual(['svela']))
    // Lo svelo da solo sarebbe arrivato a 10 secondi dal piatto; il prossimo piatto è a 7 dal tocco.
    await passano(6)
    expect(passi()).toEqual(['svela'])
    await passano(1.5)
    expect(passi()).toEqual(['svela', 'piatto'])
    bottone('Metti in pausa')
  })

  it('cambiando sezione si spegne, e al ritorno resta spento', async () => {
    const { passi } = await pronto(['avvia_piatti'])
    premi('Vai in automatico')
    await passano(2)
    vai('serata')
    await titolo('Votazione')
    await passano(20)
    vai('show')
    await titolo('Show')
    await screen.findByRole('button', { name: 'Vai in automatico' })
    await passano(20)
    expect(passi()).toEqual([])
  })

  it('«Indietro» lo mette in pausa', async () => {
    const { passi } = await pronto(['avvia_piatti'], ['piatto'])
    premi('Continua in automatico')
    await tocca('Indietro')
    await passano(20)
    expect(passi()).toEqual(['indietro'])
    bottone('Vai in automatico')
  })
})

it('con il gioco spento, a show finito, non legge altro che la vista; riacceso, legge ciò che serve per avviarlo', async () => {
  const { api } = await apriShow({}, { piatti_esclusa: true, piatti_aperta: false })
  await fai(api, ...TOP5.slice(0, -1))
  const letture = (['statoSerata', 'segreti'] as const).map((metodo) => vi.spyOn(api, metodo).mockRejectedValue(new ErroreApi('rete')))
  await fai(api, ...TOP5.slice(-1))
  await siVede('Salva nello storico', 'Indietro')
  expect(avvisi()).toEqual([])
  for (const lettura of letture) {
    expect(lettura).not.toHaveBeenCalled()
    lettura.mockRestore()
  }
  await act(async () => api.escludiGioco(ED, 'piatti', false))
  await siVede('Avvia il gioco dei piatti', 'Indietro')
})

it('con il gioco spento non c’è traccia dei piatti, nemmeno se ci sono piatti e risposte', async () => {
  const { api } = await apriShow({}, { piatti_esclusa: true, piatti_aperta: false })
  expect(comandi()).toEqual(['Avvia lo show'])
  await fai(api, ...TOP5)
  await siVede('Salva nello storico', 'Indietro')
  expect(screen.getByRole('main').textContent).not.toMatch(/piatt|unisci/i)
})
