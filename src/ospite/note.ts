import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Api, Canzone, MiaEdizione } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { conMemoria } from '../lib/memoria'
import { NOTA_MASSIMA, quantiCaratteri } from '../lib/nota'

export type EsitoNota = 'salvo' | 'salvata' | 'non_salvata' | 'troppo_lunga' | 'rifiutata'

export interface StatoNote {
  /** Per canzone, con ciò che si è scritto qui al posto di ciò che è salvato; null finché non sono state lette. */
  testi: Record<string, string> | null
  /** Solo delle note toccate qui. */
  esiti: Record<string, EsitoNota>
  /** Vero se si è provato a leggerle e non si è ancora riusciti. */
  nonLette: boolean
}

export interface ArchivioNote {
  stato(): StatoNote
  ascolta(cambiato: () => void): () => void
  rileggi(): void
  /** Resta subito sul telefono; al database va dopo una pausa. Un testo vuoto toglie la nota. */
  scrivi(canzone: string, testo: string): void
  /** Si è finito di scrivere: non serve aspettare la pausa. La promessa finisce dopo un tentativo per ogni nota. */
  finito(): Promise<void>
  /** L'elenco appena letto: ciò che aspettava per una canzone tolta non si potrà più salvare. */
  inElenco(canzoni: Canzone[]): void
}

/** Le note di una persona, per edizione. Come i voti vivono fuori dalle schermate. */
export interface Note {
  di(edizione: string): ArchivioNote
  /** Comincia a leggere e salvare; restituisce la funzione che smette. */
  avvia(): () => void
  /** Quante aspettano ancora di essere salvate, di tutte le edizioni. */
  inAttesa(): number
  ascolta(cambiato: () => void): () => void
  /** Prova subito a salvarle tutte, una volta. */
  salvaTutto(): Promise<unknown>
}

const PAUSA = 800
const ATTESE = [3000, 6000, 12_000, 15_000]
// Ripetere non servirebbe.
const RIFIUTI = new Set(['non_autorizzato', 'dati_non_validi'])
// Senza collegamento fallirebbero anche le altre: con ogni altro errore si passa alla prossima.
const COLLEGAMENTO = new Set(['rete', 'archivio_in_pausa', 'troppe_richieste'])
const NOTE_IGNOTE: StatoNote = { testi: null, esiti: {}, nonLette: false }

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
  const ascoltatori = new Set<() => void>()
  let attivo = false
  const sveglia = () => archivi.forEach((archivio) => archivio.sveglia())
  const di = (edizione: string) => {
    let archivio = archivi.get(edizione)
    if (!archivio) {
      archivio = creaArchivio(api, edizione, `${mie}${edizione}/`, () => attivo)
      archivio.ascolta(() => ascoltatori.forEach((cambiato) => cambiato()))
      archivi.set(edizione, archivio)
    }
    return archivio
  }
  return {
    di,
    inAttesa: () => [...archivi.values()].reduce((somma, archivio) => somma + archivio.inAttesa(), 0),
    ascolta(cambiato) {
      ascoltatori.add(cambiato)
      return () => void ascoltatori.delete(cambiato)
    },
    salvaTutto: () => Promise.all([...archivi.values()].map((archivio) => archivio.finito())),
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
): ArchivioNote & { inAttesa(): number; sveglia(): void; ferma(): void } {
  const ascoltatori = new Set<() => void>()
  /** Le note non ancora confermate, per canzone. */
  const volute = new Map(inMemoria(prefisso).map((voce) =>
    [voce.slice(prefisso.length), conMemoria(() => localStorage.getItem(voce)) ?? '']))
  const confermate = new Set<string>()
  const rifiutate = new Set<string>()
  /** Quelle il cui ultimo tentativo non è riuscito. */
  const fallite = new Set<string>()
  /** Le fallite di questo giro: si riprovano al prossimo. */
  const saltate = new Set<string>()
  let lette: Record<string, string> | null = null
  let senzaRete = false
  let letturaFallita = false
  let daLeggere = false
  let scrivendo = false
  let alLavoro = false
  let giro = Promise.resolve()
  let falliti = 0
  let pausa: ReturnType<typeof setTimeout> | undefined
  let riprova: ReturnType<typeof setTimeout> | undefined
  let stato = NOTE_IGNOTE

  const troppoLunga = (testo: string) => quantiCaratteri(testo) > NOTA_MASSIMA
  const esitoDi = (canzone: string, testo: string): EsitoNota =>
    troppoLunga(testo) ? 'troppo_lunga' : rifiutate.has(canzone) ? 'rifiutata'
    : senzaRete || fallite.has(canzone) ? 'non_salvata' : 'salvo'
  const pubblica = () => {
    stato = {
      testi: lette && { ...lette, ...Object.fromEntries(volute) },
      esiti: {
        ...Object.fromEntries([...confermate].map((canzone) => [canzone, 'salvata' as const])),
        ...Object.fromEntries([...volute].map(([canzone, testo]) => [canzone, esitoDi(canzone, testo)])),
      },
      nonLette: !lette && letturaFallita,
    }
    ascoltatori.forEach((cambiato) => cambiato())
  }

  function arrivate(nuove: Record<string, string>) {
    // Cambiata da un altro telefono: non è più quella che si è salvata qui.
    for (const canzone of confermate) if (lette?.[canzone] !== nuove[canzone]) confermate.delete(canzone)
    lette = nuove
  }

  function salvata(canzone: string, testo: string) {
    fallite.delete(canzone)
    if (lette) {
      const { [canzone]: _prima, ...altre } = lette
      lette = testo ? { ...altre, [canzone]: testo } : altre
    }
    // Intanto si è scritto altro: resta da salvare.
    if (volute.get(canzone) !== testo) return
    volute.delete(canzone)
    confermate.add(canzone)
    togli([prefisso + canzone])
  }

  function dimentica(canzone: string) {
    volute.delete(canzone)
    fallite.delete(canzone)
    rifiutate.delete(canzone)
    togli([prefisso + canzone])
  }

  const prossima = () =>
    scrivendo ? undefined
    : [...volute].find(([canzone, testo]) => !rifiutate.has(canzone) && !saltate.has(canzone) && !troppoLunga(testo))

  /** Finisce quando non c'è più nulla da leggere o salvare, o manca il collegamento; ciò che resta lo riprova da solo. */
  function lavora(): Promise<void> {
    if (attivo() && !alLavoro) {
      alLavoro = true
      giro = percorri()
    }
    return giro
  }

  async function percorri() {
    clearTimeout(riprova)
    saltate.clear()
    let leggibile = true
    while (attivo()) {
      const leggo = daLeggere && leggibile
      const nota = leggo ? undefined : prossima()
      if (!leggo && !nota) break
      try {
        if (nota) {
          await api.annotaCanzone(...nota)
          salvata(...nota)
        } else {
          daLeggere = false
          arrivate(await api.mieNote(edizione))
          letturaFallita = false
        }
        senzaRete = false
      } catch (e) {
        const codice = codiceDi(e)
        senzaRete = COLLEGAMENTO.has(codice)
        if (!nota) {
          daLeggere = true
          letturaFallita = true
          leggibile = false
        } else if (!RIFIUTI.has(codice)) {
          saltate.add(nota[0])
          fallite.add(nota[0])
        } else if (volute.get(nota[0]) === nota[1]) rifiutate.add(nota[0])
        if (senzaRete) break
      }
      pubblica()
    }
    alLavoro = false
    if (!senzaRete && leggibile && !saltate.size) falliti = 0
    else if (attivo()) riprova = setTimeout(() => void lavora(), ATTESE[Math.min(falliti++, ATTESE.length - 1)])
    pubblica()
  }

  const finito = () => {
    clearTimeout(pausa)
    scrivendo = false
    return lavora()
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
      saltate.delete(canzone)
      scrivendo = true
      clearTimeout(pausa)
      pausa = setTimeout(finito, PAUSA)
      pubblica()
    },
    finito,
    inElenco(canzoni) {
      // Un elenco vuoto non prova nulla: la regia non può svuotarlo.
      const tolte = [...volute.keys()].filter((id) => canzoni.length && !canzoni.some((c) => c.id === id))
      if (!tolte.length) return
      tolte.forEach(dimentica)
      pubblica()
    },
    inAttesa: () => volute.size,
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
export function useNote(note: Note, edizione: MiaEdizione | undefined, canzoni: Canzone[] | undefined) {
  const id = edizione?.id
  const archivio = useMemo(() => (id ? note.di(id) : null), [note, id])
  const stato = useSyncExternalStore(archivio?.ascolta ?? NIENTE, () => archivio?.stato() ?? NOTE_IGNOTE)
  useEffect(() => {
    if (archivio && (!edizione?.in_rivelazione || !archivio.stato().testi)) archivio.rileggi()
  }, [archivio, edizione])
  useEffect(() => {
    if (canzoni) archivio?.inElenco(canzoni)
  }, [archivio, canzoni])
  return { ...stato, archivio }
}
