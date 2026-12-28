import { CLUB } from "@/config/club"

/**
 * Enlaces a accounts.casemuro.stream, donde viven el login y los ajustes de la cuenta
 * (comunes a todos los clubes).
 */

/** Página de la cuenta; `hash` para ir a una tarjeta concreta (p. ej. "mi-jugador") */
export const accountsUrl = (hash?: string) => `${CLUB.accountsUrl}/${hash ? `#${hash}` : ""}`

/**
 * Vincular tu jugador (la bienvenida de accounts). `player`: ya elegido (desde su ficha). Al acabar vuelve a
 * `returnTo` (por defecto, la página actual)
 */
export const linkPlayerUrl = ({ player, returnTo }: { player?: string; returnTo?: string } = {}) => {
    const q = new URLSearchParams()
    if (player) q.set("jugador", player)
    q.set("redirect", returnTo ?? (typeof window !== "undefined" ? window.location.href : CLUB.siteUrl))
    return `${CLUB.accountsUrl}/bienvenida?${q}`
}

/** Todas las notificaciones de la cuenta (de todos los clubes, leídas o no) */
export const notificationsUrl = () => `${CLUB.accountsUrl}/notificaciones`

/** Ranking de CasePuntos de todos los clubes */
export const rankingUrl = () => `${CLUB.accountsUrl}/ranking`

/** Votar al jugador del mes, y quién lo ha sido */
export const voteUrl = () => `${CLUB.accountsUrl}/votar`

/** Los primeros pasos, en la página de la cuenta */
export const firstStepsUrl = () => accountsUrl("primeros-pasos")

/** Editar perfil: el marco, el fondo y el título del jugador vinculado */
export const editProfileUrl = () => `${CLUB.accountsUrl}/perfil`

/** Login de accounts que, al terminar, vuelve a `returnTo` (por defecto, la página actual) */
export const accountsLoginUrl = (returnTo?: string) => {
    const back = returnTo ?? (typeof window !== "undefined" ? window.location.href : CLUB.siteUrl)
    return `${CLUB.accountsUrl}/login?redirect=${encodeURIComponent(back)}`
}

/** Política de privacidad (una para todas las webs de la comunidad) */
export const privacyUrl = () => `${CLUB.accountsUrl}/privacidad`

/** Aviso legal y descargo de responsabilidad (uno para todas las webs de la comunidad) */
export const legalUrl = () => `${CLUB.accountsUrl}/aviso-legal`

/** Créditos y licencias de las librerías y recursos de terceros */
export const licensesUrl = () => `${CLUB.accountsUrl}/licencias`

/** Panel admin (común a todos los clubes), abierto en este club */
export const accountsAdminUrl = () => `${CLUB.accountsUrl}/admin?club=${CLUB.id}`
