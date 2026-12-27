import { strToU8, Zip, ZipPassThrough } from 'fflate'
import type { CopiaSerata } from '../api/tipi'
import { ErroreApi } from './errori'
import { nomeIntero } from './nomi'

export interface Avanzamento {
  /** Le foto già provate, comprese le mancanti. */
  fatte: number
  totale: number
  mancanti: number
}

interface Opzioni {
  avanza?: (passo: Avanzamento) => void
  /** Se scatta, la copia si ferma e rifiuta con il suo motivo. */
  segnale?: AbortSignal
}

/**
 * Lo zip della serata: classifica, voti, dati completi e foto. Le foto si scaricano una alla volta e ognuna passa
 * subito in un Blob, che il browser può tenere su disco: in memoria ce n'è una sola. Quelle che non arrivano sono
 * elencate in mancanti.txt; se invece l'accesso non vale più si ferma, perché non ne arriverebbe nessuna.
 */
export async function creaCopia(
  dati: CopiaSerata, scarica: (percorso: string) => Promise<Uint8Array>, { avanza, segnale }: Opzioni = {},
): Promise<Blob> {
  const pezzi: Blob[] = []
  const zip = new Zip((errore, pezzo) => {
    if (errore) throw errore
    pezzi.push(new Blob([pezzo as Uint8Array<ArrayBuffer>]))
  })
  const aggiungi = (nome: string, contenuto: Uint8Array, quando = new Date()) => {
    // Senza comprimere: le foto lo sono già e il resto è piccolo.
    const file = new ZipPassThrough(nome)
    file.mtime = quando
    zip.add(file)
    file.push(contenuto, true)
  }

  aggiungi('classifica.csv', csv(classifica(dati)))
  aggiungi('voti.csv', csv(voti(dati)))

  const autore = nomiPerFile(dati.persone)
  const scattate = new Map<string, number>()
  const foto: (CopiaSerata['foto'][number] & { file: string | null })[] = []
  const mancanti: string[] = []
  const totale = dati.foto.length
  avanza?.({ fatte: 0, totale, mancanti: 0 })
  for (const f of dati.foto) {
    const n = (scattate.get(f.autore) ?? 0) + 1
    scattate.set(f.autore, n)
    const file = `foto/${autore(f.autore)}_${n}.jpg`
    const creata = new Date(f.creata)
    const contenuto = await scarica(f.percorso).catch((errore: unknown) => {
      segnale?.throwIfAborted()
      if (errore instanceof ErroreApi && errore.codice === 'non_autorizzato') throw errore
      console.warn(`Foto ${foto.length + 1} di ${totale} non scaricata: ${errore}`)
      return null
    })
    segnale?.throwIfAborted()
    if (contenuto) aggiungi(file, contenuto, creata)
    else mancanti.push(`${file}, caricata il ${QUANDO.format(creata)}`)
    foto.push({ ...f, file: contenuto && file })
    avanza?.({ fatte: foto.length, totale, mancanti: mancanti.length })
  }

  if (mancanti.length) {
    aggiungi('mancanti.txt', testo(['Queste foto non sono arrivate e non sono nella copia. Per averle, scarica di nuovo la copia.', '', ...mancanti]))
  }
  aggiungi('serata.json', strToU8(JSON.stringify({ ...dati, foto }, null, 2)))
  zip.end()
  return new Blob(pezzi, { type: 'application/zip' })
}

export const nomeCopia = ({ anno, prova }: Pick<CopiaSerata['edizione'], 'anno' | 'prova'>) =>
  `eurovision-party-${anno}${prova ? '-prova' : ''}.zip`

/** Lo spazio per i file del piano gratuito di Supabase, per tutto il progetto. */
export const SPAZIO = 1_000_000_000
export const spazioInEsaurimento = (byte: number) => byte >= SPAZIO * 0.8

const QUANDO = new Intl.DateTimeFormat('it-IT', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

// Tabelle ----------------------------------------------------------------

type Cella = string | number | null

/** Dal primo posto in giù, chi non è in classifica alla fine. I due giochi hanno le loro colonne solo se si sono giocati. */
function classifica({ edizione, persone }: CopiaSerata): Cella[][] {
  const top5 = !edizione.top5_esclusa
  const gioco2 = !edizione.piatti_esclusa
  const nomeGioco2 = persone.find((p) => p.nome_gioco2)?.nome_gioco2 ?? "gioco dell'anno"
  const posto = (p: CopiaSerata['persone'][number]) => (top5 ? p.posto_top5 : p.posto) ?? Infinity
  // Sottrarre non va: Infinity - Infinity non è un numero. A pari posto resta l'ordine per cognome dei dati.
  const inOrdine = [...persone].sort((a, b) => (posto(a) === posto(b) ? 0 : posto(a) - posto(b)))
  return [
    [
      ...(top5 ? ['Posto Eurovision'] : []), 'Nome', 'Cognome', 'Nickname', 'Presenza', ...(top5 ? ['Punti top 5'] : []),
      ...(gioco2 ? [`Punti ${nomeGioco2}`, 'Totale della serata', 'Posto della serata'] : []),
    ],
    ...inOrdine.map((p) => [
      ...(top5 ? [p.posto_top5] : []), p.nome, p.cognome, p.nickname, p.presente ? 'alla festa' : 'da casa', ...(top5 ? [p.punti_top5] : []),
      ...(gioco2 ? [p.punti_gioco2, p.totale, p.posto] : []),
    ]),
  ]
}

function voti({ persone, voti_top5, voti_piatti }: CopiaSerata): Cella[][] {
  const chi = new Map(persone.map((p) => [p.persona, p]))
  const nome = (id: string) => {
    const p = chi.get(id)
    return [p?.nome ?? '', p?.cognome ?? '', p?.nickname ?? '']
  }
  const giusta = (si: boolean) => (si ? 'sì' : 'no')
  return [
    ['Nome', 'Cognome', 'Nickname', 'Gioco', 'Posto o piatto', 'Scelta', 'Artista', 'Titolo', 'Giusta', 'Punti'],
    ...voti_top5.map((v) => {
      // Un voto incompleto, o in un gioco escluso, non dà punti.
      const vale = chi.get(v.persona)?.posto_top5 != null
      return [
        ...nome(v.persona), 'Top 5', v.posto, v.paese, v.artista, v.titolo, vale ? giusta(v.punti > 0) : null, vale ? v.punti : null,
      ]
    }),
    ...voti_piatti.map((v) => [
      ...nome(v.persona), chi.get(v.persona)?.nome_gioco2 ?? "Gioco dell'anno", v.piatto, v.risposta, null, null, giusta(v.giusta), null,
    ]),
  ]
}

// Con il BOM Excel riconosce gli accenti, e in italiano separa con il punto e virgola.
const testo = (righe: string[]) => strToU8(`\uFEFF${righe.join('\r\n')}\r\n`)
const csv = (righe: Cella[][]) => testo(righe.map((riga) => riga.map(cella).join(';')))

function cella(valore: Cella): string {
  if (typeof valore !== 'string') return `${valore ?? ''}`
  // Excel eseguirebbe come formula ciò che comincia così: con l'apostrofo resta testo.
  const innocuo = /^(\s*[=+\-@＝＋－＠]|[\t\r])/.test(valore) ? `'${valore}` : valore
  return /[;"\r\n]/.test(innocuo) ? `"${innocuo.replaceAll('"', '""')}"` : innocuo
}

// Nomi dei file ----------------------------------------------------------

const RISERVATO = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])\s*(\.|$)/i

/** Per ogni persona un nome diverso, senza ciò che Windows non accetta. */
function nomiPerFile(persone: CopiaSerata['persone']): (persona: string) => string {
  const presi = new Set<string>()
  const nomi = new Map<string, string>()
  for (const p of persone) {
    const pulito = perFile(nomeIntero(p))
    let unico = pulito
    for (let i = 2; presi.has(unico.toLowerCase()); i++) unico = `${pulito} (${i})`
    presi.add(unico.toLowerCase())
    nomi.set(p.persona, unico)
  }
  return (persona) => nomi.get(persona) ?? 'Ospite'
}

function perFile(nome: string): string {
  const pulito = [...nome.normalize('NFC').replace(/[<>:"/\\|?*\p{C}]+/gu, ' ').replace(/\s+/g, ' ')]
    .slice(0, 60).join('').replace(/^[. ]+|[. ]+$/g, '')
  return RISERVATO.test(pulito) ? `_${pulito}` : pulito || 'Ospite'
}
