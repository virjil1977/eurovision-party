import { quantiCaratteri } from './nota'

// Come si scrive il nome di un ospite: il nickname, se c'è, sempre fra parentesi.

interface Nomi {
  nome: string
  cognome: string
  nickname: string | null
}

const conNickname = (testo: string, nickname: string | null) => (nickname ? `${testo} (${nickname})` : testo)

/** Solo nome e cognome, che dicono chi è: per il simbolo e per i nomi dei file, che non cambiano con il nickname. */
export const nomeIntero = ({ nome, cognome }: Pick<Nomi, 'nome' | 'cognome'>) => `${nome} ${cognome}`

/** «Mario Rossi (Ciccio)». */
export const nomeMostrato = (persona: Nomi) => conNickname(nomeIntero(persona), persona.nickname)

/** «Mario (Ciccio)», dove il cognome non c'è o sta a parte. */
export const nomeBreve = ({ nome, nickname }: Pick<Nomi, 'nome' | 'nickname'>) => conNickname(nome, nickname)

export const NICKNAME_MASSIMO = 20
/** Gli spazi come li ripulisce il database. */
export const pulisciNickname = (testo: string) => testo.trim().replace(/\s+/g, ' ')
export const erroreNickname = (testo: string) =>
  quantiCaratteri(pulisciNickname(testo)) > NICKNAME_MASSIMO ? `Il nickname può avere al massimo ${NICKNAME_MASSIMO} caratteri.` : undefined
