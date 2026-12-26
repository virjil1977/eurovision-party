import { ErroreApi } from '../lib/errori'
import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from './finta'

// Solo per guardare le schermate in sviluppo: npm run dev, poi l'indirizzo con ?finta o ?finta=<scenario>.
// Nomi, canzoni e punteggi sono inventati. Codici: FESTA234 (alla festa), CASA2345 (da casa). PIN: 1234.

const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', foto: null, pin: '1234' }
const LUNGA = { id: 'lunga', nome: 'Massimiliana', cognome: 'Inventatissimi della Prova', foto: null, pin: '1234' }
const mia = { edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }

const CANZONI = [
  ['Lituania', 'Ruta Kažkokia', 'Neon Rain'],
  ['Portogallo', 'Duo Marmelada', 'Saudade a Pilhas'],
  ['Svezia', 'Klara Påhittad', 'Glitter Emergency'],
  ['Grecia', 'Melina Fantastikou', 'Kyma'],
  ['Irlanda', 'The Borrowed Umbrellas', 'Half Past Forever'],
  ['Italia', 'Nerina Vattelapesca', 'Domani forse ballo'],
  ['Estonia', 'Mart Olematu', 'Kuu ja Kohv'],
  ['Regno Unito', 'Orchestra Sintetica Internazionale di Nowhere-on-Sea', 'The Longest Title We Could Possibly Invent for a Song'],
  ['Spagna', 'Lola Inventada', 'Fuego de Papel'],
  ['Finlandia', 'Sauna Robotti', 'Löyly 3000'],
  ['Cipro', 'Iris Pseudou', 'Mirage Hotel'],
  ['Norvegia', 'Fjordfunk', 'Midnattsdisko'],
].map(([paese, artista, titolo], i) => ({
  id: `canzone-${i + 1}`, ordine: i + 1, paese: paese!, artista: artista!, titolo: titolo!,
}))
const PIENO = ['canzone-6', 'canzone-3', 'canzone-8', 'canzone-1', 'canzone-10']

const base: Partial<StatoFinto> = {
  persone: [PINA, LUNGA],
  edizioni: [edizioneFinta({ top5_aperta: true })],
  canzoni: { 'ed-2027': CANZONI },
  generale: [
    {
      persona: 'pina', nome: 'Pina', cognome: 'Finta', punteggio: 64, variazione: -6, posto: 1,
      anni: [{ anno: 2025, posto_top5: 1, punteggio: 70 }, { anno: 2026, posto_top5: 4, punteggio: 64 }],
    },
  ],
}
const dentro = { ...base, io: 'pina', partecipazioni: [mia] }

const SCENARI: Record<string, Partial<StatoFinto>> = {
  '': base,
  profilo: { ...dentro, voti: { 'ed-2027': ['canzone-1', 'canzone-3', null, null, null] } },
  nuova: { ...dentro, generale: [] },
  casa: { ...dentro, voti: { 'ed-2027': PIENO }, partecipazioni: [{ ...mia, presente: false, top5_chiuso: true }] },
  show: { ...dentro, edizioni: [edizioneFinta({ in_rivelazione: 'top5', prova: true })] },
  sospesa: { ...dentro, edizioni: [edizioneFinta()] },
  piena: { ...dentro, voti: { 'ed-2027': PIENO } },
  chiusa: { ...dentro, voti: { 'ed-2027': PIENO }, partecipazioni: [{ ...mia, top5_chiuso: true }] },
  incompleta: { ...dentro, edizioni: [edizioneFinta()], voti: { 'ed-2027': [...PIENO.slice(0, 4), null] } },
  conclusa: { ...dentro, edizioni: [edizioneFinta({ stato: 'conclusa' })], voti: { 'ed-2027': PIENO } },
  vuota: { ...dentro, canzoni: {} },
  senzarete: { ...dentro, voti: { 'ed-2027': PIENO } },
  lunga: { ...dentro, io: 'lunga', partecipazioni: [{ ...mia, persona: 'lunga' }] },
}

export function scenario(nome: string): ApiFinta {
  const api = apiFinta(structuredClone(SCENARI[nome] ?? base))
  // Qui i voti non arrivano mai.
  if (nome === 'senzarete') api.votaTop5 = () => Promise.reject(new ErroreApi('rete'))
  // Dalla console si fa la parte della regia: finta.stato.edizioni[0].top5_aperta = false; finta.avvisa()
  return Object.assign(window, { finta: api }).finta
}
