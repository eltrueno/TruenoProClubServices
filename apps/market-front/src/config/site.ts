/**
 * Configuración del mercado. Es una web aparte: de accounts solo toma lo que es de toda la comunidad
 * (los clubes, las redes, los colores) y su dirección, para entrar con la cuenta.
 */
export { BRAND, BRAND_CLUBS } from "@/config/site"

const env = import.meta.env
const stripSlash = (url: string) => url.replace(/\/+$/, "")

export const SITE_URL = stripSlash(env.PUBLIC_SITE_URL || "https://mercado.casemuro.stream")
export const ACCOUNTS_URL = stripSlash(env.PUBLIC_ACCOUNTS_URL || "https://accounts.casemuro.stream")
/** Api pública del bot del mercado (repo ProclubsMarketBot). Vacía = la página dice que no está disponible */
export const MARKET_API_URL = stripSlash(env.PUBLIC_MARKET_API_URL || "")

/** Entrar con la cuenta y volver aquí */
export const LOGIN_URL = `${ACCOUNTS_URL}/login?redirect=${encodeURIComponent(`${SITE_URL}/`)}`

export const SITE_NAME = "Mercado de fichajes de Casemuro"
export const INTRO = "Jugadores y equipos de Clubes Pro que se buscan: los anuncios del Discord de la comunidad, de un vistazo."
