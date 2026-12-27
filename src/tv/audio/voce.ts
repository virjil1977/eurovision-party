// Il presentatore: frasi in inglese già registrate con una voce sintetica (Chatterbox, licenza MIT, sul timbro `bm_george` di Kokoro, Apache 2.0), non di una persona vera.

/** Le frasi per nome: `posto-1`…`posto-5`, `paese-<nome>`, `punti-<n>` per ogni punteggio possibile e `vincitore`. */
export type Voci = Record<string, AudioBuffer | undefined>

const FILE = import.meta.glob<string>('./voce/*.mp3', { eager: true, query: '?url', import: 'default' })
const file = (nome: string) => FILE[`./voce/${nome}.mp3`]
const UGUALI_OGNI_ANNO = Object.keys(FILE).map((f) => f.slice(7, -4)).filter((nome) => !nome.startsWith('vincitore'))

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
    ...UGUALI_OGNI_ANNO.map((nome) => carica(nome, file(nome))),
    // Un anno senza la sua frase usa quella che non lo dice.
    carica('vincitore', file(`vincitore-${anno}`) ?? file('vincitore')),
  ])
}
