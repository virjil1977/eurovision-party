import type { Edizione } from '../api/tipi'

/** Per ordinare le edizioni dalla più recente; a pari anno la serata vera viene prima della prova. */
export const dallaPiuRecente = (a: Edizione, b: Edizione) => b.anno - a.anno || Number(a.prova) - Number(b.prova)
