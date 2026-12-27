import { leggiPercorso } from '../percorso'

/** Come li crea il database (genera_codice): otto fra lettere e cifre, senza quelle che si confondono. */
const SOLO_CODICE = /^[A-HJKMNP-Z2-9]{8}$/i

/** Il codice della festa in un QR: un indirizzo d'invito di questo sito, o il codice da solo. Null per ogni altra cosa. */
export function codiceDaQR(testo: string): string | null {
  const scritto = testo.trim()
  if (SOLO_CODICE.test(scritto)) return scritto
  const indirizzo = leggiIndirizzo(scritto)
  if (indirizzo?.origin !== location.origin || indirizzo.pathname !== import.meta.env.BASE_URL) return null
  return leggiPercorso(indirizzo.hash).codice
}

/** Senza URL.canParse, che gli iPhone con iOS 16 non hanno. */
function leggiIndirizzo(testo: string): URL | null {
  try {
    return new URL(testo)
  } catch {
    return null
  }
}

/**
 * A quanti pixel si riduce il lato lungo, un'immagine dopo l'altra: 960 legge quasi tutto, 1280 i QR piccoli, come
 * quello della TV inquadrata intera, e 640 quelli vicini, che jsqr a volte non vede per la grana dell'immagine.
 */
const LATI = [960, 1280, 640]

/**
 * Il lettore di QR, che Safari su iPhone non ha di suo: si scarica solo quando serve. Dice che cosa c'è scritto nel QR
 * che il video sta inquadrando, o null se non ne vede. Le immagini non lasciano il telefono.
 */
export async function caricaLettore(): Promise<(video: HTMLVideoElement) => string | null> {
  const { default: jsQR } = await import('jsqr')
  const tela = document.createElement('canvas')
  const disegno = tela.getContext('2d', { willReadFrequently: true })!
  let giro = 0
  return (video) => {
    const { videoWidth, videoHeight } = video
    if (!videoWidth || video.readyState < video.HAVE_CURRENT_DATA) return null
    const scala = Math.min(1, LATI[giro++ % LATI.length]! / Math.max(videoWidth, videoHeight))
    const larga = Math.round(videoWidth * scala)
    const alta = Math.round(videoHeight * scala)
    if (tela.width !== larga || tela.height !== alta) Object.assign(tela, { width: larga, height: alta })
    disegno.drawImage(video, 0, 0, larga, alta)
    return jsQR(disegno.getImageData(0, 0, larga, alta).data, larga, alta, { inversionAttempts: 'dontInvert' })?.data || null
  }
}
