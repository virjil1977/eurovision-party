import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Variazione } from './Variazione'

afterEach(cleanup)

it.each([
  [14, '▲ 14', 'su'],
  [-6, '▼ 6', 'giu'],
])('variazione di %i: %s, col suo colore', (di, scritto, classe) => {
  const segno = render(<Variazione di={di} />).container.querySelector('.variazione')!
  expect(segno.textContent!.trim()).toBe(scritto)
  expect([...segno.classList]).toEqual(['variazione', classe])
})

it('se il punteggio non cambia non mostra nulla', () => {
  expect(render(<Variazione di={0} />).container.innerHTML).toBe('')
})
