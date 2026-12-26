import { simbolo } from '../lib/simbolo'

// Il marchio del prototipo.
const LOGO = {
  a: 'M0.0 -13.0L0.0 -15.6M7.6 -10.5L10.7 -14.7M12.4 -4.0L19.8 -6.4M12.4 4.0L22.3 7.2M7.6 10.5L15.3 21.0M0.0 13.0L0.0 28.6M-7.6 10.5L-18.3 25.2M-12.4 4.0L-32.1 10.4M-12.4 -4.0L-37.1 -12.1',
  b: 'M-7.6 -10.5L-26.0 -35.8',
}

/** Il simbolo di una persona, generato dal nome. Decorativo: il nome va sempre scritto accanto. */
export function Simbolo({ nome, lato }: { nome: string; lato: number }) {
  return <Tratti {...simbolo(nome)} lato={lato} />
}

export function Logo({ lato }: { lato: number }) {
  return <Tratti {...LOGO} lato={lato} />
}

function Tratti({ a, b, lato }: { a: string; b: string; lato: number }) {
  return (
    <svg
      className="simbolo" aria-hidden="true" viewBox="-50 -50 100 100" width={lato} height={lato}
      fill="none" strokeLinecap="round" strokeWidth="7.5"
    >
      <path d={a} stroke="#ffffff" />
      <path className="acceso" d={b} stroke="#ff3d7f" />
    </svg>
  )
}
