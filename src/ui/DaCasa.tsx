/** Il segno di chi partecipa da casa sua: accanto al nome la casetta, con `scritta` un'etichetta che lo dice. */
export function DaCasa({ scritta = false }: { scritta?: boolean }) {
  return (
    <span className={scritta ? 'da-casa scritta' : 'da-casa'}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3z" /></svg>
      <span className={scritta ? undefined : 'solo-voce'}>da casa</span>
    </span>
  )
}
