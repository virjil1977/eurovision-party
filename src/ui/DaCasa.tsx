/** Il segno accanto al nome di chi partecipa da casa sua. */
export function DaCasa() {
  return (
    <span className="da-casa">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 2 12h3v8h5v-5h4v5h5v-8h3z" /></svg>
      <span className="solo-voce">da casa</span>
    </span>
  )
}
