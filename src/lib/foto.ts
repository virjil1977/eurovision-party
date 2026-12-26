import { ErroreApi } from './errori'

const LATO_GALLERIA = 1600
const LATO_MINIATURA = 400

/**
 * Riduce una foto prima dell'invio: JPEG 0,82, lato lungo al massimo `lato`; `quadrata` ritaglia il centro.
 * Il browser la raddrizza secondo l'orientamento scritto dal telefono; ridisegnarla toglie tutti i dati
 * aggiunti, posizione GPS compresa.
 */
export const riduci = async (file: Blob, lato: number, quadrata: boolean): Promise<Blob> =>
  ridisegna(await apri(file), lato, quadrata)

/** La foto da conservare e la sua miniatura. Si apre una volta sola: aperta, una foto occupa molta memoria. */
export async function riduciPerGalleria(file: Blob): Promise<{ immagine: Blob; miniatura: Blob }> {
  const aperta = await apri(file)
  return {
    immagine: await ridisegna(aperta, LATO_GALLERIA, false),
    miniatura: await ridisegna(aperta, LATO_MINIATURA, false),
  }
}

async function ridisegna(immagine: HTMLImageElement, lato: number, quadrata: boolean): Promise<Blob> {
  const { naturalWidth: w, naturalHeight: h } = immagine
  const larga = quadrata ? Math.min(w, h) : w
  const alta = quadrata ? Math.min(w, h) : h
  const scala = Math.min(1, lato / Math.max(larga, alta))

  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(larga * scala))
  tela.height = Math.max(1, Math.round(alta * scala))
  const disegno = tela.getContext('2d')
  if (!disegno) throw new ErroreApi('foto_illeggibile')
  disegno.imageSmoothingQuality = 'high'
  // Il JPEG non ha trasparenza: senza fondo diventerebbe nera.
  disegno.fillStyle = '#ffffff'
  disegno.fillRect(0, 0, tela.width, tela.height)
  disegno.drawImage(immagine, (w - larga) / 2, (h - alta) / 2, larga, alta, 0, 0, tela.width, tela.height)

  const ridotta = await new Promise<Blob | null>((fatto) => tela.toBlob(fatto, 'image/jpeg', 0.82))
  // Safari non libera subito la memoria di una tela: con molte foto di fila finirebbe.
  tela.width = tela.height = 0
  if (!ridotta) throw new ErroreApi('foto_illeggibile')
  return ridotta
}

function apri(file: Blob): Promise<HTMLImageElement> {
  return new Promise((si, no) => {
    const indirizzo = URL.createObjectURL(file)
    const immagine = new Image()
    immagine.onload = () => {
      URL.revokeObjectURL(indirizzo)
      si(immagine)
    }
    immagine.onerror = () => {
      URL.revokeObjectURL(indirizzo)
      no(new ErroreApi('foto_illeggibile'))
    }
    immagine.src = indirizzo
  })
}
