import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { App } from './App'

it('mostra il titolo e la nota di non affiliazione', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Eurovision Party')
  expect(screen.getByRole('contentinfo').textContent).toBe(
    "Festa tra amici, non affiliata all'Eurovision Song Contest.",
  )
})
