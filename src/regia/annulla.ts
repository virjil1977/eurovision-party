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

/** Toglie dalla TV tutto lo show e riapre le votazioni: quella Eurovision e quella del gioco della serata, se ci sono. I voti restano. */
export async function riapriTutto(api: Api, { id, top5_esclusa, piatti_esclusa }: MiaEdizione) {
  await tornaIndietro(api, id, ({ fase }) => fase !== 'fermo')
  if (!piatti_esclusa) await api.impostaVotazione(id, 'piatti', true)
  if (!top5_esclusa) await api.impostaVotazione(id, 'top5', true)
}

/**
 * Tutto come all'inizio, tranne ciò che è stato scritto: voti, risposte, note e foto restano. Il voto Eurovision si riapre
 * anche a chi l'aveva chiuso da sé, ma solo se `siVota`, cioè se le canzoni bastano.
 */
export async function daCapo(api: Api, edizione: MiaEdizione, siVota: boolean) {
  const { id } = edizione
  const conTop5 = siVota && !edizione.top5_esclusa
  await riapriTutto(api, { ...edizione, top5_esclusa: !conTop5 })
  if (conTop5) {
    const chiusi = (await api.statoSerata(id)).filter((o) => o.top5_chiuso)
    await Promise.all(chiusi.map((o) => api.riapriVoto(id, o.persona, 'top5')))
  }
  if (!edizione.foto_aperte) await api.chiudiFoto(id, false)
}
