// Il presentatore: frasi in inglese già registrate con una voce sintetica (Chatterbox, licenza MIT, sul timbro `bm_george` di Kokoro, Apache 2.0), non di una persona vera.

/**
 * Le frasi per nome: `posto-1`…`posto-7`, `paese-<nome>`, `punti-<n>` per ogni punteggio possibile, `vincitore`,
 * `apre` e `chiude` per la votazione.
 * Con loro gli stacchi, `apertura` e `ingresso-1`…, scelti dalla regia, e il pubblico, `applausi` e `buu`. Dove manca
 * uno stacco suona quello fatto in suoni.ts; il resto tace.
 */
export type Voci = Record<string, AudioBuffer | undefined>

const FILE = import.meta.glob<string>(['./voce/*/*.mp3', './effetti/*.mp3'], { eager: true, query: '?url', import: 'default' })
/** I file di una cartella, per nome. */
const nella = (cartella: string) =>
  Object.fromEntries(Object.entries(FILE).filter(([f]) => f.startsWith(cartella)).map(([f, url]) => [f.slice(cartella.length, -4), url]))
const EFFETTI = nella('./effetti/')
const FRASI: Record<string, string> = nella('./voce/en/')

/** Ciò che non cambia con l'anno: gli stacchi e il pubblico già arrivati. */
export const senzaFrasi = (voci: Voci): Voci => Object.fromEntries(Object.entries(voci).filter(([nome]) => nome in EFFETTI))

/** Le frasi che dicono l'anno: `<nome>-<anno>`. Un anno senza la sua usa quella che non lo dice. */
const CON_ANNO = ['vincitore', 'apre']

/** Scarica le frasi una per una; quelle che non arrivano restano mute e lo show va avanti. */
export async function caricaVoci(ctx: BaseAudioContext, anno: number, voci: Voci) {
  const carica = async (quale: string, da: string | undefined) => {
    try {
      const risposta = da ? await fetch(da) : null
      if (risposta?.ok) voci[quale] = await ctx.decodeAudioData(await risposta.arrayBuffer())
    } catch {
      // Senza rete, o con un browser che non legge il file.
    }
  }
  await Promise.all([
    ...Object.entries({ ...EFFETTI, ...FRASI }).filter(([nome]) => !CON_ANNO.includes(nome.split('-')[0]!) && !voci[nome]).map(([nome, da]) => carica(nome, da)),
    ...CON_ANNO.map((nome) => carica(nome, FRASI[`${nome}-${anno}`] ?? FRASI[nome])),
  ])
}
