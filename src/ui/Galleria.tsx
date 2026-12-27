import { useEffect, useRef, useState } from 'react'
import type { Api, Foto } from '../api/tipi'
import { codiceDi, messaggio } from '../lib/errori'
import { useRitorno } from './useRitorno'

interface Proprieta {
  api: Api
  /** Chi guarda, che elimina solo le proprie; null per la regia, che elimina quelle di tutti. */
  io: string | null
  foto: Foto[]
  /** Che cosa dire se non ce ne sono. */
  vuota: string
  rileggi: () => Promise<unknown>
}

/** Le miniature di una serata; al tocco si apre la foto grande, che si scarica solo allora. */
export function Galleria({ api, io, foto, vuota, rileggi }: Proprieta) {
  const [aperta, setAperta] = useState<string | null>(null)
  /** Eliminate da qui: spariscono subito, anche se la rilettura non riesce. */
  const [eliminate, setEliminate] = useState<string[]>([])
  const sezione = useRef<HTMLElement>(null)
  const visibili = foto.filter((f) => !eliminate.includes(f.id))
  const grande = visibili.find((f) => f.id === aperta)
  // Eliminata, qui o altrove, mentre era aperta: con lei è sparita la miniatura a cui tornerebbe il fuoco.
  const sparita = aperta !== null && !grande
  useEffect(() => {
    if (!sparita) return
    setAperta(null)
    sezione.current?.focus()
  }, [sparita])
  return (
    <section ref={sezione} className="galleria" aria-label="Foto della serata" tabIndex={-1}>
      {visibili.length ? (
        <ul>
          {visibili.map((f) => <Miniatura key={f.id} api={api} foto={f} mia={f.autore === io} apri={() => setAperta(f.id)} />)}
        </ul>
      ) : <p>{vuota}</p>}
      {grande && (
        <Grande
          key={grande.id} api={api} foto={grande} mia={grande.autore === io} eliminabile={io === null || grande.autore === io}
          rileggi={rileggi} chiudi={() => setAperta(null)}
          eliminata={() => setEliminate((prima) => [...prima, grande.id])}
        />
      )}
    </section>
  )
}

const QUANDO = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const didascalia = ({ creata }: Foto, mia: boolean) =>
  `${mia ? 'la tua foto' : 'la foto'} del ${QUANDO.format(new Date(creata))}`

function Miniatura({ api, foto, mia, apri }: { api: Api; foto: Foto; mia: boolean; apri: () => void }) {
  const bottone = useRef<HTMLButtonElement>(null)
  const { indirizzo, persa } = useFile(api, foto, 'miniatura', useVicina(bottone))
  return (
    <li>
      <button ref={bottone} type="button" aria-label={`Apri ${didascalia(foto, mia)}`} onClick={apri}>
        {indirizzo && <img src={indirizzo} alt="" onError={persa} />}
        {mia && <span className="tu">tua</span>}
      </button>
    </li>
  )
}

interface ProprietaGrande {
  api: Api
  foto: Foto
  mia: boolean
  eliminabile: boolean
  rileggi: () => Promise<unknown>
  chiudi: () => void
  eliminata: () => void
}

function Grande({ api, foto, mia, eliminabile, rileggi, chiudi, eliminata }: ProprietaGrande) {
  const finestra = useRef<HTMLDialogElement>(null)
  const { indirizzo, fallita, persa, riprova } = useFile(api, foto, 'percorso')
  const [arrivata, setArrivata] = useState(false)
  useEffect(() => finestra.current?.showModal(), [])
  const testo = didascalia(foto, mia)
  return (
    <dialog ref={finestra} className="foto-grande" aria-label={maiuscola(testo)} onClose={chiudi}>
      <div className="cornice">
        {fallita ? (
          <div className="attesa">
            <p role="alert">Questa foto non arriva. Controlla la rete.</p>
            <button type="button" className="bottone" onClick={riprova}>Riprova</button>
          </div>
        ) : !arrivata && <p className="attesa" role="status">Un momento…</p>}
        {indirizzo && (
          <img
            src={indirizzo} alt={maiuscola(testo)} onLoad={() => setArrivata(true)}
            onError={() => {
              setArrivata(false)
              persa()
            }}
          />
        )}
      </div>
      <div className="sotto-foto">
        <p>{maiuscola(testo)}</p>
        <button type="button" className="bottone bianco piccolo" onClick={() => finestra.current?.close()}>Chiudi</button>
        {eliminabile && <Elimina elimina={() => api.eliminaFoto(foto.id)} rileggi={rileggi} eliminata={eliminata} />}
      </div>
    </dialog>
  )
}

function Elimina({ elimina, rileggi, eliminata }: {
  elimina: () => Promise<void>; rileggi: () => Promise<unknown>; eliminata: () => void
}) {
  const [passo, setPasso] = useState<'fermo' | 'conferma' | 'tornato'>('fermo')
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  async function conferma() {
    setOccupato(true)
    setErrore(null)
    try {
      await elimina()
    } catch (e) {
      setErrore(codiceDi(e))
      // Se era già stata eliminata altrove, rileggendo sparisce.
      await rileggi()
      setOccupato(false)
      return
    }
    eliminata()
    await rileggi()
  }

  if (passo !== 'conferma') {
    return (
      <button type="button" className="bottone testo" autoFocus={passo === 'tornato'} onClick={() => setPasso('conferma')}>
        Elimina
      </button>
    )
  }
  return (
    <div className="conferma">
      <p role="alert">Vuoi eliminare questa foto? Sparisce per tutti.</p>
      {errore && <p className="errore" role="alert">{messaggio(errore)}.</p>}
      <div className="scelta">
        <button type="button" className="bottone" disabled={occupato} onClick={() => void conferma()}>
          {occupato ? 'Un momento…' : 'Sì, elimina'}
        </button>
        <button
          type="button" className="bottone contorno" disabled={occupato} autoFocus
          onClick={() => {
            setErrore(null)
            setPasso('tornato')
          }}
        >
          Annulla
        </button>
      </div>
    </div>
  )
}

/**
 * L'indirizzo di una foto o della sua miniatura, chiesto quando `serve`. Arrivato, si tiene: uno nuovo farebbe
 * riscaricare la foto. Se non arriva si ritenta a ogni rilettura (`foto` nuova) e al ritorno della rete.
 */
function useFile(api: Api, foto: Foto, quale: 'percorso' | 'miniatura', serve = true) {
  const percorso = foto[quale]
  const [indirizzo, setIndirizzo] = useState<string | null>(null)
  const [fallita, setFallita] = useState(false)
  const [tentativo, setTentativo] = useState(0)
  const ritorno = useRitorno()
  const arrivato = useRef(false)
  useEffect(() => {
    if (!serve || arrivato.current) return
    let attuale = true
    api.collegamentoFoto('foto', percorso).then(
      (nuovo) => {
        if (!attuale) return
        arrivato.current = true
        setIndirizzo(nuovo)
        setFallita(false)
      },
      () => attuale && setFallita(true),
    )
    return () => {
      attuale = false
    }
  }, [api, foto, percorso, serve, ritorno, tentativo])

  return {
    indirizzo,
    fallita,
    /** L'indirizzo c'era ma la foto non si è caricata. */
    persa() {
      arrivato.current = false
      setIndirizzo(null)
      setFallita(true)
    },
    riprova() {
      setFallita(false)
      setTentativo((t) => t + 1)
    },
  }
}

/** Vero da quando l'elemento è, o sta per essere, sullo schermo: le miniature lontane non si scaricano. */
function useVicina(elemento: { current: Element | null }): boolean {
  const [vicina, setVicina] = useState(() => !('IntersectionObserver' in window))
  useEffect(() => {
    if (vicina || !elemento.current) return
    const occhio = new IntersectionObserver(
      (visti) => {
        if (visti.some((v) => v.isIntersecting)) setVicina(true)
      },
      { rootMargin: '600px' },
    )
    occhio.observe(elemento.current)
    return () => occhio.disconnect()
  }, [vicina, elemento])
  return vicina
}

const maiuscola = (testo: string) => testo[0]!.toUpperCase() + testo.slice(1)
