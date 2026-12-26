import type { Canzone } from '../api/tipi'
import { indirizzoVideo } from '../lib/youtube'

/** Il video dentro la pagina: parte da solo perché si apre con un tocco. Spostarlo nella pagina lo farebbe ripartire. */
export function Lettore({ canzone: { artista, titolo }, video }: { canzone: Canzone; video: string }) {
  return (
    <div className="lettore">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1&playsinline=1`} title={`${artista}, ${titolo}`}
        allow="autoplay; encrypted-media; fullscreen"
        // Senza sapere da quale sito arriva, YouTube rifiuta il video.
        referrerPolicy="strict-origin-when-cross-origin"
      />
      {/* Alcuni video non si possono mostrare fuori da YouTube. */}
      <a href={indirizzoVideo(video)} target="_blank" rel="noreferrer" aria-label="Apri su YouTube (nuova scheda)">
        Apri su YouTube
      </a>
    </div>
  )
}
