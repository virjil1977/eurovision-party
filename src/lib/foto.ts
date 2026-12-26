import { ErroreApi } from './errori'

/**
 * Riduce una foto prima dell'invio: JPEG 0,82, lato lungo al massimo `lato`; `quadrata` ritaglia il centro.
 * Il browser la raddrizza secondo l'orientamento scritto dal telefono; ridisegnarla toglie tutti i dati
 * aggiunti, posizione GPS compresa.
 */
export async function riduci(file: Blob, lato: number, quadrata: boolean): Promise<Blob> {
  const immagine = await apri(file)
  const { naturalWidth: w, naturalHeight: h } = immagine
  const larga = quadrata ? Math.min(w, h) : w
  const alta = quadrata ? Math.min(w, h) : h
  const scala = Math.min(1, lato / Math.max(larga, alta))

  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(larga * scala))
  tela.height = Math.max(1, Math.round(alta * scala))
  const disegno = tela.getContext('2d')
  if (!disegno) throw new ErroreApi('foto_illeggibile')
  // Il JPEG non ha trasparenza: senza fondo diventerebbe nera.
  disegno.fillStyle = '#ffffff'
  disegno.fillRect(0, 0, tela.width, tela.height)
  disegno.drawImage(immagine, (w - larga) / 2, (h - alta) / 2, larga, alta, 0, 0, tela.width, tela.height)

  const ridotta = await new Promise<Blob | null>((fatto) => tela.toBlob(fatto, 'image/jpeg', 0.82))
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
