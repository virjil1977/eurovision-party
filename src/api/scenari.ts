import { apiFinta, edizioneFinta, type ApiFinta, type StatoFinto } from './finta'

// Solo per guardare le schermate in sviluppo: npm run dev, poi l'indirizzo con ?finta o ?finta=<scenario>.
// Nomi, canzoni e punteggi sono inventati. Codici: FESTA234 (alla festa), CASA2345 (da casa). PIN: 1234.

const PINA = { id: 'pina', nome: 'Pina', cognome: 'Finta', foto: null, pin: '1234' }
const LUNGA = { id: 'lunga', nome: 'Massimiliana', cognome: 'Inventatissimi della Prova', foto: null, pin: '1234' }
const mia = { edizione: 'ed-2027', persona: 'pina', presente: true, top5_chiuso: false, piatti_chiuso: false }

const base: Partial<StatoFinto> = {
  persone: [PINA, LUNGA],
  edizioni: [edizioneFinta({ top5_aperta: true })],
  canzoni: {
    'ed-2027': ['Fantasia', 'Utopia', 'Atlantide', 'Lilliput', 'Paperopoli', 'Sottosopra', 'Bengodi'].map((paese, i) => ({
      id: `canzone-${i + 1}`, ordine: i + 1, paese, artista: `Artista Inventato ${i + 1}`, titolo: `Canzone di prova ${i + 1}`,
    })),
  },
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
  casa: { ...dentro, partecipazioni: [{ ...mia, presente: false, top5_chiuso: true }] },
  show: { ...dentro, edizioni: [edizioneFinta({ in_rivelazione: 'top5', prova: true })] },
  lunga: { ...dentro, io: 'lunga', partecipazioni: [{ ...mia, persona: 'lunga' }] },
}

export function scenario(nome: string): ApiFinta {
  return apiFinta(structuredClone(SCENARI[nome] ?? base))
}
