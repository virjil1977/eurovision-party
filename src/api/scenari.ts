import { ErroreApi } from '../lib/errori'
import { apiFinta, edizioneFinta, type StatoFinto } from './finta'
import { condividi } from './fintaCondivisa'
import { regiaFinta } from './fintaRegia'
import type { Ruolo } from './supabase'
import type { Api, Foto } from './tipi'

// Solo per guardare le schermate in sviluppo: npm run dev, poi l'indirizzo con ?finta o ?finta=<scenario>.
// Nomi, canzoni e punteggi sono inventati. Codici: FESTA234 (alla festa), CASA2345 (da casa). PIN: 1234.

/** Un'immagine di colore pieno con una scritta, al posto di una foto. */
const immagine = (colore: string, scritta: string, larga: number, alta: number, corpo = larga / 8) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${larga}" height="${alta}"><rect width="100%" height="100%" fill="${colore}"/>` +
      `<text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="${corpo}" text-anchor="middle" dominant-baseline="central">${scritta}</text></svg>`,
  )}`

/** Una foto profilo a una persona ogni `ogni`; le altre restano col simbolo. */
function conRitratti<P extends { id: string; nome: string }>(persone: P[], ogni: number) {
  const con = persone.filter((_, i) => i % ogni === 0)
  return {
    persone: persone.map((p) => ({ ...p, foto: con.includes(p) ? `${p.id}.jpg` : null })),
    file: Object.fromEntries(con.map((p, i) => [`${p.id}.jpg`, immagine(`hsl(${i * 67} 70% 45%)`, p.nome[0]!, 480, 480, 240)])),
  }
}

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
  id: `canzone-${i + 1}`, ordine: i + 1, paese: paese!, artista: artista!, titolo: titolo!, video: null,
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

const ALTRI = [
  ['gino', 'Gino', 'Immaginario'], ['lia', 'Lia', 'Inesistente'], ['ugo', 'Ugo', 'Perfinta'], ['ada', 'Ada', 'Mairovata'],
].map(([id, nome, cognome]) => ({ id: id!, nome: nome!, cognome: cognome!, foto: null, pin: '1234' }))
const serata = {
  ...base,
  ...conRitratti([PINA, LUNGA, ...ALTRI], 2),
  partecipazioni: [
    { ...mia, top5_chiuso: true }, { ...mia, persona: 'lunga' }, { ...mia, persona: 'gino', presente: false, top5_chiuso: true },
    { ...mia, persona: 'lia' }, { ...mia, persona: 'ugo' }, { ...mia, persona: 'ada', presente: false },
  ],
  votiAltrui: {
    'ed-2027': {
      pina: PIENO, gino: PIENO, lunga: PIENO, lia: [...PIENO.slice(0, 2), null, null, null],
      ugo: [PIENO[0]!, null, null, null, null],
    },
  },
}

// Lo show da provare con più schede aperte insieme (telecomando, TV, telefono di chi è a casa): vedi SHOW_CONDIVISI.
const INVITATI = [
  ['Gino', 'Immaginario'], ['Lia', 'Inesistente'], ['Ugo', 'Perfinta'], ['Ada', 'Mairovata'], ['Bruno', 'Chissachì'],
  ['Clara', 'Nonesiste'], ['Dino', 'Fantasma'], ['Elsa', 'Supposta'], ['Fabio', 'Ipotetico'], ['Greta', 'Presunta'],
  ['Massimiliana', 'Inventatissimi della Prova'], ['Ivo', 'Esempio'], ['Livia', 'Segnaposto'], ['Nico', 'Campione'],
  ['Olga', 'Modello'], ['Pia', 'Bozza'], ['Rino', 'Simulato'],
].map(([nome, cognome], i) => ({ id: `invitato-${i + 1}`, nome: nome!, cognome: cognome!, foto: null, pin: '1234' }))
const UFFICIALE = PIENO

/** `quanti` voti completi, più uno incompleto. Con `pari` tutti votano uguale. */
function conShow(quanti: number, { pari = false, aperta = false, conFoto = true } = {}): Partial<StatoFinto> {
  const { persone, file } = conRitratti(INVITATI.slice(0, quanti), conFoto ? 3 : Infinity)
  const scatti: Foto[] = conFoto
    ? ['a', 'b', 'c'].map((n) => ({ id: n, autore: 'invitato-1', percorso: `${n}.jpg`, miniatura: `${n}_m.jpg`, creata: '' }))
    : []
  // Il primo invitato è da casa ed è lui a usare le pagine degli ospiti.
  const voti = Object.fromEntries(persone.map((p, i) => [p.id, pari ? UFFICIALE : pronostico(i)]))
  return {
    ...base,
    io: 'invitato-1', regiaDentro: true,
    edizioni: [edizioneFinta({ prova: true, top5_aperta: aperta })],
    persone: [...persone, PINA],
    partecipazioni: [
      ...persone.map((p, i) => ({ ...mia, persona: p.id, presente: i % 5 !== 0 })), mia,
    ],
    voti: { 'ed-2027': voti['invitato-1']! },
    votiAltrui: { 'ed-2027': { ...voti, pina: [...PIENO.slice(0, 3), null, null] } },
    ufficiali: { 'ed-2027': UFFICIALE },
    foto: { 'ed-2027': scatti },
    file: {
      ...file,
      'a.jpg': immagine('#a83279', 'Foto 1', 1200, 1600), 'b.jpg': immagine('#1d976c', 'Foto 2', 1600, 1200),
      'c.jpg': immagine('#c06c2a', 'Foto 3', 1200, 1200),
    },
  }
}

/** Voti diversi fra loro ma sempre gli stessi: ne vengono punteggi vari, con qualche pari merito. */
function pronostico(i: number): string[] {
  const giusti = [0b11111, 0b00001, 0b01100, 0b00000, 0b10010, 0b00011, 0b00001, 0b01010, 0b00100][i % 9]!
  const sbagliate = CANZONI.map((c) => c.id).filter((id) => !UFFICIALE.includes(id))
  return UFFICIALE.map((canzone, posto) => (giusti >> posto) & 1 ? canzone : sbagliate[(posto + i) % sbagliate.length]!)
}

const SHOW_CONDIVISI: Record<string, () => Partial<StatoFinto>> = {
  show12: () => conShow(12, { aperta: true }),
  show16: () => conShow(16),
  show17: () => conShow(17),
  show1: () => conShow(1),
  show2: () => conShow(2, { conFoto: false }),
  showpari: () => conShow(17, { pari: true }),
  showsenzavoti: () => ({ ...conShow(0, { conFoto: false }), io: 'pina', voti: {} }),
  showsenzarisultato: () => ({ ...conShow(4), ufficiali: {} }),
}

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
  // La regia: #/regia, con regia@esempio.test e parola-finta. `regia` è già entrata.
  regia: { ...serata, regiaDentro: true },
  prova: {
    ...serata, regiaDentro: true,
    edizioni: [edizioneFinta({ stato: 'preparazione' }), edizioneFinta({ id: 'prova', prova: true, top5_aperta: true })],
    codici: [
      { edizione: 'ed-2027', codice: 'FESTA234', codice_casa: 'CASA2345' },
      { edizione: 'prova', codice: 'PRVVA234', codice_casa: 'PRVVA567' },
    ],
    canzoni: { prova: CANZONI.slice(0, 5) },
    partecipazioni: serata.partecipazioni.map((p) => ({ ...p, edizione: 'prova' })),
    votiAltrui: { prova: serata.votiAltrui['ed-2027'] },
  },
  primavolta: { regiaDentro: true, edizioni: [], codici: [] },
}

/** `daCapo` vale solo per gli show condivisi fra le schede, che altrimenti riprendono da dov'erano. */
export function scenario(nome: string, daCapo: boolean): Record<Ruolo, Api> {
  const api = apiFinta(structuredClone(SHOW_CONDIVISI[nome]?.() ?? SCENARI[nome] ?? base))
  // Qui i voti non arrivano mai.
  if (nome === 'senzarete') api.votaTop5 = () => Promise.reject(new ErroreApi('rete'))
  // Dalla console si fa la parte della regia: finta.stato.edizioni[0].top5_aperta = false; finta.avvisa()
  Object.assign(window, { finta: api })
  const regia = regiaFinta(api)
  if (nome in SHOW_CONDIVISI) condividi(nome, api, [api, regia], daCapo)
  return { ospite: api, regia }
}
