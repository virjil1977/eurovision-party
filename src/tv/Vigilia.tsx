import type { Api, Foto, MiaEdizione, VistaShow } from '../api/tipi'
import { indirizzoInvito } from '../lib/indirizzi'
import { QR } from '../ui/QR'
import { Raggiera } from '../ui/Raggiera'
import { Cartello } from './Cartello'
import { FotoCheScorrono } from './FotoCheScorrono'

export interface PrimaDelloShow {
  /** Quello di chi è alla festa. */
  codice: string
  foto: Foto[]
}

/** Solo a serata in corso: prima il codice non farebbe entrare, a show partito non serve più. */
export async function leggiVigilia(api: Api, edizione: MiaEdizione, vista: VistaShow): Promise<PrimaDelloShow | null> {
  if (edizione.stato !== 'in_corso' || vista.fase !== 'fermo') return null
  const [{ codice }, foto] = await Promise.all([api.segreti(edizione.id), api.foto(edizione.id)])
  return { codice, foto }
}

/** Prima dello show: come si entra e le foto che arrivano dai telefoni. */
export function Vigilia({ api, edizione, dati }: { api: Api; edizione: MiaEdizione; dati: PrimaDelloShow | null }) {
  if (!dati) return <Cartello titolo="Eurovision Party">Fra poco si comincia.</Cartello>
  const { codice, foto } = dati
  return (
    <div className={foto.length ? 'scena vigilia' : 'scena vigilia senza-foto'}>
      <div className="invito-tv">
        <h1>Eurovision Party</h1>
        <div className="entra">
          <QR indirizzo={indirizzoInvito(codice)} />
          <div>
            <p>Inquadra il codice con il telefono ed entra alla festa.</p>
            <p className="codice">Codice <strong>{codice}</strong></p>
          </div>
        </div>
        {edizione.top5_aperta && <p className="avviso-voto">La votazione è aperta: indovina i primi 5!</p>}
      </div>
      {foto.length ? <FotoCheScorrono api={api} foto={foto} /> : <Raggiera />}
    </div>
  )
}
