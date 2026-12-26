export const CODICE_VIDEO = /^[A-Za-z0-9_-]{11}$/
const SITO = /^(?:www\.|m\.)?youtube\.com$/
const CORTO = /^(?:www\.)?youtu\.be$/

/** Il codice del video a cui porta un link di YouTube; null se il link è altro. */
export function codiceVideo(link: string): string | null {
  const scritto = link.trim()
  let url: URL
  try {
    // Copiato a mano, l'indirizzo può non avere l'inizio.
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(scritto) ? scritto : `https://${scritto}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const pezzi = url.pathname.split('/').filter(Boolean)
  let codice: string | null | undefined
  if (CORTO.test(url.hostname) && pezzi.length === 1) codice = pezzi[0]
  else if (SITO.test(url.hostname)) {
    if (pezzi.length === 1 && pezzi[0] === 'watch') codice = url.searchParams.get('v')
    else if (pezzi.length === 2 && ['embed', 'shorts'].includes(pezzi[0]!)) codice = pezzi[1]
  }
  return codice && CODICE_VIDEO.test(codice) ? codice : null
}

export const indirizzoVideo = (codice: string) => `https://www.youtube.com/watch?v=${codice}`
