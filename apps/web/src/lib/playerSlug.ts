/**
 * La dirección propia de cada jugador habitual: /jugadores/<slug> (p. ej. /jugadores/ehl_trueno). Son páginas
 * estáticas para los buscadores, con la misma ficha que /jugador?id=… (ver pages/jugadores/[slug].astro).
 */

/** El gamertag como trozo de URL: minúsculas, sin tildes y con guiones donde haya algo raro */
export const slugify = (name: string) =>
    name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "")

/**
 * Un slug por jugador, sin repetir. `players` en orden de preferencia: si dos se llaman igual, el primero se
 * queda el nombre y el otro lleva su id detrás (y así los dos tienen siempre una dirección válida).
 */
export function assignSlugs(players: { playerId: string; name: string }[]): Map<string, string> {
    const taken = new Set<string>()
    const slugs = new Map<string, string>()
    for (const { playerId, name } of players) {
        const base = slugify(name)
        const slug = base && !taken.has(base) ? base : [base, playerId].filter(Boolean).join("-")
        taken.add(slug)
        slugs.set(playerId, slug)
    }
    return slugs
}

/**
 * Los nombres de antes (el jugador se ha cambiado el gamertag) → el slug de ahora, para que un enlace
 * viejo siga llegando. Los que ahora usa otro jugador, no.
 */
export function oldSlugs(players: { slug: string; nameHistory: string[] }[]): Map<string, string> {
    const current = new Set(players.map((p) => p.slug))
    const old = new Map<string, string>()
    for (const { slug, nameHistory } of players) {
        for (const name of nameHistory) {
            const before = slugify(name)
            if (before && !current.has(before) && !old.has(before)) old.set(before, slug)
        }
    }
    return old
}

export const playerPagePath = (slug: string) => `/jugadores/${slug}`
