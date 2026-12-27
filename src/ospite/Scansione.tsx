import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { caricaLettore, codiceDaQR } from '../lib/leggiQR'

/** La pausa fra un'immagine e l'altra, perché il telefono resti pronto. */
const PAUSA = 120
/** Quanto resta l'avviso dopo l'ultima volta che si è visto un QR estraneo. */
const AVVISO = 3000
/** Quanto si aspetta il lettore a fotocamera accesa: di solito è già arrivato mentre si dava il permesso. */
const ATTESA_LETTORE = 15_000

/** Falso anche dove il sito non è aperto in modo sicuro (https). */
export const haFotocamera = () => !!navigator.mediaDevices?.getUserMedia

interface Proprieta {
  letto: (codice: string) => void
  annulla: () => void
  /** La fotocamera non si può usare: perché, e che cosa fare. */
  guasta: (spiegazione: string) => void
}

/** Il riquadro della fotocamera che cerca il QR della festa. Resta accesa solo finché è montato e la pagina è in vista. */
export function Scansione(proprieta: Proprieta) {
  const riquadro = useRef<HTMLElement>(null)
  const uscita = useRef<HTMLButtonElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [stato, setStato] = useState<'apre' | 'inquadra' | 'estraneo'>('apre')
  const inVista = useSyncExternalStore(ascoltaVista, () => document.visibilityState === 'visible')
  const attuali = useRef(proprieta)
  useEffect(() => void (attuali.current = proprieta))

  // Tutto in vista anche sui telefoni bassi: col solo fuoco la scritta in cima resterebbe fuori.
  useEffect(() => {
    uscita.current!.focus({ preventScroll: true })
    riquadro.current!.scrollIntoView?.({ block: 'center' })
  }, [])

  useEffect(() => {
    const lascia = () => attuali.current.annulla()
    window.addEventListener('hashchange', lascia)
    return () => window.removeEventListener('hashchange', lascia)
  }, [])

  useEffect(() => {
    if (!inVista) return
    const schermo = video.current!
    let finito = false
    let flusso: MediaStream | null = null
    let orologio: ReturnType<typeof setTimeout>
    const spegni = () => {
      finito = true
      clearTimeout(orologio)
      flusso?.getTracks().forEach((traccia) => traccia.stop())
      schermo.srcObject = null
    }
    const guasto = (errore: unknown) => {
      if (finito) return
      spegni()
      attuali.current.guasta(spiega(errore))
    }

    async function accendi() {
      const ottenuto = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      flusso = ottenuto
      // Il permesso può arrivare quando non serve più: la fotocamera ormai è accesa e va spenta.
      if (finito) return spegni()
      ottenuto.getVideoTracks().forEach((traccia) => (traccia.onended = () => guasto(new Error('fotocamera interrotta'))))
      schermo.srcObject = ottenuto
      // Si interrompe anche quando spegniamo noi, ma allora `guasto` non fa nulla. L'errore si avvolge: il suo nome
      // farebbe pensare che manchi il permesso della fotocamera.
      schermo.play().catch((cause) => guasto(new Error('il video non parte', { cause })))
      orologio = setTimeout(guasto, ATTESA_LETTORE, new Error('il lettore di QR non arriva'))
    }

    let ultimoEstraneo = -Infinity
    function cerca(leggi: Awaited<ReturnType<typeof caricaLettore>>) {
      const testo = leggi(schermo)
      const codice = testo && codiceDaQR(testo)
      if (codice) {
        spegni()
        return attuali.current.letto(codice)
      }
      if (testo) ultimoEstraneo = Date.now()
      setStato(Date.now() - ultimoEstraneo < AVVISO ? 'estraneo' : 'inquadra')
      orologio = setTimeout(prova, PAUSA, leggi)
    }
    const prova: typeof cerca = (leggi) => {
      try {
        cerca(leggi)
      } catch (errore) {
        guasto(errore)
      }
    }

    setStato('apre')
    Promise.all([caricaLettore(), accendi()]).then(([leggi]) => {
      if (finito) return
      clearTimeout(orologio)
      prova(leggi)
    }).catch(guasto)
    return spegni
  }, [inVista])

  return (
    <section ref={riquadro} className="scansione" aria-label="Scansione del QR">
      <p role="status" className={stato === 'estraneo' ? 'errore' : undefined}>
        {stato === 'apre' ? 'Apro la fotocamera…'
          : stato === 'estraneo' ? 'Questo non è il QR della festa.'
            : 'Inquadra il QR sulla TV o sul foglio.'}
      </p>
      <video ref={video} playsInline muted autoPlay aria-hidden="true" />
      <p className="nota">Le immagini restano sul telefono.</p>
      <button ref={uscita} type="button" className="bottone contorno" onClick={proprieta.annulla}>Annulla</button>
    </section>
  )
}

function ascoltaVista(cambiata: () => void): () => void {
  document.addEventListener('visibilitychange', cambiata)
  return () => document.removeEventListener('visibilitychange', cambiata)
}

function spiega(errore: unknown): string {
  switch (errore instanceof Error || errore instanceof DOMException ? errore.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Manca il permesso di usare la fotocamera. Scrivi il codice a mano, oppure dai il permesso e riprova.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Non trovo la fotocamera. Scrivi il codice a mano.'
    case 'NotReadableError':
    case 'AbortError':
      return "La fotocamera è occupata, forse da un'altra app. Chiudila e riprova, oppure scrivi il codice a mano."
  }
  console.error(errore)
  return 'La fotocamera non si apre. Scrivi il codice a mano.'
}
