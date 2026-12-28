import type { Api, MiaEdizione, VistaShow } from '../api/tipi'

/** I piatti sono partiti in TV, anche se sono già finiti. */
export const piattiPartiti = ({ fase, piattiFinito }: VistaShow) => fase === 'piatti' || piattiFinito

/** Un passo indietro alla volta, come il telecomando, finché `resta` è vero. */
export async function tornaIndietro(api: Api, edizione: string, resta: (vista: VistaShow) => boolean) {
  let vista = await api.showVista(edizione)
  while (resta(vista) && vista.azioni.includes('indietro')) {
    vista = await api.showAzione(edizione, vista.versione, 'indietro')
  }
}

/** Toglie dalla TV tutto lo show e riapre le votazioni: quella Eurovision, se si può votare, e quella del gioco della serata, se c'è. I voti restano. */
export async function riapriTutto(api: Api, { id, top5_esclusa, piatti_esclusa }: MiaEdizione, siVota = true) {
  await tornaIndietro(api, id, ({ fase }) => fase !== 'fermo')
  if (!piatti_esclusa) await api.impostaVotazione(id, 'piatti', true)
  if (siVota && !top5_esclusa) await api.impostaVotazione(id, 'top5', true)
}
