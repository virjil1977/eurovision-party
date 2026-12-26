import { expect, it } from 'vitest'
import { FINALI, prossimaFinale } from './finali'

it('ogni finale ha il fuso scritto, è nel suo anno e viene dopo la precedente', () => {
  for (const { anno, inizio } of FINALI) expect(inizio).toMatch(new RegExp(`^${anno}-05-\\d\\dT\\d\\d:00:00\\+02:00$`))
  const istanti = FINALI.map((f) => Date.parse(f.inizio))
  expect(istanti).toEqual([...istanti].sort((a, b) => a - b))
})

it('la prossima è la prima non ancora iniziata; se non se ne conosce una, nessuna', () => {
  const finale = { anno: 2027, inizio: new Date('2027-05-15T19:00:00Z') }
  expect(prossimaFinale(new Date('2026-12-26T12:00:00Z'))).toEqual(finale)
  expect(prossimaFinale(new Date('2027-05-15T18:59:59.999Z'))).toEqual(finale)
  expect(prossimaFinale(new Date('2027-05-15T19:00:00Z'))?.anno).not.toBe(2027)
  expect(prossimaFinale(new Date('2999-01-01T00:00:00Z'))).toBeNull()
})
