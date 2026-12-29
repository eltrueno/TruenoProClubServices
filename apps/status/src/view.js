import { COMPONENTS, ISPS, textOf } from "./config.js"
import { names } from "./discord.js"

/** Sin comprobaciones desde hace más de esto, lo guardado ya no dice nada */
const STALE_MS = 20 * 60_000
export const isStale = (state, now) => !state.updatedAt || now - state.updatedAt > STALE_MS

/** Lo que va mal ahora, por orden de importancia (el de COMPONENTS; lo caído, antes que lo que va a medias) */
export function problems(state) {
    const bad = COMPONENTS.map((c) => ({ c, s: state.components[c.id] })).filter(({ s }) => s && s.state !== "up")
        .map(({ c, s }) => ({ id: c.id, state: s.state, since: s.since, sites: c.sites, text: textOf(c.id, s.state) }))
    return [...bad.filter((p) => p.state === "down"), ...bad.filter((p) => p.state !== "down")]
}

/** La frase de arriba */
export function headline(state, now) {
    if (isStale(state, now)) return { tone: "none", title: "Sin datos recientes", text: "No tenemos una comprobación de los últimos minutos." }
    const bad = problems(state), isps = Object.keys(state.blocks)
    const block = isps.length ? `${names(isps)} nos ${isps.length > 1 ? "están" : "está"} bloqueando por el fútbol` : ""
    if (!bad.length) return block ? { tone: "blocked", title: "Todo funciona, pero hay bloqueos", text: `${block}. Con otra conexión se entra bien.` } : { tone: "up", title: "Todo funciona", text: "Las webs, las cuentas y los datos de los dos clubes van bien." }
    // Los dos clubes con lo mismo (EA) dicen la misma frase
    const texts = [...new Set(bad.map((p) => p.text))]
    const tone = bad.some((p) => p.state === "down") ? "down" : "degraded"
    return {
        tone,
        title: texts.length === 1 ? texts[0] : `Hay ${texts.length} cosas que no van bien`,
        text: [texts.length > 1 ? `${texts.join(". ")}.` : tone === "down" ? "Ya lo sabemos y estamos con ello." : "", block && `Además, ${block}.`].filter(Boolean).join(" "),
    }
}

/** Lo que enseña la barra de una web (null: nada). El id cambia con cada incidencia: cerrar una no calla la siguiente */
export function noticeFor(state, site, isp, now) {
    if (isStale(state, now)) return null
    const p = problems(state).find((x) => x.sites.includes(site))
    if (p) return { id: `${p.id}:${p.since}`, text: `${p.text}. Estamos con ello.`.replace("salir. Estamos con ello.", "salir.") }
    const b = isp && state.blocks[isp]
    return b ? { id: `block-${isp}:${b.since}`, text: `${ISPS[isp].name} está bloqueando webs por el fútbol: esta te puede fallar a ratos.` } : null
}

/** GET /status.json. `site`: una de las webs; `isp`: el operador de quien pregunta (no se guarda) */
export function publicStatus(state, { site, isp, now }) {
    const h = headline(state, now)
    return {
        ok: h.tone === "up" || h.tone === "blocked",
        checkedAt: state.updatedAt ? new Date(state.updatedAt).toISOString() : null,
        headline: h,
        components: COMPONENTS.map((c) => {
            const s = state.components[c.id]
            return { id: c.id, group: c.group, name: c.label, state: s?.state ?? "unknown", since: s ? new Date(s.since).toISOString() : null }
        }),
        blocks: Object.entries(state.blocks).map(([id, b]) => ({ isp: id, name: ISPS[id]?.name ?? id, since: new Date(b.since).toISOString() })),
        you: { isp: isp ? ISPS[isp].name : null, blocked: !!(isp && state.blocks[isp]) },
        notice: site ? noticeFor(state, site, isp, now) : null,
    }
}
