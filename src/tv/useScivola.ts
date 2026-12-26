import { useLayoutEffect, useRef, type RefObject } from 'react'

const DURATA = 700

/**
 * Quando cambia `grafica`, gli elementi indicati vanno dal posto di prima a quello nuovo senza mai sparire.
 * Il QR cambia anche misura; i testi no, perché vanno a capo in un altro modo.
 */
export function useScivola(riquadro: RefObject<HTMLElement | null>, grafica: string, quali: string) {
  const prima = useRef<{ grafica: string; posti: Map<Element, DOMRect> } | null>(null)
  useLayoutEffect(() => {
    const elementi = [...(riquadro.current?.querySelectorAll(quali) ?? [])]
    const posti = new Map(elementi.map((e) => [e, e.getBoundingClientRect()]))
    const vecchi = prima.current?.grafica === grafica ? null : prima.current?.posti
    prima.current = { grafica, posti }
    if (!vecchi || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const [elemento, a] of posti) {
      const da = vecchi.get(elemento)
      if (!da) continue
      const scala = elemento.matches('.qr') ? da.width / a.width : 1
      elemento.animate(
        [{ transformOrigin: '0 0', transform: `translate(${da.x - a.x}px, ${da.y - a.y}px) scale(${scala})` }, { transformOrigin: '0 0', transform: 'none' }],
        { duration: DURATA, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      )
    }
  })
}
