import type { InClassifica } from '../api/tipi'
import { nomeBreve, nomeMostrato } from '../lib/nomi'

// Le frasi dello show, uguali in TV e sul telecomando. Posti e punti sono quelli della vista: qui non si contano.

/** Che cosa ha fatto in classifica chi ha appena avuto i punti; `conCognome` scrive chi ha un omonimo. */
export function commento(classifica: InClassifica[], id: string, conCognome = nomeMostrato): string {
  const lui = classifica.find((r) => r.id === id)
  if (!lui) return ''
  if (classifica.length === 1) return 'Apre la classifica.'
  const pari = classifica.filter((r) => r.posto === lui.posto && r !== lui)
  if (pari.length) return `A pari merito con ${elenco(pari, classifica, conCognome)}, al ${lui.posto}° posto.`
  const sotto = classifica.filter((r) => r.posto > lui.posto)
  const superati = sotto.filter((r) => r.posto === sotto[0]!.posto)
  if (!superati.length) return `Entra al ${lui.posto}° posto.`
  if (lui.posto === 1) return `Scalza ${elenco(superati, classifica, conCognome)} e va in testa!`
  return `Supera ${elenco(superati, classifica, conCognome)} ed è al ${lui.posto}° posto.`
}

export function vittoria(classifica: InClassifica[]): string {
  const primi = classifica.filter((r) => r.posto === 1)
  if (primi.length === 1) return `Vince ${nomeMostrato(primi[0]!)}!`
  if (primi.length > 3) return `Vincono in ${primi.length} a pari merito!`
  return `Vincono a pari merito ${elenco(primi, classifica)}!`
}

/** Fino a tre nomi; il cognome solo se in classifica c'è un altro con lo stesso nome. */
function elenco(persone: InClassifica[], classifica: InClassifica[], conCognome = nomeMostrato): string {
  const nomi = persone.map((p) => (classifica.some((r) => r !== p && r.nome === p.nome) ? conCognome(p) : nomeBreve(p)))
  const detti = nomi.length > 3 ? [...nomi.slice(0, 2), `altri ${nomi.length - 2}`] : nomi
  return detti.length === 1 ? detti[0]! : `${detti.slice(0, -1).join(', ')} e ${detti.at(-1)}`
}
