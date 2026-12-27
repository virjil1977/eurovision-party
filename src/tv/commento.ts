import type { InClassifica } from '../api/tipi'

// Le frasi dello show, uguali in TV e sul telecomando. Posti e punti sono quelli della vista: qui non si contano.

/** Che cosa ha fatto in classifica chi ha appena avuto i punti. */
export function commento(classifica: InClassifica[], id: string): string {
  const lui = classifica.find((r) => r.id === id)
  if (!lui) return ''
  if (classifica.length === 1) return 'Apre la classifica.'
  const pari = classifica.filter((r) => r.posto === lui.posto && r !== lui)
  if (pari.length) return `A pari merito con ${elenco(pari)}, ${alPosto(lui.posto)}.`
  const sotto = classifica.filter((r) => r.posto > lui.posto)
  const superati = sotto.filter((r) => r.posto === sotto[0]!.posto)
  if (!superati.length) return `Entra ${alPosto(lui.posto)}.`
  if (lui.posto === 1) return `Scalza ${elenco(superati)} e va in testa!`
  return `Supera ${elenco(superati)} ed è ${alPosto(lui.posto)}.`
}

/** Chi ha vinto un gioco o, con `serata`, l'unione dei due. */
export function vittoria(classifica: InClassifica[], serata = false): string {
  const primi = classifica.filter((r) => r.posto === 1)
  const cosa = serata ? ' la serata' : ''
  if (primi.length === 1) return `Vince${cosa} ${primi[0]!.nome}!`
  if (primi.length > 3) return `Vincono${cosa} in ${primi.length} a pari merito!`
  return `Vincono${cosa} a pari merito ${elenco(primi)}!`
}

/** Dal posto di partenza a quello di adesso. */
export function spostamento({ partenza, posto }: { partenza: number; posto: number }): string {
  const di = Math.abs(partenza - posto)
  if (!di) return `Resta ${alPosto(posto)}`
  return `${posto < partenza ? 'Sale' : 'Scende'} di ${di} ${di === 1 ? 'posto' : 'posti'}`
}

/** «al 3° posto», ma «all'8°» e «all'11°». */
const alPosto = (n: number) => `${/^(8\d?|11)$/.test(`${n}`) ? "all'" : 'al '}${n}° posto`

/** Fino a tre nomi. */
function elenco(persone: InClassifica[]): string {
  const nomi = persone.map((p) => p.nome)
  const detti = nomi.length > 3 ? [...nomi.slice(0, 2), `altri ${nomi.length - 2}`] : nomi
  return detti.length === 1 ? detti[0]! : `${detti.slice(0, -1).join(', ')} e ${detti.at(-1)}`
}
