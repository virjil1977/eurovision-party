import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { bottone, premi } from './banco'
import { Conferma } from './Conferma'
import { ContestoRegia } from './contesto'

afterEach(cleanup)

it('a domanda aperta, mentre un altro comando lavora il «Sì» resta spento ma si può rinunciare', async () => {
  const azione = vi.fn(async () => {})
  const contesto = { comincia() {}, segna() {}, ricontrolla: async () => {}, bozze: new Map(), ufficiale: { lettura: null, rileggi() {} } }
  const con = (disabled: boolean) => (
    <ContestoRegia.Provider value={contesto}>
      <Conferma testo="Fai" si="Sì, fai" chiede="Vuoi farlo?" azione={azione} rileggi={async () => {}} disabled={disabled} />
    </ContestoRegia.Provider>
  )
  const { rerender } = render(con(false))
  premi('Fai')
  rerender(con(true))
  screen.getByText('Vuoi farlo?')
  expect(bottone('Sì, fai').disabled).toBe(true)
  expect(bottone('Annulla').disabled).toBe(false)
  premi('Sì, fai')
  expect(azione).not.toHaveBeenCalled()
  rerender(con(false))
  premi('Sì, fai')
  await screen.findByRole('button', { name: 'Fai' })
  expect(azione).toHaveBeenCalledOnce()
})
