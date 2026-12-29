/**
 * Qué se mira y cómo se cuenta. Para añadir algo, basta con otra línea en COMPONENTS.
 *
 * `check`:
 *   page   → que la página cargue
 *   ok     → que conteste bien
 *   live   → el /health del notifier (y si tiene RabbitMQ con cada club)
 *   api    → el /health del api de un club (contesta y llega a su base)
 *   sync   → el mismo /health: cuándo se preguntó a EA por última vez
 * `confirm`: cuántas comprobaciones seguidas tiene que fallar para darlo por roto.
 * `sites`: en qué webs sale la barra de aviso (de más a menos importante, por orden de esta lista).
 */
const club = (id, name) => [
    { id: `api-${id}`, group: id, label: "Datos y estadísticas", check: "api", url: `https://api-${id}.casemuro.stream/health`, confirm: 2, sites: [id, "accounts"],
        text: { down: `No se pueden cargar los datos de ${name}` } },
    { id: `web-${id}`, group: id, label: "Web", check: "page", url: `https://${id}.casemuro.stream/`, confirm: 2, sites: [],
        text: { down: `La web de ${name} no carga` } },
    // EA falla a ratos: hasta la media hora no se dice nada
    { id: `sync-${id}`, group: id, label: "Partidos nuevos", check: "sync", url: `https://api-${id}.casemuro.stream/health`, confirm: 6, sites: [id],
        text: { down: `No están llegando los partidos nuevos de ${name}`, degraded: "EA no responde: los partidos nuevos pueden tardar en salir" } },
]

export const COMPONENTS = [
    ...club("city", "Casemuro City"),
    ...club("united", "Casemuro United"),
    { id: "login", group: "common", label: "Inicio de sesión", check: "ok", url: "https://auth.casemuro.stream/health", confirm: 2, sites: ["accounts", "city", "united", "market"],
        text: { down: "No se puede iniciar sesión" } },
    { id: "web-accounts", group: "common", label: "Web de la cuenta", check: "page", url: "https://accounts.casemuro.stream/", confirm: 2, sites: ["city", "united"],
        text: { down: "La web de la cuenta no carga" } },
    { id: "api-market", group: "common", label: "Anuncios del mercado", check: "ok", url: "https://marketbot.casemuro.stream/listings", confirm: 2, sites: ["market"],
        text: { down: "No se pueden cargar los anuncios" } },
    { id: "web-market", group: "common", label: "Web del mercado", check: "page", url: "https://mercado.casemuro.stream/", confirm: 2, sites: [],
        text: { down: "La web del mercado no carga" } },
    { id: "live", group: "common", label: "Avisos en directo", check: "live", url: "https://events.casemuro.stream/health", confirm: 2, sites: [],
        text: { down: "No llegan los avisos en directo", degraded: "Los avisos en directo van a medias" } },
]

export const GROUPS = [
    { id: "city", name: "Casemuro City" },
    { id: "united", name: "Casemuro United" },
    { id: "common", name: "Para todos" },
]

export const byId = Object.fromEntries(COMPONENTS.map((c) => [c.id, c]))
/** Lo que se dice de un componente cuando no va bien */
export const textOf = (id, state) => byId[id]?.text[state] ?? byId[id]?.text.down ?? ""

/** Las listas de hayahora.futbol y las redes (ASN) de cada operador en España */
export const ISPS = {
    movistar: { name: "Movistar", asn: [3352] },
    vodafone: { name: "Vodafone", asn: [12430, 6739] },
    orange: { name: "Orange", asn: [12479, 12715] },
    masmovil: { name: "MásMóvil", asn: [15704, 16299] },
    digi: { name: "Digi", asn: [57269] },
}
export const ispOf = (asn) => Object.keys(ISPS).find((k) => ISPS[k].asn.includes(asn)) ?? null

export const CHECK_EVERY_MIN = 5
export const HISTORY_DAYS = 90
