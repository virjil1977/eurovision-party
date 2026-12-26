/** Di quanto è salito o sceso un punteggio. Solo per gli occhi: a chi ascolta va detto a parole lì accanto. */
export function Variazione({ di }: { di: number }) {
  if (!di) return null
  const su = di > 0
  return <span aria-hidden="true" className={`variazione ${su ? 'su' : 'giu'}`}> {su ? '▲' : '▼'} {Math.abs(di)}</span>
}

/** Un punteggio con la sua variazione, scritta e detta a voce. */
export function Punteggio({ punteggio, variazione }: { punteggio: number; variazione: number }) {
  return (
    <>
      <span aria-hidden="true">{punteggio}</span>
      <Variazione di={variazione} />
      <span className="solo-voce">
        {punteggio}{variazione !== 0 && `, in ${variazione > 0 ? 'crescita' : 'calo'} di ${Math.abs(variazione)}`}
      </span>
    </>
  )
}
