import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { apiFinta, edizioneFinta, type StatoFinto } from '../api/finta'
import type { Edizione, Foto } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { riduciPerGalleria } from '../lib/foto'

const ridotte = { immagine: new Blob(['grande']), miniatura: new Blob(['piccola']) }
vi.mock('../lib/foto', () => ({ riduci: vi.fn(), riduciPerGalleria: vi.fn() }))

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/foto')
  vi.mocked(riduciPerGalleria).mockReset().mockImplementation(async (file) => {
    if ((file as File).name.startsWith('rotta')) throw new ErroreApi('foto_illeggibile')
    return ridotte
  })
  // jsdom non sa aprire le finestre di dialogo.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', foto: null, pin: '1234' }
const GINO = { ...PINA, id: 'gino', nome: 'Gino' }
const mia = { edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }
const scatto = (id: string, autore = 'gino'): Foto =>
  ({ id, autore, percorso: `${id}.jpg`, miniatura: `${id}_m.jpg`, creata: '2027-05-15T19:40:00Z' })
const file = (...scatti: Foto[]) =>
  Object.fromEntries(scatti.flatMap((f) => [f.percorso, f.miniatura]).map((p) => [p, `https://foto/${p}`]))

async function apri(foto: Foto[] = [], edizione: Partial<Edizione> = {}, stato: Partial<StatoFinto> = {}) {
  const api = apiFinta({
    io: 'pina', persone: [{ ...PINA }, { ...GINO }], partecipazioni: [{ ...mia }, { ...mia, persona: 'gino' }],
    edizioni: [edizioneFinta(edizione)], foto: { 'ed-2027': foto }, file: file(...foto), ...stato,
  })
  const carica = vi.spyOn(api, 'caricaFoto')
  const collega = vi.spyOn(api, 'collegamentoFoto')
  const pagina = render(<App api={api} />)
  await screen.findByRole('heading', { level: 1, name: 'Le foto' })
  return { api, carica, collega, ...pagina }
}
const campo = () => screen.getByLabelText('Aggiungi foto') as HTMLInputElement
const scegli = (...nomi: string[]) =>
  fireEvent.change(campo(), { target: { files: nomi.map((nome) => new File(['x'], nome)) } })
const miniature = () => [...document.querySelectorAll('.galleria li img')].map((i) => i.getAttribute('src'))
const nonRiuscite = () => screen.queryByRole('list', { name: 'Foto non caricate' })
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))

describe('caricamento', () => {
  it('se ne scelgono più d’una; quella illeggibile è segnalata per nome e non ferma le altre', async () => {
    const { api, carica } = await apri()
    expect([campo().multiple, campo().accept]).toEqual([true, 'image/*'])
    scegli('mare.jpg', 'rotta.jpg', 'torta.jpg')
    await screen.findByText('2 foto caricate.')
    expect(api.stato.foto['ed-2027']).toHaveLength(2)
    await waitFor(() => expect(miniature()).toHaveLength(2))
    expect(carica).toHaveBeenCalledWith('ed-2027', expect.stringMatching(/^[0-9a-f-]{36}$/), ridotte.immagine, ridotte.miniatura)
    const righe = within(nonRiuscite()!).getAllByRole('listitem')
    expect(righe).toHaveLength(1)
    expect(righe[0]!.textContent).toContain('rotta.jpg')
    expect(righe[0]!.textContent).toContain("Questa foto non si apre. Provane un'altra")
    screen.getByRole('button', { name: 'Riprova con rotta.jpg' })
  })

  it('ritenta con lo stesso identificativo, così la foto non si raddoppia', async () => {
    const { api, carica } = await apri()
    // La foto arriva, la risposta no.
    carica.mockImplementationOnce(async (ed, id) => {
      await api.registraFoto(ed, `${ed}/pina/${id}.jpg`, `${ed}/pina/${id}_m.jpg`)
      throw new ErroreApi('rete')
    })
    scegli('mare.jpg')
    fireEvent.click(await screen.findByRole('button', { name: 'Riprova con mare.jpg' }))
    await screen.findByText('Foto caricata.')
    expect(carica).toHaveBeenCalledTimes(2)
    expect(carica.mock.calls[1]![1]).toBe(carica.mock.calls[0]![1])
    expect(api.stato.foto['ed-2027']).toHaveLength(1)
    expect(nonRiuscite()).toBeNull()
  })

  it('una non riuscita si può togliere dall’elenco; più d’una si ritentano insieme', async () => {
    const { carica } = await apri()
    carica.mockRejectedValueOnce(new ErroreApi('rete')).mockRejectedValueOnce(new ErroreApi('rete'))
    scegli('mare.jpg', 'torta.jpg', 'rotta.jpg')
    fireEvent.click(await screen.findByRole('button', { name: 'Togli rotta.jpg dall’elenco' }))
    expect(within(nonRiuscite()!).getAllByRole('listitem')).toHaveLength(2)
    expect(document.activeElement).toBe(campo())
    premi('Riprova tutte')
    await screen.findByText('2 foto caricate.')
    expect(nonRiuscite()).toBeNull()
  })

  it('le prepara una alla volta e dice a che punto è, anche se intanto arrivano riletture o si cambia sezione', async () => {
    const { api } = await apri()
    const finisci: (() => void)[] = []
    vi.mocked(riduciPerGalleria).mockImplementation(() => new Promise((si) => finisci.push(() => si(ridotte))))
    scegli('a.jpg', 'b.jpg', 'c.jpg')
    await screen.findByText(/Carico la foto 1 di 3/)
    expect(riduciPerGalleria).toHaveBeenCalledTimes(1)
    await act(async () => api.avvisa())
    await act(async () => finisci[0]!())
    await screen.findByText(/Carico la foto 2 di 3/)
    expect(riduciPerGalleria).toHaveBeenCalledTimes(2)
    act(() => vai('#/canzoni'))
    await screen.findByRole('heading', { name: 'Le canzoni' })
    await act(async () => finisci[1]!())
    await waitFor(() => expect(finisci).toHaveLength(3))
    act(() => vai('#/foto'))
    await screen.findByText(/Carico la foto 3 di 3/)
    await act(async () => finisci[2]!())
    await screen.findByText('3 foto caricate.')
    expect(api.stato.foto['ed-2027']).toHaveLength(3)
  })

  it('chi esce ferma le sue foto: non partono a nome di chi entra dopo', async () => {
    const { carica } = await apri()
    let finisci = () => {}
    vi.mocked(riduciPerGalleria).mockImplementation(() => new Promise((si) => (finisci = () => si(ridotte))))
    scegli('a.jpg', 'b.jpg')
    await screen.findByText(/Carico la foto 1 di 2/)
    premi('Esci')
    await screen.findByRole('heading', { name: 'Entra alla festa' })
    await act(async () => finisci())
    expect(carica).not.toHaveBeenCalled()
    expect(riduciPerGalleria).toHaveBeenCalledTimes(1)
  })

  it('una foto che non finisce mai non blocca le altre', async () => {
    const { carica } = await apri()
    vi.useFakeTimers()
    try {
      carica.mockImplementationOnce(() => new Promise(() => {}))
      scegli('appesa.jpg', 'mare.jpg')
      await act(() => vi.advanceTimersByTimeAsync(100_000))
      screen.getByText('Foto caricata.')
      screen.getByRole('button', { name: 'Riprova con appesa.jpg' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('con le foto chiuse dalla regia il pulsante sparisce, la galleria resta', async () => {
    const { api } = await apri([scatto('a')])
    campo()
    api.stato.edizioni[0]!.foto_aperte = false
    await act(async () => api.avvisa())
    await screen.findByText('Il caricamento delle foto è chiuso.')
    expect(screen.queryByLabelText('Aggiungi foto')).toBeNull()
    expect(miniature()).toEqual(['https://foto/a_m.jpg'])
  })

  it('se la regia chiude mentre si carica lo dice, e non propone di riprovare', async () => {
    const { api } = await apri()
    api.stato.edizioni[0]!.foto_aperte = false
    scegli('mare.jpg')
    await screen.findByText('Il caricamento delle foto è chiuso.')
    expect(nonRiuscite()!.textContent).toContain('mare.jpg')
    expect(screen.queryByRole('button', { name: /Riprova/ })).toBeNull()
  })

  it('si carica anche nei giorni dopo la festa, e la pagina resta aggiornata', async () => {
    const { api } = await apri([], { stato: 'conclusa' })
    scegli('mare.jpg')
    await waitFor(() => expect(miniature()).toHaveLength(1))
    api.stato.edizioni[0]!.foto_aperte = false
    await act(async () => api.avvisa())
    await screen.findByText('Il caricamento delle foto è chiuso.')
  })
})

describe('galleria', () => {
  it('scarica solo le miniature; la foto grande si chiede al tocco', async () => {
    const { collega } = await apri([scatto('a'), scatto('b')])
    await waitFor(() => expect(miniature()).toEqual(['https://foto/a_m.jpg', 'https://foto/b_m.jpg']))
    expect(collega.mock.calls.map(([, percorso]) => percorso)).not.toContain('a.jpg')
    fireEvent.click(screen.getAllByRole('button', { name: /^Apri la foto del 15 maggio/ })[0]!)
    const grande = await within(screen.getByRole('dialog')).findByRole('img')
    expect(grande.getAttribute('src')).toBe('https://foto/a.jpg')
    expect(collega.mock.calls.filter(([, percorso]) => percorso === 'b.jpg')).toEqual([])
    premi('Chiudi')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('le riletture non chiudono la foto aperta e non riscaricano quelle già arrivate', async () => {
    const { api, collega } = await apri([scatto('a')])
    await waitFor(() => expect(miniature()).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: /^Apri la foto/ }))
    const grande = await within(screen.getByRole('dialog')).findByRole('img')
    const chieste = collega.mock.calls.length
    api.stato.foto['ed-2027'] = [scatto('nuova'), { ...scatto('a') }]
    Object.assign(api.stato.file, file(scatto('nuova')))
    await act(async () => api.avvisa())
    await waitFor(() => expect(miniature()).toHaveLength(2))
    expect(within(screen.getByRole('dialog')).getByRole('img')).toBe(grande)
    expect(collega.mock.calls.slice(chieste).map(([, percorso]) => percorso)).toEqual(['nuova_m.jpg'])
  })

  it('se la foto grande non arriva lo dice e fa riprovare', async () => {
    const { collega } = await apri([scatto('a')])
    await waitFor(() => expect(miniature()).toHaveLength(1))
    collega.mockRejectedValueOnce(new ErroreApi('rete'))
    fireEvent.click(screen.getByRole('button', { name: /^Apri la foto/ }))
    await screen.findByText('Questa foto non arriva. Controlla la rete.')
    premi('Riprova')
    await within(screen.getByRole('dialog')).findByRole('img')
  })

  it('«Elimina» solo sulle proprie, con conferma', async () => {
    const { api } = await apri([scatto('sua'), scatto('mia', 'pina')])
    fireEvent.click(screen.getByRole('button', { name: /^Apri la foto/ }))
    expect(screen.queryByRole('button', { name: 'Elimina' })).toBeNull()
    premi('Chiudi')
    const elimina = vi.spyOn(api, 'eliminaFoto')
    fireEvent.click(screen.getByRole('button', { name: /^Apri la tua foto/ }))
    premi('Elimina')
    expect(elimina).not.toHaveBeenCalled()
    premi('Annulla')
    premi('Elimina')
    premi('Sì, elimina')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(elimina.mock.calls).toEqual([['mia']])
    expect(screen.queryByRole('button', { name: /^Apri la tua foto/ })).toBeNull()
    screen.getByRole('button', { name: /^Apri la foto/ })
  })

  it('se non riesce a eliminarla lo dice e la lascia dov’è', async () => {
    const { api } = await apri([scatto('mia', 'pina')])
    vi.spyOn(api, 'eliminaFoto').mockRejectedValueOnce(new ErroreApi('rete'))
    fireEvent.click(screen.getByRole('button', { name: /^Apri la tua foto/ }))
    premi('Elimina')
    premi('Sì, elimina')
    await within(screen.getByRole('dialog')).findByText('Manca il collegamento. Controlla la rete e riprova.')
    screen.getByRole('button', { name: 'Sì, elimina' })
  })

  it('una foto eliminata da altri sparisce anche se era aperta', async () => {
    const { api } = await apri([scatto('a')])
    fireEvent.click(screen.getByRole('button', { name: /^Apri la foto/ }))
    api.stato.foto['ed-2027'] = []
    await act(async () => api.avvisa())
    await screen.findByText('Ancora nessuna foto: la prima può essere la tua.')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

function vai(indirizzo: string) {
  history.replaceState(null, '', indirizzo)
  window.dispatchEvent(new Event('hashchange'))
}
