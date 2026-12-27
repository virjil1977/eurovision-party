import { useId, type InputHTMLAttributes, type Ref } from 'react'

interface Proprieta extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  etichetta: string
  errore?: string
  /** Senza, il valore resta nel campo e lo legge chi riceve il modulo. */
  cambia?: (valore: string) => void
  campo?: Ref<HTMLInputElement>
}

/** Un campo di testo con la sua etichetta e, sotto, l'errore. */
export function Campo({ etichetta, errore, cambia, campo, id: fisso, ...altro }: Proprieta) {
  const generato = useId()
  const id = fisso ?? generato
  return (
    <div className="campo">
      <label htmlFor={id}>{etichetta}</label>
      <input
        type="text" {...altro} id={id} ref={campo} onChange={(e) => cambia?.(e.target.value)}
        aria-invalid={errore ? true : undefined} aria-describedby={errore ? `${id}-errore` : undefined}
      />
      {errore && <span id={`${id}-errore`} className="errore" role="alert">{errore}</span>}
    </div>
  )
}

/** Quattro cifre, nascoste, con la tastiera dei numeri. */
export function CampoPin({ cambia, ...altro }: Proprieta) {
  return (
    <Campo
      {...altro} type="password" inputMode="numeric" autoComplete="off" maxLength={4}
      cambia={(valore) => cambia?.(valore.replace(/\D/g, ''))}
    />
  )
}
