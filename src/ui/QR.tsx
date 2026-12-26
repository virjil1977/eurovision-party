import { create } from 'qrcode'
import { useMemo } from 'react'

const BORDO = 4

/** Il codice QR di un indirizzo, nero su bianco con il margine che serve ai lettori. */
export function QR({ indirizzo }: { indirizzo: string }) {
  const { lato, neri } = useMemo(() => {
    const { size, data } = create(indirizzo, { errorCorrectionLevel: 'M' }).modules
    const caselle = Array.from(data, (nera, i) => (nera ? `M${(i % size) + BORDO} ${Math.floor(i / size) + BORDO}h1v1h-1z` : ''))
    return { lato: size + 2 * BORDO, neri: caselle.join('') }
  }, [indirizzo])
  return (
    <svg className="qr" role="img" aria-label={`Codice QR di ${indirizzo}`} viewBox={`0 0 ${lato} ${lato}`} shapeRendering="crispEdges">
      <path d={`M0 0h${lato}v${lato}h-${lato}z`} fill="#ffffff" />
      <path d={neri} fill="#000000" />
    </svg>
  )
}
