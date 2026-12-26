import type { MiaEdizione } from '../api/tipi'

// Il codice già usato su questo telefono: chi riapre lo stesso link non deve riscrivere il PIN.
const CHIAVE = 'ep-invito'
interface Invito {
  codice: string
  edizione: string
}
const normale = (codice: string) => codice.trim().toUpperCase()

export function ricordaInvito(codice: string, edizione: string): void {
  conMemoria(() => localStorage.setItem(CHIAVE, JSON.stringify({ codice: normale(codice), edizione })))
}

export function dimenticaInvito(): void {
  conMemoria(() => localStorage.removeItem(CHIAVE))
}

/** Memoria negata dal telefono o rovinata: vale come nessun invito ricordato. */
function conMemoria<T>(azione: () => T): T | null {
  try {
    return azione()
  } catch {
    return null
  }
}

/** Vero se questo codice non cambierebbe nulla per chi è già entrato. */
export function giaUsato(codice: string, mie: MiaEdizione[]): boolean {
  // Una sola serata è in corso alla volta: chi vi è già presente non può diventare altro.
  if (mie.some((e) => e.stato === 'in_corso' && e.partecipazione?.presente)) return true
  const usato = conMemoria(() => JSON.parse(localStorage.getItem(CHIAVE) ?? 'null') as Partial<Invito> | null)
  // Se la regia lo ha tolto da quella serata, il link deve farlo rientrare.
  return usato?.codice === normale(codice) && mie.some((e) => e.id === usato.edizione)
}
