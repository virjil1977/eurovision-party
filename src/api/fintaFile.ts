import type { StatoFinto } from './finta'

export function conservaFile(stato: StatoFinto, percorso: string, file: Blob) {
  try {
    stato.file[percorso] = URL.createObjectURL(file)
  } catch {
    // Nei test jsdom non sa creare indirizzi per i file.
    stato.file[percorso] = `finta:${percorso}`
  }
}
