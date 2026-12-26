import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Api, MiaEdizione } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { conMemoria } from '../lib/memoria'
import { NOTA_MASSIMA, quantiCaratteri } from '../lib/nota'

export type EsitoNota = 'salvo' | 'salvata' | 'non_salvata' | 'troppo_lunga' | 'rifiutata'

export interface StatoNote {
  /** Per canzone, con ciò che si è scritto qui al posto di ciò che è salvato; null finché non sono state lette. */
  testi: Record<string, string> | null
  /** Solo delle note toccate qui. */
  esiti: Record<string, EsitoNota>
  /** Codice dell'ultimo tentativo non riuscito, finché non ne riesce uno. */
  errore: string | null
}

export interface ArchivioNote {
  stato(): StatoNote
  ascolta(cambiato: () => void): () => void
  rileggi(): void
  /** Resta subito sul telefono; al database va dopo una pausa. Un testo vuoto toglie la nota. */
  scrivi(canzone: string, testo: string): void
  /** Si è finito di scrivere: non serve aspettare la pausa. */
  finito(): void
}

/** Le note di una persona, per edizione. Come i voti vivono fuori dalle schermate. */
export interface Note {
  di(edizione: string): ArchivioNote
  /** Comincia a leggere e salvare; restituisce la funzione che smette. */
  avvia(): () => void
}

const PAUSA = 800
const ATTESE = [3000, 6000, 12_000, 15_000]
// Ripetere non servirebbe.
const RIFIUTI = new Set(['non_autorizzato', 'dati_non_validi'])
const NOTE_IGNOTE: StatoNote = { testi: null, esiti: {}, errore: null }

// Le note non ancora salvate restano sul telefono, una per voce: ep-note/<persona>/<edizione>/<canzone>.
const PREFISSO = 'ep-note/'
const inMemoria = (prefisso: string) =>
  conMemoria(() => Object.keys(localStorage).filter((voce) => voce.startsWith(prefisso))) ?? []
const togli = (voci: string[]) => voci.forEach((voce) => conMemoria(() => localStorage.removeItem(voce)))

/** Per chi esce: su un telefono condiviso non devono restare a chi entra dopo. */
export const dimenticaNote = () => togli(inMemoria(PREFISSO))

export function creaNote(api: Api, persona: string): Note {
  const mie = `${PREFISSO}${persona}/`
  const archivi = new Map<string, ReturnType<typeof creaArchivio>>()
  let attivo = false
  const sveglia = () => archivi.forEach((archivio) => archivio.sveglia())
  const di = (edizione: string) => {
    let archivio = archivi.get(edizione)
    if (!archivio) archivi.set(edizione, (archivio = creaArchivio(api, edizione, `${mie}${edizione}/`, () => attivo)))
    return archivio
  }
  return {
    di,
    avvia() {
      attivo = true
      // Di chi c'era prima, se non è uscito da sé.
      togli(inMemoria(PREFISSO).filter((voce) => !voce.startsWith(mie)))
      // Quelle rimaste dall'ultima volta si salvano da qualunque sezione.
      inMemoria(mie).forEach((voce) => di(voce.slice(mie.length).split('/')[0]!))
      sveglia()
      window.addEventListener('online', sveglia)
      return () => {
        attivo = false
        window.removeEventListener('online', sveglia)
        archivi.forEach((archivio) => archivio.ferma())
      }
    },
  }
}

/** Letture e salvataggi passano uno alla volta, così una lettura partita prima non copre una nota appena salvata. */
function creaArchivio(
  api: Api, edizione: string, prefisso: string, attivo: () => boolean,
): ArchivioNote & { sveglia(): void; ferma(): void } {
  const ascoltatori = new Set<() => void>()
  /** Le note non ancora confermate, per canzone. */
  const volute = new Map(inMemoria(prefisso).map((voce) =>
    [voce.slice(prefisso.length), conMemoria(() => localStorage.getItem(voce)) ?? '']))
  const confermate = new Set<string>()
  const rifiutate = new Set<string>()
  let lette: Record<string, string> | null = null
  let errore: string | null = null
  let daLeggere = false
  let scrivendo = false
  let alLavoro = false
  let falliti = 0
  let pausa: ReturnType<typeof setTimeout> | undefined
  let riprova: ReturnType<typeof setTimeout> | undefined
  let stato = NOTE_IGNOTE

  const troppoLunga = (testo: string) => quantiCaratteri(testo) > NOTA_MASSIMA
  const esitoDi = (canzone: string, testo: string): EsitoNota =>
    troppoLunga(testo) ? 'troppo_lunga' : rifiutate.has(canzone) ? 'rifiutata' : errore ? 'non_salvata' : 'salvo'
  const pubblica = () => {
    stato = {
      testi: lette && { ...lette, ...Object.fromEntries(volute) },
      esiti: {
        ...Object.fromEntries([...confermate].map((canzone) => [canzone, 'salvata' as const])),
        ...Object.fromEntries([...volute].map(([canzone, testo]) => [canzone, esitoDi(canzone, testo)])),
      },
      errore,
    }
    ascoltatori.forEach((cambiato) => cambiato())
  }

  function arrivate(nuove: Record<string, string>) {
    // Cambiata da un altro telefono: non è più quella che si è salvata qui.
    for (const canzone of confermate) if (lette?.[canzone] !== nuove[canzone]) confermate.delete(canzone)
    lette = nuove
  }

  function salvata(canzone: string, testo: string) {
    if (lette) lette = { ...lette, [canzone]: testo }
    // Intanto si è scritto altro: resta da salvare.
    if (volute.get(canzone) !== testo) return
    volute.delete(canzone)
    confermate.add(canzone)
    togli([prefisso + canzone])
  }

  const prossima = () =>
    scrivendo ? undefined : [...volute].find(([canzone, testo]) => !rifiutate.has(canzone) && !troppoLunga(testo))

  /** Finisce quando non c'è più nulla da leggere o salvare, o dopo un errore: allora riprova da solo. */
  async function lavora() {
    if (!attivo() || alLavoro) return
    alLavoro = true
    clearTimeout(riprova)
    while (attivo()) {
      const nota = daLeggere ? undefined : prossima()
      if (!daLeggere && !nota) break
      try {
        if (nota) {
          await api.annotaCanzone(...nota)
          salvata(...nota)
        } else {
          daLeggere = false
          arrivate(await api.mieNote(edizione))
        }
        errore = null
        falliti = 0
      } catch (e) {
        const codice = codiceDi(e)
        if (nota && RIFIUTI.has(codice)) {
          if (volute.get(nota[0]) === nota[1]) rifiutate.add(nota[0])
        } else {
          if (!nota) daLeggere = true
          errore = codice
          if (attivo()) riprova = setTimeout(() => void lavora(), ATTESE[Math.min(falliti++, ATTESE.length - 1)])
          break
        }
      }
      pubblica()
    }
    alLavoro = false
    pubblica()
  }

  const finito = () => {
    clearTimeout(pausa)
    scrivendo = false
    void lavora()
  }

  return {
    stato: () => stato,
    ascolta(cambiato) {
      ascoltatori.add(cambiato)
      return () => void ascoltatori.delete(cambiato)
    },
    rileggi() {
      daLeggere = true
      void lavora()
    },
    scrivi(canzone, testo) {
      const pulito = testo.trim()
      volute.set(canzone, pulito)
      conMemoria(() => localStorage.setItem(prefisso + canzone, pulito))
      confermate.delete(canzone)
      rifiutate.delete(canzone)
      scrivendo = true
      clearTimeout(pausa)
      pausa = setTimeout(finito, PAUSA)
      pubblica()
    },
    finito,
    sveglia: () => void lavora(),
    ferma() {
      clearTimeout(pausa)
      clearTimeout(riprova)
      scrivendo = false
    },
  }
}

const NIENTE = () => () => {}

/** Le note di un'edizione, rilette a ogni lettura della serata; durante lo show, che ne fa tante, una volta sola. */
export function useNote(note: Note, edizione: MiaEdizione | undefined) {
  const id = edizione?.id
  const archivio = useMemo(() => (id ? note.di(id) : null), [note, id])
  const stato = useSyncExternalStore(archivio?.ascolta ?? NIENTE, () => archivio?.stato() ?? NOTE_IGNOTE)
  useEffect(() => {
    if (archivio && (!edizione?.in_rivelazione || !archivio.stato().testi)) archivio.rileggi()
  }, [archivio, edizione])
  return { ...stato, archivio }
}
