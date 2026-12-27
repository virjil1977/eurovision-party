import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StatoFinto } from '../api/finta'
import type { Api, Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { apri, avvisi, campo, ED, parte, persona, premi, premiPronto, rispostaPersa, titolo, vai } from './banco'

const FOTO = [1, 2, 3].map((n) => ({
  id: `f${n}`, autore: 'pina', percorso: `f${n}.jpg`, miniatura: `f${n}_m.jpg`, creata: `2027-05-15T20:0${n}:00Z`,
}))
const SALVATA: Partial<StatoFinto> = {
  persone: [persona('pina', 'Pina')], partecipazioni: [parte('pina')],
  risultati: { [ED]: [{
    persona: 'pina', nome: 'Pina', cognome: 'Finta', nickname: null, foto: null, presente: true, punti_top5: null, posto_top5: null,
    punti_gioco2: null, nome_gioco2: null, totale: null, posto: null,
  }] },
  foto: { [ED]: FOTO },
  file: Object.fromEntries(FOTO.flatMap((f) => [[f.percorso, `finta:${f.percorso}`], [f.miniatura, `finta:${f.miniatura}`]])),
}
const immagine = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
const salvati: { nome: string; blob: Blob }[] = []
let scarica = vi.fn<(indirizzo: string, opzioni: { signal: AbortSignal }) => Promise<Response>>()

let annota = vi.spyOn(console, 'warn')

beforeEach(() => {
  annota = vi.spyOn(console, 'warn').mockImplementation(() => {})
  salvati.length = 0
  scarica = vi.fn(async () => immagine())
  vi.stubGlobal('fetch', scarica)
  const file = new Map<string, Blob>()
  URL.createObjectURL = (blob) => {
    const indirizzo = `blob:copia-${file.size}`
    file.set(indirizzo, blob as Blob)
    return indirizzo
  }
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    salvati.push({ nome: this.download, blob: file.get(this.href)! })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const apriDopo = async (stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}, metodi: Partial<Api> = {}) => {
  const aperta = apri('dopo', { ...SALVATA, ...stato }, { stato: 'conclusa', ...edizione }, metodi)
  await titolo('Dopo')
  if (!metodi.spazioUsato) await screen.findByText(/Spazio occupato: \d/)
  return aperta
}
const COPIA = 'Scarica la copia della serata'
const contenuto = async (blob: Blob) => {
  const dati = await new Promise<ArrayBuffer>((si) => {
    const lettore = new FileReader()
    lettore.onload = () => si(lettore.result as ArrayBuffer)
    lettore.readAsArrayBuffer(blob)
  })
  return Object.keys(unzipSync(new Uint8Array(dati)))
}

describe('copia', () => {
  it('scarica lo zip con le foto e dice com’è andata', async () => {
    await apriDopo()
    screen.getByText(/dal computer/)
    premi(COPIA)
    await screen.findByText('Copia pronta, con 3 foto.')
    expect(salvati.map((s) => s.nome)).toEqual(['eurovision-party-2027.zip'])
    expect(await contenuto(salvati[0]!.blob)).toEqual([
      'classifica.csv', 'voti.csv', 'foto/Pina Finta_1.jpg', 'foto/Pina Finta_2.jpg', 'foto/Pina Finta_3.jpg', 'serata.json',
    ])
    expect((screen.getByRole('link', { name: 'Salva di nuovo il file' }) as HTMLAnchorElement).download).toBe('eurovision-party-2027.zip')
  })

  it.each([
    ['non arriva', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['risponde con un errore', async () => new Response('no', { status: 404 })],
    ["non è un'immagine", async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
  ])('una foto che %s: la copia arriva lo stesso e lo dice', async (_caso, risposta) => {
    scarica.mockImplementation((indirizzo) => (indirizzo === 'finta:f2.jpg' ? risposta() : Promise.resolve(immagine())))
    await apriDopo()
    premi(COPIA)
    await screen.findByText('Copia pronta, con 2 foto su 3.')
    expect(avvisi()).toEqual(['1 foto non è arrivata: nella copia, mancanti.txt dice quale. Controlla la rete e scarica di nuovo la copia.'])
    expect(await contenuto(salvati[0]!.blob)).toContain('mancanti.txt')
    expect(annota).toHaveBeenCalledTimes(1)
    expect(annota.mock.calls[0]![0]).toMatch(/^Foto 2 di 3 non scaricata: /)
  })

  // Con l'accesso scaduto lo spazio dei file non dice «vietato», ma che la foto non c'è.
  it.each(['non_autorizzato', 'sconosciuto'])("se l'accesso non vale più (%s) si ferma e torna al login", async (codice) => {
    const { api } = await apriDopo()
    const chiesta = vi.spyOn(api, 'collegamentoFoto').mockImplementation(async (_spazio, percorso) => {
      if (percorso === 'f1.jpg') return 'finta:f1.jpg'
      api.stato.regiaDentro = false
      throw new ErroreApi(codice)
    })
    premi(COPIA)
    await screen.findByRole('heading', { name: 'Regia' })
    campo('Email')
    expect(chiesta.mock.calls.filter(([, p]) => !p.endsWith('_m.jpg')).map(([, p]) => p)).toEqual(['f1.jpg', 'f2.jpg'])
    expect(salvati).toEqual([])
  })

  it("una foto che non c'è, con l'accesso valido, non ferma la copia", async () => {
    const { api } = await apriDopo()
    vi.spyOn(api, 'collegamentoFoto').mockImplementation(async (_spazio, percorso) => {
      if (percorso === 'f2.jpg') throw new ErroreApi('sconosciuto')
      return `finta:${percorso}`
    })
    premi(COPIA)
    await screen.findByText('Copia pronta, con 2 foto su 3.')
    expect(annota.mock.calls).toEqual([['Foto 2 di 3 non scaricata: ErroreApi: sconosciuto']])
  })

  it('funziona anche dove AbortSignal.any non esiste', async () => {
    const vera = AbortSignal.any
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true })
    try {
      await apriDopo()
      premi(COPIA)
      await screen.findByText('Copia pronta, con 3 foto.')
    } finally {
      AbortSignal.any = vera
    }
  })

  it('una foto che non finisce mai si considera persa dopo un minuto', async () => {
    let segnale: AbortSignal | undefined
    scarica.mockImplementation((indirizzo, { signal }) => {
      if (indirizzo !== 'finta:f2.jpg') return Promise.resolve(immagine())
      segnale = signal
      return new Promise(() => {})
    })
    await apriDopo()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      premi(COPIA)
      await screen.findByText(/Foto 2 di 3/)
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      await screen.findByText('Copia pronta, con 2 foto su 3.')
      expect(segnale!.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('mostra a che punto è; lasciando la pagina si ferma e non salva nulla', async () => {
    let segnale: AbortSignal | undefined
    scarica.mockImplementation((indirizzo, { signal }) => {
      if (indirizzo === 'finta:f1.jpg') return Promise.resolve(immagine())
      segnale = signal
      return new Promise(() => {})
    })
    await apriDopo()
    premi(COPIA)
    await screen.findByText(/Foto 2 di 3/)
    expect((screen.getByRole('progressbar', { name: 'Foto scaricate' }) as HTMLProgressElement).value).toBe(1)
    expect(screen.queryByRole('button', { name: COPIA })).toBeNull()
    vai('prepara')
    await titolo('Prepara')
    expect(segnale!.aborted).toBe(true)
    await act(async () => {})
    expect(scarica).toHaveBeenCalledTimes(2)
    expect(salvati).toEqual([])
  })

  it('«Interrompi» ferma e si può ricominciare', async () => {
    scarica.mockImplementationOnce(() => new Promise(() => {}))
    await apriDopo()
    premi(COPIA)
    await premiPronto('Interrompi')
    await screen.findByRole('button', { name: COPIA })
    expect(salvati).toEqual([])
    premi(COPIA)
    await screen.findByText('Copia pronta, con 3 foto.')
  })

  it('se i dati non arrivano lo dice e fa riprovare', async () => {
    const { api } = await apriDopo()
    vi.spyOn(api, 'copiaSerata').mockRejectedValueOnce(new ErroreApi('rete'))
    premi(COPIA)
    await waitFor(() => expect(avvisi()).toEqual(['Manca il collegamento. Controlla la rete e riprova.']))
    premi(COPIA)
    await screen.findByText('Copia pronta, con 3 foto.')
    expect(avvisi()).toEqual([])
  })

  it('prima di salvare la serata rimanda a Show', async () => {
    await apriDopo({}, { stato: 'in_corso' })
    const copia = within(screen.getByRole('region', { name: 'Copia della serata' }))
    expect(copia.getByRole('link', { name: 'Show' }).getAttribute('href')).toBe('#/regia/show')
    expect(screen.queryByRole('button', { name: COPIA })).toBeNull()
  })
})

describe('se una lettura non riesce il resto si usa lo stesso', () => {
  const guasta = <T,>(valore: T) => {
    let rotta = true
    return { leggi: async () => {
      if (rotta) throw new ErroreApi('rete')
      return valore
    }, ripara: () => (rotta = false) }
  }

  it('lo spazio', async () => {
    const spazio = guasta(1_500_000)
    await apriDopo({}, {}, { spazioUsato: spazio.leggi })
    await waitFor(() => expect(avvisi()).toEqual([
      'Non riesco a leggere lo spazio occupato. Manca il collegamento. Controlla la rete e riprova.',
    ]))
    expect(within(await screen.findByRole('region', { name: 'Foto della serata' })).getAllByRole('button')).toHaveLength(3)
    screen.getByRole('button', { name: 'Chiudi caricamento foto' })
    premi(COPIA)
    await screen.findByText('Copia pronta, con 3 foto.')
    spazio.ripara()
    premi('Riprova')
    await screen.findByText('Spazio occupato: 1,5 MB su 1 GB (0%).')
    expect(avvisi()).toEqual([])
  })

  it('le foto', async () => {
    const foto = guasta(FOTO)
    await apriDopo({}, {}, { foto: foto.leggi })
    await waitFor(() => expect(avvisi()).toEqual([
      'Non riesco a leggere le foto. Manca il collegamento. Controlla la rete e riprova.',
    ]))
    expect(screen.queryByText('Di questa serata non ci sono foto.')).toBeNull()
    premi(COPIA)
    await screen.findByText('Copia pronta, con 3 foto.')
    foto.ripara()
    premi('Riprova')
    await screen.findByRole('region', { name: 'Foto della serata' })
    expect(avvisi()).toEqual([])
  })

  it("lo spazio negato perché l'accesso non vale più riporta al login", async () => {
    let dentro = true
    await apriDopo({}, {}, {
      accessoRegia: async () => dentro,
      spazioUsato: async () => {
        dentro = false
        throw new ErroreApi('non_autorizzato')
      },
    })
    await screen.findByRole('heading', { name: 'Regia' })
  })
})

describe('foto', () => {
  it('chiude e riapre il caricamento, sempre con conferma', async () => {
    const { api } = await apriDopo()
    const aperte = () => api.stato.edizioni[0]!.foto_aperte
    premi('Chiudi caricamento foto')
    expect(avvisi()[0]).toContain('nessuno potrà più aggiungere foto')
    expect(aperte()).toBe(true)
    premi('Sì, chiudi')
    await premiPronto('Riapri caricamento foto')
    expect(aperte()).toBe(false)
    premi('Sì, riapri')
    await screen.findByRole('button', { name: 'Chiudi caricamento foto' })
    expect(aperte()).toBe(true)
  })

  it('se si perde solo la risposta dice che è fatto', async () => {
    const { api } = await apriDopo()
    rispostaPersa(api, 'chiudiFoto')
    premi('Chiudi caricamento foto')
    premi('Sì, chiudi')
    await screen.findByText('Fatto: il caricamento è chiuso.')
    expect(avvisi()).toEqual([])
  })

  it.each([
    [799_999_999, 'Spazio occupato: 800 MB su 1 GB (79%).', false],
    [800_000_000, 'Spazio occupato: 800 MB su 1 GB (80%).', true],
    [1_500_000, 'Spazio occupato: 1,5 MB su 1 GB (0%).', false],
  ])('con %i byte occupati', async (spazio, testo, avvisa) => {
    await apriDopo({ spazio })
    screen.getByText(testo)
    expect(avvisi().some((a) => a!.includes('Lo spazio sta finendo'))).toBe(avvisa)
  })

  it('elimina la foto di chiunque, con conferma', async () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    const { api } = await apriDopo()
    const galleria = within(screen.getByRole('region', { name: 'Foto della serata' }))
    act(() => galleria.getAllByRole('button')[0]!.click())
    premi('Elimina')
    expect(api.stato.foto[ED]).toHaveLength(3)
    premi('Sì, elimina')
    await waitFor(() => expect(api.stato.foto[ED]).toHaveLength(2))
    expect(galleria.queryByText('tua')).toBeNull()
  })
})

it('rimanda a Risultato per correggere e, se è una prova, a Prepara per eliminarla', async () => {
  const { unmount } = await apriDopo()
  const vie = () => within(screen.getByRole('main')).getAllByRole('link').map((a) => a.getAttribute('href'))
  expect(vie()).toEqual(['#/regia/risultato'])
  expect(screen.queryByRole('button', { name: 'Elimina la prova' })).toBeNull()
  unmount()
  await apriDopo({}, { prova: true })
  expect(vie()).toEqual(['#/regia/risultato', '#/regia/prepara'])
})
