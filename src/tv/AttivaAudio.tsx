/** Il browser lascia suonare solo dopo un clic. In TV sta nel margine sotto la scena: resta in vista senza coprire nulla. */
export function AttivaAudio({ attiva }: { attiva: () => void }) {
  return <button type="button" className="bottone bianco attiva-audio" onClick={attiva}>Attiva l'audio</button>
}
