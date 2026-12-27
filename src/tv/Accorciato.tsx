/** Un testo con dentro dei nomi: si vede `corto`, dove non ci sta tutto, ma chi ascolta la pagina sente quello intero. */
export function Accorciato({ intero, corto }: { intero: string; corto: string }) {
  if (corto === intero) return <>{intero}</>
  return <><span aria-hidden="true">{corto}</span><span className="solo-voce">{intero}</span></>
}
