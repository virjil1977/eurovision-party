import { useMemo, useSyncExternalStore } from 'react'
import type { Api, Risposte } from '../api/tipi'
import { codiceDi } from '../lib/errori'

interface StatoRisposte {
  /** Come le conosce il database; null finché non sono state lette. */
  salvate: Risposte | null
  /** Le scelte non ancora confermate, per piatto; null toglie la risposta. */
  volute: Record<string, string | null>
  /** I piatti la cui ultima scelta non è arrivata: si ritentano con riprova(). */
  nonSalvate: string[]
  /** Codice dell'ultima lettura, se non è riuscita. */
  errore: string | null
  /** Quante scelte ha rifiutato il database: quando cambia, qui non si sapeva qualcosa e conviene rileggere la serata. */
  rifiuti: number
}

// Ripetere la stessa scelta non servirebbe.
const RIFIUTI = new Set(['solo_alla_festa', 'fuori_dal_gioco', 'votazione_chiusa', 'voto_gia_chiuso', 'non_autorizzato'])
const IGNOTE: StatoRisposte = { salvate: null, volute: {}, nonSalvate: [], errore: null, rifiuti: 0 }

type ArchivioRisposte = ReturnType<typeof creaArchivio>

/** Le risposte ai piatti di chi è entrato, per edizione. Come i voti vivono fuori dalle schermate. */
export interface ArchiviRisposte {
  di(edizione: string): ArchivioRisposte
  /** Permette di salvare; restituisce la funzione che smette: ciò che era in coda non parte più. */
  avvia(): () => void
}

export function creaRisposte(api: Api): ArchiviRisposte {
  const archivi = new Map<string, ArchivioRisposte>()
  let attivo = false
  return {
    di(edizione) {
      let archivio = archivi.get(edizione)
      if (!archivio) archivi.set(edizione, (archivio = creaArchivio(api, edizione, () => attivo)))
      return archivio
    },
    avvia() {
      attivo = true
      return () => {
        attivo = false
      }
    },
  }
}

/** Le proprie risposte ai piatti di un'edizione. Si leggono solo quando lo chiede rileggi(). */
export function useRisposte(risposte: ArchiviRisposte, edizione: string | null) {
  const archivio = useMemo(() => (edizione ? risposte.di(edizione) : null), [risposte, edizione])
  const stato = useSyncExternalStore(archivio?.ascolta ?? NIENTE, () => archivio?.stato() ?? IGNOTE)
  return { ...stato, archivio }
}

const NIENTE = () => () => {}

/** Per piatto si salva una scelta alla volta: se intanto ne arrivano altre, dopo parte solo l'ultima. */
function creaArchivio(api: Api, edizione: string, attivo: () => boolean) {
  const ascoltatori = new Set<() => void>()
  const volute = new Map<string, string | null>()
  const inViaggio = new Set<string>()
  const nonSalvate = new Set<string>()
  /** A che momento è stata confermata l'ultima scelta di ogni piatto. */
  const confermate = new Map<string, number>()
  let momento = 0
  let ultimaLettura = 0
  let salvate: Risposte | null = null
  let errore: string | null = null
  let rifiuti = 0
  let stato = IGNOTE

  const pubblica = () => {
    stato = { salvate, volute: Object.fromEntries(volute), nonSalvate: [...nonSalvate], errore, rifiuti }
    ascoltatori.forEach((cambiato) => cambiato())
  }
  const con = (risposte: Risposte | null, piatto: string, opzione: string | null | undefined): Risposte => {
    const { [piatto]: _prima, ...altre } = risposte ?? {}
    return opzione ? { ...altre, [piatto]: opzione } : altre
  }
  const dimentica = (piatto: string) => {
    volute.delete(piatto)
    nonSalvate.delete(piatto)
  }

  async function salva(piatto: string) {
    inViaggio.add(piatto)
    while (attivo() && volute.has(piatto)) {
      const scelta = volute.get(piatto)!
      try {
        await api.votaPiatto(piatto, scelta)
        confermate.set(piatto, ++momento)
        salvate = con(salvate, piatto, scelta)
        if (volute.get(piatto) === scelta) dimentica(piatto)
      } catch (e) {
        if (RIFIUTI.has(codiceDi(e))) {
          dimentica(piatto)
          rifiuti++
        } else if (volute.get(piatto) === scelta) {
          nonSalvate.add(piatto)
          break
        }
      }
      pubblica()
    }
    inViaggio.delete(piatto)
    pubblica()
  }

  function scegli(piatto: string, opzione: string | null) {
    volute.set(piatto, opzione)
    nonSalvate.delete(piatto)
    if (!inViaggio.has(piatto)) void salva(piatto)
    pubblica()
  }

  return {
    stato: () => stato,
    ascolta(cambiato: () => void) {
      ascoltatori.add(cambiato)
      return () => void ascoltatori.delete(cambiato)
    },
    scegli,
    riprova: (piatto: string) => scegli(piatto, volute.get(piatto) ?? null),
    async rileggi() {
      const partita = ++momento
      try {
        let lette = await api.mieRisposte(edizione)
        if (partita < ultimaLettura) return
        ultimaLettura = partita
        // Confermate dopo che la lettura era partita: potrebbe non averle viste.
        for (const [piatto, quando] of confermate) if (quando > partita) lette = con(lette, piatto, salvate?.[piatto])
        salvate = lette
        errore = null
        // Era arrivata: si era persa solo la risposta.
        for (const piatto of nonSalvate) if ((lette[piatto] ?? null) === volute.get(piatto)) dimentica(piatto)
      } catch (e) {
        if (partita < ultimaLettura) return
        errore = codiceDi(e)
      }
      pubblica()
    },
  }
}
