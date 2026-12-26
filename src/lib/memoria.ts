/** Memoria negata dal telefono o rovinata: vale come se non ci fosse nulla. */
export function conMemoria<T>(azione: () => T): T | null {
  try {
    return azione()
  } catch {
    return null
  }
}
