// La regola del punteggio personale, per spiegarla: il conto lo fa il database (private.punteggi).
// tests/sql/punteggio.test.ts controlla che questi numeri siano i suoi.

export const PARTENZA = 50
/** Di quanto ci si sposta verso il voto dell'anno, in percento. */
export const SPOSTAMENTO = 40

export const ESEMPI = [
  { da: 50, vincendo: 70, ultimo: 30 },
  { da: 70, vincendo: 82, ultimo: 42 },
] as const
