/** Il simbolo generato dal nome, identico al prototipo: tracciati SVG in un riquadro -50 -50 100 100. */
export function simbolo(nome: string): { a: string; b: string } {
  let h = 2166136261
  for (const lettera of nome.toLowerCase()) h = Math.imul(h ^ lettera.codePointAt(0)!, 16777619) >>> 0
  const punti = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12]
  for (let i = 9; i > 0; i--) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    const j = Math.floor((h / 4294967296) * (i + 1))
    const t = punti[i]!
    punti[i] = punti[j]!
    punti[j] = t
  }
  let a = ''
  let b = ''
  punti.forEach((p, i) => {
    const angolo = (Math.PI * 2 * i) / 10 - Math.PI / 2
    const raggio = 13 + p * 2.6
    const su = (r: number) => `${(r * Math.cos(angolo)).toFixed(1)} ${(r * Math.sin(angolo)).toFixed(1)}`
    const tratto = `M${su(13)}L${su(raggio)}`
    if (p === 12) b += tratto
    else a += tratto
  })
  return { a, b }
}
