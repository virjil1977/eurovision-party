import { chiave } from '../../lib/canzoni'

/** I paesi che hanno partecipato all'Eurovision, con il nome che la regia può scrivere: a destra la loro frase, in inglese. */
const PAESI: Record<string, string> = {
  albania: 'albania', andorra: 'andorra', armenia: 'armenia', australia: 'australia', austria: 'austria',
  azerbaigian: 'azerbaijan', azerbaijan: 'azerbaijan', belgio: 'belgium', bielorussia: 'belarus',
  bosnia: 'bosnia-and-herzegovina', 'bosnia ed erzegovina': 'bosnia-and-herzegovina', 'bosnia erzegovina': 'bosnia-and-herzegovina',
  'bosnia-erzegovina': 'bosnia-and-herzegovina', bulgaria: 'bulgaria', cechia: 'czechia', 'repubblica ceca': 'czechia', cipro: 'cyprus',
  croazia: 'croatia', danimarca: 'denmark', estonia: 'estonia', finlandia: 'finland', francia: 'france', georgia: 'georgia',
  germania: 'germany', grecia: 'greece', irlanda: 'ireland', islanda: 'iceland', israele: 'israel', italia: 'italy', lettonia: 'latvia',
  lituania: 'lithuania', lussemburgo: 'luxembourg', macedonia: 'north-macedonia', 'macedonia del nord': 'north-macedonia', malta: 'malta',
  marocco: 'morocco', moldavia: 'moldova', moldova: 'moldova', monaco: 'monaco', montenegro: 'montenegro', norvegia: 'norway',
  olanda: 'netherlands', 'paesi bassi': 'netherlands', polonia: 'poland', portogallo: 'portugal', 'gran bretagna': 'united-kingdom',
  inghilterra: 'united-kingdom', 'regno unito': 'united-kingdom', romania: 'romania', russia: 'russia', 'san marino': 'san-marino',
  serbia: 'serbia', slovacchia: 'slovakia', slovenia: 'slovenia', spagna: 'spain', svezia: 'sweden', svizzera: 'switzerland',
  turchia: 'turkey', ucraina: 'ukraine', ungheria: 'hungary',
}

/** La frase che dice un paese; di uno che non è in elenco compare solo il nome, senza voce. */
export function fraseDelPaese(paese: string): string | null {
  const nome = PAESI[chiave(paese)]
  return nome ? `paese-${nome}` : null
}
export const FRASI_DEI_PAESI = [...new Set(Object.values(PAESI))].map((nome) => `paese-${nome}`)
