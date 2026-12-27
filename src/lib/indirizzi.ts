const indirizzo = (sezione: string) => `${new URL(import.meta.env.BASE_URL, location.origin)}#/${sezione}`

/** L'indirizzo che fa entrare con quel codice: va nel QR di casa o nel link per chi è da casa. */
export const indirizzoInvito = (codice: string) => indirizzo(`entra/${codice}`)

/** La pagina della regia, che chiede email e password. */
export const indirizzoRegia = () => indirizzo('regia')
