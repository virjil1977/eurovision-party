import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from '../api/finta'
import { regiaFinta } from '../api/fintaRegia'
import type { Api, Edizione } from '../api/tipi'
import { ErroreApi } from '../lib/errori'
import { Sito } from '../Sito'

// Solo per i test delle schermate della regia.

export const ED = 'ed-2027'
export const PROVA = 'prova-2027'
export const PAESI = ['Malta', 'Islanda', 'Albania', 'Cipro', 'Norvegia', 'Belgio', 'Grecia', 'Svezia']
export const CANZONI = PAESI.map((paese, i) => ({
  id: `c${i + 1}`, ordine: i + 1, paese, artista: `Artista ${i + 1}`, titolo: `Titolo ${i + 1}`, video: null,
}))
export const persona = (id: string, nome: string) => ({ id, nome, foto: null, pin: '123456' })
export const parte = (id: string, altro = {}) =>
  ({ edizione: ED, persona: id, presente: true, top5_chiuso: false, piatti_chiuso: false, ...altro })

export function apri(sezione: string, stato: Partial<StatoFinto> = {}, edizione: Partial<Edizione> = {}, metodi: Partial<Api> = {}) {
  history.replaceState(null, '', `/#/regia${sezione && `/${sezione}`}`)
  const ospite = apiFinta({
    regiaDentro: true, edizioni: [edizioneFinta(edizione)], canzoni: { [ED]: structuredClone(CANZONI) },
    codici: [
      { edizione: ED, codice: 'FESTA234', codice_casa: 'CASA2345' },
      { edizione: PROVA, codice: 'PRVVA234', codice_casa: 'PRVVA567' },
    ],
    ...stato,
  })
  const api = Object.assign(regiaFinta(ospite), metodi)
  const pagina = render(<Sito api={(ruolo) => (ruolo === 'regia' ? api : ospite)} />)
  return { api, ospite, ...pagina }
}
type Metodo = 'creaEdizione' | 'impostaStato' | 'impostaVotazione' | 'eliminaProva' | 'rigeneraCodice' | 'impostaCanzoni' | 'impostaRisultato'
  | 'showAzione' | 'salvaEdizione' | 'impostaAudio' | 'chiudiFoto' | 'escludiGioco' | 'salvaPiatto'
/** La prossima chiamata arriva al database, ma la risposta si perde. */
export function rispostaPersa(api: ApiFinta, metodo: Metodo) {
  const vero = api[metodo] as (...a: unknown[]) => Promise<unknown>
  const spia = vi.spyOn(api, metodo) as unknown as { mockImplementationOnce(f: (...a: unknown[]) => Promise<never>): void }
  spia.mockImplementationOnce(async (...a) => {
    await vero.apply(api, a)
    throw new ErroreApi('rete')
  })
}
/** Senza rete le edizioni non si rileggono; restituisce come farla tornare. */
export function senzaEdizioni(api: ApiFinta) {
  const spia = vi.spyOn(api, 'mieEdizioni').mockRejectedValue(new ErroreApi('rete'))
  return () => spia.mockRestore()
}
export const vai = (sezione: string) => act(() => {
  location.hash = `#/regia/${sezione}`
  window.dispatchEvent(new Event('hashchange'))
})
export const bottone = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement
export const premi = (nome: string) => fireEvent.click(bottone(nome))
export const premiPronto = async (nome: string) => fireEvent.click(await screen.findByRole('button', { name: nome }))
export const campo = (nome: string | RegExp) => screen.getByLabelText(nome) as HTMLInputElement
export const scrivi = (nome: string | RegExp, valore: string) =>
  fireEvent.change(campo(nome), { target: { value: valore } })
export const titolo = (nome: string) => screen.findByRole('heading', { level: 1, name: nome })
export const avvisi = () => screen.queryAllByRole('alert').map((a) => a.textContent)
