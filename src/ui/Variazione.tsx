/** Di quanto è salito o sceso un punteggio. Solo per gli occhi: a chi ascolta va detto a parole lì accanto. */
export function Variazione({ di }: { di: number }) {
  if (!di) return null
  const su = di > 0
  return <span aria-hidden="true" className={`variazione ${su ? 'su' : 'giu'}`}> {su ? '▲' : '▼'} {Math.abs(di)}</span>
}
