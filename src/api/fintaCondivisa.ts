import type { ApiFinta } from './finta'
import type { Api } from './tipi'

/**
 * Fa vedere la stessa serata finta a tutte le schede del browser: telecomando in una, TV in un'altra. Lo stato sta
 * in localStorage, quindi resta anche ricaricando; `daCapo` lo riporta all'inizio, in tutte le schede.
 */
export function condividi(nome: string, api: ApiFinta, ruoli: Api[], daCapo: boolean): void {
  const chiave = `ep-finta-${nome}`
  // Scrive solo la scheda che ha cambiato qualcosa: una che legge, con l'avviso ancora in viaggio, rimetterebbe
  // lo stato di prima e annullerebbe il passo dell'altra.
  let ultimo: string | null = null
  const prendi = (scritto: string | null) => {
    if (!scritto) return
    Object.assign(api.stato, JSON.parse(scritto))
    ultimo = JSON.stringify(api.stato)
  }
  const salva = () => {
    const scritto = JSON.stringify(api.stato)
    if (scritto === ultimo) return
    ultimo = scritto
    localStorage.setItem(chiave, scritto)
  }
  if (!daCapo) prendi(localStorage.getItem(chiave))
  salva()
  window.addEventListener('storage', (e) => {
    if (e.key !== chiave) return
    prendi(e.newValue)
    api.avvisa()
  })
  // Le modifiche passano tutte dai metodi: dopo ognuno si salva ciò che è cambiato.
  for (const ruolo of ruoli) {
    const metodi = ruolo as unknown as Record<string, unknown>
    for (const [metodo, vero] of Object.entries(metodi)) {
      if (typeof vero !== 'function' || ['segui', 'avvisa', 'seguaci'].includes(metodo)) continue
      metodi[metodo] = async (...a: unknown[]) => {
        try {
          return await vero.apply(ruolo, a)
        } finally {
          salva()
        }
      }
    }
  }
}
