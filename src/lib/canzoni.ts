import type { Canzone, RigaCanzone } from '../api/tipi'
import { codiceVideo } from './youtube'

export type Riga = Omit<Canzone, 'id'>
export interface Lettura {
  righe: Riga[]
  /** `riga` è quella del testo, contando da 1 anche le vuote. */
  errori: { riga: number; motivo: string }[]
}

const CAMPI = ['il paese', "l'artista", 'il titolo']
const pulisci = (testo: string) => testo.trim().replace(/\s+/g, ' ')
/** Un testo come lo si confronta: senza accenti, maiuscole né spazi in più. */
export const chiave = (testo: string) => pulisci(testo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Legge righe «Paese; Artista; Titolo; link YouTube», dove il link può mancare, in ordine di esibizione. */
export function leggiCanzoni(testo: string): Lettura {
  const righe: Riga[] = []
  const errori: Lettura['errori'] = []
  const paesi = new Map<string, number>()
  testo.split(/\r\n|\r|\n/).forEach((scritta, i) => {
    if (!scritta.trim()) return
    const riga = i + 1
    const campi = scritta.split(';').map(pulisci)
    while (campi.length > 3 && !campi.at(-1)) campi.pop()
    const mancano = CAMPI.filter((_, n) => !campi[n])
    const [paese = '', artista = '', titolo = '', link] = campi
    const video = link ? codiceVideo(link) : null
    const gia = paesi.get(chiave(paese))
    if (paese && !gia) paesi.set(chiave(paese), riga)
    const motivo =
      mancano.length ? `${mancano.length > 1 ? 'mancano' : 'manca'} ${mancano.join(' e ')}`
      : campi.length > 4 ? 'ci sono troppi punti e virgola'
      : link && !video ? 'il link non è quello di un video di YouTube'
      : gia ? `questo paese è già alla riga ${gia}`
      : null
    if (motivo) errori.push({ riga, motivo })
    else righe.push({ ordine: righe.length + 1, paese, artista, titolo, video })
  })
  return { righe, errori }
}

export const scriviCanzoni = (canzoni: RigaCanzone[]) =>
  canzoni
    .map(({ paese, artista, titolo, video }) => [paese, artista, titolo, ...(video ? [`https://youtu.be/${video}`] : [])].join('; '))
    .join('\n')

/**
 * Ridà alle righe l'id della canzone che c'era già, perché i voti restino suoi: quella dello stesso paese
 * (in finale ne ha una sola) o, se è il paese a essere corretto, quella con lo stesso artista e titolo.
 */
export function abbina(righe: Riga[], attuali: Canzone[]): RigaCanzone[] {
  const libere = [...attuali]
  const prendi = (uguale: (c: Canzone) => boolean) => {
    const i = libere.findIndex(uguale)
    return i < 0 ? undefined : libere.splice(i, 1)[0]!.id
  }
  const brano = (r: Riga) => `${chiave(r.artista)};${chiave(r.titolo)}`
  const perPaese = righe.map((r) => prendi((c) => chiave(c.paese) === chiave(r.paese)))
  return righe.map((r, i) => {
    const id = perPaese[i] ?? prendi((c) => brano(c) === brano(r))
    return id ? { ...r, id } : r
  })
}

export interface Cambi {
  nuove: RigaCanzone[]
  corrette: RigaCanzone[]
  tolte: Canzone[]
  /** Le canzoni rimaste non sono più nello stesso ordine fra loro. */
  spostate: boolean
}

export function cambi(righe: RigaCanzone[], attuali: Canzone[]): Cambi {
  const rimaste = righe.filter((r) => r.id)
  const prima = new Map(attuali.map((c) => [c.id, c]))
  const tolte = attuali.filter((c) => !rimaste.some((r) => r.id === c.id))
  return {
    nuove: righe.filter((r) => !r.id),
    corrette: rimaste.filter((r) => scriviCanzoni([r]) !== scriviCanzoni([prima.get(r.id!)!])),
    tolte,
    spostate: attuali.filter((c) => !tolte.includes(c)).some((c, i) => c.id !== rimaste[i]!.id),
  }
}
