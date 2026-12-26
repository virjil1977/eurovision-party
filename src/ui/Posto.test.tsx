import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Posto } from './Posto'

afterEach(cleanup)

const canzoni = [{ id: 'c1', ordine: 1, paese: 'Malta', artista: 'Artista 1', titolo: 'Titolo 1', video: null }]
const posto = (scelta: string | null, stato?: string) => (
  <Posto numero={1} nota="vale 12 punti" scelta={scelta} canzoni={canzoni} disabled={false} stato={stato} detto={stato} scegli={() => {}} />
)
const menu = () => screen.getByLabelText('1° posto, vale 12 punti')

it('un posto con una scelta si distingue da uno ancora da scegliere, e liberandolo torna com’era', () => {
  const { rerender } = render(posto(null))
  expect(menu().classList).not.toContain('scelto')
  rerender(posto('c1'))
  expect(menu().classList).toContain('scelto')
  rerender(posto(null))
  expect(menu().classList).not.toContain('scelto')
})

it('una scelta che non è più in elenco non conta come fatta', () => {
  render(posto('tolta'))
  expect(menu().classList).not.toContain('scelto')
})

it('una scelta non salvata si vede anche sul menu, non solo nella scritta', () => {
  const { rerender } = render(posto('c1', 'salvato'))
  expect(menu().classList).not.toContain('non_salvato')
  rerender(posto('c1', 'non_salvato'))
  expect(menu().classList).toContain('non_salvato')
})
