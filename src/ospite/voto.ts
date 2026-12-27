import type { Api, Voto } from '../api/tipi'
import { codiceDi } from '../lib/errori'
import { PUNTI } from '../lib/punti'

export type StatoPosto = 'salvo' | 'salvato' | 'non_salvato'

export interface StatoVoto {
  /** Il voto come lo conosce il database; null finché non è stato letto. */
  salvato: Voto | null
  /** Quello salvato con sopra le scelte non ancora confermate: solo per chi sta scegliendo. */
  scelte: Voto | null
  /** Come è andata la scelta di ogni posto; null se qui non si è toccato. */
  posti: (StatoPosto | null)[]
  /** Codice dell'ultimo tentativo non riuscito, finché non ne riesce uno. */
  errore: string | null
  /** Codice con cui il database ha rifiutato l'ultima scelta, che non sarà ritentata. */
  rifiuto: string | null
}

export interface ArchivioVoto {
  stato(): StatoVoto
  ascolta(cambiato: () => void): () => void
  rileggi(): void
  /** Rilegge il voto e dice se è ancora quello mostrato. Da usare quando non ci sono scelte in viaggio. */
  ricontrolla(): Promise<'uguale' | 'cambiato' | 'non_letto'>
  /** `indice` da 0 a 4; null libera il posto. */
  scegli(indice: number, canzone: string | null): void
  /** L'avviso del rifiuto è stato letto. */
  capito(): void
}

/** I voti di chi è entrato, uno per edizione. Vivono fuori dalle schermate: una scelta non si perde cambiando sezione. */
export interface Voti {
  di(edizione: string): ArchivioVoto
  /** Comincia a leggere e salvare; restituisce la funzione che smette. */
  avvia(): () => void
}

// Ripetere la stessa scelta non servirebbe: le prime valgono per tutto il voto, le seconde solo per quel posto.
const VOTO_CHIUSO = new Set(['votazione_chiusa', 'voto_gia_chiuso'])
const POSTO_RIFIUTATO = new Set(['non_autorizzato', 'dati_non_validi'])
const ATTESE = [3000, 6000, 12_000, 15_000]

export const VOTO_IGNOTO: StatoVoto = {
  salvato: null, scelte: null, posti: PUNTI.map(() => null), errore: null, rifiuto: null,
}

export function creaVoti(api: Api): Voti {
  const archivi = new Map<string, ReturnType<typeof creaArchivio>>()
  let attivo = false
  const sveglia = () => archivi.forEach((archivio) => archivio.sveglia())
  return {
    di(edizione) {
      let archivio = archivi.get(edizione)
      if (!archivio) archivi.set(edizione, (archivio = creaArchivio(api, edizione, () => attivo)))
      return archivio
    },
    avvia() {
      attivo = true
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

/**
 * Letture e scelte passano una alla volta: così due scelte veloci non si scavalcano e una lettura partita prima
 * non copre una scelta. Dopo un errore non si sa se la scelta è arrivata: prima di ritentare si rilegge.
 */
function creaArchivio(api: Api, edizione: string, attivo: () => boolean): ArchivioVoto & { sveglia(): void; ferma(): void } {
  const ascoltatori = new Set<() => void>()
  /** Le scelte non ancora confermate, per indice: di ogni posto resta solo l'ultima. */
  const volute = new Map<number, string | null>()
  const confermati = new Set<number>()
  let salvato: Voto | null = null
  let errore: string | null = null
  let rifiuto: string | null = null
  let daLeggere = false
  let alLavoro = false
  let giro = Promise.resolve()
  let falliti = 0
  let orologio: ReturnType<typeof setTimeout> | undefined
  let stato = VOTO_IGNOTO

  const conVolute = () => salvato && salvato.map((canzone, i) => (volute.has(i) ? volute.get(i)! : canzone))
  const pubblica = () => {
    stato = {
      salvato,
      scelte: conVolute(),
      posti: VOTO_IGNOTO.posti.map((_, i) =>
        volute.has(i) ? (errore ? 'non_salvato' : 'salvo') : confermati.has(i) ? 'salvato' : null,
      ),
      errore,
      rifiuto,
    }
    ascoltatori.forEach((cambiato) => cambiato())
  }

  function letto(nuovo: Voto) {
    nuovo.forEach((canzone, i) => {
      if (salvato && salvato[i] !== canzone) confermati.delete(i)
      // Scelta da un altro telefono per un altro posto: vale quella fatta qui, che è ancora in viaggio.
      if (canzone && !volute.has(i) && [...volute.values()].includes(canzone)) volute.set(i, null)
    })
    salvato = nuovo
    togliArrivate()
  }

  function togliArrivate() {
    for (const [i, canzone] of volute) {
      if (salvato![i] !== canzone) continue
      volute.delete(i)
      confermati.add(i)
    }
    if (!volute.size) {
      errore = null
      falliti = 0
    }
  }

  /** La prossima scelta che il database può accettare: una canzone non può stare in due posti nemmeno per un attimo. */
  function prossima(): [number, string | null] | null {
    const mancano = [...volute]
    const libera = mancano.find(([, canzone]) => canzone === null || !salvato!.includes(canzone))
    if (libera) return libera
    // Scambio: ognuna aspetta il posto dell'altra, se ne libera uno.
    return mancano[0] ? [mancano[0][0], null] : null
  }

  /** Finisce quando non c'è più nulla da leggere o salvare, o dopo un errore. */
  function lavora(): Promise<void> {
    if (attivo() && !alLavoro) {
      alLavoro = true
      giro = percorri()
    }
    return giro
  }

  async function percorri() {
    clearTimeout(orologio)
    while (attivo()) {
      const scelta = daLeggere || !salvato ? null : prossima()
      if (!scelta && !daLeggere && salvato) break
      try {
        if (scelta) {
          const [i, canzone] = scelta
          await api.votaTop5(edizione, i + 1, canzone)
          salvato = salvato!.map((prima, j) => (j === i ? canzone : prima))
          errore = null
          falliti = 0
          togliArrivate()
        } else {
          daLeggere = false
          letto(await api.mioVoto(edizione))
        }
      } catch (e) {
        if (!attivo()) break
        const codice = codiceDi(e)
        daLeggere = true
        if (scelta && (VOTO_CHIUSO.has(codice) || POSTO_RIFIUTATO.has(codice))) {
          const [i, canzone] = scelta
          // Se per quel posto intanto se ne è scelta un'altra, resta quella e il rifiuto non riguarda più nessuno.
          if (VOTO_CHIUSO.has(codice) || volute.get(i) === canzone) rifiuto = codice
          if (VOTO_CHIUSO.has(codice)) volute.clear()
          else if (volute.get(i) === canzone) volute.delete(i)
          errore = null
          falliti = 0
        } else {
          errore = codice
          // Una lettura non riuscita, da sola, la rifà chi guarda: qui si insiste solo per salvare.
          if (volute.size) orologio = setTimeout(() => void lavora(), ATTESE[Math.min(falliti++, ATTESE.length - 1)])
          break
        }
      }
      pubblica()
    }
    alLavoro = false
    pubblica()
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
    async ricontrolla() {
      const prima = salvato
      daLeggere = true
      await lavora()
      if (daLeggere || !prima || !salvato) return 'non_letto'
      return salvato.every((canzone, i) => canzone === prima[i]) ? 'uguale' : 'cambiato'
    },
    capito() {
      rifiuto = null
      pubblica()
    },
    scegli(indice, canzone) {
      if (canzone) {
        conVolute()?.forEach((altra, i) => {
          if (altra === canzone && i !== indice) volute.set(i, null)
        })
      }
      volute.set(indice, canzone)
      confermati.delete(indice)
      rifiuto = null
      void lavora()
      pubblica()
    },
    sveglia: () => void lavora(),
    ferma: () => clearTimeout(orologio),
  }
}
