import type { Api } from '../api/tipi'
import { codiceDi, ErroreApi } from '../lib/errori'
import { riduciPerGalleria } from '../lib/foto'

export interface Invio {
  /** L'UUID con cui la foto si carica: ritentando resta lo stesso, così non si raddoppia. */
  id: string
  edizione: string
  /** Il nome del file. */
  nome: string
  stato: 'in_coda' | 'in_corso' | 'caricata' | 'non_riuscita'
  /** Codice dell'ultimo tentativo non riuscito. */
  errore: string | null
}

/** Le foto da caricare. Vivono fuori dalle schermate: cambiando sezione il caricamento prosegue. */
export interface Invii {
  stato(): Invio[]
  ascolta(cambiato: () => void): () => void
  aggiungi(edizione: string, scelte: File[]): void
  riprova(id: string): void
  togli(id: string): void
  /** Restituisce la funzione che smette e dimentica tutto: chi entra dopo non deve caricare le foto di un altro. */
  avvia(): () => void
}

/** Oltre, una foto si considera appesa e si passa alla prossima. */
const TROPPO = 90_000

/** Una foto alla volta: aprirne molte insieme esaurisce la memoria di un telefono. */
export function creaInvii(api: Api): Invii {
  const ascoltatori = new Set<() => void>()
  const file = new Map<string, File>()
  let invii: Invio[] = []
  let attivo = false
  let alLavoro = false

  const pubblica = (nuovi: Invio[]) => {
    invii = nuovi
    ascoltatori.forEach((cambiato) => cambiato())
  }
  const cambia = (id: string, stato: Invio['stato'], errore: string | null = null) =>
    pubblica(invii.map((i) => (i.id === id ? { ...i, stato, errore } : i)))

  /** Falso se la foto non è partita. */
  async function carica({ id, edizione }: Invio): Promise<boolean> {
    const { immagine, miniatura } = await riduciPerGalleria(file.get(id)!)
    // Nel frattempo chi le aveva scelte è uscito, o la foto si è già data per appesa.
    if (invii.find((i) => i.id === id)?.stato !== 'in_corso') return false
    await api.caricaFoto(edizione, id, immagine, miniatura)
    return true
  }

  /** Vale anche se era stata data per appesa, sta per ripartire o è stata tolta dall'elenco: è arrivata, e si dice. */
  function arrivata(invio: Invio) {
    if (!attivo) return
    file.delete(invio.id)
    const nuova: Invio = { ...invio, stato: 'caricata', errore: null }
    pubblica(invii.some((i) => i.id === invio.id) ? invii.map((i) => (i.id === invio.id ? nuova : i)) : [...invii, nuova])
  }

  async function lavora() {
    if (alLavoro) return
    alLavoro = true
    for (let prossimo; attivo && (prossimo = invii.find((i) => i.stato === 'in_coda')); ) {
      const { id } = prossimo
      cambia(id, 'in_corso')
      const fine = carica(prossimo).then((partita) => {
        if (partita) arrivata(prossimo)
      })
      try {
        await entro(TROPPO, fine)
      } catch (e) {
        // Se intanto è arrivata con il tentativo di prima, è a posto.
        if (invii.find((i) => i.id === id)?.stato === 'in_corso') cambia(id, 'non_riuscita', codiceDi(e))
      }
    }
    alLavoro = false
  }

  return {
    stato: () => invii,
    ascolta(cambiato) {
      ascoltatori.add(cambiato)
      return () => void ascoltatori.delete(cambiato)
    },
    aggiungi(edizione, scelte) {
      const nuovi = scelte.map((scelta): Invio => {
        const id = crypto.randomUUID()
        file.set(id, scelta)
        return { id, edizione, nome: scelta.name, stato: 'in_coda', errore: null }
      })
      // A lavoro finito si ricomincia a contare; quelle non riuscite restano in vista.
      const prima = invii.some(daFare) ? invii : invii.filter((i) => i.stato !== 'caricata')
      pubblica([...prima, ...nuovi])
      void lavora()
    },
    riprova(id) {
      cambia(id, 'in_coda')
      void lavora()
    },
    togli(id) {
      file.delete(id)
      pubblica(invii.filter((i) => i.id !== id))
    },
    avvia() {
      attivo = true
      return () => {
        attivo = false
        file.clear()
        pubblica([])
      }
    },
  }
}

/** Ancora da caricare: quelle non riuscite aspettano una decisione, non partono da sole. */
export const daFare = ({ stato }: Invio) => stato === 'in_coda' || stato === 'in_corso'

function entro<T>(tempo: number, lavoro: Promise<T>): Promise<T> {
  let orologio: ReturnType<typeof setTimeout>
  const scaduto = new Promise<never>((_, no) => {
    orologio = setTimeout(() => no(new ErroreApi('foto_lenta')), tempo)
  })
  return Promise.race([lavoro, scaduto]).finally(() => clearTimeout(orologio))
}
