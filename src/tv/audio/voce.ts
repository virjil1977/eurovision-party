// Il presentatore: frasi in inglese già registrate con una voce sintetica (Chatterbox, licenza MIT), non di una persona vera.

/** I posti, dal quinto al primo, e l'annuncio del vincitore. */
export type Voci = Partial<Record<1 | 2 | 3 | 4 | 5 | 'vincitore', AudioBuffer>>

const FILE = import.meta.glob<string>('./voce/*.mp3', { eager: true, query: '?url', import: 'default' })
const file = (nome: string) => FILE[`./voce/${nome}.mp3`]

/** Scarica le frasi una per una; quelle che non arrivano restano mute e lo show va avanti. */
export async function caricaVoci(ctx: BaseAudioContext, anno: number, voci: Voci) {
  const carica = async (quale: keyof Voci, da: string | undefined) => {
    try {
      const risposta = da ? await fetch(da) : null
      if (risposta?.ok) voci[quale] = await ctx.decodeAudioData(await risposta.arrayBuffer())
    } catch {
      // Senza rete, o con un browser che non legge il file.
    }
  }
  await Promise.all([
    ...([1, 2, 3, 4, 5] as const).map((posto) => carica(posto, file(`posto-${posto}`))),
    // Un anno senza la sua frase usa quella che non lo dice.
    carica('vincitore', file(`vincitore-${anno}`) ?? file('vincitore')),
  ])
}
