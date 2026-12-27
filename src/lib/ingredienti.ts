/** Come private.pulisci() nel database. */
export const pulisci = (testo: string) => testo.trim().replace(/\s+/g, ' ')

/** Come private.chiave_nome(): senza badare a maiuscole, accenti e spazi. Due testi con la stessa chiave sono lo stesso ingrediente. */
export const chiave = (testo: string) =>
  pulisci(testo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘ʼ`´′]/g, "'"))
