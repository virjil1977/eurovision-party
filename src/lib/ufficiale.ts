import type { Canzone } from '../api/tipi'
import { fraseDelPaese } from '../tv/audio/paesi'
import { chiave } from './canzoni'
import { FINALI } from './finali'
import { POSTI } from './punti'

// La classifica della finale, letta dalla pagina inglese di Wikipedia: la notte del 2026 c'era molto prima che sul sito ufficiale.

export const paginaUfficiale = (anno: number) => `https://en.wikipedia.org/wiki/Eurovision_Song_Contest_${anno}`

/** Il testo della pagina; `origin=*` è il modo in cui Wikipedia si lascia leggere da un altro sito. */
export async function leggiPagina(anno: number): Promise<string> {
  const risposta = await fetch(
    `https://en.wikipedia.org/w/api.php?action=parse&page=Eurovision_Song_Contest_${anno}&prop=wikitext&format=json&formatversion=2&origin=*`,
    { cache: 'no-store', signal: AbortSignal.timeout(15_000) },
  )
  const testo = risposta.ok && ((await risposta.json()) as { parse?: { wikitext?: string } }).parse?.wikitext
  if (!testo) throw new Error('pagina non letta')
  return testo
}

/** Il numero in fondo a una casella, senza note, grassetti e stili. */
const numero = (casella = '') => {
  const trovato = /(\d+)\D*$/.exec(casella.replace(/<ref[^>]*\/>|<ref.*?<\/ref>|\{\{(efn|refn)[^}]*\}\}/gis, ''))
  return trovato ? Number(trovato[1]) : NaN
}

/**
 * I paesi (in inglese) dal primo all'ultimo posto; null se la tabella non c'è, è a metà o non torna: ogni finalista
 * deve avere punti e posto, i posti vanno da 1 all'ultimo senza salti e i punti non crescono scendendo.
 */
export function classificaFinale(testo: string): string[] | null {
  for (const sezione of testo.split(/^===\s*Final\s*===\s*$/m).slice(1)) {
    const tabella = /^\{\|[\s\S]*?^\|\}/m.exec(sezione.split(/^==/m)[0]!)?.[0]
    const [testa = '', ...righe] = tabella?.split(/^\|-.*$/m) ?? []
    const titoli = testa.split('\n').filter((r) => r.startsWith('!')).map((r) => r.split('|').at(-1)!.trim())
    const [doveIlPaese, doveIPunti, doveIlPosto] = ['Country', 'Points', 'Place'].map((t) => titoli.indexOf(t)) as [number, number, number]
    if (Math.min(doveIlPaese, doveIPunti, doveIlPosto) < 0) continue
    const lette = righe.filter((r) => r.includes('{{Esc')).map((riga) => {
      const caselle = riga.split('\n').filter((r) => /^[|!]/.test(r) && !r.startsWith('|}')).flatMap((r) => r.split('||'))
      return {
        paese: /\{\{Esc\w*\|([^|}]+)/.exec(caselle[doveIlPaese] ?? '')?.[1]!.trim() ?? '',
        punti: numero(caselle[doveIPunti]), posto: numero(caselle[doveIlPosto]),
      }
    }).sort((a, b) => a.posto - b.posto)
    const torna = lette.length > POSTI && lette.every(({ paese, punti, posto }, i) =>
      paese && posto === i + 1 && punti <= (lette[i - 1]?.punti ?? Infinity))
    return torna ? lette.map((r) => r.paese) : null
  }
  return null
}

const ALTRI_NOMI: Record<string, string> = { 'czech republic': 'czechia', 'the netherlands': 'netherlands' }

/**
 * Le canzoni dei primi sette. In una prova l'elenco può averne solo alcune: contano quelle, nell'ordine vero. Altrimenti
 * un paese dei primi sette che manca è un errore dell'elenco, e lo si dice.
 */
export function primiSette(paesi: string[], canzoni: Canzone[], prova: boolean): { sette: string[] } | { manca: string } {
  const sette: string[] = []
  for (const paese of paesi) {
    const nome = ALTRI_NOMI[chiave(paese)] ?? chiave(paese)
    const canzone = canzoni.find((c) => chiave(c.paese) === nome || fraseDelPaese(c.paese) === `paese-${nome.replaceAll(' ', '-')}`)
    if (canzone) sette.push(canzone.id)
    else if (!prova) return { manca: paese }
    if (sette.length === POSTI) return { sette }
  }
  return { manca: 'abbastanza paesi della finale' }
}

/** Se la finale di quell'anno è già cominciata; di un anno di cui non si sa la data, dal primo gennaio. */
export function finaleCominciata(anno: number, adesso: Date): boolean {
  const finale = FINALI.find((f) => f.anno === anno)
  return finale ? new Date(finale.inizio) <= adesso : anno <= adesso.getFullYear()
}
