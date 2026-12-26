/** L'indirizzo che fa entrare con quel codice: va nel QR di casa o nel link per chi è da casa. */
export const indirizzoInvito = (codice: string) => `${new URL(import.meta.env.BASE_URL, location.origin)}#/entra/${codice}`
