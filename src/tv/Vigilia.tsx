import { useRef, type ReactNode } from 'react'
import type { Api, Foto, MiaEdizione, VistaShow } from '../api/tipi'
import { indirizzoInvito } from '../lib/indirizzi'
import { piattiDi } from '../lib/piatti'
import { QR } from '../ui/QR'
import { Raggiera } from '../ui/Raggiera'
import { Arrivati, type Arrivato } from './Arrivati'
import { Cartello } from './Cartello'
import { FotoCheScorrono } from './FotoCheScorrono'
import { useScivola } from './useScivola'

export interface PrimaDelloShow {
  /** Sta nel QR e basta: chi lo inquadra risulta alla festa. */
  codice: string
  /** L'unico scritto: la regia lo legge da qui a chi è da casa. */
  codiceCasa: string
  foto: Foto[]
  ospiti: Arrivato[]
}

/** Solo a serata in corso: prima il codice non farebbe entrare, a show partito ci pensa Accanto. */
export async function leggiVigilia(api: Api, edizione: MiaEdizione, vista: VistaShow): Promise<PrimaDelloShow | null> {
  if (edizione.stato !== 'in_corso' || vista.fase !== 'fermo') return null
  const [{ codice, codice_casa: codiceCasa }, foto, stato, piatti] = await Promise.all([
    api.segreti(edizione.id), api.foto(edizione.id), api.statoSerata(edizione.id),
    edizione.piatti_esclusa ? [] : api.piatti(edizione.id),
  ])
  const ospiti = stato.map((o) => {
    const { persona, nome, foto, presente, top5_chiuso: votato } = o
    return { persona, nome, foto, presente, votato, piatti: piattiDi(o, piatti.length) }
  })
  return { codice, codiceCasa, foto, ospiti }
}

/**
 * Prima dello show: come si entra, chi c'è e le foto che arrivano dai telefoni. Finché non c'è nessuno il protagonista
 * è il QR; dal primo che entra lo sono gli ospiti, e il QR si fa più piccolo. Il conto resta finché non arriva a zero.
 */
export function Vigilia({ api, edizione, dati, conto }: {
  api: Api; edizione: MiaEdizione; dati: PrimaDelloShow | null; conto: ReactNode
}) {
  const riquadro = useRef<HTMLDivElement>(null)
  // «Chiusa» si dice solo dopo che è stata aperta: prima farebbe credere di essere arrivati tardi.
  const eraAperta = useRef(false)
  if (edizione.stato !== 'in_corso') eraAperta.current = false
  else if (edizione.top5_aperta) eraAperta.current = true
  const grafica = [
    'scena vigilia', !dati?.foto.length && 'senza-foto', dati?.ospiti.length && 'con-ospiti', conto && 'con-conto',
  ].filter(Boolean).join(' ')
  useScivola(riquadro, grafica, 'h1, .qr, .entra > div, .conto')
  if (!dati) {
    return (
      <Cartello titolo="Eurovision Party" conto={edizione.stato === 'preparazione' && conto}>Fra poco si comincia.</Cartello>
    )
  }
  const { codice, codiceCasa, foto, ospiti } = dati
  const voto = edizione.top5_aperta ? 'aperta' : (eraAperta.current || ospiti.some((o) => o.votato)) && 'chiusa'
  return (
    <div ref={riquadro} className={grafica}>
      <div className="invito-tv">
        {voto ? <h1 className={`stato-voto ${voto}`}>Votazione {voto}</h1> : <h1>Eurovision Party</h1>}
        <div className="entra">
          <QR indirizzo={indirizzoInvito(codice)} />
          <div>
            <p>Sei alla festa? Inquadra il QR con il telefono.</p>
            <p className="codice">Da casa: codice <strong>{codiceCasa}</strong></p>
          </div>
        </div>
      </div>
      {conto}
      {foto.length ? <FotoCheScorrono api={api} foto={foto} /> : <Raggiera />}
      <Arrivati api={api} ospiti={ospiti} />
    </div>
  )
}
