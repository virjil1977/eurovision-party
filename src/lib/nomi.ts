import { quantiCaratteri } from './nota'

// Le regole del nickname, le stesse del database: qui servono a dirlo prima di mandarlo.

export const NICKNAME_MASSIMO = 20
export const pulisciNickname = (testo: string) => testo.trim().replace(/\s+/g, ' ')
export function erroreNickname(testo: string): string | undefined {
  const quanti = quantiCaratteri(pulisciNickname(testo))
  if (!quanti) return 'Scrivi un nickname: è il nome che vedranno tutti.'
  if (quanti > NICKNAME_MASSIMO) return `Il nickname può avere al massimo ${NICKNAME_MASSIMO} caratteri.`
}
