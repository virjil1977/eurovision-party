import type { Api, VistaShow } from '../api/tipi'

/** I piatti sono partiti in TV, anche se sono già finiti. */
export const piattiPartiti = ({ fase, piattiFinito }: VistaShow) => fase === 'piatti' || fase === 'finale' || piattiFinito

/** Un passo indietro alla volta, come il telecomando, finché `resta` è vero. */
export async function tornaIndietro(api: Api, edizione: string, resta: (vista: VistaShow) => boolean) {
  let vista = await api.showVista(edizione)
  while (resta(vista) && vista.azioni.includes('indietro')) {
    vista = await api.showAzione(edizione, vista.versione, 'indietro')
  }
}
