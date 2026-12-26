import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFinta } from '../api/finta'
import { ErroreApi } from '../lib/errori'
import { Ritratto } from './Ritratto'

const pina = () => ({ nome: 'Pina', cognome: 'Finta', foto: 'pina/1.jpg' })
const api = apiFinta()
const collegamento = vi.spyOn(api, 'collegamentoFoto')
beforeEach(() => void collegamento.mockReset().mockResolvedValue('https://foto/1'))
afterEach(cleanup)

const apri = () => {
  const vista = render(<Ritratto api={api} persona={pina()} lato={44} />)
  return { ...vista, indirizzo: () => vista.container.querySelector('img')?.getAttribute('src') ?? null }
}

it('se il collegamento non arriva riprova alla rilettura seguente', async () => {
  collegamento.mockRejectedValueOnce(new ErroreApi('rete'))
  const { indirizzo, rerender } = apri()
  await waitFor(() => expect(collegamento).toHaveBeenCalledTimes(1))
  expect(indirizzo()).toBeNull()
  rerender(<Ritratto api={api} persona={pina()} lato={44} />)
  await waitFor(() => expect(indirizzo()).toBe('https://foto/1'))
})

it.each([
  ['torna la rete', () => window.dispatchEvent(new Event('online'))],
  ['la pagina torna in primo piano', () => document.dispatchEvent(new Event('visibilitychange'))],
])('riprova quando %s', async (_caso, evento) => {
  collegamento.mockRejectedValueOnce(new ErroreApi('rete'))
  const { indirizzo } = apri()
  await waitFor(() => expect(collegamento).toHaveBeenCalledTimes(1))
  act(() => void evento())
  await waitFor(() => expect(indirizzo()).toBe('https://foto/1'))
})

it('se il collegamento è scaduto mostra il simbolo, poi la foto con quello nuovo', async () => {
  const { container, indirizzo } = apri()
  await waitFor(() => expect(indirizzo()).toBe('https://foto/1'))
  fireEvent.error(container.querySelector('img')!)
  expect(container.querySelector('svg')).not.toBeNull()
  collegamento.mockResolvedValue('https://foto/2')
  act(() => void window.dispatchEvent(new Event('online')))
  await waitFor(() => expect(indirizzo()).toBe('https://foto/2'))
})
